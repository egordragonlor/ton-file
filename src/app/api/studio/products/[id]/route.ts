import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { productDto, PRODUCT_SELECT } from "@/lib/server/dto";
import { ownProduct } from "@/lib/server/studio";
import { FILES_BUCKET, IMAGES_BUCKET, removeObjects } from "@/lib/server/storage";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Owner view with per-product analytics. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const p = await ownProduct(s.profileId, id);
  const supa = db();
  const [{ data: orders }, { data: items }, { count: downloads }] = await Promise.all([
    supa
      .from("orders")
      .select("id, status, amount_stars, creator_amount_stars, paid_at, refunded_at, buyer:profiles!orders_buyer_id_fkey(username, first_name)")
      .eq("product_id", id)
      .in("status", ["paid", "refunded"])
      .order("created_at", { ascending: false })
      .limit(200),
    supa.from("bundle_items").select("product_id").eq("bundle_id", id),
    supa.from("download_logs").select("id, product_files!inner(product_id)", { count: "exact", head: true }).eq("product_files.product_id", id),
  ]);
  const paid = (orders ?? []).filter((o) => o.status === "paid");
  const days: Record<string, number> = {};
  for (let i = 29; i >= 0; i--) days[new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10)] = 0;
  for (const o of paid) {
    const d = o.paid_at?.slice(0, 10);
    if (d && d in days) days[d] += 1;
  }
  return ok({
    product: productDto(p, { owner: true }),
    bundleProductIds: (items ?? []).map((i) => i.product_id),
    analytics: {
      views: p.views_count,
      sales: paid.length,
      refunds: (orders ?? []).length - paid.length,
      conversion: p.views_count ? paid.length / p.views_count : 0,
      net_stars: paid.reduce((a, o) => a + o.creator_amount_stars, 0),
      downloads: downloads ?? 0,
      daily: Object.entries(days).map(([date, sales]) => ({ date, sales })),
    },
    orders: (orders ?? []).slice(0, 50).map((o) => {
      const b = o.buyer as unknown as { username: string | null; first_name: string | null } | null;
      return { id: o.id, status: o.status, stars: o.creator_amount_stars, at: o.refunded_at ?? o.paid_at, buyer: b?.username ? `@${b.username}` : (b?.first_name ?? "Buyer") };
    }),
  });
});

const Patch = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  category: z.string().max(40).nullable().optional(),
  price_stars: z.number().int().positive().optional(),
  client_contact: z.string().trim().max(120).nullable().optional(),
  delivery_expires_at: z.string().datetime().nullable().optional(),
});

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const p = await ownProduct(s.profileId, id);
  if (p.status === "removed") throw badRequest("removed", "Removed by moderation");
  const b = Patch.parse(await readJson(req));
  const update: Record<string, unknown> = {};
  if (b.title !== undefined) update.title = b.title;
  if (b.description !== undefined) update.description = b.description || null;
  if (b.client_contact !== undefined) update.client_contact = b.client_contact || null;
  if (b.delivery_expires_at !== undefined) update.delivery_expires_at = b.delivery_expires_at;
  if (b.price_stars !== undefined) {
    const settings = await getSettings();
    if (b.price_stars < settings.min_price_stars || b.price_stars > settings.max_price_stars)
      throw badRequest("price_out_of_range", `Price must be ${settings.min_price_stars}–${settings.max_price_stars} Stars`);
    update.price_stars = b.price_stars;
  }
  if (b.category !== undefined) {
    if (b.category === null) update.category_id = null;
    else {
      const { data: c } = await db().from("categories").select("id").eq("slug", b.category).maybeSingle();
      update.category_id = c?.id ?? null;
    }
  }
  const { data, error } = await db().from("products").update(update).eq("id", id).select(PRODUCT_SELECT).single();
  if (error) throw error;
  return ok({ product: productDto(data, { owner: true }) });
});

/** Products with orders are archived (unpublished) to keep buyers' access; others are deleted with their files. */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  await ownProduct(s.profileId, id);
  const supa = db();
  const { count } = await supa.from("orders").select("id", { count: "exact", head: true }).eq("product_id", id);
  if ((count ?? 0) > 0) {
    const { error } = await supa.from("products").update({ status: "unpublished" }).eq("id", id).neq("status", "removed");
    if (error) throw error;
    return ok({ deleted: false, archived: true });
  }
  const [{ data: files }, { data: images }] = await Promise.all([
    supa.from("product_files").select("storage_path").eq("product_id", id),
    supa.from("product_images").select("storage_path").eq("product_id", id),
  ]);
  await removeObjects(FILES_BUCKET, (files ?? []).map((f) => f.storage_path));
  await removeObjects(IMAGES_BUCKET, (images ?? []).map((f) => f.storage_path));
  await supa.from("bundle_items").delete().or(`bundle_id.eq.${id},product_id.eq.${id}`);
  await supa.from("reports").update({ product_id: null }).eq("product_id", id);
  const { error } = await supa.from("products").delete().eq("id", id);
  if (error) throw error;
  return ok({ deleted: true, archived: false });
});
