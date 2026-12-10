import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";
import { db } from "@/lib/server/supabase";
import { botApi, escapeHtml } from "@/lib/telegram/bot";
import { parseStartParam } from "@/lib/shared/links";
import { shareUrl } from "@/lib/server/dto";
import {
  checkPreCheckout,
  handleRefundedPayment,
  handleSuccessfulPayment,
  type PreCheckoutQuery,
  type RefundedPayment,
  type SuccessfulPayment,
} from "@/lib/server/commerce";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

interface TgUser { id: number; first_name?: string; username?: string; language_code?: string }
interface Update {
  update_id: number;
  pre_checkout_query?: PreCheckoutQuery;
  message?: {
    message_id: number;
    from?: TgUser;
    chat: { id: number; type: string };
    text?: string;
    successful_payment?: SuccessfulPayment;
    refunded_payment?: RefundedPayment;
  };
}

function verifySecret(req: Request) {
  const expected = Buffer.from(env.webhookSecret());
  const got = Buffer.from(req.headers.get("x-telegram-bot-api-secret-token") ?? "");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const send = (chatId: number, text: string, extra: Record<string, unknown> = {}) =>
  botApi("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra });

const openAppButton = (text: string, path = "/") => ({ inline_keyboard: [[{ text, web_app: { url: `${env.appUrl()}${path}` } }]] });

async function onCommand(chatId: number, from: TgUser, text: string) {
  const [rawCmd, ...rest] = text.trim().split(/\s+/);
  const cmd = rawCmd.split("@")[0].toLowerCase();
  const arg = rest.join(" ").trim();

  switch (cmd) {
    case "/start": {
      const p = parseStartParam(arg);
      if (p.deal) {
        return send(chatId, "📁 A freelancer shared a project with you. Tap to review the delivery:", {
          reply_markup: { inline_keyboard: [[{ text: "Open project", url: shareUrl({ deal: p.deal }) }]] },
        });
      }
      if (p.product || p.store) {
        // url buttons keep the startapp deep link (web_app buttons can't carry start_param)
        return send(chatId, p.product ? "Tap to view the product:" : "Tap to open the store:", {
          reply_markup: { inline_keyboard: [[{ text: p.product ? "View product" : "Open store", url: shareUrl(p) }]] },
        });
      }
      return send(
        chatId,
        `👋 <b>TON FILE</b> — your private workspace for client work.\n\nCreate a deal, upload your work and send one link. Your client reviews watermarked previews, asks for revisions or approves and pays in Telegram Stars — and the originals unlock instantly.\n\n/terms — terms of sale\n/paysupport — help with a payment`,
        { reply_markup: openAppButton("Open TON FILE") },
      );
    }
    case "/terms":
      return send(
        chatId,
        `<b>Terms of sale (summary)</b>\n• Digital products are sold by independent creators and paid in Telegram Stars.\n• Access is delivered instantly after Telegram confirms payment.\n• Refunds: if a file is broken, missing or not as described, use /paysupport within 14 days.\n• Prohibited content is removed and may be refunded.\n• Telegram support can't help with purchases made in this bot — use /paysupport.\n\nFull terms: ${env.appUrl()}/terms`,
      );
    case "/paysupport":
    case "/support": {
      const { data: profile } = await db().from("profiles").select("id").eq("telegram_id", from.id).maybeSingle();
      if (!arg) {
        let orders = "";
        if (profile) {
          const { data } = await db()
            .from("orders")
            .select("id, status, amount_stars, paid_at, product:products(title)")
            .eq("buyer_id", profile.id)
            .in("status", ["paid", "refunded"])
            .order("created_at", { ascending: false })
            .limit(5);
          orders = (data ?? [])
            .map((o) => `• <code>${o.id.slice(0, 8)}</code> ${escapeHtml((o.product as unknown as { title: string } | null)?.title ?? "")} — ${o.amount_stars} ⭐ (${o.status})`)
            .join("\n");
        }
        return send(
          chatId,
          `<b>Payment support</b>\nDescribe the problem in one message starting with /paysupport, for example:\n<code>/paysupport order 1a2b3c4d — the archive is corrupted</code>\n\n${orders ? `Your recent purchases:\n${orders}\n\n` : ""}We answer within 48 hours. Note: Telegram support can't help with purchases made in this bot.`,
        );
      }
      if (!profile) return send(chatId, "Please open the app once first, then try again.");
      const short = /\b([0-9a-f]{8})\b/i.exec(arg)?.[1];
      let orderId: string | null = null;
      if (short) {
        const { data } = await db().from("orders").select("id").eq("buyer_id", profile.id).like("id", `${short.toLowerCase()}%`).limit(1).maybeSingle();
        orderId = data?.id ?? null;
      }
      const { data: ticket } = await db()
        .from("reports")
        .insert({ reporter_id: profile.id, order_id: orderId, kind: "payment_support", message: arg.slice(0, 2000) })
        .select("id")
        .single();
      return send(chatId, `✅ Request <code>${ticket?.id.slice(0, 8)}</code> received${orderId ? " for your order" : ""}. We'll reply here within 48 hours.`);
    }
    case "/help":
      return send(chatId, "Open the app with the button below. Freelancers: tap ＋ New deal, upload your work, set a price and send the link to your client. Clients: open the link, review, request changes or approve & pay with Stars.", {
        reply_markup: openAppButton("Open TON FILE"),
      });
  }
}

export async function POST(req: Request) {
  let authorized = false;
  try {
    authorized = verifySecret(req);
  } catch {
    return new Response("webhook secret not configured", { status: 503 });
  }
  if (!authorized) return new Response("forbidden", { status: 403 });

  const update = (await req.json().catch(() => null)) as Update | null;
  if (!update) return Response.json({ ok: true });

  // 1) pre_checkout_query — must be answered within 10 seconds
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    let verdict: { ok: true } | { ok: false; error: string };
    try {
      verdict = await checkPreCheckout(q);
    } catch (e) {
      console.error("[pre_checkout] error", e);
      verdict = { ok: false, error: "Temporary error, please try again." };
    }
    await botApi("answerPreCheckoutQuery", {
      pre_checkout_query_id: q.id,
      ok: verdict.ok,
      ...(verdict.ok ? {} : { error_message: verdict.error }),
    }).catch((e) => console.error("[pre_checkout] answer failed", e));
    return Response.json({ ok: true });
  }

  const msg = update.message;
  if (!msg?.from) return Response.json({ ok: true });

  try {
    // 2) successful_payment — the ONLY event that grants access
    if (msg.successful_payment) {
      const outcome = await handleSuccessfulPayment(msg.from, msg.successful_payment, msg);
      console.info("[payment]", msg.successful_payment.telegram_payment_charge_id, outcome);
      return Response.json({ ok: true });
    }
    // 3) refunded_payment — mirror refunds initiated outside our admin panel
    if (msg.refunded_payment) {
      await handleRefundedPayment(msg.refunded_payment);
      return Response.json({ ok: true });
    }
    if (msg.text?.startsWith("/") && msg.chat.type === "private") await onCommand(msg.chat.id, msg.from, msg.text);
  } catch (e) {
    console.error("[webhook] error", e);
    // Payment events: return 500 so Telegram retries; processing is idempotent.
    if (msg.successful_payment || msg.refunded_payment) return new Response("retry", { status: 500 });
  }
  return Response.json({ ok: true });
}
