# Freelance deals (TON FILE 3.0)

TON FILE is first of all a deal tool for freelancers and designers. The marketplace (`/explore`) still works, but it is secondary.

```
CREATE DEAL → UPLOAD WORK → CLIENT PREVIEW → REQUEST REVISIONS ↺ → APPROVE → PAY (Stars) → UNLOCK ORIGINALS
```

## Screens
| Route | Who | What |
|---|---|---|
| `/` | freelancer | Overview: earnings, active deals, pending approvals, payments, activity |
| `/deals` | freelancer | All deals with filters (`?f=active|review|revisions|paid|draft`) plus deals shared with you |
| `/deals/new` | freelancer | Four steps: project → payment (USD / TON / ⭐, number of revision rounds) → uploads → confirm and link |
| `/deals/[id]` | freelancer | Workspace: progress, next-version composer, version history, conversation, edit, close and cancel |
| `/d/[slug]` | client | Presentation: watermarked previews, per-file comments, revisions, Approve & pay |
| `/wallet` | freelancer | Balance (⭐ / ≈TON / ≈USD), TON Connect wallet, withdrawal requests, history |
| `/portfolio` | freelancer | Showcase of storefront works, share, links to the marketplace |

## Statuses
`draft → in_review ⇄ revision_requested → paid → closed`, plus `cancelled`. Each delivery is a numbered **version**: `draft`, then `submitted`, then `changes_requested`, `superseded` or `approved`.

## Access rules (all enforced on the server)
- The deal link is `t.me/<bot>/<app>?startapp=d_<slug>`, where the slug is 16 random characters. The first person to open it becomes the client. If the freelancer set `client_username`, only that Telegram user can claim the deal.
- The client never sees draft versions. Files are visible only after a clean scan.
- Previews: images are re-encoded on the server (sharp, 1600 px) with a tiled watermark. Videos get a 20-second, 640 px watermarked clip rendered in the browser. Previews are served through signed URLs that live 15 minutes.
- Originals (`/api/deal-files/[id]`) are signed for 5 minutes. They go only to the freelancer, or to the client once the deal is `paid` or `closed`.
- Revision rounds are limited by `revisions_included`. The limit is enforced with an optimistic lock on `revisions_used`.

## Payment
The price is entered in USD, TON or ⭐ and converted to integer Stars (`toStars`, rounded up) using `platform_settings.star_usd_rate` and the live TON/USD price. The live price comes from CoinGecko with a 10-minute cache and falls back to `ton_usd_fallback`.

Checkout reuses the existing Stars pipeline. An `orders` row with `deal_id` goes through `createInvoiceLink`, then `openInvoice`, then `pre_checkout_query`, then `successful_payment`. `record_successful_payment` (SQL, idempotent) re-checks that the payer is the bound client and that the deal is still payable. Only then does it mark the deal `paid` and approve the version. The client UI shows success **only** after the server reports `paid`. A refund moves the deal to `cancelled`.

## Payouts to TON
Telegram pays creators in Stars (withdrawn through Fragment). Freelancers get TON:
1. The freelancer connects a wallet (TON Connect / Telegram Wallet, or enters an address manually) at `/wallet`.
2. They request a payout. `request_payout` locks the account and checks the minimum (`min_payout_stars`), the available balance and that only one request is open at a time.
3. An admin sends the TON and marks the request paid in Admin → Creators, with the transaction hash. `complete_payout` books a `settlement` in `creator_earnings`.

## Tests
- `tests/deals.test.ts`: deep links, `toStars`, TON address check, input validation (`npm test`).
- `tests/deals.sql`: payment and refund state machine and payout rules (`psql -v ON_ERROR_STOP=1 -f tests/deals.sql`, after the migrations).

Migration: `supabase/migrations/20261210100000_deals.sql`.
