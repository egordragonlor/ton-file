# Payment integration — Telegram Stars (XTR)

## Why Stars

Telegram requires that **digital goods and services sold inside Telegram are paid only in Telegram Stars** (currency `XTR`). Third-party providers and crypto are not allowed for digital goods. Bots must also answer `/paysupport` and must be able to refund purchases.

Because TON FILE sells digital files inside Telegram, Stars is the only checkout. TON Connect and TON payments were removed in 2.0.

Sources: <https://core.telegram.org/bots/payments-stars> · <https://core.telegram.org/bots/api#payments> · <https://telegram.org/tos/bot-developers>

## Flow

```
Mini App                     Next.js server                         Telegram
────────                     ──────────────                         ────────
[Buy] ─ POST /api/orders ──► validate product, buyer, terms
                             insert orders(status=created, split, expires_at=+1h)
                             createInvoiceLink(currency=XTR, provider_token="",
                               prices=[{amount}], payload=<order uuid>) ─────────►
       ◄── {orderId, invoiceLink} ◄──────────────────────────────── link
WebApp.openInvoice(link) ────────────────────────────────────────► Stars payment sheet
                                                                   user confirms
                             ◄──── webhook: pre_checkout_query ────
                             checkPreCheckout():
                               payload = existing order, status=created, not expired,
                               from.id == buyer, total == amount, XTR,
                               product published, sales enabled, not already owned
                             answerPreCheckoutQuery(ok | error_message) ─────► (≤10 s)
                             ◄──── webhook: message.successful_payment ──
                             record_successful_payment()  (one SQL transaction)
                               • payments row, UNIQUE(charge_id, kind) → idempotent
                               • SELECT … FOR UPDATE on the order
                               • re-validates amount, currency, payer
                               • order → paid, product counters
                               • ledger: creator share (+referrer) with hold period
                             notify buyer (button → /library/<order>) and creator
/checkout/<order> polls GET /api/orders/<id> until status = paid
```

**The client's `openInvoice` callback status is only a UI hint.** Access is granted only by `successful_payment`, received server-side on the webhook with the secret token.

## Idempotency and duplicate protection

| Risk | Protection |
|---|---|
| Telegram retries the same update | `payments UNIQUE (telegram_payment_charge_id, kind)` → returns `duplicate_event` and does nothing else |
| Two deliveries in parallel | the unique insert plus `SELECT … FOR UPDATE` on the order. Tested with 12 concurrent calls: exactly one `paid` |
| A second payment for the same order (invoice links can be reopened) | pre-checkout rejects closed orders. If a charge still arrives, the outcome is `duplicate_order` and it is **refunded automatically** |
| Paying twice for the same product | partial unique index `orders(product_id, buyer_id) WHERE status='paid'`, plus access checks at order creation and pre-checkout. Bundles count as ownership |
| Amount or currency tampering | prices come from the DB. Both pre-checkout and the SQL function compare `total_amount`/`currency` to the order |
| Someone else paying the invoice | `pre_checkout_query.from.id` and `successful_payment` payer must equal the order's buyer |
| Unknown or garbage payload | rejected at pre-checkout. If a charge somehow arrives, it is recorded as `order_not_found` and auto-refunded |

Every Telegram charge and refund is stored in `payments` (append-only), including `telegram_payment_charge_id`, `provider_payment_charge_id`, the raw update and the outcome.

## Refunds

- **Admin refund**: `/admin → Orders → Refund` (admin role only). It calls `refundStarPayment(user_id, telegram_payment_charge_id)`, then `record_refund()`, which marks the order `refunded`, revokes download access, decrements counters, appends **negative ledger entries** for the creator and referrer, and writes an `admin_actions` audit row.
- **Automatic refund**: charges that can't be honoured (`mismatch`, `duplicate_order`, `already_owned`, `order_not_found`).
- **Telegram-initiated refund**: a `message.refunded_payment` update is mirrored through `record_refund()`.
- `/paysupport` creates a `payment_support` ticket in **Admin → Reports**, linked to the order when the user includes the 8-character order number.

## Creator economics — what we do and don't promise

Facts from Telegram's documentation:

- Stars are paid to the **bot**. Stars on the balance are owned by Telegram, not by the developer.
- Only the bot owner can convert Stars to rewards, through Fragment. Stars can be held for up to **21 days** after they are received, and Fragment applies a minimum.
- **The Bot API has no method for a bot to send Stars to a user.**

So TON FILE separates **payment processing** from **creator settlement**:

1. Each sale writes an entry in `creator_earnings`: `+creator_amount` with `available_at = paid_at + hold_days` (default 21). If the seller was referred, it also writes `+referrer_amount` for the referrer.
2. `creator_balance()` reports **pending** (still on hold), **available**, **settled** and **lifetime**.
3. The operator withdraws the bot balance via Fragment, pays creators **off-platform** under a separate agreement, and records each payout in **Admin → Creators → Settle**. `record_settlement()` refuses amounts above the available balance and writes an audit record.
4. Refunds after a settlement can push a balance negative. The ledger shows this debt explicitly.

The UI states clearly that settlements are manual and that withdrawals are not guaranteed. **Do not promise payouts to creators** until you have a legally reviewed settlement process in your jurisdiction.

## Testing payments

Use Telegram's **test environment** (see [DEMO.md](DEMO.md)). Set `TELEGRAM_TEST_ENV=true`: all Bot API calls then go to `https://api.telegram.org/bot<token>/test/<method>`. Price demo products at 1–3 Stars. No payment is ever simulated by the app. Test-environment orders are flagged `is_test_env = true`.
