# Security checklist

## Identity & sessions
- [x] Telegram `initData` is validated server-side with HMAC-SHA-256 (`secret = HMAC("WebAppData", bot_token)`), using a constant-time compare and a 24 h freshness window.
- [x] User IDs are taken **only** from validated initData. The client never sends a user ID.
- [x] The app session is an HS256 JWT (12 h), sent as a `Bearer` header (Telegram webviews block third-party cookies).
- [x] Role and suspension are re-read from the DB on every request, so suspensions take effect immediately.
- [x] Dev login is isolated: it requires `NODE_ENV !== production` **and** `ALLOW_DEV_LOGIN=true`, uses Telegram IDs 1–999 only, and returns 404 in production builds.

## Payments
- [x] Access is granted only on the `successful_payment` webhook. The client callback is never trusted.
- [x] The webhook is authenticated with `X-Telegram-Bot-Api-Secret-Token` (constant-time compare).
- [x] Pre-checkout validates order, buyer, amount, currency, expiry, availability and ownership within 10 s.
- [x] Processing is idempotent (unique charge ID), row-locked, and charges that can't be honoured are auto-refunded.
- [x] `telegram_payment_charge_id` is stored for every charge, and refunds use `refundStarPayment`.
- [x] `/paysupport` and `/terms` are implemented.

## Files
- [x] Paid files live in a **private** Supabase Storage bucket. Paths are random and never returned to clients.
- [x] Uploads go through one-time signed upload URLs. Name, size, type and per-product count are validated before an upload URL is issued.
- [x] Content-Type comes from a server allow-list, not from the browser.
- [x] Quarantine: files start as `pending`. Magic bytes are sniffed: executables (PE/ELF/Mach-O/APK/…) are rejected, and formats with signatures must match their extension. An optional external scanner (`SCAN_WEBHOOK_URL`, async callback with a secret) can be plugged in. Products can't be published with files that are still pending or rejected.
- [x] Downloads use signed URLs that expire after **5 minutes** with `Content-Disposition: attachment`. They are issued only to the owner, a paid buyer (directly or via a bundle) or staff. Downloads are limited to 25 per file per user per day and logged with IP and UA.
- [x] Removed (moderated) products are blocked for everyone except staff.
- [x] Images go to a separate public bucket restricted to image MIME types and 5 MB, and their magic bytes are verified.

## Abuse & moderation
- [x] Rate limits: an in-memory sliding window on hot endpoints, plus DB-enforced limits on orders per hour, uploads, products per day, reports per day and downloads per day.
- [x] Content reports cover illegal content, copyright, malware, scam and other. Moderation can remove, restore or feature products, require pre-moderation, and suspend accounts (which hides their catalogue).
- [x] RBAC: user / moderator / admin. Refunds, settlements, settings, payments and audit are admin-only. `ADMIN_TELEGRAM_IDS` bootstraps admins.
- [x] Every privileged action is written to `admin_actions`.

## Secrets & headers
- [x] The service-role key, bot token and secrets are server-only (`import "server-only"`). Only `NEXT_PUBLIC_*` reaches the browser.
- [x] Responses use `X-Content-Type-Options: nosniff`, a `Referrer-Policy`, CSP `frame-ancestors` limited to Telegram, and `no-store` on APIs.
- [x] RLS is enabled on every table. `anon` has nothing. Storage paths are excluded by column grants.

## Before launch
- [ ] Rotate any token that was ever shared in chat or committed.
- [ ] Replace the Terms and Privacy templates with reviewed legal text.
- [ ] Decide and document creator settlement terms. Payouts are manual (see PAYMENTS.md).
- [ ] Connect a real malware scanner, or keep `moderation_required = true`.
- [ ] Enable Supabase backups and Vercel log drains.
