#!/usr/bin/env node
/**
 * Configures the Telegram bot for TON FILE using official Bot API methods:
 *   setWebhook, setMyCommands, setChatMenuButton, getWebhookInfo
 * Usage: npm run bot:setup   (reads .env.local / .env or the process env)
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

const missing = [
  !token && "TELEGRAM_BOT_TOKEN",
  !appUrl && "NEXT_PUBLIC_APP_URL",
  !secret && "TELEGRAM_WEBHOOK_SECRET",
].filter(Boolean);
if (missing.length) {
  console.error(`Missing: ${missing.join(", ")}`);
  process.exit(1);
}
if (!appUrl.startsWith("https://")) {
  console.error("NEXT_PUBLIC_APP_URL must be https:// (Telegram requires HTTPS)");
  process.exit(1);
}

async function call(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`${method}: ${json.description}`);
  console.log(`✓ ${method}`);
  return json.result;
}

await call("setWebhook", {
  url: `${appUrl}/api/telegram/webhook`,
  secret_token: secret,
  allowed_updates: ["message"],
  drop_pending_updates: true,
});
await call("setMyCommands", {
  commands: [
    { command: "start", description: "Open TON FILE" },
    { command: "help", description: "How it works" },
  ],
});
await call("setChatMenuButton", {
  menu_button: { type: "web_app", text: "Open", web_app: { url: appUrl } },
});
const info = await call("getWebhookInfo");
console.log(`\nWebhook: ${info.url}\nPending updates: ${info.pending_update_count}${info.last_error_message ? `\nLast error: ${info.last_error_message}` : ""}`);
console.log("\nNext: in @BotFather → /mybots → your bot → Bot Settings → Configure Mini App → set the URL to", appUrl);
