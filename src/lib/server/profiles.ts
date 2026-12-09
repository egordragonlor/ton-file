import "server-only";
import { db } from "./supabase";
import { newReferralCode } from "./ids";
import type { TelegramUser } from "../telegram/init-data";

export interface ProfileRow {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  language_code: string | null;
  is_premium: boolean;
  wallet_address: string | null;
  wallet_friendly: string | null;
  referral_code: string;
  referred_by: string | null;
  notify_sales: boolean;
  is_banned: boolean;
  created_at: string;
}

/** Creates or refreshes the profile for a *validated* Telegram user. */
export async function upsertProfile(user: TelegramUser, refCode?: string | null): Promise<ProfileRow> {
  const supa = db();
  const fields = {
    username: user.username ?? null,
    first_name: user.first_name ?? null,
    last_name: user.last_name ?? null,
    photo_url: user.photo_url ?? null,
    language_code: user.language_code ?? null,
    is_premium: !!user.is_premium,
    last_seen_at: new Date().toISOString(),
  };

  const { data: existing } = await supa.from("profiles").select("*").eq("telegram_id", user.id).maybeSingle();
  if (existing) {
    const { data, error } = await supa.from("profiles").update(fields).eq("id", existing.id).select("*").single();
    if (error) throw error;
    return data as ProfileRow;
  }

  let referrerId: string | null = null;
  if (refCode) {
    const { data: ref } = await supa.from("profiles").select("id").eq("referral_code", refCode).maybeSingle();
    referrerId = ref?.id ?? null;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await supa
      .from("profiles")
      .insert({ telegram_id: user.id, referral_code: newReferralCode(), referred_by: referrerId, ...fields })
      .select("*")
      .single();
    if (!error && data) {
      if (referrerId) {
        await supa.from("referrals").insert({ referrer_id: referrerId, referred_id: data.id, source: "link" });
      }
      return data as ProfileRow;
    }
    // 23505 = unique violation: either referral_code collision (retry) or a concurrent insert (re-read)
    if (error?.code === "23505") {
      const { data: raced } = await supa.from("profiles").select("*").eq("telegram_id", user.id).maybeSingle();
      if (raced) return raced as ProfileRow;
      continue;
    }
    throw error;
  }
  throw new Error("Could not create profile");
}

export function publicProfile(p: Pick<ProfileRow, "id" | "username" | "first_name" | "last_name" | "photo_url">) {
  return {
    id: p.id,
    username: p.username,
    name: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username || "Creator",
    photo_url: p.photo_url,
  };
}
