import { db } from "@/lib/server/supabase";
import { clientIp, forbidden, handle, notFound, ok } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { isExpired, productAccess } from "@/lib/server/commerce";
import { signedViewUrl } from "@/lib/server/storage";
import { rateLimit } from "@/lib/server/rate-limit";
import { ALLOWED_TYPES } from "@/lib/shared/file-types";

export const dynamic = "force-dynamic";

const VIEW_TTL = 1800;

/**
 * Streams a PREVIEW file of a delivery (30-minute signed URL, inline).
 * Enforced here, not in the UI:
 *  • only files with role = 'preview' — originals are never served by this route
 *  • only scanned-clean, confirmed uploads
 *  • only for a published, unexpired delivery (the creator, staff and the paying client always)
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string; fileId: string }> }) => {
  const { slug, fileId } = await ctx.params;
  if (!/^[A-Za-z0-9]{6,24}$/.test(slug) || !/^[0-9a-f-]{36}$/i.test(fileId)) throw notFound();
  rateLimit(`preview:${clientIp(req)}`, 60, 60_000);
  const supa = db();
  const { data: f } = await supa
    .from("product_files")
    .select("id, storage_path, extension, role, scan_status, uploaded_at, product:products(id, slug, kind, status, creator_id, delivery_expires_at)")
    .eq("id", fileId)
    .maybeSingle();
  const p = f?.product as unknown as { id: string; slug: string; kind: string; status: string; creator_id: string; delivery_expires_at: string | null } | null;
  if (!f || !p || p.slug !== slug || p.kind !== "delivery" || f.role !== "preview" || !f.uploaded_at) throw notFound("Preview not found");

  const session = await getSession(req);
  const access = session ? await productAccess(session, p) : null;
  const privileged = !!access; // owner, paying client or staff
  if (!privileged) {
    if (p.status !== "published") throw notFound("Preview not found");
    if (isExpired(p)) throw forbidden("This delivery link has expired");
  }
  if (f.scan_status !== "clean" && access?.kind !== "owner" && access?.kind !== "staff") throw forbidden("Preview is being checked");

  const url = await signedViewUrl(f.storage_path, VIEW_TTL);
  const type = ALLOWED_TYPES[f.extension];
  return ok({ url, mime: type?.mime ?? "application/octet-stream", kind: type?.kind ?? "other", expiresIn: VIEW_TTL });
});
