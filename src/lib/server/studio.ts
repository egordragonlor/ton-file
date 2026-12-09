import "server-only";
import { db } from "./supabase";
import { notFound, forbidden } from "./http";
import { PRODUCT_SELECT } from "./dto";

/** Loads a product the caller owns (or throws). */
export async function ownProduct(profileId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Product not found");
  const { data } = await db().from("products").select(PRODUCT_SELECT).eq("id", id).maybeSingle();
  if (!data) throw notFound("Product not found");
  if (data.creator_id !== profileId) throw forbidden("Not your product");
  return data;
}
