"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { clsx } from "clsx";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Clock3, Copy, Hourglass, Landmark, PencilLine, Unplug, Wallet as WalletIcon } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Field, Input, Skeleton } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { Stars } from "@/components/ui/stars";
import { StatTile } from "@/components/deals/bits";
import { useMoney } from "@/components/deals/money";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { useLocale } from "@/lib/client/i18n";
import { useAgo, useD } from "@/lib/client/i18n-deals";
import { api } from "@/lib/client/api";
import { copyText, shortAddress } from "@/lib/client/format";
import { confirmDialog, haptic } from "@/lib/client/telegram";
import { isTonAddress } from "@/lib/shared/ton-address";
import { miniAppLink } from "@/lib/shared/links";

const TonConnectBlock = dynamic(() => import("@/components/deals/ton-connect"), { ssr: false, loading: () => <Skeleton className="h-12 rounded-2xl" /> });

interface WalletData {
  balance: { pending: number; available: number; settled: number; lifetime: number; reserved: number };
  holdDays: number;
  minPayoutStars: number;
  rates: { starUsd: number; tonUsd: number; tonLive: boolean };
  wallet: { address: string; source: string; wallet_app: string | null; connected_at: string } | null;
  entries: { id: string; type: string; amount_stars: number; created_at: string; available_at: string; pending: boolean; title: string | null; deal_id: string | null }[];
  payouts: { id: string; amount_stars: number; ton_address: string; status: string; created_at: string; processed_at: string | null; reference: string | null }[];
}

