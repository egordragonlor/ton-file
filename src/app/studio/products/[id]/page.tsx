"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Copy, Share2, EyeOff, Trash2, ExternalLink, AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { Stars } from "@/components/ui/stars";
import { Bars } from "@/components/ui/bars";
import { ProductStatus, OrderStatus } from "@/components/ui/badges";
import { ProductEditor } from "@/components/product-editor";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { confirmDialog, haptic, shareLink } from "@/lib/client/telegram";
import { copyText } from "@/lib/client/format";
import type { Product } from "@/lib/client/types";

interface Detail {
  product: Product;
  bundleProductIds: string[];
  analytics: { views: number; sales: number; refunds: number; conversion: number; net_stars: number; downloads: number; daily: { date: string; sales: number }[] };
  orders: { id: string; status: string; stars: number; at: string; buyer: string }[];
}

export default function ManageProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const { locale } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const { data, loading, error, reload } = useApi<Detail>(`/api/studio/products/${id}`);
  const [busy, setBusy] = useState<string | null>(null);
  const p = data?.product;

  async function unpublish() {
    setBusy("hide");
    try {
      await api(`/api/studio/products/${id}/publish`, { method: "POST", json: { action: "unpublish" } });
      await reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!(await confirmDialog(t("editor.deleteConfirm")))) return;
    setBusy("delete");
    try {
      await api(`/api/studio/products/${id}`, { method: "DELETE" });
      router.replace("/studio/products");
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(null);
    }
  }

  return (
    <AppShell hideNav>
      {loading ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-40" /><Skeleton className="h-72" /></div>
      ) : error || !p || !data ? (
        <Card className="mt-6 p-5 text-sm text-red-300">{error}</Card>
      ) : (
        <>
          <div className="mb-5 mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <ProductStatus status={p.status} />
              <h1 className="font-display mt-2 truncate text-2xl font-semibold">{p.title}</h1>
            </div>
            <Link href={`/p/${p.slug}`} className="flex shrink-0 items-center gap-1 pt-6 text-xs text-violet-300">
              {t("editor.preview")} <ExternalLink className="size-3" />
            </Link>
          </div>

          {p.status === "removed" && (
            <Card className="mb-5 flex items-start gap-3 border-red-400/20 bg-red-400/[0.05] p-4 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-300" />
              {t("editor.removedNotice", { reason: p.removed_reason ?? "—" })}
            </Card>
          )}

          {/* Analytics */}
          <section className="mb-6">
            <SectionTitle>{t("editor.analytics")}</SectionTitle>
            <Card className="p-4">
              <div className="mb-4 grid grid-cols-4 gap-2 text-center">
                {[
                  [t("studio.views"), data.analytics.views],
                  [t("editor.sales"), data.analytics.sales],
                  [t("studio.conversion"), `${(data.analytics.conversion * 100).toFixed(1)}%`],
                  [t("editor.downloads"), data.analytics.downloads],
                ].map(([k, v]) => (
                  <div key={k as string}>
                    <p className="font-display text-lg font-semibold tabular-nums">{v as string}</p>
                    <p className="text-[10px] uppercase tracking-wider text-white/35">{k as string}</p>
                  </div>
                ))}
              </div>
              <Bars label={t("editor.sales")} data={data.analytics.daily.map((d) => ({ date: d.date, value: d.sales }))} height={64} />
              <div className="mt-3 flex justify-between border-t border-white/[0.05] pt-3 text-sm">
                <span className="text-white/45">{t("studio.netRevenue")}</span>
                <Stars n={data.analytics.net_stars} className="font-medium" />
              </div>
            </Card>
          </section>

          {p.status === "published" && (
            <section className="mb-6">
              <SectionTitle>{t("editor.shareLink")}</SectionTitle>
              <Card className="p-4">
                <p className="break-all rounded-xl bg-black/50 px-3 py-2.5 font-mono text-xs text-violet-200">{p.share_url}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => { await copyText(p.share_url); haptic.success(); toast(t("common.copied"), "success"); }}>{t("common.copy")}</Button>
                  <Button icon={<Share2 className="size-4" />} onClick={() => shareLink(p.share_url, `${p.title} — ${p.price_stars} ⭐`)}>{t("common.share")}</Button>
                </div>
              </Card>
            </section>
          )}

          <ProductEditor key={p.id + p.status + p.files.length + p.images.length} product={p} bundleProductIds={data.bundleProductIds} onChanged={reload} />

          <div className="mt-3 grid grid-cols-2 gap-2">
            {(p.status === "published" || p.status === "pending_review") && (
              <Button variant="secondary" loading={busy === "hide"} icon={<EyeOff className="size-4" />} onClick={unpublish}>{t("editor.unpublish")}</Button>
            )}
            <Button variant="danger" className={p.status === "published" || p.status === "pending_review" ? "" : "col-span-2"} loading={busy === "delete"} icon={<Trash2 className="size-4" />} onClick={remove}>
              {t("common.delete")}
            </Button>
          </div>

          {data.orders.length > 0 && (
            <section className="mt-8">
              <SectionTitle>{t("editor.sales")}</SectionTitle>
              <Card className="divide-y divide-white/[0.05]">
                {data.orders.map((o) => (
                  <div key={o.id} className="flex items-center gap-3 p-4 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{o.buyer}</p>
                      <p className="text-xs text-white/40">{formatDate(o.at, locale)} · <code className="font-mono">{o.id.slice(0, 8)}</code></p>
                    </div>
                    <Stars n={o.stars} />
                    <OrderStatus status={o.status} />
                  </div>
                ))}
              </Card>
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
