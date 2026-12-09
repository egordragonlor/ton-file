import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "moderator");
  const status = new URL(req.url).searchParams.get("status") ?? "open";
  let q = db()
    .from("reports")
    .select("id, kind, message, status, resolution_note, created_at, resolved_at, order_id, product:products(id, slug, title, status), reporter:profiles!reports_reporter_id_fkey(username, telegram_id)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status !== "all") q = q.in("status", status === "open" ? ["open", "reviewing"] : [status]);
  const { data, error } = await q;
  if (error) throw error;
  return ok({ reports: data ?? [] });
});
