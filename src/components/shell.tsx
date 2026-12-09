"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { clsx } from "clsx";
import { motion } from "motion/react";
import { Compass, Library, Plus, LayoutDashboard, UserRound, Loader2, Send, AlertTriangle, Search } from "lucide-react";
import { useSession } from "@/lib/client/session";
import { useT } from "@/lib/client/i18n";
import { haptic } from "@/lib/client/telegram";
import { Button, Card } from "./ui/primitives";

export function Logo({ className }: { className?: string }) {
  return (
    <div className={clsx("flex items-center gap-2", className)}>
      <div className="relative grid size-8 place-items-center rounded-[10px] bg-[linear-gradient(135deg,#7c3aed,#2563eb)] shadow-[0_0_24px_-4px_rgba(124,58,237,0.8)]">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" aria-hidden>
          <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5Z" stroke="white" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M14 3.5V8h4" stroke="white" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="m12.5 10.5 1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2.1 1.1.4-2.3-1.7-1.6 2.3-.3 1.1-2.1Z" fill="white" />
        </svg>
      </div>
      <span className="font-display text-[17px] font-semibold tracking-tight">
        TON <span className="gradient-text">FILE</span>
      </span>
    </div>
  );
}

function Header() {
  const { config } = useSession();
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-1 flex items-center justify-between bg-black/70 px-4 py-3 backdrop-blur-xl">
      <Link href="/" aria-label="TON FILE home">
        <Logo />
      </Link>
      <div className="flex items-center gap-2">
        {config?.testEnv && <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">Test</span>}
        {config?.demo && <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">Demo</span>}
        <Link href="/search" aria-label="Search" onClick={() => haptic.tap()} className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.04]">
          <Search className="size-4 text-white/70" />
        </Link>
      </div>
    </header>
  );
}

function BottomNav() {
  const pathname = usePathname();
  const t = useT();
  const NAV = [
    { href: "/", label: t("nav.discover"), Icon: Compass, match: (p: string) => p === "/" || p.startsWith("/search") || p.startsWith("/p/") || p.startsWith("/s/") },
    { href: "/library", label: t("nav.library"), Icon: Library, match: (p: string) => p.startsWith("/library") || p.startsWith("/checkout") },
    { href: "/studio/new", label: t("nav.sell"), Icon: Plus, primary: true, match: () => false },
    { href: "/studio", label: t("nav.studio"), Icon: LayoutDashboard, match: (p: string) => p.startsWith("/studio") && p !== "/studio/new" },
    { href: "/settings", label: t("nav.profile"), Icon: UserRound, match: (p: string) => p.startsWith("/settings") || p.startsWith("/admin") },
  ];
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.06] bg-black/85 backdrop-blur-2xl">
      <div className="mx-auto grid max-w-lg grid-cols-5 px-2 pt-2">
        {NAV.map(({ href, label, Icon, primary, match }) => {
          const active = match(pathname);
          if (primary)
            return (
              <Link key={href} href={href} aria-label={label} onClick={() => haptic.tap()} className="flex flex-col items-center">
                <span className="grid size-12 -translate-y-3 place-items-center rounded-2xl bg-[linear-gradient(135deg,#7c3aed,#2563eb)] shadow-[0_10px_30px_-6px_rgba(99,102,241,0.8)] ring-4 ring-black">
                  <Icon className="size-6 text-white" />
                </span>
              </Link>
            );
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => haptic.select()} className="relative flex flex-col items-center gap-1 py-1">
              <Icon className={clsx("size-[22px] transition", active ? "text-white" : "text-white/35")} strokeWidth={active ? 2.2 : 1.8} />
              <span className={clsx("text-[10px] font-medium transition", active ? "text-white" : "text-white/35")}>{label}</span>
              {active && <motion.span layoutId="nav-dot" className="absolute -top-2 h-0.5 w-6 rounded-full bg-violet-400" />}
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
          <span className="absolute inset-0 animate-pulse-ring rounded-2xl bg-violet-600/40" />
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
          <motion.main initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}>
            {children}
          </motion.main>
        </div>
        {showNav && <BottomNav />}
      </>
    );
  }
  return (
    <>
      <div className="ambient" aria-hidden />
      <div className="relative z-10">{body}</div>
    </>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 mt-3 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-white/45">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
