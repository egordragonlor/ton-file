"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { TonConnectUIProvider, THEME } from "@tonconnect/ui-react";
import { SessionProvider } from "@/lib/client/session";
import { backButton, setupTelegramChrome } from "@/lib/client/telegram";
import { ToastProvider } from "./ui/toast";

const ROOT_PATHS = new Set(["/", "/uploads", "/purchases", "/earnings", "/settings"]);

function TelegramChrome() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setupTelegramChrome();
  }, []);

  // Native Telegram back button on nested screens
  useEffect(() => {
    const bb = backButton();
    if (!bb) return;
    const onBack = () => (window.history.length > 1 ? router.back() : router.push("/"));
    if (ROOT_PATHS.has(pathname)) {
      bb.hide();
      return;
    }
    bb.show();
    bb.onClick(onBack);
    return () => bb.offClick(onBack);
  }, [pathname, router]);

  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);

  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const short = process.env.NEXT_PUBLIC_TELEGRAM_APP_SHORT_NAME;
  const returnUrl = useMemo(
    () => (bot ? (`https://t.me/${bot}${short ? `/${short}` : ""}` as `${string}://${string}`) : undefined),
    [bot, short],
  );

  const content = (
    <ToastProvider>
      <SessionProvider>
        <TelegramChrome />
        {children}
      </SessionProvider>
    </ToastProvider>
  );

  if (!origin) return <div className="min-h-dvh bg-black" />;

  return (
    <TonConnectUIProvider
      manifestUrl={`${origin}/tonconnect-manifest.json`}
      uiPreferences={{
        theme: THEME.DARK,
        borderRadius: "m",
        colorsSet: { [THEME.DARK]: { accent: "#8B5CF6", connectButton: { background: "#7C3AED" } } },
      }}
      actionsConfiguration={returnUrl ? { twaReturnUrl: returnUrl } : undefined}
    >
      {content}
    </TonConnectUIProvider>
  );
}
