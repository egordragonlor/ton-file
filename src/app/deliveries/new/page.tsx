"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Check, Clapperboard, CloudUpload, ImagePlus, Loader2, Lock, Plus, ShieldCheck, Sparkles, X, Link2, AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { StarGlyph, Stars } from "@/components/ui/stars";
import { useToast } from "@/components/ui/toast";
import { UploadRing } from "@/components/upload-ring";
import { SuccessMark, StatusPill } from "@/components/hud";
import { DeliveryLink } from "@/components/delivery-link";
import { uploadProductFile, uploadProductImage } from "@/components/product-editor";
import { useSession } from "@/lib/client/session";
import { useT } from "@/lib/client/i18n";
import { useMainButton } from "@/lib/client/use-main-button";
import { api, ApiError } from "@/lib/client/api";
import { haptic } from "@/lib/client/telegram";
import { ACCEPT_ATTR, ACCEPT_IMAGES, ALLOWED_TYPES, IMAGE_TYPES, MAX_IMAGE_BYTES, extensionOf, formatBytes, kindOf } from "@/lib/shared/file-types";
import type { Delivery, Product } from "@/lib/client/types";

const EXPIRY = [3, 7, 14, 30, 0] as const;
const PREVIEW_KINDS = new Set(["video", "image", "audio", "document"]);
const ACCEPT_PREVIEW = Object.entries(ALLOWED_TYPES)
  .filter(([, v]) => PREVIEW_KINDS.has(v.kind))
  .map(([e]) => "." + e)
  .join(",");

type Phase = "form" | "working" | "done" | "failed";
type Step = "create" | "upload" | "scan" | "publish";

interface Job {
  file: File;
  role: "original" | "preview";
}

