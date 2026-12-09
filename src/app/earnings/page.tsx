"use client";

import { useMemo, useState } from "react";
import { ExternalLink, TrendingUp, Users, Receipt } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Card, Empty, SectionTitle, Skeleton, Badge } from "@/components/ui/primitives";
import { Ton } from "@/components/ui/ton";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { explorerTx, timeAgo } from "@/lib/client/format";
import { formatTon } from "@/lib/shared/ton-amount";

interface Earnings {
  totals: { sales_count: number; seller_nano: string; gross_nano: string; fees_nano: string; referral_nano: string; last30_nano: string; referred_users: number };
  daily: { date: string; nano: string }[];
  history: { kind: "sale" | "referral"; title: string; amount_nano: string; gross_nano: string | null; reference: string; tx_hash: string | null; at: string }[];
}

function Chart({ daily }: { daily: Earnings["daily"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const vals = useMemo(() => daily.map((d) => Number(BigInt(d.nano) / BigInt(1_000_000)) / 1000), [daily]);
  const max = Math.max(0.0001, ...vals);
  const i = hover ?? vals.length - 1;
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between text-xs text-white/45">
        <span>{new Date(daily[i].date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
        <span className="tabular-nums text-white/80">{formatTon(daily[i].nano)} TON</span>
      </div>
      <div className="flex h-32 items-end gap-[3px]" onMouseLeave={() => setHover(null)}>
        {vals.map((v, idx) => (
          <button
            key={idx}
            onMouseEnter={() => setHover(idx)}
            onTouchStart={() => setHover(idx)}
            className="group relative h-full flex-1"
            aria-label={daily[idx].date}
          >
            <span
              className={`absolute inset-x-0 bottom-0 rounded-t-[3px] transition-all ${idx === i ? "bg-gradient-to-t from-violet-500 to-cyan-300" : "bg-gradient-to-t from-violet-700/50 to-blue-500/60"}`}
              style={{ height: `${v ? Math.max(4, (v / max) * 100) : 2}%`, opacity: v ? 1 : 0.25 }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function EarningsPage() {
  const { config } = useSession();
  const { data, loading } = useApi<Earnings>("/api/earnings");
  const t = data?.totals;
  return (
    <AppShell>
      <PageTitle title="Earnings" subtitle="Paid directly to your wallet, on-chain" />
      {loading || !t ? (
        <div className="space-y-3"><Skeleton className="h-56" /><Skeleton className="h-24" /></div>
      ) : (
        <>
          <Card glow className="relative overflow-hidden p-5">
            <div className="pointer-events-none absolute -left-10 -top-16 size-52 rounded-full bg-violet-600/25 blur-3xl" />
            <p className="relative text-xs font-medium uppercase tracking-[0.14em] text-white/40">Net earnings</p>
            <Ton nano={(BigInt(t.seller_nano) + BigInt(t.referral_nano)).toString()} className="font-display relative mt-1 text-[36px] font-semibold" />
            <div className="relative mt-6"><Chart daily={data.daily} /></div>
          </Card>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <Card className="p-4">
              <TrendingUp className="mb-3 size-4 text-violet-300" />
              <p className="text-xs text-white/40">Sales revenue</p>
              <Ton nano={t.seller_nano} className="mt-0.5 font-medium" />
              <p className="mt-1 text-[11px] text-white/35">{t.sales_count} sales · gross <Ton nano={t.gross_nano} glyph={false} /></p>
            </Card>
            <Card className="p-4">
              <Users className="mb-3 size-4 text-blue-300" />
              <p className="text-xs text-white/40">Referral income</p>
              <Ton nano={t.referral_nano} className="mt-0.5 font-medium" />
              <p className="mt-1 text-[11px] text-white/35">{t.referred_users} invited</p>
            </Card>
          </div>

          <section className="mt-8">
            <SectionTitle>Transactions</SectionTitle>
            {data.history.length === 0 ? (
              <Empty icon={<Receipt className="size-6" />} title="No transactions yet" text="Every confirmed sale shows up here with its blockchain receipt." />
            ) : (
              <Card className="divide-y divide-white/[0.05]">
                {data.history.map((h) => (
                  <div key={h.reference + h.kind} className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium">{h.title}</p>
                        {h.kind === "referral" && <Badge tone="blue">Ref</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-white/40">{timeAgo(h.at)} · {h.reference}</p>
                    </div>
                    <span className="text-sm font-medium text-emerald-300">+<Ton nano={h.amount_nano} glyph={false} /></span>
                    {h.tx_hash && config && (
                      <a href={explorerTx(h.tx_hash, config.network)} target="_blank" rel="noreferrer" className="text-white/30"><ExternalLink className="size-3.5" /></a>
                    )}
                  </div>
                ))}
              </Card>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
