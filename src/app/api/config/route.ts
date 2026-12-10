import { env } from "@/lib/server/env";
import { handle, ok } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";
import { getRates } from "@/lib/server/rates";
import { maxUploadBytes } from "@/lib/server/blob";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const [s, rates] = await Promise.all([getSettings(), getRates()]);
  return ok({
    botUsername: env.botUsername() || null,
    appShortName: env.appShortName() ?? null,
    testEnv: env.telegramTestEnv(),
    demo: env.demoMode(),
    commissionBps: s.commission_bps,
    referralShareBps: s.referral_share_bps,
    holdDays: s.hold_days,
    minPriceStars: s.min_price_stars,
    maxPriceStars: s.max_price_stars,
    // effective limit: 50 MB until Cloudflare R2 is configured
    maxFileSizeMb: Math.floor(maxUploadBytes(s.max_file_size_mb) / 1048576),
    maxFilesPerProduct: s.max_files_per_product,
    moderationRequired: s.moderation_required,
    salesEnabled: s.sales_enabled,
    supportContact: s.support_contact,
    minPayoutStars: s.min_payout_stars,
    rates,
    categories: [],
  });
});
