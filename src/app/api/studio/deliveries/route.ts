import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { newSlug } from "@/lib/server/ids";
import { PRODUCT_SELECT, ensureCreatorProfile, productDto } from "@/lib/server/dto";
import { deliveryStatus, orderFacts, paymentStatus } from "@/lib/server/deliveries";

export const dynamic = "force-dynamic";

/** Creator dashboard: delivery list with derived statuses + headline figures. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data: rows, error }, { data: stats }, { data: balance }, { data: orders }, settings] = await Promise.all([
    supa.from("products").select(PRODUCT_SELECT).eq("creator_id", s.profileId).eq("kind", "delivery").order("created_at", { ascending: false }).limit(300),
    supa.rpc("delivery_stats", { p_creator: s.profileId }),
    supa.rpc("creator_balance", { p_creator: s.profileId }),
    supa.from("orders").select("status, creator_amount_stars, expires_at, product_id").eq("creator_id", s.profileId).in("status", ["paid", "created"]),
    getSettings(),
  ]);
  if (error) throw error;
  const facts = await orderFacts((rows ?? []).map((r) => r.id));
  const deliveries = (rows ?? []).map((p) => {
    const f = facts.get(p.id);
    return {
      ...productDto(p, { owner: true }),
      delivery_status: deliveryStatus(p, !!f?.paidOrderId, !!f?.downloaded),
      payment_status: paymentStatus(f),
      paid_at: f?.paidAt ?? null,
      paid_by: f?.buyer ?? null,
    };
  });
  const paid = (orders ?? []).filter((o) => o.status === "paid");
  const awaiting = deliveries.filter((d) => d.delivery_status === "awaiting_payment");
  const st = (stats ?? {}) as { deliveries?: number; storage_bytes?: number };
  return ok({
    stats: {
      deliveries: Number(st.deliveries ?? deliveries.length),
      earnings_net: paid.reduce((a, o) => a + o.creator_amount_stars, 0),
      pending_count: awaiting.length,
      pending_stars: awaiting.reduce((a, d) => a + d.price_stars, 0),
      storage_bytes: Number(st.storage_bytes ?? 0),
      max_file_mb: settings.max_file_size_mb,
    },
    balance,
    deliveries,
  });
});

const Create = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(4000).optional().default(""),
  client_contact: z.string().trim().max(120).optional().default(""),
  price_stars: z.number().int().positive(),
  /** 0 = the link never expires */
  expires_in_days: z.number().int().min(0).max(365).default(14),
});

/** Creates a delivery draft. Files are attached next, then it is published (= the link goes live). */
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
  if ((count ?? 0) >= 30) throw tooMany("Daily limit reached");

  await ensureCreatorProfile(s.profileId);
  const { data: cat } = await supa.from("categories").select("id").eq("slug", "video").maybeSingle();
  const expires = b.expires_in_days ? new Date(Date.now() + b.expires_in_days * 86400_000).toISOString() : null;
  for (let i = 0; i < 3; i++) {
    const { data, error } = await supa
      .from("products")
      .insert({
        creator_id: s.profileId,
        slug: newSlug(),
        title: b.title,
        description: b.description || null,
        category_id: cat?.id ?? null,
        price_stars: b.price_stars,
        status: "draft",
        kind: "delivery",
        client_contact: b.client_contact || null,
        delivery_expires_at: expires,
      })
      .select(PRODUCT_SELECT)
      .single();
    if (!error) return ok({ delivery: productDto(data, { owner: true }) });
    if (error.code !== "23505") throw error;
  }
  throw new Error("Could not allocate slug");
});
