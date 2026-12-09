# Telegram bot configuration

## 1. Create the bot
1. In [@BotFather](https://t.me/BotFather), send `/newbot`. Put the token in `TELEGRAM_BOT_TOKEN` (**secret**) and the username in `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`.
2. Create the Mini App with `/newapp`: pick the bot, set the URL to your `NEXT_PUBLIC_APP_URL` and the short name to `app`. Put the short name in `NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME`.
   Links then look like `https://t.me/<bot>/app?startapp=p_<slug>`.
3. Optional but recommended: in **Bot Settings → Configure Mini App**, set the same URL as the **Main Mini App**. This adds the "Open" button on the bot profile.

## 2. Configure webhook & commands
With your env vars set (`.env.local` or the shell):

```bash
npm run bot:setup
```

This calls `setWebhook` (URL `/api/telegram/webhook`, `secret_token`, `allowed_updates: ["message","pre_checkout_query"]`), `setMyCommands` (`/start`, `/paysupport`, `/terms`, `/help`), `setChatMenuButton`, `setMyDescription` and `setMyShortDescription`, then prints `getWebhookInfo`.

## 3. Payments
Telegram Stars needs **no payment provider**. The invoice uses `currency: "XTR"` and an empty `provider_token`. Nothing to configure in BotFather.

## 4. Deep links

| Link | Opens |
|---|---|
| `t.me/<bot>/app?startapp=p_<slug>` (also `product_<slug>`) | Product page |
| `t.me/<bot>/app?startapp=s_<handle>` (also `store_<handle>`) | Creator store |
| `t.me/<bot>/app?startapp=r_<code>` | Home; records the referral for new users |
| combined: `p_<slug>-r_<code>` | Product + referral |

## 5. Bot commands
- `/start [param]` — welcome message with an "Open TON FILE" button. Payloads open the product or store.
- `/paysupport [text]` — required by Telegram for payment bots. Without text it lists recent purchases and explains how to write. With text it creates a ticket in Admin → Reports.
- `/terms` — terms of sale summary and link.
- `/help`.

## 6. Test environment
For safe payment testing, create **another** bot in the test environment's @BotFather, set `TELEGRAM_TEST_ENV=true` and use that bot's token. See [DEMO.md](DEMO.md).
