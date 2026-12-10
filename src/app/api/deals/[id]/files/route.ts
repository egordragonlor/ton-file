import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { newStorageId } from "@/lib/server/ids";
import { createUploadUrl, FILES_BUCKET } from "@/lib/server/storage";
import { ALLOWED_TYPES, extensionOf } from "@/lib/shared/file-types";
import { rateLimit } from "@/lib/server/rate-limit";
import { assertEditable, draftVersion, ownDeal } from "@/lib/server/deals";

export const dynamic = "force-dynamic";

const Body = z.object({ fileName: z.string().trim().min(1).max(200), size: z.number().int().positive() });

/** Upload step 1 for the next version: validate, reserve a quarantined row, return a signed PUT URL (private bucket). */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`upload:${s.profileId}`, 30, 60_000);
  const { id } = await ctx.params;
  const deal = await ownDeal(s.profileId, id);
  assertEditable(deal);
  const b = Body.parse(await readJson(req));
  const settings = await getSettings();

  const ext = extensionOf(b.fileName);
  const type = ALLOWED_TYPES[ext];
  if (!type) throw badRequest("file_type_not_allowed", `.${ext || "?"} files are not supported`);
  if (b.size > settings.max_file_size_mb * 1024 * 1024) throw badRequest("file_too_large", `Max file size is ${settings.max_file_size_mb} MB`);

  const version = await draftVersion(deal.id);
  if (!version) throw new Error("No draft version");
  const supa = db();
  const { count } = await supa.from("deal_files").select("id", { count: "exact", head: true }).eq("version_id", version.id);
  if ((count ?? 0) >= settings.max_files_per_product) throw badRequest("too_many_files", `Max ${settings.max_files_per_product} files per version`);

  const safeName = b.fileName.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").slice(-150);
  const storagePath = `deals/${deal.id}/${version.id}/${newStorageId()}.${ext}`;
  const { data, error } = await supa
    .from("deal_files")
    .insert({ deal_id: deal.id, version_id: version.id, storage_path: storagePath, original_name: safeName, extension: ext, mime_type: type.mime, size_bytes: b.size })
    .select("id")
    .single();
  if (error) throw error;
  const uploadUrl = await createUploadUrl(FILES_BUCKET, storagePath);
  return ok({ fileId: data.id, version: version.number, kind: type.kind, upload: { url: uploadUrl, method: "PUT", contentType: type.mime } });
});
