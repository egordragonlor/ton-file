import { db } from "@/lib/server/supabase";
import { badRequest, handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ownProduct } from "@/lib/server/studio";
import { FILES_BUCKET, objectInfo, removeObjects } from "@/lib/server/storage";
import { scanUploadedFile } from "@/lib/server/scan";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string; fileId: string }> };

async function ownFile(profileId: string, productId: string, fileId: string) {
  await ownProduct(profileId, productId);
  const { data } = await db().from("product_files").select("*").eq("id", fileId).eq("product_id", productId).maybeSingle();
  if (!data) throw notFound("File not found");
  return data;
}

/** Upload step 2: confirm the object exists with the declared size, then quarantine-scan it. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const f = await ownFile(s.profileId, id, fileId);
  const supa = db();

  const info = await objectInfo(FILES_BUCKET, f.storage_path);
  if (!info) throw badRequest("upload_missing", "Upload not found in storage — please retry");
  if (info.size && info.size !== Number(f.size_bytes)) {
    await removeObjects(FILES_BUCKET, [f.storage_path]);
    await supa.from("product_files").delete().eq("id", f.id);
    throw badRequest("size_mismatch", "Uploaded size doesn't match");
  }

  const scan = await scanUploadedFile(f);
  if (scan.status === "rejected") {
    await removeObjects(FILES_BUCKET, [f.storage_path]);
    await supa.from("product_files").delete().eq("id", f.id);
    throw badRequest("file_rejected", scan.note);
  }
  const { data, error } = await supa
    .from("product_files")
    .update({ uploaded_at: new Date().toISOString(), scan_status: scan.status, scan_note: scan.note })
    .eq("id", f.id)
    .select("id, original_name, extension, size_bytes, scan_status, scan_note")
    .single();
  if (error) throw error;
  return ok({ file: data });
});

export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, fileId } = await ctx.params;
  const f = await ownFile(s.profileId, id, fileId);
  const supa = db();
  const { count } = await supa.from("orders").select("id", { count: "exact", head: true }).eq("product_id", id).eq("status", "paid");
  if ((count ?? 0) > 0) throw badRequest("has_buyers", "Buyers already own this file — upload a new version instead of deleting it");
  await removeObjects(FILES_BUCKET, [f.storage_path]);
  await supa.from("product_files").delete().eq("id", f.id);
  return ok({ deleted: true });
});
