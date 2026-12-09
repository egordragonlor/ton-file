import { handle, ok } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/session";
import { verifyPurchase } from "@/lib/server/payments";

export const dynamic = "force-dynamic";

/** Force an on-chain re-check of any purchase (e.g. a partial one). */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const { id } = await ctx.params;
  return ok(await verifyPurchase(id, { force: true }));
});
