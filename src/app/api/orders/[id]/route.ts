import { db } from "@/lib/server/supabase";
import { handle, notFound, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * Order status for the checkout screen. The Mini App polls this after
 * openInvoice closes — status only changes when the bot receives
 * successful_payment from Telegram, never from the client callback.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const { data: o } = await db()
    .from("orders")
    .select("id, status, amount_stars, expires_at, paid_at, refunded_at, invoice_link, created_at, product:products(id, slug, title, images:product_images(public_url, sort))")
    .eq("id", id)
    .eq("buyer_id", s.profileId)
    .not("product_id", "is", null)
    .maybeSingle();
  if (!o) throw notFound("Order not found");
  const p = o.product as unknown as { id: string; slug: string; title: string; images: { public_url: string; sort: number }[] };
  const payable = o.status === "created" && new Date(o.expires_at) > new Date();
  return ok({
    order: {
      id: o.id,
      status: payable || o.status !== "created" ? o.status : "expired",
      amount_stars: o.amount_stars,
      paid_at: o.paid_at,
      refunded_at: o.refunded_at,
      created_at: o.created_at,
      invoice_link: payable ? o.invoice_link : null,
    },
    product: { id: p.id, slug: p.slug, title: p.title, cover_url: [...(p.images ?? [])].sort((a, b) => a.sort - b.sort)[0]?.public_url ?? null },
  });
});
