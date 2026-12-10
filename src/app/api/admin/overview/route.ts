import { db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const s = await requireRole(req, "moderator");
  const supa = db();
  const since = new Date(Date.now() - 14 * 86400_000).toISOString();
  const [{ data: stats, error }, { data: recent }, { count: transfers }] = await Promise.all([
    supa.rpc("admin_stats"),
    supa.from("orders").select("paid_at, amount_stars, platform_fee_stars, referrer_amount_stars").eq("status", "paid").gt("paid_at", since),
    supa.from("deals").select("id", { count: "exact", head: true }),
  ]);
  if (error) throw error;
  const days: Record<string, { gross: number; fees: number; orders: number }> = {};
  for (let i = 13; i >= 0; i--) days[new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10)] = { gross: 0, fees: 0, orders: 0 };
  for (const o of recent ?? []) {
    const d = o.paid_at?.slice(0, 10);
    if (d && days[d]) {
      days[d].gross += o.amount_stars;
      days[d].fees += o.platform_fee_stars - o.referrer_amount_stars;
      days[d].orders += 1;
    }
  }
  return ok({ role: s.role, stats: { ...(stats as Record<string, unknown>), transfers: transfers ?? 0 }, testEnv: env.telegramTestEnv(), daily: Object.entries(days).map(([date, v]) => ({ date, ...v })) });
});
