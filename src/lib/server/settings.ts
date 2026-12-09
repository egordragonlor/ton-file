import "server-only";
import { db } from "./supabase";
import { env } from "./env";

export interface PlatformSettings {
  commission_bps: number;
  referral_share_bps: number;
  platform_wallet: string | null;
  max_file_size_bytes: number;
  min_price_nano: string;
  max_price_nano: string;
  sales_enabled: boolean;
  updated_at: string;
}

export async function getSettings(): Promise<PlatformSettings> {
  const { data, error } = await db().from("platform_settings").select("*").eq("id", 1).single();
  if (error || !data) throw new Error(`platform_settings missing — did you run the migration? ${error?.message ?? ""}`);
  return {
    ...data,
    platform_wallet: data.platform_wallet ?? env.platformWalletFallback() ?? null,
    max_file_size_bytes: Number(data.max_file_size_bytes),
    min_price_nano: String(data.min_price_nano),
    max_price_nano: String(data.max_price_nano),
  } as PlatformSettings;
}
