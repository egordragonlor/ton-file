# TON FILE 2.0

**Deals for freelancers and designers: share the work, collect revisions, get paid.**

> **3.0:** TON FILE is now a deal-management Mini App. A freelancer creates a deal, uploads work and sends a link. The client reviews watermarked previews, requests revisions or approves and pays in Stars, and the originals unlock. Earnings can be withdrawn to a TON wallet. See [docs/DEALS.md](docs/DEALS.md). The marketplace below is still available at `/explore`.

TON FILE is a Telegram Mini App for digital file commerce. Creators upload digital products, set a price in **Telegram Stars**, share a link and get sales. Buyers discover, pay and download without leaving Telegram.

Built for 3D artists, motion designers, video editors, graphic designers and developers.

> **2.0 vs 1.0.** Version 1 sold files for TON through TON Connect. Telegram requires that digital goods sold inside Telegram are paid **only in Stars** (`XTR`). 2.0 therefore uses the Bot Payments API with Stars and removes TON payments entirely. Creator revenue is tracked in an auditable ledger and settled manually, because the Bot API cannot send Stars to users. See [docs/PAYMENTS.md](docs/PAYMENTS.md).

## Highlights

| Area | What's inside |
|---|---|
| Marketplace | Home with featured, popular and fresh products; categories; full-text search with sort and pagination; creator storefronts; bundles; product galleries |
| Checkout | `createInvoiceLink` (XTR) → `WebApp.openInvoice` → `pre_checkout_query` validation → `successful_payment` → access. Idempotent, row-locked, auto-refunds anything that can't be honoured |
| Delivery | Private Supabase Storage bucket. 5-minute signed links, per-file download limits and logs, Telegram `downloadFile` |
| Studio | Dashboard (net revenue, orders, conversion, 30-day chart, activity); product editor with drag-and-drop upload, covers, categories, bundles; per-product analytics; earnings ledger; storefront editor |
| Trust & safety | Upload quarantine (magic-byte checks plus an optional external scanner), reports, pre-moderation, removal, suspensions, RBAC (user/moderator/admin), audit log |
| Admin | Overview, review queue, products, orders and refunds, raw payment events, reports and `/paysupport` tickets, users and roles, creator balances and settlements, settings, audit |
| Telegram-native | initData auth, MainButton, BackButton, haptics, share sheet, deep links (`p_`, `s_`, `r_`), bot commands `/start /paysupport /terms /help`, sale notifications |
| i18n | English, Українська, Русский (auto-detected, switchable) |
| Demo | `npm run demo:seed` creates a labelled demo catalogue for testing in Telegram's **test environment** |

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Motion (Framer Motion) · Supabase (Postgres + Storage) · Telegram Mini Apps SDK + Bot API · Vercel.

## Documentation
- [docs/DEALS.md](docs/DEALS.md): freelance deal flow (create → preview → revisions → approve & pay), wallet and TON payouts
- [docs/PAYMENTS.md](docs/PAYMENTS.md): Stars flow, idempotency, refunds, creator economics
- [docs/DATABASE.md](docs/DATABASE.md): schema, functions, RLS
- [docs/SECURITY.md](docs/SECURITY.md): security checklist
- [docs/TELEGRAM_BOT.md](docs/TELEGRAM_BOT.md): bot configuration
- [docs/DEMO.md](docs/DEMO.md): demo mode and reviewer guide
- [docs/PHASES.md](docs/PHASES.md): what was built in each phase, and the tests

## Quick start (local)

Requirements: Node.js 20.9+ (22 recommended) and a Supabase project.

```bash
npm install
cp .env.example .env.local        # fill it in (see below)
npm run dev                       # http://localhost:3000
npm test                          # unit tests
```

1. **Supabase:** in the SQL Editor, run `supabase/migrations/20261209100000_tonfile_v2.sql`. It creates the tables, functions, RLS and both storage buckets.
   If you previously ran the v1 (TON) migration, run `supabase/reset_v1.sql` first.
2. **Env:** set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` (`openssl rand -base64 48`), `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`) and `ADMIN_TELEGRAM_IDS` (your Telegram ID).
   If something is missing, the app opens a **Finish setup** screen listing the missing variable names.
3. **Inside Telegram:** expose the dev server (`npx cloudflared tunnel --url http://localhost:3000`), set `NEXT_PUBLIC_APP_URL` to the tunnel URL, and run `npm run bot:setup`.
4. **UI only, in a browser:** set `ALLOW_DEV_LOGIN=true`. The landing screen then offers *Dev: creator* and *Dev: buyer*.

## Deploy to Vercel

1. Push to GitHub, then go to vercel.com → **Add New → Project → Import**. The Next.js preset is detected.
2. Add every variable from `.env.example` under **Settings → Environment Variables**. Set `NEXT_PUBLIC_APP_URL` to the production domain.
3. Deploy, then open `https://<domain>/api/health` and check that it shows `"ready": true`.
4. Run `npm run bot:setup` with the production env, and point the BotFather Mini App URL at the domain.
5. Open the bot, tap **Open**, and you're live.

`NEXT_PUBLIC_*` values are baked in at build time, so redeploy after changing them. No cron jobs are required: orders expire lazily, and the earnings hold is computed from timestamps.

**Supabase Storage limits:** the free plan caps each file at **50 MB** (matching the default `max_file_size_mb`). Raise both the Supabase global limit and **Admin → Settings → Max file** on paid plans.

## Project structure

```
supabase/migrations/…_tonfile_v2.sql   schema, RLS, payment/ledger functions, buckets
supabase/reset_v1.sql                  drop v1 objects (only if v1 was applied)
scripts/setup-bot.mjs                  webhook, commands, menu button, descriptions
scripts/demo-seed.mjs                  labelled demo catalogue (+ --clean)
tests/core.test.ts                     unit tests (initData, links, split, upload inspection)
tests/payments.sql                     DB tests (idempotency, ledger, settlement, refunds)
tests/deals.test.ts                    unit tests (deal links, price conversion, TON address, input)
tests/deals.sql                        DB tests (deal payment state machine, payouts)
src/app/
  page.tsx                Home / discovery
  search/                 Search & categories
  p/[slug]/               Product page + Stars checkout
  checkout/[orderId]/     Payment status / order confirmation
  library/, library/[id]  My purchases, history, downloads
  s/[handle]/             Creator store
  studio/                 Creator dashboard
  studio/new/             Upload product
  studio/products/[id]/   Edit, files, bundle, analytics, delete
  studio/earnings/        Earnings ledger & settlements
  studio/store/           Storefront editor
  settings/               Account, language, notifications, referrals, support
  admin/                  Admin panel (RBAC)
  terms/, privacy/        Legal templates
  api/…                   Server routes (auth, catalog, studio, orders, downloads, admin, telegram/webhook, scan/callback)
src/lib/server/           env, sessions/RBAC, Supabase, storage, scan, commerce (payments), audit, rate limit
src/lib/telegram/         initData validation, Bot API client
src/lib/client/           API client, session, i18n, Telegram SDK helpers, MainButton hook
src/components/           shell, product cards, editor, UI primitives
```

## License & legal
The Terms and Privacy pages are templates. Replace them with reviewed text before launch. Creator payouts are manual, and the product does not promise withdrawals (see PAYMENTS.md).
