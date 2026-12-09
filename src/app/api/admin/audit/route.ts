import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "admin");
  const { data, error } = await db()
    .from("admin_actions")
    .select("id, action, target_type, target_id, details, created_at, admin:profiles!admin_actions_admin_id_fkey(username, telegram_id)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ok({ actions: data ?? [] });
});
