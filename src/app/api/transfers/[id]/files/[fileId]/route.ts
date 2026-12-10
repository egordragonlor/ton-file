import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { Parts } from "@/lib/server/transfer-input";
import { completeFile, deleteFile, downloadUrl, ownTransfer } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string; fileId: string }> };

/** Upload finished: complete multipart, verify size, check content, build image preview. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const t = await ownTransfer(s.profileId, id);
  const { parts } = z.object({ parts: Parts.optional() }).parse(await readJson(req));
  return ok({ file: await completeFile(t, fileId, parts) });
});

/** Creator's own download of an original. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const t = await ownTransfer(s.profileId, id);
  return ok(await downloadUrl(t, fileId, "creator"));
});

export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  await deleteFile(await ownTransfer(s.profileId, id), fileId);
  return ok({ deleted: true });
});
