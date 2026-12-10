import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { createDealOrder, loadDeal } from "@/lib/server/deals";

export const dynamic = "force-dynamic";

/** Approve & pay: returns a Telegram Stars invoice link. Access is granted only by the bot's successful_payment. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`order:${s.profileId}`, 10, 60_000);
  const { slug } = await ctx.params;
  const deal = await loadDeal({ slug });
  return ok(await createDealOrder(s.profileId, deal));
});
