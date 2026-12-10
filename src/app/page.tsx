"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowUpRight, Plus, Briefcase, Clock3, Wallet, TrendingUp, Sparkles, MessageSquareText, CheckCircle2, Send, CircleDollarSign, Pencil } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Skeleton } from "@/components/ui/primitives";
import { Stars } from "@/components/ui/stars";
import { DealCard } from "@/components/deals/deal-card";
import { SectionHead, StatTile } from "@/components/deals/bits";
import { useMoney } from "@/components/deals/money";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { useAgo, useD } from "@/lib/client/i18n-deals";
import type { DealCardData } from "@/lib/client/types";

interface OverviewData {
  stats: {
    earnings_stars: number;
    available_stars: number;
    pending_stars: number;
    active_deals: number;
    awaiting_approval: number;
    revisions_open: number;
    completed: number;
    pipeline_stars: number;
  };
  recent: DealCardData[];
  awaiting: DealCardData[];
  payments: { id: string; title: string; deal_id: string | null; from: string; stars: number; gross: number; at: string; status: string }[];
  activity: { id: string; deal_id: string; deal_title: string; kind: string; event: string | null; round: number | null; body: string | null; author_role: string; at: string }[];
}

const EVENT_ICON: Record<string, typeof Send> = {
  created: Sparkles,
  submitted: Send,
  revision: Pencil,
  paid: CircleDollarSign,
  closed: CheckCircle2,
  cancelled: Clock3,
  refunded: Clock3,
  reply: MessageSquareText,
};

function Hero({ name }: { name: string }) {
  const d = useD();
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="mt-4">
      <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-[#92929f]">{d("ov.kicker")}</p>
      <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.02] tracking-[-0.03em]">
        {d("ov.greeting").split(" ").slice(0, -1).join(" ")} <span className="gradient-text">{d("ov.greeting").split(" ").slice(-1)}</span>
      </h1>
      <p className="mt-2 text-sm text-[#92929f]">{d("ov.hello", { name })}</p>
    </motion.section>
  );
}

function CreateCta() {
  const d = useD();
  return (
    <Link href="/deals/new" className="group mt-5 block">
      <motion.div
        whileTap={{ scale: 0.985 }}
        className="live-border relative overflow-hidden rounded-[24px] bg-[linear-gradient(125deg,color-mix(in_srgb,var(--a1)_22%,transparent),color-mix(in_srgb,var(--a2)_8%,transparent)_55%,rgba(23,23,31,0.95))] p-5"
      >
        <div className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-violet-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-10 size-48 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative flex items-center gap-4">
          <span className="sheen grid size-12 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,var(--a1),var(--a2))] shadow-[0_12px_30px_-10px_color-mix(in_srgb,var(--a1)_90%,transparent)]">
            <Plus className="size-6 text-white" strokeWidth={2.4} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-semibold">{d("ov.create")}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-white/60">{d("ov.createHint")}</p>
          </div>
          <ArrowUpRight className="size-5 text-white/50 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </div>
      </motion.div>
    </Link>
  );
}

