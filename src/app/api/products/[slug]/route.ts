import { db } from "@/lib/server/supabase";
import { handle, notFound, ok } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";
import { productAccess } from "@/lib/server/commerce";

export const dynamic = "force-dynamic";

/** Public product page + the viewer's relation to it. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  if (!/^[A-Za-z0-9]{6,24}$/.test(slug)) throw notFound();
  const supa = db();
  const { data: p } = await supa.from("products").select(PRODUCT_SELECT).eq("slug", slug).maybeSingle();
  if (!p) throw notFound("Product not found");

  const session = await getSession(req);
  const access = session ? await productAccess(session, p) : null;
  const isOwner = access?.kind === "owner";
  const visible = p.status === "published" || isOwner || access?.kind === "staff" || access?.kind === "buyer" || access?.kind === "bundle";
  if (!visible || (p.status === "removed" && !isOwner && access?.kind !== "staff")) throw notFound("Product not available");

  let bundleItems: ReturnType<typeof productDto>[] = [];
  if (p.is_bundle) {
    const { data: items } = await supa.from("bundle_items").select("product_id").eq("bundle_id", p.id);
    const ids = (items ?? []).map((i) => i.product_id);
    if (ids.length) {
      const { data: rows } = await supa.from("products").select(PRODUCT_SELECT).in("id", ids);
      bundleItems = (rows ?? []).map((r) => productDto(r));
    }
  }

  let openOrder = null;
  let termsAccepted = false;
  if (session && !access) {
    const [{ data: o }, { data: me }] = await Promise.all([
      supa
        .from("orders")
        .select("id, status, invoice_link, expires_at")
        .eq("product_id", p.id)
        .eq("buyer_id", session.profileId)
        .eq("status", "created")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supa.from("profiles").select("terms_accepted_at, referral_code").eq("id", session.profileId).single(),
    ]);
    openOrder = o ?? null;
    termsAccepted = !!me?.terms_accepted_at;
  }
  if (!isOwner) await supa.rpc("increment_product_views", { p_product_id: p.id });

  let ref: string | null = null;
  if (session) {
    const { data: me } = await supa.from("profiles").select("referral_code").eq("id", session.profileId).single();
    ref = me?.referral_code ?? null;
  }

  return ok({
    product: productDto(p, { owner: isOwner, ref }),
    bundleItems,
    viewer: {
      authenticated: !!session,
      access: access?.kind ?? null,
      orderId: access?.orderId ?? null,
      openOrderId: openOrder?.id ?? null,
      termsAccepted,
    },
  });
});
