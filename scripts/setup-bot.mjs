#!/usr/bin/env node
/**
 * Configures the Telegram bot with official Bot API methods:
 *   setWebhook (with secret_token), setMyCommands, setChatMenuButton,
 *   setMyDescription, setMyShortDescription, getWebhookInfo
 * Honors TELEGRAM_TEST_ENV=true (uses https://api.telegram.org/bot<token>/test/…).
 * Usage: npm run bot:setup
 */
import { readFileSync, existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const token = process.env.TELEGRAM_BOT_TOKEN;
const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const testEnv = process.env.TELEGRAM_TEST_ENV === "true";
const missing = [!token && "TELEGRAM_BOT_TOKEN", !appUrl && "NEXT_PUBLIC_APP_URL", !secret && "TELEGRAM_WEBHOOK_SECRET"].filter(Boolean);
if (missing.length) {
  console.error(`Missing: ${missing.join(", ")}`);
  process.exit(1);
}
if (!testEnv && !appUrl.startsWith("https://")) {
  console.error("NEXT_PUBLIC_APP_URL must be https:// in production (HTTP is allowed only in the test environment).");
  process.exit(1);
}
const base = `https://api.telegram.org/bot${token}${testEnv ? "/test" : ""}`;
async function call(method, payload = {}) {
  const res = await fetch(`${base}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const json = await res.json();
  if (!json.ok) throw new Error(`${method}: ${json.description}`);
  console.log(`✓ ${method}`);
  return json.result;
}

await call("setWebhook", {
  url: `${appUrl}/api/telegram/webhook`,
  secret_token: secret,
  allowed_updates: ["message", "pre_checkout_query"],
  drop_pending_updates: false,
});
await call("setMyCommands", {
  commands: [
    { command: "start", description: "Open TON FILE" },
    { command: "paysupport", description: "Help with a purchase" },
    { command: "terms", description: "Terms of sale" },
    { command: "help", description: "How it works" },
  ],
});
await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Open", web_app: { url: appUrl } } });
await call("setMyShortDescription", { short_description: "Every file can be a product. Buy & sell digital files for Telegram Stars." });
await call("setMyDescription", {
  description: "TON FILE — a marketplace for digital files inside Telegram. Creators sell 3D assets, presets, templates, footage and code; buyers pay with Telegram Stars and download instantly.",
});
const info = await call("getWebhookInfo");
console.log(`\nEnvironment: ${testEnv ? "TEST" : "production"}\nWebhook: ${info.url}\nPending updates: ${info.pending_update_count}${info.last_error_message ? `\nLast error: ${info.last_error_message}` : ""}`);
console.log(`\nNext: @BotFather → /mybots → your bot → Bot Settings → Configure Mini App → URL: ${appUrl}`);
