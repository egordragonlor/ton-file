"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Plus, Briefcase, Inbox } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { DealCard } from "@/components/deals/deal-card";
import { SectionHead } from "@/components/deals/bits";
import { useApi } from "@/lib/client/use-api";
import { useD } from "@/lib/client/i18n-deals";
import type { DealCardData, DealStatus } from "@/lib/client/types";

type Filter = "all" | "active" | "review" | "revisions" | "done";
const MATCH: Record<Filter, DealStatus[] | null> = {
  all: null,
  active: ["draft", "in_review", "revision_requested"],
  review: ["in_review"],
  revisions: ["revision_requested"],
  done: ["paid", "closed"],
};

function DealsList() {
  const d = useD();
  const initial = useSearchParams().get("f") as Filter | null;
  const [filter, setFilter] = useState<Filter>(initial && initial in MATCH ? initial : "all");
  const { data, loading } = useApi<{ deals: DealCardData[]; asClient: DealCardData[] }>("/api/deals");

  const counts = useMemo(() => {
    const out = {} as Record<Filter, number>;
    for (const k of Object.keys(MATCH) as Filter[]) out[k] = (data?.deals ?? []).filter((x) => !MATCH[k] || MATCH[k]!.includes(x.status)).length;
    return out;
  }, [data]);
  const list = (data?.deals ?? []).filter((x) => !MATCH[filter] || MATCH[filter]!.includes(x.status));

  return (
    <>
      <PageTitle
        title={d("deals.title")}
        subtitle={d("deals.subtitle")}
        action={<Link href="/deals/new"><Button size="sm" icon={<Plus className="size-4" />}>{d("deals.new")}</Button></Link>}
      />
      <Tabs
        id="deals"
        value={filter}
        onChange={setFilter}
        tabs={[
          { value: "all", label: d("deals.f.all"), count: counts.all },
          { value: "active", label: d("deals.f.active"), count: counts.active },
          { value: "review", label: d("deals.f.review"), count: counts.review },
          { value: "revisions", label: d("deals.f.revisions"), count: counts.revisions },
          { value: "done", label: d("deals.f.done"), count: counts.done },
        ]}
      />
      {loading ? (
        <div className="space-y-2.5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[86px] rounded-[20px]" />)}</div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div key={filter} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {list.length === 0 ? (
              <div className="card-solid rounded-[22px] px-6 py-10 text-center">
                <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/[0.04]"><Briefcase className="size-6 text-white/40" /></div>
                <p className="mt-4 font-display text-lg font-semibold">{d("deals.empty")}</p>
                <p className="mx-auto mt-1 max-w-64 text-sm text-[#92929f]">{d("deals.emptyText")}</p>
                <Link href="/deals/new" className="mt-5 inline-block"><Button icon={<Plus className="size-4" />}>{d("deals.new")}</Button></Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {list.map((deal, i) => <DealCard key={deal.id} deal={deal} index={i} href={`/deals/${deal.id}`} />)}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      )}

      {!!data?.asClient.length && (
        <>
          <SectionHead title={d("deals.asClient")} action={<Inbox className="size-4 text-white/30" />} />
          <p className="-mt-2 mb-3 px-0.5 text-xs text-[#92929f]">{d("deals.asClientHint")}</p>
          <div className="space-y-2.5">
            {data.asClient.map((deal, i) => <DealCard key={deal.id} deal={deal} index={i} as="client" href={`/d/${deal.slug}`} />)}
          </div>
        </>
      )}
    </>
  );
}

export default function DealsPage() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton className="mt-6 h-64" />}>
        <DealsList />
      </Suspense>
    </AppShell>
  );
}
