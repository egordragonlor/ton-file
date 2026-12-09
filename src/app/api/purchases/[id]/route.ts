import { db } from "@/lib/server/supabase";
import { handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { buildTransactionRequest, requiredLegs, type PurchaseRow } from "@/lib/server/payments";
import { purchaseDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** Purchase status (buyer only). Includes the TON Connect request while still payable. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const supa = db();
  const { data: p } = await supa
    .from("purchases")
    .select("*, file:files(id, slug, title, extension, size_bytes)")
    .eq("id", id)
    .eq("buyer_id", s.profileId)
    .maybeSingle();
  if (!p) throw notFound("Purchase not found");
  const { data: txs } = await supa
    .from("transactions")
    .select("leg, tx_hash, amount_nano, utime")
    .eq("purchase_id", id);
  const payable = (p.status === "pending" || p.status === "partial") && new Date(p.expires_at) > new Date();
  return ok({
    purchase: purchaseDto(p),
    file: p.file,
    legs: requiredLegs(p as PurchaseRow).map((l) => ({
      leg: l.leg,
      amount_nano: l.amount.toString(),
      confirmed: !!txs?.some((t) => t.leg === l.leg),
    })),
    transactions: txs ?? [],
    transaction: payable && p.status === "pending" ? buildTransactionRequest(p as PurchaseRow) : null,
  });
});
