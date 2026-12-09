import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ownProduct } from "@/lib/server/studio";
import { newStorageId } from "@/lib/server/ids";
import { createUploadUrl, IMAGES_BUCKET, publicImageUrl } from "@/lib/server/storage";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, extensionOf } from "@/lib/shared/file-types";

export const dynamic = "force-dynamic";

const Body = z.object({ fileName: z.string().max(200), size: z.number().int().positive() });

/** Cover/preview image upload URL (public bucket; images only, 5 MB, max 6 per product). */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  await ownProduct(s.profileId, id);
  const b = Body.parse(await readJson(req));
  const ext = extensionOf(b.fileName);
  const mime = IMAGE_TYPES[ext];
  if (!mime) throw badRequest("image_type", "Use PNG, JPG, WEBP or GIF");
  if (b.size > MAX_IMAGE_BYTES) throw badRequest("image_too_large", "Max image size is 5 MB");
  const supa = db();
  const { count } = await supa.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", id);
  if ((count ?? 0) >= 6) throw badRequest("too_many_images", "Max 6 images");
  const path = `${id}/${newStorageId()}.${ext}`;
  const url = await createUploadUrl(IMAGES_BUCKET, path);
  const { data, error } = await supa
    .from("product_images")
    .insert({ product_id: id, storage_path: path, public_url: publicImageUrl(path), sort: count ?? 0 })
    .select("id, public_url")
    .single();
  if (error) throw error;
  return ok({ image: data, upload: { url, method: "PUT", contentType: mime } });
});
