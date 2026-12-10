import { db } from "@/lib/server/supabase";
import { handle, ok, readJson, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { SettingsInput } from "@/lib/server/transfer-input";
import { hashPassword, newTransferSlug, transferCards, TRANSFER_SELECT } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** My transfers (newest activity first). */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const { data, error } = await db()
    .from("deals")
    .select(TRANSFER_SELECT)
    .eq("freelancer_id", s.profileId)
    .order("last_activity_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ok({ transfers: await transferCards(data ?? []) });
});

/** Create a transfer (draft). Files are added next, then it is sent. */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  const b = SettingsInput.parse(await readJson(req));
  const supa = db();
  const { count } = await supa
    .from("deals")
    .select("id", { count: "exact", head: true })
    .eq("freelancer_id", s.profileId)
    .gt("created_at", new Date(Date.now() - 86400_000).toISOString());
  if ((count ?? 0) >= 100) throw tooMany("Daily transfer limit reached");
  const row = {
    slug: newTransferSlug(),
    freelancer_id: s.profileId,
    title: b.title,
    description: b.message || null,
    recipient_name: b.recipient_name || null,
    price_stars: b.price_stars ?? null,
    price_input_currency: "XTR",
    revisions_included: 20,
    password_hash: b.password ? await hashPassword(b.password) : null,
    link_expires_at: b.expires_in_days ? new Date(Date.now() + b.expires_in_days * 86400_000).toISOString() : null,
    require_approval: b.require_approval ?? false,
    download_before_payment: b.price_stars ? (b.download_before_payment ?? false) : false,
    status: "draft",
  };
  const { data, error } = await supa.from("deals").insert(row).select("id, slug").single();
  if (error) throw error;
  return ok({ id: data.id, slug: data.slug });
});
