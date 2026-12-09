"use client";

import { useState } from "react";
import { Info, Receipt } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Card, Empty, Skeleton, Badge } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { Stars } from "@/components/ui/stars";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate, type TKey } from "@/lib/client/i18n";
import type { Balance } from "@/lib/client/types";

interface Earnings {
  balance: Balance;
  holdDays: number;
  entries: { id: string; type: string; amount_stars: number; available_at: string; created_at: string; note: string | null; title: string | null; pending: boolean; orderId: string | null }[];
  settlements: { id: string; amount_stars: number; method: string; reference: string | null; note: string | null; created_at: string }[];
}

export default function EarningsPage() {
  const t = useT();
  const { locale } = useLocale();
  const { data, loading } = useApi<Earnings>("/api/studio/earnings");
  const [tab, setTab] = useState<"ledger" | "settlements">("ledger");
  const b = data?.balance;
  return (
    <AppShell hideNav>
      <PageTitle title={t("earnings.title")} />
      {loading || !data || !b ? (
        <div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-60" /></div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {[
              [t("studio.balancePending"), b.pending, "text-white/80"],
              [t("studio.balanceAvailable"), b.available, b.available < 0 ? "text-red-300" : "text-emerald-300"],
              [t("studio.balanceSettled"), b.settled, "text-white/80"],
            ].map(([k, v, c]) => (
              <Card key={k as string} className="p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-white/40">{k as string}</p>
                <Stars n={v as number} className={`font-display mt-1 text-lg font-semibold ${c}`} />
              </Card>
            ))}
          </div>
          <Card className="mt-3 flex items-start gap-3 border-sky-400/15 p-4 text-xs leading-relaxed text-white/55">
            <Info className="mt-0.5 size-4 shrink-0 text-sky-300" />
            {t("earnings.notice", { days: data.holdDays })}
          </Card>

          <div className="mt-6">
            <Tabs id="earn" value={tab} onChange={setTab} tabs={[{ value: "ledger", label: t("earnings.ledger") }, { value: "settlements", label: t("earnings.settlements"), count: data.settlements.length }]} />
          </div>
          {tab === "ledger" ? (
            data.entries.length === 0 ? (
              <Empty icon={<Receipt className="size-6" />} title={t("earnings.noEntries")} />
            ) : (
              <Card className="divide-y divide-white/[0.05]">
                {data.entries.map((e) => (
                  <div key={e.id} className="flex items-center gap-3 p-4 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">{e.title ?? t(`earnings.type.${e.type}` as TKey)}</p>
                        {e.pending && <Badge tone="warn">{t("earnings.until", { date: formatDate(e.available_at, locale) })}</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-white/40">{t(`earnings.type.${e.type}` as TKey)} · {formatDate(e.created_at, locale)}</p>
                    </div>
                    <Stars n={e.amount_stars} signed className={e.amount_stars < 0 ? "text-amber-300" : "text-emerald-300"} />
                  </div>
                ))}
              </Card>
            )
          ) : data.settlements.length === 0 ? (
            <Empty icon={<Receipt className="size-6" />} title={t("earnings.noEntries")} />
          ) : (
            <Card className="divide-y divide-white/[0.05]">
              {data.settlements.map((s) => (
                <div key={s.id} className="p-4 text-sm">
                  <div className="flex justify-between">
                    <span className="font-medium">{s.method}</span>
                    <Stars n={s.amount_stars} />
                  </div>
                  <p className="mt-0.5 text-xs text-white/40">{formatDate(s.created_at, locale, { day: "numeric", month: "short", year: "numeric" })}{s.reference ? ` · ${s.reference}` : ""}</p>
                  {s.note && <p className="mt-1 text-xs text-white/55">{s.note}</p>}
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </AppShell>
  );
}
