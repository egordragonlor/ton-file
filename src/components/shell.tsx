"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { motion } from "motion/react";
import { House, PackageOpen, Activity, UserRound, Loader2, Send, AlertTriangle, Bell, ArrowDownLeft, Undo2 } from "lucide-react";
import { useSession } from "@/lib/client/session";
import { useT } from "@/lib/client/i18n";
import { useApi } from "@/lib/client/use-api";
import { timeAgo } from "@/lib/client/format";
import { Sheet } from "./ui/sheet";
import { Stars, StarGlyph } from "./ui/stars";
import { haptic } from "@/lib/client/telegram";
import { Button, Card } from "./ui/primitives";

export function LogoMark({ className }: { className?: string }) {
  return (
    <div className={clsx("relative grid size-8 place-items-center rounded-[10px] bg-[linear-gradient(140deg,#a78bfa,#8b5cf6_45%,#5b6cf6)] shadow-[0_0_24px_-6px_rgba(139,92,246,0.9),inset_0_1px_0_rgba(255,255,255,0.35)]", className)}>
      <svg viewBox="0 0 24 24" className="size-[17px]" fill="none" aria-hidden>
        <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5Z" stroke="white" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M14 3.5V8h4" stroke="white" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M12.5 10.5v5.2m-2.3-2.3 2.3 2.4 2.3-2.4" stroke="white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={clsx("flex items-center gap-2", className)}>
      <LogoMark />
      <span className="font-display text-[17px] font-semibold tracking-tight">
        TON <span className="font-normal text-white/70">FILE</span>
      </span>
    </div>
  );
}

interface Pulse {
  balance: { available: number; pending: number } | null;
  events: { id: string; type: "payment" | "refund"; title: string; productId: string | null; kind: string; who: string | null; stars: number; at: string | null }[];
}

const SEEN_KEY = "tonfile.seen";
function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function Header({ variant }: { variant: "app" | "client" }) {
  const { status, config, me } = useSession();
  const t = useT();
  const showTools = variant === "app" && status === "ready";
  const { data: pulse } = useApi<Pulse>(showTools ? "/api/studio/pulse" : null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState("");
  useEffect(() => setSeen(readSeen()), []);
  const latest = pulse?.events[0]?.at ?? "";
  const unread = !!latest && latest > seen;

  function openBell() {
    haptic.tap();
    setOpen(true);
    if (latest) {
      try {
        localStorage.setItem(SEEN_KEY, latest);
      } catch {
        /* ignore */
      }
      setSeen(latest);
    }
  }

  return (
    <>
      <header className="sticky top-0 z-30 -mx-4 mb-1 flex items-center justify-between gap-3 border-b border-white/[0.04] bg-[#08080d]/75 px-4 py-2.5 backdrop-blur-xl">
        <Link href="/" aria-label="TON FILE home" className="shrink-0">
          <Logo />
        </Link>
        <div className="flex min-w-0 items-center gap-1.5">
          {config?.testEnv && <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">Test</span>}
          {config?.demo && <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">Demo</span>}
          {showTools && (
            <>
              <Link
                href="/transactions"
                onClick={() => haptic.tap()}
                aria-label={t("hdr.balance")}
                className="flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] pl-2 pr-3 text-[13px] font-medium"
              >
                <StarGlyph className="size-4" />
                <span className="tabular-nums">{pulse?.balance ? pulse.balance.available.toLocaleString("en-US").replace(/,/g, " ") : "—"}</span>
              </Link>
              <button onClick={openBell} aria-label={t("hdr.notifications")} className="relative grid size-9 place-items-center rounded-full border border-white/[0.08] bg-white/[0.03]">
                <Bell className="size-4 text-white/75" />
                {unread && <span className="absolute right-2 top-2 size-2 rounded-full bg-violet-400 ring-2 ring-[#08080d]" />}
              </button>
              <Link href="/settings" aria-label={t("hdr.profile")} onClick={() => haptic.tap()} className="grid size-9 place-items-center overflow-hidden rounded-full border border-white/[0.08] bg-[linear-gradient(135deg,#8b5cf6,#38bdf8)] text-sm font-semibold">
                {me?.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={me.photo_url} alt="" className="size-full object-cover" />
                ) : (
                  (me?.first_name ?? me?.username ?? "?").slice(0, 1).toUpperCase()
                )}
              </Link>
            </>
          )}
        </div>
      </header>
      {showTools && (
        <Sheet open={open} onClose={() => setOpen(false)} title={t("hdr.notifications")}>
          {!pulse?.events.length ? (
            <p className="py-6 text-center text-sm text-[#858596]">{t("hdr.noEvents")}</p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {pulse.events.map((e) => (
                <Link
                  key={e.id}
                  href={e.productId ? (e.kind === "delivery" ? `/deliveries/${e.productId}` : `/studio/products/${e.productId}`) : "/transactions"}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 py-3"
                >
                  <span className={clsx("grid size-9 shrink-0 place-items-center rounded-full", e.type === "payment" ? "bg-emerald-400/10 text-emerald-300" : "bg-rose-400/10 text-rose-300")}>
                    {e.type === "payment" ? <ArrowDownLeft className="size-4" /> : <Undo2 className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{e.type === "payment" ? t("hdr.payment") : t("hdr.refund")}</span>
                    <span className="block truncate text-xs text-[#858596]">
                      {e.title}
                      {e.who ? ` · ${e.who}` : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    <Stars n={e.stars} signed className={clsx("text-sm font-medium", e.stars < 0 ? "text-rose-300" : "text-emerald-300")} />
                    <span className="block text-[11px] text-[#858596]">{timeAgo(e.at)}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

function BottomNav() {
  const pathname = usePathname();
  const t = useT();
  const NAV = [
    { href: "/", label: t("nav.home"), Icon: House, match: (p: string) => p === "/" },
    { href: "/deliveries", label: t("nav.deliveries"), Icon: PackageOpen, match: (p: string) => p.startsWith("/deliveries") },
    { href: "/transactions", label: t("nav.transactions"), Icon: Activity, match: (p: string) => p.startsWith("/transactions") },
    { href: "/settings", label: t("nav.profile"), Icon: UserRound, match: (p: string) => p.startsWith("/settings") || p.startsWith("/admin") || p.startsWith("/studio") || p.startsWith("/library") || p.startsWith("/discover") },
  ];
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.06] bg-[#08080d]/85 backdrop-blur-2xl">
      <div className="mx-auto grid max-w-lg grid-cols-4 px-3 pt-2">
        {NAV.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => haptic.select()} className="relative flex flex-col items-center gap-1 py-1 active:scale-95 transition-transform">
              {active && <motion.span layoutId="nav-glow" className="absolute -top-2 h-[2px] w-8 rounded-full bg-[linear-gradient(90deg,#8b5cf6,#38bdf8)] shadow-[0_0_12px_rgba(139,92,246,0.9)]" />}
              <Icon className={clsx("size-[22px] transition-colors", active ? "text-white" : "text-white/35")} strokeWidth={active ? 2.1 : 1.7} />
              <span className={clsx("text-[10px] font-medium tracking-wide transition-colors", active ? "text-white" : "text-white/35")}>{label}</span>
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
export function AppShell({ children, publicOk = false, hideNav = false, variant = "app" }: { children: ReactNode; publicOk?: boolean; hideNav?: boolean; variant?: "app" | "client" }) {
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
          <Header variant={variant} />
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
        <h1 className="font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-[#858596]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
