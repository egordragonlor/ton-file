"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import { Copy, Eye, Send, Pencil, CheckCircle2, Clock3, Sparkles, XCircle, CircleDollarSign, Archive, Upload } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { Stars } from "@/components/ui/stars";
import { Avatar, DealProgress, DealStatusBadge } from "@/components/deals/bits";
import { DropZone, FileRow, UploadRow } from "@/components/deals/media";
import { Money, useMoney } from "@/components/deals/money";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { useAgo, useD } from "@/lib/client/i18n-deals";
import { api } from "@/lib/client/api";
import { copyText } from "@/lib/client/format";
import { confirmDialog, haptic, shareLink, startDownload } from "@/lib/client/telegram";
import { useDealUpload } from "@/lib/client/use-deal-upload";
import { ACCEPT_ATTR } from "@/lib/shared/file-types";
import type { Deal, DealMessage, DealVersion } from "@/lib/client/types";

const VS_TONE: Record<DealVersion["status"], string> = {
  draft: "text-white/50 bg-white/[0.05]",
  submitted: "text-sky-200 bg-sky-400/10",
  changes_requested: "text-amber-200 bg-amber-400/10",
  approved: "text-emerald-200 bg-emerald-400/10",
  superseded: "text-white/40 bg-white/[0.04]",
};

function Banner({ deal }: { deal: Deal }) {
  const d = useD();
  const { config } = useSession();
  const tone =
    deal.status === "paid" || deal.status === "closed"
      ? { cls: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-100", Icon: CheckCircle2 }
      : deal.status === "revision_requested"
        ? { cls: "border-amber-400/20 bg-amber-400/[0.06] text-amber-100", Icon: Pencil }
        : deal.status === "cancelled"
          ? { cls: "border-red-400/20 bg-red-400/[0.05] text-red-100", Icon: XCircle }
          : { cls: "border-white/[0.07] bg-white/[0.03] text-white/80", Icon: deal.status === "draft" ? Upload : Clock3 };
  const text =
    deal.status === "paid" || deal.status === "closed"
      ? d("ws.paidBanner", { stars: `${Math.floor(deal.price_stars * (1 - (config?.commissionBps ?? 1000) / 10000))} ⭐`, days: config?.holdDays ?? 21 })
      : deal.status === "revision_requested"
        ? d("ws.waitingRevisions")
        : deal.status === "in_review"
          ? deal.client ? d("ws.waitingClient") : d("ws.notConnected")
          : deal.status === "cancelled"
            ? d("st.cancelled")
            : d("ws.draftHint");
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={clsx("mt-3 flex items-start gap-3 rounded-[18px] border px-4 py-3 text-sm", tone.cls)}>
      <tone.Icon className="mt-0.5 size-4 shrink-0" />
      <span>{text}</span>
    </motion.div>
  );
}

