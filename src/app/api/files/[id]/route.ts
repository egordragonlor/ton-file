import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, notFound, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { deleteObject } from "@/lib/server/storage";
import { fileDto, purchaseDto } from "@/lib/server/dto";
import { toNano } from "@/lib/shared/ton-amount";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function ownFile(profileId: string, id: string) {
  const { data } = await db().from("files").select("*").eq("id", id).eq("owner_id", profileId).maybeSingle();
  if (!data || data.status === "deleted") throw notFound("File not found");
  return data;
}

/** Owner view: file + its sales */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const file = await ownFile(s.profileId, id);
  const supa = db();
  const [{ data: sales }, { data: me }] = await Promise.all([
    supa
      .from("purchases")
      .select("*, buyer:profiles!purchases_buyer_id_fkey(username, first_name)")
      .eq("file_id", id)
      .eq("status", "paid")
      .order("paid_at", { ascending: false })
      .limit(100),
    supa.from("profiles").select("referral_code").eq("id", s.profileId).single(),
  ]);
  return ok({
    file: fileDto(file, me?.referral_code),
    sales: (sales ?? []).map((p) => ({
      ...purchaseDto(p),
      buyer: p.buyer?.username ? `@${p.buyer.username}` : (p.buyer?.first_name ?? "Buyer"),
    })),
  });
});

const Patch = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  price: z.string().trim().max(30).optional(),
  status: z.enum(["active", "paused"]).optional(),
});

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const file = await ownFile(s.profileId, id);
  if (file.status === "blocked") throw badRequest("blocked", "This file was blocked by moderation");
  if (file.status === "uploading") throw badRequest("not_uploaded", "Finish the upload first");
  const body = Patch.parse(await readJson(req));
  const update: Record<string, unknown> = {};
  if (body.title !== undefined) update.title = body.title;
  if (body.description !== undefined) update.description = body.description || null;
  if (body.status !== undefined) update.status = body.status;
  if (body.price !== undefined) {
    const settings = await getSettings();
    let price: bigint;
    try {
      price = toNano(body.price);
    } catch {
      throw badRequest("invalid_price", "Invalid price");
    }
    if (price < BigInt(settings.min_price_nano) || price > BigInt(settings.max_price_nano))
      throw badRequest("price_out_of_range", "Price is outside the allowed range");
    update.price_nano = price.toString();
  }
  const { data, error } = await db().from("files").update(update).eq("id", id).select("*").single();
  if (error) throw error;
  return ok({ file: fileDto(data) });
});

/**
 * Delete. If nobody bought the file, the object is removed from storage.
 * If it has buyers, it is hidden from sale but stays downloadable for them.
 */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const file = await ownFile(s.profileId, id);
  const supa = db();
  const { count } = await supa.from("purchases").select("id", { count: "exact", head: true }).eq("file_id", id);
  if ((count ?? 0) === 0) {
    await deleteObject(file.storage_key).catch(() => {});
    await supa.from("downloads").delete().eq("file_id", id);
    const { error } = await supa.from("files").delete().eq("id", id);
    if (error) throw error;
  } else {
    const { error } = await supa.from("files").update({ status: "deleted" }).eq("id", id);
    if (error) throw error;
  }
  return ok({ deleted: true });
});
