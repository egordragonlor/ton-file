import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "moderator");
  const status = new URL(req.url).searchParams.get("status");
  let q = db()
    .from("orders")
    .select("id, status, amount_stars, platform_fee_stars, referrer_amount_stars, creator_amount_stars, is_test_env, created_at, paid_at, refunded_at, refund_reason, product:products(title, slug), deal:deals(title, slug), buyer:profiles!orders_buyer_id_fkey(telegram_id, username), creator:profiles!orders_creator_id_fkey(username, telegram_id)")
    .order("created_at", { ascending: false })
    .limit(150);
  if (status && ["created", "paid", "refunded", "cancelled", "expired"].includes(status)) q = q.eq("status", status);
  else q = q.neq("status", "created");
  const { data, error } = await q;
  if (error) throw error;
  return ok({ orders: data ?? [] });
});
