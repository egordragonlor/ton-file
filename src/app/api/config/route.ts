import { env } from "@/lib/server/env";
import { handle, ok } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const s = await getSettings();
  return ok({
    network: env.tonNetwork(),
    botUsername: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? null,
    appShortName: env.telegramAppShortName() ?? null,
    commissionBps: s.commission_bps,
    referralShareBps: s.referral_share_bps,
    maxFileSizeBytes: s.max_file_size_bytes,
    minPriceNano: s.min_price_nano,
    maxPriceNano: s.max_price_nano,
    salesEnabled: s.sales_enabled,
    paymentsReady: !!s.platform_wallet || s.commission_bps === 0,
  });
});
