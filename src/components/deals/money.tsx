"use client";

import { clsx } from "clsx";
import { useSession } from "@/lib/client/session";
import { useLocale } from "@/lib/client/i18n";
import { Stars } from "@/components/ui/stars";

const FALLBACK = { starUsd: 0.013, tonUsd: 3, tonLive: false };

export function useRates() {
  return useSession().config?.rates ?? FALLBACK;
}

export function useMoney() {
  const rates = useRates();
  const { locale } = useLocale();
  const usd = (stars: number) => stars * rates.starUsd;
  const fmtUsd = (v: number) =>
    new Intl.NumberFormat(locale === "en" ? "en-US" : locale, { style: "currency", currency: "USD", maximumFractionDigits: v >= 100 ? 0 : 2 }).format(v);
  const ton = (stars: number) => usd(stars) / rates.tonUsd;
  const fmtTon = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  return { rates, usd, ton, fmtUsd, fmtTon, starsUsd: (stars: number) => fmtUsd(usd(stars)) };
}

/** ⭐ amount with an approximate real-money hint underneath or beside it. */
export function Money({ stars, className, sub = "usd", inline = false, size = "md" }: { stars: number; className?: string; sub?: "usd" | "ton" | "both" | "none"; inline?: boolean; size?: "sm" | "md" | "lg" | "xl" }) {
  const m = useMoney();
  const hint =
    sub === "none" ? null : sub === "ton" ? `≈ ${m.fmtTon(m.ton(stars))} TON` : sub === "both" ? `≈ ${m.starsUsd(stars)} · ${m.fmtTon(m.ton(stars))} TON` : `≈ ${m.starsUsd(stars)}`;
  return (
    <span className={clsx(inline ? "inline-flex items-baseline gap-2" : "inline-flex flex-col", className)}>
      <Stars
        n={stars}
        className={clsx(
          "font-display font-semibold tracking-tight",
          size === "sm" && "text-sm",
          size === "md" && "text-base",
          size === "lg" && "text-2xl",
          size === "xl" && "text-[40px] leading-none",
        )}
      />
      {hint && <span className={clsx("tabular text-[#92929f]", size === "xl" ? "mt-2 text-sm" : "text-[11px]")}>{hint}</span>}
    </span>
  );
}
