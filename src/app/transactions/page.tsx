"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Activity, ArrowDownLeft, CheckCircle2, Clock3, Copy, Undo2, BookOpenText } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Card, Empty, Skeleton } from "@/components/ui/primitives";
import { Stars, StarGlyph } from "@/components/ui/stars";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { CountUp, SparkBars, Stat, spaced } from "@/components/hud";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate, type TKey } from "@/lib/client/i18n";
import { copyText } from "@/lib/client/format";
import { haptic } from "@/lib/client/telegram";
import type { Transaction } from "@/lib/client/types";

interface Data {
  totals: { gross_stars: number; net_stars: number; fees_stars: number; successful: number; pending: number; refunded: number };
  daily: { date: string; stars: number }[];
  transactions: Transaction[];
}

type Filter = "all" | "paid" | "created" | "refunded";

export default function TransactionsPage() {
  const t = useT();
  const { locale } = useLocale();
  const toast = useToast();
  const { data, loading } = useApi<Data>("/api/studio/transactions");
  const [filter, setFilter] = useState<Filter>("all");
  const list = useMemo(() => (data?.transactions ?? []).filter((x) => filter === "all" || x.status === filter), [data, filter]);

  async function copyId(id: string) {
    if (await copyText(id)) {
      haptic.success();
      toast(t("tx.copied"), "success");
    }
  }

  return (
    <AppShell>
      <PageTitle title={t("tx.title")} subtitle={t("tx.subtitle")} />
      {loading || !data ? (
        <div className="space-y-2.5"><Skeleton className="h-44" /><div className="grid grid-cols-3 gap-2"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div><Skeleton className="h-60" /></div>
      ) : (
        <>
          {/* Revenue HUD */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <Card glow className="hud relative overflow-hidden p-5">
              <span className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-violet-600/20 blur-3xl" />
              <div className="relative flex items-start justify-between">
                <div>
                  <p className="hud-label">{t("tx.revenue")}</p>
                  <p className="mt-2 flex items-center gap-2 font-display text-[40px] font-semibold leading-none tracking-[-0.03em]">
                    <StarGlyph className="size-8" />
                    <CountUp value={data.totals.net_stars} />
                  </p>
                  <p className="mt-2 text-xs text-[#858596]">{t("tx.gross", { n: spaced(data.totals.gross_stars), f: spaced(data.totals.fees_stars) })}</p>
                </div>
                <span className="rounded-full border border-white/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/50">XTR</span>
              </div>
              <div className="relative mt-6">
                <SparkBars values={data.daily.map((d) => d.stars)} height={64} label={t("tx.last30")} />
                <div className="mt-2 flex justify-between font-mono text-[10px] text-white/30">
                  <span>{formatDate(data.daily[0]?.date, locale)}</span>
                  <span>{t("tx.last30")}</span>
                  <span>{formatDate(data.daily[data.daily.length - 1]?.date, locale)}</span>
                </div>
              </div>
            </Card>
          </motion.div>

          <div className="mt-2.5 grid grid-cols-3 gap-2">
            <Stat label={t("tx.successful")} icon={<CheckCircle2 className="size-3.5 text-emerald-300/80" />} value={<CountUp value={data.totals.successful} />} delay={0.05} />
            <Stat label={t("tx.pending")} icon={<Clock3 className="size-3.5 text-amber-300/80" />} value={<CountUp value={data.totals.pending} />} delay={0.1} />
            <Stat label={t("tx.refunded")} icon={<Undo2 className="size-3.5 text-rose-300/80" />} value={<CountUp value={data.totals.refunded} />} delay={0.15} />
          </div>

          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="hud-label">{t("tx.history")}</h2>
              <Link href="/studio/earnings" className="inline-flex items-center gap-1 text-xs text-[#a78bfa]"><BookOpenText className="size-3.5" />{t("tx.ledger")}</Link>
            </div>
            <Tabs
              id="tx"
              value={filter}
              onChange={setFilter}
              tabs={[
                { value: "all", label: t("tx.all") },
                { value: "paid", label: t("status.paid"), count: data.totals.successful },
                { value: "created", label: t("tx.pending"), count: data.totals.pending },
                { value: "refunded", label: t("status.refunded"), count: data.totals.refunded },
              ]}
            />
            {list.length ? (
              <Card className="divide-y divide-white/[0.05] overflow-hidden">
                {list.map((x, i) => (
                  <motion.div key={x.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.025 }} className="p-3.5">
                    <div className="flex items-center gap-3">
                      <span
                        className={`grid size-9 shrink-0 place-items-center rounded-full ${x.status === "paid" ? "bg-emerald-400/10 text-emerald-300" : x.status === "refunded" ? "bg-rose-400/10 text-rose-300" : "bg-amber-300/10 text-amber-200"}`}
                      >
                        {x.status === "paid" ? <ArrowDownLeft className="size-4" /> : x.status === "refunded" ? <Undo2 className="size-4" /> : <Clock3 className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link href={x.product ? (x.product.kind === "delivery" ? `/deliveries/${x.product.id}` : `/studio/products/${x.product.id}`) : "#"} className="block truncate text-sm font-medium">
                          {x.product?.title ?? "—"}
                        </Link>
                        <p className="truncate text-xs text-[#858596]">
                          {t(`status.${x.status}` as TKey)}
                          {x.buyer ? ` · ${x.buyer}` : ""} · {formatDate(x.paid_at ?? x.refunded_at ?? x.created_at, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                      <div className="text-right">
                        <Stars
                          n={x.status === "refunded" ? -x.net_stars : x.net_stars}
                          signed={x.status !== "created"}
                          className={`text-sm font-semibold ${x.status === "paid" ? "text-emerald-300" : x.status === "refunded" ? "text-rose-300" : "text-white/60"}`}
                        />
                        <p className="text-[10px] text-white/35">
                          {t("tx.fee")} {x.fee_stars}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => copyId(x.charge_id ?? x.id)}
                      className="mt-2.5 flex w-full items-center gap-2 rounded-[10px] border border-white/[0.05] bg-[#101017] px-2.5 py-1.5 text-left transition hover:border-white/[0.1]"
                    >
                      <span className="hud-label shrink-0">{x.charge_id ? t("tx.charge") : t("tx.order")}</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/60">{x.charge_id ?? x.id}</span>
                      <Copy className="size-3 shrink-0 text-white/35" />
                      {x.is_test_env && <span className="font-mono text-[9px] uppercase text-amber-300">test</span>}
                    </button>
                  </motion.div>
                ))}
              </Card>
            ) : (
              <Empty icon={<Activity className="size-6" />} title={t("tx.empty")} text={t("tx.emptyText")} />
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
