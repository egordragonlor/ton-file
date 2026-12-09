"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { UploadCloud, X, ShieldCheck, Wallet } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Ton } from "@/components/ui/ton";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { api, uploadWithProgress } from "@/lib/client/api";
import { haptic } from "@/lib/client/telegram";
import { ACCEPT_ATTR, ALLOWED_TYPES, extensionOf } from "@/lib/shared/file-types";
import { formatBytes, fromNano, toNano } from "@/lib/shared/ton-amount";
import type { FileItem } from "@/lib/client/types";

export default function UploadPage() {
  const router = useRouter();
  const toast = useToast();
  const { config, me } = useSession();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const maxSize = config?.maxFileSizeBytes ?? 500 * 1024 * 1024;
  const ext = file ? extensionOf(file.name) : "";

  const split = useMemo(() => {
    try {
      const p = toNano(price || "0");
      const fee = (p * BigInt(config?.commissionBps ?? 0)) / BigInt(10000);
      return { price: p, fee, net: p - fee };
    } catch {
      return null;
    }
  }, [price, config?.commissionBps]);

  function pick(f: File | undefined) {
    if (!f) return;
    const e = extensionOf(f.name);
    if (!ALLOWED_TYPES[e]) {
      haptic.error();
      return toast(`.${e || "?"} files aren't supported`, "error");
    }
    if (f.size > maxSize) {
      haptic.error();
      return toast(`Max size is ${formatBytes(maxSize)}`, "error");
    }
    haptic.select();
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 120));
  }

  const minPrice = config ? fromNano(config.minPriceNano) : "0.05";
  const priceValid = !!split && split.price >= BigInt(config?.minPriceNano ?? "50000000");
  const canSubmit = !!file && title.trim().length > 0 && priceValid && !busy;

  async function submit() {
    if (!file || !canSubmit) return;
    setBusy(true);
    try {
      const created = await api<{ file: FileItem; upload: { url: string; headers: Record<string, string> } }>("/api/files", {
        method: "POST",
        json: { title: title.trim(), description: description.trim(), price: price.trim(), fileName: file.name, size: file.size },
      });
      setProgress(0);
      await uploadWithProgress(created.upload.url, file, created.upload.headers["Content-Type"], setProgress);
      const done = await api<{ file: FileItem }>(`/api/files/${created.file.id}/complete`, { method: "POST" });
      haptic.success();
      toast("File is live", "success");
      router.replace(`/files/${done.file.id}?new=1`);
    } catch (e) {
      haptic.error();
      toast((e as Error).message, "error");
      setProgress(null);
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <PageTitle title="Upload" subtitle="Sell any digital file for TON" />

      {me && !me.wallet_address && (
        <Link href="/wallet">
          <Card className="mb-4 flex items-center gap-3 border-amber-400/20 p-3.5">
            <Wallet className="size-4 text-amber-300" />
            <p className="flex-1 text-xs text-white/60">Connect a payout wallet before buyers can pay you.</p>
            <span className="text-xs text-violet-300">Connect</span>
          </Card>
        </Link>
      )}

      <input ref={inputRef} type="file" accept={ACCEPT_ATTR} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />

      <AnimatePresence mode="wait">
        {!file ? (
          <motion.button
            key="drop"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files?.[0]);
            }}
            className="gradient-border glass mb-6 flex w-full flex-col items-center rounded-3xl px-6 py-12 text-center"
          >
            <div className="relative mb-5">
              <div className="absolute inset-0 rounded-2xl bg-violet-600/40 blur-xl" />
              <div className="relative grid size-16 place-items-center rounded-2xl bg-[linear-gradient(135deg,#7c3aed,#2563eb)]">
                <UploadCloud className="size-7 text-white" />
              </div>
            </div>
            <p className="font-display text-lg font-medium">Choose a file</p>
            <p className="mt-1 text-sm text-white/45">Up to {formatBytes(maxSize)} · docs, media, archives, 3D, presets</p>
          </motion.button>
        ) : (
          <motion.div key="file" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <Card className="mb-6 flex items-center gap-3 p-4">
              <FileIcon ext={ext} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{file.name}</p>
                <p className="text-xs text-white/40">{formatBytes(file.size)}</p>
              </div>
              {!busy && (
                <button onClick={() => setFile(null)} className="grid size-8 place-items-center rounded-full bg-white/[0.06]">
                  <X className="size-4" />
                </button>
              )}
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-5">
        <Field label="Title">
          <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Cinematic LUT pack vol. 2" />
        </Field>
        <Field label="Description" hint="What the buyer gets. Shown on the purchase page.">
          <Textarea value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="12 LUTs for Premiere, Resolve and FCPX…" />
        </Field>
        <Field label="Price" hint={`Minimum ${minPrice} TON`}>
          <div className="relative">
            <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="5" className="pr-16 font-display text-lg" />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-white/40">TON</span>
          </div>
        </Field>

        {split && split.price > BigInt(0) && (
          <Card className="space-y-2 p-4 text-sm">
            <div className="flex justify-between text-white/50">
              <span>Platform fee ({((config?.commissionBps ?? 0) / 100).toFixed(1)}%)</span>
              <Ton nano={split.fee} glyph={false} />
            </div>
            <div className="flex justify-between font-medium">
              <span>You receive per sale</span>
              <Ton nano={split.net} className="text-emerald-300" />
            </div>
          </Card>
        )}

        <div className="flex items-start gap-2 px-1 text-xs text-white/35">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          Files are stored in a private bucket. Buyers only get a 5-minute signed link after their payment is confirmed on-chain.
        </div>

        <div className="pt-2">
          {progress !== null ? (
            <Card className="p-4">
              <div className="mb-2 flex justify-between text-sm">
                <span>{progress < 1 ? "Uploading…" : "Verifying…"}</span>
                <span className="tabular-nums text-white/50">{Math.round(progress * 100)}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                <motion.div className="h-full rounded-full bg-[linear-gradient(90deg,#7c3aed,#3b82f6,#22d3ee)]" animate={{ width: `${progress * 100}%` }} />
              </div>
            </Card>
          ) : (
            <Button size="lg" className="w-full" disabled={!canSubmit} loading={busy} onClick={submit}>
              Publish file
            </Button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
