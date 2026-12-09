"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "motion/react";
import { useTonConnectUI, useTonWallet, CHAIN } from "@tonconnect/ui-react";
import { ShieldCheck, Download, Settings2, Lock, Zap, Send, AlertTriangle, Clock } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Ton } from "@/components/ui/ton";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { api, ApiError } from "@/lib/client/api";
import { haptic } from "@/lib/client/telegram";
import { shortAddress, timeAgo } from "@/lib/client/format";
import { formatBytes } from "@/lib/shared/ton-amount";
import { toUserFriendlyAddress } from "@tonconnect/ui-react";
import type { Purchase, TonTransactionRequest } from "@/lib/client/types";

interface PublicFile {
  file: { id: string; slug: string; title: string; description: string | null; extension: string; size_bytes: number; price_nano: string; status: string; sales_count: number; created_at: string };
  seller: { name: string; username: string | null; photo_url: string | null } | null;
  viewer: { authenticated: boolean; isOwner: boolean; owned: boolean; openPurchase: Purchase | null };
  purchasable: boolean;
  sellerHasWallet: boolean;
}

export default function PublicFilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const toast = useToast();
  const { status, config } = useSession();
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const [data, setData] = useState<PublicFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wantsToBuy = useRef(false);

  useEffect(() => {
    if (status === "loading") return;
    api<PublicFile>(`/api/public/files/${slug}`)
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [slug, status]);

  const expectedChain = config?.network === "mainnet" ? CHAIN.MAINNET : CHAIN.TESTNET;
  const wrongNetwork = !!wallet && !!config && wallet.account.chain !== expectedChain;

  const pay = useCallback(async () => {
    if (!wallet) return;
    setBusy(true);
    let purchaseId: string | null = null;
    try {
      const r = await api<{ purchase: Purchase; transaction: TonTransactionRequest }>("/api/purchases", {
        method: "POST",
        json: { slug, buyerWallet: wallet.account.address },
      });
      purchaseId = r.purchase.id;
      // The wallet's answer is NOT proof of payment — the next screen verifies on-chain.
      await tonConnectUI.sendTransaction(r.transaction);
      haptic.success();
      router.push(`/pay/${purchaseId}?sent=1`);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError) {
        if (e.code === "already_owned") return router.push(`/download/${data?.file.id}`);
        toast(e.message, "error");
      } else {
        // user rejected in wallet, or wallet error
        toast("Payment was not sent", "error");
        if (purchaseId) router.push(`/pay/${purchaseId}`);
      }
    } finally {
      setBusy(false);
    }
  }, [wallet, slug, tonConnectUI, router, toast, data?.file.id]);

  // continue the purchase automatically after the wallet connects
  useEffect(() => {
    if (wallet && wantsToBuy.current && !wrongNetwork) {
      wantsToBuy.current = false;
      pay();
    }
  }, [wallet, wrongNetwork, pay]);

  function onBuy() {
    if (!wallet) {
      wantsToBuy.current = true;
      tonConnectUI.openModal();
      return;
    }
    if (wrongNetwork) return toast(`Switch your wallet to ${config?.network}`, "error");
    pay();
  }

  const f = data?.file;
  const v = data?.viewer;
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || config?.botUsername;

  return (
    <AppShell publicOk hideNav>
      {error ? (
        <Card className="mt-6 flex flex-col items-center p-8 text-center">
          <Lock className="mb-3 size-6 text-white/30" />
          <p className="font-display text-lg">File unavailable</p>
          <p className="mt-1 text-sm text-white/45">{error}</p>
        </Card>
      ) : !f || !v ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-72" /><Skeleton className="h-14" /></div>
      ) : (
        <>
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
            <Card glow className="relative mt-3 overflow-hidden px-5 pb-6 pt-8 text-center">
              <div className="pointer-events-none absolute left-1/2 top-0 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/30 blur-3xl" />
              <div className="relative flex justify-center"><FileIcon ext={f.extension} size="xl" /></div>
              <h1 className="font-display relative mt-7 text-2xl font-semibold leading-tight">{f.title}</h1>
              <p className="relative mt-2 text-xs text-white/40">
                {f.extension.toUpperCase()} · {formatBytes(f.size_bytes)} · {f.sales_count} sold
              </p>
              <div className="relative mt-6">
                <Ton nano={f.price_nano} className="font-display text-[40px] font-semibold" />
              </div>
            </Card>
          </motion.div>

          {data.seller && (
            <Card className="mt-3 flex items-center gap-3 p-4">
              <div className="grid size-10 place-items-center overflow-hidden rounded-full bg-white/[0.06] font-medium">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {data.seller.photo_url ? <img src={data.seller.photo_url} alt="" className="size-full object-cover" /> : data.seller.name[0]}
              </div>
              <div className="flex-1">
                <p className="text-xs text-white/40">Sold by</p>
                <p className="text-sm font-medium">{data.seller.username ? `@${data.seller.username}` : data.seller.name}</p>
              </div>
              <p className="text-xs text-white/35">{timeAgo(f.created_at)}</p>
            </Card>
          )}

          {f.description && <Card className="mt-3 whitespace-pre-line p-4 text-sm leading-relaxed text-white/70">{f.description}</Card>}

          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] text-white/45">
            {[
              [ShieldCheck, "Verified on-chain"],
              [Zap, "Instant access"],
              [Lock, "Private storage"],
            ].map(([Icon, t]) => {
              const I = Icon as typeof Lock;
              return (
                <div key={t as string} className="rounded-2xl border border-white/[0.05] bg-white/[0.02] px-2 py-3">
                  <I className="mx-auto mb-1.5 size-4 text-violet-300" />
                  {t as string}
                </div>
              );
            })}
          </div>

          <div className="sticky bottom-0 -mx-4 mt-6 bg-gradient-to-t from-black via-black/95 to-transparent px-4 pb-6 pt-6">
            {status === "outside" ? (
              <a href={bot ? `https://t.me/${bot}?startapp=f_${f.slug}` : "#"}>
                <Button size="lg" className="w-full" icon={<Send className="size-4" />}>Open in Telegram to buy</Button>
              </a>
            ) : v.isOwner ? (
              <Link href={`/files/${f.id}`}><Button size="lg" variant="secondary" className="w-full" icon={<Settings2 className="size-4" />}>Manage your file</Button></Link>
            ) : v.owned ? (
              <Link href={`/download/${f.id}`}><Button size="lg" className="w-full" icon={<Download className="size-4" />}>Download</Button></Link>
            ) : v.openPurchase && v.openPurchase.status === "partial" ? (
              <Link href={`/pay/${v.openPurchase.id}`}><Button size="lg" variant="secondary" className="w-full" icon={<Clock className="size-4" />}>Check payment status</Button></Link>
            ) : !data.purchasable ? (
              <Card className="flex items-center gap-3 p-4 text-sm text-white/55">
                <AlertTriangle className="size-4 shrink-0 text-amber-300" />
                {!data.sellerHasWallet ? "The seller hasn't connected a payout wallet yet." : "This file is not for sale right now."}
              </Card>
            ) : (
              <>
                {wrongNetwork && (
                  <p className="mb-3 flex items-center justify-center gap-1.5 text-xs text-amber-300">
                    <AlertTriangle className="size-3.5" /> Your wallet is on the wrong network — switch to {config?.network}.
                  </p>
                )}
                <Button size="lg" className="w-full" loading={busy} onClick={onBuy}>
                  {wallet ? <>Pay <Ton nano={f.price_nano} glyph={false} /></> : "Connect wallet & buy"}
                </Button>
                {wallet && (
                  <button onClick={() => tonConnectUI.disconnect()} className="mt-3 w-full text-center text-xs text-white/40">
                    {shortAddress(toUserFriendlyAddress(wallet.account.address, wallet.account.chain === CHAIN.TESTNET))} · Change wallet
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </AppShell>
  );
}
