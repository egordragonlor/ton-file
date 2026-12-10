import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { getRates } from "@/lib/server/rates";

export const dynamic = "force-dynamic";

/** Freelancer wallet: ledger balance, history, payout requests and the connected TON wallet. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data: balance }, { data: entries }, { data: payouts }, { data: wallet }, settings, rates] = await Promise.all([
    supa.rpc("creator_balance", { p_creator: s.profileId }),
    supa
      .from("creator_earnings")
      .select("id, type, amount_stars, available_at, note, created_at, order:orders(id, deal:deals(id, title), product:products(title))")
      .eq("creator_id", s.profileId)
      .order("created_at", { ascending: false })
      .limit(100),
    supa.from("payout_requests").select("id, amount_stars, ton_address, status, created_at, processed_at, settlement:creator_settlements(reference)").eq("creator_id", s.profileId).order("created_at", { ascending: false }).limit(50),
    supa.from("payout_wallets").select("address, source, wallet_app, connected_at").eq("profile_id", s.profileId).maybeSingle(),
    getSettings(),
    getRates(),
  ]);
  const b = (balance ?? {}) as { pending?: number; available?: number; settled?: number; lifetime?: number };
  const reserved = (payouts ?? []).filter((p) => p.status === "requested").reduce((a, p) => a + p.amount_stars, 0);
  return ok({
    balance: { pending: b.pending ?? 0, available: b.available ?? 0, settled: b.settled ?? 0, lifetime: b.lifetime ?? 0, reserved },
    holdDays: settings.hold_days,
    minPayoutStars: settings.min_payout_stars,
    rates,
    wallet,
    entries: (entries ?? []).map((e) => {
      const o = e.order as unknown as { id: string; deal: { id: string; title: string } | null; product: { title: string } | null } | null;
      return {
        id: e.id,
        type: e.type,
        amount_stars: e.amount_stars,
        created_at: e.created_at,
        available_at: e.available_at,
        pending: new Date(e.available_at) > new Date(),
        title: o?.deal?.title ?? o?.product?.title ?? e.note ?? null,
        deal_id: o?.deal?.id ?? null,
      };
    }),
    payouts: (payouts ?? []).map((p) => ({
      id: p.id,
      amount_stars: p.amount_stars,
      ton_address: p.ton_address,
      status: p.status,
      created_at: p.created_at,
      processed_at: p.processed_at,
      reference: (p.settlement as unknown as { reference: string | null } | null)?.reference ?? null,
    })),
  });
});
