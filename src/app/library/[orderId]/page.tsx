"use client";

import { use, useState } from "react";
import { motion } from "motion/react";
import { Download, Clock, LifeBuoy, Loader2 } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Stars } from "@/components/ui/stars";
import { ProductCover } from "@/components/product-card";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { haptic, openTelegramLink, startDownload } from "@/lib/client/telegram";
import { formatBytes } from "@/lib/shared/file-types";
import type { Product } from "@/lib/client/types";

interface Data { order: { id: string; amount_stars: number; paid_at: string }; products: Product[] }

export default function DownloadPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const t = useT();
  const { locale } = useLocale();
  const toast = useToast();
  const { config } = useSession();
  const { data, error, loading } = useApi<Data>(`/api/library/${orderId}`);
  const [busy, setBusy] = useState<string | null>(null);

  async function download(fileId: string) {
    setBusy(fileId);
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/downloads/${fileId}`, { method: "POST" });
      haptic.success();
      startDownload(r.url, r.fileName);
    } catch (e) {
      haptic.error();
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  const main = data?.products[0];
  return (
    <AppShell hideNav>
      {loading ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-60" /><Skeleton className="h-32" /></div>
      ) : error || !data || !main ? (
        <Card className="mt-6 p-6 text-center text-sm text-white/60">{error ?? "—"}</Card>
      ) : (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card glow className="relative mt-3 overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-10 -top-10 size-48 rounded-full bg-blue-600/25 blur-3xl" />
            <div className="relative flex items-center gap-4">
              <ProductCover p={main} className="size-20 shrink-0 rounded-2xl" />
              <div className="min-w-0">
                <h1 className="font-display text-xl font-semibold leading-snug">{main.title}</h1>
                <p className="mt-1 flex items-center gap-2 text-xs text-white/45">
                  <Stars n={data.order.amount_stars} /> · {formatDate(data.order.paid_at, locale, { day: "numeric", month: "long", year: "numeric" })}
                </p>
              </div>
            </div>
          </Card>

          {data.products.map((p, i) => (
            <section key={p.id} className="mt-5">
              {(i > 0 || data.products.length > 1) && <h2 className="mb-2 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">{p.title}</h2>}
              <Card className="divide-y divide-white/[0.05]">
                {p.files.length === 0 && i > 0 && <p className="p-4 text-sm text-white/40">—</p>}
                {p.files.map((f) => (
                  <div key={f.id} className="flex items-center gap-3 p-3.5">
                    <FileIcon ext={f.extension} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.name}</p>
                      <p className="text-xs text-white/40">{f.extension.toUpperCase()} · {formatBytes(f.size_bytes)}</p>
                    </div>
                    <Button size="sm" aria-label={`${t("library.download")} ${f.name}`} disabled={!!busy} onClick={() => download(f.id)} icon={busy === f.id ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}>
                      {t("library.download")}
                    </Button>
                  </div>
                ))}
              </Card>
            </section>
          ))}

          <p className="mt-4 flex items-start gap-2 px-1 text-xs text-white/40">
            <Clock className="mt-0.5 size-3.5 shrink-0" />
            {t("library.downloadHint")}
          </p>

          <Card className="mt-6 flex items-center gap-3 p-4">
            <LifeBuoy className="size-5 shrink-0 text-violet-300" />
            <div className="flex-1">
              <p className="text-sm font-medium">{t("library.help")}</p>
              <p className="text-xs text-white/45">{t("library.helpText")} <code className="font-mono">{data.order.id.slice(0, 8)}</code></p>
            </div>
            {config?.botUsername && (
              <Button size="sm" variant="secondary" onClick={() => openTelegramLink(`https://t.me/${config.botUsername}`)}>{t("library.openBot")}</Button>
            )}
          </Card>
        </motion.div>
      )}
    </AppShell>
  );
}
