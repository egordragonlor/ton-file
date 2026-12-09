import { db } from "@/lib/server/supabase";
import { clientIp, forbidden, handle, notFound, ok, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { presignDownload, DOWNLOAD_URL_TTL } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

const MAX_DOWNLOADS_PER_DAY = 30;

type Ctx = { params: Promise<{ fileId: string }> };

/** Loads the file and checks that the caller is its owner or has a confirmed (paid) purchase. */
async function authorize(req: Request, ctx: Ctx) {
  const s = await requireUser(req);
  const { fileId } = await ctx.params;
  const supa = db();
  const { data: file } = await supa
    .from("files")
    .select("id, slug, title, extension, size_bytes, owner_id, storage_key, original_name, mime_type, status")
    .eq("id", fileId)
    .maybeSingle();
  if (!file || file.status === "uploading") throw notFound("File not found");
  if (file.status === "blocked") throw forbidden("This file was removed by moderation");

  const isOwner = file.owner_id === s.profileId;
  let purchase: { id: string; reference: string; paid_at: string; price_nano: string } | null = null;
  if (!isOwner) {
    const { data: p } = await supa
      .from("purchases")
      .select("id, reference, paid_at, price_nano")
      .eq("file_id", fileId)
      .eq("buyer_id", s.profileId)
      .eq("status", "paid")
      .maybeSingle();
    if (!p) throw forbidden("Purchase required");
    purchase = { ...p, price_nano: String(p.price_nano) };
  }
  return { s, file, fileId, isOwner, purchase, supa };
}

/** Metadata for the download screen (no URL). */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { file, isOwner, purchase } = await authorize(req, ctx);
  return ok({
    file: { id: file.id, slug: file.slug, title: file.title, extension: file.extension, size_bytes: Number(file.size_bytes), original_name: file.original_name },
    isOwner,
    purchase,
  });
});

/** Issues a 5-minute signed download URL to the owner or a buyer with a confirmed payment. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { s, file, fileId, isOwner, purchase, supa } = await authorize(req, ctx);
  const purchaseId = purchase?.id ?? null;

  const { count } = await supa
    .from("downloads")
    .select("id", { count: "exact", head: true })
    .eq("file_id", fileId)
    .eq("user_id", s.profileId)
    .gt("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
  if ((count ?? 0) >= MAX_DOWNLOADS_PER_DAY) throw tooMany("Daily download limit reached for this file");

  const url = await presignDownload(file.storage_key, file.original_name, file.mime_type);
  await supa.from("downloads").insert({
    file_id: fileId,
    user_id: s.profileId,
    purchase_id: purchaseId,
    is_owner: isOwner,
    ip: clientIp(req),
    user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  return ok({ url, fileName: file.original_name, expiresIn: DOWNLOAD_URL_TTL });
});
