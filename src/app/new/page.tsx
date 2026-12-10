"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import { CheckCircle2, ChevronDown, FilePlus2, Film, Lock, Plus, ShieldCheck, Timer, UploadCloud, X } from "lucide-react";
import { AppShell } from "@/components/shell";
import { LinkBox } from "@/components/transfers/bits";
import { Button, Field, Input, Textarea, Toggle } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { useMoney } from "@/components/deals/money";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { useTr } from "@/lib/client/i18n-transfers";
import { formatBytes, extensionOf } from "@/lib/shared/file-types";
import { haptic } from "@/lib/client/telegram";
import { uploadOriginal, uploadVideoPreview } from "@/lib/client/transfer-upload";
import { transcodePreview } from "@/lib/client/video-transcode";
import { renderVideoPreview } from "@/lib/client/video-preview";

const VIDEO_EXT = new Set(["mp4", "mov", "m4v", "webm", "mkv"]);
const EXPIRY = [null, 7, 30, 90] as const;

interface Item {
  key: string;
  file: File;
  progress: number;
  stage: "queued" | "uploading" | "preview" | "done" | "error";
  error?: string;
}

export default function NewTransfer() {
  const tr = useTr();
  const toast = useToast();
  const { config, me } = useSession();
  const money = useMoney();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [title, setTitle] = useState("");
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [priceOn, setPriceOn] = useState(false);
  const [price, setPrice] = useState("");
  const [password, setPassword] = useState("");
  const [expiry, setExpiry] = useState<(typeof EXPIRY)[number]>(null);
  const [approval, setApproval] = useState(false);
  const [early, setEarly] = useState(false);
  const [phase, setPhase] = useState<"edit" | "working" | "done">("edit");
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<{ id: string; url: string } | null>(null);
  const created = useRef<string | null>(null); // reuse the draft if a retry is needed
  const maxMb = config?.maxFileSizeMb ?? 50;
  const maxLabel = maxMb >= 1024 ? `${Math.round(maxMb / 1024)} GB` : `${maxMb} MB`;

  useEffect(() => {
    if (phase !== "working") return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [phase]);

  const add = (list: FileList | null) => {
    if (!list) return;
    const next: Item[] = [];
    for (const f of Array.from(list)) {
      if (f.size > maxMb * 1048576) {
        toast(tr("new.tooBig", { name: f.name, max: maxLabel }), "error");
        continue;
      }
      next.push({ key: `${f.name}-${f.size}-${f.lastModified}-${Math.random()}`, file: f, progress: 0, stage: "queued" });
    }
    if (!next.length) return;
    haptic.select();
    setItems((cur) => [...cur, ...next]);
    if (!title) setTitle(next[0].file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 100));
  };
  const patch = (key: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const priceN = Number(price);
  const priced = priceOn && Number.isInteger(priceN) && priceN >= 1;
  const total = items.reduce((a, i) => a + i.file.size, 0);
  const overall = total ? items.reduce((a, i) => a + i.file.size * (i.stage === "done" ? 1 : i.stage === "preview" ? 0.95 : i.progress * 0.9), 0) / total : 0;

  const submit = async () => {
    if (!items.length) return toast(tr("new.noFiles"), "error");
    if (!title.trim()) return toast(tr("new.noTitle"), "error");
    if (priceOn && !priced) return toast(tr("new.pricePh"), "error");
    if (password && password.length < 4) return toast(tr("new.passwordPh"), "error");
    setPhase("working");
    try {
      const settings = {
          title: title.trim(),
          recipient_name: recipient.trim() || null,
          message: message.trim() || null,
          price_stars: priced ? priceN : null,
          password: password || null,
          expires_in_days: expiry,
          require_approval: approval,
          download_before_payment: priced ? early : false,
      };
      let id = created.current;
      if (id) await api(`/api/transfers/${id}`, { method: "PATCH", json: { ...settings, password: settings.password ?? undefined, clear_password: !settings.password, clear_expiry: !settings.expires_in_days, expires_in_days: settings.expires_in_days ?? undefined } });
      else {
        id = (await api<{ id: string }>("/api/transfers", { method: "POST", json: settings })).id;
        created.current = id;
      }
      const sender = me?.creator?.display_name || [me?.first_name, me?.last_name].filter(Boolean).join(" ") || me?.username || "TON FILE";
      const watermark = priced && !early ? `PREVIEW · ${sender}` : null;
      for (const it of items) {
        if (it.stage === "done") continue;
        patch(it.key, { stage: "uploading", progress: 0 });
        setStatus(tr("new.uploading", { p: 0 }));
        const { fileId } = await uploadOriginal(id!, it.file, (p) => {
          patch(it.key, { progress: p });
          setStatus(tr("new.uploading", { p: Math.round(p * 100) }));
        });
        if (VIDEO_EXT.has(extensionOf(it.file.name))) {
          patch(it.key, { stage: "preview" });
          try {
            const pv =
              (await transcodePreview(it.file, { watermark, onProgress: (p) => setStatus(tr("new.preparing", { p: Math.round(p * 100) })) }).catch(() => null)) ??
              (await renderVideoPreview(it.file, watermark ?? "PREVIEW").then((r) => (r ? { blob: r.blob } : null)).catch(() => null));
            if (pv) await uploadVideoPreview(id!, fileId, pv);
          } catch (e) {
            console.warn("preview failed", e);
          }
        }
        patch(it.key, { stage: "done", progress: 1 });
        it.stage = "done";
      }
      setStatus(tr("new.sending"));
      const { url } = await api<{ url: string }>(`/api/transfers/${id}/send`, { method: "POST", json: { note: null } });
      haptic.success();
      setResult({ id: id!, url });
      setPhase("done");
    } catch (e) {
      toast((e as Error).message, "error");
      setPhase("edit");
    }
  };

  if (phase === "done" && result) {
    return (
      <AppShell hideNav>
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="pt-10 text-center">
          <motion.div initial={{ scale: 0.6, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", damping: 12 }} className="mx-auto grid size-20 place-items-center rounded-[26px] bg-[linear-gradient(135deg,#8b5cf6,#38bdf8)] shadow-[0_20px_60px_-15px_rgba(139,92,246,0.9)]">
            <CheckCircle2 className="size-10 text-white" />
          </motion.div>
          <h1 className="mt-7 font-display text-[28px] font-semibold tracking-tight">{tr("sent.title")}</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-[#a1a1ae]">{tr("sent.text", { who: recipient.trim() || tr("sent.them") })}</p>
        </motion.div>
        <div className="mt-8">
          <LinkBox url={result.url} title={title} />
        </div>
        <Link href={`/transfers/${result.id}`} className="mt-3 block">
          <Button variant="ghost" className="w-full">{tr("sent.open")}</Button>
        </Link>
      </AppShell>
    );
  }

  const working = phase === "working";
  return (
    <AppShell hideNav>
      <h1 className="mb-4 mt-3 font-display text-[28px] font-semibold tracking-tight">{tr("new.title")}</h1>

      <input ref={input} type="file" multiple hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
      {items.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => (e.preventDefault(), add(e.dataTransfer.files))}
          className="group relative grid w-full place-items-center overflow-hidden rounded-[26px] border border-dashed border-violet-300/30 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.18),transparent_65%)] px-6 py-14 text-center transition active:scale-[0.99]"
        >
          <span className="grid size-16 place-items-center rounded-2xl bg-[linear-gradient(135deg,#8b5cf6,#38bdf8)] shadow-[0_12px_40px_-10px_rgba(139,92,246,0.9)] transition group-hover:scale-105">
            <UploadCloud className="size-7 text-white" />
          </span>
          <span className="mt-5 font-display text-xl font-semibold">{tr("new.drop")}</span>
          <span className="mt-1.5 text-sm text-[#92929f]">{tr("new.dropHint", { max: maxLabel })}</span>
        </button>
      ) : (
        <div className="card-solid rounded-[22px] p-2">
          <ul>
            {items.map((it) => {
              const isVideo = VIDEO_EXT.has(extensionOf(it.file.name));
              return (
                <li key={it.key} className="relative flex items-center gap-3 overflow-hidden rounded-2xl px-2.5 py-2.5">
                  {it.stage !== "queued" && <motion.span className="absolute inset-y-0 left-0 bg-violet-500/[0.09]" animate={{ width: `${(it.stage === "done" ? 1 : it.progress) * 100}%` }} />}
                  <span className="relative">{isVideo ? <span className="grid size-10 place-items-center rounded-xl bg-violet-500/15"><Film className="size-4 text-violet-200" /></span> : <FileIcon ext={extensionOf(it.file.name)} size="sm" />}</span>
                  <span className="relative min-w-0 flex-1">
                    <span className="block truncate text-sm">{it.file.name}</span>
                    <span className="block text-[11px] text-[#92929f]">
                      {formatBytes(it.file.size)}
                      {it.stage === "uploading" && ` · ${Math.round(it.progress * 100)}%`}
                      {it.stage === "preview" && ` · ${tr("rc.preview")}…`}
                    </span>
                  </span>
                  {it.stage === "done" ? (
                    <CheckCircle2 className="relative size-5 text-emerald-400" />
                  ) : (
                    !working && (
                      <button type="button" aria-label="Remove" onClick={() => setItems((c) => c.filter((x) => x.key !== it.key))} className="relative grid size-8 place-items-center rounded-lg text-white/40 hover:bg-white/5">
                        <X className="size-4" />
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
          {!working && (
            <button type="button" onClick={() => input.current?.click()} className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm text-violet-200 hover:bg-white/[0.03]">
              <FilePlus2 className="size-4" />
              {tr("new.addMore")}
            </button>
          )}
          <p className="pb-1 text-center text-[11px] text-[#92929f]">{formatBytes(total)}</p>
        </div>
      )}

      <div className={clsx("mt-5 space-y-4", working && "pointer-events-none opacity-60")}>
        <Field label={tr("new.name")}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={tr("new.namePh")} />
        </Field>
        <Field label={tr("new.to")}>
          <Input value={recipient} onChange={(e) => setRecipient(e.target.value)} maxLength={80} placeholder={tr("new.toPh")} />
        </Field>
        <Field label={tr("new.message")}>
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} rows={2} placeholder={tr("new.messagePh")} />
        </Field>

        <div className="card-solid overflow-hidden rounded-[22px]">
          <button type="button" onClick={() => (setOpen((o) => !o), haptic.select())} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
            <span className="grid size-9 place-items-center rounded-xl bg-white/[0.05]">
              <ShieldCheck className="size-4 text-violet-200" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{tr("new.settings")}</span>
              <span className="block truncate text-[11px] text-[#92929f]">
                {[priced ? `${priceN} ⭐` : null, password ? tr("new.password") : null, expiry ? tr("new.days", { n: expiry }) : null, approval ? tr("new.approval") : null].filter(Boolean).join(" · ") || tr("new.settingsHint")}
              </span>
            </span>
            <ChevronDown className={clsx("size-4 text-white/40 transition", open && "rotate-180")} />
          </button>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                <div className="space-y-4 border-t border-white/[0.06] px-4 pb-4 pt-4">
                  <Setting title={tr("new.price")} hint={tr("new.priceHint")} on={priceOn} onChange={setPriceOn} />
                  {priceOn && (
                    <div>
                      <div className="relative">
                        <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={tr("new.pricePh")} className="pr-24" />
                        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[#92929f]">{priced ? `≈ ${money.starsUsd(priceN)}` : "⭐"}</span>
                      </div>
                      <div className="mt-3">
                        <Setting title={tr("new.early")} hint={tr("new.earlyHint")} on={early} onChange={setEarly} />
                      </div>
                    </div>
                  )}
                  <Setting title={tr("new.approval")} hint={tr("new.approvalHint")} on={approval} onChange={setApproval} />
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Lock className="size-3.5 text-white/50" />{tr("new.password")}</p>
                    <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={100} placeholder={tr("new.passwordPh")} />
                  </div>
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Timer className="size-3.5 text-white/50" />{tr("new.expiry")}</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {EXPIRY.map((d) => (
                        <button key={String(d)} type="button" onClick={() => (setExpiry(d), haptic.select())} className={clsx("rounded-xl py-2 text-xs font-medium transition", expiry === d ? "bg-violet-500/25 text-white ring-1 ring-violet-400/50" : "bg-white/[0.04] text-white/60")}>
                          {d ? tr("new.days", { n: d }) : tr("new.never")}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#09090d] via-[#09090d]/95 to-transparent px-4 pb-3 pt-8">
        <div className="mx-auto max-w-lg">
          {working && (
            <div className="mb-2.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
              <motion.div className="h-full bg-[linear-gradient(90deg,#8b5cf6,#38bdf8)]" animate={{ width: `${Math.max(3, overall * 100)}%` }} />
            </div>
          )}
          <Button size="lg" className="w-full" onClick={submit} loading={working} disabled={!items.length} icon={!working ? <Plus className="size-4" /> : undefined}>
            {working ? status || tr("new.sending") : tr("new.send")}
          </Button>
        </div>
      </div>
    </AppShell>
  );
}

function Setting({ title, hint, on, onChange }: { title: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-[11px] text-[#92929f]">{hint}</p>
      </div>
      <Toggle checked={on} onChange={onChange} />
    </div>
  );
}
