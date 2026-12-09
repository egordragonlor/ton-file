import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, forbidden, handle, ok, readJson } from "@/lib/server/http";
import { requireRole, hasRole } from "@/lib/server/session";
import { logAdmin } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

const Body = z.object({
  is_suspended: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
  role: z.enum(["user", "moderator", "admin"]).optional(),
});

/** Suspend/restore (moderator+) and change role (admin only). */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireRole(req, "moderator");
  const { id } = await ctx.params;
  const b = Body.parse(await readJson(req));
  if (id === s.profileId) throw badRequest("self", "You can't change your own account");
  const supa = db();
  const { data: target } = await supa.from("profiles").select("role").eq("id", id).single();
  if (target?.role === "admin" && !hasRole(s, "admin")) throw forbidden("Admins only");

  const update: Record<string, unknown> = {};
  if (b.is_suspended !== undefined) {
    update.is_suspended = b.is_suspended;
    update.suspended_reason = b.is_suspended ? (b.reason ?? null) : null;
  }
  if (b.role !== undefined) {
    if (!hasRole(s, "admin")) throw forbidden("Admins only");
    update.role = b.role;
  }
  const { data, error } = await supa.from("profiles").update(update).eq("id", id).select("id, role, is_suspended").single();
  if (error) throw error;
  if (b.is_suspended === true) {
    // hide their catalogue while suspended
    await supa.from("products").update({ status: "unpublished" }).eq("creator_id", id).eq("status", "published");
  }
  await logAdmin(s.profileId, b.role ? "user.role" : b.is_suspended ? "user.suspend" : "user.restore", "profile", id, b);
  return ok({ user: data });
});
