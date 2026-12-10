import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ensureCreatorProfile, shareUrl } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** Creator dashboard: totals, 30-day series, balance, recent activity. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [creator, { data: products }, { data: orders }, { data: balance }] = await Promise.all([
    ensureCreatorProfile(s.profileId),
    supa.from("products").select("id, status, views_count").eq("creator_id", s.profileId),
    supa
      .from("orders")
      .select("id, status, amount_stars, creator_amount_stars, paid_at, refunded_at, created_at, product:products(title, slug), deal:deals(title), buyer:profiles!orders_buyer_id_fkey(username, first_name)")
      .eq("creator_id", s.profileId)
      .in("status", ["paid", "refunded"])
      .order("created_at", { ascending: false })
      .limit(500),
    supa.rpc("creator_balance", { p_creator: s.profileId }),
  ]);
  const paid = (orders ?? []).filter((o) => o.status === "paid");
  const days: Record<string, { stars: number; orders: number }> = {};
  for (let i = 29; i >= 0; i--) days[new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10)] = { stars: 0, orders: 0 };
  for (const o of paid) {
    const d = o.paid_at?.slice(0, 10);
    if (d && days[d]) {
      days[d].stars += o.creator_amount_stars;
      days[d].orders += 1;
    }
  }
  const views = (products ?? []).reduce((a, p) => a + p.views_count, 0);
  return ok({
    store: { handle: creator.handle, name: creator.display_name, url: shareUrl({ store: creator.handle }) },
    totals: {
      gross_stars: paid.reduce((a, o) => a + o.amount_stars, 0),
      net_stars: paid.reduce((a, o) => a + o.creator_amount_stars, 0),
      orders: paid.length,
      refunds: (orders ?? []).filter((o) => o.status === "refunded").length,
      published: (products ?? []).filter((p) => p.status === "published").length,
      drafts: (products ?? []).filter((p) => p.status === "draft").length,
      views,
      conversion: views ? paid.length / views : 0,
      last30_net: paid.filter((o) => (o.paid_at ?? "") > since).reduce((a, o) => a + o.creator_amount_stars, 0),
    },
    balance,
    daily: Object.entries(days).map(([date, v]) => ({ date, ...v })),
    activity: (orders ?? []).slice(0, 15).map((o) => {
      const p = (o.product ?? o.deal) as unknown as { title: string; slug?: string } | null;
      const b = o.buyer as unknown as { username: string | null; first_name: string | null } | null;
      return {
        id: o.id,
        type: o.status === "refunded" ? "refund" : "sale",
        title: p?.title ?? "Product",
        buyer: b?.username ? `@${b.username}` : (b?.first_name ?? "Buyer"),
        stars: o.status === "refunded" ? -o.creator_amount_stars : o.creator_amount_stars,
        at: o.refunded_at ?? o.paid_at ?? o.created_at,
      };
    }),
  });
});