function VersionCard({ v, deal, messages, isFinal, index }: { v: DealVersion; deal: Deal; messages: DealMessage[]; isFinal: boolean; index: number }) {
  const d = useD();
  const ago = useAgo();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const notes = messages.filter((m) => m.kind === "revision" && m.version_id === v.id);
  async function download(fileId: string) {
    setBusy(fileId);
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/deal-files/${fileId}`, { method: "POST" });
      startDownload(r.url, r.fileName);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }
  return (
    <motion.li initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} className="relative pl-9">
      <span
        className={clsx(
          "absolute left-0 top-4 grid size-[22px] place-items-center rounded-full border",
          isFinal ? "border-transparent bg-[linear-gradient(135deg,#34d399,var(--a2))]" : v.status === "submitted" ? "border-sky-300/50 bg-[#111116]" : "border-white/10 bg-[#111116]",
        )}
      >
        {isFinal ? <CheckCircle2 className="size-3 text-black" /> : <span className={clsx("size-1.5 rounded-full", v.status === "submitted" ? "bg-sky-300" : "bg-white/30")} />}
      </span>
      <div className={clsx("overflow-hidden rounded-[20px]", isFinal ? "gradient-border bg-[linear-gradient(160deg,rgba(52,211,153,0.08),#17171f_50%)]" : "card-solid")}>
        <div className="flex items-center justify-between px-4 pt-4">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[11px] tracking-[0.2em] text-[#92929f]">VERSION</span>
            <span className="font-display text-2xl font-semibold tabular">{isFinal ? d("ws.final").toUpperCase() : String(v.number).padStart(2, "0")}</span>
          </div>
          <span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-medium", VS_TONE[v.status])}>{d(`ws.vs.${v.status}`)}</span>
        </div>
        <p className="px-4 text-[11px] text-[#92929f]">{v.submitted_at ? ago(v.submitted_at) : ago(v.created_at)} · {d("ws.files", { n: v.files.length })}</p>
        {v.files.some((f) => f.preview_url && f.preview_kind === "image") && (
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-4">
            {v.files.filter((f) => f.preview_kind === "image" && f.preview_url).map((f) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={f.id} src={f.preview_url!} alt="" className="h-24 shrink-0 rounded-xl border border-white/[0.06] object-cover" />
            ))}
          </div>
        )}
        {v.note && <p className="mx-4 mt-3 rounded-xl bg-white/[0.03] px-3 py-2 text-sm text-white/75">{v.note}</p>}
        <div className="mt-2 divide-y divide-white/[0.05] px-4">
          {v.files.map((f) => <FileRow key={f.id} file={f} owner busy={busy === f.id} onDownload={() => download(f.id)} />)}
        </div>
        {notes.length > 0 && (
          <div className="mt-1 border-t border-white/[0.05] bg-amber-400/[0.03] px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-amber-200/80">{d("ws.feedback")} · {d("act.round", { n: notes[0].round ?? 1 })}</p>
            <ul className="mt-2 space-y-1.5">
              {notes.map((n) => {
                const file = deal.versions.flatMap((x) => x.files).find((f) => f.id === n.file_id);
                return (
                  <li key={n.id} className="text-sm text-white/80">
                    {file && <span className="mr-1.5 rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-white/60">{file.name}</span>}
                    {n.body}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="h-3" />
      </div>
    </motion.li>
  );
}

function Conversation({ deal, onReload }: { deal: Deal; onReload: (d: Deal) => void }) {
  const d = useD();
  const ago = useAgo();
  const toast = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const items = deal.messages.filter((m) => m.kind !== "event" || ["submitted", "paid", "closed", "cancelled", "refunded"].includes(m.event ?? ""));
  const lastRound = [...deal.messages].reverse().find((m) => m.kind === "revision")?.round ?? undefined;
  async function send() {
    if (!text.trim()) return;
    setSending(true);
    try {
      const r = await api<{ deal: Deal }>(`/api/deals/${deal.id}/actions`, { method: "POST", json: { action: "reply", body: text.trim(), round: lastRound } });
      setText("");
      haptic.success();
      onReload(r.deal);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSending(false);
    }
  }
  if (!items.length && !["in_review", "revision_requested", "paid"].includes(deal.status)) return null;
  return (
    <>
      <h2 className="mb-3 mt-8 font-display text-[17px] font-semibold">{d("ws.timeline")}</h2>
      <div className="space-y-2.5">
        {items.map((m) => {
          if (m.kind === "event") {
            const Icon = m.event === "paid" ? CircleDollarSign : m.event === "submitted" ? Send : m.event === "closed" ? Archive : XCircle;
            return (
              <div key={m.id} className="flex items-center justify-center gap-2 py-1 text-[11px] text-[#92929f]">
                <Icon className="size-3" />
                {d(`act.${m.event}` as "act.paid")} · {ago(m.created_at)}
              </div>
            );
          }
          const mine = m.author_role === "freelancer";
          const file = deal.versions.flatMap((x) => x.files).find((f) => f.id === m.file_id);
          return (
            <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={clsx("flex gap-2", mine && "flex-row-reverse")}>
              <Avatar person={mine ? deal.freelancer : deal.client} size={28} />
              <div className={clsx("max-w-[78%] rounded-[18px] px-3.5 py-2.5", mine ? "rounded-tr-md bg-[linear-gradient(135deg,color-mix(in_srgb,var(--a1)_28%,transparent),color-mix(in_srgb,var(--a2)_16%,transparent))]" : "rounded-tl-md border border-white/[0.06] bg-[#17171f]")}>
                {m.kind === "revision" && (
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-200/80">
                    {d("act.round", { n: m.round ?? 1 })}{file ? ` · ${file.name}` : ""}
                  </p>
                )}
                <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                <p className="mt-1 text-[10px] text-white/40">{ago(m.created_at)}</p>
              </div>
            </motion.div>
          );
        })}
      </div>
      {!["closed", "cancelled"].includes(deal.status) && (
        <div className="mt-3 flex items-end gap-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={d("ws.replyPh")} rows={1} className="min-h-12 flex-1" />
          <Button aria-label={d("ws.send")} className="size-12 shrink-0 px-0" loading={sending} disabled={!text.trim()} onClick={send} icon={<Send className="size-4" />} />
        </div>
      )}
    </>
  );
}

function EditSheet({ deal, open, onClose, onSaved }: { deal: Deal; open: boolean; onClose: () => void; onSaved: (d: Deal) => void }) {
  const d = useD();
  const toast = useToast();
  const [f, setF] = useState({ title: deal.title, description: deal.description ?? "", price: String(deal.price_input_amount ?? deal.price_stars), currency: deal.price_input_currency, revisions: deal.revisions_included, client: deal.client_username ?? "" });
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      const r = await api<{ deal: Deal }>(`/api/deals/${deal.id}`, {
        method: "PATCH",
        json: {
          title: f.title,
          description: f.description || null,
          price: Number(f.price.replace(",", ".")),
          currency: f.currency,
          revisions: f.revisions,
          ...(deal.client ? {} : { clientUsername: f.client || null }),
        },
      });
      onSaved(r.deal);
      onClose();
      toast(d("ws.save"), "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title={d("ws.edit")}>
      <div className="space-y-4">
        <Field label={d("new.projectTitle")}><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={d("new.description")}><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Field label={d("new.price")}><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.,]/g, "") })} /></Field>
          <Field label={d("new.currency")}>
            <select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value as Deal["price_input_currency"] })} className="h-12 rounded-2xl border border-white/[0.08] bg-[#17171f] px-3 text-white">
              <option value="USD">USD</option>
              <option value="TON">TON</option>
              <option value="XTR">Stars</option>
            </select>
          </Field>
        </div>
        <Field label={d("new.revisions")}>
          <Input inputMode="numeric" value={String(f.revisions)} onChange={(e) => setF({ ...f, revisions: Math.min(20, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
        </Field>
        {!deal.client && <Field label={d("new.client")}><Input value={f.client} onChange={(e) => setF({ ...f, client: e.target.value.replace(/\s/g, "") })} /></Field>}
        <Button className="w-full" loading={saving} onClick={save}>{d("ws.save")}</Button>
      </div>
    </Sheet>
  );
}

export default function DealWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const d = useD();
  const toast = useToast();
  const m = useMoney();
  const { me } = useSession();
  const { data, error, setData, reload } = useApi<{ deal: Deal }>(`/api/deals/${id}`);
  const deal = data?.deal ?? null;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const upload = useDealUpload(id, { label: me?.username ? `@${me.username}` : (me?.first_name ?? "TON FILE"), onFileDone: () => reload() });

  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), 20_000);
    return () => clearInterval(t);
  }, [reload]);

  const setDeal = (dl: Deal) => setData({ deal: dl });
  const draft = deal?.versions.find((v) => v.status === "draft") ?? null;
  const delivered = useMemo(() => (deal ? [...deal.versions].filter((v) => v.status !== "draft").reverse() : []), [deal]);
  const editable = deal && ["draft", "in_review", "revision_requested"].includes(deal.status);
  const nextNumber = draft?.number ?? (deal ? Math.max(0, ...deal.versions.map((v) => v.number)) + 1 : 1);
  const draftReady = (draft?.files ?? []).filter((f) => f.scan_status === "clean").length > 0;

  async function act(action: "submit" | "close" | "cancel") {
    if (!deal) return;
    if (action === "cancel" && !(await confirmDialog(d("ws.cancelConfirm")))) return;
    if (action === "close" && !(await confirmDialog(d("ws.closeConfirm")))) return;
    setBusy(action);
    try {
      const r = await api<{ deal: Deal }>(`/api/deals/${deal.id}/actions`, { method: "POST", json: action === "submit" ? { action, note: note.trim() || undefined } : { action } });
      setDeal(r.deal);
      if (action === "submit") {
        setNote("");
        upload.setItems([]);
        haptic.success();
        toast(d("ws.delivered", { n: nextNumber }), "success");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function removeFile(fileId: string) {
    if (!deal) return;
    try {
      await api(`/api/deals/${deal.id}/files/${fileId}`, { method: "DELETE" });
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  if (error && !deal) return <AppShell><p className="mt-10 text-center text-sm text-[#92929f]">{error}</p></AppShell>;
  if (!deal)
    return (
      <AppShell>
        <div className="mt-4 space-y-3"><Skeleton className="h-44 rounded-[24px]" /><Skeleton className="h-16 rounded-[20px]" /><Skeleton className="h-64 rounded-[20px]" /></div>
      </AppShell>
    );

  const finalId = deal.status === "paid" || deal.status === "closed" ? deal.versions.find((v) => v.status === "approved")?.id : undefined;

  return (
    <AppShell>
      {/* Header */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="gradient-border relative mt-3 overflow-hidden rounded-[26px] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--a1)_18%,transparent),rgba(17,17,22,0.96)_45%,color-mix(in_srgb,var(--a2)_8%,transparent))] p-5">
        <div className="pointer-events-none absolute -right-20 -top-24 size-60 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <DealStatusBadge status={deal.status} />
              {deal.category && <span className="text-[11px] text-[#92929f]">{deal.category.name}</span>}
            </div>
            <h1 className="mt-3 font-display text-[26px] font-semibold leading-[1.08] tracking-[-0.02em]">{deal.title}</h1>
          </div>
          {editable && (
            <button onClick={() => setEditing(true)} aria-label={d("ws.edit")} className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.05]">
              <Pencil className="size-4 text-white/70" />
            </button>
          )}
        </div>
        <div className="relative mt-5 grid grid-cols-3 gap-3 border-t border-white/[0.07] pt-4">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#92929f]">{d("ws.client")}</p>
            <div className="mt-1.5 flex items-center gap-1.5">
              {deal.client ? <Avatar person={deal.client} size={20} /> : null}
              <span className="truncate text-sm">{deal.client?.name ?? (deal.client_username ? `@${deal.client_username}` : "—")}</span>
            </div>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#92929f]">{d("ws.price")}</p>
            <Money stars={deal.price_stars} size="sm" className="mt-1" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#92929f]">{d("ws.revisions")}</p>
            <p className="mt-1 text-sm"><span className="font-display font-semibold">{deal.revisions_included - deal.revisions_used}</span><span className="text-[#92929f]"> / {deal.revisions_included}</span></p>
          </div>
        </div>
        <div className="relative mt-4 grid grid-cols-[1fr_auto_auto] gap-2">
          <Button size="sm" className="h-10" icon={<Send className="size-4" />} onClick={() => shareLink(deal.share_url, deal.title)}>{d("ws.share")}</Button>
          <Button size="sm" variant="secondary" className="h-10 w-10 px-0" aria-label={d("ws.copy")} onClick={async () => (await copyText(deal.share_url)) && (haptic.success(), toast(d("ws.copied"), "success"))} icon={<Copy className="size-4" />} />
          <Link href={`/d/${deal.slug}`} aria-label={d("ws.previewAsClient")}><Button size="sm" variant="secondary" className="h-10 w-10 px-0" icon={<Eye className="size-4" />} /></Link>
        </div>
      </motion.section>

      {/* Progress */}
      <div className="card-solid mt-3 rounded-[22px] px-3 pb-3 pt-4">
        <DealProgress status={deal.status} revisionsUsed={deal.revisions_used} />
      </div>
      <Banner deal={deal} />

      {/* Next version composer */}
      {editable && (
        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-[17px] font-semibold">{d("ws.nextVersion", { n: nextNumber })}</h2>
            <span className="font-mono text-[11px] tracking-[0.2em] text-[#92929f]">V{String(nextNumber).padStart(2, "0")}</span>
          </div>
          <DropZone compact accept={ACCEPT_ATTR} onFiles={(f) => upload.add(f)} title={d("ws.addFiles")} sub={d("new.dropzoneSub")} />
          {(draft?.files.length || upload.items.some((i) => i.stage !== "ready")) ? (
            <div className="card-solid mt-3 divide-y divide-white/[0.05] rounded-[20px] px-4">
              {draft?.files.map((f) => <FileRow key={f.id} file={f} owner onRemove={() => removeFile(f.id)} />)}
              <AnimatePresence initial={false}>
                {upload.items.filter((i) => i.stage !== "ready").map((it) => <UploadRow key={it.key} item={it} onDismiss={() => upload.dismiss(it.key)} />)}
              </AnimatePresence>
            </div>
          ) : null}
          {draftReady && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-3 space-y-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={d("ws.deliverNotePh")} rows={2} />
              <Button size="lg" className="w-full" loading={busy === "submit"} disabled={upload.busy} icon={<Sparkles className="size-4" />} onClick={() => act("submit")}>
                {d("ws.deliver", { n: nextNumber })}
              </Button>
            </motion.div>
          )}
        </section>
      )}

      {/* Version history */}
      {delivered.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-4 font-display text-[17px] font-semibold">{d("ws.versions")}</h2>
          <ol className="relative space-y-4 before:absolute before:bottom-4 before:left-[10px] before:top-4 before:w-px before:bg-[linear-gradient(to_bottom,color-mix(in_srgb,var(--a1)_50%,transparent),rgba(255,255,255,0.05))]">
            {delivered.map((v, i) => <VersionCard key={v.id} v={v} deal={deal} messages={deal.messages} isFinal={v.id === finalId} index={i} />)}
          </ol>
        </section>
      )}

      <Conversation deal={deal} onReload={setDeal} />

      {/* Footer actions */}
      <div className="mt-8 space-y-2">
        {deal.status === "paid" && (
          <Button variant="secondary" className="w-full" loading={busy === "close"} icon={<Archive className="size-4" />} onClick={() => act("close")}>{d("ws.close")}</Button>
        )}
        {editable && (
          <Button variant="ghost" className="w-full text-red-300/80" loading={busy === "cancel"} icon={<XCircle className="size-4" />} onClick={() => act("cancel")}>{d("ws.cancel")}</Button>
        )}
        {(deal.status === "paid" || deal.status === "closed") && (
          <p className="text-center text-xs text-[#92929f]"><Stars n={deal.price_stars} /> ≈ {m.starsUsd(deal.price_stars)} · <Link href="/wallet" className="text-violet-300">{d("nav.wallet")}</Link></p>
        )}
      </div>
      <EditSheet key={deal.last_activity_at} deal={deal} open={editing} onClose={() => setEditing(false)} onSaved={setDeal} />
    </AppShell>
  );
}
