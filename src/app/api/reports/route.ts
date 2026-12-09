import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, notFound, ok, readJson, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const Body = z.object({
  kind: z.enum(["illegal", "copyright", "malware", "scam", "other", "payment_support"]),
  productSlug: z.string().regex(/^[A-Za-z0-9]{6,24}$/).optional(),
  orderId: z.string().uuid().optional(),
  message: z.string().trim().max(2000).optional(),
});

/** Report illegal/unauthorized content or a payment problem. */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  const b = Body.parse(await readJson(req));
  const supa = db();
  const { count } = await supa
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("reporter_id", s.profileId)
    .gt("created_at", new Date(Date.now() - 86400_000).toISOString());
  if ((count ?? 0) >= 10) throw tooMany("Too many reports today");

  let productId: string | null = null;
  let creatorId: string | null = null;
  if (b.productSlug) {
    const { data: p } = await supa.from("products").select("id, creator_id").eq("slug", b.productSlug).maybeSingle();
    if (!p) throw notFound("Product not found");
    productId = p.id;
    creatorId = p.creator_id;
  }
  if (b.orderId) {
    const { data: o } = await supa.from("orders").select("id").eq("id", b.orderId).eq("buyer_id", s.profileId).maybeSingle();
    if (!o) throw notFound("Order not found");
  }
  const { data, error } = await supa
    .from("reports")
    .insert({ reporter_id: s.profileId, product_id: productId, creator_id: creatorId, order_id: b.orderId ?? null, kind: b.kind, message: b.message || null })
    .select("id")
    .single();
  if (error) throw error;
  return ok({ id: data.id });
});
