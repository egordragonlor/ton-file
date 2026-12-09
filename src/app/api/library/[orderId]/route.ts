import { db } from "@/lib/server/supabase";
import { forbidden, handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** Download screen for a paid order: the product's files, plus every item if it is a bundle. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ orderId: string }> }) => {
  const s = await requireUser(req);
  const { orderId } = await ctx.params;
  const supa = db();
  const { data: o } = await supa
    .from("orders")
    .select("id, status, amount_stars, paid_at, product_id, buyer_id")
    .eq("id", orderId)
    .maybeSingle();
  if (!o || o.buyer_id !== s.profileId) throw notFound("Order not found");
  if (o.status !== "paid") throw forbidden(o.status === "refunded" ? "This order was refunded" : "Payment not confirmed yet");

  const { data: p } = await supa.from("products").select(PRODUCT_SELECT).eq("id", o.product_id).single();
  if (!p) throw notFound("Product not found");
  if (p.status === "removed") throw forbidden("This product was removed by moderation");

  const products = [productDto(p)];
  if (p.is_bundle) {
    const { data: items } = await supa.from("bundle_items").select("product_id").eq("bundle_id", p.id);
    const ids = (items ?? []).map((i) => i.product_id);
    if (ids.length) {
      const { data: rows } = await supa.from("products").select(PRODUCT_SELECT).in("id", ids).neq("status", "removed");
      products.push(...(rows ?? []).map((r) => productDto(r)));
    }
  }
  return ok({ order: { id: o.id, amount_stars: o.amount_stars, paid_at: o.paid_at }, products });
});
