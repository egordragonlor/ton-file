import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { logAdmin } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "admin");
  return ok({ settings: await getSettings() });
});

const Patch = z.object({
  commission_bps: z.number().int().min(0).max(9000).optional(),
  referral_share_bps: z.number().int().min(0).max(10000).optional(),
  hold_days: z.number().int().min(0).max(365).optional(),
  min_price_stars: z.number().int().min(1).max(100000).optional(),
  max_price_stars: z.number().int().min(1).max(100000).optional(),
  max_file_size_mb: z.number().int().min(1).max(5120).optional(),
  max_files_per_product: z.number().int().min(1).max(50).optional(),
  star_usd_rate: z.number().positive().max(1).optional(),
  ton_usd_fallback: z.number().positive().max(100000).optional(),
  min_payout_stars: z.number().int().min(1).max(1_000_000).optional(),
  moderation_required: z.boolean().optional(),
  sales_enabled: z.boolean().optional(),
  support_contact: z.string().trim().max(200).nullable().optional(),
});

/** Commission and platform rules. Apply to NEW orders only (existing orders keep their split). */
export const PATCH = handle(async (req: Request) => {
  const s = await requireRole(req, "admin");
  const b = Patch.parse(await readJson(req));
  const before = await getSettings();
  const { error } = await db().from("platform_settings").update({ ...b, updated_by: s.profileId }).eq("id", 1);
  if (error) throw error;
  await logAdmin(s.profileId, "settings.update", "platform_settings", "1", {
    changes: Object.fromEntries(Object.keys(b).map((k) => [k, { from: before[k as keyof typeof before], to: b[k as keyof typeof b] }])),
  });
  return ok({ settings: await getSettings() });
});
