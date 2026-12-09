import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** Everything the user can download: paid orders (bundles expanded). */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const { data: orders, error } = await supa
    .from("orders")
    .select("id, paid_at, amount_stars, product_id")
    .eq("buyer_id", s.profileId)
    .eq("status", "paid")
    .order("paid_at", { ascending: false });
  if (error) throw error;
  const ids = (orders ?? []).map((o) => o.product_id);
  if (!ids.length) return ok({ items: [] });
  const { data: products } = await supa.from("products").select(PRODUCT_SELECT).in("id", ids);
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  return ok({
    items: (orders ?? [])
      .filter((o) => byId.has(o.product_id))
      .map((o) => {
        const p = byId.get(o.product_id)!;
        return { orderId: o.id, paid_at: o.paid_at, amount_stars: o.amount_stars, removed: p.status === "removed", product: productDto(p) };
      }),
  });
});
