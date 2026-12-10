"use client";

import Link from "next/link";
import { clsx } from "clsx";
import { motion } from "motion/react";
import { Check, Copy, Download, Eye, Link2, Lock, MessageSquare, Share2 } from "lucide-react";
import type { TransferCard, TransferFile, TransferStatus } from "@/lib/client/transfer-types";
import { useTr } from "@/lib/client/i18n-transfers";
import { useAgo } from "@/lib/client/i18n-deals";
import { formatBytes } from "@/lib/shared/file-types";
import { FileIcon } from "@/components/ui/file-icon";
import { Stars } from "@/components/ui/stars";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { copyText } from "@/lib/client/format";
import { haptic, shareLink } from "@/lib/client/telegram";

const TONE: Record<TransferStatus, string> = {
  draft: "bg-white/[0.06] text-white/60",
  in_review: "bg-sky-400/10 text-sky-200",
  revision_requested: "bg-amber-400/10 text-amber-200",
  approved: "bg-violet-400/15 text-violet-200",
  paid: "bg-emerald-400/10 text-emerald-200",
  closed: "bg-white/[0.06] text-white/60",
  cancelled: "bg-red-400/10 text-red-200",
};

export function StatusPill({ status, className }: { status: TransferStatus; className?: string }) {
  const tr = useTr();
  return <span className={clsx("inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium", TONE[status], className)}>{tr(`st.${status}`)}</span>;
}

/** Small "opened / downloaded" progress dots: Sent → Opened → (Approved) → (Paid) → Downloaded */
export function Journey({ t }: { t: Pick<TransferCard, "status" | "opened_at" | "approved_at" | "downloaded_at" | "price_stars"> }) {
  const tr = useTr();
  const steps = [
    { on: t.status !== "draft", label: tr("st.in_review") },
    { on: !!t.opened_at, label: tr("st.opened") },
    { on: !!t.approved_at || t.status === "paid" || t.status === "closed", label: tr("st.approved") },
    ...(t.price_stars ? [{ on: t.status === "paid" || t.status === "closed", label: tr("st.paid") }] : []),
    { on: !!t.downloaded_at, label: tr("st.downloaded") },
  ];
  return (
    <div className="flex items-center gap-1" aria-label={steps.filter((s) => s.on).map((s) => s.label).join(", ")}>
      {steps.map((s, i) => (
        <span key={i} title={s.label} className={clsx("h-1 flex-1 rounded-full", s.on ? "bg-[linear-gradient(90deg,#8b5cf6,#38bdf8)]" : "bg-white/[0.08]")} />
      ))}
    </div>
  );
}

export function TransferRow({ t, index = 0 }: { t: TransferCard; index?: number }) {
  const tr = useTr();
  const ago = useAgo();
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.03 }}>
      <Link href={`/transfers/${t.id}`} onClick={() => haptic.tap()} className="card-solid flex gap-3.5 rounded-[20px] p-3.5 transition active:scale-[0.99]">
        <div className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-[14px] bg-white/[0.04]">
          {t.thumbnail_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.thumbnail_url} alt="" className="size-full object-cover" />
          ) : (
            <Link2 className="size-5 text-white/40" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-medium">{t.title}</p>
            {t.price_stars ? <Stars n={t.price_stars} className="shrink-0 text-sm" /> : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-[#92929f]">
            {[t.recipient_name, t.files === 1 ? tr("home.file") : tr("home.files", { n: t.files }), formatBytes(t.bytes), ago(t.last_activity_at)].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-2.5 flex items-center gap-2.5">
            <StatusPill status={t.status} />
            <div className="flex-1">
              <Journey t={t} />
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

export function LinkBox({ url, title, compact = false }: { url: string; title: string; compact?: boolean }) {
  const tr = useTr();
  const toast = useToast();
  return (
    <div className={clsx("rounded-[20px] border border-violet-400/20 bg-[linear-gradient(160deg,rgba(139,92,246,0.14),rgba(56,189,248,0.05))]", compact ? "p-3" : "p-4")}>
      <div className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2.5">
        <Lock className="size-3.5 shrink-0 text-violet-300" />
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-white/85">{url.replace(/^https?:\/\//, "")}</span>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <Button
          size="sm"
          variant="primary"
          icon={<Copy className="size-3.5" />}
          onClick={async () => {
            await copyText(url);
            haptic.success();
            toast(tr("sent.copied"), "success");
          }}
        >
          {tr("sent.copy")}
        </Button>
        <Button size="sm" variant="secondary" icon={<Share2 className="size-3.5" />} onClick={() => shareLink(url, tr("sent.shareText", { title }))}>
          {tr("sent.share")}
        </Button>
      </div>
    </div>
  );
}

export function FileRow({ f, onDownload, onOpen, active, right }: { f: TransferFile; onDownload?: () => void; onOpen?: () => void; active?: boolean; right?: React.ReactNode }) {
  const tr = useTr();
  return (
    <div className={clsx("flex items-center gap-3 rounded-2xl px-3 py-2.5 transition", active ? "bg-white/[0.07]" : "bg-white/[0.025]")}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left" disabled={!onOpen}>
        {f.preview_kind === "image" && f.preview_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={f.preview_url} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
        ) : (
          <FileIcon ext={f.extension} size="sm" />
        )}
        <span className="min-w-0">
          <span className="block truncate text-sm">{f.name}</span>
          <span className="block text-[11px] text-[#92929f]">
            {formatBytes(f.size_bytes)}
            {f.preview_kind !== "none" && <> · <Eye className="mb-px inline size-3" /> {tr("rc.preview")}</>}
            {f.scan_status === "pending" && ` · ${tr("tr.processing")}`}
            {f.scan_status === "rejected" && ` · ${tr("tr.rejected")}`}
          </span>
        </span>
      </button>
      {right}
      {onDownload && (
        <button type="button" onClick={onDownload} aria-label={tr("rc.download")} className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.06] transition active:scale-95">
          {f.downloadable ? <Download className="size-4" /> : <Lock className="size-4 text-white/40" />}
        </button>
      )}
    </div>
  );
}

export function CountChip({ icon, n }: { icon: "comments" | "check"; n: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[#92929f]">
      {icon === "comments" ? <MessageSquare className="size-3" /> : <Check className="size-3" />}
      {n}
    </span>
  );
}
