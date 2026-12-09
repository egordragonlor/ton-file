"use client";

import { clsx } from "clsx";
import { motion } from "motion/react";
import { haptic } from "@/lib/client/telegram";

export function Tabs<T extends string>({ tabs, value, onChange, id }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; id: string }) {
  return (
    <div role="tablist" className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto px-4">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => {
            haptic.select();
            onChange(t.value);
          }}
          className={clsx("relative shrink-0 rounded-full px-4 py-2 text-sm font-medium transition", value === t.value ? "text-white" : "text-white/45")}
        >
          {value === t.value && <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-full bg-white/[0.08]" transition={{ type: "spring", damping: 30, stiffness: 400 }} />}
          <span className="relative">
            {t.label}
            {t.count !== undefined && t.count > 0 && <span className="ml-1.5 text-white/40">{t.count}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
