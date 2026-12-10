"use client";

import { use, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { Activity, Download, Eye, FilePlus2, Layers, Lock, MessageSquare, Settings2, Timer, Trash2, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/shell";
import { FileRow, Journey, LinkBox, StatusPill } from "@/components/transfers/bits";
import { CommentList, Composer, Preview, type PlayerHandle } from "@/components/transfers/review";
import { SectionHead } from "@/components/deals/bits";
import { Money, useMoney } from "@/components/deals/money";
import { Button, Input, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useApi } from "@/lib/client/use-api";
import { useAgo } from "@/lib/client/i18n-deals";
import { useTr, type TrKey } from "@/lib/client/i18n-transfers";
import { useLocale, formatDate } from "@/lib/client/i18n";
import { confirmDialog, haptic, startDownload } from "@/lib/client/telegram";
import { extensionOf, formatBytes } from "@/lib/shared/file-types";
import { uploadOriginal, uploadVideoPreview } from "@/lib/client/transfer-upload";
import { transcodePreview } from "@/lib/client/video-transcode";
import type { Transfer } from "@/lib/client/transfer-types";

const VIDEO_EXT = new Set(["mp4", "mov", "m4v", "webm", "mkv"]);

export default function TransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const tr = useTr();
  const ago = useAgo();
  const toast = useToast();
  const router = useRouter();
  const { locale } = useLocale();
  const { data, loading, error, reload, setData } = useApi<{ transfer: Transfer }>(`/api/transfers/${id}`);
  const t = data?.transfer;
  const player = useRef<PlayerHandle>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);

  const current = useMemo(() => t?.versions.find((v) => v.id === t.current_version_id) ?? t?.versions.findLast((v) => v.status !== "draft") ?? null, [t]);
  const draft = t?.versions.find((v) => v.status === "draft") ?? null;
  const shownVersion = current ?? draft;
  const files = shownVersion?.files ?? [];
  const file = files.find((f) => f.id === fileId) ?? files[0] ?? null;
  const comments = useMemo(() => (t?.comments ?? []).filter((c) => !shownVersion || c.version_id === shownVersion.id), [t, shownVersion]);

  if (loading || !t) {
    return (
      <AppShell>
        {error ? <p className="py-16 text-center text-sm text-red-300">{error}</p> : (
          <div className="space-y-3 pt-4">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-28 rounded-[20px]" />
            <Skeleton className="aspect-video rounded-[18px]" />
          </div>
        )}
      </AppShell>
    );
  }

  const download = async (fid: string) => {
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/transfers/${id}/files/${fid}`);
      startDownload(r.url, r.fileName);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const act = async (body: Record<string, unknown>, confirm?: string) => {
    if (confirm && !(await confirmDialog(confirm))) return;
    try {
      const r = await api<{ transfer: Transfer }>(`/api/transfers/${id}`, { method: "PATCH", json: body });
      setData({ transfer: r.transfer });
      haptic.success();
      toast(tr("tr.saved"), "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const live = !["draft", "cancelled"].includes(t.status);
  const editable = !["paid", "closed", "cancelled"].includes(t.status);

  return (
    <AppShell>
      <div className="mt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight">{t.title}</h1>
            <p className="mt-1 text-sm text-[#92929f]">{[t.recipient_name, ago(t.created_at)].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" aria-label={tr("tr.settings")} onClick={() => (setSettingsOpen(true), haptic.tap())} className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04]">
            <Settings2 className="size-4" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusPill status={t.status} />
          {t.price_stars ? <Money stars={t.price_stars} inline size="sm" /> : <span className="text-xs text-[#92929f]">{tr("tr.free")}</span>}
          {t.has_password && <span className="inline-flex items-center gap-1 text-xs text-[#92929f]"><Lock className="size-3" />{tr("new.password")}</span>}
          {t.link_expires_at && <span className="inline-flex items-center gap-1 text-xs text-[#92929f]"><Timer className="size-3" />{tr("tr.expires", { d: formatDate(t.link_expires_at, locale) })}</span>}
        </div>
        <div className="mt-4">
          <Journey t={t} />
          <div className="mt-2 flex justify-between text-[11px] text-[#92929f]">
            <span><Eye className="mb-px mr-1 inline size-3" />{t.opened_at ? tr("tr.views", { n: t.view_count }) : tr("st.notOpened")}</span>
            <span><Download className="mb-px mr-1 inline size-3" />{tr("tr.downloads", { n: t.download_count })}</span>
          </div>
        </div>
      </div>

      {live && (
        <div className="mt-5">
          <LinkBox url={t.url} title={t.title} />
        </div>
      )}
      {t.status === "draft" && draft && (
        <SendDraft transferId={id} hasFiles={draft.files.some((f) => f.uploaded)} onDone={reload} />
      )}

      {file && (
        <>
          <SectionHead
            title={shownVersion ? tr("tr.version", { n: shownVersion.number }) : tr("tr.files")}
            action={<span className="text-xs text-[#92929f]">{files.length > 1 ? tr("home.files", { n: files.length }) : formatBytes(file.size_bytes)}</span>}
          />
          <Preview ref={player} file={file} comments={comments} />
          <div className="mt-3 space-y-1.5">
            {files.length > 1 && files.map((f) => <FileRow key={f.id} f={f} active={f.id === file.id} onOpen={() => setFileId(f.id)} onDownload={() => download(f.id)} />)}
            {files.length === 1 && <FileRow f={file} onDownload={() => download(file.id)} />}
          </div>
        </>
      )}

      <SectionHead title={tr("tr.comments")} action={<MessageSquare className="size-4 text-white/30" />} />
      <CommentList comments={comments} files={files} viewer="creator" onSeek={(fid, tc) => (setFileId(fid), setTimeout(() => player.current?.seek(tc), 50))} />
      {live && t.rules.canComment && (
        <div className="mt-3">
          <Composer
            file={file}
            player={player}
            placeholder={tr("tr.reply")}
            onPost={async (c) => {
              await api(`/api/transfers/${id}/comments`, { method: "POST", json: { fileId: c.fileId, timecode: c.timecode, body: c.body } });
              await reload();
            }}
          />
        </div>
      )}

      {editable && t.status !== "draft" && (
        <Button variant="secondary" className="mt-6 w-full" icon={<UploadCloud className="size-4" />} onClick={() => setVersionOpen(true)}>
          {tr("tr.newVersion")}
        </Button>
      )}

      {t.versions.filter((v) => v.status !== "draft").length > 1 && (
        <>
          <SectionHead title={tr("tr.versions")} action={<Layers className="size-4 text-white/30" />} />
          <div className="space-y-2">
            {[...t.versions].reverse().filter((v) => v.status !== "draft").map((v) => (
              <details key={v.id} className="card-solid rounded-2xl px-4 py-3" open={v.id === current?.id}>
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm">
                  <span className="font-medium">{tr("tr.version", { n: v.number })}</span>
                  <span className="text-xs text-[#92929f]">{v.id === current?.id ? tr("tr.current") : ago(v.submitted_at)}</span>
                </summary>
                {v.note && <p className="mt-2 text-sm text-white/70">{v.note}</p>}
                <div className="mt-2 space-y-1.5">
                  {v.files.map((f) => <FileRow key={f.id} f={f} onDownload={() => download(f.id)} />)}
                </div>
              </details>
            ))}
          </div>
        </>
      )}

      <SectionHead title={tr("tr.activity")} action={<Activity className="size-4 text-white/30" />} />
      <ol className="relative space-y-3 border-l border-white/[0.08] pl-4">
        {[...t.events].reverse().map((e) => (
          <li key={e.id} className="relative">
            <span className={clsx("absolute -left-[21px] top-1.5 size-2 rounded-full", e.event === "paid" || e.event === "approved" ? "bg-emerald-400" : e.event === "changes_requested" ? "bg-amber-400" : "bg-violet-400")} />
            <p className="text-sm">{tr(`ev.${e.event}` as TrKey) ?? e.event}{e.author_name ? ` · ${e.author_name}` : ""}</p>
            {e.body && e.event !== "downloaded" && <p className="mt-0.5 text-xs text-white/60">{e.body}</p>}
            {e.event === "downloaded" && e.body && <p className="mt-0.5 truncate text-xs text-white/50">{e.body}</p>}
            <p className="text-[11px] text-[#92929f]">{ago(e.created_at)}</p>
          </li>
        ))}
      </ol>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} t={t} act={act} onDeleted={() => router.replace("/")} />
      <NewVersionSheet open={versionOpen} onClose={() => setVersionOpen(false)} t={t} onDone={() => (setVersionOpen(false), reload())} />
    </AppShell>
  );
}

function SendDraft({ transferId, hasFiles, onDone }: { transferId: string; hasFiles: boolean; onDone: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!hasFiles) return null;
  return (
    <Button
      className="mt-5 w-full"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api(`/api/transfers/${transferId}/send`, { method: "POST", json: { note: null } });
          onDone();
        } catch (e) {
          toast((e as Error).message, "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {tr("new.send")}
    </Button>
  );
}

function NewVersionSheet({ open, onClose, t, onDone }: { open: boolean; onClose: () => void; t: Transfer; onDone: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const next = Math.max(0, ...t.versions.map((v) => v.number)) + (t.versions.some((v) => v.status === "draft") ? 0 : 1);
  const send = async () => {
    if (!t.id || !files.length) return;
    setBusy(true);
    try {
      const watermark = t.rules.protectPreviews ? `PREVIEW · ${t.sender.name}` : null;
      for (const f of files) {
        const { fileId } = await uploadOriginal(t.id, f, (p) => setStatus(`${f.name} · ${Math.round(p * 100)}%`));
        if (VIDEO_EXT.has(extensionOf(f.name))) {
          const pv = await transcodePreview(f, { watermark, onProgress: (p) => setStatus(tr("new.preparing", { p: Math.round(p * 100) })) }).catch(() => null);
          if (pv) await uploadVideoPreview(t.id, fileId, pv).catch(() => {});
        }
      }
      await api(`/api/transfers/${t.id}/send`, { method: "POST", json: { note: note.trim() || null } });
      haptic.success();
      setFiles([]);
      setNote("");
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  };
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title={tr("tr.newVersion")}>
      <p className="text-sm text-[#92929f]">{tr("tr.newVersionHint")}</p>
      <input ref={input} type="file" multiple hidden onChange={(e) => (setFiles((c) => [...c, ...Array.from(e.target.files ?? [])]), (e.target.value = ""))} />
      <div className="mt-4 space-y-1.5">
        {files.map((f, i) => (
          <div key={i} className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-sm">
            <span className="truncate">{f.name}</span>
            <span className="ml-2 shrink-0 text-xs text-[#92929f]">{formatBytes(f.size)}</span>
          </div>
        ))}
        <Button variant="secondary" className="w-full" icon={<FilePlus2 className="size-4" />} onClick={() => input.current?.click()} disabled={busy}>
          {tr("new.drop")}
        </Button>
      </div>
      <Textarea className="mt-3" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={tr("tr.versionNote")} />
      <Button className="mt-4 w-full" loading={busy} disabled={!files.length} onClick={send}>
        {busy && status ? status : tr("tr.sendVersion", { n: next })}
      </Button>
    </Sheet>
  );
}

function SettingsSheet({ open, onClose, t, act, onDeleted }: { open: boolean; onClose: () => void; t: Transfer; act: (b: Record<string, unknown>, confirm?: string) => Promise<void>; onDeleted: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const money = useMoney();
  const [title, setTitle] = useState(t.title);
  const [recipient, setRecipient] = useState(t.recipient_name ?? "");
  const [priceOn, setPriceOn] = useState(!!t.price_stars);
  const [price, setPrice] = useState(t.price_stars ? String(t.price_stars) : "");
  const [approval, setApproval] = useState(t.require_approval);
  const [early, setEarly] = useState(t.download_before_payment);
  const [pw, setPw] = useState("");
  const [expiry, setExpiry] = useState<number | null>(null);
  const priceN = Number(price);
  const save = async () => {
    const body: Record<string, unknown> = { title: title.trim() || t.title, recipient_name: recipient.trim() || null, require_approval: approval };
    if (!t.rules.paid) {
      body.price_stars = priceOn && priceN >= 1 ? priceN : null;
      body.download_before_payment = priceOn ? early : false;
    }
    if (pw) body.password = pw;
    if (expiry) body.expires_in_days = expiry;
    await act(body);
    setPw("");
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={tr("tr.settings")}>
      <div className="space-y-4">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={tr("new.name")} />
        <Input value={recipient} onChange={(e) => setRecipient(e.target.value)} maxLength={80} placeholder={tr("new.toPh")} />
        {!t.rules.paid && (
          <>
            <Row title={tr("new.price")} hint={tr("new.priceHint")} on={priceOn} onChange={setPriceOn} />
            {priceOn && (
              <>
                <div className="relative">
                  <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={tr("new.pricePh")} />
                  {priceN >= 1 && <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-[#92929f]">≈ {money.starsUsd(priceN)}</span>}
                </div>
                <Row title={tr("new.early")} hint={tr("new.earlyHint")} on={early} onChange={setEarly} />
              </>
            )}
          </>
        )}
        <Row title={tr("new.approval")} hint={tr("new.approvalHint")} on={approval} onChange={setApproval} />
        <div>
          <p className="mb-2 text-sm font-medium">{t.has_password ? tr("tr.passwordSet") : tr("new.password")}</p>
          <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t.has_password ? tr("tr.newPassword") : tr("new.passwordPh")} />
          {t.has_password && (
            <button type="button" className="mt-2 text-xs text-red-300" onClick={() => act({ clear_password: true })}>
              {tr("tr.removePassword")}
            </button>
          )}
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">{tr("new.expiry")}</p>
          <div className="grid grid-cols-4 gap-1.5">
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" onClick={() => setExpiry(d)} className={clsx("rounded-xl py-2 text-xs", expiry === d ? "bg-violet-500/25 ring-1 ring-violet-400/50" : "bg-white/[0.04] text-white/60")}>
                {tr("new.days", { n: d })}
              </button>
            ))}
            <button type="button" onClick={() => (setExpiry(null), act({ clear_expiry: true }))} className="rounded-xl bg-white/[0.04] py-2 text-xs text-white/60">
              {tr("new.never")}
            </button>
          </div>
        </div>
        <Button className="w-full" onClick={save}>{tr("tr.save")}</Button>

        <div className="space-y-2 border-t border-white/[0.06] pt-4">
          {t.status === "cancelled" ? (
            <Button variant="secondary" className="w-full" onClick={() => act({ action: "reopen" })}>{tr("tr.enable")}</Button>
          ) : (
            <>
              {t.status !== "closed" && t.status !== "draft" && (
                <Button variant="secondary" className="w-full" onClick={() => act({ action: "close" }).then(onClose)}>{tr("tr.complete")}</Button>
              )}
              {!t.rules.paid && (
                <Button variant="danger" className="w-full" onClick={() => act({ action: "cancel" }, tr("tr.disableConfirm")).then(onClose)}>{tr("tr.disable")}</Button>
              )}
            </>
          )}
          {!t.rules.paid && (
            <Button
              variant="ghost"
              className="w-full text-red-300"
              icon={<Trash2 className="size-4" />}
              onClick={async () => {
                if (!(await confirmDialog(tr("tr.deleteConfirm")))) return;
                try {
                  await api(`/api/transfers/${t.id}`, { method: "DELETE" });
                  onDeleted();
                } catch (e) {
                  toast((e as Error).message, "error");
                }
              }}
            >
              {tr("tr.delete")}
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function Row({ title, hint, on, onChange }: { title: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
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
