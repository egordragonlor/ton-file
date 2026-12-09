import "server-only";
import { db } from "./supabase";
import { env } from "./env";
import { getSettings } from "./settings";
import { newPaymentReference } from "./ids";
import { badRequest, conflict, HttpError, notFound, tooMany } from "./http";
import { parseAddress, toFriendly, toRaw } from "../ton/address";
import { commentPayload, decodeComment } from "../ton/comment";
import { getAccountTransactions, type V3Transaction } from "../ton/toncenter";
import { notify, escapeHtml } from "../telegram/bot";
import { formatTon } from "../shared/ton-amount";
import { miniAppLink, buildStartParam } from "../shared/links";

/** Payment intent lifetime. Late payments are still detected by the reconciler for 24h. */
const INTENT_TTL_MS = 30 * 60 * 1000;
/** How long the wallet may take to sign. */
const WALLET_VALID_SECONDS = 10 * 60;
/** Accept transactions up to this long before intent creation (clock skew). */
const CLOCK_SKEW_SECONDS = 120;
/** Referral legs below this are folded into the platform leg (not worth a message). */
const MIN_LEG_NANO = BigInt(1_000_000); // 0.001 TON
/** Minimum interval between two on-chain checks of the same purchase. */
const MIN_CHECK_INTERVAL_MS = 4000;
const MAX_OPEN_INTENTS_PER_HOUR = 15;

export type Leg = "seller" | "platform" | "referrer";

export interface PurchaseRow {
  id: string;
  file_id: string;
  buyer_id: string;
  seller_id: string;
  referrer_id: string | null;
  reference: string;
  network: "mainnet" | "testnet";
  price_nano: string;
  commission_bps: number;
  seller_amount_nano: string;
  platform_amount_nano: string;
  referrer_amount_nano: string;
  seller_address: string;
  platform_address: string | null;
  referrer_address: string | null;
  buyer_wallet: string | null;
  status: "pending" | "partial" | "paid" | "expired" | "failed";
  expires_at: string;
  paid_at: string | null;
  last_checked_at: string | null;
  check_count: number;
  created_at: string;
}

export function requiredLegs(p: PurchaseRow): { leg: Leg; address: string; amount: bigint }[] {
  const legs: { leg: Leg; address: string; amount: bigint }[] = [
    { leg: "seller", address: p.seller_address, amount: BigInt(p.seller_amount_nano) },
  ];
  if (BigInt(p.platform_amount_nano) > BigInt(0) && p.platform_address)
    legs.push({ leg: "platform", address: p.platform_address, amount: BigInt(p.platform_amount_nano) });
  if (BigInt(p.referrer_amount_nano) > BigInt(0) && p.referrer_address)
    legs.push({ leg: "referrer", address: p.referrer_address, amount: BigInt(p.referrer_amount_nano) });
  return legs;
}

/** Split a price into seller / platform / referrer amounts (all bigint nanotons). */
export function splitPrice(price: bigint, commissionBps: number, referralShareBps: number, hasReferrer: boolean) {
  const fee = (price * BigInt(commissionBps)) / BigInt(10_000);
  let referrer = hasReferrer ? (fee * BigInt(referralShareBps)) / BigInt(10_000) : BigInt(0);
  if (referrer < MIN_LEG_NANO) referrer = BigInt(0);
  const platform = fee - referrer;
  const seller = price - fee;
  return { seller, platform, referrer };
}

/** The exact TON Connect request for a purchase, built from server-stored values only. */
export function buildTransactionRequest(p: PurchaseRow) {
  const payload = commentPayload(p.reference);
  const validUntil = Math.min(
    Math.floor(Date.now() / 1000) + WALLET_VALID_SECONDS,
    Math.floor(new Date(p.expires_at).getTime() / 1000),
  );
  return {
    validUntil,
    network: p.network === "mainnet" ? "-239" : "-3",
    messages: requiredLegs(p).map((l) => ({
      address: toFriendly(parseAddress(l.address)!, p.network),
      amount: l.amount.toString(),
      payload,
    })),
  };
}

