import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ownProduct } from "@/lib/server/studio";

export const dynamic = "force-dynamic";

const Body = z.object({ productIds: z.array(z.string().uuid()).max(30) });

/** Replace bundle contents. Items must be the creator's own, non-bundle, non-removed products. */
export const PUT = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const bundle = await ownProduct(s.profileId, id);
  if (!bundle.is_bundle) throw badRequest("not_bundle", "This product is not a bundle");
  const { productIds } = Body.parse(await readJson(req));
  const ids = [...new Set(productIds)].filter((x) => x !== id);
  const supa = db();
  if (ids.length) {
    const { data: rows } = await supa.from("products").select("id, creator_id, is_bundle, status, kind").in("id", ids);
    if ((rows ?? []).length !== ids.length || rows!.some((r) => r.creator_id !== s.profileId || r.is_bundle || r.kind === "delivery" || r.status === "removed"))
      throw badRequest("invalid_items", "Bundles can only contain your own single products");
  }
  await supa.from("bundle_items").delete().eq("bundle_id", id);
  if (ids.length) {
    const { error } = await supa.from("bundle_items").insert(ids.map((product_id) => ({ bundle_id: id, product_id })));
    if (error) throw error;
  }
  return ok({ productIds: ids });
});
