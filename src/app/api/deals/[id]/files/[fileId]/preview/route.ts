import { z } from "zod";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/lib/server/supabase";
import { badRequest, conflict, handle, notFound, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { FILES_BUCKET, objectInfo, removeObjects } from "@/lib/server/storage";
import { MAX_VIDEO_PREVIEW_BYTES, ownDeal, videoPreviewUploadUrl } from "@/lib/server/deals";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; fileId: string }> };

async function videoFile(profileId: string, dealId: string, fileId: string) {
  await ownDeal(profileId, dealId);
  const { data } = await db().from("deal_files").select("id, deal_id, extension, preview_path, version:deal_versions(status)").eq("id", fileId).eq("deal_id", dealId).maybeSingle();
  if (!data) throw notFound("File not found");
  if (!["mp4", "mov", "webm"].includes(data.extension)) throw badRequest("not_video", "Only videos get a recorded preview");
  if ((data.version as unknown as { status: string } | null)?.status !== "draft") throw conflict("version_sent", "This version was already delivered");
  return data;
}

/**
 * Video previews are rendered in the freelancer's browser (reduced quality +
 * watermark, see lib/client/video-preview.ts) and uploaded here. The original
 * never leaves the private bucket for the client before payment.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const f = await videoFile(s.profileId, id, fileId);
  const { ext, size } = z.object({ ext: z.enum(["webm", "mp4"]), size: z.number().int().positive().max(MAX_VIDEO_PREVIEW_BYTES) }).parse(await readJson(req));
  void size;
  const up = await videoPreviewUploadUrl(f, ext);
  return ok({ upload: { url: up.url, method: "PUT", contentType: ext === "webm" ? "video/webm" : "video/mp4" }, path: up.path });
});

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const f = await videoFile(s.profileId, id, fileId);
  const { path } = z.object({ path: z.string().max(300) }).parse(await readJson(req));
  if (!new RegExp(`^deals/${f.deal_id}/previews/${f.id}-v\\.(webm|mp4)$`).test(path)) throw badRequest("bad_path", "Invalid preview path");
  const info = await objectInfo(FILES_BUCKET, path);
  if (!info) throw badRequest("upload_missing", "Preview upload not found");
  if (info.size > MAX_VIDEO_PREVIEW_BYTES) {
    await removeObjects(FILES_BUCKET, [path]);
    throw badRequest("too_large", "Preview is too large");
  }
  const { data: signed } = await db().storage.from(FILES_BUCKET).createSignedUrl(path, 60);
  const head = signed ? new Uint8Array(await (await fetch(signed.signedUrl, { headers: { Range: "bytes=0-4099" } })).arrayBuffer()) : null;
  const sniffed = head ? await fileTypeFromBuffer(head) : null;
  if (!sniffed || !["webm", "mkv", "mp4", "mov", "m4v"].includes(sniffed.ext)) {
    await removeObjects(FILES_BUCKET, [path]);
    throw badRequest("not_video", "Preview is not a video");
  }
  if (f.preview_path && f.preview_path !== path) await removeObjects(FILES_BUCKET, [f.preview_path]);
  await db().from("deal_files").update({ preview_path: path, preview_kind: "video" }).eq("id", f.id);
  return ok({ ok: true });
});