export async function createPurchase(buyerId: string, slug: string, buyerWallet?: string | null) {
  const supa = db();
  const settings = await getSettings();
  if (!settings.sales_enabled) throw new HttpError(503, "sales_paused", "Sales are temporarily paused");

  const { data: file } = await supa
    .from("files")
    .select("id, owner_id, status, price_nano, title")
    .eq("slug", slug)
    .maybeSingle();
  if (!file || file.status !== "active") throw notFound("File is not available");
  if (file.owner_id === buyerId) throw badRequest("own_file", "You can't buy your own file");

  // already owned?
  const { data: owned } = await supa
    .from("purchases")
    .select("id")
    .eq("file_id", file.id)
    .eq("buyer_id", buyerId)
    .eq("status", "paid")
    .maybeSingle();
  if (owned) throw conflict("already_owned", "You already own this file");

  // reuse an open intent for the same file (idempotent "Buy" button)
  const { data: open } = await supa
    .from("purchases")
    .select("*")
    .eq("file_id", file.id)
    .eq("buyer_id", buyerId)
    .in("status", ["pending", "partial"])
    .gt("expires_at", new Date(Date.now() + 2 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open && String(open.price_nano) === String(file.price_nano) && open.status === "pending") {
    return open as PurchaseRow;
  }

  const { count } = await supa
    .from("purchases")
    .select("id", { count: "exact", head: true })
    .eq("buyer_id", buyerId)
    .gt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if ((count ?? 0) >= MAX_OPEN_INTENTS_PER_HOUR) throw tooMany("Too many payment attempts, try again later");

  const { data: seller } = await supa
    .from("profiles")
    .select("id, wallet_address, referred_by, is_banned")
    .eq("id", file.owner_id)
    .single();
  if (!seller || seller.is_banned) throw notFound("Seller unavailable");
  const sellerAddr = parseAddress(seller.wallet_address);
  if (!sellerAddr) throw new HttpError(409, "seller_no_wallet", "The seller hasn't connected a payout wallet yet");

  let referrerId: string | null = null;
  let referrerAddr: string | null = null;
  if (seller.referred_by) {
    const { data: ref } = await supa
      .from("profiles")
      .select("id, wallet_address, is_banned")
      .eq("id", seller.referred_by)
      .maybeSingle();
    const a = parseAddress(ref?.wallet_address);
    if (ref && !ref.is_banned && a && ref.id !== buyerId) {
      referrerId = ref.id;
      referrerAddr = toRaw(a);
    }
  }

  const price = BigInt(String(file.price_nano));
  let { seller: sellerAmt, platform: platformAmt, referrer: referrerAmt } = splitPrice(
    price,
    settings.commission_bps,
    settings.referral_share_bps,
    !!referrerAddr,
  );
  if (referrerAmt === BigInt(0)) referrerId = null;

  const platformAddr = parseAddress(settings.platform_wallet);
  if (platformAmt > BigInt(0) && !platformAddr) {
    throw new HttpError(503, "platform_wallet_missing", "Payments are not configured yet (platform wallet missing)");
  }

  const buyerAddr = parseAddress(buyerWallet);
  const now = Date.now();

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supa
      .from("purchases")
      .insert({
        file_id: file.id,
        buyer_id: buyerId,
        seller_id: seller.id,
        referrer_id: referrerId,
        reference: newPaymentReference(),
        network: env.tonNetwork(),
        price_nano: price.toString(),
        commission_bps: settings.commission_bps,
        seller_amount_nano: sellerAmt.toString(),
        platform_amount_nano: platformAmt.toString(),
        referrer_amount_nano: referrerAmt.toString(),
        seller_address: toRaw(sellerAddr),
        platform_address: platformAddr ? toRaw(platformAddr) : null,
        referrer_address: referrerAmt > BigInt(0) ? referrerAddr : null,
        buyer_wallet: buyerAddr ? toRaw(buyerAddr) : null,
        status: "pending",
        expires_at: new Date(now + INTENT_TTL_MS).toISOString(),
      })
      .select("*")
      .single();
    if (!error) return data as PurchaseRow;
    if (error.code !== "23505") throw error; // retry only on reference collision
  }
  throw new Error("Could not allocate payment reference");
}

function extractComment(tx: V3Transaction): string | null {
  const c = tx.in_msg?.message_content;
  if (c?.decoded?.type === "text_comment" && typeof c.decoded.comment === "string") return c.decoded.comment;
  return decodeComment(c?.body ?? null);
}

/** Does this destination-side transaction satisfy a payment leg? */
export function matchesLeg(tx: V3Transaction, p: PurchaseRow, leg: { address: string; amount: bigint }, minUtime: number) {
  const m = tx.in_msg;
  if (!m || !m.source) return false; // must be an internal message from a wallet
  if (m.bounced) return false;
  if (tx.description?.aborted) return false;
  if (tx.now < minUtime) return false;
  const dest = parseAddress(m.destination ?? tx.account);
  const want = parseAddress(leg.address);
  if (!dest || !want || !dest.equals(want)) return false;
  if ((extractComment(tx) ?? "").trim() !== p.reference) return false;
  try {
    return BigInt(m.value ?? "0") >= leg.amount;
  } catch {
    return false;
  }
}

export interface VerifyResult {
  status: PurchaseRow["status"];
  legsFound: Leg[];
  legsRequired: Leg[];
  justPaid: boolean;
}

/**
 * Verifies a purchase against the blockchain. Safe to call any number of
 * times, concurrently: confirmation is atomic in Postgres and each tx hash is
 * unique, so a payment can never be applied twice.
 */
