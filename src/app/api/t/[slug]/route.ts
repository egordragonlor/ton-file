import { handle, ok } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";
import { recipientGate, recordOpen, transferDetail } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** Public: what the recipient sees. No account needed — the link is the key. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  rateLimit(`t-view:${clientIp(req) ?? "anon"}`, 120, 60_000);
  const deal = await recipientGate(req, slug);
  if (new URL(req.url).searchParams.get("open") === "1") await recordOpen(deal);
  return ok({ transfer: await transferDetail(deal, "recipient") });
});
