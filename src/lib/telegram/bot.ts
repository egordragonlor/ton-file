import "server-only";
import { env } from "../server/env";

/** Minimal Telegram Bot API client using documented methods only. */
export async function botApi<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const { TELEGRAM_BOT_TOKEN } = env.telegram();
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method} failed: ${json.description}`);
  return json.result as T;
}

/** Fire-and-forget message; never throws (users may have blocked the bot). */
export async function notify(chatId: number | string, text: string, buttons?: { text: string; url: string }[]) {
  try {
    await botApi("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(buttons?.length ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {}),
    });
  } catch (e) {
    console.warn("[bot] notify failed", (e as Error).message);
  }
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
