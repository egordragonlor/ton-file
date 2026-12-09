"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Package, Plus, Eye, ShoppingBag } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, Empty, Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { Stars } from "@/components/ui/stars";
import { ProductStatus } from "@/components/ui/badges";
import { ProductCover } from "@/components/product-card";
import { useApi } from "@/lib/client/use-api";
import { useT } from "@/lib/client/i18n";
import type { Product } from "@/lib/client/types";

type Tab = "published" | "drafts" | "review" | "archived";
const MATCH: Record<Tab, Product["status"][]> = { published: ["published"], drafts: ["draft"], review: ["pending_review"], archived: ["unpublished", "removed"] };

export default function MyProductsPage() {
  const t = useT();
  const { data, loading } = useApi<{ products: Product[] }>("/api/studio/products");
  const [tab, setTab] = useState<Tab>("published");
  const counts = useMemo(() => Object.fromEntries((Object.keys(MATCH) as Tab[]).map((k) => [k, (data?.products ?? []).filter((p) => MATCH[k].includes(p.status)).length])) as Record<Tab, number>, [data]);
  const list = (data?.products ?? []).filter((p) => MATCH[tab].includes(p.status));
  return (
    <AppShell>
      <PageTitle title={t("products.title")} action={<Link href="/studio/new"><Button size="sm" icon={<Plus className="size-4" />}>{t("studio.newProduct")}</Button></Link>} />
      <Tabs
        id="products"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "published", label: t("products.tab.published"), count: counts.published },
          { value: "drafts", label: t("products.tab.drafts"), count: counts.drafts },
          { value: "review", label: t("products.tab.review"), count: counts.review },
          { value: "archived", label: t("products.tab.archived"), count: counts.archived },
        ]}
      />
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : list.length === 0 ? (
        <Empty icon={<Package className="size-6" />} title={t("products.empty")} text={t("products.emptyText")} action={<Link href="/studio/new"><Button>{t("studio.newProduct")}</Button></Link>} />
      ) : (
        <div className="space-y-3">
          {list.map((p) => (
            <Link key={p.id} href={`/studio/products/${p.id}`} className="block">
              <Card className="p-3.5 transition active:scale-[0.99]">
                <div className="flex items-center gap-3">
                  <ProductCover p={p} className="size-16 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.title}</p>
                    <div className="mt-1.5 flex items-center gap-2"><ProductStatus status={p.status} /></div>
                  </div>
                  <Stars n={p.price_stars} className="font-display font-medium" />
                </div>
                <div className="mt-3 flex items-center gap-4 border-t border-white/[0.05] pt-3 text-xs text-white/45">
                  <span className="flex items-center gap-1"><ShoppingBag className="size-3.5" />{p.sales_count}</span>
                  <span className="flex items-center gap-1"><Eye className="size-3.5" />{p.views_count}</span>
                  <span className="ml-auto"><Stars n={p.revenue_stars ?? 0} className="text-white/70" /></span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
