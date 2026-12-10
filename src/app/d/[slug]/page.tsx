"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BadgeCheck, Check, Clock4, Download, FileStack, HardDrive, Loader2, Lock, Play, Send, Settings2, ShieldCheck, Hourglass, Ban, FileText } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Stars } from "@/components/ui/stars";
import { useToast } from "@/components/ui/toast";
import { Row, StatusPill, SuccessMark } from "@/components/hud";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import { useMainButton } from "@/lib/client/use-main-button";
import { api, ApiError } from "@/lib/client/api";
import { haptic, openExternal, openInvoice, openTelegramLink, startDownload } from "@/lib/client/telegram";
import { formatBytes, kindOf } from "@/lib/shared/file-types";
import type { Product } from "@/lib/client/types";

interface Data {
  delivery: Product;
  state: { expired: boolean; closed: boolean; published: boolean };
  viewer: { authenticated: boolean; access: "owner" | "buyer" | "bundle" | "staff" | null; orderId: string | null; openOrderId: string | null; termsAccepted: boolean };
  transaction: { orderId: string; amount_stars: number; paid_at: string; is_test_env: boolean; charge_id: string | null } | null;
}

interface PreviewSrc {
  url: string;
  mime: string;
  kind: string;
}

const POLL_MS = 1500;
const POLL_WINDOW_MS = 90_000;

