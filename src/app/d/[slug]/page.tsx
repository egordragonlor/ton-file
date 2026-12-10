"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import { BadgeCheck, Check, Download, Eye, Hourglass, Loader2, Lock, MessageSquarePlus, Pencil, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Skeleton, Textarea } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { Stars, StarGlyph } from "@/components/ui/stars";
import { Avatar } from "@/components/deals/bits";
import { FileRow, FileThumb, MediaStage } from "@/components/deals/media";
import { Money, useMoney } from "@/components/deals/money";
import { useSession } from "@/lib/client/session";
import { useAgo, useD } from "@/lib/client/i18n-deals";
import { api, ApiError } from "@/lib/client/api";
import { haptic, openInvoice, openTelegramLink, startDownload } from "@/lib/client/telegram";
import type { Deal, DealFile } from "@/lib/client/types";

const POLL_MS = 1500;
const POLL_WINDOW_MS = 90_000;

function useDeal(slug: string) {
  const { status } = useSession();
  const [deal, setDeal] = useState<Deal | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await api<{ deal: Deal }>(`/api/d/${slug}`);
      setDeal(r.deal);
      setError(null);
      return r.deal;
    } catch (e) {
      setError({ code: e instanceof ApiError ? e.code : "error", message: (e as Error).message });
      return null;
    }
  }, [slug]);
  useEffect(() => {
    if (status === "ready") load();
  }, [status, load]);
  return { deal, setDeal, error, load };
}

