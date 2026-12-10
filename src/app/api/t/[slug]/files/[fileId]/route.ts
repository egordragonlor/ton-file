import { handle, ok } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";
import { downloadUrl, recipientGate } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** 5-minute signed URL for an original — only when the transfer is unlocked. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string; fileId: string }> }) => {
  const { slug, fileId } = await ctx.params;
  rateLimit(`t-dl:${clientIp(req) ?? "anon"}`, 60, 10 * 60_000);
  const deal = await recipientGate(req, slug);
  return ok(await downloadUrl(deal, fileId, "recipient"));
});
