import { db } from "@/lib/server/supabase";
import { badRequest, conflict, handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { FILES_BUCKET, objectInfo, removeObjects } from "@/lib/server/storage";
import { scanUploadedFile } from "@/lib/server/scan";
import { makeImagePreview, ownDeal } from "@/lib/server/deals";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string; fileId: string }> };

async function ownFile(profileId: string, dealId: string, fileId: string) {
  const deal = await ownDeal(profileId, dealId);
  const { data } = await db()
    .from("deal_files")
    .select("*, version:deal_versions(status)")
    .eq("id", fileId)
    .eq("deal_id", dealId)
    .maybeSingle();
  if (!data) throw notFound("File not found");
  return { deal, file: data };
}

/** Upload step 2: confirm size, quarantine-scan, build a watermarked preview for images. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const { deal, file: f } = await ownFile(s.profileId, id, fileId);
  const supa = db();

  const info = await objectInfo(FILES_BUCKET, f.storage_path);
  if (!info) throw badRequest("upload_missing", "Upload not found in storage — please retry");
  if (info.size && info.size !== Number(f.size_bytes)) {
    await removeObjects(FILES_BUCKET, [f.storage_path]);
    await supa.from("deal_files").delete().eq("id", f.id);
    throw badRequest("size_mismatch", "Uploaded size doesn't match");
  }
  const scan = await scanUploadedFile(f);
  if (scan.status === "rejected") {
    await removeObjects(FILES_BUCKET, [f.storage_path]);
    await supa.from("deal_files").delete().eq("id", f.id);
    throw badRequest("file_rejected", scan.note);
  }
  let preview: Awaited<ReturnType<typeof makeImagePreview>> = null;
  if (scan.status === "clean") {
    const fl = deal.freelancer as { first_name?: string; username?: string };
    preview = await makeImagePreview(f, fl?.username ? `@${fl.username}` : (fl?.first_name ?? "TON FILE")).catch((e) => {
      console.warn("[deals] preview failed", (e as Error).message);
      return null;
    });
  }
  const { data, error } = await supa
    .from("deal_files")
    .update({
      uploaded_at: new Date().toISOString(),
      scan_status: scan.status,
      scan_note: scan.note,
      ...(preview ? { preview_path: preview.previewPath, preview_kind: "image", width: preview.width, height: preview.height } : {}),
    })
    .eq("id", f.id)
    .select("id, original_name, extension, size_bytes, scan_status, scan_note, preview_kind")
    .single();
  if (error) throw error;
  return ok({ file: data });
});

/** Remove a file from the unsent draft version. Delivered versions are immutable. */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const { file: f } = await ownFile(s.profileId, id, fileId);
  if ((f.version as { status: string } | null)?.status !== "draft") throw conflict("version_sent", "Files of a delivered version can't be removed");
  await removeObjects(FILES_BUCKET, [f.storage_path, ...(f.preview_path ? [f.preview_path] : [])]);
  await db().from("deal_files").delete().eq("id", f.id);
  return ok({ deleted: true });
});
