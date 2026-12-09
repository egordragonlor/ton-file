"use client";

import Link from "next/link";
import { Plus, Package, Wallet, Store, ChevronRight, Eye, ShoppingBag, Percent, Rocket } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { Stars } from "@/components/ui/stars";
import { Bars } from "@/components/ui/bars";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import type { Balance } from "@/lib/client/types";

interface Overview {
  store: { handle: string; name: string; url: string };
  totals: { gross_stars: number; net_stars: number; orders: number; refunds: number; published: number; drafts: number; views: number; conversion: number; last30_net: number };
  balance: Balance;
  daily: { date: string; stars: number; orders: number }[];
  activity: { id: string; type: "sale" | "refund"; title: string; buyer: string; stars: number; at: string }[];
}

export default function StudioPage() {
  const t = useT();
  const { locale } = useLocale();
  const { data, loading } = useApi<Overview>("/api/studio/overview");
  const tot = data?.totals;
  return (
    <AppShell>
      <PageTitle title={t("studio.title")} subtitle={t("studio.subtitle")} action={<Link href="/studio/new"><Button size="sm" icon={<Plus className="size-4" />}>{t("studio.newProduct")}</Button></Link>} />
      {loading || !data || !tot ? (
        <div className="space-y-3"><Skeleton className="h-60" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
      ) : (
        <>
          <Card glow className="relative overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-16 -top-16 size-52 rounded-full bg-violet-600/25 blur-3xl" />
            <p className="relative text-xs font-medium uppercase tracking-[0.14em] text-white/40">{t("studio.netRevenue")}</p>
            <Stars n={tot.net_stars} className="font-display relative mt-1 text-[36px] font-semibold" />
            <p className="relative mt-1 text-xs text-white/40">{t("studio.last30", { n: tot.last30_net })}</p>
            <div className="relative mt-5">
              <Bars label={t("studio.netRevenue")} data={data.daily.map((d) => ({ date: d.date, value: d.stars }))} format={(v) => `${v} ⭐`} height={80} />
            </div>
          </Card>

          <div className="mt-3 grid grid-cols-2 gap-3">
            {[
              [ShoppingBag, t("studio.orders"), tot.orders],
              [Package, t("studio.published"), tot.published],
              [Eye, t("studio.views"), tot.views],
              [Percent, t("studio.conversion"), `${(tot.conversion * 100).toFixed(1)}%`],
            ].map(([Icon, label, value]) => {
              const I = Icon as typeof Eye;
              return (
                <Card key={label as string} className="p-4">
                  <I className="mb-3 size-4 text-violet-300" />
                  <p className="text-xs text-white/40">{label as string}</p>
                  <p className="font-display mt-0.5 text-xl font-semibold tabular-nums">{value as string}</p>
                </Card>
              );
            })}
          </div>

          <Card className="mt-3 divide-y divide-white/[0.05]">
            <Link href="/studio/products" className="flex items-center gap-3 p-4">
              <Package className="size-5 text-white/50" />
              <span className="flex-1">{t("studio.products")}</span>
              <span className="text-sm text-white/40">{tot.published + tot.drafts}</span>
              <ChevronRight className="size-4 text-white/25" />
            </Link>
            <Link href="/studio/earnings" className="flex items-center gap-3 p-4">
              <Wallet className="size-5 text-white/50" />
              <span className="flex-1">{t("studio.earnings")}</span>
              <span className="text-sm text-white/40"><Stars n={data.balance.available} /> · {t("studio.balancePending")} {data.balance.pending}</span>
              <ChevronRight className="size-4 text-white/25" />
            </Link>
            <Link href="/studio/store" className="flex items-center gap-3 p-4">
              <Store className="size-5 text-white/50" />
              <span className="flex-1">{t("studio.store")}</span>
              <span className="text-sm text-white/40">@{data.store.handle}</span>
              <ChevronRight className="size-4 text-white/25" />
            </Link>
          </Card>

          <section className="mt-8">
            <SectionTitle>{t("studio.activity")}</SectionTitle>
            {data.activity.length === 0 ? (
              <Card className="flex items-center gap-3 p-4">
                <Rocket className="size-5 text-violet-300" />
                <p className="flex-1 text-sm text-white/50">{t("studio.noActivity")}</p>
                <Link href="/studio/new"><Button size="sm">{t("studio.newProduct")}</Button></Link>
              </Card>
            ) : (
              <Card className="divide-y divide-white/[0.05]">
                {data.activity.map((a) => (
                  <div key={a.id + a.type} className="flex items-center gap-3 p-4 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{a.title}</p>
                      <p className="text-xs text-white/40">{a.type === "sale" ? t("studio.sale") : t("studio.refund")} · {a.buyer} · {formatDate(a.at, locale)}</p>
                    </div>
                    <Stars n={a.stars} signed className={a.stars < 0 ? "text-amber-300" : "text-emerald-300"} />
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
