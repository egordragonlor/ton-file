import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { buildTransactionRequest, createPurchase } from "@/lib/server/payments";
import { purchaseDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** My purchases (paid + open) */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const { data, error } = await db()
    .from("purchases")
    .select("*, file:files(id, slug, title, extension, size_bytes, status)")
    .eq("buyer_id", s.profileId)
    .in("status", ["paid", "pending", "partial", "failed"])
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ok({
    purchases: (data ?? []).map((p) => ({
      ...purchaseDto(p),
      file: p.file
        ? { id: p.file.id, slug: p.file.slug, title: p.file.title, extension: p.file.extension, size_bytes: Number(p.file.size_bytes), status: p.file.status }
        : null,
    })),
  });
});

const Create = z.object({
  slug: z.string().regex(/^[A-Za-z0-9]{4,32}$/),
  buyerWallet: z.string().max(100).nullable().optional(),
});

/**
 * Creates a payment intent with a unique on-chain reference and returns the
 * exact TON Connect transaction. Amounts and recipients are decided here, on the server.
 */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  const { slug, buyerWallet } = Create.parse(await readJson(req));
  const purchase = await createPurchase(s.profileId, slug, buyerWallet);
  return ok({ purchase: purchaseDto(purchase), transaction: buildTransactionRequest(purchase) });
});
