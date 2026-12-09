"use client";

import { useState } from "react";
import { useTonConnectUI, useTonWallet, TonConnectButton, CHAIN, toUserFriendlyAddress } from "@tonconnect/ui-react";
import { Wallet, Check, ShieldCheck, ArrowDownToLine, Unplug } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { api } from "@/lib/client/api";
import { haptic } from "@/lib/client/telegram";
import { explorerAddress, shortAddress } from "@/lib/client/format";

export default function WalletPage() {
  const toast = useToast();
  const { me, config, refreshMe } = useSession();
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const [busy, setBusy] = useState(false);

  const expected = config?.network === "mainnet" ? CHAIN.MAINNET : CHAIN.TESTNET;
  const connected = wallet ? toUserFriendlyAddress(wallet.account.address, wallet.account.chain === CHAIN.TESTNET) : null;
  const wrongNet = !!wallet && wallet.account.chain !== expected;
  const isPayout = !!wallet && !!me?.wallet_address && me.wallet_address.toLowerCase() === wallet.account.address.toLowerCase();

  async function setPayout(address: string | null) {
    setBusy(true);
    try {
      await api("/api/me", { method: "PATCH", json: { wallet_address: address } });
      await refreshMe();
      haptic.success();
      toast(address ? "Payout wallet saved" : "Payout wallet removed", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <PageTitle title="Wallet" subtitle="Connect via TON Connect" />

      <Card glow className="relative overflow-hidden p-6 text-center">
        <div className="pointer-events-none absolute left-1/2 top-0 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-600/25 blur-3xl" />
        <div className="relative mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-[linear-gradient(135deg,#7c3aed,#2563eb)] shadow-[0_0_40px_-8px_rgba(99,102,241,0.9)]">
          <Wallet className="size-7 text-white" />
        </div>
        {wallet ? (
          <>
            <p className="relative text-xs uppercase tracking-[0.14em] text-white/40">Connected · {wallet.device.appName}</p>
            <p className="relative mt-2 font-mono text-lg">{shortAddress(connected, 6)}</p>
            {wrongNet && <p className="relative mt-2 text-xs text-amber-300">This wallet is on the wrong network. Switch it to {config?.network}.</p>}
          </>
        ) : (
          <>
            <p className="font-display relative text-lg font-medium">No wallet connected</p>
            <p className="relative mt-1 text-sm text-white/45">Tonkeeper, MyTonWallet, Telegram Wallet and others.</p>
          </>
        )}
        <div className="relative mt-6 flex justify-center"><TonConnectButton /></div>
      </Card>

      <section className="mt-6">
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <ArrowDownToLine className="size-5 text-violet-300" />
            <div className="flex-1">
              <p className="font-medium">Payout wallet</p>
              <p className="text-xs text-white/45">Buyers pay your share directly to this address.</p>
            </div>
          </div>
          <div className="mt-4 rounded-2xl bg-black/40 px-4 py-3">
            {me?.wallet_friendly ? (
              <div className="flex items-center justify-between gap-2">
                <a href={config ? explorerAddress(me.wallet_friendly, config.network) : "#"} target="_blank" rel="noreferrer" className="truncate font-mono text-sm text-violet-200">
                  {shortAddress(me.wallet_friendly, 8)}
                </a>
                {isPayout && <Check className="size-4 shrink-0 text-emerald-300" />}
              </div>
            ) : (
              <p className="text-sm text-white/35">Not set — you can't sell until you add one.</p>
            )}
          </div>
          <div className="mt-4 space-y-2">
            {wallet && !isPayout && !wrongNet && (
              <Button className="w-full" loading={busy} onClick={() => setPayout(wallet.account.address)}>
                Use connected wallet for payouts
              </Button>
            )}
            {me?.wallet_address && (
              <Button variant="ghost" className="w-full" disabled={busy} icon={<Unplug className="size-4" />} onClick={() => setPayout(null)}>
                Remove payout wallet
              </Button>
            )}
            {wallet && (
              <Button variant="ghost" className="w-full" onClick={() => tonConnectUI.disconnect()}>
                Disconnect wallet
              </Button>
            )}
          </div>
        </Card>
      </section>

      <div className="mt-4 flex items-start gap-2 px-1 text-xs text-white/35">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        TON FILE never holds your funds or keys. Every payment is split in a single transaction: your share goes straight to your wallet.
      </div>
    </AppShell>
  );
}
