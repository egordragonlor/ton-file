import { db } from "@/lib/server/supabase";
import { clientIp, handle, notFound, ok } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";
import { isExpired, productAccess } from "@/lib/server/commerce";
import { paidByOther } from "@/lib/server/deliveries";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Client preview mode. The private slug is the capability: anyone holding the
 * link sees the presentation and the preview files. Original files are listed
 * by name/size only; their bytes are released by /api/downloads/[fileId]
 * exclusively to the paying client (or the creator / staff).
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  if (!/^[A-Za-z0-9]{6,24}$/.test(slug)) throw notFound();
  rateLimit(`delivery:${clientIp(req)}`, 120, 60_000);
  const supa = db();
  const { data: p } = await supa.from("products").select(PRODUCT_SELECT).eq("slug", slug).eq("kind", "delivery").maybeSingle();
  if (!p) throw notFound("Delivery not found");

  const session = await getSession(req);
  const access = session ? await productAccess(session, p) : null;
  const isOwner = access?.kind === "owner";
  const privileged = isOwner || access?.kind === "staff" || access?.kind === "buyer";
  if (p.status === "removed" && !isOwner && access?.kind !== "staff") throw notFound("Delivery not available");
  if (p.status !== "published" && !privileged) throw notFound("Delivery not available");

  const expired = isExpired(p);
  const closed = !access ? await paidByOther(p.id, session?.profileId ?? null) : false;

  let openOrderId: string | null = null;
  let termsAccepted = false;
  if (session && !access) {
    const [{ data: o }, { data: me }] = await Promise.all([
      supa
        .from("orders")
        .select("id")
        .eq("product_id", p.id)
        .eq("buyer_id", session.profileId)
        .eq("status", "created")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supa.from("profiles").select("terms_accepted_at").eq("id", session.profileId).single(),
    ]);
    openOrderId = o?.id ?? null;
    termsAccepted = !!me?.terms_accepted_at;
  }

  let transaction = null;
  if (access?.kind === "buyer" && access.orderId) {
    const [{ data: o }, { data: c }] = await Promise.all([
      supa.from("orders").select("id, amount_stars, paid_at, is_test_env").eq("id", access.orderId).single(),
      supa.from("payments").select("telegram_payment_charge_id").eq("order_id", access.orderId).eq("kind", "charge").eq("outcome", "paid").maybeSingle(),
    ]);
    if (o) transaction = { orderId: o.id, amount_stars: o.amount_stars, paid_at: o.paid_at, is_test_env: o.is_test_env, charge_id: c?.telegram_payment_charge_id ?? null };
  }
  if (!isOwner) await supa.rpc("increment_product_views", { p_product_id: p.id });

  const dto = productDto(p, { owner: isOwner });
  return ok({
    delivery: dto,
    state: { expired, closed, published: p.status === "published" },
    viewer: {
      authenticated: !!session,
      access: access?.kind ?? null,
      orderId: access?.orderId ?? null,
      openOrderId,
      termsAccepted,
    },
    transaction,
  });
});