export default function WalletPage() {
  const d = useD();
  const ago = useAgo();
  const toast = useToast();
  const m = useMoney();
  const { locale } = useLocale();
  const { config } = useSession();
  const { data, loading, reload } = useApi<WalletData>("/api/wallet");
  const [tab, setTab] = useState<"history" | "payouts">("history");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const saveAddress = useCallback(
    async (addr: string, source: "tonconnect" | "manual", app: string | null = null) => {
      setBusy("addr");
      try {
        await api("/api/wallet/address", { method: "PUT", json: { address: addr, source, walletApp: app ?? undefined } });
        haptic.success();
        toast(d("w.connected"), "success");
        setManualOpen(false);
        reload();
      } catch (e) {
        toast((e as Error).message, "error");
      } finally {
        setBusy(null);
      }
    },
    [d, toast, reload],
  );

  async function disconnect() {
    if (!(await confirmDialog(d("w.disconnect") + "?"))) return;
    try {
      await api("/api/wallet/address", { method: "DELETE" });
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function withdraw() {
    setBusy("withdraw");
    try {
      await api("/api/wallet/withdraw", { method: "POST", json: { amount: Number(amount) } });
      haptic.success();
      toast(d("w.requested"), "success");
      setWithdrawOpen(false);
      setTab("payouts");
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  if (loading || !data)
    return (
      <AppShell>
        <div className="mt-4 space-y-3">
          <Skeleton className="h-56 rounded-[26px]" />
          <div className="grid grid-cols-2 gap-2.5">
            <Skeleton className="h-24 rounded-[20px]" />
            <Skeleton className="h-24 rounded-[20px]" />
          </div>
          <Skeleton className="h-40 rounded-[20px]" />
        </div>
      </AppShell>
    );

  const withdrawable = Math.max(0, data.balance.available - data.balance.reserved);
  const returnUrl = config?.botUsername ? miniAppLink(config.botUsername, config.appShortName) : null;
  const amt = Number(amount) || 0;

  return (
    <AppShell>
      {/* Balance */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="live-border relative mt-3 overflow-hidden rounded-[28px] border border-white/[0.08] bg-[linear-gradient(140deg,color-mix(in_srgb,var(--a1)_22%,#12121a)_0%,#12121a_45%,color-mix(in_srgb,var(--a2)_14%,#12121a)_100%)] p-6"
      >
        <div className="pointer-events-none absolute -left-16 -top-20 size-64 rounded-full bg-violet-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-10 size-56 rounded-full bg-sky-400/15 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:18px_18px]" />
        <div className="relative flex items-center justify-between">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/55">{d("w.available")}</p>
          <span
            title={data.rates.tonLive ? d("w.rateLive") : d("w.rateFallback")}
            className={clsx("flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px]", data.rates.tonLive ? "bg-emerald-400/10 text-emerald-200" : "bg-white/[0.06] text-white/50")}
          >
            <span className={clsx("size-1.5 rounded-full", data.rates.tonLive ? "bg-emerald-400" : "bg-white/40")} />
            TON ${data.rates.tonUsd.toFixed(2)}
          </span>
        </div>
        <motion.div key={withdrawable} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="relative mt-3">
          <Stars animate n={withdrawable} className="font-display text-[44px] font-semibold leading-none tracking-[-0.03em]" />
          <p className="mt-2 text-sm text-white/60">
            ≈ {m.fmtTon(m.ton(withdrawable))} TON · {m.starsUsd(withdrawable)}
          </p>
        </motion.div>
        <div className="relative mt-6 grid grid-cols-2 gap-2">
          <Button
            className="whitespace-nowrap px-3"
            disabled={!data.wallet || withdrawable < data.minPayoutStars}
            icon={<ArrowUpRight className="size-4" />}
            onClick={() => {
              setAmount(String(withdrawable));
              setWithdrawOpen(true);
            }}
          >
            {d("w.withdraw")}
          </Button>
          <Link href="/deals">
            <Button variant="secondary" className="w-full whitespace-nowrap px-3" icon={<ArrowDownLeft className="size-4" />}>
              {d("nav.deals")}
            </Button>
          </Link>
        </div>
        {data.wallet && withdrawable < data.minPayoutStars && <p className="relative mt-3 text-center text-[11px] text-white/45">{d("w.min", { n: data.minPayoutStars })}</p>}
      </motion.section>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <StatTile label={d("w.total")} value={<Stars animate n={data.balance.lifetime} className="font-display text-xl font-semibold" />} sub={`≈ ${m.starsUsd(data.balance.lifetime)}`} />
        <StatTile
          label={d("w.pending")}
          icon={<Hourglass className="size-4" />}
          value={<Stars animate n={data.balance.pending} className="font-display text-xl font-semibold" />}
          sub={d("w.pendingHint", { days: data.holdDays })}
        />
      </div>
      {data.balance.reserved > 0 && (
        <div className="panel mt-2.5 flex items-center justify-between rounded-[18px] px-4 py-3 text-sm">
          <span className="flex items-center gap-2 text-[#92929f]">
            <Clock3 className="size-4" />
            {d("w.reserved")}
          </span>
          <Stars n={data.balance.reserved} />
        </div>
      )}

      {/* TON wallet */}
      <section className="card-solid mt-6 rounded-[22px] p-4">
        <div className="flex items-center gap-3">
          <span className={clsx("grid size-11 place-items-center rounded-2xl", data.wallet ? "bg-[linear-gradient(135deg,var(--a2),var(--a1))]" : "bg-white/[0.05]")}>
            <WalletIcon className={clsx("size-5", data.wallet ? "text-white" : "text-white/40")} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{d("w.wallet")}</p>
            <p className={clsx("text-xs", data.wallet ? "text-emerald-300" : "text-[#92929f]")}>
              {data.wallet ? `${d("w.connected")}${data.wallet.wallet_app ? ` · ${data.wallet.wallet_app}` : ""}` : d("w.notConnected")}
            </p>
          </div>
          {data.wallet && (
            <button onClick={disconnect} aria-label={d("w.disconnect")} className="grid size-9 place-items-center rounded-full text-white/40 hover:bg-white/5">
              <Unplug className="size-4" />
            </button>
          )}
        </div>
        {data.wallet ? (
          <button
            onClick={async () => {
              if (await copyText(data.wallet!.address)) toast(d("ws.copied"), "success");
            }}
            className="mt-3 flex w-full items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2.5 font-mono text-xs text-white/75"
          >
            {shortAddress(data.wallet.address, 8)}
            <Copy className="size-3.5 text-white/40" />
          </button>
        ) : (
          <div className="mt-4 space-y-2">
            <TonConnectBlock label={d("w.connectTg")} locale={locale === "ru" ? "ru" : "en"} returnUrl={returnUrl} onAddress={(a, app) => saveAddress(a, "tonconnect", app)} />
            <Button variant="ghost" className="w-full" icon={<PencilLine className="size-4" />} onClick={() => setManualOpen(true)}>
              {d("w.manual")}
            </Button>
          </div>
        )}
      </section>

      {/* History */}
      <div className="mt-6">
        <Tabs
          id="wallet"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "history", label: d("w.history") },
            { value: "payouts", label: d("w.payouts"), count: data.payouts.length },
          ]}
        />
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="card-solid divide-y divide-white/[0.05] overflow-hidden rounded-[20px]"
          >
            {tab === "history" &&
              (data.entries.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-[#92929f]">{d("w.noHistory")}</p>
              ) : (
                data.entries.map((e) => {
                  const typeLabel = d(`w.type.${e.type}` as "w.type.sale");
                  const row = (
                    <>
                      <span className={clsx("grid size-9 place-items-center rounded-full", e.amount_stars >= 0 ? "bg-emerald-400/10 text-emerald-300" : "bg-white/[0.05] text-white/60")}>
                        {e.type === "settlement" ? <Landmark className="size-4" /> : e.amount_stars >= 0 ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{e.title ?? typeLabel}</p>
                        <p className="text-[11px] text-[#92929f]">
                          {typeLabel} · {ago(e.created_at)}
                          {e.pending ? ` · ${d("w.pending").toLowerCase()}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <Stars n={e.amount_stars} signed className={clsx("text-sm font-medium", e.amount_stars >= 0 ? "text-emerald-300" : "text-white/70")} />
                        <p className="text-[10px] text-[#92929f]">≈ {m.starsUsd(Math.abs(e.amount_stars))}</p>
                      </div>
                    </>
                  );
                  return e.deal_id ? (
                    <Link key={e.id} href={`/deals/${e.deal_id}`} className="flex items-center gap-3 px-4 py-3">
                      {row}
                    </Link>
                  ) : (
                    <div key={e.id} className="flex items-center gap-3 px-4 py-3">
                      {row}
                    </div>
                  );
                })
              ))}
            {tab === "payouts" &&
              (data.payouts.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-[#92929f]">{d("w.noPayouts")}</p>
              ) : (
                data.payouts.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <span
                      className={clsx(
                        "grid size-9 place-items-center rounded-full",
                        p.status === "paid" ? "bg-emerald-400/10 text-emerald-300" : p.status === "requested" ? "bg-sky-400/10 text-sky-300" : "bg-red-400/10 text-red-300",
                      )}
                    >
                      {p.status === "paid" ? <CheckCircle2 className="size-4" /> : <Clock3 className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">{d(`w.ps.${p.status}` as "w.ps.paid")}</p>
                      <p className="truncate font-mono text-[11px] text-[#92929f]">
                        {shortAddress(p.ton_address, 6)} · {ago(p.created_at)}
                      </p>
                    </div>
                    <Stars n={p.amount_stars} className="text-sm" />
                  </div>
                ))
              ))}
          </motion.div>
        </AnimatePresence>
      </div>

      <Sheet open={withdrawOpen} onClose={() => setWithdrawOpen(false)} title={d("w.withdrawTitle")}>
        <div className="space-y-4">
          <div className="card-solid rounded-[20px] p-4">
            <div className="flex items-center justify-between">
              <p className="text-[13px] text-white/60">{d("w.amount")}</p>
              <button className="text-xs text-violet-300" onClick={() => setAmount(String(withdrawable))}>
                {d("w.max")}
              </button>
            </div>
            <input
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
              className="tabular mt-2 w-full bg-transparent font-display text-[40px] font-semibold leading-none tracking-tight outline-none"
            />
            <p className="mt-2 text-xs text-[#92929f]">{d("w.estimate", { ton: m.fmtTon(m.ton(amt)), usd: m.starsUsd(amt) })}</p>
          </div>
          {data.wallet && <p className="break-all rounded-xl bg-white/[0.04] p-3 font-mono text-[11px] text-white/60">→ {data.wallet.address}</p>}
          <p className="text-xs leading-relaxed text-[#92929f]">
            {d("w.withdrawHint")} {d("w.min", { n: data.minPayoutStars })}.
          </p>
          <Button size="lg" className="w-full" loading={busy === "withdraw"} disabled={amt < data.minPayoutStars || amt > withdrawable} onClick={withdraw}>
            {d("w.requestPayout")}
          </Button>
        </div>
      </Sheet>

      <Sheet open={manualOpen} onClose={() => setManualOpen(false)} title={d("w.manual")}>
        <div className="space-y-4">
          <Field label={d("w.wallet")}>
            <Input
              value={address}
              placeholder={d("w.addressPh")}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setAddress(e.target.value.trim())}
              className="font-mono text-sm"
            />
          </Field>
          <Button className="w-full" disabled={!isTonAddress(address)} loading={busy === "addr"} onClick={() => saveAddress(address, "manual")}>
            {d("w.saveAddress")}
          </Button>
        </div>
      </Sheet>
    </AppShell>
  );
}
