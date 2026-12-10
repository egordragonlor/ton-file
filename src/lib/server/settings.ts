import "server-only";
import { db } from "./supabase";

export interface PlatformSettings {
  commission_bps: number;
  referral_share_bps: number;
  hold_days: number;
  min_price_stars: number;
  max_price_stars: number;
  max_file_size_mb: number;
  max_files_per_product: number;
  moderation_required: boolean;
  sales_enabled: boolean;
  support_contact: string | null;
  star_usd_rate: number;
  ton_usd_fallback: number;
  min_payout_stars: number;
  updated_at: string;
}

export async function getSettings(): Promise<PlatformSettings> {
  const { data, error } = await db().from("platform_settings").select("*").eq("id", 1).single();
  if (error || !data) throw new Error(`platform_settings missing — run the migration. ${error?.message ?? ""}`);
  return data as PlatformSettings;
}
