import { db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { handle, ok, clientIp } from "@/lib/server/http";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Public catalog.
 *   ?view=home                     → featured + recent + popular
 *   ?q=&category=&sort=new|popular|price_asc|price_desc&page=
 */
export const GET = handle(async (req: Request) => {
  rateLimit(`catalog:${clientIp(req)}`, 120, 60_000);
  const url = new URL(req.url);
  const supa = db();
  const base = () => {
    let q = supa.from("products").select(PRODUCT_SELECT).eq("status", "published").eq("kind", "listing");
    if (!env.demoMode()) q = q.eq("is_demo", false);
    return q;
  };

  if (url.searchParams.get("view") === "home") {
    const [featured, recent, popular] = await Promise.all([
      base().eq("is_featured", true).order("published_at", { ascending: false }).limit(8),
      base().order("published_at", { ascending: false }).limit(12),
      base().order("sales_count", { ascending: false }).limit(8),
    ]);
    if (recent.error) throw recent.error;
    return ok({
      featured: (featured.data ?? []).map((p) => productDto(p)),
      recent: (recent.data ?? []).map((p) => productDto(p)),
      popular: (popular.data ?? []).filter((p) => p.sales_count > 0).map((p) => productDto(p)),
    });
  }

  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const category = url.searchParams.get("category");
  const sort = url.searchParams.get("sort") ?? "new";
  const page = Math.max(0, Math.min(50, Number(url.searchParams.get("page") ?? 0) || 0));
  const size = 20;

  let query = base();
  if (q) query = query.textSearch("search_vector", q, { type: "websearch", config: "simple" });
  if (category) {
    const { data: cat } = await supa.from("categories").select("id").eq("slug", category).maybeSingle();
    if (!cat) return ok({ products: [], hasMore: false });
    query = query.eq("category_id", cat.id);
  }
  if (sort === "popular") query = query.order("sales_count", { ascending: false });
  else if (sort === "price_asc") query = query.order("price_stars", { ascending: true });
  else if (sort === "price_desc") query = query.order("price_stars", { ascending: false });
  else query = query.order("published_at", { ascending: false });

  const { data, error } = await query.range(page * size, page * size + size);
  if (error) throw error;
  const rows = data ?? [];
  return ok({ products: rows.slice(0, size).map((p) => productDto(p)), hasMore: rows.length > size });
});
