"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SessionProvider } from "@/lib/client/session";
import { backButton, setupTelegramChrome } from "@/lib/client/telegram";
import { ToastProvider } from "./ui/toast";
import { AppearanceProvider } from "@/lib/client/appearance";

const ROOT_PATHS = new Set(["/", "/deals", "/portfolio", "/wallet"]);

function TelegramChrome() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => setupTelegramChrome(), []);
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
    return () => {
      bb.offClick(onBack);
    };
  }, [pathname, router]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AppearanceProvider>
      <ToastProvider>
        <SessionProvider>
          <TelegramChrome />
          {children}
        </SessionProvider>
      </ToastProvider>
    </AppearanceProvider>
  );
}
