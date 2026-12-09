import { db } from "@/lib/server/supabase";
import { handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { verifyPurchase } from "@/lib/server/payments";

export const dynamic = "force-dynamic";

/**
 * Checks the blockchain for this purchase. The client calls this after the
 * wallet returns and then polls; the wallet's own "success" is never trusted.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const { data } = await db().from("purchases").select("id").eq("id", id).eq("buyer_id", s.profileId).maybeSingle();
  if (!data) throw notFound("Purchase not found");
  const result = await verifyPurchase(id);
  return ok(result);
});
