import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Raw Telegram payment events (charges and refunds), newest first. */
export const GET = handle(async (req: Request) => {
  await requireRole(req, "admin");
  const { data, error } = await db()
    .from("payments")
    .select("id, order_id, kind, telegram_payment_charge_id, currency, total_amount, telegram_user_id, outcome, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ok({ payments: data ?? [] });
});
