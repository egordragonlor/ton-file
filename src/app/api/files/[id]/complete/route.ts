import { fileTypeFromBuffer } from "file-type";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { deleteObject, headObject, readHead } from "@/lib/server/storage";
import { fileDto } from "@/lib/server/dto";
import { BLOCKED_SNIFFED_MIME } from "@/lib/shared/file-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Step 2 of upload: confirm the object exists, matches the declared size and isn't an executable. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const supa = db();
  const { data: file } = await supa.from("files").select("*").eq("id", id).eq("owner_id", s.profileId).maybeSingle();
  if (!file) throw notFound("File not found");
  if (file.status !== "uploading") return ok({ file: fileDto(file) });

  const head = await headObject(file.storage_key);
  if (!head) throw badRequest("upload_missing", "Upload not found in storage — please retry");

  const reject = async (code: string, msg: string) => {
    await deleteObject(file.storage_key).catch(() => {});
    await supa.from("files").delete().eq("id", file.id);
    throw badRequest(code, msg);
  };

  if (head.size !== Number(file.size_bytes)) await reject("size_mismatch", "Uploaded size doesn't match");

  const sniffed = await fileTypeFromBuffer(await readHead(file.storage_key));
  if (sniffed && BLOCKED_SNIFFED_MIME.has(sniffed.mime))
    await reject("file_type_blocked", "Executable files are not allowed");

  const { data, error } = await supa
    .from("files")
    .update({ status: "active", published_at: new Date().toISOString() })
    .eq("id", file.id)
    .select("*")
    .single();
  if (error) throw error;
  const { data: me } = await supa.from("profiles").select("referral_code").eq("id", s.profileId).single();
  return ok({ file: fileDto(data, me?.referral_code) });
});
