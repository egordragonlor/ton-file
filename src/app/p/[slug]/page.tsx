"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "motion/react";
import { BadgeCheck, Download, Flag, Layers, Lock, Settings2, Share2, ShieldCheck, Zap, Send, Check } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Badge, Button, Card, Skeleton, Textarea } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Stars } from "@/components/ui/stars";
import { Sheet } from "@/components/ui/sheet";
import { ProductCover, ProductRow } from "@/components/product-card";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { useT, formatDate, useLocale, useCategoryName, type TKey } from "@/lib/client/i18n";
import { useMainButton } from "@/lib/client/use-main-button";
import { api, ApiError } from "@/lib/client/api";
import { haptic, openInvoice, shareLink } from "@/lib/client/telegram";
import { formatBytes } from "@/lib/shared/file-types";
import type { Product } from "@/lib/client/types";

interface Data {
  product: Product;
  bundleItems: Product[];
  viewer: { authenticated: boolean; access: "owner" | "buyer" | "bundle" | "staff" | null; orderId: string | null; openOrderId: string | null; termsAccepted: boolean };
}

const REPORT_KINDS = ["illegal", "copyright", "malware", "scam", "other"] as const;

export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const t = useT();
  const catName = useCategoryName();
  const { locale } = useLocale();
  const router = useRouter();
  const toast = useToast();
  const { status, config } = useSession();
  const { data, error } = useApi<Data>(`/api/products/${slug}`, { public: true });
  const [agree, setAgree] = useState(false);
  const [buying, setBuying] = useState(false);
  const [img, setImg] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportKind, setReportKind] = useState<(typeof REPORT_KINDS)[number]>("copyright");
  const [reportMsg, setReportMsg] = useState("");
  const [reporting, setReporting] = useState(false);

  const p = data?.product;
  const v = data?.viewer;
  // Private deliveries have their own client presentation.
  useEffect(() => {
    if (p?.kind === "delivery") router.replace(`/d/${p.slug}`);
  }, [p?.kind, p?.slug, router]);
  const canBuy = !!p && !!v && status === "ready" && !v.access && p.status === "published" && !!config?.salesEnabled;
  const termsOk = !!v?.termsAccepted || agree;

  const buy = useCallback(async () => {
    if (!p || buying) return;
    if (!termsOk) {
      haptic.error();
      toast(t("product.acceptTerms"), "error");
      return;
    }
    setBuying(true);
    try {
      const { orderId, invoiceLink } = await api<{ orderId: string; invoiceLink: string }>("/api/orders", {
        method: "POST",
        json: { slug: p.slug, acceptTerms: true },
      });
      const result = await openInvoice(invoiceLink);
      // The callback result is a UI hint only — the checkout screen asks the server.
      router.push(`/checkout/${orderId}?r=${result}`);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError && e.code === "already_owned") router.refresh();
      toast((e as Error).message, "error");
    } finally {
      setBuying(false);
    }
  }, [p, buying, termsOk, router, toast, t]);

  const { native } = useMainButton({
    text: p ? t("product.buy", { price: `${p.price_stars} ⭐` }) : "",
    onClick: buy,
    visible: canBuy,
    loading: buying,
    enabled: termsOk,
  });

  async function sendReport() {
    if (!p) return;
    setReporting(true);
    try {
      await api("/api/reports", { method: "POST", json: { kind: reportKind, productSlug: p.slug, message: reportMsg } });
      toast(t("product.reportSent"), "success");
      setReportOpen(false);
      setReportMsg("");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setReporting(false);
    }
  }

  const bot = config?.botUsername;
  const images = p?.images.length ? p.images : null;

  return (
    <AppShell publicOk hideNav>
      {error ? (
        <Card className="mt-6 flex flex-col items-center p-8 text-center">
          <Lock className="mb-3 size-6 text-white/30" />
          <p className="font-display text-lg">{error}</p>
          <Link href="/discover" className="mt-4"><Button variant="secondary">{t("library.browse")}</Button></Link>
        </Card>
      ) : !p || !v ? (
        <div className="mt-3 space-y-3"><Skeleton className="aspect-[4/3]" /><Skeleton className="h-24" /><Skeleton className="h-32" /></div>
      ) : (
        <>
          {/* Gallery */}
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="relative mt-2">
            {images ? (
              <>
                <div
                  className="no-scrollbar -mx-4 flex snap-x snap-mandatory overflow-x-auto"
                  onScroll={(e) => setImg(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
                >
                  {images.map((im) => (
                    <div key={im.id} className="w-full shrink-0 snap-center px-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={im.url} alt={p.title} className="aspect-[4/3] w-full rounded-3xl border border-white/[0.06] object-cover" />
                    </div>
                  ))}
                </div>
                {images.length > 1 && (
                  <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
                    {images.map((im, i) => <span key={im.id} className={`h-1.5 rounded-full transition-all ${i === img ? "w-5 bg-white" : "w-1.5 bg-white/25"}`} />)}
                  </div>
                )}
              </>
            ) : (
              <ProductCover p={p} className="aspect-[4/3] rounded-3xl border border-white/[0.06]" />
            )}
          </motion.div>

          {/* Title & price */}
          <div className="mt-5">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {p.category && <Badge tone="violet">{catName(p.category)}</Badge>}
              {p.is_bundle && <Badge tone="blue"><Layers className="size-3" />{t("common.bundle")}</Badge>}
              {p.is_demo && <Badge tone="warn">{t("common.demo")}</Badge>}
              {p.status === "removed" && <Badge tone="danger">{t("product.removed")}</Badge>}
            </div>
            <h1 className="font-display text-[26px] font-semibold leading-tight">{p.title}</h1>
            <div className="mt-3 flex items-center justify-between">
              <Stars n={p.price_stars} className="font-display text-3xl font-semibold" />
              <div className="flex gap-2">
                <button aria-label={t("common.share")} onClick={() => shareLink(p.share_url, p.title)} className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.04]">
                  <Share2 className="size-4" />
                </button>
                {status === "ready" && v.access !== "owner" && (
                  <button aria-label={t("product.report")} onClick={() => setReportOpen(true)} className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.04]">
                    <Flag className="size-4 text-white/60" />
                  </button>
                )}
              </div>
            </div>
            <p className="mt-1 text-xs text-white/40">
              {p.files.length === 1 ? t("common.file") : t("common.files", { n: p.files.length })}
              {p.total_size ? ` · ${formatBytes(p.total_size)}` : ""} · {t("common.sales", { n: p.sales_count })}
            </p>
          </div>

          {/* Creator */}
          {p.creator && (
            <Link href={p.creator.handle ? `/s/${p.creator.handle}` : "#"} className="mt-5 block">
              <Card className="flex items-center gap-3 p-3.5">
                <div className="grid size-11 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-violet-600 to-blue-600 font-semibold">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.creator.avatar_url ? <img src={p.creator.avatar_url} alt="" className="size-full object-cover" /> : p.creator.name[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-white/40">{t("product.creator")}</p>
                  <p className="flex items-center gap-1 truncate font-medium">
                    {p.creator.name}
                    {p.creator.is_verified && <BadgeCheck className="size-4 text-sky-400" />}
                  </p>
                </div>
                <span className="text-xs text-violet-300">{t("product.viewStore")}</span>
              </Card>
            </Link>
          )}

          {p.description && <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-white/70">{p.description}</p>}

          {/* Files */}
          {p.files.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">{t("product.included")}</h2>
              <Card className="divide-y divide-white/[0.05]">
                {p.files.map((f) => (
                  <div key={f.id} className="flex items-center gap-3 p-3.5">
                    <FileIcon ext={f.extension} size="sm" />
                    <p className="min-w-0 flex-1 truncate text-sm">{f.name}</p>
                    <span className="text-xs text-white/40">{formatBytes(f.size_bytes)}</span>
                  </div>
                ))}
              </Card>
            </section>
          )}

          {data.bundleItems.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">{t("product.inBundle")}</h2>
              <Card className="divide-y divide-white/[0.05]">
                {data.bundleItems.map((b) => <ProductRow key={b.id} p={b} href={`/p/${b.slug}`} />)}
              </Card>
            </section>
          )}

          <div className="mt-6 grid grid-cols-3 gap-2 text-center text-[11px] text-white/45">
            {[
              [ShieldCheck, t("product.secure")],
              [Zap, t("product.instant")],
              [Lock, t("product.private")],
            ].map(([Icon, label]) => {
              const I = Icon as typeof Lock;
              return (
                <div key={label as string} className="rounded-2xl border border-white/[0.05] bg-white/[0.02] px-2 py-3">
                  <I className="mx-auto mb-1.5 size-4 text-violet-300" />
                  {label as string}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-center text-xs text-white/30">{formatDate(p.published_at ?? p.created_at, locale, { day: "numeric", month: "long", year: "numeric" })}</p>
          {/* room for the fixed action area */}
          <div className={v.termsAccepted || !canBuy ? "h-16" : "h-36"} aria-hidden />

          {/* Action area */}
          <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black via-black/95 to-transparent px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-8">
            <div className="mx-auto max-w-lg">
              {status === "outside" ? (
                <a href={bot ? `https://t.me/${bot}?startapp=p_${p.slug}` : "#"}>
                  <Button size="lg" className="w-full" icon={<Send className="size-4" />}>{t("gate.openInTelegram")}</Button>
                </a>
              ) : v.access === "owner" ? (
                <Link href={`/studio/products/${p.id}`}><Button size="lg" variant="secondary" className="w-full" icon={<Settings2 className="size-4" />}>{t("product.manage")}</Button></Link>
              ) : v.access && v.orderId ? (
                <Link href={`/library/${v.orderId}`}>
                  <Button size="lg" className="w-full" icon={<Download className="size-4" />}>{t("product.download")}</Button>
                  <p className="mt-2 text-center text-xs text-emerald-300/80">{v.access === "bundle" ? t("product.ownedViaBundle") : t("product.owned")}</p>
                </Link>
              ) : !canBuy ? (
                <p className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-center text-sm text-white/50">
                  {!config?.salesEnabled ? t("product.salesPaused") : t("product.notForSale")}
                </p>
              ) : (
                <>
                  {!v.termsAccepted && (
                    <label className="mb-3 flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-white/55">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={agree}
                        onClick={() => {
                          haptic.select();
                          setAgree(!agree);
                        }}
                        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition ${agree ? "border-violet-500 bg-violet-600" : "border-white/25"}`}
                      >
                        {agree && <Check className="size-3.5" />}
                      </button>
                      <span>
                        {t("product.terms")}{" "}
                        <Link href="/terms" className="text-violet-300 underline-offset-2 hover:underline">{t("product.termsLink")}</Link>
                      </span>
                    </label>
                  )}
                  {!native && (
                    <Button size="lg" className="w-full" loading={buying} disabled={!termsOk} onClick={buy}>
                      {t("product.buy", { price: `${p.price_stars} ⭐` })}
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          <Sheet open={reportOpen} onClose={() => setReportOpen(false)} title={t("product.reportTitle")}>
            <div className="space-y-2" role="radiogroup">
              {REPORT_KINDS.map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={reportKind === k}
                  onClick={() => setReportKind(k)}
                  className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm transition ${reportKind === k ? "border-violet-500/60 bg-violet-500/10" : "border-white/[0.08]"}`}
                >
                  {t(`report.${k}` as TKey)}
                  {reportKind === k && <Check className="size-4 text-violet-300" />}
                </button>
              ))}
            </div>
            <Textarea className="mt-3" placeholder={t("product.reportDetails")} value={reportMsg} maxLength={2000} onChange={(e) => setReportMsg(e.target.value)} />
            <Button className="mt-4 w-full" loading={reporting} onClick={sendReport}>{t("product.report")}</Button>
          </Sheet>
        </>
      )}
    </AppShell>
  );
}
