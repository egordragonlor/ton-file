import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { shareUrl } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

async function load(profileId: string) {
  const supa = db();
  const [{ data: p, error }, { data: creator }] = await Promise.all([
    supa
      .from("profiles")
      .select("id, telegram_id, username, first_name, last_name, photo_url, locale, notify_sales, notify_purchases, terms_accepted_at, referral_code, created_at")
      .eq("id", profileId)
      .single(),
    supa.from("creator_profiles").select("handle, display_name, bio, avatar_url, is_verified").eq("profile_id", profileId).maybeSingle(),
  ]);
  if (error) throw error;
  return { ...p, creator, referral_link: shareUrl({ ref: p.referral_code }) };
}

export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  return ok({ ...(await load(s.profileId)), role: s.role });
});

const Patch = z.object({
  locale: z.enum(["en", "ru", "uk"]).optional(),
  notify_sales: z.boolean().optional(),
  notify_purchases: z.boolean().optional(),
  accept_terms: z.literal(true).optional(),
});

export const PATCH = handle(async (req: Request) => {
  const s = await requireUser(req);
  const b = Patch.parse(await readJson(req));
  const update: Record<string, unknown> = {};
  if (b.locale) update.locale = b.locale;
  if (b.notify_sales !== undefined) update.notify_sales = b.notify_sales;
  if (b.notify_purchases !== undefined) update.notify_purchases = b.notify_purchases;
  if (b.accept_terms) update.terms_accepted_at = new Date().toISOString();
  if (Object.keys(update).length) {
    const { error } = await db().from("profiles").update(update).eq("id", s.profileId);
    if (error) throw error;
  }
  return ok({ ...(await load(s.profileId)), role: s.role });
});
