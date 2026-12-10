import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { ownProduct } from "@/lib/server/studio";
import { newStorageId } from "@/lib/server/ids";
import { createUploadUrl, FILES_BUCKET } from "@/lib/server/storage";
import { ALLOWED_TYPES, extensionOf } from "@/lib/shared/file-types";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const Body = z.object({
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
  /** "preview" files are watchable before payment (deliveries only); "original" files unlock after payment. */
  role: z.enum(["original", "preview"]).default("original"),
});
const PREVIEW_KINDS = new Set(["video", "image", "audio", "document"]);
const MAX_PREVIEWS = 3;

/**
 * Upload step 1: validate name/type/size, reserve a quarantined row, return a
 * one-time signed upload URL into the PRIVATE bucket. The path is random and
 * never exposed to buyers.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`upload:${s.profileId}`, 30, 60_000);
  const { id } = await ctx.params;
  const product = await ownProduct(s.profileId, id);
  if (product.status === "removed") throw badRequest("removed", "Removed by moderation");
  const b = Body.parse(await readJson(req));
  const settings = await getSettings();

  const ext = extensionOf(b.fileName);
  const type = ALLOWED_TYPES[ext];
  if (!type) throw badRequest("file_type_not_allowed", `.${ext || "?"} files are not supported`);
  if (b.role === "preview") {
    if (product.kind !== "delivery") throw badRequest("preview_not_allowed", "Previews are only for deliveries");
    if (!PREVIEW_KINDS.has(type.kind)) throw badRequest("preview_type", "A preview must be a video, image, audio or PDF file");
    const previews = ((product.files ?? []) as { role?: string }[]).filter((f) => f.role === "preview").length;
    if (previews >= MAX_PREVIEWS) throw badRequest("too_many_previews", `Max ${MAX_PREVIEWS} preview files`);
  }
  if (b.size > settings.max_file_size_mb * 1024 * 1024) throw badRequest("file_too_large", `Max file size is ${settings.max_file_size_mb} MB`);

  const supa = db();
  const { count } = await supa.from("product_files").select("id", { count: "exact", head: true }).eq("product_id", id);
  if ((count ?? 0) >= settings.max_files_per_product) throw badRequest("too_many_files", `Max ${settings.max_files_per_product} files per product`);

  const safeName = b.fileName.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").slice(-150);
  const storagePath = `${s.profileId}/${id}/${newStorageId()}.${ext}`;
  const { data, error } = await supa
    .from("product_files")
    .insert({ product_id: id, storage_path: storagePath, original_name: safeName, extension: ext, mime_type: type.mime, size_bytes: b.size, role: b.role })
    .select("id")
    .single();
  if (error) throw error;

  const uploadUrl = await createUploadUrl(FILES_BUCKET, storagePath);
  return ok({ fileId: data.id, upload: { url: uploadUrl, method: "PUT", contentType: type.mime } });
});
