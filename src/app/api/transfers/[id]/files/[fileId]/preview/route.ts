import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { Parts } from "@/lib/server/transfer-input";
import { confirmVideoPreview, ownTransfer, videoPreviewPlan } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; fileId: string }> };

/** Upload plan for the browser-rendered video preview. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const { size } = z.object({ size: z.number().int().positive() }).parse(await readJson(req));
  return ok(await videoPreviewPlan(await ownTransfer(s.profileId, id), fileId, size));
});

/** Confirm the uploaded preview. */
export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const b = z
    .object({
      path: z.string().max(300),
      duration: z.number().nonnegative().max(86400).optional(),
      width: z.number().int().positive().max(10000).optional(),
      height: z.number().int().positive().max(10000).optional(),
      uploadId: z.string().max(500).optional(),
      parts: Parts.optional(),
    })
    .parse(await readJson(req));
  return ok(await confirmVideoPreview(await ownTransfer(s.profileId, id), fileId, b));
});
