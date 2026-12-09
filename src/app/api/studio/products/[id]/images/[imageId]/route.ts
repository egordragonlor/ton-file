import { fileTypeFromBuffer } from "file-type";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ownProduct } from "@/lib/server/studio";
import { IMAGES_BUCKET, objectInfo, removeObjects } from "@/lib/server/storage";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; imageId: string }> };

/** Confirm an image upload: must exist and really be an image (magic bytes). */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, imageId } = await ctx.params;
  await ownProduct(s.profileId, id);
  const supa = db();
  const { data: img } = await supa.from("product_images").select("*").eq("id", imageId).eq("product_id", id).maybeSingle();
  if (!img) throw notFound();
  const info = await objectInfo(IMAGES_BUCKET, img.storage_path);
  const head = info ? new Uint8Array(await (await fetch(img.public_url, { headers: { Range: "bytes=0-4099" }, cache: "no-store" })).arrayBuffer()) : null;
  const t = head ? await fileTypeFromBuffer(head) : undefined;
  if (!info || !t || !["png", "jpg", "webp", "gif"].includes(t.ext)) {
    await removeObjects(IMAGES_BUCKET, [img.storage_path]);
    await supa.from("product_images").delete().eq("id", img.id);
    throw badRequest("invalid_image", "That file isn't a valid image");
  }
  return ok({ image: { id: img.id, url: img.public_url } });
});

export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id, imageId } = await ctx.params;
  await ownProduct(s.profileId, id);
  const supa = db();
  const { data: img } = await supa.from("product_images").select("storage_path").eq("id", imageId).eq("product_id", id).maybeSingle();
  if (!img) throw notFound();
  await removeObjects(IMAGES_BUCKET, [img.storage_path]);
  await supa.from("product_images").delete().eq("id", imageId);
  return ok({ deleted: true });
});
