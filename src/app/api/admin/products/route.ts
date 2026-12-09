import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { PRODUCT_SELECT, productDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "moderator");
  const status = new URL(req.url).searchParams.get("status");
  let q = db().from("products").select(PRODUCT_SELECT).order("updated_at", { ascending: false }).limit(100);
  if (status && ["draft", "pending_review", "published", "unpublished", "removed"].includes(status)) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw error;
  return ok({ products: (data ?? []).map((p) => productDto(p, { owner: true })) });
});
