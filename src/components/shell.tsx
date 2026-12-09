"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { clsx } from "clsx";
import { motion } from "motion/react";
import { Home, FolderUp, Plus, ShoppingBag, LineChart, Loader2, Send, Settings2, AlertTriangle } from "lucide-react";
import { useSession } from "@/lib/client/session";
import { Button, Card } from "./ui/primitives";
import { haptic } from "@/lib/client/telegram";

const NAV = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/uploads", label: "Files", Icon: FolderUp },
  { href: "/upload", label: "Upload", Icon: Plus, primary: true },
  { href: "/purchases", label: "Library", Icon: ShoppingBag },
  { href: "/earnings", label: "Earnings", Icon: LineChart },
];

function Logo({ className }: { className?: string }) {
  return (
    <div className={clsx("flex items-center gap-2", className)}>
      <div className="relative grid size-8 place-items-center rounded-xl bg-[linear-gradient(135deg,#7c3aed,#2563eb)] shadow-[0_0_24px_-4px_rgba(124,58,237,0.8)]">
        <svg viewBox="0 0 24 24" className="size-4" fill="none">
          <path d="M5 7h14l-7 13L5 7Zm7 0v13" stroke="white" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </div>
      <span className="font-display text-[17px] font-semibold tracking-tight">
        TON <span className="gradient-text">FILE</span>
      </span>
    </div>
  );
}

function Header() {
  const { me, config } = useSession();
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-2 flex items-center justify-between bg-black/60 px-4 py-3 backdrop-blur-xl">
      <Link href="/" aria-label="Home">
        <Logo />
      </Link>
      <div className="flex items-center gap-2">
        {config?.network === "testnet" && (
          <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            Testnet
          </span>
        )}
        <Link href="/settings" onClick={() => haptic.tap()} className="relative grid size-9 place-items-center overflow-hidden rounded-full border border-white/10 bg-white/[0.04]">
          {me?.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={me.photo_url} alt="" className="size-full object-cover" />
          ) : (
            <Settings2 className="size-4 text-white/60" />
          )}
        </Link>
      </div>
    </header>
  );
}

function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.06] bg-black/80 backdrop-blur-2xl">
      <div className="mx-auto grid max-w-lg grid-cols-5 px-2 pt-2">
        {NAV.map(({ href, label, Icon, primary }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          if (primary)
            return (
              <Link key={href} href={href} onClick={() => haptic.tap()} className="flex flex-col items-center">
                <span className="grid size-12 -translate-y-3 place-items-center rounded-2xl bg-[linear-gradient(135deg,#7c3aed,#2563eb)] shadow-[0_10px_30px_-6px_rgba(99,102,241,0.8)] ring-4 ring-black">
                  <Icon className="size-6 text-white" />
                </span>
              </Link>
            );
          return (
            <Link key={href} href={href} onClick={() => haptic.select()} className="relative flex flex-col items-center gap-1 py-1">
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
    <div className="grid min-h-dvh place-items-center">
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
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || config?.botUsername;
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm text-center">
        <Logo className="mb-10 justify-center" />
        <h1 className="font-display text-3xl font-semibold leading-tight">
          Sell files.<br />
          <span className="gradient-text">Get paid in TON.</span>
        </h1>
        <p className="mt-3 text-white/50">TON FILE runs inside Telegram. Open it from the bot to continue.</p>
        {bot && (
          <a href={`https://t.me/${bot}`} className="mt-8 block">
            <Button size="lg" className="w-full" icon={<Send className="size-4" />}>
              Open in Telegram
            </Button>
          </a>
        )}
        {health?.devLogin && (
          <Button variant="secondary" className="mt-3 w-full" onClick={() => devLogin()}>
            Continue as test user (dev only)
          </Button>
        )}
      </div>
    </div>
  );
}

function NotConfigured() {
  const { health } = useSession();
  const groups = Object.entries(health?.groups ?? {}).filter(([, v]) => v.length);
  return (
    <div className="mx-auto max-w-lg px-5 py-10">
      <Logo className="mb-8" />
      <Card className="p-6">
        <div className="mb-4 flex items-center gap-3">
          <AlertTriangle className="size-5 text-amber-300" />
          <h1 className="font-display text-xl font-semibold">Finish setup</h1>
        </div>
        <p className="text-sm text-white/55">
          The server is missing configuration. Add these environment variables (see <code>.env.example</code> and the README), then redeploy.
        </p>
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

export function AppShell({ children, publicOk = false, hideNav = false }: { children: ReactNode; publicOk?: boolean; hideNav?: boolean }) {
  const { status, error } = useSession();
  let body: ReactNode;
  if (status === "loading") body = <Splash />;
  else if (status === "not_configured") body = <NotConfigured />;
  else if (status === "error")
    body = (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="font-display text-xl">Something went wrong</p>
          <p className="mt-2 text-sm text-white/50">{error}</p>
          <Button className="mt-6" variant="secondary" onClick={() => window.location.reload()}>Retry</Button>
        </div>
      </div>
    );
  else if (status === "outside" && !publicOk) body = <OutsideTelegram />;
  else
    body = (
      <>
        <div className={clsx("mx-auto max-w-lg px-4", hideNav || status !== "ready" ? "pb-10" : "pb-32")}>
          <Header />
          <motion.main initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}>
            {children}
          </motion.main>
        </div>
        {!hideNav && status === "ready" && <BottomNav />}
      </>
    );
  return (
    <>
      <div className="ambient" />
      <div className="relative z-10">{body}</div>
    </>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 mt-3 flex items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-white/45">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
