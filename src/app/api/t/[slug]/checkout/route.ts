import { handle, ok } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";
import { createTransferOrder, recipientGate } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** Stars invoice. Files unlock only after Telegram confirms the payment to the bot (webhook). */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  rateLimit(`t-checkout:${clientIp(req) ?? "anon"}`, 20, 10 * 60_000);
  return ok(await createTransferOrder(await recipientGate(req, slug)));
});
