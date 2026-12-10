"use client";

import { clsx } from "clsx";
import { Lock, Download, Loader2, ShieldCheck, X, AlertTriangle } from "lucide-react";
import { motion } from "motion/react";
import type { DealFile } from "@/lib/client/types";
import { FileIcon } from "@/components/ui/file-icon";
import { formatBytes } from "@/lib/shared/file-types";
import { useD } from "@/lib/client/i18n-deals";
import type { UploadItem } from "@/lib/client/use-deal-upload";

/** Large preview of one deliverable. Before payment only watermarked previews are ever loaded. */
export function MediaStage({ file, locked, className }: { file: DealFile; locked: boolean; className?: string }) {
  const d = useD();
  const ratio = file.width && file.height ? file.width / file.height : 4 / 3;
  return (
    <div className={clsx("relative overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#0d0d12]", className)}>
      {file.preview_kind === "image" && file.preview_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.preview_url} alt={file.name} draggable={false} onContextMenu={(e) => e.preventDefault()} className="mx-auto max-h-[62vh] w-full select-none object-contain" style={{ aspectRatio: String(Math.max(0.6, Math.min(2, ratio))) }} />
      ) : file.preview_kind === "video" && file.preview_url ? (
        <video
          src={file.preview_url}
          controls
          playsInline
          loop
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          onContextMenu={(e) => e.preventDefault()}
          className="max-h-[62vh] w-full bg-black"
        />
      ) : (
        <div className="grid aspect-[4/3] place-items-center bg-[radial-gradient(circle_at_50%_40%,color-mix(in_srgb,var(--a1)_14%,transparent),transparent_60%)]">
          <div className="flex flex-col items-center">
            <FileIcon ext={file.extension} size="xl" />
            <p className="mt-6 max-w-[80%] truncate text-center text-sm font-medium">{file.name}</p>
            <p className="mt-1 text-xs text-[#92929f]">{formatBytes(file.size_bytes)} · {d("cl.noPreview")}</p>
          </div>
        </div>
      )}
      {locked && file.preview_kind !== "none" && <div className="watermark absolute inset-0" />}
      {locked && (
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-white/10 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white/85 backdrop-blur">
          <Lock className="size-3" />
          {file.preview_kind === "none" ? d("cl.locked") : d("cl.previewOnly")}
        </div>
      )}
    </div>
  );
}

export function FileThumb({ file, active, onClick, locked }: { file: DealFile; active?: boolean; onClick?: () => void; locked?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "relative size-[68px] shrink-0 overflow-hidden rounded-2xl border transition",
        active ? "border-violet-400/70 shadow-[0_0_0_3px_color-mix(in_srgb,var(--a1)_20%,transparent)]" : "border-white/[0.07] opacity-70 hover:opacity-100",
      )}
    >
      {file.preview_kind === "image" && file.preview_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.preview_url} alt="" className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center bg-[#17171f]"><FileIcon ext={file.extension} size="sm" /></div>
      )}
      {locked && <Lock className="absolute bottom-1 right-1 size-3 text-white/70" />}
    </button>
  );
}

/** Row used in version history and in the paid download list. */
export function FileRow({ file, onDownload, busy, onRemove, owner }: { file: DealFile; onDownload?: () => void; busy?: boolean; onRemove?: () => void; owner?: boolean }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      {file.preview_kind === "image" && file.preview_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.preview_url} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
      ) : (
        <FileIcon ext={file.extension} size="sm" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{file.name}</p>
        <p className="text-[11px] text-[#92929f]">
          {file.extension.toUpperCase()} · {formatBytes(file.size_bytes)}
          {owner && file.scan_status && file.scan_status !== "clean" && <span className="ml-1 text-amber-300">· {file.scan_status}</span>}
          {owner && file.preview_kind !== "none" && <span className="ml-1 text-emerald-300/80">· preview</span>}
        </p>
      </div>
      {onRemove && (
        <button onClick={onRemove} aria-label="Remove" className="grid size-8 place-items-center rounded-full text-white/40 hover:bg-white/5 hover:text-white">
          <X className="size-4" />
        </button>
      )}
      {onDownload && (
        <button onClick={onDownload} disabled={busy} aria-label="Download" className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white/80 transition active:scale-95">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        </button>
      )}
    </div>
  );
}

export function UploadRow({ item, onDismiss }: { item: UploadItem; onDismiss: () => void }) {
  const d = useD();
  const label = { queued: d("up.uploading"), uploading: d("up.uploading"), checking: d("up.checking"), preview: d("up.preview"), ready: d("up.ready"), failed: d("up.failed") }[item.stage];
  const active = !["ready", "failed"].includes(item.stage);
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-3 py-2.5">
      {item.localUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.localUrl} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
      ) : (
        <FileIcon ext={item.ext} size="sm" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm">{item.name}</p>
          <span className={clsx("shrink-0 text-[11px]", item.stage === "failed" ? "text-red-300" : item.stage === "ready" ? "text-emerald-300" : "text-[#92929f]")}>
            {item.stage === "uploading" || item.stage === "preview" ? `${label} ${Math.round(item.progress * 100)}%` : label}
          </span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <motion.div
            className={clsx("h-full rounded-full", item.stage === "failed" ? "bg-red-400" : item.stage === "ready" ? "bg-emerald-400" : "bg-[linear-gradient(90deg,var(--a1),var(--a2))]")}
            animate={{ width: `${item.stage === "checking" ? 100 : Math.max(4, item.progress * 100)}%` }}
            transition={{ ease: "easeOut" }}
          />
        </div>
        {item.error && <p className="mt-1 flex items-center gap-1 text-[11px] text-red-300"><AlertTriangle className="size-3" />{item.error}</p>}
      </div>
      {item.stage === "checking" && <ShieldCheck className="size-4 animate-pulse text-violet-300" />}
      {!active && (
        <button onClick={onDismiss} aria-label="Dismiss" className="grid size-7 place-items-center rounded-full text-white/40 hover:bg-white/5">
          <X className="size-3.5" />
        </button>
      )}
    </motion.div>
  );
}

export function DropZone({ onFiles, accept, title, sub, compact }: { onFiles: (f: FileList) => void; accept?: string; title: string; sub?: string; compact?: boolean }) {
  return (
    <label
      className={clsx(
        "group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[22px] border border-dashed border-violet-300/25 bg-[radial-gradient(circle_at_50%_0%,color-mix(in_srgb,var(--a1)_12%,transparent),transparent_70%)] text-center transition hover:border-violet-300/50 active:scale-[0.99]",
        compact ? "px-4 py-5" : "px-6 py-10",
      )}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
      }}
    >
      <input type="file" multiple accept={accept} className="sr-only" onChange={(e) => e.target.files?.length && (onFiles(e.target.files), (e.target.value = ""))} />
      <span className={clsx("grid place-items-center rounded-2xl bg-[linear-gradient(135deg,var(--a1),var(--a2))] text-white shadow-[0_10px_30px_-10px_color-mix(in_srgb,var(--a1)_80%,transparent)] transition group-hover:scale-105", compact ? "size-10" : "size-14 animate-float")}>
        <svg viewBox="0 0 24 24" className={compact ? "size-5" : "size-6"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>
      </span>
      <p className={clsx("font-medium", compact ? "mt-2.5 text-sm" : "mt-4")}>{title}</p>
      {sub && <p className="mt-1 text-xs text-[#92929f]">{sub}</p>}
    </label>
  );
}
