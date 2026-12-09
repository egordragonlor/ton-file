"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SessionProvider } from "@/lib/client/session";
import { backButton, setupTelegramChrome } from "@/lib/client/telegram";
import { ToastProvider } from "./ui/toast";

const ROOT_PATHS = new Set(["/", "/library", "/studio", "/settings"]);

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
    <ToastProvider>
      <SessionProvider>
        <TelegramChrome />
        {children}
      </SessionProvider>
    </ToastProvider>
  );
}
