"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { animate, motion, useReducedMotion } from "motion/react";
import QRCode from "qrcode";
import { useT, type TKey } from "@/lib/client/i18n";
import type { DeliveryStatus, Product } from "@/lib/client/types";
import { FileIcon } from "./ui/file-icon";

/* -------------------------------------------------------------------------- */
/* Status                                                                      */
/* -------------------------------------------------------------------------- */

const STATUS_TONE: Record<DeliveryStatus, { dot: string; text: string; ring: string; pulse?: boolean }> = {
  draft: { dot: "bg-white/40", text: "text-white/60", ring: "border-white/10 bg-white/[0.03]" },
  processing: { dot: "bg-sky-400", text: "text-sky-300", ring: "border-sky-400/20 bg-sky-400/[0.06]", pulse: true },
  awaiting_payment: { dot: "bg-amber-300", text: "text-amber-200", ring: "border-amber-300/20 bg-amber-300/[0.06]", pulse: true },
  paid: { dot: "bg-violet-400", text: "text-violet-200", ring: "border-violet-400/25 bg-violet-500/[0.08]" },
  delivered: { dot: "bg-emerald-400", text: "text-emerald-300", ring: "border-emerald-400/20 bg-emerald-400/[0.06]" },
  expired: { dot: "bg-rose-400/80", text: "text-rose-300/90", ring: "border-rose-400/15 bg-rose-400/[0.05]" },
  archived: { dot: "bg-white/25", text: "text-white/45", ring: "border-white/[0.07] bg-transparent" },
};

export function StatusPill({ status, className }: { status: DeliveryStatus; className?: string }) {
  const t = useT();
  const s = STATUS_TONE[status];
  return (
    <span className={clsx("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium", s.ring, s.text, className)}>
      <span className="relative flex size-1.5">
        {s.pulse && <span className={clsx("absolute inline-flex size-full animate-ping rounded-full opacity-60", s.dot)} />}
        <span className={clsx("relative inline-flex size-1.5 rounded-full", s.dot)} />
      </span>
      {t(`ds.${status}` as TKey)}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Numbers                                                                     */
/* -------------------------------------------------------------------------- */

/** Counts up to `value` once on mount and eases to new values afterwards. */
export const spaced = (n: number) => Math.round(n).toLocaleString("en-US").replace(/,/g, " ");

export function CountUp({ value, format = spaced }: { value: number; format?: (n: number) => string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const fmt = useRef(format);
  fmt.current = format;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = fmt.current(value);
      return;
    }
    const c = animate(from.current, value, {
      duration: 0.9,
      ease: [0.2, 0.7, 0.2, 1],
      onUpdate: (v) => (el.textContent = fmt.current(v)),
    });
    from.current = value;
    return () => c.stop();
  }, [value, reduce]);
  return <span ref={ref} className="tabular-nums">{fmt.current(0)}</span>;
}

export function Stat({ label, value, sub, icon, delay = 0, accent }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; delay?: number; accent?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}
      className={clsx("panel relative overflow-hidden rounded-[18px] p-4", accent && "gradient-border")}
    >
      {accent && <span className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-violet-500/20 blur-2xl" />}
      <div className="relative flex items-center justify-between">
        <span className="hud-label">{label}</span>
        {icon && <span className="text-white/30">{icon}</span>}
      </div>
      <div className="relative mt-3 font-display text-[26px] font-semibold leading-none tracking-tight">{value}</div>
      {sub && <div className="relative mt-2 text-[11px] text-[#858596]">{sub}</div>}
    </motion.div>
  );
}

