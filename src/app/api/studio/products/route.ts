import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { newSlug } from "@/lib/server/ids";
import { PRODUCT_SELECT, ensureCreatorProfile, productDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** All my marketplace products (every status except hard-deleted). */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const { data, error } = await db()
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("creator_id", s.profileId)
    .eq("kind", "listing") // deliveries live in /api/studio/deliveries
    .order("updated_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  return ok({ products: (data ?? []).map((p) => productDto(p, { owner: true })) });
});

const Create = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(4000).optional().default(""),
  category: z.string().max(40).optional(),
  price_stars: z.number().int().positive(),
  is_bundle: z.boolean().default(false),
});

/** Creates a draft. Files/images are attached next, then the product is published. */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  const b = Create.parse(await readJson(req));
  const settings = await getSettings();
  if (b.price_stars < settings.min_price_stars || b.price_stars > settings.max_price_stars)
    throw badRequest("price_out_of_range", `Price must be ${settings.min_price_stars}–${settings.max_price_stars} Stars`);

  const supa = db();
  const { count } = await supa
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("creator_id", s.profileId)
    .gt("created_at", new Date(Date.now() - 86400_000).toISOString());
  if ((count ?? 0) >= 30) throw tooMany("Daily product limit reached");

  await ensureCreatorProfile(s.profileId);
  let categoryId: string | null = null;
  if (b.category) {
    const { data: c } = await supa.from("categories").select("id").eq("slug", b.category).maybeSingle();
    categoryId = c?.id ?? null;
  }
  for (let i = 0; i < 3; i++) {
    const { data, error } = await supa
      .from("products")
      .insert({
        creator_id: s.profileId,
        slug: newSlug(),
        title: b.title,
        description: b.description || null,
        category_id: categoryId,
        price_stars: b.price_stars,
        is_bundle: b.is_bundle,
        status: "draft",
      })
      .select(PRODUCT_SELECT)
      .single();
    if (!error) return ok({ product: productDto(data, { owner: true }) });
    if (error.code !== "23505") throw error;
  }
  throw new Error("Could not allocate slug");
});