export default function NewDelivery() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { config } = useSession();
  const originalsInput = useRef<HTMLInputElement>(null);
  const previewInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  const [originals, setOriginals] = useState<File[]>([]);
  const [preview, setPreview] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [price, setPrice] = useState("");
  const [days, setDays] = useState<number>(14);
  const [description, setDescription] = useState("");

  const [phase, setPhase] = useState<Phase>("form");
  const [step, setStep] = useState<Step>("create");
  const [jobIndex, setJobIndex] = useState(0);
  const [sent, setSent] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inReview, setInReview] = useState(false);

  const maxBytes = (config?.maxFileSizeMb ?? 50) * 1024 * 1024;
  const maxFiles = config?.maxFilesPerProduct ?? 10;
  const priceN = Number(price);
  const priceValid = Number.isInteger(priceN) && priceN >= (config?.minPriceStars ?? 1) && priceN <= (config?.maxPriceStars ?? 100000);
  const net = priceValid ? priceN - Math.floor((priceN * (config?.commissionBps ?? 0)) / 10000) : 0;
  const canCreate = originals.length > 0 && title.trim().length > 0 && priceValid && phase === "form";

  const jobs: Job[] = useMemo(() => [...(preview ? [{ file: preview, role: "preview" as const }] : []), ...originals.map((file) => ({ file, role: "original" as const }))], [preview, originals]);
  const totalBytes = jobs.reduce((a, j) => a + j.file.size, 0);
  const progress = totalBytes ? Math.min(1, sent / totalBytes) : 0;
  const remaining = speed > 0 ? Math.max(0, (totalBytes - sent) / speed) : null;

  const previewUrl = useMemo(() => (preview && kindOf(extensionOf(preview.name)) === "video" ? URL.createObjectURL(preview) : null), [preview]);
  const coverUrl = useMemo(() => (cover ? URL.createObjectURL(cover) : null), [cover]);
  useEffect(() => () => void (previewUrl && URL.revokeObjectURL(previewUrl)), [previewUrl]);
  useEffect(() => () => void (coverUrl && URL.revokeObjectURL(coverUrl)), [coverUrl]);

  function validate(f: File, previewOnly = false) {
    const ext = extensionOf(f.name);
    const type = ALLOWED_TYPES[ext];
    if (!type) return `.${ext || "?"} — not supported`;
    if (previewOnly && !PREVIEW_KINDS.has(type.kind)) return t("nd.previewHint");
    if (f.size > maxBytes) return `${f.name}: max ${config?.maxFileSizeMb} MB`;
    return null;
  }

  function addOriginals(list: FileList | null) {
    if (!list) return;
    const next: File[] = [];
    for (const f of Array.from(list)) {
      const err = validate(f);
      if (err) toast(err, "error");
      else next.push(f);
    }
    if (next.length) haptic.select();
    setOriginals((o) => [...o, ...next].slice(0, Math.max(1, maxFiles - (preview ? 1 : 0))));
    if (!title && next[0]) setTitle(next[0].name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 100));
  }

  function pickPreview(list: FileList | null) {
    const f = list?.[0];
    if (!f) return;
    const err = validate(f, true);
    if (err) return toast(err, "error");
    haptic.select();
    setPreview(f);
  }

  function pickCover(list: FileList | null) {
    const f = list?.[0];
    if (!f) return;
    if (!IMAGE_TYPES[extensionOf(f.name)] || f.size > MAX_IMAGE_BYTES) return toast("PNG, JPG, WEBP or GIF up to 5 MB", "error");
    haptic.select();
    setCover(f);
  }

  async function run() {
    if (!canCreate) {
      if (!originals.length) toast(t("nd.needFiles"), "error");
      haptic.error();
      return;
    }
    setPhase("working");
    setStep("create");
    setError(null);
    let created: Delivery | null = null;
    try {
      const r = await api<{ delivery: Delivery }>("/api/studio/deliveries", {
        method: "POST",
        json: { title: title.trim(), description: description.trim(), client_contact: client.trim(), price_stars: priceN, expires_in_days: days },
      });
      created = r.delivery;
      setProduct(r.delivery);
      if (cover) await uploadProductImage(r.delivery.id, cover).catch(() => toast("Cover upload failed", "error"));

      let base = 0;
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        setJobIndex(i);
        setStep("upload");
        let lastT = performance.now();
        let lastB = 0;
        await uploadProductFile(
          r.delivery.id,
          j.file,
          (p) => {
            const b = p * j.file.size;
            const now = performance.now();
            const dt = (now - lastT) / 1000;
            if (dt > 0.25) {
              const inst = (b - lastB) / dt;
              setSpeed((s) => (s ? s * 0.6 + inst * 0.4 : inst));
              lastT = now;
              lastB = b;
            }
            setSent(base + b);
            if (p >= 1) setStep("scan");
          },
          j.role,
        );
        base += j.file.size;
        setSent(base);
      }

      setStep("publish");
      try {
        const pub = await api<{ product: Product }>(`/api/studio/products/${r.delivery.id}/publish`, { method: "POST", json: { action: "publish" } });
        setProduct(pub.product);
        setInReview(pub.product.status === "pending_review");
      } catch (e) {
        // An external scanner can keep files quarantined for a while: the delivery stays "processing".
        if (!(e instanceof ApiError && e.code === "scan_pending")) throw e;
      }
      haptic.success();
      setPhase("done");
    } catch (e) {
      haptic.error();
      setError((e as Error).message);
      setPhase("failed");
      if (!created) setPhase("form");
      toast((e as Error).message, "error");
    }
  }

  const { native } = useMainButton({ text: t("nd.create"), onClick: run, visible: phase === "form", enabled: canCreate });

  return (
    <AppShell hideNav>
      <AnimatePresence mode="wait">
        {phase === "form" && (
          <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <section className="mb-5 mt-4">
              <p className="hud-label">{t("nd.subtitle")}</p>
              <h1 className="mt-2 font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.03em]">{t("nd.title")}</h1>
            </section>

            {/* Originals */}
            <section>
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="hud-label flex items-center gap-1.5"><Lock className="size-3" />{t("nd.originals")}</h2>
                <span className="font-mono text-[10px] text-white/35">{formatBytes(originals.reduce((a, f) => a + f.size, 0) || 0).replace(/^0 B$/, "")}</span>
              </div>
              <input ref={originalsInput} type="file" multiple accept={ACCEPT_ATTR} hidden onChange={(e) => (addOriginals(e.target.files), (e.target.value = ""))} />
              <button
                type="button"
                onClick={() => originalsInput.current?.click()}
                className="hud group relative flex w-full flex-col items-center overflow-hidden rounded-[20px] border border-dashed border-violet-400/30 bg-[radial-gradient(80%_120%_at_50%_0%,rgba(139,92,246,0.12),transparent_70%)] px-5 py-7 text-center transition hover:border-violet-400/50 active:scale-[0.99]"
              >
                <span className="grid size-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-[#a78bfa] transition group-hover:scale-105">
                  <CloudUpload className="size-5" strokeWidth={1.7} />
                </span>
                <span className="mt-3 font-medium">{t("nd.drop")}</span>
                <span className="mt-1 text-xs text-[#858596]">{t("nd.dropSub")}</span>
                <span className="mt-2 text-[11px] text-white/35">{t("nd.originalsHint", { mb: config?.maxFileSizeMb ?? 50 })}</span>
              </button>
              {originals.length > 0 && (
                <Card className="mt-2 divide-y divide-white/[0.05]">
                  {originals.map((f, i) => (
                    <motion.div key={`${f.name}-${i}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 p-3">
                      <FileIcon ext={extensionOf(f.name)} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{f.name}</p>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">{formatBytes(f.size)}</p>
                      </div>
                      <button aria-label={t("common.delete")} onClick={() => setOriginals((o) => o.filter((_, k) => k !== i))} className="grid size-8 place-items-center rounded-full text-white/40 hover:bg-white/[0.05] hover:text-white">
                        <X className="size-4" />
                      </button>
                    </motion.div>
                  ))}
                </Card>
              )}
            </section>

            {/* Preview + cover */}
            <section className="mt-6">
              <h2 className="hud-label mb-2 px-1">{t("nd.preview")}</h2>
              <div className="grid grid-cols-[1fr_96px] gap-2">
                <input ref={previewInput} type="file" accept={ACCEPT_PREVIEW} hidden onChange={(e) => (pickPreview(e.target.files), (e.target.value = ""))} />
                <button type="button" onClick={() => previewInput.current?.click()} className="panel relative flex aspect-video items-center justify-center overflow-hidden rounded-[18px] text-left">
                  {previewUrl ? (
                    <video src={previewUrl} muted playsInline autoPlay loop className="absolute inset-0 size-full object-cover" />
                  ) : preview ? (
                    <div className="flex items-center gap-3 px-4"><FileIcon ext={extensionOf(preview.name)} size="sm" /><span className="truncate text-sm">{preview.name}</span></div>
                  ) : (
                    <span className="flex flex-col items-center text-[#858596]">
                      <Clapperboard className="mb-1.5 size-5 text-[#a78bfa]" strokeWidth={1.7} />
                      <span className="text-sm text-white/80">{t("nd.addPreview")}</span>
                    </span>
                  )}
                  {preview && (
                    <span
                      role="button"
                      aria-label={t("common.delete")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreview(null);
                      }}
                      className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/60 backdrop-blur"
                    >
                      <X className="size-3.5" />
                    </span>
                  )}
                </button>
                <input ref={coverInput} type="file" accept={ACCEPT_IMAGES} hidden onChange={(e) => (pickCover(e.target.files), (e.target.value = ""))} />
                <button type="button" onClick={() => coverInput.current?.click()} className="panel relative flex flex-col items-center justify-center overflow-hidden rounded-[18px] text-[#858596]">
                  {coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
                  ) : (
                    <>
                      <ImagePlus className="mb-1 size-5 text-[#a78bfa]" strokeWidth={1.7} />
                      <span className="text-[11px]">{t("nd.cover")}</span>
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 px-1 text-xs leading-relaxed text-white/40">{t("nd.previewHint")}</p>
            </section>

            {/* Details */}
            <section className="mt-6 space-y-4">
              <h2 className="hud-label px-1">{t("nd.details")}</h2>
              <Field label={t("nd.project")}>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={t("nd.projectPh")} />
              </Field>
              <Field label={t("nd.client")}>
                <Input value={client} onChange={(e) => setClient(e.target.value)} maxLength={120} placeholder={t("nd.clientPh")} autoCapitalize="off" autoCorrect="off" />
              </Field>
              <Field label={t("nd.price")} hint={priceValid ? t("nd.youGet", { n: net, pct: (config?.commissionBps ?? 0) / 100 }) : undefined}>
                <div className="relative">
                  <StarGlyph className="absolute left-4 top-1/2 size-5 -translate-y-1/2" />
                  <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="500" className="pl-11 font-display text-lg tabular-nums" />
                </div>
              </Field>
              <div>
                <span className="mb-2 block text-[13px] font-medium text-[#858596]">{t("nd.expires")}</span>
                <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={t("nd.expires")}>
                  {EXPIRY.map((d) => (
                    <button
                      key={d}
                      role="radio"
                      aria-checked={days === d}
                      onClick={() => {
                        haptic.select();
                        setDays(d);
                      }}
                      className={`h-10 rounded-[12px] border text-[13px] font-medium transition ${days === d ? "border-violet-400/60 bg-violet-500/15 text-white" : "border-white/[0.08] bg-[#101017] text-white/55"}`}
                    >
                      {d ? t("nd.days", { n: d }) : t("nd.never")}
                    </button>
                  ))}
                </div>
              </div>
              <Field label={t("nd.description")}>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} placeholder={t("nd.descriptionPh")} />
              </Field>
            </section>

            {!native && (
              <div className="sticky bottom-4 z-20 mt-6">
                <Button size="lg" className="w-full" disabled={!canCreate} onClick={run} icon={<Link2 className="size-4" />}>
                  {t("nd.create")}
                </Button>
              </div>
            )}
          </motion.div>
        )}

        {phase === "working" && (
          <motion.div key="working" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="pt-6">
            <Card className="hud relative overflow-hidden px-5 pb-5 pt-7">
              <div className="scanline" aria-hidden />
              <div className="relative flex flex-col items-center">
                <UploadRing value={step === "create" ? 0.02 : step === "publish" ? 1 : progress}>
                  <div>
                    <p className="font-display text-[40px] font-semibold leading-none tracking-tight tabular-nums">{Math.round((step === "publish" ? 1 : progress) * 100)}<span className="text-xl text-white/40">%</span></p>
                    <p className="hud-label mt-2">{t(`nd.step.${step}`)}</p>
                  </div>
                </UploadRing>
                <p className="mt-5 max-w-full truncate text-sm font-medium">{jobs[jobIndex]?.file.name}</p>
                <p className="mt-1 font-mono text-[11px] text-white/40">
                  {t("nd.fileOf", { a: Math.min(jobIndex + 1, jobs.length), b: jobs.length })} · {formatBytes(jobs[jobIndex]?.file.size ?? 0)}
                </p>
              </div>
              <div className="relative mt-6 grid grid-cols-3 divide-x divide-white/[0.06] rounded-[14px] border border-white/[0.06] bg-[#101017] py-3 text-center">
                <div>
                  <p className="hud-label">{t("nd.speed")}</p>
                  <p className="mt-1 font-mono text-[13px] tabular-nums">{speed ? `${formatBytes(speed)}/s` : "—"}</p>
                </div>
                <div>
                  <p className="hud-label">{t("nd.eta")}</p>
                  <p className="mt-1 font-mono text-[13px] tabular-nums">{remaining !== null && step === "upload" ? formatEta(remaining) : "—"}</p>
                </div>
                <div>
                  <p className="hud-label">{t("nd.sent")}</p>
                  <p className="mt-1 font-mono text-[13px] tabular-nums">{formatBytes(sent || 0).replace(/^0 B$/, "0")}</p>
                </div>
              </div>
              <ol className="relative mt-5 space-y-2.5">
                {(["create", "upload", "scan", "publish"] as Step[]).map((s) => {
                  const order = ["create", "upload", "scan", "publish"];
                  const done = order.indexOf(s) < order.indexOf(step) || (s === "upload" && step === "scan" && jobIndex === jobs.length - 1 && progress >= 1);
                  const active = s === step;
                  return (
                    <li key={s} className="flex items-center gap-3 text-sm">
                      <span className={`grid size-5 place-items-center rounded-full border ${done ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300" : active ? "border-violet-400/50 text-violet-200" : "border-white/10 text-white/25"}`}>
                        {done ? <Check className="size-3" /> : active ? <Loader2 className="size-3 animate-spin" /> : <span className="size-1 rounded-full bg-current" />}
                      </span>
                      <span className={done || active ? "text-white/85" : "text-white/35"}>{t(`nd.step.${s}`)}</span>
                      {s === "scan" && active && <ShieldCheck className="ml-auto size-4 text-violet-300" />}
                    </li>
                  );
                })}
              </ol>
            </Card>
          </motion.div>
        )}

        {phase === "done" && product && (
          <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pt-2">
            <div className="flex flex-col items-center text-center">
              <SuccessMark size={92} tone="violet" />
              <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="-mt-4 font-display text-[28px] font-semibold tracking-[-0.03em]">
                {t("nd.done")}
              </motion.h1>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-2 max-w-xs text-sm leading-relaxed text-[#858596]">
                {inReview ? t("nd.inReview") : t("nd.doneText")}
              </motion.p>
            </div>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
              <Card className="mt-6 p-4">
                <p className="hud-label mb-2.5">{t("nd.link")}</p>
                <DeliveryLink url={product.share_url} title={product.title} />
                <div className="mt-4 flex items-center justify-between border-t border-white/[0.05] pt-3.5">
                  <span className="text-sm text-[#858596]">{t("nd.status")}</span>
                  <StatusPill status={inReview ? "processing" : "awaiting_payment"} />
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-sm text-[#858596]">{t("cv.price")}</span>
                  <Stars n={product.price_stars} className="font-medium" />
                </div>
              </Card>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => router.replace(`/deliveries/${product.id}`)}>{t("nd.view")}</Button>
                <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => window.location.reload()}>{t("nd.another")}</Button>
              </div>
            </motion.div>
          </motion.div>
        )}

        {phase === "failed" && (
          <motion.div key="failed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pt-10 text-center">
            <AlertTriangle className="mx-auto size-8 text-amber-300" />
            <p className="mt-4 font-display text-xl font-semibold">{error}</p>
            <p className="mx-auto mt-2 max-w-xs text-sm text-[#858596]">{t("nd.failed")}</p>
            {product && (
              <Link href={`/deliveries/${product.id}`} className="mt-6 inline-block">
                <Button icon={<Sparkles className="size-4" />}>{t("nd.view")}</Button>
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}

function formatEta(sec: number) {
  if (!isFinite(sec)) return "—";
  if (sec < 60) return `${Math.ceil(sec)}s`;
  const m = Math.floor(sec / 60);
  return `${m}m ${Math.ceil(sec % 60)}s`;
}
