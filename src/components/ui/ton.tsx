import { clsx } from "clsx";
import { formatTon } from "@/lib/shared/ton-amount";

/** Generic crystal glyph used as the TON currency mark. */
export function TonGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={clsx("inline-block", className)} aria-hidden>
      <defs>
        <linearGradient id="tg-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#60a5fa" />
        </linearGradient>
      </defs>
      <path d="M4 6.5h16L12 21 4 6.5Z" fill="url(#tg-g)" opacity=".2" />
      <path d="M4 6.5h16L12 21 4 6.5Zm8 0V21" stroke="url(#tg-g)" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function Ton({ nano, className, decimals = 4, glyph = true }: { nano: string | bigint; className?: string; decimals?: number; glyph?: boolean }) {
  return (
    <span className={clsx("inline-flex items-baseline gap-1 tabular-nums", className)}>
      {glyph && <TonGlyph className="size-[0.85em] self-center" />}
      {formatTon(nano, decimals)}
      <span className="text-[0.7em] font-medium text-white/40">TON</span>
    </span>
  );
}
