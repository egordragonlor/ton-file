"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Appearance: accent theme (drives the animated background gradient, buttons
 * and highlights through CSS variables --a1/--a2/--a3) and whether the
 * background moves. Stored per device in localStorage and applied before first
 * paint by APPEARANCE_BOOT (see layout.tsx), so there is no colour flash.
 */
export const THEMES = [
  { id: "violet", a1: "#8b5cf6", a2: "#38bdf8", a3: "#6d7cf8" },
  { id: "aurora", a1: "#10b981", a2: "#22d3ee", a3: "#a3e635" },
  { id: "sunset", a1: "#f97316", a2: "#ec4899", a3: "#facc15" },
  { id: "ocean", a1: "#3b82f6", a2: "#06b6d4", a3: "#6366f1" },
  { id: "rose", a1: "#f43f5e", a2: "#a855f7", a3: "#fb7185" },
  { id: "lime", a1: "#a3e635", a2: "#22d3ee", a3: "#4ade80" },
  { id: "mono", a1: "#e4e4e7", a2: "#71717a", a3: "#a1a1aa" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

const THEME_KEY = "tonfile.theme";
const MOTION_KEY = "tonfile.motion";

/** Inline script for <head>: applies the saved theme before React hydrates. */
export const APPEARANCE_BOOT = `try{var t=localStorage.getItem("${THEME_KEY}");var m=localStorage.getItem("${MOTION_KEY}");var d=document.documentElement;if(t)d.dataset.theme=t;d.dataset.motion=m==="off"?"off":"on";}catch(e){}`;

export function themeById(id: string | null | undefined) {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

interface Ctx {
  theme: ThemeId;
  motion: boolean;
  setTheme: (t: ThemeId) => void;
  setMotion: (on: boolean) => void;
}
const AppearanceCtx = createContext<Ctx>({ theme: "violet", motion: true, setTheme: () => {}, setMotion: () => {} });

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>("violet");
  const [motion, setMotionState] = useState(true);

  useEffect(() => {
    try {
      setThemeState(themeById(localStorage.getItem(THEME_KEY)).id);
      setMotionState(localStorage.getItem(MOTION_KEY) !== "off");
    } catch {}
  }, []);

  const setTheme = useCallback((t: ThemeId) => {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {}
  }, []);

  const setMotion = useCallback((on: boolean) => {
    setMotionState(on);
    document.documentElement.dataset.motion = on ? "on" : "off";
    try {
      localStorage.setItem(MOTION_KEY, on ? "on" : "off");
    } catch {}
  }, []);

  return <AppearanceCtx.Provider value={{ theme, motion, setTheme, setMotion }}>{children}</AppearanceCtx.Provider>;
}

export const useAppearance = () => useContext(AppearanceCtx);

/** Text colour that reads on the accent (dark on light themes). */
export function accentInk() {
  if (typeof document === "undefined") return "#ffffff";
  const id = themeById(document.documentElement.dataset.theme).id;
  return id === "mono" || id === "lime" ? "#0b0b10" : "#ffffff";
}

/** Current accent as hex, for APIs that need a literal colour (Telegram MainButton). */
export function accentHex() {
  if (typeof document === "undefined") return THEMES[0].a1;
  return themeById(document.documentElement.dataset.theme).a1;
}
