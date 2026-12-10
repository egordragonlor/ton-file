# Database architecture

The migration is `supabase/migrations/20261209100000_tonfile_v2.sql`. It uses UUID primary keys, foreign keys, timestamps, indexes, RLS on every table, and creates the storage buckets.

```
profiles ─┬─< creator_profiles (1:1 storefront)
          ├─< products ─┬─< product_files   (private bucket paths, scan status)
          │             ├─< product_images  (public covers)
          │             └─< bundle_items >── products
          ├─< orders >── products            (one checkout attempt; payload = order id)
          │     └─< payments                 (append-only Telegram charge/refund events)
          ├─< creator_earnings               (append-only signed ledger)
          │     └── creator_settlements      (manual payout records)
          ├─< download_logs
          ├─< referrals (referrer → referred)
          ├─< reports (content + payment support)
          └─< admin_actions (audit trail)
categories · platform_settings (single row)
```

| Table | Purpose |
|---|---|
| `profiles` | One row per Telegram user, keyed by `telegram_id`, which comes only from validated initData. Holds role (`user/moderator/admin`), suspension, locale, notification prefs, terms acceptance and referral code |
| `creator_profiles` | Public store: unique `handle`, display name, bio, verified flag |
| `categories` | Seeded taxonomy (3D, Motion, Video, Design, Code, Audio, Fonts, Templates, Presets, Guides, Other) |
| `products` | Listing: price in Stars (1–100 000), status `draft → pending_review → published / unpublished / removed`, bundle/featured/demo flags, counters, generated `search_vector` (GIN) |
| `bundle_items` | Products included in a bundle (same creator; enforced in the API) |
| `product_files` | Private storage path (never exposed), original name, MIME (server-decided), size, `scan_status` (`pending/clean/rejected`) |
| `product_images` | Public cover/preview images (max 6) |
| `orders` | Checkout: amount, commission, platform fee, referrer and creator amounts (sum enforced by CHECK), status, expiry. Partial unique index: one paid order per buyer and product |
| `payments` | Every `successful_payment` / refund with charge IDs and outcome. `UNIQUE(charge_id, kind)` provides idempotency |
| `creator_earnings` | Signed ledger entries: `sale`, `referral`, `refund`, `settlement`, `adjustment` with `available_at` |
| `creator_settlements` | Off-platform payouts recorded by admins (method, reference, note, who) |
| `download_logs` | Who downloaded which file, how they got access, IP and UA |
| `referrals` | Referrer → referred (recorded on first login via `r_<code>`) |
| `reports` | Content reports and `/paysupport` tickets with resolution workflow |
| `admin_actions` | Audit log of every privileged action |
| `platform_settings` | Commission, referral share, hold days, price and file limits, moderation switch, sales kill-switch |

## Functions (service role only)

| Function | What it does |
|---|---|
| `record_successful_payment(...)` | Idempotent, row-locked payment application. Returns `paid`, `duplicate_event`, `duplicate_order`, `already_owned`, `mismatch` or `order_not_found` |
| `record_refund(...)` | Marks the order refunded, reverses ledger entries, logs the admin action |
| `record_settlement(...)` | Advisory-locked per creator; rejects amounts above the available balance |
| `creator_balance(uuid)` | Returns pending / available / settled / lifetime |
| `admin_stats()` | Dashboard aggregates |
| `increment_product_views(uuid)` | View counter |

## Row Level Security

All tables have RLS enabled, and `anon` has no privileges at all. The app never queries Postgres from the browser. Every request goes through the Next.js server, which validates the Telegram session and uses the service role.

For defense in depth, `authenticated` (only reachable with a JWT carrying a `profile_id` claim) can read:

- published catalog data;
- its own profile, orders, download logs and referrals;
- `product_files` metadata, but **never** `storage_path`. Column-level grants enforce this.

`payments`, `creator_earnings`, `creator_settlements`, `reports`, `admin_actions` and `platform_settings` are server-only.

## Tests

`tests/payments.sql` runs inside a transaction and rolls back:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/payments.sql
```


## Deals (migration `20261210100000_deals.sql`)
Tables: `deals`, `deal_versions`, `deal_files`, `deal_messages`, `payout_wallets`, `payout_requests`. `orders.product_id` is now nullable, and an order targets exactly one product or one deal (`orders_one_target`). A deal can have at most one paid order.

The migration replaces `record_successful_payment` and `record_refund` with versions that know about deals. It adds `request_payout` and `complete_payout`. Settings add `star_usd_rate`, `ton_usd_fallback` and `min_payout_stars`.

Run `tests/deals.sql` the same way as `tests/payments.sql`. See [DEALS.md](DEALS.md).
