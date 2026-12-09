"use client";

import { useState } from "react";

/** Minimal accessible bar chart for daily series. */
export function Bars({ data, label, height = 96, format }: { data: { date: string; value: number }[]; label: string; height?: number; format?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const i = hover ?? data.length - 1;
  return (
    <figure aria-label={label}>
      <figcaption className="mb-2 flex justify-between text-xs text-white/45">
        <span>{new Date(data[i].date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
        <span className="tabular-nums text-white/80">{format ? format(data[i].value) : data[i].value}</span>
      </figcaption>
      <div className="flex items-end gap-[3px]" style={{ height }} onMouseLeave={() => setHover(null)}>
        {data.map((d, idx) => (
          <button
            key={d.date}
            aria-label={`${d.date}: ${d.value}`}
            onMouseEnter={() => setHover(idx)}
            onTouchStart={() => setHover(idx)}
            className="relative h-full flex-1"
          >
            <span
              className={`absolute inset-x-0 bottom-0 rounded-t-[3px] transition-all ${idx === i ? "bg-gradient-to-t from-violet-500 to-sky-300" : "bg-gradient-to-t from-violet-700/50 to-blue-500/60"}`}
              style={{ height: `${d.value ? Math.max(5, (d.value / max) * 100) : 2}%`, opacity: d.value ? 1 : 0.25 }}
            />
          </button>
        ))}
      </div>
    </figure>
  );
}
