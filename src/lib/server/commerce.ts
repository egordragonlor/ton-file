import "server-only";
import { db } from "./supabase";
import { env } from "./env";
import { getSettings } from "./settings";
import { badRequest, conflict, forbidden, HttpError, notFound, tooMany } from "./http";
import { botApi, BotApiError, escapeHtml, notify } from "../telegram/bot";
import { buildStartParam, miniAppLink } from "../shared/links";

/** An unpaid order (and its invoice) is honoured for this long. */
const ORDER_TTL_MS = 60 * 60 * 1000;
const MAX_ORDERS_PER_HOUR = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AccessKind = "owner" | "buyer" | "bundle" | "staff";

/**
 * Who may download a product's files.
 *  owner  — the creator
 *  buyer  — a PAID order for this product
 *  bundle — a PAID order for a published bundle that contains this product
 *  staff  — moderators/admins (for review)
 */
export async function productAccess(
  user: { profileId: string; role: string },
  product: { id: string; creator_id: string },
): Promise<{ kind: AccessKind; orderId: string | null } | null> {
  if (product.creator_id === user.profileId) return { kind: "owner", orderId: null };
  const supa = db();
  const { data: direct } = await supa
    .from("orders")
    .select("id")
    .eq("product_id", product.id)
    .eq("buyer_id", user.profileId)
    .eq("status", "paid")
    .maybeSingle();
  if (direct) return { kind: "buyer", orderId: direct.id };

  const { data: bundles } = await supa.from("bundle_items").select("bundle_id").eq("product_id", product.id);
  const ids = (bundles ?? []).map((b) => b.bundle_id);
  if (ids.length) {
    const { data: viaBundle } = await supa
      .from("orders")
      .select("id")
      .in("product_id", ids)
      .eq("buyer_id", user.profileId)
      .eq("status", "paid")
      .limit(1)
      .maybeSingle();
    if (viaBundle) return { kind: "bundle", orderId: viaBundle.id };
  }
  if (user.role === "admin" || user.role === "moderator") return { kind: "staff", orderId: null };
  return null;
}

/** A delivery whose link expired can't be paid any more (paid clients keep access). */
export function isExpired(p: { kind?: string | null; delivery_expires_at?: string | null }, now = Date.now()) {
  return p.kind === "delivery" && !!p.delivery_expires_at && new Date(p.delivery_expires_at).getTime() <= now;
}

async function deliveryPaidByAnyone(productId: string) {
  const { count } = await db().from("orders").select("id", { count: "exact", head: true }).eq("product_id", productId).eq("status", "paid");
  return (count ?? 0) > 0;
}

export function splitAmount(amount: number, commissionBps: number, referralShareBps: number, hasReferrer: boolean) {
  const fee = Math.floor((amount * commissionBps) / 10_000);
  const referrer = hasReferrer ? Math.floor((fee * referralShareBps) / 10_000) : 0;
  return { fee, referrer, creator: amount - fee };
}

function productLink(slug: string) {
  return miniAppLink(env.botUsername(), env.appShortName(), buildStartParam({ product: slug }));
}