export async function verifyPurchase(purchaseId: string, opts: { force?: boolean } = {}): Promise<VerifyResult> {
  const supa = db();
  const { data: p0 } = await supa.from("purchases").select("*").eq("id", purchaseId).maybeSingle();
  if (!p0) throw notFound("Purchase not found");
  const p = p0 as PurchaseRow;
  const legs = requiredLegs(p);
  const required = legs.map((l) => l.leg);

  const { data: existingTx } = await supa.from("transactions").select("leg, tx_hash").eq("purchase_id", p.id);
  const have = new Set<Leg>((existingTx ?? []).map((t) => t.leg as Leg));

  if (p.status === "paid" || p.status === "failed") {
    return { status: p.status, legsFound: [...have], legsRequired: required, justPaid: false };
  }

  if (
    !opts.force &&
    p.last_checked_at &&
    Date.now() - new Date(p.last_checked_at).getTime() < MIN_CHECK_INTERVAL_MS
  ) {
    return { status: p.status, legsFound: [...have], legsRequired: required, justPaid: false };
  }
  await supa
    .from("purchases")
    .update({ last_checked_at: new Date().toISOString(), check_count: p.check_count + 1 })
    .eq("id", p.id);

  const minUtime = Math.floor(new Date(p.created_at).getTime() / 1000) - CLOCK_SKEW_SECONDS;
  const missing = legs.filter((l) => !have.has(l.leg));

  // one TON Center call per distinct recipient
  const byAccount = new Map<string, V3Transaction[]>();
  for (const l of missing) {
    const raw = toRaw(parseAddress(l.address)!);
    if (!byAccount.has(raw)) byAccount.set(raw, await getAccountTransactions(raw, minUtime, 100));
  }

  const used = new Set<string>((existingTx ?? []).map((t) => t.tx_hash));
  const found: Record<string, unknown>[] = [];
  // largest legs first, so two legs to the same wallet can't steal each other's tx
  for (const l of [...missing].sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0))) {
    const txs = byAccount.get(toRaw(parseAddress(l.address)!)) ?? [];
    const candidates = txs
      .filter((t) => !used.has(t.hash) && matchesLeg(t, p, l, minUtime))
      .sort((a, b) => (BigInt(a.in_msg!.value!) < BigInt(b.in_msg!.value!) ? -1 : 1));
    const tx = candidates[0];
    if (!tx) continue;
    used.add(tx.hash);
    found.push({
      leg: l.leg,
      tx_hash: tx.hash,
      lt: String(tx.lt),
      account: toRaw(parseAddress(tx.account)!),
      source: tx.in_msg?.source ? toRaw(parseAddress(tx.in_msg.source)!) : null,
      amount_nano: String(tx.in_msg!.value),
      comment: p.reference,
      utime: tx.now,
    });
  }

  let status: PurchaseRow["status"] = p.status;
  let justPaid = false;
  if (found.length > 0) {
    const { data, error } = await supa.rpc("confirm_purchase_legs", { p_purchase_id: p.id, p_legs: found });
    if (error) throw error;
    // 'paid' is returned only by the call that performed the transition
    justPaid = data === "paid";
    status =
      data === "paid" || data === "already_paid" ? "paid" : data === "duplicate" ? "failed" : (data as PurchaseRow["status"]);
    for (const f of found) have.add(f.leg as Leg);
  } else if (p.status === "pending" && new Date(p.expires_at).getTime() < Date.now()) {
    await supa.from("purchases").update({ status: "expired" }).eq("id", p.id).eq("status", "pending");
    status = "expired";
  }

  if (justPaid) await notifyPaid(p).catch((e) => console.warn("[notify]", e));
  return { status, legsFound: [...have], legsRequired: required, justPaid };
}

async function notifyPaid(p: PurchaseRow) {
  const supa = db();
  const [{ data: file }, { data: seller }, { data: buyer }] = await Promise.all([
    supa.from("files").select("title, slug").eq("id", p.file_id).single(),
    supa.from("profiles").select("telegram_id, notify_sales").eq("id", p.seller_id).single(),
    supa.from("profiles").select("telegram_id, username, first_name").eq("id", p.buyer_id).single(),
  ]);
  if (!file) return;
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const link = bot ? miniAppLink(bot, env.telegramAppShortName(), buildStartParam({ slug: file.slug })) : undefined;
  const title = escapeHtml(file.title);

  if (seller?.notify_sales) {
    const who = buyer?.username ? `@${escapeHtml(buyer.username)}` : escapeHtml(buyer?.first_name ?? "Someone");
    await notify(
      seller.telegram_id,
      `💎 <b>New sale</b>\n${who} bought <b>${title}</b>\nYou received <b>${formatTon(p.seller_amount_nano)} TON</b>`,
    );
  }
  if (buyer) {
    await notify(
      buyer.telegram_id,
      `✅ Payment confirmed for <b>${title}</b>. Your file is ready to download.`,
      link ? [{ text: "Open file", url: link }] : undefined,
    );
  }
}
