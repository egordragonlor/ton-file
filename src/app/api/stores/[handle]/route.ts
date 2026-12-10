import { db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { handle, notFound, ok } from "@/lib/server/http";
import { PRODUCT_SELECT, productDto, shareUrl } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** Public creator storefront. */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ handle: string }> }) => {
  const { handle: h } = await ctx.params;
  const handle = h.toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(handle)) throw notFound();
  const supa = db();
  const { data: cp } = await supa
    .from("creator_profiles")
    .select("profile_id, handle, display_name, bio, avatar_url, is_verified, created_at, profile:profiles(is_suspended)")
    .eq("handle", handle)
    .maybeSingle();
  const prof = (Array.isArray(cp?.profile) ? cp?.profile[0] : cp?.profile) as { is_suspended: boolean } | undefined;
  if (!cp || prof?.is_suspended) throw notFound("Store not found");

  let q = supa.from("products").select(PRODUCT_SELECT).eq("creator_id", cp.profile_id).eq("status", "published").eq("kind", "listing");
  if (!env.demoMode()) q = q.eq("is_demo", false);
  const { data: products } = await q.order("is_featured", { ascending: false }).order("published_at", { ascending: false }).limit(100);
  const list = (products ?? []).map((p) => productDto(p));
  return ok({
    store: {
      handle: cp.handle,
      name: cp.display_name,
      bio: cp.bio,
      avatar_url: cp.avatar_url,
      is_verified: cp.is_verified,
      since: cp.created_at,
      share_url: shareUrl({ store: cp.handle }),
      total_sales: list.reduce((a, p) => a + p.sales_count, 0),
    },
    products: list,
  });
});
