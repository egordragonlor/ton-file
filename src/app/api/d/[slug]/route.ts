import { handle, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { dealDetail, openDealAsClient } from "@/lib/server/deals";

export const dynamic = "force-dynamic";

/** Client presentation of a deal (claims the deal for the first matching visitor). */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const s = await requireUser(req);
  const { slug } = await ctx.params;
  const { deal, viewer } = await openDealAsClient(s, slug);
  // The freelancer previews exactly what the client sees.
  const detail = await dealDetail(deal, "client");
  return ok({ deal: { ...detail, viewer } });
});
