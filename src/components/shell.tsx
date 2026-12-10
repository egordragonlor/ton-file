"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { motion } from "motion/react";
import { LayoutGrid, Briefcase, Sparkles, Wallet, Loader2, Send, AlertTriangle, Bell, Palette } from "lucide-react";
import { AppearanceSheet } from "./appearance-sheet";
import { useD } from "@/lib/client/i18n-deals";
import { Avatar } from "./deals/bits";
import { useSession } from "@/lib/client/session";
import { useT } from "@/lib/client/i18n";
import { haptic } from "@/lib/client/telegram";
import { Button, Card } from "./ui/primitives";

export function Logo({ className }: { className?: string }) {
  return (
    <div className={clsx("flex items-center gap-2.5", className)}>
      <div className="relative grid size-8 place-items-center overflow-hidden rounded-[10px] bg-[linear-gradient(135deg,var(--a1),var(--a2))] shadow-[0_0_26px_-6px_color-mix(in_srgb,var(--a1)_90%,transparent)]">
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden>
          <path d="M5 6.5h14L12 19 5 6.5Z" stroke="white" strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M12 6.5V19" stroke="white" strokeWidth="1.9" />
        </svg>
      </div>
      <span className="font-display text-[16px] font-semibold tracking-[0.04em]">
        TON <span className="gradient-text">FILE</span>
      </span>
    </div>
  );
}

function Header() {
  const { config, me, status } = useSession();
  const person = me ? { name: [me.first_name, me.last_name].filter(Boolean).join(" ") || me.username || "You", avatar_url: me.photo_url } : null;
  const [appearance, setAppearance] = useState(false);
  // First launch: let people pick their language and look right away.
  useEffect(() => {
    if (status !== "ready") return;
    try {
      if (!localStorage.getItem("tonfile.onboarded")) {
        localStorage.setItem("tonfile.onboarded", "1");
        setAppearance(true);
      }
    } catch {}
  }, [status]);
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-1 flex items-center justify-between bg-[#09090d]/75 px-4 py-3 backdrop-blur-xl">
      <Link href="/" aria-label="TON FILE home">
        <Logo />
      </Link>
      <div className="flex items-center gap-2">
        {config?.testEnv && <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">Test</span>}
        {config?.demo && <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">Demo</span>}
        <button
          aria-label="Appearance and language"
          onClick={() => {
            haptic.tap();
            setAppearance(true);
          }}
          className="group relative grid size-9 place-items-center overflow-hidden rounded-full border border-white/[0.08] bg-white/[0.04] transition active:scale-95"
        >
          <span className="swatch-flow absolute -inset-2 opacity-40 [background:radial-gradient(circle_at_30%_30%,var(--a1),transparent_60%),radial-gradient(circle_at_75%_75%,var(--a2),transparent_60%)]" />
          <Palette className="relative size-4 text-white/85" />
        </button>
        {status === "ready" && (
          <>
            <Link href="/deals?f=review" aria-label="Notifications" onClick={() => haptic.tap()} className="grid size-9 place-items-center rounded-full border border-white/[0.08] bg-white/[0.04]">
              <Bell className="size-4 text-white/70" />
            </Link>
            <Link href="/settings" aria-label="Profile and settings" onClick={() => haptic.tap()} className="rounded-full ring-1 ring-white/10 transition active:scale-95">
              <Avatar person={person} size={34} />
            </Link>
          </>
        )}
      </div>
      <AppearanceSheet open={appearance} onClose={() => setAppearance(false)} />
    </header>
  );
}

function BottomNav() {
  const pathname = usePathname();
  const d = useD();
  const NAV = [
    { href: "/", label: d("nav.overview"), Icon: LayoutGrid, match: (p: string) => p === "/" },
    { href: "/deals", label: d("nav.deals"), Icon: Briefcase, match: (p: string) => p.startsWith("/deals") || p.startsWith("/d/") },
    { href: "/portfolio", label: d("nav.portfolio"), Icon: Sparkles, match: (p: string) => p.startsWith("/portfolio") || p.startsWith("/studio") || p.startsWith("/explore") || p.startsWith("/search") || p.startsWith("/p/") || p.startsWith("/s/") },
    { href: "/wallet", label: d("nav.wallet"), Icon: Wallet, match: (p: string) => p.startsWith("/wallet") },
  ];
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-40 px-4">
      <div className="mx-auto mb-1 grid max-w-md grid-cols-4 rounded-[24px] border border-white/[0.07] bg-[#111116]/85 p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
        {NAV.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => haptic.select()} className="relative flex flex-col items-center gap-1 rounded-[18px] py-2">
              {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-[18px] bg-white/[0.07]" transition={{ type: "spring", damping: 30, stiffness: 380 }} />}
              <Icon className={clsx("relative size-[20px] transition", active ? "text-white" : "text-white/40")} strokeWidth={active ? 2.1 : 1.8} />
              <span className={clsx("relative text-[10px] font-medium transition", active ? "text-white" : "text-white/40")}>{label}</span>
              {active && <motion.span layoutId="nav-glow" className="absolute -bottom-1.5 h-[3px] w-5 rounded-full bg-[linear-gradient(90deg,var(--a1),var(--a2))]" />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center" aria-busy="true">
      <div className="flex flex-col items-center gap-5">
        <div className="relative">
          <span className="absolute inset-0 animate-pulse-ring rounded-2xl bg-violet-500/40" />
          <Logo />
        </div>
        <Loader2 className="size-4 animate-spin text-white/30" />
      </div>
    </div>
  );
}

function OutsideTelegram() {
  const { health, devLogin, config } = useSession();
  const t = useT();
  const bot = config?.botUsername ?? process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm text-center">
        <Logo className="mb-10 justify-center" />
        <h1 className="font-display text-3xl font-semibold leading-tight">{t("gate.outsideTitle")}</h1>
        <p className="mt-3 text-white/50">{t("gate.outsideText")}</p>
        {bot && (
          <a href={`https://t.me/${bot}`} className="mt-8 block">
            <Button size="lg" className="w-full" icon={<Send className="size-4" />}>
              {t("gate.openInTelegram")}
            </Button>
          </a>
        )}
        {health?.devLogin && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => devLogin(1)}>Dev: creator</Button>
            <Button variant="secondary" onClick={() => devLogin(2)}>Dev: buyer</Button>
          </div>
        )}
      </div>
    </div>
  );
}

