# TON FILE

A Telegram Mini App for selling digital files for TON.

Creators upload a file, set a price in TON and share a link. Buyers open the link in Telegram, connect a wallet with TON Connect and pay. Once the payment is **verified on-chain by the server**, they can download the file through a short-lived private link.

- **Non-custodial.** The buyer signs a single TON Connect transaction. The creator's share goes straight to the creator's wallet, and the platform commission (plus an optional referral reward) goes to the platform and referrer wallets. TON FILE never holds user funds or keys.
- **Server-side verification.** The wallet's "success" callback is never trusted. Access is granted only after the server finds every payment leg on the blockchain.
- **Private storage.** Files live in a private S3-compatible bucket. Uploads and downloads use presigned URLs. A download link expires after 5 minutes.
- **Telegram-native.** initData is validated server-side, the app uses the native back button, haptics, the share sheet and `downloadFile`, deep links open a specific file, and the bot sends sale notifications.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Supabase Postgres · S3-compatible storage (Cloudflare R2 / AWS S3 / MinIO / Supabase Storage) · TON Connect (`@tonconnect/ui-react`) · `@ton/core` · TON Center API v3 · Telegram Mini Apps SDK (`telegram-web-app.js`) · Vercel.

---

## Contents

1. [How payments are verified](#1-how-payments-are-verified)
2. [Security model](#2-security-model)
3. [Project structure](#3-project-structure)
4. [Setup: step by step](#4-setup-step-by-step)
5. [Run locally](#5-run-locally)
6. [Deploy to Vercel](#6-deploy-to-vercel)
7. [Telegram bot setup](#7-telegram-bot-setup)
8. [Testing on testnet → going live on mainnet](#8-testing-on-testnet--going-live-on-mainnet)
9. [Admin dashboard and business settings](#9-admin-dashboard-and-business-settings)
10. [API reference](#10-api-reference)
11. [Known limitations and operating notes](#11-known-limitations-and-operating-notes)

---

## 1. How payments are verified

```
Buyer taps "Buy"
   │
   ▼
POST /api/purchases ─────────────► server creates a payment intent:
                                   • unique reference  TF-XXXXXXXXXXXX
                                   • split computed from admin settings:
                                       seller   = price − commission
                                       platform = commission − referral
                                       referrer = commission × referral share
                                   • recipients taken from the DB (seller payout
                                     wallet, platform wallet, seller's referrer)
                                   • returns the exact TON Connect request
   │
   ▼
tonConnectUI.sendTransaction({ validUntil, network, messages: [
   { address: seller,   amount, payload: comment(reference) },
   { address: platform, amount, payload: comment(reference) },
   { address: referrer, amount, payload: comment(reference) }   // only if any
]})
   │   (the wallet's response is ignored as proof)
   ▼
/pay/:id polls POST /api/purchases/:id/verify every 4 s
   │
   ▼
Server → TON Center v3  GET /api/v3/transactions?account=<recipient>&start_utime=…
   For every missing leg, a destination-side transaction must satisfy ALL of:
   ✓ in_msg is an internal message (has a source)
   ✓ destination == expected recipient
   ✓ text comment == reference      (decoded field, or parsed from the BOC body)
   ✓ value ≥ expected amount
   ✓ not bounced, description.aborted == false
   ✓ tx time ≥ intent creation − 120 s
   ✓ tx hash not already used by another leg
   │
   ▼
Postgres  confirm_purchase_legs(purchase_id, legs)   (one atomic function)
   • SELECT … FOR UPDATE on the purchase row → no concurrent double-processing
   • transactions.tx_hash UNIQUE → a blockchain tx can never be counted twice
   • all required legs present → status = paid, file counters +1 (exactly once)
   • some legs present         → status = partial
   │
   ▼
Download unlocked → POST /api/downloads/:fileId → 5-minute signed URL
```

**Statuses:** `pending` → `paid` (or `partial` when only some legs arrived) → `expired` when nothing arrived within 30 minutes. A late payment for an expired intent still becomes `paid` if it is found. `failed` means money arrived but the buyer already owned the file; an admin should refund it.

**Safety net:** if the buyer closes the app before confirmation, `/api/cron/reconcile` re-checks every open intent from the last 24 hours.

**Why several legs instead of one payment to the platform?** Because then the platform never takes custody of creator funds: no payout queue, no hot wallet with a mnemonic on the server, nothing to drain. TON Connect puts every message in one signed external message. Execution on TON is not atomic across recipients, which is why the app verifies each leg separately and has a `partial` state.

## 2. Security model

| Threat | Mitigation |
|---|---|
| Fake Telegram user ID | The user ID comes **only** from `initData`, validated with HMAC-SHA-256 (`secret = HMAC("WebAppData", bot_token)`) and checked for freshness (24 h) on the server. The app then issues its own signed session (HS256 JWT, 12 h) sent as a Bearer header. Telegram webviews block third-party cookies, so headers are used instead. |
| Fake "payment successful" | The frontend can't mark anything as paid. Only `verifyPurchase()` on the server can, after on-chain checks. |
| Tampered amounts or recipients | The server builds the TON Connect request from DB values. Verification compares against the amounts stored with the intent, so the client can't change them. |
| Double processing / replay | Row lock plus `UNIQUE(tx_hash)` plus `UNIQUE(purchase_id, leg)`. The unique reference ties every on-chain comment to one purchase. |
| Unauthorized downloads | The bucket is private. Each signed URL is issued per request (5 min) and only to the owner or a buyer with `status = paid`. Downloads are rate-limited (30 per day per file) and logged. |
| Malicious uploads | Extensions come from an allow-list. Content-Type is set by the server. Content-Type and Content-Length are signed into the upload URL. After upload the server checks the size and sniffs the magic bytes (`file-type`), rejecting executables. |
| Leaked credentials | The service-role key, S3 keys and bot token are server-only (`import "server-only"`). Only `NEXT_PUBLIC_*` values reach the browser. |
| Direct DB access | RLS is enabled on every table. `anon` has no privileges. `authenticated` can only read its own rows (a JWT `profile_id` claim is required) and can never read `storage_key`. All writes go through the server. |
| Webhook / cron spoofing | The bot webhook checks `X-Telegram-Bot-Api-Secret-Token`. Cron checks `Authorization: Bearer $CRON_SECRET` (constant-time compare). |
| Abuse | Max 15 payment intents per buyer per hour, a 4 s minimum between on-chain checks, 50 uploads per creator per day, and admins can block files and ban users (`profiles.is_banned`). |

## 3. Project structure

```
ton-file/
├─ supabase/migrations/20261209000000_init.sql   schema, RLS, atomic confirmation function
├─ scripts/setup-bot.mjs                          sets webhook, commands, menu button
├─ vercel.json                                    cron for the payment reconciler
├─ .env.example                                   every variable, documented
├─ public/                                        icons
└─ src/
   ├─ app/
   │  ├─ page.tsx                 1  Home / dashboard
   │  ├─ upload/                  2  Upload file
   │  ├─ files/[id]/              3  File details, pricing, share link, sales
   │  ├─ f/[slug]/                4  Public purchase page (deep-link target)
   │  ├─ wallet/                  5  TON wallet connection + payout wallet
   │  ├─ pay/[id]/                6  Payment confirmation (live on-chain status)
   │  ├─ download/[fileId]/       7  Download page
   │  ├─ uploads/                 8  My uploads
   │  ├─ purchases/               9  My purchases (library)
   │  ├─ earnings/               10  Earnings + transaction history
   │  ├─ settings/               11  Settings + referrals
   │  ├─ admin/                      Admin dashboard
   │  ├─ terms/, privacy/            Legal pages (referenced by the TON Connect manifest)
   │  ├─ tonconnect-manifest.json/   Manifest served with absolute URLs
   │  └─ api/                        Backend (see §10)
   ├─ components/                    App shell, UI primitives, providers
   └─ lib/
      ├─ server/                     env, Supabase, sessions, payments, storage, settings
      ├─ ton/                        address utils, comment payloads, TON Center client
      ├─ telegram/                   initData validation, Bot API client
      ├─ client/                     API client, Telegram SDK wrapper, session context
      └─ shared/                     amounts (bigint), deep links, file-type allow-list
```

## 4. Setup: step by step

You need accounts on Supabase, Cloudflare (or any S3 provider), Vercel and Telegram. All of them have free tiers that are enough to start.

### 4.1 Supabase (database)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the whole of `supabase/migrations/20261209000000_init.sql` and run it.
   With the Supabase CLI you can run `supabase link` and then `supabase db push` instead.
3. Go to **Project Settings → API** and copy:
   - Project URL → `SUPABASE_URL`
   - `service_role` secret → `SUPABASE_SERVICE_ROLE_KEY` (server only, never put it in a `NEXT_PUBLIC_` variable)

### 4.2 Storage (Cloudflare R2 recommended: no egress fees)

1. In Cloudflare, go to **R2 → Create bucket**, for example `tonfile-private`. Keep it **private** and don't enable a public URL.
2. Go to **R2 → Manage API tokens → Create token** with **Object Read & Write** on that bucket. Copy the Access Key ID and Secret Access Key.
3. Set `S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
4. **CORS is required.** The browser uploads directly to the bucket. Go to **Bucket → Settings → CORS policy** and add:

```json
[
  {
    "AllowedOrigins": ["https://your-app.vercel.app"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

For local development, add your tunnel URL to `AllowedOrigins` as well.

Using AWS S3: leave `S3_ENDPOINT` empty, set `S3_REGION`, block all public access, and add the same CORS rules.
Using MinIO or Supabase Storage (S3 API): set `S3_FORCE_PATH_STYLE=true`.

### 4.3 TON Center API key

Open [@tonapibot](https://t.me/tonapibot) in Telegram and get a key for **testnet** first, then one for mainnet. Set it as `TONCENTER_API_KEY`. Without a key you are limited to 1 request per second, which is fine for a demo but not for production.

### 4.4 Telegram bot

See [§7](#7-telegram-bot-setup).

### 4.5 Secrets

```bash
openssl rand -base64 48   # SESSION_SECRET
openssl rand -hex 32      # TELEGRAM_WEBHOOK_SECRET
openssl rand -hex 32      # CRON_SECRET
```

Copy `.env.example` to `.env.local` and fill everything in. If something is missing, the app opens a **"Finish setup"** screen that lists exactly which variables are absent (names only, never values). `GET /api/health` reports the same information.

## 5. Run locally

Requirements: Node.js 20.9+ (22 recommended).

```bash
npm install
cp .env.example .env.local      # fill it in
npm run dev                     # http://localhost:3000
```

**Inside Telegram (recommended).** Telegram only opens HTTPS Mini Apps, so expose your dev server with a tunnel:

```bash
npx cloudflared tunnel --url http://localhost:3000     # or: ngrok http 3000
```

Put the tunnel URL in `NEXT_PUBLIC_APP_URL`, add it to the bucket CORS rules, run `npm run bot:setup`, and point the bot's Mini App URL at it (§7).

**In a normal browser (UI work only).** Set `ALLOW_DEV_LOGIN=true` and you'll get a **"Continue as test user"** button. This is disabled automatically in production builds.

Other scripts: `npm run typecheck` and `npm run build`.

## 6. Deploy to Vercel

1. Push the project to GitHub, then go to **vercel.com → Add New → Project → Import**. The framework preset is detected automatically (Next.js).
2. In **Settings → Environment Variables**, add every variable from `.env.example` for Production (and Preview if you use it). Set `NEXT_PUBLIC_APP_URL` to your production domain.
3. Deploy. Then:
   - open `https://<domain>/api/health` and check that it shows `"ready": true`;
   - open `https://<domain>/tonconnect-manifest.json` and check that the URLs are absolute and correct;
   - add the domain to the bucket CORS rules;
   - run `npm run bot:setup` locally with the production values (or set them in your shell first).
4. **Cron.** `vercel.json` schedules `/api/cron/reconcile` once a day, which is the Hobby-plan limit. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. For faster recovery of abandoned payments:
   - on Pro, change the schedule to `*/5 * * * *`; or
   - use any external scheduler (cron-job.org, GitHub Actions, Upstash QStash) to call `GET https://<domain>/api/cron/reconcile` with the header `Authorization: Bearer <CRON_SECRET>` every few minutes.

   The main flow doesn't depend on cron, because the payment screen verifies live.

> `NEXT_PUBLIC_*` variables are baked in at build time. Redeploy after changing them.

## 7. Telegram bot setup

1. In [@BotFather](https://t.me/BotFather), send `/newbot` and copy the token into `TELEGRAM_BOT_TOKEN`. Put the username (without `@`) into `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`.
2. Go to **/mybots → your bot → Bot Settings → Configure Mini App → Enable Mini App** and set the URL to `NEXT_PUBLIC_APP_URL`. This creates the bot's **Main Mini App**, so links like `https://t.me/<bot>?startapp=f_<slug>` open the right file.
   - Optional: create a Direct Link Mini App with `/newapp` and put its short name into `NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME`. Links then look like `https://t.me/<bot>/<short>?startapp=…`.
3. Run:
   ```bash
   npm run bot:setup
   ```
   This calls `setWebhook` (with your secret token), `setMyCommands` and `setChatMenuButton`, and prints `getWebhookInfo`.
4. Put your own Telegram user ID into `ADMIN_TELEGRAM_IDS` (you can get it from [@userinfobot](https://t.me/userinfobot)) and redeploy.

**Deep-link format** (`startapp` → `start_param`):

| Link | Meaning |
|---|---|
| `?startapp=f_<slug>` | open the file's purchase page |
| `?startapp=f_<slug>-r_<code>` | same, plus a referral code (creators' share links include theirs) |
| `?startapp=r_<code>` | referral invite |

A referral is recorded when a **new** user's first validated session carries `r_<code>`. The referrer then earns `referral share × commission` on every sale made by the referred creator, paid on-chain inside the buyer's transaction. The referrer needs a payout wallet for this.

## 8. Testing on testnet → going live on mainnet

**Testnet run-through:**

1. Use `NEXT_PUBLIC_TON_NETWORK=testnet` and a testnet TON Center key.
2. Use a wallet that supports testnet (for example Tonkeeper or MyTonWallet in testnet mode; check your wallet's docs for how to switch) and get test TON from [@testgiver_ton_bot](https://t.me/testgiver_ton_bot).
3. In `/admin`, set the **platform wallet** (a testnet address) and a commission.
4. Creator account: open **Wallet**, connect a wallet, tap **"Use connected wallet for payouts"**, then upload a file.
5. Buyer account (a second Telegram account): open the share link, tap **Connect wallet & buy**, confirm in the wallet, and watch `/pay/:id` move from confirming to paid, then download.
6. Check the transactions on testnet.tonviewer.com. Each recipient got its amount with comment `TF-…`.

**Mainnet checklist:**

- [ ] `NEXT_PUBLIC_TON_NETWORK=mainnet`, a mainnet TON Center key, redeploy
- [ ] Platform wallet re-set in `/admin` to a **mainnet** address
- [ ] Creators re-connect payout wallets (testnet and mainnet addresses differ in flags)
- [ ] Real Terms / Privacy text in `src/app/terms` and `src/app/privacy`
- [ ] Bucket CORS limited to your production origin
- [ ] Cron running every few minutes (Pro plan or an external scheduler)
- [ ] Supabase backups enabled; Vercel log drains / alerts if you want them

## 9. Admin dashboard and business settings

Open **Settings → Admin dashboard**. It is visible only to IDs listed in `ADMIN_TELEGRAM_IDS`.

- **Commission %** (0–50%). The platform's cut of each sale.
- **Referral share %** of the commission, paid to the seller's referrer.
- **Platform wallet.** Receives the commission. It is required when commission is above 0; until it is set, purchases return "payments not configured".
- **Max file size** and **min price**.
- **Sales enabled.** A global kill-switch.
- **Needs review.** `partial` or `failed` payments, with a button to force an on-chain re-check.
- **Moderation.** Block or restore a file. Blocking removes access for everyone, buyers included.

Changes apply to **new** payment intents. Open intents keep the split they were created with, so verification always matches what the buyer signed.

## 10. API reference

Every endpoint except health, config and public file data requires `Authorization: Bearer <session>`. Errors look like `{ "error": "code", "message": "…" }`.

| Method & path | Purpose |
|---|---|
| `GET /api/health` | Config readiness (missing variable *names*), network |
| `GET /api/config` | Public settings: network, commission, limits |
| `POST /api/auth/telegram` `{initData}` | Validate initData → session token |
| `POST /api/auth/dev` | Dev-only login (`ALLOW_DEV_LOGIN`, non-production) |
| `GET/PATCH /api/me` | Profile; set or remove payout wallet, notifications |
| `GET /api/files` | My uploads |
| `POST /api/files` | Create draft + presigned upload URL |
| `POST /api/files/:id/complete` | Verify the upload (size, magic bytes) → publish |
| `GET/PATCH/DELETE /api/files/:id` | Owner view with sales / edit / delete |
| `GET /api/public/files/:slug` | Public product data + viewer state |
| `GET /api/purchases` · `POST /api/purchases` `{slug, buyerWallet}` | My purchases · create payment intent (returns the TON Connect request) |
| `GET /api/purchases/:id` | Status, legs, TON Connect request while payable |
| `POST /api/purchases/:id/verify` | On-chain verification (idempotent, throttled) |
| `GET /api/downloads/:fileId` · `POST` | Download screen data · issue a 5-minute signed URL |
| `GET /api/earnings` | Totals, 30-day series, transaction history |
| `GET /api/admin/overview` · `PATCH /api/admin/settings` | Admin stats · settings |
| `PATCH /api/admin/files/:id` · `POST /api/admin/purchases/:id/verify` | Moderation · force re-check |
| `POST /api/telegram/webhook` | Bot updates (secret-token protected) |
| `GET /api/cron/reconcile` | Re-verify open intents (Bearer `CRON_SECRET`) |
| `GET /tonconnect-manifest.json` | TON Connect manifest |

## 11. Known limitations and operating notes

- **Wallet message limit.** The app sends at most 3 messages. Common wallets (Tonkeeper, MyTonWallet, Telegram Wallet) support at least 4.
- **Partial payments.** If a buyer's wallet runs out of balance mid-transaction, only some legs may arrive. The purchase stays `partial`, the buyer sees it, and admins can re-check. Refunds on TON are manual: send the funds back from the receiving wallet.
- **Payout-wallet ownership** is not proven with `ton_proof`. A creator can only redirect their *own* income, so this is a low risk. If you want proof, add `ton_proof` verification to `PATCH /api/me`.
- **Indexing delay.** TON Center usually indexes a transaction within seconds. The payment screen polls for 6 minutes, and the reconciler covers 24 hours.
- **Large files.** Uploads go straight from the browser to storage (no Vercel body limit). The default cap is 500 MB, configurable in admin. Very large uploads on mobile depend on the user's connection.
- **Previews** are metadata only (type, size, description). If you want watermarked image or audio previews, add a second, public "preview" object per file.
- **Jettons (USDT)** are not supported. Payments are in native TON only.
