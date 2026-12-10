import "server-only";
import { z } from "zod";
import { db } from "./supabase";
import { badRequest } from "./http";
import { getSettings } from "./settings";
import { getRates, toStars } from "./rates";

export const DealInput = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(4000).nullable().optional(),
  clientUsername: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, ""))
    .refine((v) => v === "" || /^[A-Za-z0-9_]{4,32}$/.test(v), "Invalid Telegram username")
    .nullable()
    .optional(),
  categorySlug: z.string().max(40).nullable().optional(),
  price: z.number().positive().max(1_000_000),
  currency: z.enum(["USD", "TON", "XTR"]),
  revisions: z.number().int().min(0).max(20),
});

export async function priceFromInput(price: number, currency: "USD" | "TON" | "XTR") {
  const [settings, rates] = await Promise.all([getSettings(), getRates()]);
  const stars = toStars(price, currency, rates);
  if (stars < settings.min_price_stars || stars > settings.max_price_stars) {
    throw badRequest("price_out_of_range", `Price must be between ${settings.min_price_stars} and ${settings.max_price_stars} Stars`);
  }
  return stars;
}

export async function categoryId(slug: string | null | undefined) {
  if (!slug) return null;
  const { data } = await db().from("categories").select("id").eq("slug", slug).maybeSingle();
  return data?.id ?? null;
}

