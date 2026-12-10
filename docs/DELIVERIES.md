# Deliveries (2.1)

TON FILE 2.1 turns the app into a **file delivery and payment tool for creative professionals**. A creator uploads a finished project, sets a price in Telegram Stars, and sends **one private link**. The client previews the work, taps **Approve & pay**, and the original files unlock once Telegram confirms the payment.

The marketplace from 2.0 is still in the code base and reachable from **Profile → Marketplace / Marketplace studio**, but it is no longer in the main navigation.

## How it is built

A delivery is a `products` row with `kind = 'delivery'`. It reuses the whole 2.0 pipeline unchanged: private storage, quarantine scan, Stars invoices, `pre_checkout_query` validation, idempotent `record_successful_payment`, the earnings ledger, refunds, download limits and download logs.

Migration: `supabase/migrations/20261210120000_deliveries.sql`. It is additive and idempotent: run it after the 2.0 migration.

| Column | Meaning |
|---|---|
| `products.kind` | `listing` (marketplace) or `delivery` |
| `products.client_contact` | Telegram username or e-mail, shown to the creator only |
| `products.delivery_expires_at` | After this moment the link can't be paid (clients who already paid keep access) |
| `product_files.role` | `original` (unlocks after payment) or `preview` (watchable before payment) |

## Statuses

Derived on the server in `src/lib/server/deliveries.ts`, never stored:

| Status | When |
|---|---|
| Draft | not published yet |
| Processing | a file is still being scanned, or the delivery is in moderation |
| Awaiting payment | link is live, nobody has paid |
| Paid | the client paid, no original downloaded yet |
| Delivered | the client paid and downloaded an original |
| Expired | the link expired before payment |
| Disabled | the creator turned the link off (or moderation removed it) |

## Preview protection (server-side)

- Original files are **only** served by `POST /api/downloads/[fileId]`, which requires the creator, staff, or a **paid** order (`productAccess`). Nothing in the client UI can bypass this.
- Previews are served by `POST /api/deliveries/[slug]/preview/[fileId]`, which refuses anything whose `role` is not `preview`, files that are not scanned clean, unpublished deliveries and expired links. URLs are signed for 30 minutes.
- Previews are files the creator prepares (a low-res or watermarked MP4, an image, audio or a PDF). Vercel functions can't transcode video, so the app does not generate watermarked previews itself.
- A delivery is for one client: once it is paid, `createOrder` and `pre_checkout_query` reject any further payment (`delivery_paid`).
- RLS: published deliveries are **not** readable through the public `products` policy. Only listings are public. Clients reach a delivery only through the server, which needs the unguessable slug.

## Payments

Payments stay in **Telegram Stars** (`XTR`), as in 2.0: Telegram requires Stars for digital goods and services sold inside Mini Apps. The design brief asked for TON/USDT. That was deliberately not implemented (see [PAYMENTS.md](PAYMENTS.md)).

## API

| Route | Who | Purpose |
|---|---|---|
| `GET /api/studio/deliveries` | creator | list with statuses + dashboard figures |
| `POST /api/studio/deliveries` | creator | create a delivery draft (`title, client_contact, price_stars, expires_in_days, description`) |
| `GET /api/studio/deliveries/[id]` | creator | one delivery + its transactions |
| `GET /api/studio/transactions` | creator | totals, 30-day series, history with Telegram charge IDs |
| `GET /api/studio/pulse` | creator | header balance + latest payment events |
| `GET /api/deliveries/[slug]` | anyone with the link | client presentation |
| `POST /api/deliveries/[slug]/preview/[fileId]` | anyone with the link | signed preview URL |

Uploads, edits, publishing and deleting reuse `/api/studio/products/[id]/…`. `POST …/files` now accepts `role: "preview"` (deliveries only, max 3 previews, video/image/audio/PDF).

Deep link: `startapp=d_<slug>` opens `/d/<slug>`.

## Screens

| Route | Screen |
|---|---|
| `/` | Dashboard: greeting, Upload delivery, totals, earnings, pending, storage, recent deliveries |
| `/deliveries` | All deliveries with status filters and quick actions (copy, share, client view) |
| `/deliveries/new` | Delivery HUD: files, preview, cover, client, price, expiry → animated upload (speed, ETA), scan, link, QR |
| `/deliveries/[id]` | Manage: link and QR, status, expiry (+7 days), files, transactions, disable or delete |
| `/d/[slug]` | Client preview mode: cinematic preview, creator, files locked, Approve & pay, success animation, downloads, transaction |
| `/transactions` | Revenue, 30-day chart, successful / pending / refunded, history with charge IDs |
| `/settings` | Profile, language, account links, marketplace, notifications, referrals, support |
