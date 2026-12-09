import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { handle, ok, unauthorized } from "@/lib/server/http";
import { verifyPurchase } from "@/lib/server/payments";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Safety net for payments whose buyer closed the app before confirmation.
 * Re-checks open/expired intents from the last 24h. Vercel Cron calls this
 * with "Authorization: Bearer $CRON_SECRET"; you can also hit it from any
 * external scheduler for a tighter interval.
 */
export const GET = handle(async (req: Request) => {
  const expected = Buffer.from(`Bearer ${env.cronSecret()}`);
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) throw unauthorized();

  const { data } = await db()
    .from("purchases")
    .select("id")
    .in("status", ["pending", "partial", "expired"])
    .gt("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
    .order("created_at", { ascending: true })
    .limit(40);

  const results: Record<string, string> = {};
  const started = Date.now();
  for (const p of data ?? []) {
    if (Date.now() - started > 50_000) break;
    try {
      results[p.id] = (await verifyPurchase(p.id, { force: true })).status;
    } catch (e) {
      results[p.id] = `error: ${(e as Error).message}`;
    }
  }
  return ok({ checked: Object.keys(results).length, results });
});