/** Step 1 of checkout: create an order and a Telegram Stars invoice link for it. */
export async function createOrder(buyer: { profileId: string; role: string }, slug: string, acceptTerms: boolean) {
  const supa = db();
  const settings = await getSettings();
  if (!settings.sales_enabled) throw new HttpError(503, "sales_paused", "Sales are temporarily paused");

  const { data: product } = await supa
    .from("products")
    .select("id, slug, title, description, price_stars, status, creator_id, is_bundle, kind, delivery_expires_at")
    .eq("slug", slug)
    .maybeSingle();
  if (!product || product.status !== "published") throw notFound("Product is not available");
  if (isExpired(product)) throw new HttpError(410, "delivery_expired", "This delivery link has expired");
  if (product.creator_id === buyer.profileId) throw badRequest("own_product", "You can't buy your own product");

  const access = await productAccess({ profileId: buyer.profileId, role: "user" }, product);
  if (access) throw conflict("already_owned", "You already own this product");
  if (product.kind === "delivery" && (await deliveryPaidByAnyone(product.id))) throw conflict("delivery_paid", "This delivery has already been paid");

  const { data: profile } = await supa.from("profiles").select("terms_accepted_at").eq("id", buyer.profileId).single();
  if (!profile?.terms_accepted_at) {
    if (!acceptTerms) throw badRequest("terms_required", "Please accept the terms of sale");
    await supa.from("profiles").update({ terms_accepted_at: new Date().toISOString() }).eq("id", buyer.profileId);
  }

  const { data: creator } = await supa.from("profiles").select("id, referred_by, is_suspended").eq("id", product.creator_id).single();
  if (!creator || creator.is_suspended) throw notFound("Product is not available");

  // Reuse a still-valid open order for the same product and price (idempotent Buy button)
  const { data: open } = await supa
    .from("orders")
    .select("id, invoice_link, amount_stars, expires_at")
    .eq("product_id", product.id)
    .eq("buyer_id", buyer.profileId)
    .eq("status", "created")
    .gt("expires_at", new Date(Date.now() + 5 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open?.invoice_link && open.amount_stars === product.price_stars) {
    return { orderId: open.id, invoiceLink: open.invoice_link as string };
  }

  const { count } = await supa
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("buyer_id", buyer.profileId)
    .gt("created_at", new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= MAX_ORDERS_PER_HOUR) throw tooMany("Too many checkout attempts, try again later");

  let referrerId: string | null = null;
  if (creator.referred_by && creator.referred_by !== buyer.profileId) {
    const { data: ref } = await supa.from("profiles").select("id, is_suspended").eq("id", creator.referred_by).maybeSingle();
    if (ref && !ref.is_suspended) referrerId = ref.id;
  }
  const split = splitAmount(product.price_stars, settings.commission_bps, settings.referral_share_bps, !!referrerId);
  if (split.referrer === 0) referrerId = null;

  const { data: order, error } = await supa
    .from("orders")
    .insert({
      buyer_id: buyer.profileId,
      product_id: product.id,
      creator_id: product.creator_id,
      referrer_id: referrerId,
      amount_stars: product.price_stars,
      commission_bps: settings.commission_bps,
      platform_fee_stars: split.fee,
      referrer_amount_stars: split.referrer,
      creator_amount_stars: split.creator,
      terms_accepted: true,
      is_test_env: env.telegramTestEnv(),
      expires_at: new Date(Date.now() + ORDER_TTL_MS).toISOString(),
    })
    .select("id")
    .single();
  if (error || !order) throw error ?? new Error("Order insert failed");

  const { data: image } = await supa
    .from("product_images")
    .select("public_url")
    .eq("product_id", product.id)
    .order("sort")
    .limit(1)
    .maybeSingle();

  const title = product.title.length > 32 ? product.title.slice(0, 31) + "…" : product.title;
  const description = (product.description?.trim() || `Digital ${product.is_bundle ? "bundle" : "download"} on TON FILE`).slice(0, 255);

  // Bot Payments API, Telegram Stars: currency XTR, empty provider_token, exactly one price item
  const invoiceLink = await botApi<string>("createInvoiceLink", {
    title,
    description,
    payload: order.id, // 36 bytes; the only thing we trust back from Telegram is matched against the DB
    provider_token: "",
    currency: "XTR",
    prices: [{ label: title, amount: product.price_stars }],
    ...(image?.public_url ? { photo_url: image.public_url, photo_width: 640, photo_height: 640 } : {}),
  });
  await supa.from("orders").update({ invoice_link: invoiceLink }).eq("id", order.id);
  return { orderId: order.id as string, invoiceLink };
}

// ---------------------------------------------------------------------------
// Webhook handlers
// ---------------------------------------------------------------------------

interface TgUser {
  id: number;
  first_name?: string;
  username?: string;
}
export interface PreCheckoutQuery {
  id: string;
  from: TgUser;
  currency: string;
  total_amount: number;
  invoice_payload: string;
}
export interface SuccessfulPayment {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  telegram_payment_charge_id: string;
  provider_payment_charge_id?: string;
}
export interface RefundedPayment {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  telegram_payment_charge_id: string;
}

/** Decide whether an order may be charged. Must be answered within 10 seconds. */
export async function checkPreCheckout(q: PreCheckoutQuery): Promise<{ ok: true } | { ok: false; error: string }> {
  if (q.currency !== "XTR") return { ok: false, error: "Unsupported currency." };
  if (!UUID_RE.test(q.invoice_payload)) return { ok: false, error: "Unknown order." };
  const supa = db();
  const { data: order } = await supa
    .from("orders")
    .select("id, status, amount_stars, expires_at, buyer_id, product_id, buyer:profiles!orders_buyer_id_fkey(telegram_id, is_suspended), product:products(status, creator_id, kind, delivery_expires_at)")
    .eq("id", q.invoice_payload)
    .maybeSingle();
  if (!order) return { ok: false, error: "Unknown order." };
  const buyer = order.buyer as unknown as { telegram_id: number; is_suspended: boolean } | null;
  const product = order.product as unknown as { status: string; creator_id: string; kind: string; delivery_expires_at: string | null } | null;

  if (order.status !== "created") return { ok: false, error: "This order is already closed. Please start a new purchase." };
  if (new Date(order.expires_at).getTime() < Date.now()) return { ok: false, error: "This order expired. Please start a new purchase." };
  if (!buyer || buyer.telegram_id !== q.from.id) return { ok: false, error: "This invoice belongs to another account." };
  if (buyer.is_suspended) return { ok: false, error: "Your account can't make purchases." };
  if (q.total_amount !== order.amount_stars) return { ok: false, error: "The price changed. Please reopen the product." };
  if (!product || product.status !== "published") return { ok: false, error: "This product is no longer available." };
  if (isExpired(product)) return { ok: false, error: "This delivery link has expired." };
  if (product.kind === "delivery" && (await deliveryPaidByAnyone(order.product_id))) return { ok: false, error: "This delivery has already been paid." };
  const settings = await getSettings();
  if (!settings.sales_enabled) return { ok: false, error: "Sales are temporarily paused." };
  const access = await productAccess({ profileId: order.buyer_id, role: "user" }, { id: order.product_id, creator_id: product.creator_id });
  if (access) return { ok: false, error: "You already own this product." };
  return { ok: true };
}

async function refundCharge(telegramUserId: number, chargeId: string) {
  try {
    await botApi("refundStarPayment", { user_id: telegramUserId, telegram_payment_charge_id: chargeId });
    return true;
  } catch (e) {
    if (e instanceof BotApiError && /ALREADY_REFUNDED/i.test(e.description)) return true;
    throw e;
  }
}

/** successful_payment: record (idempotent), grant access, or auto-refund anything that can't be honoured. */
export async function handleSuccessfulPayment(from: TgUser, sp: SuccessfulPayment, raw: unknown) {
  const supa = db();
  const orderId = UUID_RE.test(sp.invoice_payload) ? sp.invoice_payload : "00000000-0000-0000-0000-000000000000";
  const { data: outcome, error } = await supa.rpc("record_successful_payment", {
    p_order_id: orderId,
    p_charge_id: sp.telegram_payment_charge_id,
    p_provider_charge_id: sp.provider_payment_charge_id ?? null,
    p_currency: sp.currency,
    p_total: sp.total_amount,
    p_payload: sp.invoice_payload,
    p_tg_user: from.id,
    p_raw: raw as object,
  });
  if (error) throw error;

  if (outcome === "duplicate_event") return outcome; // Telegram retried the update

  if (outcome !== "paid") {
    // Money was taken but no access can be granted → return it automatically.
    try {
      await refundCharge(from.id, sp.telegram_payment_charge_id);
      if (outcome !== "order_not_found") {
        await supa.rpc("record_refund", {
          p_order_id: orderId,
          p_charge_id: sp.telegram_payment_charge_id,
          p_total: sp.total_amount,
          p_admin: null,
          p_reason: `auto: ${outcome}`,
          p_raw: {},
        });
      } else {
        await supa.from("payments").insert({
          kind: "refund",
          telegram_payment_charge_id: sp.telegram_payment_charge_id,
          currency: sp.currency,
          total_amount: sp.total_amount,
          invoice_payload: sp.invoice_payload,
          telegram_user_id: from.id,
          outcome: "auto_refunded",
        });
      }
      await notify(from.id, `↩️ Your payment of ${sp.total_amount} ⭐ was refunded automatically (${outcome.replace(/_/g, " ")}).`);
    } catch (e) {
      console.error("[payments] auto-refund failed — needs manual review", e);
      await notify(from.id, "We couldn't complete your purchase. Our team will refund you shortly. Use /paysupport if you need help.");
    }
    return outcome;
  }

  // Paid → notify buyer and creator
  const { data: order } = await supa
    .from("orders")
    .select("id, amount_stars, creator_amount_stars, product:products(id, title, slug, kind), creator:profiles!orders_creator_id_fkey(telegram_id, notify_sales)")
    .eq("id", orderId)
    .single();
  const product = order?.product as unknown as { id: string; title: string; slug: string; kind: string } | null;
  const creator = order?.creator as unknown as { telegram_id: number; notify_sales: boolean } | null;
  if (order && product && product.kind === "delivery") {
    await notify(from.id, `✅ Payment confirmed. <b>${escapeHtml(product.title)}</b> is unlocked — download the original files now.`, [
      { text: "Open delivery", web_app: { url: `${env.appUrl()}/d/${product.slug}` } },
    ]);
    if (creator?.notify_sales) {
      const who = from.username ? `@${escapeHtml(from.username)}` : escapeHtml(from.first_name ?? "Your client");
      await notify(
        creator.telegram_id,
        `⭐ <b>Delivery paid</b>\n${who} approved and paid <b>${escapeHtml(product.title)}</b>: ${order.amount_stars} ⭐\nYour share: ${order.creator_amount_stars} ⭐ (recorded in your earnings ledger)`,
        [{ text: "Open delivery", web_app: { url: `${env.appUrl()}/deliveries/${product.id}` } }],
      );
    }
  } else if (order && product) {
    await notify(from.id, `✅ <b>${escapeHtml(product.title)}</b> is yours. Open your library to download it.`, [
      { text: "Open download", web_app: { url: `${env.appUrl()}/library/${order.id}` } },
    ]);
    if (creator?.notify_sales) {
      const who = from.username ? `@${escapeHtml(from.username)}` : escapeHtml(from.first_name ?? "Someone");
      await notify(
        creator.telegram_id,
        `⭐ <b>New sale</b>\n${who} bought <b>${escapeHtml(product.title)}</b> for ${order.amount_stars} ⭐\nYour share: ${order.creator_amount_stars} ⭐ (recorded in your earnings ledger)`,
        [{ text: "Open studio", web_app: { url: `${env.appUrl()}/studio` } }],
      );
    }
  }
  return outcome;
}

/** Telegram tells us a payment was refunded (e.g. via a dispute) — mirror it. */
export async function handleRefundedPayment(rp: RefundedPayment) {
  const supa = db();
  const { data: charge } = await supa
    .from("payments")
    .select("order_id")
    .eq("telegram_payment_charge_id", rp.telegram_payment_charge_id)
    .eq("kind", "charge")
    .maybeSingle();
  if (!charge?.order_id) return "unknown_charge";
  const { data } = await supa.rpc("record_refund", {
    p_order_id: charge.order_id,
    p_charge_id: rp.telegram_payment_charge_id,
    p_total: rp.total_amount,
    p_admin: null,
    p_reason: "telegram: refunded_payment",
    p_raw: rp as unknown as object,
  });
  return data as string;
}

/** Staff-initiated refund: refundStarPayment first, then the ledger. */
export async function refundOrder(orderId: string, adminId: string, reason: string) {
  const supa = db();
  const { data: order } = await supa
    .from("orders")
    .select("id, status, amount_stars, buyer:profiles!orders_buyer_id_fkey(telegram_id), product:products(title)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) throw notFound("Order not found");
  if (order.status !== "paid") throw conflict("not_refundable", `Order is ${order.status}`);
  const { data: charge } = await supa
    .from("payments")
    .select("telegram_payment_charge_id")
    .eq("order_id", orderId)
    .eq("kind", "charge")
    .eq("outcome", "paid")
    .maybeSingle();
  if (!charge) throw conflict("no_charge", "No successful charge recorded for this order");
  const buyer = order.buyer as unknown as { telegram_id: number };
  const product = order.product as unknown as { title: string } | null;

  try {
    await refundCharge(buyer.telegram_id, charge.telegram_payment_charge_id);
  } catch (e) {
    throw new HttpError(502, "telegram_refund_failed", (e as Error).message);
  }
  const { data, error } = await supa.rpc("record_refund", {
    p_order_id: orderId,
    p_charge_id: charge.telegram_payment_charge_id,
    p_total: order.amount_stars,
    p_admin: adminId,
    p_reason: reason,
    p_raw: {},
  });
  if (error) throw error;
  await notify(buyer.telegram_id, `↩️ Your purchase of <b>${escapeHtml(product?.title ?? "a product")}</b> was refunded: ${order.amount_stars} ⭐ returned to your balance.`);
  return data as string;
}

export function assertOwner(product: { creator_id: string } | null, profileId: string) {
  if (!product) throw notFound("Product not found");
  if (product.creator_id !== profileId) throw forbidden("Not your product");
}

export { productLink };
