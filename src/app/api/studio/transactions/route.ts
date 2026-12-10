import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Creator transactions: every Stars order on the creator's work, with Telegram charge ids. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const { data: orders, error } = await supa
    .from("orders")
    .select(
      "id, status, amount_stars, creator_amount_stars, platform_fee_stars, created_at, paid_at, refunded_at, expires_at, is_test_env, product:products(id, slug, title, kind), buyer:profiles!orders_buyer_id_fkey(username, first_name)",
    )
    .eq("creator_id", s.profileId)
    .in("status", ["paid", "refunded", "created"])
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  const now = Date.now();
  const live = (orders ?? []).filter((o) => o.status !== "created" || new Date(o.expires_at).getTime() > now);
  const ids = live.filter((o) => o.status !== "created").map((o) => o.id);
  const { data: charges } = ids.length
    ? await supa.from("payments").select("order_id, telegram_payment_charge_id").in("order_id", ids).eq("kind", "charge").eq("outcome", "paid")
    : { data: [] };
  const chargeBy = new Map((charges ?? []).map((c) => [c.order_id, c.telegram_payment_charge_id]));

  const paid = live.filter((o) => o.status === "paid");
  const days: Record<string, number> = {};
  for (let i = 29; i >= 0; i--) days[new Date(now - i * 86400_000).toISOString().slice(0, 10)] = 0;
  for (const o of paid) {
    const d = o.paid_at?.slice(0, 10);
    if (d && d in days) days[d] += o.creator_amount_stars;
  }
  return ok({
    totals: {
      gross_stars: paid.reduce((a, o) => a + o.amount_stars, 0),
      net_stars: paid.reduce((a, o) => a + o.creator_amount_stars, 0),
      fees_stars: paid.reduce((a, o) => a + o.platform_fee_stars, 0),
      successful: paid.length,
      pending: live.filter((o) => o.status === "created").length,
      refunded: live.filter((o) => o.status === "refunded").length,
    },
    daily: Object.entries(days).map(([date, stars]) => ({ date, stars })),
    transactions: live.map((o) => {
      const p = o.product as unknown as { id: string; slug: string; title: string; kind: string } | null;
      const b = o.buyer as unknown as { username: string | null; first_name: string | null } | null;
      return {
        id: o.id,
        status: o.status as "paid" | "refunded" | "created",
        amount_stars: o.amount_stars,
        net_stars: o.creator_amount_stars,
        fee_stars: o.platform_fee_stars,
        created_at: o.created_at,
        paid_at: o.paid_at,
        refunded_at: o.refunded_at,
        is_test_env: o.is_test_env,
        charge_id: chargeBy.get(o.id) ?? null,
        product: p ? { id: p.id, slug: p.slug, title: p.title, kind: p.kind } : null,
        buyer: b?.username ? `@${b.username}` : (b?.first_name ?? null),
      };
    }),
  });
});