export function Meter({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className={clsx("h-1 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <motion.div
        className="h-full rounded-full bg-[linear-gradient(90deg,#8b5cf6,#38bdf8)]"
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(pct * 100, value > 0 ? 3 : 0)}%` }}
        transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }}
      />
    </div>
  );
}

/** Thin 30-day bar chart. Each bar grows in sequence. */
export function SparkBars({ values, height = 56, className, label }: { values: number[]; height?: number; className?: string; label?: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className={clsx("flex items-end gap-[3px]", className)} style={{ height }} role="img" aria-label={label}>
      {values.map((v, i) => (
        <motion.span
          key={i}
          className={clsx("flex-1 rounded-[2px]", v > 0 ? "bg-[linear-gradient(180deg,#a78bfa,#8b5cf6_60%,rgba(139,92,246,0.35))]" : "bg-white/[0.06]")}
          initial={{ height: 2 }}
          animate={{ height: v > 0 ? Math.max(4, (v / max) * height) : 2 }}
          transition={{ delay: 0.15 + i * 0.012, duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
        />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* QR                                                                          */
/* -------------------------------------------------------------------------- */

export function QR({ value, size = 168, className }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b0b12", light: "#00000000" } })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(null));
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div className={clsx("relative rounded-[18px] bg-white p-3", className)} style={{ width: size + 24, height: size + 24 }}>
      {svg ? (
        // The SVG is generated locally by the qrcode library from our own link.
        <div className="size-full [&>svg]:size-full" role="img" aria-label="QR code" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="skeleton size-full rounded-lg" />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Thumbnails                                                                  */
/* -------------------------------------------------------------------------- */

export function DeliveryThumb({ d, className }: { d: Pick<Product, "cover_url" | "files" | "title">; className?: string }) {
  const ext = d.files[0]?.extension ?? "mp4";
  return (
    <div className={clsx("relative shrink-0 overflow-hidden bg-[#101017]", className)}>
      {d.cover_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={d.cover_url} alt="" className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center bg-[radial-gradient(120%_90%_at_20%_0%,rgba(139,92,246,0.35),transparent_60%),radial-gradient(90%_80%_at_100%_100%,rgba(56,189,248,0.18),transparent_60%)]">
          <FileIcon ext={ext} size="sm" />
        </div>
      )}
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/[0.07]" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Success                                                                     */
/* -------------------------------------------------------------------------- */

/** Payment / publish confirmation: rings expand, the check draws itself. */
export function SuccessMark({ size = 112, tone = "emerald" }: { size?: number; tone?: "emerald" | "violet" }) {
  const c = tone === "emerald" ? { fill: "from-emerald-300 to-emerald-500", ring: "border-emerald-300/40", glow: "bg-emerald-400/30" } : { fill: "from-violet-300 to-violet-600", ring: "border-violet-300/40", glow: "bg-violet-500/30" };
  return (
    <div className="relative grid place-items-center" style={{ width: size * 2, height: size * 2 }}>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className={clsx("absolute rounded-full border", c.ring)}
          style={{ width: size, height: size }}
          initial={{ scale: 0.8, opacity: 0.8 }}
          animate={{ scale: 2, opacity: 0 }}
          transition={{ delay: 0.25 + i * 0.25, duration: 1.4, ease: [0.2, 0.7, 0.2, 1] }}
        />
      ))}
      <span className={clsx("absolute rounded-full blur-2xl", c.glow)} style={{ width: size * 1.2, height: size * 1.2 }} />
      <motion.div
        className={clsx("relative grid place-items-center rounded-full bg-gradient-to-br shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]", c.fill)}
        style={{ width: size, height: size }}
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", damping: 14, stiffness: 220 }}
      >
        <svg viewBox="0 0 24 24" style={{ width: size * 0.46, height: size * 0.46 }} fill="none" aria-hidden>
          <motion.path
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke="white"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ delay: 0.25, duration: 0.5, ease: "easeOut" }}
          />
        </svg>
      </motion.div>
    </div>
  );
}

/** Small label/value row used in detail panels. */
export function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
      <span className="shrink-0 text-[#858596]">{label}</span>
      <span className={clsx("min-w-0 truncate text-right", mono && "font-mono text-[12px] text-white/80")}>{children}</span>
    </div>
  );
}
