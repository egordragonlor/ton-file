import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "moderator");
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/[%,()]/g, "").slice(0, 40);
  let query = db()
    .from("profiles")
    .select("id, telegram_id, username, first_name, last_name, role, is_suspended, suspended_reason, created_at, last_seen_at, creator_profiles(handle)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (q) query = /^\d+$/.test(q) ? query.eq("telegram_id", Number(q)) : query.or(`username.ilike.%${q}%,first_name.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) throw error;
  return ok({ users: data ?? [] });
});