export default function OverviewPage() {
  const d = useD();
  const ago = useAgo();
  const m = useMoney();
  const { me } = useSession();
  const { data, loading } = useApi<OverviewData>("/api/overview");
  const name = me?.first_name || me?.username || "";

  return (
    <AppShell>
      <Hero name={name} />

      {loading || !data ? (
        <div className="mt-6 grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[104px] rounded-[20px]" />)}
        </div>
      ) : (
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="mt-6 grid grid-cols-2 gap-2.5">
          {[
            <StatTile
              key="earn"
              accent
              label={d("ov.totalEarnings")}
              icon={<TrendingUp className="size-4" />}
              value={<Stars animate n={data.stats.earnings_stars} className="font-display text-[26px] font-semibold tracking-tight" />}
              sub={`≈ ${m.starsUsd(data.stats.earnings_stars)}`}
            />,
            <StatTile
              key="active"
              label={d("ov.activeDeals")}
              icon={<Briefcase className="size-4" />}
              value={<span className="font-display text-[26px] font-semibold tabular">{data.stats.active_deals}</span>}
              sub={d("ov.inPipeline", { v: `${data.stats.pipeline_stars.toLocaleString("en-US").replace(/,/g, " ")} ⭐` })}
            />,
            <StatTile
              key="await"
              label={d("ov.awaiting")}
              icon={<Clock3 className="size-4" />}
              value={<span className="font-display text-[26px] font-semibold tabular">{data.stats.awaiting_approval}</span>}
              sub={data.stats.revisions_open ? `${data.stats.revisions_open} · ${d("st.revision_requested")}` : undefined}
            />,
            <StatTile
              key="avail"
              label={d("ov.available")}
              icon={<Wallet className="size-4" />}
              value={<Stars animate n={data.stats.available_stars} className="font-display text-[26px] font-semibold tracking-tight" />}
              sub={data.stats.pending_stars ? d("ov.onHold", { v: `${data.stats.pending_stars} ⭐` }) : `≈ ${m.starsUsd(data.stats.available_stars)}`}
            />,
          ].map((el, i) => (
            <motion.div key={i} variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>{el}</motion.div>
          ))}
        </motion.div>
      )}

      <CreateCta />

      {data && data.recent.length === 0 && (
        <div className="card-solid mt-6 rounded-[22px] p-6 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/[0.04]"><Briefcase className="size-6 text-white/40" /></div>
          <p className="mt-4 font-display text-lg font-semibold">{d("ov.emptyTitle")}</p>
          <p className="mx-auto mt-1.5 max-w-72 text-sm text-[#92929f]">{d("ov.emptyText")}</p>
          <Link href="/deals/new" className="mt-5 inline-block"><Button icon={<Plus className="size-4" />}>{d("deals.new")}</Button></Link>
        </div>
      )}

      {data && data.recent.length > 0 && (
        <>
          <SectionHead title={d("ov.recentDeals")} action={<Link href="/deals" className="text-sm text-violet-300">{d("ov.seeAll")}</Link>} />
          <div className="space-y-2.5">
            {data.recent.slice(0, 4).map((deal, i) => <DealCard key={deal.id} deal={deal} index={i} href={`/deals/${deal.id}`} />)}
          </div>

          <SectionHead title={d("ov.pending")} />
          {data.awaiting.length === 0 ? (
            <p className="panel rounded-[18px] px-4 py-5 text-center text-sm text-[#92929f]">{d("ov.noApprovals")}</p>
          ) : (
            <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
              {data.awaiting.map((deal) => (
                <Link key={deal.id} href={`/deals/${deal.id}`} className="card-solid w-56 shrink-0 overflow-hidden rounded-[20px] transition active:scale-[0.98]">
                  <div className="relative h-28 bg-[#0d0d12]">
                    {deal.thumbnail_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={deal.thumbnail_url} alt="" className="size-full object-cover opacity-90" />
                    ) : (
                      <div className="size-full bg-[radial-gradient(circle_at_30%_30%,color-mix(in_srgb,var(--a1)_35%,transparent),transparent_60%),radial-gradient(circle_at_80%_80%,color-mix(in_srgb,var(--a2)_25%,transparent),transparent_60%)]" />
                    )}
                    <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-sky-200 backdrop-blur">
                      <Clock3 className="size-3" /> {ago(deal.last_activity_at)}
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="truncate text-sm font-medium">{deal.title}</p>
                    <div className="mt-1 flex items-center justify-between text-xs text-[#92929f]">
                      <span className="truncate">{deal.client?.name ?? "—"}</span>
                      <Stars n={deal.price_stars} className="text-white/80" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}

          <SectionHead title={d("ov.payments")} action={<Link href="/wallet" className="text-sm text-violet-300">{d("nav.wallet")}</Link>} />
          <div className="card-solid divide-y divide-white/[0.05] rounded-[20px]">
            {data.payments.length === 0 && <p className="px-4 py-5 text-center text-sm text-[#92929f]">{d("ov.noPayments")}</p>}
            {data.payments.map((p) => (
              <Link key={p.id} href={p.deal_id ? `/deals/${p.deal_id}` : "/wallet"} className="flex items-center gap-3 px-4 py-3">
                <span className={`grid size-9 place-items-center rounded-full ${p.stars >= 0 ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>
                  <CircleDollarSign className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{p.title}</p>
                  <p className="text-[11px] text-[#92929f]">{p.from} · {ago(p.at)}</p>
                </div>
                <div className="text-right">
                  <Stars n={p.stars} signed className={`text-sm font-medium ${p.stars >= 0 ? "text-emerald-300" : "text-amber-300"}`} />
                  <p className="text-[10px] text-[#92929f]">≈ {m.starsUsd(Math.abs(p.stars))}</p>
                </div>
              </Link>
            ))}
          </div>

          {data.activity.length > 0 && (
            <>
              <SectionHead title={d("ov.activity")} />
              <ol className="relative ml-1 space-y-4 border-l border-white/[0.07] pl-5">
                {data.activity.slice(0, 8).map((a, i) => {
                  const key = a.kind === "revision" ? "revision" : a.kind === "reply" ? "reply" : (a.event ?? "created");
                  const Icon = EVENT_ICON[key] ?? Sparkles;
                  const label = a.kind === "revision" ? d("act.revision") : a.kind === "reply" ? d("act.reply") : d(`act.${a.event ?? "created"}` as "act.created");
                  return (
                    <motion.li key={a.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative">
                      <span className="absolute -left-[31px] grid size-5 place-items-center rounded-full border border-white/10 bg-[#111116]">
                        <Icon className="size-2.5 text-violet-300" />
                      </span>
                      <Link href={`/deals/${a.deal_id}`} className="block">
                        <p className="text-sm"><span className="text-white/90">{label}</span>{a.round ? <span className="text-[#92929f]"> · {d("act.round", { n: a.round })}</span> : null}</p>
                        <p className="truncate text-xs text-[#92929f]">{a.deal_title} · {ago(a.at)}</p>
                        {a.body && a.kind !== "event" && <p className="mt-1 line-clamp-2 text-xs text-white/55">“{a.body}”</p>}
                      </Link>
                    </motion.li>
                  );
                })}
              </ol>
            </>
          )}
        </>
      )}
    </AppShell>
  );
}
