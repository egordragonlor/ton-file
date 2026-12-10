import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { addFile, ownTransfer } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

const Body = z.object({ fileName: z.string().trim().min(1).max(200), size: z.number().int().positive() });

/** Reserve a file in the draft version and get a signed upload plan (single PUT or multipart). */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`tf-upload:${s.profileId}`, 120, 60_000);
  const { id } = await ctx.params;
  const t = await ownTransfer(s.profileId, id);
  return ok(await addFile(t, Body.parse(await readJson(req))));
});
