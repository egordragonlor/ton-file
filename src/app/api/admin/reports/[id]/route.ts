import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { logAdmin } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

const Body = z.object({ status: z.enum(["reviewing", "resolved", "dismissed"]), note: z.string().trim().max(1000).optional() });

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireRole(req, "moderator");
  const { id } = await ctx.params;
  const b = Body.parse(await readJson(req));
  const done = b.status !== "reviewing";
  const { error } = await db()
    .from("reports")
    .update({ status: b.status, resolution_note: b.note ?? null, resolved_by: done ? s.profileId : null, resolved_at: done ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw error;
  await logAdmin(s.profileId, `report.${b.status}`, "report", id, { note: b.note });
  return ok({ ok: true });
});
