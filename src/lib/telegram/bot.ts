import "server-only";
import { env } from "../server/env";

/**
 * Minimal Telegram Bot API client (documented methods only).
 * Test environment: https://api.telegram.org/bot<token>/test/METHOD_NAME
 */
export class BotApiError extends Error {
  constructor(public method: string, public description: string, public code?: number) {
    super(`Telegram ${method} failed: ${description}`);
  }
}

export async function botApi<T = unknown>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { TELEGRAM_BOT_TOKEN } = env.telegram();
  const base = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}${env.telegramTestEnv() ? "/test" : ""}`;
  const res = await fetch(`${base}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const json = (await res.json()) as { ok: boolean; result?: T; description?: string; error_code?: number };
  if (!json.ok) throw new BotApiError(method, json.description ?? "unknown error", json.error_code);
  return json.result as T;
}

type Button = { text: string; url?: string; web_app?: { url: string } };

/** Fire-and-forget message; never throws (users may have blocked the bot). */
export async function notify(chatId: number | string, text: string, buttons?: Button[]) {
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
