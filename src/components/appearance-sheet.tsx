"use client";

import { motion } from "motion/react";
import { clsx } from "clsx";
import { Check } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/primitives";
import { THEMES, useAppearance, type ThemeId } from "@/lib/client/appearance";
import { useLocale } from "@/lib/client/i18n";
import { useD } from "@/lib/client/i18n-deals";
import { haptic } from "@/lib/client/telegram";
import type { Locale } from "@/lib/client/types";

const LANGS: { value: Locale; label: string; flag: string }[] = [
  { value: "en", label: "English", flag: "🇬🇧" },
  { value: "ru", label: "Русский", flag: "🇷🇺" },
  { value: "uk", label: "Українська", flag: "🇺🇦" },
];

/** Language + accent theme + live background, in one sheet. */
export function AppearanceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const d = useD();
  const { locale, setLocale } = useLocale();
  const { theme, setTheme, motion: moving, setMotion } = useAppearance();

  return (
    <Sheet open={open} onClose={onClose} title={d("ap.title")}>
      <div className="space-y-6 pb-2">
        <section>
          <p className="lbl mb-2.5">{d("ap.language")}</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={d("ap.language")}>
            {LANGS.map((l) => {
              const on = locale === l.value;
              return (
                <button
                  key={l.value}
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    haptic.select();
                    setLocale(l.value);
                  }}
                  className={clsx(
                    "relative flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-[13px] font-medium transition active:scale-[0.97]",
                    on ? "border-transparent text-white" : "border-white/[0.07] bg-white/[0.03] text-white/55",
                  )}
                >
                  {on && <motion.span layoutId="ap-lang" className="absolute inset-0 rounded-2xl border border-violet-400/60 bg-violet-500/15" transition={{ type: "spring", damping: 28, stiffness: 380 }} />}
                  <span className="relative text-2xl leading-none">{l.flag}</span>
                  <span className="relative">{l.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <p className="lbl mb-2.5">{d("ap.theme")}</p>
          <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label={d("ap.theme")}>
            {THEMES.map((t) => {
              const on = theme === t.id;
              return (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    haptic.select();
                    setTheme(t.id as ThemeId);
                  }}
                  className="group flex flex-col items-center gap-1.5"
                >
                  <span className={clsx("relative block size-[60px] overflow-hidden rounded-[20px] transition duration-300 group-active:scale-95", on ? "ring-2 ring-white/90 ring-offset-2 ring-offset-[#111116]" : "ring-1 ring-white/10")}>
                    <span
                      className="swatch-flow absolute -inset-3"
                      style={{ background: `radial-gradient(circle at 25% 25%, ${t.a1}, transparent 60%), radial-gradient(circle at 80% 75%, ${t.a2}, transparent 60%), radial-gradient(circle at 70% 20%, ${t.a3}99, transparent 50%), #0d0d13` }}
                    />
                    {on && (
                      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute inset-0 grid place-items-center">
                        <span className="grid size-6 place-items-center rounded-full bg-black/45 backdrop-blur">
                          <Check className="size-3.5 text-white" strokeWidth={3} />
                        </span>
                      </motion.span>
                    )}
                  </span>
                  <span className={clsx("text-[11px] transition", on ? "text-white" : "text-white/45")}>{d(`ap.t.${t.id}` as "ap.t.violet")}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card-solid flex items-center gap-3 rounded-[20px] p-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{d("ap.motion")}</p>
            <p className="mt-0.5 text-xs text-[#92929f]">{d("ap.motionHint")}</p>
          </div>
          <Toggle checked={moving} onChange={setMotion} />
        </section>

        <section aria-hidden className="live-border overflow-hidden rounded-[22px] bg-[linear-gradient(140deg,color-mix(in_srgb,var(--a1)_22%,#12121a),#12121a_50%,color-mix(in_srgb,var(--a2)_16%,#12121a))] p-4">
          <p className="lbl">{d("ap.preview")}</p>
          <p className="gradient-text mt-2 font-display text-2xl font-semibold tracking-tight">TON FILE</p>
          <div className="mt-3 flex gap-2">
            <span className="accent-bg rounded-xl px-3 py-2 text-xs font-semibold">{d("cl.approvePay")}</span>
            <span className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs">{d("cl.requestRevisions")}</span>
          </div>
        </section>
      </div>
    </Sheet>
  );
}