function RevisionSheet({ deal, files, open, onClose, onDone }: { deal: Deal; files: DealFile[]; open: boolean; onClose: () => void; onDone: (d: Deal, round: number) => void }) {
  const d = useD();
  const toast = useToast();
  const [summary, setSummary] = useState("");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  async function submit() {
    setSending(true);
    try {
      const r = await api<{ round: number; deal: Deal }>(`/api/d/${deal.slug}/revisions`, {
        method: "POST",
        json: { summary: summary.trim(), comments: Object.entries(comments).filter(([, v]) => v.trim()).map(([fileId, body]) => ({ fileId, body: body.trim() })) },
      });
      haptic.success();
      setSummary("");
      setComments({});
      onDone(r.deal, r.round);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSending(false);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title={d("rev.title")}>
      <p className="-mt-2 mb-4 text-xs text-[#92929f]">{d("rev.round", { n: deal.revisions_used + 1, m: deal.revisions_included })}</p>
      <label className="block">
        <span className="text-[13px] font-medium text-white/60">{d("rev.summary")}</span>
        <Textarea className="mt-2" rows={4} value={summary} maxLength={2000} placeholder={d("rev.summaryPh")} onChange={(e) => setSummary(e.target.value)} />
      </label>
      {files.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-[13px] font-medium text-white/60">{d("rev.perFile")}</p>
          <div className="space-y-2">
            {files.map((f) => (
              <div key={f.id} className="card-solid rounded-2xl p-2.5">
                <button type="button" onClick={() => setOpenFile(openFile === f.id ? null : f.id)} className="flex w-full items-center gap-3 text-left">
                  {f.preview_kind === "image" && f.preview_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.preview_url} alt="" className="size-10 rounded-xl object-cover" />
                  ) : (
                    <span className="grid size-10 place-items-center rounded-xl bg-white/[0.05] font-mono text-[10px] uppercase text-white/50">{f.extension}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                  {comments[f.id]?.trim() ? <Check className="size-4 text-emerald-300" /> : <MessageSquarePlus className="size-4 text-white/40" />}
                </button>
                <AnimatePresence>
                  {openFile === f.id && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <Textarea className="mt-2.5" rows={2} placeholder={d("rev.commentPh")} value={comments[f.id] ?? ""} onChange={(e) => setComments({ ...comments, [f.id]: e.target.value })} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>
        </>
      )}
      <Button size="lg" className="mt-5 w-full" disabled={!summary.trim()} loading={sending} onClick={submit}>{d("rev.submit")}</Button>
    </Sheet>
  );
}

type PayView = "checkout" | "confirming" | "success" | "cancelled";

function PaySheet({ deal, versionNumber, open, onClose, onPaid, reload }: { deal: Deal; versionNumber: number; open: boolean; onClose: () => void; onPaid: () => void; reload: () => Promise<Deal | null> }) {
  const d = useD();
  const toast = useToast();
  const m = useMoney();
  const [view, setView] = useState<PayView>("checkout");
  const [loading, setLoading] = useState(false);
  const pollUntil = useRef(0);

  useEffect(() => {
    if (deal.status === "paid" || deal.status === "closed") setView((v) => (v === "confirming" || v === "checkout" ? "success" : v));
  }, [deal.status]);

  useEffect(() => {
    if (view !== "confirming") return;
    const t = setInterval(async () => {
      const fresh = await reload();
      if (fresh && (fresh.status === "paid" || fresh.status === "closed")) {
        clearInterval(t);
        haptic.success();
        setView("success");
        onPaid();
      } else if (Date.now() > pollUntil.current) {
        clearInterval(t);
        setView("cancelled");
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [view, reload, onPaid]);

  async function pay() {
    setLoading(true);
    try {
      const r = await api<{ orderId: string; invoiceLink: string }>(`/api/d/${deal.slug}/checkout`, { method: "POST" });
      const status = await openInvoice(r.invoiceLink);
      if (status === "unsupported") openTelegramLink(r.invoiceLink);
      if (status === "cancelled" || status === "failed") {
        setView("cancelled");
      } else {
        // "paid" from the client is only a hint: wait for the bot's confirmation
        pollUntil.current = Date.now() + POLL_WINDOW_MS;
        setView("confirming");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={view === "success" ? d("pay.success") : d("pay.title")}>
      <AnimatePresence mode="wait">
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          {view === "checkout" && (
            <>
              <div className="gradient-border relative overflow-hidden rounded-[22px] bg-[linear-gradient(160deg,color-mix(in_srgb,var(--a1)_16%,transparent),#17171f_55%)] p-5">
                <div className="pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-amber-300/10 blur-3xl" />
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#92929f]">{deal.title}</p>
                <div className="mt-3"><Money stars={deal.price_stars} size="xl" sub="both" /></div>
              </div>
              <div className="card-solid mt-3 flex items-center gap-3 rounded-[18px] p-3.5">
                <span className="grid size-10 place-items-center rounded-xl bg-amber-300/10"><StarGlyph className="size-5" /></span>
                <div className="flex-1">
                  <p className="text-sm font-medium">{d("pay.method")}</p>
                  <p className="text-xs text-[#92929f]">{d("pay.methodSub")}</p>
                </div>
                <span className="grid size-5 place-items-center rounded-full bg-violet-500"><Check className="size-3 text-white" strokeWidth={3} /></span>
              </div>
              <p className="mt-4 flex gap-2 text-xs leading-relaxed text-[#92929f]"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />{d("pay.terms", { n: versionNumber })}</p>
              <Button size="lg" className="mt-5 w-full" loading={loading} onClick={pay}>
                {d("pay.cta", { stars: `${deal.price_stars.toLocaleString("en-US").replace(/,/g, " ")} ⭐` })}
              </Button>
            </>
          )}
          {view === "confirming" && (
            <div className="py-8 text-center" aria-live="polite">
              <div className="relative mx-auto grid size-20 place-items-center">
                <span className="absolute inset-0 animate-pulse-ring rounded-full bg-violet-500/30" />
                <Loader2 className="size-9 animate-spin text-violet-300" />
              </div>
              <p className="mt-6 font-display text-xl font-semibold">{d("pay.confirming")}</p>
              <p className="mx-auto mt-2 max-w-xs text-sm text-[#92929f]">{d("pay.confirmingText")}</p>
            </div>
          )}
          {view === "success" && (
            <div className="py-4 text-center" aria-live="polite">
              <div className="relative mx-auto grid size-24 place-items-center">
                {[...Array(12)].map((_, i) => (
                  <motion.span
                    key={i}
                    className="absolute size-1.5 rounded-full"
                    style={{ background: i % 2 ? "var(--a1)" : "var(--a2)" }}
                    initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                    animate={{ x: Math.cos((i / 12) * Math.PI * 2) * 70, y: Math.sin((i / 12) * Math.PI * 2) * 70, opacity: 0, scale: 0.4 }}
                    transition={{ duration: 0.9, ease: "easeOut", delay: 0.15 }}
                  />
                ))}
                <motion.span
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 260, damping: 16 }}
                  className="grid size-24 place-items-center rounded-full bg-[linear-gradient(135deg,#34d399,var(--a2))] shadow-[0_20px_60px_-15px_rgba(52,211,153,0.8)]"
                >
                  <Check className="size-11 text-[#09090d]" strokeWidth={3} />
                </motion.span>
              </div>
              <p className="mt-6 font-display text-2xl font-semibold">{d("pay.success")}</p>
              <p className="mx-auto mt-2 max-w-xs text-sm text-[#92929f]">{d("pay.successText")}</p>
              <dl className="card-solid mt-6 divide-y divide-white/[0.05] rounded-[18px] text-left text-sm">
                <div className="flex justify-between p-3.5"><dt className="text-[#92929f]">{d("pay.amount")}</dt><dd><Stars n={deal.price_stars} /> <span className="text-xs text-[#92929f]">≈ {m.starsUsd(deal.price_stars)}</span></dd></div>
                {deal.order && <div className="flex justify-between p-3.5"><dt className="text-[#92929f]">{d("pay.order")}</dt><dd className="font-mono text-xs">{deal.order.id.slice(0, 8)}</dd></div>}
                {deal.paid_at && <div className="flex justify-between p-3.5"><dt className="text-[#92929f]">{d("pay.paidAt")}</dt><dd>{new Date(deal.paid_at).toLocaleString()}</dd></div>}
              </dl>
              <Button size="lg" className="mt-5 w-full" icon={<Download className="size-4" />} onClick={onClose}>{d("cl.downloadAll")}</Button>
            </div>
          )}
          {view === "cancelled" && (
            <div className="py-8 text-center">
              <XCircle className="mx-auto size-12 text-white/30" />
              <p className="mt-4 font-display text-xl font-semibold">{d("pay.cancelled")}</p>
              <Button size="lg" className="mt-6 w-full" onClick={() => setView("checkout")}>{d("pay.tryAgain")}</Button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Sheet>
  );
}

function StateCard({ icon, title, text, tone = "neutral" }: { icon: React.ReactNode; title: string; text?: string; tone?: "neutral" | "warn" | "success" | "danger" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={clsx(
        "mt-5 flex gap-3 rounded-[20px] border px-4 py-3.5",
        tone === "warn" && "border-amber-400/20 bg-amber-400/[0.05]",
        tone === "success" && "border-emerald-400/20 bg-emerald-400/[0.06]",
        tone === "danger" && "border-red-400/20 bg-red-400/[0.05]",
        tone === "neutral" && "border-white/[0.07] bg-white/[0.03]",
      )}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        {text && <p className="mt-0.5 text-xs text-[#92929f]">{text}</p>}
      </div>
    </motion.div>
  );
}

export default function ClientDealPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const d = useD();
  const ago = useAgo();
  const toast = useToast();
  const { deal, setDeal, error, load } = useDeal(slug);
  const [selected, setSelected] = useState<string | null>(null);
  const [revOpen, setRevOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [dl, setDl] = useState<string | null>(null);

  const current = useMemo(() => (deal ? [...deal.versions].sort((a, b) => b.number - a.number)[0] ?? null : null), [deal]);
  const files = current?.files ?? [];
  const active = files.find((f) => f.id === selected) ?? files[0] ?? null;
  const unlocked = deal?.status === "paid" || deal?.status === "closed";
  const isClient = deal?.viewer === "client";
  const revisionsLeft = deal ? deal.revisions_included - deal.revisions_used : 0;
  const canAct = isClient && deal && (deal.status === "in_review" || deal.status === "revision_requested") && !!current;
  const revisionRounds = useMemo(() => {
    const map = new Map<number, Deal["messages"]>();
    for (const m of deal?.messages ?? []) if (m.kind === "revision" || m.kind === "reply") {
      const r = m.round ?? 0;
      map.set(r, [...(map.get(r) ?? []), m]);
    }
    return [...map.entries()].filter(([r]) => r > 0).sort((a, b) => b[0] - a[0]);
  }, [deal]);

  async function download(fileId: string) {
    setDl(fileId);
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/deal-files/${fileId}`, { method: "POST" });
      startDownload(r.url, r.fileName);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setDl(null);
    }
  }

  if (error && !deal) {
    return (
      <AppShell hideNav>
        <div className="mt-16 text-center">
          <Lock className="mx-auto size-10 text-white/30" />
          <p className="mt-4 font-display text-xl font-semibold">{error.code === "wrong_client" || error.code === "forbidden" ? d("cl.wrongClient") : d("common.error")}</p>
          <p className="mx-auto mt-2 max-w-xs text-sm text-[#92929f]">{error.message}</p>
        </div>
      </AppShell>
    );
  }
  if (!deal) {
    return (
      <AppShell hideNav>
        <div className="mt-4 space-y-3"><Skeleton className="h-24 rounded-[24px]" /><Skeleton className="h-80 rounded-[24px]" /><Skeleton className="h-20 rounded-[20px]" /></div>
      </AppShell>
    );
  }

  return (
    <AppShell hideNav>
      {deal.viewer === "freelancer" && (
        <Link href={`/deals/${deal.id}`} className="mt-2 flex items-center gap-2 rounded-2xl border border-violet-400/20 bg-violet-500/[0.08] px-3.5 py-2.5 text-xs text-violet-100">
          <Eye className="size-3.5" /> {d("cl.viewingAsFreelancer")}
        </Link>
      )}

      {/* Presentation header */}
      <motion.header initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }} className="mt-6 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] py-1 pl-1 pr-3">
          <Avatar person={deal.freelancer} size={26} />
          <span className="text-xs text-[#92929f]">{d("cl.from")}</span>
          <span className="flex items-center gap-1 text-xs font-medium">{deal.freelancer?.name}{deal.freelancer?.is_verified && <BadgeCheck className="size-3.5 text-sky-300" />}</span>
        </div>
        <h1 className="mx-auto mt-5 max-w-sm font-display text-[34px] font-semibold leading-[1.02] tracking-[-0.03em]">{deal.title}</h1>
        {deal.description && <p className="mx-auto mt-3 max-w-sm whitespace-pre-line text-sm leading-relaxed text-white/60">{deal.description}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
          {current && <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5">{d("cl.version", { n: current.number })} <span className="text-[#92929f]">{d("cl.of", { n: deal.versions.length })}</span></span>}
          <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5">{d("cl.freeRevisions")}: <b className="font-semibold">{Math.max(0, revisionsLeft)}</b></span>
          {unlocked && <span className="flex items-center gap-1 rounded-full bg-emerald-400/10 px-3 py-1.5 text-emerald-200"><Check className="size-3" />{d("cl.unlocked")}</span>}
        </div>
      </motion.header>

      {/* States */}
      {!current && <StateCard icon={<Hourglass className="size-5 text-violet-300" />} title={d("cl.preparing")} text={d("cl.preparingText")} />}
      {deal.status === "revision_requested" && isClient && <StateCard tone="warn" icon={<Pencil className="size-5 text-amber-300" />} title={d("cl.waitingNext")} text={d("cl.waitingNextText")} />}
      {deal.status === "cancelled" && <StateCard tone="danger" icon={<XCircle className="size-5 text-red-300" />} title={d("cl.cancelled")} />}

      {/* Stage */}
      {active && (
        <motion.section initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.15, duration: 0.5 }} className="mt-6">
          <AnimatePresence mode="wait">
            <motion.div key={active.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <MediaStage file={active} locked={!unlocked} className="shadow-[0_40px_80px_-30px_color-mix(in_srgb,var(--a1)_35%,transparent)]" />
            </motion.div>
          </AnimatePresence>
          {files.length > 1 && (
            <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
              {files.map((f) => <FileThumb key={f.id} file={f} active={f.id === active.id} locked={!unlocked} onClick={() => { haptic.select(); setSelected(f.id); }} />)}
            </div>
          )}
        </motion.section>
      )}

      {/* Gallery / downloads */}
      {files.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 px-0.5 font-display text-[17px] font-semibold">{unlocked ? d("cl.downloadAll") : d("cl.gallery")}</h2>
          <div className="card-solid divide-y divide-white/[0.05] rounded-[20px] px-4">
            {files.map((f) =>
              unlocked && isClient ? (
                <FileRow key={f.id} file={f} busy={dl === f.id} onDownload={() => download(f.id)} />
              ) : (
                <button key={f.id} type="button" onClick={() => setSelected(f.id)} className="block w-full text-left">
                  <FileRow file={f} />
                </button>
              ),
            )}
          </div>
          {current?.note && (
            <div className="mt-3 flex gap-3 rounded-[18px] bg-white/[0.03] p-3.5">
              <Avatar person={deal.freelancer} size={28} />
              <p className="text-sm text-white/75">{current.note}</p>
            </div>
          )}
        </section>
      )}

      {/* Price */}
      <section className="card-solid mt-6 flex items-center justify-between rounded-[22px] p-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#92929f]">{d("cl.price")}</p>
          <Money stars={deal.price_stars} size="lg" sub="usd" className="mt-1.5" />
        </div>
        {unlocked ? <span className="flex items-center gap-1.5 text-sm text-emerald-300"><ShieldCheck className="size-4" />{d("st.paid")}</span> : <Lock className="size-5 text-white/25" />}
      </section>

      {/* Revision history */}
      {revisionRounds.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 px-0.5 font-display text-[17px] font-semibold">{d("cl.history")}</h2>
          <ol className="space-y-3">
            {revisionRounds.map(([round, msgs]) => (
              <li key={round} className="card-solid rounded-[20px] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-200/80">{d("act.round", { n: round })} · {ago(msgs[0].created_at)}</p>
                <ul className="mt-2 space-y-2">
                  {msgs.map((m) => {
                    const file = deal.versions.flatMap((v) => v.files).find((f) => f.id === m.file_id);
                    return (
                      <li key={m.id} className={clsx("text-sm", m.author_role === "freelancer" ? "border-l-2 border-violet-400/50 pl-3 text-white/80" : "text-white/85")}>
                        {m.author_role === "freelancer" && <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-violet-300/80">{deal.freelancer?.name}</span>}
                        {file && <span className="mr-1.5 rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-white/60">{file.name}</span>}
                        {m.body}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      )}

      <p className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-white/30"><Sparkles className="size-3" /> TON FILE · {ago(deal.last_activity_at)}</p>
      {canAct && <div className="h-28" aria-hidden />}

      {/* Actions */}
      {canAct && (
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 bg-[linear-gradient(to_top,#09090d_65%,transparent)] px-4 pt-8">
          <div className="mx-auto grid max-w-lg grid-cols-[1fr_1.25fr] gap-2">
            <Button
              size="lg"
              variant="secondary"
              className="whitespace-nowrap px-3"
              disabled={deal.status !== "in_review" || revisionsLeft <= 0}
              icon={<Pencil className="size-4" />}
              onClick={() => (revisionsLeft <= 0 ? toast(d("cl.noRevisionsLeft")) : setRevOpen(true))}
            >
              {d("cl.requestRevisions")}
            </Button>
            <Button size="lg" className="whitespace-nowrap px-3" icon={<Check className="size-4" />} onClick={() => setPayOpen(true)}>{d("cl.approvePay")}</Button>
          </div>
          {deal.status === "in_review" && revisionsLeft <= 0 && <p className="mx-auto mt-2 max-w-lg text-center text-[11px] text-[#92929f]">{d("cl.noRevisionsLeft")}</p>}
        </div>
      )}

      {current && (
        <RevisionSheet
          deal={deal}
          files={files}
          open={revOpen}
          onClose={() => setRevOpen(false)}
          onDone={(dl, round) => {
            setDeal(dl);
            setRevOpen(false);
            toast(d("cl.revisionSent", { n: round }), "success");
          }}
        />
      )}
      {current && (
        <PaySheet
          deal={deal}
          versionNumber={current.number}
          open={payOpen}
          onClose={() => setPayOpen(false)}
          onPaid={() => undefined}
          reload={load}
        />
      )}
    </AppShell>
  );
}
