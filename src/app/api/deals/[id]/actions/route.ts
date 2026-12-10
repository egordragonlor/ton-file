import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { conflict, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { notify, escapeHtml } from "@/lib/telegram/bot";
import { dealAppUrl, dealDetail, logEvent, ownDeal, submitVersion, touch } from "@/lib/server/deals";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("submit"), note: z.string().trim().max(2000).optional() }),
  z.object({ action: z.literal("reply"), body: z.string().trim().min(1).max(2000), round: z.number().int().positive().optional() }),
  z.object({ action: z.literal("close") }),
  z.object({ action: z.literal("cancel") }),
]);

/** Freelancer-side lifecycle: deliver a version, answer revisions, close or cancel. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`deal:act:${s.profileId}`, 40, 60_000);
  const { id } = await ctx.params;
  const deal = await ownDeal(s.profileId, id);
  const b = Body.parse(await readJson(req));
  const client = deal.client as { telegram_id?: number } | null;

  if (b.action === "submit") {
    await submitVersion(deal, s.profileId, b.note || null);
  } else if (b.action === "reply") {
    if (["closed", "cancelled"].includes(deal.status)) throw conflict("deal_closed", "This deal is closed");
    await db().from("deal_messages").insert({ deal_id: deal.id, author_id: s.profileId, author_role: "freelancer", kind: "reply", round: b.round ?? null, body: b.body });
    await touch(deal.id);
    if (client?.telegram_id) {
      await notify(client.telegram_id, `💬 Reply on <b>${escapeHtml(deal.title)}</b>: ${escapeHtml(b.body.slice(0, 300))}`, [{ text: "Open project", web_app: { url: dealAppUrl(deal.slug) } }]);
    }
  } else if (b.action === "close") {
    if (deal.status !== "paid") throw conflict("not_paid", "Only a paid deal can be closed");
    await touch(deal.id, { status: "closed", closed_at: new Date().toISOString() });
    await logEvent(deal.id, s.profileId, "freelancer", "closed");
  } else if (b.action === "cancel") {
    if (!["draft", "in_review", "revision_requested"].includes(deal.status)) throw conflict("not_cancellable", "A paid deal can't be cancelled — ask support for a refund");
    await touch(deal.id, { status: "cancelled" });
    await db().from("orders").update({ status: "cancelled" }).eq("deal_id", deal.id).eq("status", "created");
    await logEvent(deal.id, s.profileId, "freelancer", "cancelled");
  }
  return ok({ deal: await dealDetail(await ownDeal(s.profileId, id), "freelancer") });
});
