import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Creators with ledger balances (pending / available / settled) for settlement review. */
export const GET = handle(async (req: Request) => {
  await requireRole(req, "admin");
  const supa = db();
  const { data: rows, error } = await supa.from("creator_earnings").select("creator_id, amount_stars, available_at, type");
  if (error) throw error;
  const now = Date.now();
  const acc = new Map<string, { pending: number; available: number; settled: number; lifetime: number }>();
  for (const r of rows ?? []) {
    const a = acc.get(r.creator_id) ?? { pending: 0, available: 0, settled: 0, lifetime: 0 };
    if (new Date(r.available_at).getTime() > now) a.pending += r.amount_stars;
    else a.available += r.amount_stars;
    if (r.type === "settlement") a.settled -= r.amount_stars;
    else a.lifetime += r.amount_stars;
    acc.set(r.creator_id, a);
  }
  const ids = [...acc.keys()];
  const { data: profiles } = ids.length
    ? await supa.from("profiles").select("id, telegram_id, username, first_name, creator_profiles(handle)").in("id", ids)
    : { data: [] };
  const { data: settlements } = await supa
    .from("creator_settlements")
    .select("id, creator_id, amount_stars, method, reference, note, created_at, admin:profiles!creator_settlements_created_by_fkey(username)")
    .order("created_at", { ascending: false })
    .limit(100);
  return ok({
    creators: (profiles ?? []).map((p) => ({ ...p, balance: acc.get(p.id) })).sort((a, b) => (b.balance?.available ?? 0) - (a.balance?.available ?? 0)),
    settlements: settlements ?? [],
  });
});
