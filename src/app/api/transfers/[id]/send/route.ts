import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ownTransfer, sendVersion } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** Send the draft version — v1 activates the link, later versions replace the current one. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const { note } = z.object({ note: z.string().trim().max(2000).nullable().optional() }).parse(await readJson(req));
  return ok(await sendVersion(await ownTransfer(s.profileId, id), note || null));
});
