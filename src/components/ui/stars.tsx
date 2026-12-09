import { clsx } from "clsx";

/** Generic gold star glyph for Telegram Stars amounts. */
export function StarGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={clsx("inline-block shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id="star-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#f5a524" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.6l2.75 5.8 6.35.78-4.67 4.38 1.2 6.29L12 16.77l-5.63 3.08 1.2-6.29L2.9 9.18l6.35-.78L12 2.6z"
        fill="url(#star-g)"
        stroke="#f59e0b"
        strokeWidth=".6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Stars({ n, className, glyph = true, signed = false }: { n: number; className?: string; glyph?: boolean; signed?: boolean }) {
  const v = Math.abs(n).toLocaleString("en-US").replace(/,/g, " ");
  return (
    <span className={clsx("inline-flex items-center gap-1 tabular-nums", className)}>
      {glyph && <StarGlyph className="size-[0.95em]" />}
      {signed && n > 0 ? "+" : n < 0 ? "−" : ""}
      {v}
    </span>
  );
}
