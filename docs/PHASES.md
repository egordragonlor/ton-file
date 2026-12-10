# Build log by phase

**Phase 1: repository inspection.** The v1 code base (TON payments) was a Next.js 16 app with Supabase and S3. Reused: initData validation, session/JWT, HTTP/error helpers, env/config flow, Telegram SDK wrapper, UI primitives and design system, toast, file-type allow-list. Removed: TON Connect, TON payment verification, S3 driver, wallet/pay pages (non-compliant for digital goods).

**Phase 2: architecture & schema.**
- Files: `supabase/migrations/20261209100000_tonfile_v2.sql`, `supabase/reset_v1.sql`, `docs/DATABASE.md`.
- Built: 16 tables (the 13 requested plus `bundle_items`, `creator_settlements`, `platform_settings`), enums, indexes, generated search vector, RLS everywhere, atomic SQL functions for payments, refunds, settlements and balances, and storage buckets.
- Tested: migration applied to Postgres 16, and `tests/payments.sql` passes.

**Phase 3: interface.** Pages: home, search, product, checkout, library, download, store, studio (dashboard, new, products, manage, earnings, store), settings, admin, terms, privacy. Components: shell/nav, product cards, editor, sheet, tabs, bars, badges, stars, category icons. i18n covers EN, UK and RU. Checked visually by screenshotting all screens (mobile 390×844) with mocked data, with zero runtime errors.

**Phase 4: auth & Telegram.** `/api/auth/telegram` validates initData server-side. `/api/auth/dev` provides isolated dev identities. RBAC lives in `session.ts`. Deep links are parsed in `links.ts`. MainButton, BackButton and haptics are wired in. Tested in `tests/core.test.ts`: valid, tampered, wrong-token and stale initData.

**Phase 5: upload & private storage.** The flow is: signed upload URL → client PUT → confirm (size check) → quarantine scan → clean / rejected. Covers go to a public bucket with magic-byte verification. Tested: executable, disguised and valid file cases.

**Phase 6: Telegram Stars checkout.** Built with `createInvoiceLink` (XTR), pre-checkout validation, `successful_payment` recording, auto-refunds, mirroring of `refunded_payment`, and `/paysupport` and `/terms`. Tested: the SQL suite plus a concurrency run (12 parallel deliveries → exactly one paid; duplicates flagged for refund). Webhook auth was checked as well: 403 without a secret, 200 with it.

**Phase 7: secure downloads.** Access requires owner / paid buyer / bundle / staff. Signed URLs live 5 minutes, downloads are limited per day, and every download is logged.

**Phase 8: creator dashboard & admin.** Studio overview, per-product analytics and the earnings ledger. Admin has overview, review queue, products moderation, orders and refunds, payments log, reports, users and roles, creator settlements, settings and audit log.

**Phase 9: tests.**
- `npm test`: 5 unit test groups pass.
- `tests/payments.sql`: passes.
- `npm run typecheck` and `npm run build`: clean.
- Endpoint guards: unauthenticated requests get 401, dev login gets 404 in production, and the webhook and scan callback reject requests without secrets.

**Phase 10: deployment.** `.env.example`, README, docs/* and the bot and demo scripts.


**Phase: 3.0 freelance deals.** Deal flow, client presentation page, watermarked previews, revision rounds, Stars checkout for deals, Wallet with TON Connect and payout requests, Portfolio, new navigation and design system. Tests: `tests/deals.test.ts` and `tests/deals.sql` pass, alongside the existing `tests/core.test.ts` and `tests/payments.sql`. `npm run build` passes.