export default function ClientPreview({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const t = useT();
  const { locale } = useLocale();
  const toast = useToast();
  const { status, config } = useSession();
  const { data, error, reload } = useApi<Data>(`/api/deliveries/${slug}`, { public: true });
  const [agree, setAgree] = useState(false);
  const [paying, setPaying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [busyFile, setBusyFile] = useState<string | null>(null);

  const d = data?.delivery;
  const v = data?.viewer;
  const st = data?.state;
  const unlocked = v?.access === "buyer" || v?.access === "owner" || v?.access === "staff";
  const paid = v?.access === "buyer";
  const canPay = !!d && !!v && !!st && status === "ready" && !v.access && st.published && !st.expired && !st.closed && !!config?.salesEnabled;
  const termsOk = !!v?.termsAccepted || agree;
  const priceLabel = d ? `${d.price_stars.toLocaleString("en-US").replace(/,/g, " ")} ⭐` : "";

  const waitForPayment = useCallback(
    async (orderId: string) => {
      setConfirming(true);
      const until = Date.now() + POLL_WINDOW_MS;
      while (Date.now() < until) {
        try {
          const r = await api<{ order: { status: string } }>(`/api/orders/${orderId}`);
          if (r.order.status === "paid") {
            haptic.success();
            setConfirming(false);
            setCelebrate(true);
            await reload();
            setTimeout(() => setCelebrate(false), 2600);
            return;
          }
          if (r.order.status !== "created") break;
        } catch {
          /* keep polling */
        }
        await new Promise((res) => setTimeout(res, POLL_MS));
      }
      setConfirming(false);
    },
    [reload],
  );

  const pay = useCallback(async () => {
    if (!d || paying) return;
    if (!termsOk) {
      haptic.error();
      toast(t("product.acceptTerms"), "error");
      return;
    }
    setPaying(true);
    try {
      const { orderId, invoiceLink } = await api<{ orderId: string; invoiceLink: string }>("/api/orders", { method: "POST", json: { slug: d.slug, acceptTerms: true } });
      const result = await openInvoice(invoiceLink);
      if (result === "unsupported") openTelegramLink(invoiceLink);
      // The invoice callback is only a hint: access is granted when the server receives successful_payment.
      if (result === "paid" || result === "pending" || result === "unsupported") await waitForPayment(orderId);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError && (e.code === "already_owned" || e.code === "delivery_paid" || e.code === "delivery_expired")) reload();
      toast((e as Error).message, "error");
    } finally {
      setPaying(false);
    }
  }, [d, paying, termsOk, toast, t, waitForPayment, reload]);

  // Coming back after paying in another window: check the open order once.
  const checked = useRef(false);
  useEffect(() => {
    if (!checked.current && v?.openOrderId && !v.access) {
      checked.current = true;
      api<{ order: { status: string } }>(`/api/orders/${v.openOrderId}`)
        .then((r) => {
          if (r.order.status === "paid") reload();
        })
        .catch(() => {});
    }
  }, [v, reload]);

  const { native } = useMainButton({
    text: d ? t("cv.approve", { price: priceLabel }).toUpperCase() : "",
    onClick: pay,
    visible: canPay && !confirming,
    loading: paying,
    enabled: termsOk,
  });

  async function download(fileId: string) {
    setBusyFile(fileId);
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/downloads/${fileId}`, { method: "POST" });
      haptic.success();
      startDownload(r.url, r.fileName);
      reload();
    } catch (e) {
      haptic.error();
      toast((e as Error).message, "error");
    } finally {
      setBusyFile(null);
    }
  }

  const formats = useMemo(() => [...new Set((d?.files ?? []).map((f) => f.extension.toUpperCase()))].join(" · "), [d]);
  const bot = config?.botUsername;

  return (
    <AppShell publicOk hideNav variant="client">
      {error ? (
        <Card className="mt-8 flex flex-col items-center p-8 text-center">
          <Lock className="mb-3 size-6 text-white/30" />
          <p className="font-display text-lg">{error}</p>
        </Card>
      ) : !d || !v || !st ? (
        <div className="mt-2 space-y-3"><Skeleton className="-mx-4 aspect-video rounded-none" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
      ) : (
        <>
          {v.access === "owner" && (
            <Link href={`/deliveries/${d.id}`} className="mb-3 mt-2 flex items-center justify-between rounded-[14px] border border-violet-400/20 bg-violet-500/[0.07] px-3.5 py-2.5 text-[13px] text-violet-100">
              {t("cv.ownerNote")}
              <Settings2 className="size-4 text-violet-300" />
            </Link>
          )}

          <PreviewStage delivery={d} unlocked={unlocked} />

          {/* Title */}
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-6">
            <div className="flex items-center gap-2">
              {paid ? <StatusPill status="paid" /> : st.expired ? <StatusPill status="expired" /> : <StatusPill status="awaiting_payment" />}
              {data.transaction?.is_test_env && <span className="hud-label text-amber-300">Test</span>}
            </div>
            <h1 className="mt-3 font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.035em]">{d.title}</h1>
            {d.creator && (
              <div className="mt-4 flex items-center gap-3">
                <div className="grid size-10 place-items-center overflow-hidden rounded-full bg-[linear-gradient(135deg,#8b5cf6,#38bdf8)] text-sm font-semibold">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {d.creator.avatar_url ? <img src={d.creator.avatar_url} alt="" className="size-full object-cover" /> : d.creator.name[0]}
                </div>
                <div className="min-w-0">
                  <p className="hud-label">{t("cv.deliveredBy")}</p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[15px] font-medium">
                    {d.creator.name}
                    {d.creator.is_verified && <BadgeCheck className="size-4 text-sky-400" />}
                  </p>
                </div>
              </div>
            )}
            {d.description && <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-white/70">{d.description}</p>}
          </motion.section>

          {/* Delivery info */}
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }} className="mt-6 grid grid-cols-3 gap-2">
            {[
              [FileStack, t("cv.format"), formats || "—"],
              [HardDrive, t("cv.size"), formatBytes(d.total_size || 0)],
              [Clock4, t("cv.validUntil"), d.delivery_expires_at ? formatDate(d.delivery_expires_at, locale) : "∞"],
            ].map(([Icon, label, value], i) => {
              const I = Icon as typeof Clock4;
              return (
                <div key={i} className="panel rounded-[16px] p-3">
                  <I className="size-4 text-[#a78bfa]" strokeWidth={1.7} />
                  <p className="hud-label mt-2.5">{label as string}</p>
                  <p className="mt-1 truncate text-[13px] font-medium">{value as string}</p>
                </div>
              );
            })}
          </motion.div>

          {/* Files */}
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }} className="mt-6">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="hud-label">{t("cv.files")}</h2>
              {!unlocked && <span className="flex items-center gap-1 text-[11px] text-white/40"><Lock className="size-3" />{t("cv.locked")}</span>}
            </div>
            <Card className="divide-y divide-white/[0.05]">
              {d.files.map((f, i) => (
                <motion.div key={f.id} initial={false} animate={{ opacity: 1 }} className="flex items-center gap-3 p-3.5">
                  <FileIcon ext={f.extension} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm ${unlocked ? "" : "text-white/70"}`}>{f.name}</p>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">{formatBytes(f.size_bytes)}</p>
                  </div>
                  {unlocked ? (
                    <motion.div initial={celebrate ? { scale: 0.6, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.6 + i * 0.08 }}>
                      <Button size="sm" loading={busyFile === f.id} onClick={() => download(f.id)} icon={<Download className="size-3.5" />}>
                        {t("cv.download")}
                      </Button>
                    </motion.div>
                  ) : (
                    <span className="grid size-8 place-items-center rounded-full border border-white/[0.07] bg-white/[0.03]"><Lock className="size-3.5 text-white/40" /></span>
                  )}
                </motion.div>
              ))}
            </Card>
          </motion.section>

          {/* Transaction */}
          {data.transaction && (
            <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-6">
              <h2 className="hud-label mb-2 px-1">{t("cv.tx")}</h2>
              <Card className="divide-y divide-white/[0.05] px-4 py-1">
                <Row label={t("cv.amount")}><Stars n={data.transaction.amount_stars} /></Row>
                <Row label={t("cv.paidAt")}>{formatDate(data.transaction.paid_at, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</Row>
                <Row label={t("cv.order")} mono>{data.transaction.orderId.slice(0, 8).toUpperCase()}</Row>
                {data.transaction.charge_id && <Row label={t("cv.charge")} mono>{data.transaction.charge_id}</Row>}
              </Card>
            </motion.section>
          )}

          <p className="mt-6 flex items-start gap-2 px-1 text-xs leading-relaxed text-white/35">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#a78bfa]" />
            {t("cv.secure")}
          </p>

          <div className={canPay && !v.termsAccepted ? "h-40" : "h-24"} aria-hidden />

          {/* Action area */}
          <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#08080d] via-[#08080d]/95 to-transparent px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-10">
            <div className="mx-auto max-w-lg">
              {status === "outside" ? (
                <a href={bot ? `https://t.me/${bot}?startapp=d_${d.slug}` : "#"}>
                  <Button size="lg" className="w-full" icon={<Send className="size-4" />}>{t("gate.openInTelegram")}</Button>
                </a>
              ) : unlocked ? null : st.closed ? (
                <StateNote icon={<Ban className="size-4" />} title={t("cv.closed")} text={t("cv.closedText")} />
              ) : st.expired ? (
                <StateNote icon={<Hourglass className="size-4" />} title={t("cv.expired")} text={t("cv.expiredText")} />
              ) : !st.published ? (
                <StateNote icon={<Lock className="size-4" />} title={t("cv.inactive")} />
              ) : !config?.salesEnabled ? (
                <StateNote icon={<Lock className="size-4" />} title={t("product.salesPaused")} />
              ) : (
                <>
                  <div className="mb-3 flex items-end justify-between px-1">
                    <span className="hud-label">{t("cv.price")}</span>
                    <Stars n={d.price_stars} className="font-display text-[26px] font-semibold tracking-tight" />
                  </div>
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
                        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition ${agree ? "border-violet-500 bg-[#8b5cf6]" : "border-white/25"}`}
                      >
                        {agree && <Check className="size-3.5" />}
                      </button>
                      <span>
                        {t("product.terms")}{" "}
                        <Link href="/terms" className="text-[#a78bfa] underline-offset-2 hover:underline">{t("product.termsLink")}</Link>
                      </span>
                    </label>
                  )}
                  {!native && (
                    <Button size="lg" className="w-full uppercase tracking-wide" loading={paying} disabled={!termsOk} onClick={pay} icon={<ShieldCheck className="size-4" />}>
                      {t("cv.approve", { price: priceLabel })}
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Confirming / success overlays */}
          <AnimatePresence>
            {(confirming || celebrate) && (
              <motion.div className="fixed inset-0 z-[80] grid place-items-center bg-[#08080d]/85 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="status" aria-live="polite">
                {confirming ? (
                  <div className="flex flex-col items-center text-center">
                    <div className="relative grid size-24 place-items-center">
                      <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-violet-400 border-r-sky-400/60" />
                      <span className="absolute inset-3 animate-spin-slow rounded-full border border-dashed border-white/15" />
                      <Loader2 className="size-6 animate-spin text-white/60" />
                    </div>
                    <p className="mt-6 text-sm text-white/70">{t("cv.confirming")}</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center px-8 text-center">
                    <SuccessMark size={104} />
                    <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="-mt-4 font-display text-[28px] font-semibold tracking-tight">
                      {t("cv.success")}
                    </motion.p>
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-2 text-sm text-[#858596]">
                      {t("cv.successText")}
                    </motion.p>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </AppShell>
  );
}

function StateNote({ icon, title, text }: { icon: React.ReactNode; title: string; text?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[16px] border border-white/[0.07] bg-[#15151f] p-4">
      <span className="mt-0.5 text-white/50">{icon}</span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        {text && <p className="mt-0.5 text-xs text-[#858596]">{text}</p>}
      </div>
    </div>
  );
}

/** Cinematic preview: plays the creator's preview file (signed, short-lived), else the cover. */
function PreviewStage({ delivery: d, unlocked }: { delivery: Product; unlocked: boolean }) {
  const t = useT();
  const previews = d.previews ?? [];
  const [active, setActive] = useState(previews[0]?.id ?? null);
  const [src, setSrc] = useState<PreviewSrc | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const cur = previews.find((p) => p.id === active) ?? null;
  const kind = cur ? kindOf(cur.extension) : null;

  useEffect(() => {
    if (!active) return;
    let live = true;
    setLoading(true);
    setSrc(null);
    setPlaying(false);
    api<PreviewSrc>(`/api/deliveries/${d.slug}/preview/${active}`, { method: "POST" })
      .then((r) => live && setSrc(r))
      .catch(() => live && setSrc(null))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [active, d.slug]);

  return (
    <motion.div initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }} className="-mx-4">
      <div className="relative aspect-video overflow-hidden bg-black" onContextMenu={(e) => e.preventDefault()}>
        {/* Backdrop */}
        {d.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.cover_url} alt="" className={`absolute inset-0 size-full object-cover ${playing ? "opacity-0" : "opacity-100"} transition-opacity`} />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(90%_100%_at_15%_0%,rgba(139,92,246,0.45),transparent_60%),radial-gradient(70%_90%_at_100%_100%,rgba(56,189,248,0.22),transparent_60%),#0b0b12]" />
        )}

        {src && kind === "video" && (
          <video
            ref={video}
            src={src.url}
            poster={d.cover_url ?? undefined}
            playsInline
            controls={playing}
            controlsList="nodownload noplaybackrate"
            disablePictureInPicture
            onPlay={() => setPlaying(true)}
            className={`absolute inset-0 size-full bg-black object-contain ${playing ? "opacity-100" : "opacity-0"}`}
          />
        )}
        {src && kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src.url} alt={d.title} className="absolute inset-0 size-full object-contain" />
        )}
        {src && kind === "audio" && <audio src={src.url} controls controlsList="nodownload" className="absolute inset-x-4 bottom-4 w-[calc(100%-2rem)]" />}

        {/* Overlay chrome */}
        {!playing && (
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(8,8,13,0.25),transparent_35%,transparent_60%,rgba(8,8,13,0.9))]" />
        )}
        <div className="absolute left-4 top-3 flex items-center gap-2">
          <span className="rounded-full border border-white/15 bg-black/50 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/80 backdrop-blur">
            {unlocked ? t("cv.preview") : t("cv.previewOnly")}
          </span>
        </div>
        {loading && <div className="absolute inset-0 grid place-items-center"><Loader2 className="size-6 animate-spin text-white/60" /></div>}

        {!playing && src && kind === "video" && (
          <button
            onClick={() => {
              haptic.tap();
              video.current?.play();
            }}
            aria-label={t("cv.preview")}
            className="absolute inset-0 grid place-items-center"
          >
            <span className="relative grid size-16 place-items-center rounded-full border border-white/25 bg-white/10 backdrop-blur-md transition active:scale-95">
              <span className="absolute inset-0 animate-pulse-ring rounded-full bg-white/10" />
              <Play className="ml-1 size-6 fill-white" />
            </span>
          </button>
        )}
        {src && kind === "document" && (
          <button onClick={() => openExternal(src.url)} className="absolute inset-0 grid place-items-center">
            <span className="flex items-center gap-2 rounded-full border border-white/20 bg-black/50 px-4 py-2 text-sm backdrop-blur"><FileText className="size-4" />{cur?.name}</span>
          </button>
        )}
        {!previews.length && (
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 px-4 pb-4 text-xs text-white/60">
            <Lock className="size-3.5" />
            {t("cv.noPreview")}
          </div>
        )}
      </div>
      {previews.length > 1 && (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pt-3">
          {previews.map((p, i) => (
            <button
              key={p.id}
              onClick={() => setActive(p.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs transition ${p.id === active ? "border-violet-400/50 bg-violet-500/15 text-white" : "border-white/10 text-white/50"}`}
            >
              {t("cv.preview")} {i + 1}
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}
