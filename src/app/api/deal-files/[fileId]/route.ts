import { db } from "@/lib/server/supabase";
import { clientIp, forbidden, handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { DOWNLOAD_URL_TTL, signedDownloadUrl } from "@/lib/server/storage";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Original file download. Freelancer: always. Client: only after the deal is
 * paid (status set exclusively by record_successful_payment). 5-minute URL.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ fileId: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`dl:${s.profileId}`, 30, 60_000);
  const { fileId } = await ctx.params;
  const supa = db();
  const { data: f } = await supa
    .from("deal_files")
    .select("id, storage_path, original_name, scan_status, uploaded_at, deal:deals(id, freelancer_id, client_id, status), version:deal_versions(status)")
    .eq("id", fileId)
    .maybeSingle();
  const deal = f?.deal as unknown as { id: string; freelancer_id: string; client_id: string | null; status: string } | null;
  if (!f || !deal || !f.uploaded_at) throw notFound("File not found");
  const isFreelancer = deal.freelancer_id === s.profileId;
  const isPaidClient = deal.client_id === s.profileId && (deal.status === "paid" || deal.status === "closed");
  if (!isFreelancer && !isPaidClient) throw forbidden("Originals unlock after payment");
  if (!isFreelancer && (f.version as unknown as { status: string } | null)?.status === "draft") throw notFound("File not found");
  if (f.scan_status !== "clean" && !isFreelancer) throw forbidden("File is being checked");

  const url = await signedDownloadUrl(f.storage_path, f.original_name);
  console.info("[deal-download]", { file: f.id, deal: deal.id, user: s.profileId, ip: clientIp(req) });
  return ok({ url, fileName: f.original_name, expiresIn: DOWNLOAD_URL_TTL });
});
