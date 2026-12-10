import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { createOrder } from "@/lib/server/commerce";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const Body = z.object({ slug: z.string().regex(/^[A-Za-z0-9]{6,24}$/), acceptTerms: z.boolean().default(false) });

/** Checkout step 1: create the order + Telegram Stars invoice link (opened with WebApp.openInvoice). */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  rateLimit(`order:${s.profileId}`, 10, 60_000);
  const { slug, acceptTerms } = Body.parse(await readJson(req));
  return ok(await createOrder(s, slug, acceptTerms));
});

/** Purchase history (all statuses). */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const { data, error } = await db()
    .from("orders")
    .select("id, status, amount_stars, created_at, paid_at, refunded_at, refund_reason, is_test_env, product:products(id, slug, title, is_bundle, images:product_images(public_url, sort))")
    .eq("buyer_id", s.profileId)
    .not("product_id", "is", null)
    .neq("status", "created")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ok({
    orders: (data ?? []).map((o) => {
      const p = o.product as unknown as { id: string; slug: string; title: string; is_bundle: boolean; images: { public_url: string; sort: number }[] } | null;
      return {
        id: o.id,
        status: o.status,
        amount_stars: o.amount_stars,
        created_at: o.created_at,
        paid_at: o.paid_at,
        refunded_at: o.refunded_at,
        refund_reason: o.refund_reason,
        is_test_env: o.is_test_env,
        product: p ? { id: p.id, slug: p.slug, title: p.title, is_bundle: p.is_bundle, cover_url: [...(p.images ?? [])].sort((a, b) => a.sort - b.sort)[0]?.public_url ?? null } : null,
      };
    }),
  });
});
