import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";
import { handle, ok, unauthorized } from "@/lib/server/http";
import { botApi } from "@/lib/telegram/bot";

export const dynamic = "force-dynamic";

/**
 * One-click bot configuration from the deployed server (no local Node needed):
 *   GET /api/telegram/setup?key=<TELEGRAM_WEBHOOK_SECRET>
 * Runs setWebhook (with secret_token), setMyCommands, setChatMenuButton and
 * descriptions — the same as `npm run bot:setup` — and returns getMe/getWebhookInfo.
 */
export const GET = handle(async (req: Request) => {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const secret = env.webhookSecret();
  const a = Buffer.from(key);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw unauthorized();

  const appUrl = env.appUrl();
  const me = await botApi<{ id: number; username: string }>("getMe");
  await botApi("setWebhook", {
    url: `${appUrl}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message", "pre_checkout_query"],
  });
  await botApi("setMyCommands", {
    commands: [
      { command: "start", description: "Open TON FILE" },
      { command: "paysupport", description: "Help with a purchase" },
      { command: "terms", description: "Terms of sale" },
      { command: "help", description: "How it works" },
    ],
  });
  await botApi("setChatMenuButton", { menu_button: { type: "web_app", text: "Open", web_app: { url: appUrl } } });
  await botApi("setMyShortDescription", { short_description: "Every file can be a product. Buy & sell digital files for Telegram Stars." });
  await botApi("setMyDescription", {
    description:
      "TON FILE — a marketplace for digital files inside Telegram. Creators sell 3D assets, presets, templates, footage and code; buyers pay with Telegram Stars and download instantly.",
  });
  const info = await botApi<{ url: string; pending_update_count: number; last_error_message?: string }>("getWebhookInfo");
  return ok({
    bot: { id: me.id, username: me.username },
    usernameEnvMatches: env.botUsername() === me.username,
    webhook: { url: info.url, pending: info.pending_update_count, lastError: info.last_error_message ?? null },
    testEnv: env.telegramTestEnv(),
  });
});
