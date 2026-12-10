"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import { ArrowLeft, Copy, Link2, Minus, Plus, Send, Sparkles } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { Stars } from "@/components/ui/stars";
import { DropZone, UploadRow } from "@/components/deals/media";
import { useMoney } from "@/components/deals/money";
import { useSession } from "@/lib/client/session";
import { useCategoryName } from "@/lib/client/i18n";
import { useD } from "@/lib/client/i18n-deals";
import { api } from "@/lib/client/api";
import { copyText } from "@/lib/client/format";
import { haptic, shareLink } from "@/lib/client/telegram";
import { useDealUpload } from "@/lib/client/use-deal-upload";
import { ACCEPT_ATTR } from "@/lib/shared/file-types";
import type { Deal } from "@/lib/client/types";

type Currency = "USD" | "TON" | "XTR";
const STEPS = [1, 2, 3, 4] as const;

function StepHeader({ step, onBack }: { step: number; onBack: () => void }) {
  const d = useD();
  const names = [d("new.s1"), d("new.s2"), d("new.s3"), d("new.s4")];
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between">
        <button onClick={onBack} aria-label={d("new.back")} className="grid size-9 place-items-center rounded-full border border-white/[0.08] bg-white/[0.04]">
          <ArrowLeft className="size-4" />
        </button>
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#92929f]">{d("new.step", { n: step })}</p>
        <span className="size-9" />
      </div>
      <h1 className="mt-5 font-display text-[30px] font-semibold leading-tight tracking-[-0.02em]">{names[step - 1]}</h1>
      <div className="mt-4 grid grid-cols-4 gap-1.5">
        {STEPS.map((s) => (
          <div key={s} className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
            <motion.div className="h-full bg-[linear-gradient(90deg,var(--a1),var(--a2))]" initial={false} animate={{ width: s <= step ? "100%" : "0%" }} transition={{ duration: 0.45 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[] }) {
  return (
    <div className="grid rounded-2xl border border-white/[0.07] bg-white/[0.03] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => {
            haptic.select();
            onChange(o.value);
          }}
          className={clsx("relative h-10 rounded-xl text-sm font-medium transition", value === o.value ? "text-white" : "text-white/45")}
        >
          {value === o.value && <motion.span layoutId="seg" className="absolute inset-0 rounded-xl bg-white/[0.09]" transition={{ type: "spring", damping: 30, stiffness: 400 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export default function NewDealPage() {
  const d = useD();
  const router = useRouter();
  const toast = useToast();
  const catName = useCategoryName();
  const { config, me } = useSession();
  const m = useMoney();

  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [revisions, setRevisions] = useState(2);
  const [dealId, setDealId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ deal: Deal; delivered: boolean } | null>(null);

  const upload = useDealUpload(dealId, { label: me?.username ? `@${me.username}` : (me?.first_name ?? "TON FILE") });

  const amount = Number(price.replace(",", "."));
  const stars = useMemo(() => {
    if (!amount || amount <= 0) return 0;
    if (currency === "XTR") return Math.round(amount);
    const usd = currency === "USD" ? amount : amount * m.rates.tonUsd;
    return Math.max(1, Math.ceil(usd / m.rates.starUsd));
  }, [amount, currency, m.rates]);
  const feePct = (config?.commissionBps ?? 1000) / 100;
  const net = Math.floor(stars * (1 - feePct / 100));
  const minStars = config?.minPriceStars ?? 1;
  const maxStars = config?.maxPriceStars ?? 100000;

  const valid1 = title.trim().length > 0 && (client === "" || /^@?[A-Za-z0-9_]{4,32}$/.test(client.trim()));
  const valid2 = stars >= minStars && stars <= maxStars;

  const payload = () => ({
    title: title.trim(),
    description: description.trim() || null,
    clientUsername: client.trim() || null,
    categorySlug: category,
    price: amount,
    currency,
    revisions,
  });

  async function saveDeal() {
    setSaving(true);
    try {
      if (!dealId) {
        const r = await api<{ id: string; slug: string }>("/api/deals", { method: "POST", json: payload() });
        setDealId(r.id);
      } else {
        await api(`/api/deals/${dealId}`, { method: "PATCH", json: payload() });
      }
      setStep(3);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function finish() {
    if (!dealId) return;
    setSaving(true);
    try {
      const ready = upload.items.some((i) => i.stage === "ready");
      let deal: Deal;
      if (ready) {
        deal = (await api<{ deal: Deal }>(`/api/deals/${dealId}/actions`, { method: "POST", json: { action: "submit" } })).deal;
      } else {
        deal = (await api<{ deal: Deal }>(`/api/deals/${dealId}`)).deal;
      }
      haptic.success();
      setDone({ deal, delivered: ready });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  const back = () => (step === 1 || done ? router.back() : setStep(step - 1));

  if (done) {
    return (
      <AppShell hideNav>
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mt-10 text-center">
          <div className="relative mx-auto grid size-20 place-items-center">
            <span className="absolute inset-0 animate-pulse-ring rounded-full bg-violet-500/30" />
            <span className="relative grid size-20 place-items-center rounded-full bg-[linear-gradient(135deg,var(--a1),var(--a2))] shadow-[0_20px_50px_-15px_color-mix(in_srgb,var(--a1)_90%,transparent)]">
              <Link2 className="size-8 text-white" />
            </span>
          </div>
          <h1 className="mt-7 font-display text-[28px] font-semibold tracking-tight">{d("new.ready")}</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-[#92929f]">{d("new.readyText")}</p>
        </motion.div>
        <div className="gradient-border mt-7 rounded-[22px] bg-[#17171f] p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#92929f]">{done.deal.title}</p>
          <p className="mt-2 break-all font-mono text-[13px] text-white/85">{done.deal.share_url}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => (await copyText(done.deal.share_url)) && (haptic.success(), toast(d("ws.copied"), "success"))}>
              {d("ws.copy")}
            </Button>
            <Button icon={<Send className="size-4" />} onClick={() => shareLink(done.deal.share_url, done.deal.title)}>
              {d("ws.share")}
            </Button>
          </div>
        </div>
        <Link href={`/deals/${done.deal.id}`} className="mt-3 block">
          <Button variant="ghost" className="w-full">{d("new.openWorkspace")}</Button>
        </Link>
      </AppShell>
    );
  }

  return (
    <AppShell hideNav>
      <StepHeader step={step} onBack={back} />
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="mt-6 space-y-5">
          {step === 1 && (
            <>
              <Field label={d("new.projectTitle")}>
                <Input autoFocus value={title} maxLength={100} placeholder={d("new.projectTitlePh")} onChange={(e) => setTitle(e.target.value)} />
              </Field>
              <Field label={d("new.client")} hint={d("new.clientHint")}>
                <Input value={client} placeholder={d("new.clientPh")} autoCapitalize="none" autoCorrect="off" onChange={(e) => setClient(e.target.value.replace(/\s/g, ""))} />
              </Field>
              <Field label={d("new.description")}>
                <Textarea value={description} maxLength={4000} rows={4} placeholder={d("new.descriptionPh")} onChange={(e) => setDescription(e.target.value)} />
              </Field>
              <div>
                <p className="mb-2 text-[13px] font-medium text-white/60">{d("new.category")}</p>
                <div className="flex flex-wrap gap-2">
                  {(config?.categories ?? []).map((c) => (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => {
                        haptic.select();
                        setCategory(category === c.slug ? null : c.slug);
                      }}
                      className={clsx(
                        "rounded-full border px-3.5 py-1.5 text-sm transition",
                        category === c.slug ? "border-violet-400/60 bg-violet-500/15 text-white" : "border-white/[0.08] bg-white/[0.03] text-white/60",
                      )}
                    >
                      {catName(c)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="card-solid rounded-[22px] p-4">
                <Segmented
                  value={currency}
                  onChange={setCurrency}
                  options={[
                    { value: "USD", label: "USD" },
                    { value: "TON", label: "TON" },
                    { value: "XTR", label: <span className="inline-flex items-center gap-1">Stars</span> },
                  ]}
                />
                <div className="mt-5 flex items-baseline gap-2">
                  <span className="font-display text-2xl text-white/35">{currency === "USD" ? "$" : currency === "TON" ? "TON" : "⭐"}</span>
                  <input
                    autoFocus
                    inputMode="decimal"
                    value={price}
                    placeholder="0"
                    onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))}
                    className="w-full bg-transparent font-display text-[48px] font-semibold leading-none tracking-tight outline-none placeholder:text-white/15"
                  />
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/[0.06] pt-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.12em] text-[#92929f]">{d("new.clientPays")}</p>
                    <Stars n={stars} className="mt-1 font-display text-xl font-semibold" />
                    <p className="text-[11px] text-[#92929f]">≈ {m.starsUsd(stars)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.12em] text-[#92929f]">{d("new.youReceive")}</p>
                    <p className="mt-1 font-display text-xl font-semibold">{m.fmtTon(m.ton(net))} <span className="text-sm text-white/50">TON</span></p>
                    <p className="text-[11px] text-[#92929f]">{m.starsUsd(net)} · {d("new.afterFee", { fee: feePct })}</p>
                  </div>
                </div>
                {stars > 0 && !valid2 && <p className="mt-3 text-xs text-amber-300">{minStars}–{maxStars} ⭐</p>}
              </div>
              <p className="px-1 text-[11px] text-[#92929f]">{d("new.rateNote", { rate: m.rates.starUsd, ton: m.rates.tonUsd.toFixed(2) })}</p>

              <div className="card-solid flex items-center justify-between rounded-[22px] p-4">
                <div className="pr-4">
                  <p className="text-sm font-medium">{d("new.revisions")}</p>
                  <p className="mt-0.5 text-xs text-[#92929f]">{d("new.revisionsHint")}</p>
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" aria-label="−" onClick={() => setRevisions(Math.max(0, revisions - 1))} className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.04]"><Minus className="size-4" /></button>
                  <motion.span key={revisions} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-6 text-center font-display text-xl font-semibold tabular">{revisions}</motion.span>
                  <button type="button" aria-label="+" onClick={() => setRevisions(Math.min(10, revisions + 1))} className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.04]"><Plus className="size-4" /></button>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <p className="-mt-2 text-sm text-[#92929f]">{d("new.uploadHint", { mb: config?.maxFileSizeMb ?? 50 })}</p>
              <DropZone accept={ACCEPT_ATTR} onFiles={(f) => upload.add(f)} title={d("new.dropzone")} sub={d("new.dropzoneSub")} />
              {upload.items.length > 0 && (
                <div className="card-solid divide-y divide-white/[0.05] rounded-[20px] px-4">
                  <AnimatePresence initial={false}>
                    {upload.items.map((it) => <UploadRow key={it.key} item={it} onDismiss={() => upload.dismiss(it.key)} />)}
                  </AnimatePresence>
                </div>
              )}
            </>
          )}

          {step === 4 && (
            <div className="gradient-border relative overflow-hidden rounded-[24px] bg-[linear-gradient(160deg,color-mix(in_srgb,var(--a1)_14%,transparent),rgba(23,23,31,0.95)_50%)] p-5">
              <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-violet-500/20 blur-3xl" />
              <p className="relative text-[11px] font-medium uppercase tracking-[0.16em] text-[#92929f]">{d("new.summary")}</p>
              <p className="relative mt-2 font-display text-2xl font-semibold leading-tight">{title}</p>
              {description && <p className="relative mt-2 line-clamp-3 text-sm text-white/60">{description}</p>}
              <dl className="relative mt-5 space-y-3 text-sm">
                <div className="flex justify-between"><dt className="text-[#92929f]">{d("ws.client")}</dt><dd>{client ? `@${client.replace(/^@/, "")}` : d("deals.noClient")}</dd></div>
                <div className="flex justify-between"><dt className="text-[#92929f]">{d("ws.revisions")}</dt><dd>{revisions}</dd></div>
                <div className="flex justify-between"><dt className="text-[#92929f]">{d("new.files")}</dt><dd>{upload.items.filter((i) => i.stage === "ready").length || d("new.noFiles")}</dd></div>
                <div className="flex items-end justify-between border-t border-white/[0.07] pt-3">
                  <dt className="text-[#92929f]">{d("pay.total")}</dt>
                  <dd className="text-right">
                    <Stars n={stars} className="font-display text-2xl font-semibold" />
                    <p className="text-[11px] text-[#92929f]">≈ {m.starsUsd(stars)} · {m.fmtTon(m.ton(stars))} TON</p>
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 bg-[linear-gradient(to_top,#09090d_60%,transparent)] px-4 pt-6">
        <div className="mx-auto max-w-lg">
          {step === 1 && <Button size="lg" className="w-full" disabled={!valid1} onClick={() => setStep(2)}>{d("new.next")}</Button>}
          {step === 2 && <Button size="lg" className="w-full" disabled={!valid2} loading={saving} onClick={saveDeal}>{d("new.next")}</Button>}
          {step === 3 && (
            <div className="space-y-2">
              <Button size="lg" className="w-full" disabled={upload.busy} onClick={() => setStep(4)}>{d("new.next")}</Button>
              {!upload.items.length && <Button variant="ghost" className="w-full" onClick={() => setStep(4)}>{d("new.skipUpload")}</Button>}
            </div>
          )}
          {step === 4 && (
            <Button size="lg" className="w-full" loading={saving} icon={<Sparkles className="size-4" />} onClick={finish}>
              {d("new.generate")}
            </Button>
          )}
        </div>
      </div>
      <div className="h-24" aria-hidden />
    </AppShell>
  );
}
