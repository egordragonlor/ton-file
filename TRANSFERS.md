# TON FILE 4.0 — Transfers

TON FILE is a person-to-person file delivery tool, **not a marketplace**.

```
UPLOAD → GET LINK → SEND → PREVIEW → COMMENT / APPROVE → (OPTIONAL) PAY → DOWNLOAD
```

## Screens
| Who | Route | What |
|---|---|---|
| Creator | `/` | Transfers list (waiting / feedback / done) |
| Creator | `/new` | Drop files, title, recipient, message, link settings → link |
| Creator | `/transfers/[id]` | Link, preview, timecoded feedback, activity, versions, settings |
| Creator | `/wallet` | Earnings from paid transfers, TON payout requests |
| Recipient | `/t/[slug]` | Public page, **no account**: preview, comments, approve / changes, pay, download |

## Access rules (`rules()` in `src/lib/server/transfers.ts`)
- Free transfer → originals downloadable right away (or after approval if "Ask for approval" is on).
- Paid transfer → originals unlock only after Telegram confirms the Stars payment to the bot
  (`successful_payment` → `record_successful_payment`), unless "Allow download before payment" is on.
- With approval required, payment is only possible after approval.
- Password: scrypt hash on the server; unlocking returns a 7-day key bound to the current password.
- Expired / disabled links return 410 / 404. Originals are served only through 5-minute signed URLs.
- Previews of unpaid paid transfers are watermarked (images on the server with sharp, videos in the
  creator's browser — full-length 720p H.264 via WebCodecs/mediabunny).

## Notifications (Telegram bot → creator)
First open, changes requested, approved, paid (always), first download.

## Storage: Cloudflare R2 (large files)
Without R2 the app uses Supabase Storage (**50 MB per file** on the free plan).
To enable files up to 10 GB:

1. Cloudflare → R2 → **Create bucket** (e.g. `tonfile`).
2. Bucket → Settings → **CORS policy**:
   ```json
   [{ "AllowedOrigins": ["https://ton-file.vercel.app"], "AllowedMethods": ["PUT", "GET", "HEAD"],
      "AllowedHeaders": ["*"], "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
   ```
3. R2 → **Manage API tokens** → Create token, permission *Object Read & Write*, this bucket only.
4. Vercel → Project → Settings → Environment Variables:
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` → Redeploy.

## Tests
- `npm test` — unit tests (initData, deep links, commission split, upload inspection, transfer rules, passwords).
- `psql … -f tests/transfers.sql` (also `payments.sql`, `deals.sql`) on a scratch DB with all migrations.
