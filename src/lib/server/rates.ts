import "server-only";
import { getSettings } from "./settings";

/**
 * Conversion helpers so people see Stars in real money.
 *  - star_usd: what one Star is worth when withdrawn (platform setting, ≈ $0.013)
 *  - ton_usd : live TON price (cached 10 min), falls back to the admin setting
 * Values are estimates for display only; payments are always in integer Stars.
 */
let cache: { tonUsd: number; at: number } | null = null;
const TTL = 10 * 60 * 1000;

async function liveTonUsd(): Promise<number | null> {
  if (cache && Date.now() - cache.at < TTL) return cache.tonUsd;
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd", {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    const json = (await res.json()) as { "the-open-network"?: { usd?: number } };
    const v = json["the-open-network"]?.usd;
    if (typeof v === "number" && v > 0) {
      cache = { tonUsd: v, at: Date.now() };
      return v;
    }
  } catch {
    /* offline or rate-limited: use fallback */
  }
  return null;
}

export async function getRates() {
  const s = await getSettings();
  const live = await liveTonUsd();
  return { starUsd: Number(s.star_usd_rate), tonUsd: live ?? Number(s.ton_usd_fallback), tonLive: live !== null };
}

/** Stars needed so the freelancer's gross matches an amount in USD or TON (rounded up). */
export function toStars(amount: number, currency: "USD" | "TON" | "XTR", rates: { starUsd: number; tonUsd: number }) {
  if (currency === "XTR") return Math.round(amount);
  const usd = currency === "USD" ? amount : amount * rates.tonUsd;
  return Math.max(1, Math.ceil(usd / rates.starUsd));
}