function NotConfigured() {
  const { health } = useSession();
  const t = useT();
  const groups = Object.entries(health?.groups ?? {}).filter(([, v]) => v.length);
  return (
    <div className="mx-auto max-w-lg px-5 py-10">
      <Logo className="mb-8" />
      <Card className="p-6">
        <div className="mb-4 flex items-center gap-3">
          <AlertTriangle className="size-5 text-amber-300" />
          <h1 className="font-display text-xl font-semibold">{t("gate.setupTitle")}</h1>
        </div>
        <p className="text-sm text-white/55">{t("gate.setupText")}</p>
        <div className="mt-5 space-y-4">
          {groups.map(([g, missing]) => (
            <div key={g}>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-white/40">{g}</p>
              <div className="flex flex-wrap gap-1.5">
                {missing.map((m) => (
                  <code key={m} className="rounded-lg bg-white/[0.06] px-2 py-1 text-xs text-amber-200">{m}</code>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/**
 * Page frame. `publicOk` pages (catalog, product, store) render for visitors
 * without a Telegram session; everything else requires one.
 */
export function AppShell({ children, publicOk = false, hideNav = false }: { children: ReactNode; publicOk?: boolean; hideNav?: boolean }) {
  const { status, error } = useSession();
  const t = useT();
  let body: ReactNode;
  if (status === "loading") body = <Splash />;
  else if (status === "not_configured") body = <NotConfigured />;
  else if (status === "error")
    body = (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="font-display text-xl">{t("common.error")}</p>
          <p className="mt-2 text-sm text-white/50">{error}</p>
          <Button className="mt-6" variant="secondary" onClick={() => window.location.reload()}>{t("common.retry")}</Button>
        </div>
      </div>
    );
  else if (status === "outside" && !publicOk) body = <OutsideTelegram />;
  else {
    const showNav = !hideNav && status === "ready";
    body = (
      <>
        <div className={clsx("mx-auto max-w-lg px-4", showNav ? "pb-32" : "pb-28")}>
          <Header />
          <motion.main initial={{ opacity: 0, y: 14, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}>
            {children}
          </motion.main>
        </div>
        {showNav && <BottomNav />}
      </>
    );
  }
  return (
    <>
      <div className="ambient" aria-hidden>
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
      </div>
      <div className="relative z-10">{body}</div>
    </>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 mt-3 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.02em]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-[#92929f]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
