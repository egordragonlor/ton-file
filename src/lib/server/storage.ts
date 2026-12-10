import "server-only";
import { db } from "./supabase";

/**
 * Supabase Storage.
 *   product-files  — PRIVATE bucket for paid files (signed URLs only)
 *   product-images — public bucket for covers/thumbnails (never paid content)
 */
export const FILES_BUCKET = "product-files";
export const IMAGES_BUCKET = "product-images";
export const DOWNLOAD_URL_TTL = 300; // seconds

/** One-time signed upload URL (valid ~2h). The browser PUTs the bytes directly. */
export async function createUploadUrl(bucket: string, path: string) {
  const { data, error } = await db().storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Storage upload URL failed: ${error?.message}`);
  return data.signedUrl;
}

export async function objectInfo(bucket: string, path: string): Promise<{ size: number; contentType: string | null } | null> {
  const { data, error } = await db().storage.from(bucket).info(path);
  if (error || !data) return null;
  const d = data as unknown as { size?: number; contentType?: string; metadata?: { size?: number; mimetype?: string } };
  return { size: Number(d.size ?? d.metadata?.size ?? 0), contentType: d.contentType ?? d.metadata?.mimetype ?? null };
}

/** Short-lived signed GET that forces a download with the original file name. */
export async function signedDownloadUrl(path: string, fileName: string, ttl = DOWNLOAD_URL_TTL) {
  const { data, error } = await db().storage.from(FILES_BUCKET).createSignedUrl(path, ttl, { download: fileName });
  if (error || !data) throw new Error(`Signed URL failed: ${error?.message}`);
  return data.signedUrl;
}

/** Short-lived signed GET for inline viewing (preview streaming). No download disposition. */
export async function signedViewUrl(path: string, ttl = 1800) {
  const { data, error } = await db().storage.from(FILES_BUCKET).createSignedUrl(path, ttl);
  if (error || !data) throw new Error(`Signed URL failed: ${error?.message}`);
  return data.signedUrl;
}

/** First bytes of a private object for magic-number sniffing (Range request on a 60s signed URL). */
export async function readHead(path: string, bytes = 4100): Promise<Uint8Array> {
  const { data, error } = await db().storage.from(FILES_BUCKET).createSignedUrl(path, 60);
  if (error || !data) throw new Error(`Signed URL failed: ${error?.message}`);
  const res = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${bytes - 1}` }, cache: "no-store" });
  if (!res.ok && res.status !== 206) throw new Error(`Could not read object (${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.slice(0, bytes);
}

export async function removeObjects(bucket: string, paths: string[]) {
  if (!paths.length) return;
  const { error } = await db().storage.from(bucket).remove(paths);
  if (error) console.warn("[storage] remove failed", error.message);
}

export function publicImageUrl(path: string) {
  return db().storage.from(IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}
