import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const Patch = z.object({ status: z.enum(["blocked", "active"]) });

/** Moderation: block (removes access for everyone) or restore a file. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const { id } = await ctx.params;
  const { status } = Patch.parse(await readJson(req));
  const { data, error } = await db().from("files").update({ status }).eq("id", id).select("id, status").single();
  if (error) throw error;
  return ok({ file: data });
});
