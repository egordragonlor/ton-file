"use client";

import Link from "next/link";
import { use, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { CalendarClock, Eye, Plus, Power, Trash2, UserRound, Clapperboard, Lock } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Badge, Button, Card, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Stars } from "@/components/ui/stars";
import { useToast } from "@/components/ui/toast";
import { DeliveryThumb, Row, StatusPill } from "@/components/hud";
import { DeliveryLink } from "@/components/delivery-link";
import { uploadProductFile } from "@/components/product-editor";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { useT, useLocale, formatDate, type TKey } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { confirmDialog, haptic } from "@/lib/client/telegram";
import { ACCEPT_ATTR, ALLOWED_TYPES, extensionOf, formatBytes } from "@/lib/shared/file-types";
import type { Delivery, ProductFile } from "@/lib/client/types";

interface Data {
  delivery: Delivery;
  transactions: { id: string; status: string; amount_stars: number; net_stars: number; fee_stars: number; at: string; charge_id: string | null }[];
}

export default function DeliveryManage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const { locale } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const { config } = useSession();
  const { data, error, loading, reload } = useApi<Data>(`/api/studio/deliveries/${id}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ name: string; p: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const d = data?.delivery;

  async function act(key: string, fn: () => Promise<unknown>, okMsg = t("dm.updated")) {
    setBusy(key);
    try {
      await fn();
      haptic.success();
      toast(okMsg, "success");
      await reload();
    } catch (e) {
      haptic.error();
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function addFiles(list: FileList | null) {
    if (!d || !list) return;
    for (const f of Array.from(list)) {
      if (!ALLOWED_TYPES[extensionOf(f.name)]) {
        toast(`.${extensionOf(f.name) || "?"} — not supported`, "error");
        continue;
      }
      if (f.size > (config?.maxFileSizeMb ?? 50) * 1024 * 1024) {
        toast(`${f.name}: max ${config?.maxFileSizeMb} MB`, "error");
        continue;
      }
      try {
        setUpload({ name: f.name, p: 0 });
        await uploadProductFile(d.id, f, (p) => setUpload({ name: f.name, p }));
      } catch (e) {
        toast((e as Error).message, "error");
      }
    }
    setUpload(null);
    await reload();
  }

  const extend = () =>
    act("extend", () => {
      const base = Math.max(Date.now(), d?.delivery_expires_at ? new Date(d.delivery_expires_at).getTime() : Date.now());
      return api(`/api/studio/products/${id}`, { method: "PATCH", json: { delivery_expires_at: new Date(base + 7 * 86400_000).toISOString() } });
    });

  const togglePublish = () =>
    act("publish", () => api(`/api/studio/products/${id}/publish`, { method: "POST", json: { action: d?.status === "published" ? "unpublish" : "publish" } }));

  async function remove() {
    if (!(await confirmDialog(t("dm.deleteConfirm")))) return;
    setBusy("delete");
    try {
      await api(`/api/studio/products/${id}`, { method: "DELETE" });
      haptic.success();
      router.replace("/deliveries");
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(null);
    }
  }

  const editable = d && d.payment_status !== "paid" && d.status !== "removed";

  return (
    <AppShell hideNav>
      {loading ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-28" /><Skeleton className="h-40" /><Skeleton className="h-32" /></div>
      ) : error || !d ? (
        <Card className="mt-6 p-6 text-center text-sm text-white/60">{error ?? "—"}</Card>
      ) : (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {/* Header */}
          <div className="mt-4 flex items-start gap-4">
            <DeliveryThumb d={d} className="size-20 rounded-[18px]" />
            <div className="min-w-0 flex-1">
              <StatusPill status={d.delivery_status} />
              <h1 className="mt-2 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em]">{d.title}</h1>
              <Stars n={d.price_stars} className="mt-1 font-display text-lg font-medium" />
            </div>
          </div>

          {d.removed_reason && <Card className="mt-4 border-red-400/20 p-3.5 text-sm text-red-200">{d.removed_reason}</Card>}

          {/* Link */}
          {d.status === "published" || d.payment_status === "paid" ? (
            <Card className="mt-5 p-4">
              <p className="hud-label mb-2.5">{t("dm.link")}</p>
              <DeliveryLink url={d.share_url} title={d.title} />
            </Card>
          ) : (
            <Card className="mt-5 p-4 text-sm text-[#858596]">
              {d.delivery_status === "processing" ? t("dm.publishPending") : t("cv.inactive")}
            </Card>
          )}

          {/* Details */}
          <Card className="mt-3 divide-y divide-white/[0.05] px-4 py-1">
            <Row label={t("nd.client")}>
              <span className="inline-flex items-center gap-1.5"><UserRound className="size-3.5 text-white/40" />{d.client_contact || t("dl.noClient")}</span>
            </Row>
            <Row label={t("nd.status")}><Badge tone={d.payment_status === "paid" ? "success" : d.payment_status === "refunded" ? "danger" : "neutral"}>{t(`ps.${d.payment_status}` as TKey)}</Badge></Row>
            {d.paid_by && <Row label={t("cv.paidAt")}>{t("dm.paidBy", { who: d.paid_by })} · {formatDate(d.paid_at, locale)}</Row>}
            <Row label={t("nd.expires")}>
              <span className="inline-flex items-center gap-2">
                <CalendarClock className="size-3.5 text-white/40" />
                {d.delivery_expires_at ? formatDate(d.delivery_expires_at, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : t("nd.never")}
              </span>
            </Row>
            <Row label={t("dm.opens")}><span className="tabular-nums">{d.views_count}</span></Row>
            <Row label={t("cv.size")}>{formatBytes(d.total_size || 0)}</Row>
          </Card>
          {editable && d.delivery_expires_at && (
            <Button variant="ghost" size="sm" className="mt-1.5" loading={busy === "extend"} onClick={extend} icon={<CalendarClock className="size-3.5" />}>{t("dm.extend")}</Button>
          )}

          {/* Files */}
          <section className="mt-6">
            <SectionTitle>{t("dm.previews")}</SectionTitle>
            {d.previews?.length ? (
              <Card className="divide-y divide-white/[0.05]">{d.previews.map((f) => <FileLine key={f.id} f={f} icon={<Clapperboard className="size-3.5 text-[#a78bfa]" />} />)}</Card>
            ) : (
              <p className="px-1 text-sm text-[#858596]">{t("dm.noPreview")}</p>
            )}
          </section>
          <section className="mt-5">
            <SectionTitle
              action={
                editable ? (
                  <button onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-1 text-xs text-[#a78bfa]">
                    <Plus className="size-3.5" />
                    {t("editor.addImage")}
                  </button>
                ) : undefined
              }
            >
              {t("dm.originals")}
            </SectionTitle>
            <input ref={fileInput} type="file" multiple accept={ACCEPT_ATTR} hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
            <Card className="divide-y divide-white/[0.05]">
              {d.files.map((f) => <FileLine key={f.id} f={f} icon={<Lock className="size-3.5 text-white/35" />} />)}
              {upload && (
                <div className="relative overflow-hidden p-3.5 text-sm">
                  <div className="scanline" />
                  <p className="truncate">{upload.name}</p>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full bg-[linear-gradient(90deg,#8b5cf6,#38bdf8)] transition-all" style={{ width: `${upload.p * 100}%` }} /></div>
                </div>
              )}
            </Card>
          </section>

          {/* Transactions */}
          <section className="mt-6">
            <SectionTitle>{t("dm.transactions")}</SectionTitle>
            {data.transactions.length ? (
              <Card className="divide-y divide-white/[0.05]">
                {data.transactions.map((o) => (
                  <div key={o.id} className="flex items-center gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">{t(`status.${o.status}` as TKey)}</p>
                      <p className="truncate font-mono text-[10px] text-white/35">{o.charge_id ?? o.id.slice(0, 8).toUpperCase()} · {formatDate(o.at, locale)}</p>
                    </div>
                    <Stars n={o.status === "refunded" ? -o.net_stars : o.net_stars} signed className={o.status === "paid" ? "text-emerald-300" : o.status === "refunded" ? "text-rose-300" : "text-white/60"} />
                  </div>
                ))}
              </Card>
            ) : (
              <p className="px-1 text-sm text-[#858596]">{t("dm.noTransactions")}</p>
            )}
          </section>

          {/* Actions */}
          <div className="mt-7 grid grid-cols-2 gap-2">
            <Link href={`/d/${d.slug}`}><Button variant="secondary" className="w-full" icon={<Eye className="size-4" />}>{t("dm.clientView")}</Button></Link>
            {d.status !== "removed" && d.payment_status !== "paid" ? (
              <Button variant="secondary" loading={busy === "publish"} onClick={togglePublish} icon={<Power className="size-4" />}>
                {d.status === "published" ? t("dm.disable") : t("dm.enable")}
              </Button>
            ) : (
              <span />
            )}
          </div>
          <Button variant="danger" className="mt-2 w-full" loading={busy === "delete"} onClick={remove} icon={<Trash2 className="size-4" />}>{t("dm.delete")}</Button>
        </motion.div>
      )}
    </AppShell>
  );
}

function FileLine({ f, icon }: { f: ProductFile; icon: React.ReactNode }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 p-3.5">
      <FileIcon ext={f.extension} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{f.name}</p>
        <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">{formatBytes(f.size_bytes)}</p>
      </div>
      {f.scan_status && f.scan_status !== "clean" ? <Badge tone={f.scan_status === "rejected" ? "danger" : "blue"}>{t(`scan.${f.scan_status}` as TKey)}</Badge> : icon}
    </div>
  );
}
