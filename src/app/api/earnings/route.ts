import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const sum = (rows: { v: string }[]) => rows.reduce((a, r) => a + BigInt(r.v), BigInt(0)).toString();

/** Seller + referral earnings and the on-chain transaction history behind them. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const since30 = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

  const [{ data: sales }, { data: refSales }, { count: referredCount }] = await Promise.all([
    supa
      .from("purchases")
      .select("id, reference, price_nano, seller_amount_nano, platform_amount_nano, referrer_amount_nano, paid_at, file:files(title, slug), transactions(leg, tx_hash, amount_nano, utime)")
      .eq("seller_id", s.profileId)
      .eq("status", "paid")
      .order("paid_at", { ascending: false })
      .limit(500),
    supa
      .from("purchases")
      .select("id, reference, referrer_amount_nano, paid_at, file:files(title), transactions(leg, tx_hash, amount_nano, utime)")
      .eq("referrer_id", s.profileId)
      .eq("status", "paid")
      .order("paid_at", { ascending: false })
      .limit(500),
    supa.from("referrals").select("id", { count: "exact", head: true }).eq("referrer_id", s.profileId),
  ]);

  const saleRows = sales ?? [];
  const refRows = refSales ?? [];

  // daily series for the last 30 days
  const days: Record<string, bigint> = {};
  for (let i = 29; i >= 0; i--) days[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = BigInt(0);
  for (const r of saleRows) {
    const d = r.paid_at?.slice(0, 10);
    if (d && d in days) days[d] += BigInt(r.seller_amount_nano);
  }

  type Tx = { leg: string; tx_hash: string; amount_nano: string; utime: string };
  const history = [
    ...saleRows.map((r) => {
      const tx = ((r.transactions ?? []) as Tx[]).find((t) => t.leg === "seller");
      const file = r.file as unknown as { title: string } | null;
      return { kind: "sale", title: file?.title ?? "File", amount_nano: String(r.seller_amount_nano), gross_nano: String(r.price_nano), reference: r.reference, tx_hash: tx?.tx_hash ?? null, at: r.paid_at };
    }),
    ...refRows.map((r) => {
      const tx = ((r.transactions ?? []) as Tx[]).find((t) => t.leg === "referrer");
      const file = r.file as unknown as { title: string } | null;
      return { kind: "referral", title: file?.title ?? "File", amount_nano: String(r.referrer_amount_nano), gross_nano: null, reference: r.reference, tx_hash: tx?.tx_hash ?? null, at: r.paid_at };
    }),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  return ok({
    totals: {
      sales_count: saleRows.length,
      seller_nano: sum(saleRows.map((r) => ({ v: String(r.seller_amount_nano) }))),
      gross_nano: sum(saleRows.map((r) => ({ v: String(r.price_nano) }))),
      fees_nano: sum(saleRows.map((r) => ({ v: (BigInt(r.platform_amount_nano) + BigInt(r.referrer_amount_nano)).toString() }))),
      referral_nano: sum(refRows.map((r) => ({ v: String(r.referrer_amount_nano) }))),
      last30_nano: sum(saleRows.filter((r) => (r.paid_at ?? "") > since30).map((r) => ({ v: String(r.seller_amount_nano) }))),
      referred_users: referredCount ?? 0,
    },
    daily: Object.entries(days).map(([date, v]) => ({ date, nano: v.toString() })),
    history: history.slice(0, 300),
  });
});
