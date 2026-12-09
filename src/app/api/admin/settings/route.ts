import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { parseAddress, toRaw } from "@/lib/ton/address";
import { toNano } from "@/lib/shared/ton-amount";

export const dynamic = "force-dynamic";

const Patch = z.object({
  commission_bps: z.number().int().min(0).max(5000).optional(),
  referral_share_bps: z.number().int().min(0).max(10000).optional(),
  platform_wallet: z.string().max(100).nullable().optional(),
  max_file_size_mb: z.number().int().min(1).max(5000).optional(),
  min_price_ton: z.string().max(30).optional(),
  sales_enabled: z.boolean().optional(),
});

/** Commission and platform settings. Changes apply to new payment intents only. */
export const PATCH = handle(async (req: Request) => {
  const admin = await requireAdmin(req);
  const b = Patch.parse(await readJson(req));
  const update: Record<string, unknown> = { updated_by: admin.profileId };
  if (b.commission_bps !== undefined) update.commission_bps = b.commission_bps;
  if (b.referral_share_bps !== undefined) update.referral_share_bps = b.referral_share_bps;
  if (b.sales_enabled !== undefined) update.sales_enabled = b.sales_enabled;
  if (b.max_file_size_mb !== undefined) update.max_file_size_bytes = b.max_file_size_mb * 1024 * 1024;
  if (b.min_price_ton !== undefined) {
    try {
      update.min_price_nano = toNano(b.min_price_ton).toString();
    } catch {
      throw badRequest("invalid_price", "Invalid min price");
    }
  }
  if (b.platform_wallet !== undefined) {
    if (b.platform_wallet === null || b.platform_wallet === "") update.platform_wallet = null;
    else {
      const a = parseAddress(b.platform_wallet);
      if (!a) throw badRequest("invalid_wallet", "Invalid TON address");
      update.platform_wallet = toRaw(a);
    }
  }
  const { error } = await db().from("platform_settings").update(update).eq("id", 1);
  if (error) throw error;
  return ok({ settings: await getSettings() });
});
