import "server-only";
import { S3Client, CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";
import { db } from "./supabase";
import { FILES_BUCKET } from "./storage";

/**
 * Private file storage for transfers.
 *   r2       — Cloudflare R2 (S3 API). Multipart uploads straight from the
 *              browser: multi-GB files, no egress fees.
 *   supabase — Supabase Storage private bucket (fallback when R2 isn't set up).
 * Every object is private; reads go through short-lived signed URLs.
 */
export type Provider = "r2" | "supabase";

const SINGLE_PUT_MAX = 95 * 1024 * 1024; // above this, R2 uploads are multipart
const MIN_PART = 16 * 1024 * 1024;
const MAX_PARTS = 1000;
const UPLOAD_URL_TTL = 6 * 3600;

let client: S3Client | null = null;
function r2() {
  const c = env.r2();
  if (!c) return null;
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${c.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return { s3: client, bucket: c.bucket };
}

export function defaultProvider(): Provider {
  return env.r2() ? "r2" : "supabase";
}

/** Effective per-file limit: Supabase's free plan caps objects at 50 MB. */
export function maxUploadBytes(settingMb: number) {
  return (defaultProvider() === "r2" ? settingMb : Math.min(settingMb, 50)) * 1024 * 1024;
}

export type UploadPlan =
  | { mode: "single"; url: string; headers: Record<string, string> }
  | { mode: "multipart"; uploadId: string; partSize: number; urls: string[] };

/** Signed upload plan for the browser. */
export async function planUpload(provider: Provider, path: string, size: number, contentType: string): Promise<UploadPlan> {
  if (provider === "supabase") {
    const { data, error } = await db().storage.from(FILES_BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw new Error(`Storage upload URL failed: ${error?.message}`);
    return { mode: "single", url: data.signedUrl, headers: { "Content-Type": contentType, "x-upsert": "false" } };
  }
  const c = r2()!;
  if (size <= SINGLE_PUT_MAX) {
    const url = await getSignedUrl(c.s3, new PutObjectCommand({ Bucket: c.bucket, Key: path, ContentType: contentType }), {
      expiresIn: UPLOAD_URL_TTL,
      signableHeaders: new Set(["content-type"]),
    });
    return { mode: "single", url, headers: { "Content-Type": contentType } };
  }
  const partSize = Math.max(MIN_PART, Math.ceil(size / MAX_PARTS / (1024 * 1024)) * 1024 * 1024);
  const parts = Math.ceil(size / partSize);
  const { UploadId } = await c.s3.send(new CreateMultipartUploadCommand({ Bucket: c.bucket, Key: path, ContentType: contentType }));
  if (!UploadId) throw new Error("R2 multipart init failed");
  const urls = await Promise.all(
    Array.from({ length: parts }, (_, i) =>
      getSignedUrl(c.s3, new UploadPartCommand({ Bucket: c.bucket, Key: path, UploadId, PartNumber: i + 1 }), { expiresIn: UPLOAD_URL_TTL }),
    ),
  );
  return { mode: "multipart", uploadId: UploadId, partSize, urls };
}

export async function completeMultipart(path: string, uploadId: string, parts: { PartNumber: number; ETag: string }[]) {
  const c = r2();
  if (!c) throw new Error("R2 not configured");
  await c.s3.send(
    new CompleteMultipartUploadCommand({
      Bucket: c.bucket,
      Key: path,
      UploadId: uploadId,
      MultipartUpload: { Parts: [...parts].sort((a, b) => a.PartNumber - b.PartNumber) },
    }),
  );
}

export async function abortMultipart(path: string, uploadId: string) {
  const c = r2();
  if (!c) return;
  await c.s3.send(new AbortMultipartUploadCommand({ Bucket: c.bucket, Key: path, UploadId: uploadId })).catch(() => {});
}

export async function headObject(provider: Provider, path: string): Promise<{ size: number } | null> {
  if (provider === "supabase") {
    const { data, error } = await db().storage.from(FILES_BUCKET).info(path);
    if (error || !data) return null;
    const d = data as unknown as { size?: number; metadata?: { size?: number } };
    return { size: Number(d.size ?? d.metadata?.size ?? 0) };
  }
  const c = r2()!;
  try {
    const r = await c.s3.send(new HeadObjectCommand({ Bucket: c.bucket, Key: path }));
    return { size: Number(r.ContentLength ?? 0) };
  } catch {
    return null;
  }
}

/** Short-lived signed GET. `download` forces Content-Disposition: attachment with the original name. */
export async function signedGet(provider: Provider, path: string, ttl: number, download?: string) {
  if (provider === "supabase") {
    const { data, error } = await db().storage.from(FILES_BUCKET).createSignedUrl(path, ttl, download ? { download } : undefined);
    if (error || !data) throw new Error(`Signed URL failed: ${error?.message}`);
    return data.signedUrl;
  }
  const c = r2()!;
  const ascii = download ? download.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") : undefined;
  return getSignedUrl(
    c.s3,
    new GetObjectCommand({
      Bucket: c.bucket,
      Key: path,
      ...(download ? { ResponseContentDisposition: `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(download)}` } : {}),
    }),
    { expiresIn: ttl },
  );
}

export async function readBytes(provider: Provider, path: string, bytes?: number): Promise<Uint8Array> {
  const url = await signedGet(provider, path, 120);
  const res = await fetch(url, { headers: bytes ? { Range: `bytes=0-${bytes - 1}` } : {}, cache: "no-store" });
  if (!res.ok && res.status !== 206) throw new Error(`Could not read object (${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  return bytes ? buf.slice(0, bytes) : buf;
}

export async function putObject(provider: Provider, path: string, body: Buffer, contentType: string) {
  if (provider === "supabase") {
    const { error } = await db().storage.from(FILES_BUCKET).upload(path, body, { contentType, upsert: true });
    if (error) throw new Error(error.message);
    return;
  }
  const c = r2()!;
  await c.s3.send(new PutObjectCommand({ Bucket: c.bucket, Key: path, Body: body, ContentType: contentType }));
}

export async function removeObjects(provider: Provider, paths: string[]) {
  const list = paths.filter(Boolean);
  if (!list.length) return;
  if (provider === "supabase") {
    await db().storage.from(FILES_BUCKET).remove(list);
    return;
  }
  const c = r2()!;
  await c.s3.send(new DeleteObjectsCommand({ Bucket: c.bucket, Delete: { Objects: list.map((Key) => ({ Key })) } })).catch(() => {});
}
