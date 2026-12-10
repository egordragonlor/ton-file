import "server-only";
import { env } from "./env";
import { db } from "./supabase";
import { displayName } from "./profiles";
import { buildStartParam, miniAppLink } from "../shared/links";

/** Columns for product cards/pages. Never includes storage paths. */
export const PRODUCT_SELECT = `
  id, slug, title, description, price_stars, status, is_bundle, is_featured, is_demo,
  sales_count, views_count, revenue_stars, removed_reason, published_at, created_at, updated_at, creator_id,
  kind, client_contact, delivery_expires_at,
  category:categories(slug, name, icon),
  images:product_images(id, public_url, sort),
  files:product_files(id, original_name, extension, mime_type, size_bytes, scan_status, scan_note, uploaded_at, role),
  creator:profiles!products_creator_id_fkey(id, username, first_name, last_name, photo_url,
    creator_profiles(handle, display_name, avatar_url, is_verified))`;

export function shareUrl(params: { product?: string; store?: string; ref?: string; delivery?: string }) {
  return miniAppLink(env.botUsername(), env.appShortName(), buildStartParam(params));
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function creatorDto(c: any) {
  if (!c) return null;
  const cp = one(c.creator_profiles) as { handle: string; display_name: string; avatar_url: string | null; is_verified: boolean } | null;
  return {
    id: c.id as string,
    handle: cp?.handle ?? null,
    name: cp?.display_name ?? displayName(c),
    avatar_url: cp?.avatar_url ?? c.photo_url ?? null,
    is_verified: !!cp?.is_verified,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function productDto(p: any, opts: { owner?: boolean; ref?: string | null } = {}) {
  const images = [...(p.images ?? [])].sort((a, b) => a.sort - b.sort);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const visible = (p.files ?? []).filter((f: any) => opts.owner || (f.uploaded_at && f.scan_status === "clean"));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const files = visible.filter((f: any) => (f.role ?? "original") === "original");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const previews = visible.filter((f: any) => f.role === "preview");
  const kind = (p.kind as "listing" | "delivery" | undefined) ?? "listing";
  return {
    id: p.id as string,
    slug: p.slug as string,
    title: p.title as string,
    description: (p.description as string | null) ?? null,
    price_stars: Number(p.price_stars),
    status: p.status as string,
    is_bundle: !!p.is_bundle,
    is_featured: !!p.is_featured,
    is_demo: !!p.is_demo,
    sales_count: Number(p.sales_count ?? 0),
    views_count: Number(p.views_count ?? 0),
    category: one(p.category) as { slug: string; name: string; icon: string } | null,
    cover_url: (images[0]?.public_url as string | undefined) ?? null,
    images: images.map((i) => ({ id: i.id as string, url: i.public_url as string })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    files: files.map((f: any) => ({
      id: f.id as string,
      name: f.original_name as string,
      extension: f.extension as string,
      size_bytes: Number(f.size_bytes),
      ...(opts.owner ? { scan_status: f.scan_status as string, scan_note: f.scan_note as string | null, uploaded: !!f.uploaded_at } : {}),
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    previews: previews.map((f: any) => ({
      id: f.id as string,
      name: f.original_name as string,
      extension: f.extension as string,
      size_bytes: Number(f.size_bytes),
      ...(opts.owner ? { scan_status: f.scan_status as string, scan_note: f.scan_note as string | null, uploaded: !!f.uploaded_at } : {}),
    })),
    total_size: files.reduce((a: number, f: { size_bytes: number }) => a + Number(f.size_bytes), 0),
    creator: creatorDto(p.creator),
    kind,
    delivery_expires_at: (p.delivery_expires_at as string | null) ?? null,
    share_url: kind === "delivery" ? shareUrl({ delivery: p.slug }) : shareUrl({ product: p.slug, ref: opts.ref ?? undefined }),
    published_at: (p.published_at as string | null) ?? null,
    created_at: p.created_at as string,
    ...(opts.owner
      ? { revenue_stars: Number(p.revenue_stars ?? 0), removed_reason: (p.removed_reason as string | null) ?? null, client_contact: (p.client_contact as string | null) ?? null }
      : {}),
  };
}
export type ProductDto = ReturnType<typeof productDto>;

/** Ensure a creator storefront exists (created lazily on the first product). */
export async function ensureCreatorProfile(profileId: string) {
  const supa = db();
  const { data: existing } = await supa.from("creator_profiles").select("*").eq("profile_id", profileId).maybeSingle();
  if (existing) return existing;
  const { data: p } = await supa.from("profiles").select("username, first_name, last_name, photo_url, referral_code").eq("id", profileId).single();
  const base = (p?.username ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24);
  const candidates = [base.length >= 3 ? base : null, `creator_${(p?.referral_code ?? "").toLowerCase()}`].filter(Boolean) as string[];
  for (const handle of [...candidates, `creator_${Date.now().toString(36)}`]) {
    const { data, error } = await supa
      .from("creator_profiles")
      .insert({ profile_id: profileId, handle, display_name: displayName(p ?? {}).slice(0, 64), avatar_url: p?.photo_url ?? null })
      .select("*")
      .single();
    if (!error) return data;
    if (error.code !== "23505") throw error;
  }
  throw new Error("Could not create creator profile");
}
