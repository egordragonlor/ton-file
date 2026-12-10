import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { addComment, ownTransfer } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** Creator replies in the review thread. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const b = z.object({ fileId: z.string().uuid().nullable().optional(), timecode: z.number().nonnegative().max(86400).nullable().optional(), body: z.string().trim().min(1).max(2000) }).parse(await readJson(req));
  const t = await ownTransfer(s.profileId, id);
  return ok({ id: await addComment(t, { fileId: b.fileId ?? null, timecode: b.timecode ?? null, body: b.body, name: null }, "freelancer") });
});
