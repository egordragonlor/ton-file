import { env } from "@/lib/server/env";
import { handle, ok } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";
import { getRates } from "@/lib/server/rates";
import { db } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const [s, rates, { data: categories }] = await Promise.all([
    getSettings(),
    getRates(),
    db().from("categories").select("id, slug, name, icon").eq("is_active", true).order("sort"),
  ]);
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
    maxFileSizeMb: s.max_file_size_mb,
    maxFilesPerProduct: s.max_files_per_product,
    moderationRequired: s.moderation_required,
    salesEnabled: s.sales_enabled,
    supportContact: s.support_contact,
    minPayoutStars: s.min_payout_stars,
    rates,
    categories: categories ?? [],
  });
});
