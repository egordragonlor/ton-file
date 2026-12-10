import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { DEAL_SELECT, dealCards, logEvent, newDealSlug } from "@/lib/server/deals";
import { categoryId, DealInput, priceFromInput } from "@/lib/server/deal-input";

export const dynamic = "force-dynamic";

/** Deals where I'm the freelancer and deals where I'm the client. */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data: mine, error }, { data: asClient }] = await Promise.all([
    supa.from("deals").select(DEAL_SELECT).eq("freelancer_id", s.profileId).order("last_activity_at", { ascending: false }).limit(200),
    supa.from("deals").select(DEAL_SELECT).eq("client_id", s.profileId).neq("status", "draft").order("last_activity_at", { ascending: false }).limit(100),
  ]);
  if (error) throw error;
  const [a, b] = await Promise.all([dealCards(mine ?? [], "freelancer"), dealCards(asClient ?? [], "client")]);
  return ok({ deals: a, asClient: b });
});

export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  rateLimit(`deal:new:${s.profileId}`, 20, 60 * 60_000);
  const b = DealInput.parse(await readJson(req));
  const priceStars = await priceFromInput(b.price, b.currency);
  const supa = db();
  const { data, error } = await supa
    .from("deals")
    .insert({
      slug: newDealSlug(),
      freelancer_id: s.profileId,
      title: b.title,
      description: b.description || null,
      client_username: b.clientUsername || null,
      category_id: await categoryId(b.categorySlug),
      price_stars: priceStars,
      price_input_amount: b.price,
      price_input_currency: b.currency,
      revisions_included: b.revisions,
    })
    .select("id, slug")
    .single();
  if (error) throw error;
  await supa.from("deal_versions").insert({ deal_id: data.id, number: 1 });
  await logEvent(data.id, s.profileId, "freelancer", "created");
  return ok({ id: data.id, slug: data.slug });
});
