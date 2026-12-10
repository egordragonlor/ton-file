import { z } from "zod";
import { forbidden, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { dealDetail, loadDeal, requestRevisions } from "@/lib/server/deals";

export const dynamic = "force-dynamic";

const Body = z.object({
  summary: z.string().trim().min(1).max(2000),
  comments: z.array(z.object({ fileId: z.string().uuid().nullable().optional(), body: z.string().trim().min(1).max(2000) })).max(30).default([]),
});

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const s = await requireUser(req);
  rateLimit(`deal:rev:${s.profileId}`, 10, 60_000);
  const { slug } = await ctx.params;
  const deal = await loadDeal({ slug });
  if (deal.client_id !== s.profileId) throw forbidden("Only the client can request revisions");
  const b = Body.parse(await readJson(req));
  const round = await requestRevisions(deal, s.profileId, b);
  return ok({ round, deal: { ...(await dealDetail(await loadDeal({ slug }), "client")), viewer: "client" } });
});
