import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Lightweight header data: Stars balance and the latest payment events (notifications). */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data: balance }, { data: orders }] = await Promise.all([
    supa.rpc("creator_balance", { p_creator: s.profileId }),
    supa
      .from("orders")
      .select("id, status, creator_amount_stars, paid_at, refunded_at, product:products(id, title, kind), buyer:profiles!orders_buyer_id_fkey(username, first_name)")
      .eq("creator_id", s.profileId)
      .in("status", ["paid", "refunded"])
      .order("updated_at", { ascending: false })
      .limit(12),
  ]);
  return ok({
    balance,
    events: (orders ?? []).map((o) => {
      const p = o.product as unknown as { id: string; title: string; kind: string } | null;
      const b = o.buyer as unknown as { username: string | null; first_name: string | null } | null;
      return {
        id: o.id,
        type: o.status === "refunded" ? ("refund" as const) : ("payment" as const),
        title: p?.title ?? "—",
        productId: p?.id ?? null,
        kind: p?.kind ?? "listing",
        who: b?.username ? `@${b.username}` : (b?.first_name ?? null),
        stars: o.status === "refunded" ? -o.creator_amount_stars : o.creator_amount_stars,
        at: o.refunded_at ?? o.paid_at,
      };
    }),
  });
});
