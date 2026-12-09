# Demo mode & review guide

## What the reviewer can do
1. Open the Mini App and browse the marketplace: featured, categories, search, creator store.
2. Upload a sample file and create a product (Sell → files, cover, title, category, price in Stars → Publish).
3. Open the product page as another account and share it.
4. Buy it with **Telegram Stars in Telegram's official test environment**, then watch the checkout screen move from *Confirming* to *Payment confirmed*.
5. Open Library → download the file through a 5-minute private link.
6. As admin: see the order in Admin → Orders, refund it, and watch access disappear and the creator ledger reverse.

**No payment is ever simulated.** Status changes only when Telegram sends `successful_payment`.

## Setup (test environment)
1. Create a **test account** (from Telegram's docs):
   - iOS: tap **Settings** 10 times → Accounts → Login to another account → **Test**.
   - Telegram Desktop: ☰ Settings → Shift + Alt + right-click **Add Account** → **Test Server**.
   - macOS: click **Settings** 10 times to open the Debug Menu → ⌘ + click **Add Account**.
2. In that test account, open the test environment's @BotFather and create a bot and a Mini App (`/newapp`, short name `app`).
3. Deploy a separate Vercel project (or Preview) with:
   ```
   TELEGRAM_TEST_ENV=true
   TELEGRAM_BOT_TOKEN=<test bot token>
   NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=<test bot username>
   NEXT_PUBLIC_DEMO_MODE=true
   ```
   (In the test environment Telegram also allows plain-HTTP Mini App URLs, which is handy with a local tunnel.)
4. Run `npm run bot:setup`. It detects `TELEGRAM_TEST_ENV` and uses `/bot<token>/test/…`.
5. Run `npm run demo:seed` to create the **"TON FILE Demo Studio"** with labelled demo products (1–3 Stars, generated PDF and .cube files, plus a bundle).
6. Remove the demo data later with `npm run demo:seed -- --clean`.

## Labels
- With `NEXT_PUBLIC_DEMO_MODE=true`, a **DEMO** badge appears in the header plus a banner on Home, and demo products carry a **DEMO** tag. Without it, demo products are hidden from the catalogue.
- With `TELEGRAM_TEST_ENV=true`, a **TEST** badge appears in the header and admin, and orders are flagged `is_test_env`.

## Local development without Telegram
`ALLOW_DEV_LOGIN=true npm run dev` → the outside-Telegram screen shows **Dev: creator** and **Dev: buyer** (Telegram IDs 1 and 2). Use it for UI work only. Checkout needs Telegram, because invoices open in the Telegram client.
