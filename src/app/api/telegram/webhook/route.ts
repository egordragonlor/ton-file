import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";
import { botApi, escapeHtml } from "@/lib/telegram/bot";
import { miniAppLink, parseStartParam, buildStartParam } from "@/lib/shared/links";

export const dynamic = "force-dynamic";

interface Update {
  message?: { chat: { id: number; type: string }; text?: string; from?: { first_name?: string } };
}

function verifySecret(req: Request) {
  const expected = Buffer.from(env.webhookSecret());
  const got = Buffer.from(req.headers.get("x-telegram-bot-api-secret-token") ?? "");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Bot webhook: answers /start (incl. deep-link payloads) with a button that opens the Mini App. */
export async function POST(req: Request) {
  let authorized = false;
  try {
    authorized = verifySecret(req);
  } catch {
    return new Response("webhook secret not configured", { status: 503 });
  }
  if (!authorized) return new Response("forbidden", { status: 403 });
  try {
    const update = (await req.json()) as Update;
    const msg = update.message;
    if (!msg?.text || msg.chat.type !== "private") return Response.json({ ok: true });

    const bot = env.telegram().NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
    const short = env.telegramAppShortName();
    const [cmd, payload] = msg.text.trim().split(/\s+/, 2);

    if (cmd === "/start" || cmd === "/app") {
      const parsed = parseStartParam(payload);
      const link = miniAppLink(bot, short, buildStartParam(parsed) || undefined);
      const name = escapeHtml(msg.from?.first_name ?? "there");
      await botApi("sendMessage", {
        chat_id: msg.chat.id,
        parse_mode: "HTML",
        text: parsed.slug
          ? `Hi ${name}! Tap below to view the file and pay in TON.`
          : `👋 Hi ${name}!\n\n<b>TON FILE</b> lets you sell any digital file for TON — upload, set a price, share the link, get paid straight to your wallet.`,
        reply_markup: {
          inline_keyboard: [
            [
              // web_app buttons open the Mini App in place; url buttons carry startapp deep links
              parsed.slug
                ? { text: "Open file", url: link }
                : { text: "Open TON FILE", web_app: { url: env.appUrl() } },
            ],
          ],
        },
      });
    } else if (cmd === "/help") {
      await botApi("sendMessage", {
        chat_id: msg.chat.id,
        text: "Upload a file in the app, set a price in TON and share the link. Buyers pay with any TON Connect wallet and get instant access after the payment is confirmed on-chain.",
      });
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[webhook]", e);
    // Always 200 so Telegram doesn't retry forever on a bad update
    return Response.json({ ok: true });
  }
}
