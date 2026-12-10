"use client";

import { useState } from "react";
import Link from "next/link";
import { Library, ChevronRight } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, Empty, Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { Stars } from "@/components/ui/stars";
import { OrderStatus } from "@/components/ui/badges";
import { ProductCover } from "@/components/product-card";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import type { Product } from "@/lib/client/types";

interface LibraryItem { orderId: string; paid_at: string; amount_stars: number; removed: boolean; product: Product }
interface HistoryRow { id: string; status: string; amount_stars: number; created_at: string; paid_at: string | null; refund_reason: string | null; product: { slug: string; title: string; cover_url: string | null } | null }

export default function LibraryPage() {
  const t = useT();
  const { locale } = useLocale();
  const [tab, setTab] = useState<"items" | "history">("items");
  const lib = useApi<{ items: LibraryItem[] }>("/api/library");
  const hist = useApi<{ orders: HistoryRow[] }>(tab === "history" ? "/api/orders" : null);

  return (
    <AppShell>
      <PageTitle title={t("library.title")} subtitle={t("library.subtitle")} />
      <Tabs id="lib" value={tab} onChange={setTab} tabs={[{ value: "items", label: t("library.purchases"), count: lib.data?.items.length }, { value: "history", label: t("library.history") }]} />
      {tab === "items" ? (
        lib.loading ? (
          <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        ) : !lib.data?.items.length ? (
          <Empty icon={<Library className="size-6" />} title={t("library.empty")} text={t("library.emptyText")} action={<Link href="/discover"><Button>{t("library.browse")}</Button></Link>} />
        ) : (
          <Card className="divide-y divide-white/[0.05]">
            {lib.data.items.map((it) => (
              <Link key={it.orderId} href={it.removed ? "#" : `/library/${it.orderId}`} aria-disabled={it.removed} className="flex items-center gap-3 p-3.5">
                <ProductCover p={it.product} className="size-14 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{it.product.title}</p>
                  <p className="mt-0.5 text-xs text-white/40">{it.removed ? t("library.removed") : `${it.product.creator?.name ?? ""} · ${formatDate(it.paid_at, locale)}`}</p>
                </div>
                <ChevronRight className="size-4 text-white/25" />
              </Link>
            ))}
          </Card>
        )
      ) : hist.loading ? (
        <Skeleton className="h-40" />
      ) : !hist.data?.orders.length ? (
        <Empty icon={<Library className="size-6" />} title={t("library.empty")} />
      ) : (
        <Card className="divide-y divide-white/[0.05]">
          {hist.data.orders.map((o) => (
            <Link key={o.id} href={o.status === "paid" ? `/library/${o.id}` : `/checkout/${o.id}`} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{o.product?.title ?? "—"}</p>
                <p className="mt-0.5 text-xs text-white/40">
                  <code className="font-mono">{o.id.slice(0, 8)}</code> · {formatDate(o.paid_at ?? o.created_at, locale)}
                  {o.refund_reason ? ` · ${o.refund_reason}` : ""}
                </p>
              </div>
              <Stars n={o.amount_stars} className="text-sm" />
              <OrderStatus status={o.status} />
            </Link>
          ))}
        </Card>
      )}
    </AppShell>
  );
}
