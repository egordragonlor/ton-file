"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, onReauth, setToken } from "./api";
import { tg } from "./telegram";
import { parseStartParam } from "../shared/links";
import { LocaleProvider } from "./i18n";
import type { Locale, Me, PublicConfig } from "./types";

type Status = "loading" | "ready" | "outside" | "not_configured" | "error";

interface Health {
  ready: boolean;
  groups: Record<string, string[]>;
  warnings: string[];
  devLogin: boolean;
  testEnv: boolean;
  demo: boolean;
}

interface Ctx {
  status: Status;
  me: Me | null;
  config: PublicConfig | null;
  health: Health | null;
  error: string | null;
  refreshMe: () => Promise<void>;
  setMe: (m: Me) => void;
  devLogin: (telegramId?: number) => Promise<void>;
}

const SessionContext = createContext<Ctx | null>(null);

interface AuthResponse {
  token: string;
  startParam: string | null;
}

function guessLocale(): Locale {
  const l = (tg()?.initDataUnsafe as { user?: { language_code?: string } })?.user?.language_code ?? (typeof navigator !== "undefined" ? navigator.language : "en");
  if (l?.startsWith("uk")) return "uk";
  if (l?.startsWith("ru")) return "ru";
  return "en";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locale, setLocaleState] = useState<Locale>("en");
  const routed = useRef(false);

  useEffect(() => setLocaleState(guessLocale()), []);

  const refreshMe = useCallback(async () => {
    const m = await api<Me>("/api/me");
    setMe(m);
    setLocaleState(m.locale);
  }, []);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    api<Me>("/api/me", { method: "PATCH", json: { locale: l } }).then(setMe).catch(() => {});
  }, []);

  /** Deep link → screen. Only once per launch, and not again after a reload. */
  const routeStartParam = useCallback(
    (startParam: string | null) => {
      if (routed.current || !startParam) return;
      routed.current = true;
      try {
        if (sessionStorage.getItem("tonfile.routed") === startParam) return;
        sessionStorage.setItem("tonfile.routed", startParam);
      } catch {}
      const p = parseStartParam(startParam);
      if (p.delivery) router.replace(`/d/${p.delivery}`);
      else if (p.product) router.replace(`/p/${p.product}`);
      else if (p.store) router.replace(`/s/${p.store}`);
    },
    [router],
  );

  const finish = useCallback(
    async (auth: AuthResponse) => {
      setToken(auth.token);
      const [m, c] = await Promise.all([api<Me>("/api/me"), api<PublicConfig>("/api/config")]);
      setMe(m);
      setLocaleState(m.locale);
      setConfig(c);
      setStatus("ready");
      routeStartParam(auth.startParam);
    },
    [routeStartParam],
  );

  const authTelegram = useCallback(async () => {
    const initData = tg()?.initData;
    if (!initData) return null;
    const auth = await api<AuthResponse>("/api/auth/telegram", { method: "POST", json: { initData } }, false);
    setToken(auth.token);
    return auth;
  }, []);

  const devLogin = useCallback(
    async (telegramId = 1) => {
      const startParam = new URLSearchParams(window.location.search).get("startapp") ?? undefined;
      const auth = await api<AuthResponse>("/api/auth/dev", { method: "POST", json: { telegramId, startParam } }, false);
      try {
        localStorage.setItem("tonfile.devUser", String(telegramId));
      } catch {}
      await finish(auth);
    },
    [finish],
  );

  useEffect(() => {
    onReauth(async () => {
      try {
        return !!(await authTelegram());
      } catch {
        return false;
      }
    });
    (async () => {
      try {
        const h = await fetch("/api/health", { cache: "no-store" }).then((r) => r.json() as Promise<Health>);
        setHealth(h);
        if (!h.ready) return setStatus("not_configured");
        for (let i = 0; i < 20 && !window.Telegram?.WebApp; i++) await new Promise((r) => setTimeout(r, 50));
        const auth = await authTelegram();
        if (auth) return await finish(auth);
        // dev mode: remember the last test identity
        if (h.devLogin) {
          let dev: string | null = null;
          try {
            dev = localStorage.getItem("tonfile.devUser");
          } catch {}
          if (dev) return await devLogin(Number(dev));
        }
        // public pages still work without a session
        const c = await api<PublicConfig>("/api/config").catch(() => null);
        setConfig(c);
        setStatus("outside");
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_configured") setStatus("not_configured");
        else {
          setError((e as Error).message);
          setStatus("error");
        }
      }
    })();
  }, [authTelegram, finish, devLogin]);

  return (
    <SessionContext.Provider value={{ status, me, config, health, error, refreshMe, setMe, devLogin }}>
      <LocaleProvider locale={locale} setLocale={setLocale}>
        {children}
      </LocaleProvider>
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
