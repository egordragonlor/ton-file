"use client";

import Link from "next/link";
import { useState } from "react";
import { AppearanceSheet } from "@/components/appearance-sheet";
import { useD } from "@/lib/client/i18n-deals";
import { clsx } from "clsx";
import { ChevronRight, Bell, Globe, Gift, Copy, Share2, Shield, FileText, LayoutDashboard, LifeBuoy, Store, ShoppingBag, Palette } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Badge, Button, Card, SectionTitle, Toggle } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { useLocale, useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { haptic, openTelegramLink, shareLink } from "@/lib/client/telegram";
import { copyText } from "@/lib/client/format";
import type { Locale, Me } from "@/lib/client/types";

function Row({ icon, label, value, href, onClick, children }: { icon: React.ReactNode; label: string; value?: React.ReactNode; href?: string; onClick?: () => void; children?: React.ReactNode }) {
  const inner = (
    <div className="flex items-center gap-3 p-4">
      <div className="grid size-9 place-items-center rounded-xl bg-white/[0.04] text-white/60">{icon}</div>
      <span className="flex-1 text-[15px]">{label}</span>
      {value && <span className="text-sm text-white/40">{value}</span>}
      {children}
      {(href || onClick) && <ChevronRight className="size-4 text-white/25" />}
    </div>
  );
  if (href) return <Link href={href}>{inner}</Link>;
  if (onClick) return <button className="w-full text-left" onClick={onClick}>{inner}</button>;
  return inner;
}

const LANGS: { value: Locale; label: string }[] = [
  { value: "en", label: "English" },
  { value: "uk", label: "Українська" },
  { value: "ru", label: "Русский" },
];

export default function SettingsPage() {
  const t = useT();
  const toast = useToast();
  const { locale, setLocale } = useLocale();
  const { me, config, setMe } = useSession();
  const d = useD();
  const [appearance, setAppearance] = useState(false);

  async function patch(body: Partial<Me>) {
    try {
      setMe(await api<Me>("/api/me", { method: "PATCH", json: body }));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const name = [me?.first_name, me?.last_name].filter(Boolean).join(" ");
  const bot = config?.botUsername;
  return (
    <AppShell>
      <PageTitle title={t("settings.title")} />
      <Card className="mb-6 flex items-center gap-4 p-4">
        <div className="grid size-14 place-items-center overflow-hidden rounded-full bg-[linear-gradient(135deg,var(--a1),var(--a2))] text-xl font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {me?.photo_url ? <img src={me.photo_url} alt="" className="size-full object-cover" /> : (name || "?")[0]}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display truncate text-lg font-medium">{name || "TON FILE"}</p>
          <p className="truncate text-sm text-white/40">{me?.username ? `@${me.username}` : `ID ${me?.telegram_id ?? ""}`}</p>
        </div>
        {me?.role !== "user" && <Badge tone="violet">{me?.role}</Badge>}
      </Card>

      <SectionTitle>{t("settings.language")}</SectionTitle>
      <Card className="mb-6 grid grid-cols-3 gap-1 p-1" role="radiogroup" aria-label={t("settings.language")}>
        {LANGS.map((l) => (
          <button
            key={l.value}
            role="radio"
            aria-checked={locale === l.value}
            onClick={() => { haptic.select(); setLocale(l.value); }}
            className={clsx("rounded-2xl py-2.5 text-sm transition", locale === l.value ? "bg-white/[0.1] text-white" : "text-white/50")}
          >
            <Globe className="mx-auto mb-1 size-4 opacity-60" />
            {l.label}
          </button>
        ))}
      </Card>

      <Card className="mb-6">
        <Row icon={<Palette className="size-4" />} label={d("ap.theme")} onClick={() => setAppearance(true)}>
          <span className="mr-1 flex -space-x-1.5">
            <span className="size-4 rounded-full bg-[var(--a1)] ring-2 ring-[#17171f]" />
            <span className="size-4 rounded-full bg-[var(--a2)] ring-2 ring-[#17171f]" />
          </span>
        </Row>
      </Card>
      <AppearanceSheet open={appearance} onClose={() => setAppearance(false)} />

      <SectionTitle>{t("settings.account")}</SectionTitle>
      <Card className="mb-6 divide-y divide-white/[0.05]">
        <Row icon={<Store className="size-4" />} label={t("settings.myStore")} value={me?.creator ? `@${me.creator.handle}` : undefined} href="/studio/store" />
        <Row icon={<ShoppingBag className="size-4" />} label={t("library.history")} href="/library" />
        {me && me.role !== "user" && <Row icon={<LayoutDashboard className="size-4" />} label={t("settings.admin")} href="/admin" />}
      </Card>

      <SectionTitle>{t("settings.notifications")}</SectionTitle>
      <Card className="mb-6 divide-y divide-white/[0.05]">
        <Row icon={<Bell className="size-4" />} label={t("settings.notifySales")}>
          <Toggle checked={!!me?.notify_sales} onChange={(v) => patch({ notify_sales: v })} />
        </Row>
        <Row icon={<Bell className="size-4" />} label={t("settings.notifyPurchases")}>
          <Toggle checked={!!me?.notify_purchases} onChange={(v) => patch({ notify_purchases: v })} />
        </Row>
      </Card>

      <SectionTitle>{t("settings.referrals")}</SectionTitle>
      <Card glow className="mb-6 p-5">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-600/20"><Gift className="size-5 text-violet-300" /></div>
          <p className="text-sm text-white/55">{t("settings.referralsText", { pct: ((config?.referralShareBps ?? 0) / 100).toFixed(0) })}</p>
        </div>
        {me && (
          <>
            <p className="mt-4 break-all rounded-xl bg-black/50 px-3 py-2.5 font-mono text-xs text-violet-200">{me.referral_link}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => { await copyText(me.referral_link); toast(t("common.copied"), "success"); }}>{t("common.copy")}</Button>
              <Button icon={<Share2 className="size-4" />} onClick={() => shareLink(me.referral_link, t("app.tagline"))}>{t("common.share")}</Button>
            </div>
          </>
        )}
      </Card>

      <SectionTitle>{t("settings.support")}</SectionTitle>
      <Card className="mb-6 divide-y divide-white/[0.05]">
        {bot && <Row icon={<LifeBuoy className="size-4" />} label={t("settings.paySupport")} onClick={() => openTelegramLink(`https://t.me/${bot}?text=${encodeURIComponent("/paysupport")}`)} />}
        <Row icon={<FileText className="size-4" />} label={t("settings.terms")} href="/terms" />
        <Row icon={<Shield className="size-4" />} label={t("settings.privacy")} href="/privacy" />
      </Card>
      <p className="text-center text-xs text-white/25">TON FILE 3.1 · {t("app.tagline")}</p>
    </AppShell>
  );
}
