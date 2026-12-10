import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { DEAL_SELECT, dealCards } from "@/lib/server/deals";

export const dynamic = "force-dynamic";

/** Freelancer dashboard: earnings, deal pipeline, approvals, payments and activity. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data: deals }, { data: balance }, { data: payments }, { data: events }] = await Promise.all([
    supa.from("deals").select(DEAL_SELECT).eq("freelancer_id", s.profileId).order("last_activity_at", { ascending: false }).limit(200),
    supa.rpc("creator_balance", { p_creator: s.profileId }),
    supa
      .from("orders")
      .select("id, amount_stars, creator_amount_stars, paid_at, status, deal:deals(id, title), product:products(title), buyer:profiles!orders_buyer_id_fkey(username, first_name)")
      .eq("creator_id", s.profileId)
      .in("status", ["paid", "refunded"])
      .order("paid_at", { ascending: false })
      .limit(8),
    supa
      .from("deal_messages")
      .select("id, kind, event, round, body, author_role, created_at, deal:deals!inner(id, title, freelancer_id)")
      .eq("deal.freelancer_id", s.profileId)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);
  const all = deals ?? [];
  const active = all.filter((d) => ["draft", "in_review", "revision_requested"].includes(d.status));
  const awaiting = all.filter((d) => d.status === "in_review");
  const cards = await dealCards(all.slice(0, 6), "freelancer");
  const awaitingCards = await dealCards(awaiting.slice(0, 5), "freelancer");
  return ok({
    stats: {
      earnings_stars: Number((balance as { lifetime?: number } | null)?.lifetime ?? 0),
      available_stars: Number((balance as { available?: number } | null)?.available ?? 0),
      pending_stars: Number((balance as { pending?: number } | null)?.pending ?? 0),
      active_deals: active.length,
      awaiting_approval: awaiting.length,
      revisions_open: all.filter((d) => d.status === "revision_requested").length,
      completed: all.filter((d) => d.status === "paid" || d.status === "closed").length,
      pipeline_stars: active.reduce((a, d) => a + Number(d.price_stars), 0),
    },
    recent: cards,
    awaiting: awaitingCards,
    payments: (payments ?? []).map((p) => {
      const deal = p.deal as unknown as { id: string; title: string } | null;
      const product = p.product as unknown as { title: string } | null;
      const buyer = p.buyer as unknown as { username: string | null; first_name: string | null } | null;
      return {
        id: p.id,
        title: deal?.title ?? product?.title ?? "Payment",
        deal_id: deal?.id ?? null,
        from: buyer?.username ? `@${buyer.username}` : (buyer?.first_name ?? "Client"),
        stars: p.status === "refunded" ? -p.creator_amount_stars : p.creator_amount_stars,
        gross: p.amount_stars,
        at: p.paid_at,
        status: p.status,
      };
    }),
    activity: (events ?? []).map((e) => {
      const d = e.deal as unknown as { id: string; title: string };
      return { id: e.id, deal_id: d.id, deal_title: d.title, kind: e.kind, event: e.event, round: e.round, body: e.body, author_role: e.author_role, at: e.created_at };
    }),
  });
});
