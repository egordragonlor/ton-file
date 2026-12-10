"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import { CheckCircle2, Clock3, Download, KeyRound, Link2Off, Loader2, Lock, MessageSquare, PencilLine, ThumbsUp } from "lucide-react";
import { Logo } from "@/components/shell";
import { Avatar } from "@/components/deals/bits";
import { FileRow } from "@/components/transfers/bits";
import { CommentList, Composer, Preview, type PlayerHandle } from "@/components/transfers/review";
import { Money } from "@/components/deals/money";
import { Button, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { StarGlyph } from "@/components/ui/stars";
import { useTr } from "@/lib/client/i18n-transfers";
import { confirmDialog, haptic, insideTelegram, openInvoice, openTelegramLink, startDownload } from "@/lib/client/telegram";
import { formatBytes } from "@/lib/shared/file-types";
import type { Transfer } from "@/lib/client/transfer-types";

type Gate = { kind: "password" | "expired" | "gone" | "error"; sender?: string; title?: string; message?: string };

const keyName = (slug: string) => `tonfile.tk.${slug}`;
function readKey(slug: string) {
  try {
    return localStorage.getItem(keyName(slug));
  } catch {
    return null;
  }
}

/** Public fetch for the recipient (no account; optional password key). */
async function call<T>(slug: string, path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const key = readKey(slug);
  if (key) headers.set("x-transfer-key", key);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/t/${slug}${path}`, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? `Request failed (${res.status})`), { status: res.status, code: data.error, info: data.info });
  return data as T;
}

export default function RecipientPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const tr = useTr();
  const toast = useToast();
  const [t, setT] = useState<Transfer | null>(null);
  const [gate, setGate] = useState<Gate | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  const [busy, setBusy] = useState<"approve" | "pay" | "download" | null>(null);
  const [paying, setPaying] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const opened = useRef(false);

  const load = useCallback(async () => {
    try {
      const first = !opened.current;
      opened.current = true;
      const r = await call<{ transfer: Transfer }>(slug, first ? "?open=1" : "");
      setT(r.transfer);
      setGate(null);
      return r.transfer;
    } catch (e) {
      const err = e as Error & { status?: number; code?: string; info?: { sender?: string; title?: string } };
      opened.current = false;
      if (err.status === 401) setGate({ kind: "password", ...err.info });
      else if (err.status === 410) setGate({ kind: "expired", ...err.info });
      else if (err.status === 404) setGate({ kind: "gone" });
      else setGate({ kind: "error", message: err.message });
      return null;
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  // After an invoice is opened, wait for the bot to confirm the payment.
  useEffect(() => {
    if (!paying) return;
    let n = 0;
    const timer = setInterval(async () => {
      n++;
      const next = await load();
      if (next?.rules.paid) {
        setPaying(false);
        haptic.success();
        toast(tr("rc.paid"), "success");
      } else if (n > 60) setPaying(false);
    }, 3000);
    return () => clearInterval(timer);
  }, [paying, load, toast, tr]);

  const version = useMemo(() => t?.versions.find((v) => v.id === t.current_version_id) ?? t?.versions[t.versions.length - 1] ?? null, [t]);
  const files = version?.files ?? [];
  const file = files.find((f) => f.id === fileId) ?? files[0] ?? null;
  const comments = useMemo(() => (t?.comments ?? []).filter((c) => c.version_id === version?.id), [t, version]);

  if (gate) return <GateScreen gate={gate} slug={slug} onUnlocked={load} />;
  if (!t) {
    return (
      <Frame>
        <div className="space-y-3 pt-6">
          <Skeleton className="h-12 w-3/4" />
          <Skeleton className="aspect-video rounded-[18px]" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      </Frame>
    );
  }

  const r = t.rules;
  const totalBytes = files.reduce((a, f) => a + f.size_bytes, 0);

  const download = async (fid: string) => {
    try {
      const d = await call<{ url: string; fileName: string }>(slug, `/files/${fid}`);
      startDownload(d.url, d.fileName);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const downloadAll = async () => {
    setBusy("download");
    for (const f of files.filter((x) => x.downloadable)) {
      await download(f.id);
      await new Promise((res) => setTimeout(res, 700));
    }
    setBusy(null);
    load();
  };
  const approve = async () => {
    if (!(await confirmDialog(tr("rc.approveConfirm")))) return;
    setBusy("approve");
    try {
      await call(slug, "/feedback", { method: "POST", json: { action: "approve", name: savedName() } });
      haptic.success();
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const pay = async () => {
    setBusy("pay");
    try {
      const { invoiceLink } = await call<{ invoiceLink: string }>(slug, "/checkout", { method: "POST" });
      if (insideTelegram()) {
        const status = await openInvoice(invoiceLink);
        if (status === "paid" || status === "pending") setPaying(true);
        else if (status === "unsupported") (openTelegramLink(invoiceLink), setPaying(true));
      } else {
        toast(tr("rc.payInTelegram"), "info");
        openTelegramLink(invoiceLink);
        setPaying(true);
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const showFeedback = r.canComment && (r.canApprove || r.canRequestChanges);
  return (
    <Frame>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pt-4">
        <div className="flex items-center gap-3">
          <Avatar person={{ name: t.sender.name, avatar_url: t.sender.avatar_url }} size={40} />
          <p className="min-w-0 text-sm text-[#a1a1ae]">{tr("rc.from", { name: t.sender.name })}</p>
        </div>
        <h1 className="mt-4 font-display text-[28px] font-semibold leading-tight tracking-tight">{t.title}</h1>
        <p className="mt-1.5 text-sm text-[#92929f]">
          {tr("rc.files", { n: files.length, size: formatBytes(totalBytes) })}
          {version && t.versions.length > 1 && <> · <span className="text-violet-200">{tr("rc.version", { n: version.number })}</span></>}
        </p>
        {t.message && <p className="mt-4 whitespace-pre-wrap rounded-2xl bg-white/[0.035] px-4 py-3 text-sm text-white/80">{t.message}</p>}
        {version?.note && t.versions.length > 1 && (
          <p className="mt-2 rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] px-4 py-3 text-sm text-white/80"><span className="mr-1.5 text-violet-200">{tr("rc.newVersion")}:</span>{version.note}</p>
        )}
      </motion.div>

      {file && (
        <div className="mt-6">
          <Preview ref={player} file={file} comments={comments} />
          <div className="mt-3 space-y-1.5">
            {files.map((f) => (
              <FileRow key={f.id} f={f} active={files.length > 1 && f.id === file.id} onOpen={files.length > 1 ? () => setFileId(f.id) : undefined} onDownload={f.downloadable ? () => download(f.id) : undefined} right={!f.downloadable ? <Lock className="size-4 text-white/30" /> : undefined} />
            ))}
          </div>
        </div>
      )}

      {(comments.length > 0 || r.canComment) && (
        <div className="mt-8">
          <h2 className="mb-3 flex items-center gap-2 font-display text-[17px] font-semibold"><MessageSquare className="size-4 text-white/40" />{tr("tr.comments")}</h2>
          {comments.length > 0 && <CommentList comments={comments} files={files} viewer="recipient" onSeek={(fid, tc) => (setFileId(fid), setTimeout(() => player.current?.seek(tc), 50))} />}
          {r.canComment && (
            <div className="mt-3">
              <Composer
                file={file}
                player={player}
                askName
                onPost={async (c) => {
                  try {
                    await call(slug, "/comments", { method: "POST", json: c });
                    await load();
                  } catch (e) {
                    toast((e as Error).message, "error");
                  }
                }}
              />
            </div>
          )}
        </div>
      )}

      <p className="mt-12 text-center text-[11px] text-white/25">{tr("rc.footer")}</p>

      {/* Action bar */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#09090d] via-[#09090d]/95 to-transparent px-4 pb-3 pt-8">
        <div className="mx-auto max-w-lg space-y-2">
          <AnimatePresence>
            {paying && (
              <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center justify-center gap-2 text-xs text-[#a1a1ae]">
                <Loader2 className="size-3.5 animate-spin" />
                {tr("rc.paying")}
              </motion.p>
            )}
          </AnimatePresence>
          {r.approved && !r.paid && t.require_approval && <Note icon={<CheckCircle2 className="size-3.5 text-emerald-400" />} text={tr("rc.approved")} />}
          {r.priced && !r.paid && t.require_approval && !r.approved && <Note icon={<Clock3 className="size-3.5" />} text={tr("rc.approveFirst")} />}
          {showFeedback && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" icon={<PencilLine className="size-4" />} onClick={() => setChangesOpen(true)} disabled={!r.canRequestChanges}>
                {tr("rc.changes")}
              </Button>
              <Button variant={r.canPay || r.unlocked ? "secondary" : "primary"} icon={<ThumbsUp className="size-4" />} loading={busy === "approve"} onClick={approve} disabled={!r.canApprove}>
                {tr("rc.approve")}
              </Button>
            </div>
          )}
          {r.canPay && !paying ? (
            <Button size="lg" className="w-full" loading={busy === "pay"} onClick={pay} icon={<StarGlyph className="size-4" />}>
              {tr("rc.pay", { price: `${t.price_stars} ⭐` })}
            </Button>
          ) : r.unlocked && files.some((f) => f.downloadable) ? (
            <Button size="lg" className="w-full" loading={busy === "download"} onClick={downloadAll} icon={<Download className="size-4" />}>
              {tr("rc.downloadAll")}
            </Button>
          ) : !r.unlocked && !r.canPay && !showFeedback ? (
            <Note icon={<Lock className="size-3.5" />} text={r.priced ? tr("rc.locked") : tr("rc.lockedApproval")} />
          ) : null}
          {r.canPay && t.price_stars && (
            <p className="text-center text-[11px] text-[#92929f]">
              <Money stars={t.price_stars} sub="usd" inline size="sm" className="opacity-80" /> · {tr("rc.payHint")}
            </p>
          )}
        </div>
      </div>
      <div className="h-40" />

      <ChangesSheet open={changesOpen} onClose={() => setChangesOpen(false)} onSend={async (summary) => {
        await call(slug, "/feedback", { method: "POST", json: { action: "request_changes", summary, name: savedName() } });
        haptic.success();
        toast(tr("rc.changesSent"), "success");
        setChangesOpen(false);
        await load();
      }} />
    </Frame>
  );
}

function savedName() {
  try {
    return localStorage.getItem("tonfile.name") || null;
  } catch {
    return null;
  }
}

function Note({ icon, text }: { icon: React.ReactNode; text: string }) {
  return <p className="flex items-center justify-center gap-1.5 text-center text-xs text-[#a1a1ae]">{icon}{text}</p>;
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="ambient" aria-hidden />
      <div className="relative z-10 mx-auto max-w-lg px-4">
        <header className="flex items-center justify-between py-3">
          <Logo />
        </header>
        <main>{children}</main>
      </div>
    </>
  );
}

function ChangesSheet({ open, onClose, onSend }: { open: boolean; onClose: () => void; onSend: (summary: string | null) => Promise<void> }) {
  const tr = useTr();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={tr("rc.changesTitle")}>
      <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={tr("rc.changesPh")} />
      <Button
        className="mt-4 w-full"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onSend(text.trim() || null);
            setText("");
          } catch (e) {
            toast((e as Error).message, "error");
          } finally {
            setBusy(false);
          }
        }}
      >
        {tr("rc.changes")}
      </Button>
    </Sheet>
  );
}

function GateScreen({ gate, slug, onUnlocked }: { gate: Gate; slug: string; onUnlocked: () => Promise<unknown> }) {
  const tr = useTr();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const sender = gate.sender ?? "—";
  const unlock = async () => {
    setBusy(true);
    setWrong(false);
    try {
      const { key } = await call<{ key: string | null }>(slug, "/unlock", { method: "POST", json: { password: pw } });
      if (key) {
        try {
          localStorage.setItem(keyName(slug), key);
        } catch {}
      }
      haptic.success();
      await onUnlocked();
    } catch {
      setWrong(true);
      haptic.error?.();
    } finally {
      setBusy(false);
    }
  };
  const icon = gate.kind === "password" ? <KeyRound className="size-7 text-white" /> : gate.kind === "expired" ? <Clock3 className="size-7 text-white" /> : <Link2Off className="size-7 text-white" />;
  const title = gate.kind === "password" ? tr("rc.passwordTitle") : gate.kind === "expired" ? tr("rc.expiredTitle") : gate.kind === "gone" ? tr("rc.goneTitle") : tr("common.error");
  const text = gate.kind === "password" ? tr("rc.passwordText", { name: sender }) : gate.kind === "expired" ? tr("rc.expiredText", { name: sender }) : gate.kind === "gone" ? tr("rc.goneText") : gate.message;
  return (
    <Frame>
      <div className="grid min-h-[70dvh] place-items-center">
        <div className="w-full max-w-sm text-center">
          <div className={clsx("mx-auto grid size-16 place-items-center rounded-[22px]", gate.kind === "password" ? "bg-[linear-gradient(135deg,#8b5cf6,#38bdf8)]" : "bg-white/[0.08]")}>{icon}</div>
          {gate.title && <p className="mt-6 text-sm text-[#92929f]">{gate.title}</p>}
          <h1 className="mt-2 font-display text-2xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm text-[#a1a1ae]">{text}</p>
          {gate.kind === "password" && (
            <form className="mt-7 space-y-3" onSubmit={(e) => (e.preventDefault(), unlock())}>
              <Input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} className={clsx(wrong && "ring-1 ring-red-400/60")} />
              {wrong && <p className="text-xs text-red-300">{tr("rc.wrongPassword")}</p>}
              <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!pw}>
                {tr("rc.unlock")}
              </Button>
            </form>
          )}
          {gate.kind === "error" && (
            <Button className="mt-6" variant="secondary" onClick={() => onUnlocked()}>{tr("common.retry")}</Button>
          )}
        </div>
      </div>
    </Frame>
  );
}
