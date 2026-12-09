import "server-only";
import { tooMany } from "./http";

/**
 * Best-effort in-memory sliding window (per server instance) for cheap abuse
 * protection on hot endpoints. Hard business limits (orders/hour, downloads/day,
 * uploads/day) are enforced against the database in the respective routes.
 */
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) throw tooMany();
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
  }
}
