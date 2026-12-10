"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

/** Circular HUD progress: gradient arc, tick marks and a slow rotating scan ring. */
export function UploadRing({ value, size = 196, children }: { value: number; size?: number; children?: ReactNode }) {
  const r = size / 2 - 14;
  const c = 2 * Math.PI * r;
  const ticks = 60;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" aria-hidden>
        <defs>
          <linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c4b5fd" />
            <stop offset="0.5" stopColor="#8b5cf6" />
            <stop offset="1" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        {Array.from({ length: ticks }).map((_, i) => {
          const a = (i / ticks) * Math.PI * 2 - Math.PI / 2;
          const on = i / ticks <= value;
          const r1 = size / 2 - 2;
          const r2 = size / 2 - (i % 5 === 0 ? 8 : 5);
          return (
            <line
              key={i}
              x1={size / 2 + Math.cos(a) * r1}
              y1={size / 2 + Math.sin(a) * r1}
              x2={size / 2 + Math.cos(a) * r2}
              y2={size / 2 + Math.sin(a) * r2}
              stroke={on ? "rgba(167,139,250,0.9)" : "rgba(255,255,255,0.10)"}
              strokeWidth={1.2}
            />
          );
        })}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={4} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ring-g)"
          strokeWidth={4}
          strokeLinecap="round"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - Math.min(1, Math.max(0, value))) }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ filter: "drop-shadow(0 0 8px rgba(139,92,246,0.7))" }}
        />
      </svg>
      <div className="absolute inset-[26px] rounded-full border border-dashed border-white/[0.08] animate-spin-slow" aria-hidden />
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
