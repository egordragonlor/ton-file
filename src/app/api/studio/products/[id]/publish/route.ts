import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { ownProduct } from "@/lib/server/studio";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

const Body = z.object({ action: z.enum(["publish", "unpublish"]) });

/**
 * Publish requires: ≥1 clean file (or ≥1 item for bundles) and a title/price.
 * If moderation is required the product goes to review first.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const p = await ownProduct(s.profileId, id);
  const { action } = Body.parse(await readJson(req));
  if (p.status === "removed") throw badRequest("removed", "Removed by moderation");
  const supa = db();

  if (action === "unpublish") {
    const { data, error } = await supa.from("products").update({ status: "unpublished" }).eq("id", id).select(PRODUCT_SELECT).single();
    if (error) throw error;
    return ok({ product: productDto(data, { owner: true }) });
  }

  const all = (p.files ?? []) as { uploaded_at: string | null; scan_status: string; role?: string }[];
  const files = all.filter((f) => (f.role ?? "original") === "original");
  if (all.some((f) => f.uploaded_at && f.scan_status === "pending")) throw badRequest("scan_pending", "Files are still being checked");
  if (p.is_bundle) {
    const { count } = await supa.from("bundle_items").select("product_id", { count: "exact", head: true }).eq("bundle_id", id);
    if ((count ?? 0) < 2) throw badRequest("bundle_empty", "Add at least 2 products to the bundle");
  } else if (!files.some((f) => f.uploaded_at && f.scan_status === "clean")) {
    throw badRequest("no_files", "Upload at least one file");
  }

  const settings = await getSettings();
  const status = settings.moderation_required ? "pending_review" : "published";
  const { data, error } = await supa
    .from("products")
    .update({ status, published_at: status === "published" ? (p.published_at ?? new Date().toISOString()) : p.published_at })
    .eq("id", id)
    .select(PRODUCT_SELECT)
    .single();
  if (error) throw error;
  return ok({ product: productDto(data, { owner: true }) });
});
