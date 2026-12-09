import { db } from "@/lib/server/supabase";
import { clientIp, forbidden, handle, notFound, ok, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { productAccess } from "@/lib/server/commerce";
import { DOWNLOAD_URL_TTL, signedDownloadUrl } from "@/lib/server/storage";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const MAX_PER_FILE_PER_DAY = 25;

/** Issues a 5-minute signed URL — only to the owner, a paying buyer (direct or via bundle) or staff. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ fileId: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`dl:${s.profileId}`, 30, 60_000);
  const { fileId } = await ctx.params;
  const supa = db();
  const { data: f } = await supa
    .from("product_files")
    .select("id, storage_path, original_name, scan_status, uploaded_at, product:products(id, creator_id, status)")
    .eq("id", fileId)
    .maybeSingle();
  const product = f?.product as unknown as { id: string; creator_id: string; status: string } | null;
  if (!f || !product || !f.uploaded_at) throw notFound("File not found");

  const access = await productAccess(s, product);
  if (!access) throw forbidden("Purchase required");
  if (product.status === "removed" && access.kind !== "staff") throw forbidden("This product was removed by moderation");
  if (f.scan_status !== "clean" && access.kind !== "owner" && access.kind !== "staff") throw forbidden("File is being checked");

  const { count } = await supa
    .from("download_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", s.profileId)
    .eq("product_file_id", fileId)
    .gt("created_at", new Date(Date.now() - 86400_000).toISOString());
  if ((count ?? 0) >= MAX_PER_FILE_PER_DAY) throw tooMany("Daily download limit reached for this file");

  const url = await signedDownloadUrl(f.storage_path, f.original_name);
  await supa.from("download_logs").insert({
    user_id: s.profileId,
    product_file_id: fileId,
    order_id: access.orderId,
    access: access.kind,
    ip: clientIp(req),
    user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  return ok({ url, fileName: f.original_name, expiresIn: DOWNLOAD_URL_TTL });
});
