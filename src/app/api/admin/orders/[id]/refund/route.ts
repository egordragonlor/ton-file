import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { refundOrder } from "@/lib/server/commerce";

export const dynamic = "force-dynamic";

const Body = z.object({ reason: z.string().trim().min(3).max(300) });

/** Admin refund via refundStarPayment; access is revoked and the ledger reversed atomically. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireRole(req, "admin");
  const { id } = await ctx.params;
  const { reason } = Body.parse(await readJson(req));
  return ok({ result: await refundOrder(id, s.profileId, reason) });
});
