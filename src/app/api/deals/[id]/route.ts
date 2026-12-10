import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { conflict, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { assertEditable, dealDetail, ownDeal } from "@/lib/server/deals";
import { categoryId, DealInput, priceFromInput } from "@/lib/server/deal-input";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Freelancer workspace payload. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const deal = await ownDeal(s.profileId, id);
  return ok({ deal: await dealDetail(deal, "freelancer") });
});

const Patch = DealInput.partial().extend({ revisions: z.number().int().min(0).max(20).optional() });

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const deal = await ownDeal(s.profileId, id);
  assertEditable(deal);
  const b = Patch.parse(await readJson(req));
  const update: Record<string, unknown> = {};
  if (b.title !== undefined) update.title = b.title;
  if (b.description !== undefined) update.description = b.description || null;
  if (b.categorySlug !== undefined) update.category_id = await categoryId(b.categorySlug);
  if (b.clientUsername !== undefined) {
    if (deal.client_id) throw conflict("client_bound", "The client already opened this deal");
    update.client_username = b.clientUsername || null;
  }
  if (b.revisions !== undefined) {
    if (b.revisions < deal.revisions_used) throw conflict("revisions_used", "Can't go below the rounds already used");
    update.revisions_included = b.revisions;
  }
  if (b.price !== undefined && b.currency) {
    update.price_stars = await priceFromInput(b.price, b.currency);
    update.price_input_amount = b.price;
    update.price_input_currency = b.currency;
  }
  if (Object.keys(update).length) {
    update.last_activity_at = new Date().toISOString();
    const { error } = await db().from("deals").update(update).eq("id", deal.id);
    if (error) throw error;
  }
  return ok({ deal: await dealDetail(await ownDeal(s.profileId, id), "freelancer") });
});
