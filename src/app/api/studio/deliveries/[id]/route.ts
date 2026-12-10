import { db } from "@/lib/server/supabase";
import { handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { productDto } from "@/lib/server/dto";
import { ownProduct } from "@/lib/server/studio";
import { deliveryStatus, orderFacts, paymentStatus } from "@/lib/server/deliveries";

export const dynamic = "force-dynamic";

/** Owner view of one delivery: status, link, files and its transactions. Edits use /api/studio/products/[id]. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const p = await ownProduct(s.profileId, id);
  if (p.kind !== "delivery") throw notFound("Delivery not found");
  const supa = db();
  const [facts, { data: orders }] = await Promise.all([
    orderFacts([id]),
    supa
      .from("orders")
      .select("id, status, amount_stars, creator_amount_stars, platform_fee_stars, created_at, paid_at, refunded_at, expires_at")
      .eq("product_id", id)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const f = facts.get(id);
  const ids = (orders ?? []).map((o) => o.id);
  const { data: charges } = ids.length
    ? await supa.from("payments").select("order_id, telegram_payment_charge_id, created_at").in("order_id", ids).eq("kind", "charge").eq("outcome", "paid")
    : { data: [] };
  const chargeBy = new Map((charges ?? []).map((c) => [c.order_id, c.telegram_payment_charge_id]));
  return ok({
    delivery: {
      ...productDto(p, { owner: true }),
      delivery_status: deliveryStatus(p, !!f?.paidOrderId, !!f?.downloaded),
      payment_status: paymentStatus(f),
      paid_at: f?.paidAt ?? null,
      paid_by: f?.buyer ?? null,
    },
    transactions: (orders ?? [])
      .filter((o) => o.status !== "created" || new Date(o.expires_at) > new Date())
      .map((o) => ({
        id: o.id,
        status: o.status,
        amount_stars: o.amount_stars,
        net_stars: o.creator_amount_stars,
        fee_stars: o.platform_fee_stars,
        at: o.refunded_at ?? o.paid_at ?? o.created_at,
        charge_id: chargeBy.get(o.id) ?? null,
      })),
  });
});
