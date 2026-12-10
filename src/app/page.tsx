"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Plus, UploadCloud } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { TransferRow } from "@/components/transfers/bits";
import { Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { useApi } from "@/lib/client/use-api";
import { useTr } from "@/lib/client/i18n-transfers";
import { haptic } from "@/lib/client/telegram";
import type { TransferCard } from "@/lib/client/transfer-types";

type Filter = "all" | "waiting" | "feedback" | "done";

const match: Record<Filter, (t: TransferCard) => boolean> = {
  all: () => true,
  waiting: (t) => t.status === "in_review" || t.status === "approved" || t.status === "draft",
  feedback: (t) => t.status === "revision_requested",
  done: (t) => t.status === "paid" || t.status === "closed",
};

function NewTransferCta({ big }: { big?: boolean }) {
  const tr = useTr();
  return (
    <Link href="/new" onClick={() => haptic.tap()} className="group block">
      <motion.div
        whileTap={{ scale: 0.985 }}
        className={
          "gradient-border relative overflow-hidden rounded-[24px] bg-[linear-gradient(140deg,rgba(139,92,246,0.22),rgba(56,189,248,0.08)_55%,rgba(17,17,22,0.95))] " +
          (big ? "px-6 py-10 text-center" : "flex items-center gap-4 p-4")
        }
      >
        <div className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full bg-violet-500/30 blur-3xl" />
        <div className={"relative grid shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#8b5cf6,#38bdf8)] shadow-[0_10px_30px_-8px_rgba(139,92,246,0.9)] " + (big ? "mx-auto size-16" : "size-12")}>
          {big ? <UploadCloud className="size-7 text-white" /> : <Plus className="size-6 text-white" />}
        </div>
        <div className={"relative min-w-0 " + (big ? "mt-5" : "flex-1")}>
          <p className={"font-display font-semibold " + (big ? "text-2xl" : "text-[17px]")}>{big ? tr("home.emptyTitle") : tr("home.new")}</p>
          <p className={"text-[#a1a1ae] " + (big ? "mx-auto mt-2 max-w-xs text-sm" : "text-[13px]")}>{big ? tr("home.emptyText") : tr("home.newHint")}</p>
        </div>
        {!big && <ArrowUpRight className="relative size-5 text-white/50 transition group-hover:text-white" />}
        {big && (
          <span className="relative mt-6 inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-6 text-[15px] font-semibold text-black">
            <Plus className="size-4" />
            {tr("home.new")}
          </span>
        )}
      </motion.div>
    </Link>
  );
}

export default function Home() {
  const tr = useTr();
  const { data, loading, error } = useApi<{ transfers: TransferCard[] }>("/api/transfers");
  const [filter, setFilter] = useState<Filter>("all");
  const list = useMemo(() => (data?.transfers ?? []).filter(match[filter]), [data, filter]);
  const counts = useMemo(() => {
    const all = data?.transfers ?? [];
    return { waiting: all.filter(match.waiting).length, feedback: all.filter(match.feedback).length, done: all.filter(match.done).length };
  }, [data]);

  return (
    <AppShell>
      <PageTitle title={tr("home.title")} subtitle={tr("home.subtitle")} />
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 rounded-[24px]" />
          <Skeleton className="h-24 rounded-[20px]" />
          <Skeleton className="h-24 rounded-[20px]" />
        </div>
      ) : error ? (
        <p className="py-10 text-center text-sm text-red-300">{error}</p>
      ) : !data?.transfers.length ? (
        <NewTransferCta big />
      ) : (
        <>
          <NewTransferCta />
          <div className="mt-6">
            <Tabs
              id="home-filter"
              value={filter}
              onChange={setFilter}
              tabs={[
                { value: "all", label: tr("home.all") },
                { value: "waiting", label: tr("home.waiting"), count: counts.waiting },
                { value: "feedback", label: tr("home.feedback"), count: counts.feedback },
                { value: "done", label: tr("home.done"), count: counts.done },
              ]}
            />
          </div>
          <div className="mt-4 space-y-2.5">
            {list.map((t, i) => (
              <TransferRow key={t.id} t={t} index={i} />
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}
