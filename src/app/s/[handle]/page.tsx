"use client";

import { use } from "react";
import { BadgeCheck, Share2, Store } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Empty, Skeleton } from "@/components/ui/primitives";
import { ProductCard } from "@/components/product-card";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import { shareLink } from "@/lib/client/telegram";
import type { Product } from "@/lib/client/types";

interface StoreData {
  store: { handle: string; name: string; bio: string | null; avatar_url: string | null; is_verified: boolean; since: string; share_url: string; total_sales: number };
  products: Product[];
}

export default function StorePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const t = useT();
  const { locale } = useLocale();
  const { data, error, loading } = useApi<StoreData>(`/api/stores/${handle}`, { public: true });
  const s = data?.store;
  return (
    <AppShell publicOk>
      {loading ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-48" /><Skeleton className="h-64" /></div>
      ) : error || !s ? (
        <Empty icon={<Store className="size-6" />} title={error ?? "—"} />
      ) : (
        <>
          <Card glow className="relative mt-3 overflow-hidden px-5 pb-6 pt-8 text-center">
            <div className="pointer-events-none absolute left-1/2 top-0 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/30 blur-3xl" />
            <div className="relative mx-auto grid size-20 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-violet-600 to-blue-600 text-2xl font-semibold ring-4 ring-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.avatar_url ? <img src={s.avatar_url} alt="" className="size-full object-cover" /> : s.name[0]}
            </div>
            <h1 className="font-display relative mt-4 flex items-center justify-center gap-1.5 text-2xl font-semibold">
              {s.name} {s.is_verified && <BadgeCheck className="size-5 text-sky-400" aria-label="Verified" />}
            </h1>
            <p className="relative text-sm text-white/40">@{s.handle}</p>
            {s.bio && <p className="relative mx-auto mt-3 max-w-xs whitespace-pre-line text-sm text-white/65">{s.bio}</p>}
            <p className="relative mt-3 text-xs text-white/35">
              {t("store.totalSales", { n: s.total_sales })} · {t("store.since", { date: formatDate(s.since, locale, { month: "long", year: "numeric" }) })}
            </p>
            <Button variant="secondary" size="sm" className="relative mt-4" icon={<Share2 className="size-3.5" />} onClick={() => shareLink(s.share_url, s.name)}>
              {t("store.share")}
            </Button>
          </Card>
          <h2 className="mb-3 mt-8 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">{t("store.products")} · {data.products.length}</h2>
          {data.products.length === 0 ? (
            <Empty icon={<Store className="size-6" />} title={t("store.empty")} />
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-5">{data.products.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          )}
        </>
      )}
    </AppShell>
  );
}
