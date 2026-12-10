import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

/** Creator earnings ledger: balance buckets, entries, settlement records. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data: balance }, { data: entries }, { data: settlements }, settings] = await Promise.all([
    supa.rpc("creator_balance", { p_creator: s.profileId }),
    supa
      .from("creator_earnings")
      .select("id, type, amount_stars, available_at, note, created_at, order:orders(id, product:products(title), deal:deals(title))")
      .eq("creator_id", s.profileId)
      .order("created_at", { ascending: false })
      .limit(300),
    supa.from("creator_settlements").select("id, amount_stars, method, reference, note, created_at").eq("creator_id", s.profileId).order("created_at", { ascending: false }),
    getSettings(),
  ]);
  return ok({
    balance,
    holdDays: settings.hold_days,
    entries: (entries ?? []).map((e) => {
      const o = e.order as unknown as { id: string; product: { title: string } | null; deal: { title: string } | null } | null;
      return { ...e, order: undefined, orderId: o?.id ?? null, title: o?.product?.title ?? o?.deal?.title ?? null, pending: new Date(e.available_at) > new Date() };
    }),
    settlements: settlements ?? [],
  });
});
