"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowUpRight, CloudUpload, HardDrive, Hourglass, Layers3, Wallet, Link2, ShieldCheck, Unlock, ScanLine } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Card, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { Stars } from "@/components/ui/stars";
import { CountUp, Meter, Stat } from "@/components/hud";
import { DeliveryRow } from "@/components/delivery-card";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { useT } from "@/lib/client/i18n";
import { haptic } from "@/lib/client/telegram";
import { formatBytes } from "@/lib/shared/file-types";
import type { Delivery, DeliveryStats } from "@/lib/client/types";

interface Data {
  stats: DeliveryStats;
  deliveries: Delivery[];
}

/** Soft storage reference for the meter: 50 files at the current per-file cap. */
const storageCap = (mb: number) => mb * 1024 * 1024 * 50;

export default function Dashboard() {
  const t = useT();
  const { me } = useSession();
  const { data, loading, reload } = useApi<Data>("/api/studio/deliveries");
  const name = me?.first_name ?? me?.username ?? "";
  const s = data?.stats;

  return (
    <AppShell>
      <section className="mb-5 mt-4">
        <p className="hud-label">{name ? t("dash.hello", { name }) : "TON FILE"}</p>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.02] tracking-[-0.035em]">{t("dash.greeting")}</h1>
      </section>

      {/* Primary action */}
      <Link href="/deliveries/new" onClick={() => haptic.tap()} className="group block">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          whileTap={{ scale: 0.985 }}
          className="hud relative overflow-hidden rounded-[22px] border border-violet-400/25 bg-[linear-gradient(135deg,rgba(139,92,246,0.22),rgba(21,21,31,0.9)_55%,rgba(56,189,248,0.10))] p-5 shadow-[0_20px_60px_-30px_rgba(139,92,246,0.9)]"
        >
          <span className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-violet-500/25 blur-3xl transition-opacity group-hover:opacity-80" />
          <div className="relative flex items-center gap-4">
            <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(140deg,#a78bfa,#8b5cf6_50%,#5b6cf6)] shadow-[0_8px_30px_-6px_rgba(139,92,246,0.9),inset_0_1px_0_rgba(255,255,255,0.35)]">
              <span className="absolute inset-0 animate-pulse-ring rounded-2xl bg-violet-500/30" />
              <CloudUpload className="relative size-6" strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-semibold tracking-tight">{t("dash.upload")}</span>
              <span className="mt-0.5 block text-sm text-white/55">{t("dash.uploadHint")}</span>
            </span>
            <ArrowUpRight className="size-5 text-white/50 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
          </div>
        </motion.div>
      </Link>

      {/* Figures */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {loading || !s ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[112px] rounded-[18px]" />)
        ) : (
          <>
            <Stat label={t("dash.total")} icon={<Layers3 className="size-4" />} value={<CountUp value={s.deliveries} />} delay={0.05} />
            <Stat
              label={t("dash.earnings")}
              icon={<Wallet className="size-4" />}
              accent
              value={<Stars n={s.earnings_net} />}
              sub={t("dash.earningsSub")}
              delay={0.1}
            />
            <Stat
              label={t("dash.pending")}
              icon={<Hourglass className="size-4" />}
              value={<Stars n={s.pending_stars} />}
              sub={t("dash.pendingSub", { n: s.pending_count })}
              delay={0.15}
            />
            <Stat
              label={t("dash.storage")}
              icon={<HardDrive className="size-4" />}
              value={<span className="text-[22px]">{formatBytes(s.storage_bytes || 0).replace(/^0 B$/, "0 MB")}</span>}
              sub={
                <>
                  <Meter value={s.storage_bytes} max={storageCap(s.max_file_mb)} className="mb-1.5" />
                  {t("dash.storageSub", { mb: s.max_file_mb })}
                </>
              }
              delay={0.2}
            />
          </>
        )}
      </div>

      {/* Recent */}
      <section className="mt-7">
        <SectionTitle action={data?.deliveries.length ? <Link href="/deliveries" className="text-xs text-[#a78bfa]">{t("common.seeAll")}</Link> : undefined}>
          {t("dash.recent")}
        </SectionTitle>
        {loading ? (
          <div className="space-y-2"><Skeleton className="h-[88px]" /><Skeleton className="h-[88px]" /></div>
        ) : data?.deliveries.length ? (
          <div className="space-y-2">
            {data.deliveries.slice(0, 5).map((d, i) => (
              <DeliveryRow key={d.id} d={d} index={i} onChanged={reload} />
            ))}
          </div>
        ) : (
          <Card className="hud overflow-hidden p-5">
            <p className="font-display text-lg font-semibold tracking-tight">{t("dash.empty")}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#858596]">{t("dash.emptyText")}</p>
            <ol className="mt-5 grid grid-cols-4 gap-2 text-center">
              {[
                [CloudUpload, t("dash.how1")],
                [Link2, t("dash.how2")],
                [ShieldCheck, t("dash.how3")],
                [Unlock, t("dash.how4")],
              ].map(([Icon, label], i) => {
                const I = Icon as typeof ScanLine;
                return (
                  <motion.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.08 }} className="relative">
                    <span className="mx-auto grid size-10 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-[#a78bfa]">
                      <I className="size-[18px]" strokeWidth={1.7} />
                    </span>
                    <span className="mt-2 block text-[11px] text-white/60">{label as string}</span>
                    {i < 3 && <span className="absolute left-[calc(50%+24px)] top-5 h-px w-[calc(100%-48px)] bg-gradient-to-r from-violet-400/40 to-transparent" aria-hidden />}
                  </motion.li>
                );
              })}
            </ol>
          </Card>
        )}
      </section>
    </AppShell>
  );
}
