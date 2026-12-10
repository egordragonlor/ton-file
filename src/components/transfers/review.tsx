"use client";

import { useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { clsx } from "clsx";
import { Clock3, Send } from "lucide-react";
import type { TransferComment, TransferFile } from "@/lib/client/transfer-types";
import { formatTimecode, useTr } from "@/lib/client/i18n-transfers";
import { useAgo } from "@/lib/client/i18n-deals";
import { FileIcon } from "@/components/ui/file-icon";
import { Button, Input, Textarea } from "@/components/ui/primitives";

export interface PlayerHandle {
  seek: (t: number) => void;
  time: () => number;
}

/** Preview area for one file: video (with comment markers on the timeline), image, or a file card. */
export const Preview = forwardRef<PlayerHandle, { file: TransferFile; comments: TransferComment[] }>(function Preview({ file, comments }, ref) {
  const tr = useTr();
  const video = useRef<HTMLVideoElement>(null);
  const [dur, setDur] = useState(file.duration ?? 0);
  useImperativeHandle(ref, () => ({
    seek: (t) => {
      if (!video.current) return;
      video.current.currentTime = t;
      video.current.pause();
      video.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
    time: () => video.current?.currentTime ?? 0,
  }));
  const marks = comments.filter((c) => c.file_id === file.id && c.timecode !== null);

  if (file.preview_kind === "video" && file.preview_url) {
    return (
      <div>
        <div className="overflow-hidden rounded-[18px] bg-black">
          <video
            ref={video}
            key={file.preview_url}
            src={file.preview_url}
            controls
            playsInline
            preload="metadata"
            controlsList="nodownload"
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
            className="aspect-video w-full bg-black object-contain"
          />
        </div>
        {dur > 0 && marks.length > 0 && (
          <div className="relative mx-1 mt-2 h-4" aria-label="Comment markers">
            <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
            {marks.map((c) => (
              <button
                key={c.id}
                type="button"
                title={`${formatTimecode(c.timecode!)} — ${c.body ?? ""}`}
                onClick={() => {
                  if (video.current) video.current.currentTime = c.timecode!;
                }}
                className={clsx("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#09090d]", c.author === "creator" ? "bg-sky-400" : "bg-amber-400")}
                style={{ left: `${Math.min(100, (c.timecode! / dur) * 100)}%` }}
              />
            ))}
          </div>
        )}
      </div>
    );
  }
  if (file.preview_kind === "image" && file.preview_url) {
    return (
      <div className="overflow-hidden rounded-[18px] bg-black/40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={file.preview_url} alt={file.name} className="max-h-[70vh] w-full object-contain" onContextMenu={(e) => e.preventDefault()} draggable={false} />
      </div>
    );
  }
  return (
    <div className="grid place-items-center rounded-[18px] border border-white/[0.06] bg-white/[0.02] px-6 py-12 text-center">
      <FileIcon ext={file.extension} size="xl" />
      <p className="mt-4 max-w-full truncate font-medium">{file.name}</p>
      <p className="mt-1 text-xs text-[#92929f]">{tr("rc.noPreview")}</p>
    </div>
  );
});

/** Comment composer; for videos it pins the comment to the current playback time. */
export function Composer({
  file,
  player,
  onPost,
  askName = false,
  placeholder,
}: {
  file: TransferFile | null;
  player: React.RefObject<PlayerHandle | null>;
  onPost: (c: { body: string; timecode: number | null; fileId: string | null; name: string | null }) => Promise<void>;
  askName?: boolean;
  placeholder?: string;
}) {
  const tr = useTr();
  const [body, setBody] = useState("");
  const [tc, setTc] = useState<number | null>(null);
  const [pin, setPin] = useState(true);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const isVideo = file?.preview_kind === "video";
  useEffect(() => {
    if (!askName) return;
    try {
      setName(localStorage.getItem("tonfile.name") ?? "");
    } catch {}
  }, [askName]);

  const capture = () => isVideo && pin && setTc(player.current?.time() ?? 0);
  const post = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await onPost({ body: body.trim(), timecode: isVideo && pin ? (tc ?? player.current?.time() ?? 0) : null, fileId: file?.id ?? null, name: name.trim() || null });
      setBody("");
      setTc(null);
      if (askName) {
        try {
          localStorage.setItem("tonfile.name", name.trim());
        } catch {}
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card-solid rounded-[20px] p-3">
      {isVideo && (
        <button
          type="button"
          onClick={() => setPin((p) => !p)}
          className={clsx("mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition", pin ? "bg-amber-400/15 text-amber-200" : "bg-white/[0.06] text-white/50")}
        >
          <Clock3 className="size-3" />
          {pin ? tr("rc.commentAt", { t: formatTimecode(tc ?? player.current?.time() ?? 0) }) : tr("rc.general")}
        </button>
      )}
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} onFocus={capture} rows={2} maxLength={2000} placeholder={placeholder ?? tr("rc.commentPh")} className="min-h-0" />
      <div className="mt-2 flex items-center gap-2">
        {askName ? <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={tr("rc.yourName")} className="h-9 flex-1 text-sm" /> : <span className="flex-1" />}
        <Button size="sm" onClick={post} loading={busy} disabled={!body.trim()} icon={<Send className="size-3.5" />}>
          {tr("rc.post")}
        </Button>
      </div>
    </div>
  );
}

export function CommentList({ comments, files, onSeek, viewer }: { comments: TransferComment[]; files: TransferFile[]; onSeek: (fileId: string, t: number) => void; viewer: "creator" | "recipient" }) {
  const tr = useTr();
  const ago = useAgo();
  const sorted = useMemo(() => [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at)), [comments]);
  const fileName = (id: string | null) => files.find((f) => f.id === id)?.name;
  if (!sorted.length) return <p className="px-1 py-4 text-sm text-[#92929f]">{tr("tr.noComments")}</p>;
  return (
    <ul className="space-y-2">
      {sorted.map((c) => {
        const mine = (viewer === "creator" && c.author === "creator") || (viewer === "recipient" && c.author === "recipient");
        const who = c.author === "creator" ? tr("rc.creator") : c.author_name || (viewer === "recipient" ? tr("rc.you") : "Client");
        return (
          <li key={c.id} className={clsx("rounded-2xl px-3.5 py-3", mine ? "bg-violet-500/[0.08]" : "bg-white/[0.035]")}>
            <div className="flex items-center gap-2 text-[11px] text-[#92929f]">
              <span className={clsx("font-medium", c.author === "creator" ? "text-sky-200" : "text-amber-200")}>{who}</span>
              {c.timecode !== null && c.file_id && (
                <button type="button" onClick={() => onSeek(c.file_id!, c.timecode!)} className="rounded-md bg-amber-400/15 px-1.5 py-0.5 font-mono text-amber-200">
                  {formatTimecode(c.timecode)}
                </button>
              )}
              {c.file_id && files.length > 1 && <span className="truncate">{fileName(c.file_id)}</span>}
              <span className="ml-auto shrink-0">{ago(c.created_at)}</span>
            </div>
            {c.kind === "revision" && c.event === null && null}
            <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.body}</p>
          </li>
        );
      })}
    </ul>
  );
}
