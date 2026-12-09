"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Wallet, Bell, Gift, Copy, Share2, Shield, Globe, FileText, LayoutDashboard } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, SectionTitle, Toggle, Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { api } from "@/lib/client/api";
import { haptic, shareLink } from "@/lib/client/telegram";
import { copyText, shortAddress } from "@/lib/client/format";

function Row({ icon, label, value, href, children }: { icon: React.ReactNode; label: string; value?: React.ReactNode; href?: string; children?: React.ReactNode }) {
  const inner = (
    <div className="flex items-center gap-3 p-4">
      <div className="grid size-9 place-items-center rounded-xl bg-white/[0.04] text-white/60">{icon}</div>
      <span className="flex-1 text-[15px]">{label}</span>
      {value && <span className="text-sm text-white/40">{value}</span>}
      {children}
      {href && <ChevronRight className="size-4 text-white/25" />}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export default function SettingsPage() {
  const toast = useToast();
  const { me, config, refreshMe } = useSession();
  const [saving, setSaving] = useState(false);

  async function toggleNotify(v: boolean) {
    setSaving(true);
    try {
      await api("/api/me", { method: "PATCH", json: { notify_sales: v } });
      await refreshMe();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  const name = [me?.first_name, me?.last_name].filter(Boolean).join(" ");
  return (
    <AppShell>
      <PageTitle title="Settings" />

      <Card className="mb-6 flex items-center gap-4 p-4">
        <div className="grid size-14 place-items-center overflow-hidden rounded-full bg-[linear-gradient(135deg,#7c3aed,#2563eb)] text-xl font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {me?.photo_url ? <img src={me.photo_url} alt="" className="size-full object-cover" /> : (name || "?")[0]}
        </div>
        <div className="flex-1">
          <p className="font-display text-lg font-medium">{name || "TON FILE user"}</p>
          <p className="text-sm text-white/40">{me?.username ? `@${me.username}` : `ID ${me?.telegram_id ?? ""}`}</p>
        </div>
        {me?.isAdmin && <Badge tone="violet">Admin</Badge>}
      </Card>

      <SectionTitle>Account</SectionTitle>
      <Card className="mb-6 divide-y divide-white/[0.05]">
        <Row icon={<Wallet className="size-4" />} label="Payout wallet" value={me?.wallet_friendly ? shortAddress(me.wallet_friendly) : "Not set"} href="/wallet" />
        <Row icon={<Bell className="size-4" />} label="Sale notifications">
          <Toggle checked={!!me?.notify_sales} disabled={saving} onChange={toggleNotify} />
        </Row>
        <Row icon={<Globe className="size-4" />} label="Network" value={config?.network === "mainnet" ? "Mainnet" : "Testnet"} />
      </Card>

      <div id="referrals" />
      <SectionTitle>Referrals</SectionTitle>
      <Card glow className="mb-6 p-5">
        <div className="flex items-start gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-violet-600/20"><Gift className="size-5 text-violet-300" /></div>
          <div className="flex-1">
            <p className="font-medium">Invite creators, earn forever</p>
            <p className="mt-1 text-sm text-white/45">
              Get {((config?.referralShareBps ?? 0) / 100).toFixed(0)}% of the platform fee on every sale made by creators who join through your link — paid on-chain, instantly.
            </p>
          </div>
        </div>
        {me && (
          <>
            <p className="mt-4 break-all rounded-xl bg-black/50 px-3 py-2.5 font-mono text-xs text-violet-200">{me.referral_link}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => { await copyText(me.referral_link); haptic.success(); toast("Copied", "success"); }}>Copy</Button>
              <Button icon={<Share2 className="size-4" />} onClick={() => shareLink(me.referral_link, "Sell your files for TON with TON FILE")}>Invite</Button>
            </div>
          </>
        )}
      </Card>

      <SectionTitle>About</SectionTitle>
      <Card className="mb-6 divide-y divide-white/[0.05]">
        {me?.isAdmin && <Row icon={<LayoutDashboard className="size-4" />} label="Admin dashboard" href="/admin" />}
        <Row icon={<FileText className="size-4" />} label="Terms of use" href="/terms" />
        <Row icon={<Shield className="size-4" />} label="Privacy policy" href="/privacy" />
      </Card>
      <p className="text-center text-xs text-white/25">TON FILE · v1.0</p>
    </AppShell>
  );
}
