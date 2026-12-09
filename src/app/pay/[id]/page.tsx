"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { useTonConnectUI, useTonWallet } from "@tonconnect/ui-react";
import { Check, Loader2, Download, RefreshCw, Clock, AlertTriangle, ExternalLink, XCircle } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { Ton } from "@/components/ui/ton";
import { FileIcon } from "@/components/ui/file-icon";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { api } from "@/lib/client/api";
import { haptic } from "@/lib/client/telegram";
import { explorerTx } from "@/lib/client/format";
import type { Purchase, TonTransactionRequest } from "@/lib/client/types";

interface Detail {
  purchase: Purchase;
  file: { id: string; slug: string; title: string; extension: string } | null;
  legs: { leg: string; amount_nano: string; confirmed: boolean }[];
  transactions: { leg: string; tx_hash: string }[];
  transaction: TonTransactionRequest | null;
}

const LEG_LABEL: Record<string, string> = { seller: "Creator payment", platform: "Platform fee", referrer: "Referral reward" };
const POLL_MS = 4000;
const POLL_WINDOW_MS = 6 * 60 * 1000;

export default function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sent = useSearchParams().get("sent") === "1";
  const toast = useToast();
  const { status: sessionStatus, config } = useSession();
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const [d, setD] = useState<Detail | null>(null);
  const [checking, setChecking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [pollUntil, setPollUntil] = useState(() => (sent ? Date.now() + POLL_WINDOW_MS : 0));
  const celebrated = useRef(false);

  const load = useCallback(async () => setD(await api<Detail>(`/api/purchases/${id}`)), [id]);

  const verify = useCallback(async () => {
    setChecking(true);
    try {
      await api(`/api/purchases/${id}/verify`, { method: "POST" });
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setChecking(false);
    }
  }, [id, load, toast]);

  useEffect(() => {
    if (sessionStatus === "ready") load().catch((e) => toast((e as Error).message, "error"));
  }, [sessionStatus, load, toast]);

  const st = d?.purchase.status;
  const open = st === "pending" || st === "partial" || st === "expired";

  // poll the server (which polls the chain) while we expect a payment
  useEffect(() => {
    if (!d || !open || Date.now() > pollUntil) return;
    const t = setInterval(() => {
      if (Date.now() > pollUntil) return clearInterval(t);
      verify();
    }, POLL_MS);
    verify();
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.purchase.id, open, pollUntil]);

  useEffect(() => {
    if (st === "paid" && !celebrated.current) {
      celebrated.current = true;
      haptic.success();
    }
  }, [st]);

  async function payAgain() {
    if (!d?.transaction) return;
    if (!wallet) return tonConnectUI.openModal();
    setPaying(true);
    try {
      await tonConnectUI.sendTransaction(d.transaction);
      setPollUntil(Date.now() + POLL_WINDOW_MS);
    } catch {
      toast("Payment was not sent", "error");
    } finally {
      setPaying(false);
    }
  }

  const polling = open && Date.now() < pollUntil;

  return (
    <AppShell hideNav>
      {!d ? (
        <div className="mt-6 space-y-3"><Skeleton className="h-64" /><Skeleton className="h-32" /></div>
      ) : (
        <>
          <Card glow className="relative mt-4 overflow-hidden px-6 py-10 text-center">
            <div className="pointer-events-none absolute left-1/2 top-0 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/25 blur-3xl" />
            <AnimatePresence mode="wait">
              {st === "paid" ? (
                <motion.div key="paid" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} className="relative mx-auto grid size-20 place-items-center rounded-full bg-emerald-400/15">
                  <span className="absolute inset-0 animate-pulse-ring rounded-full bg-emerald-400/20" />
                  <Check className="size-9 text-emerald-300" strokeWidth={2.5} />
                </motion.div>
              ) : st === "failed" ? (
                <motion.div key="failed" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative mx-auto grid size-20 place-items-center rounded-full bg-red-400/10">
                  <XCircle className="size-9 text-red-300" />
                </motion.div>
              ) : (
                <motion.div key="wait" className="relative mx-auto grid size-20 place-items-center rounded-full bg-violet-500/10">
                  {polling && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-violet-500/25" />}
                  {polling ? <Loader2 className="size-8 animate-spin text-violet-300" /> : <Clock className="size-8 text-violet-300" />}
                </motion.div>
              )}
            </AnimatePresence>

            <h1 className="font-display relative mt-6 text-2xl font-semibold">
              {st === "paid" && "Payment confirmed"}
              {st === "failed" && "Payment needs review"}
              {st === "partial" && "Payment partly received"}
              {(st === "pending" || st === "expired") && (polling ? "Confirming on TON…" : "Waiting for payment")}
            </h1>
            <p className="relative mx-auto mt-2 max-w-xs text-sm text-white/50">
              {st === "paid" && "Your file is unlocked. It's saved in your library forever."}
              {st === "failed" && "We received funds but couldn't apply them (you may already own this file). Contact support with the reference below."}
              {st === "partial" && "Some parts of the transfer arrived, the rest is still pending. We keep checking automatically."}
              {(st === "pending" || st === "expired") &&
                (polling ? "We're checking the blockchain for your transfer. This usually takes 5–20 seconds." : "Send the payment from your wallet to unlock the file.")}
            </p>

            <div className="relative mt-6"><Ton nano={d.purchase.price_nano} className="font-display text-3xl font-semibold" /></div>
          </Card>

          {d.file && (
            <Card className="mt-3 flex items-center gap-3 p-4">
              <FileIcon ext={d.file.extension} size="sm" />
              <p className="flex-1 truncate text-sm font-medium">{d.file.title}</p>
            </Card>
          )}

          <Card className="mt-3 divide-y divide-white/[0.05]">
            {d.legs.map((l) => {
              const tx = d.transactions.find((t) => t.leg === l.leg);
              return (
                <div key={l.leg} className="flex items-center gap-3 p-4 text-sm">
                  <div className={`grid size-6 place-items-center rounded-full ${l.confirmed ? "bg-emerald-400/15" : "bg-white/[0.05]"}`}>
                    {l.confirmed ? <Check className="size-3.5 text-emerald-300" /> : polling ? <Loader2 className="size-3.5 animate-spin text-white/40" /> : <span className="size-1.5 rounded-full bg-white/30" />}
                  </div>
                  <span className="flex-1 text-white/70">{LEG_LABEL[l.leg] ?? l.leg}</span>
                  <Ton nano={l.amount_nano} glyph={false} className="text-white/80" />
                  {tx && config && (
                    <a href={explorerTx(tx.tx_hash, config.network)} target="_blank" rel="noreferrer" className="text-white/30">
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
              );
            })}
            <div className="flex items-center justify-between p-4 text-xs text-white/40">
              <span>Reference</span>
              <code className="font-mono text-white/60">{d.purchase.reference}</code>
            </div>
          </Card>

          <div className="mt-6 space-y-2">
            {st === "paid" && d.file && (
              <Link href={`/download/${d.file.id}`}><Button size="lg" className="w-full" icon={<Download className="size-4" />}>Download file</Button></Link>
            )}
            {st === "pending" && d.transaction && !polling && (
              <Button size="lg" className="w-full" loading={paying} onClick={payAgain}>{wallet ? "Pay with wallet" : "Connect wallet"}</Button>
            )}
            {open && (
              <Button variant="secondary" className="w-full" loading={checking} icon={<RefreshCw className="size-4" />} onClick={() => { setPollUntil(Date.now() + POLL_WINDOW_MS); verify(); }}>
                I've paid — check again
              </Button>
            )}
            {st === "expired" && !d.transaction && (
              <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-white/40">
                <AlertTriangle className="size-3.5" /> This payment request expired.
                {d.file && <Link href={`/f/${d.file.slug}`} className="text-violet-300">Start a new one</Link>}
              </p>
            )}
          </div>
        </>
      )}
    </AppShell>
  );
}
