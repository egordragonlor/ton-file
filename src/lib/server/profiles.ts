import "server-only";
import { db } from "./supabase";
import { env } from "./env";
import { newReferralCode } from "./ids";
import type { TelegramUser } from "../telegram/init-data";

export function detectLocale(languageCode?: string | null): "en" | "ru" | "uk" {
  const l = (languageCode ?? "").toLowerCase();
  if (l.startsWith("uk")) return "uk";
  if (l.startsWith("ru") || l.startsWith("be") || l.startsWith("kk")) return "ru";
  return "en";
}

/** Creates or refreshes the profile for a *validated* Telegram user. */
export async function upsertProfile(user: TelegramUser, refCode?: string | null) {
  const supa = db();
  const fields = {
    username: user.username ?? null,
    first_name: user.first_name ?? null,
    last_name: user.last_name ?? null,
    photo_url: user.photo_url ?? null,
    language_code: user.language_code ?? null,
    last_seen_at: new Date().toISOString(),
  };

  const { data: existing } = await supa.from("profiles").select("*").eq("telegram_id", user.id).maybeSingle();
  if (existing) {
    const { data, error } = await supa.from("profiles").update(fields).eq("id", existing.id).select("*").single();
    if (error) throw error;
    return data;
  }

  let referrerId: string | null = null;
  if (refCode) {
    const { data: ref } = await supa.from("profiles").select("id").eq("referral_code", refCode).maybeSingle();
    referrerId = ref?.id ?? null;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await supa
      .from("profiles")
      .insert({
        telegram_id: user.id,
        referral_code: newReferralCode(),
        referred_by: referrerId,
        locale: detectLocale(user.language_code),
        is_test_env: env.telegramTestEnv(),
        ...fields,
      })
      .select("*")
      .single();
    if (!error && data) {
      if (referrerId) await supa.from("referrals").insert({ referrer_id: referrerId, referred_id: data.id, source: "deep_link" });
      return data;
    }
    if (error?.code === "23505") {
      const { data: raced } = await supa.from("profiles").select("*").eq("telegram_id", user.id).maybeSingle();
      if (raced) return raced;
      continue;
    }
    throw error;
  }
  throw new Error("Could not create profile");
}

export function displayName(p: { first_name?: string | null; last_name?: string | null; username?: string | null }) {
  return [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username || "Creator";
}
