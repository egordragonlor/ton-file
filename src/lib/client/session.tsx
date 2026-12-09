"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, onReauth, setToken } from "./api";
import { tg } from "./telegram";
import { parseStartParam } from "../shared/links";
import type { Me, PublicConfig } from "./types";

type Status = "loading" | "ready" | "outside" | "not_configured" | "error";

interface Health {
  ready: boolean;
  groups: Record<string, string[]>;
  warnings: string[];
  devLogin: boolean;
  network: string;
}

interface Ctx {
  status: Status;
  me: Me | null;
  config: PublicConfig | null;
  health: Health | null;
  error: string | null;
  refreshMe: () => Promise<void>;
  devLogin: () => Promise<void>;
}

const SessionContext = createContext<Ctx | null>(null);

interface AuthResponse {
  token: string;
  startParam: string | null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const routed = useRef(false);

  const refreshMe = useCallback(async () => {
    setMe(await api<Me>("/api/me"));
  }, []);

  const routeStartParam = useCallback(
    (startParam: string | null) => {
      if (routed.current) return;
      routed.current = true;
      const { slug } = parseStartParam(startParam);
      let handled = false;
      try {
        handled = sessionStorage.getItem("tonfile.startRouted") === startParam;
        if (startParam) sessionStorage.setItem("tonfile.startRouted", startParam);
      } catch {}
      if (slug && !handled) router.replace(`/f/${slug}`);
    },
    [router],
  );

  const finish = useCallback(
    async (auth: AuthResponse) => {
      setToken(auth.token);
      const [m, c] = await Promise.all([api<Me>("/api/me"), api<PublicConfig>("/api/config")]);
      setMe(m);
      setConfig(c);
      setStatus("ready");
      routeStartParam(auth.startParam);
    },
    [routeStartParam],
  );

  const authTelegram = useCallback(async () => {
    const initData = tg()?.initData;
    if (!initData) return false;
    const auth = await api<AuthResponse>("/api/auth/telegram", { method: "POST", json: { initData } }, false);
    setToken(auth.token);
    return auth;
  }, []);

  const devLogin = useCallback(async () => {
    const ref = new URLSearchParams(window.location.search).get("ref") ?? undefined;
    const auth = await api<AuthResponse>("/api/auth/dev", { method: "POST", json: { ref } }, false);
    await finish(auth);
  }, [finish]);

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
        if (!h.ready) {
          setStatus("not_configured");
          return;
        }
        // Wait briefly for telegram-web-app.js (loaded beforeInteractive, but be safe)
        for (let i = 0; i < 20 && !window.Telegram?.WebApp; i++) await new Promise((r) => setTimeout(r, 50));
        const auth = await authTelegram();
        if (auth) return await finish(auth);
        setStatus("outside");
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_configured") setStatus("not_configured");
        else {
          setError((e as Error).message);
          setStatus("error");
        }
      }
    })();
  }, [authTelegram, finish]);

  return (
    <SessionContext.Provider value={{ status, me, config, health, error, refreshMe, devLogin }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
