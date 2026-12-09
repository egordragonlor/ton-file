import "server-only";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";

let client: S3Client | null = null;

function s3() {
  if (!client) {
    const c = env.s3();
    client = new S3Client({
      region: c.S3_REGION,
      endpoint: c.S3_ENDPOINT,
      forcePathStyle: c.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: c.S3_ACCESS_KEY_ID, secretAccessKey: c.S3_SECRET_ACCESS_KEY },
      // Don't add CRC checksum headers to presigned PUTs (browsers can't compute them)
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return client;
}

const bucket = () => env.s3().S3_BUCKET;

export const UPLOAD_URL_TTL = 15 * 60; // seconds
export const DOWNLOAD_URL_TTL = 5 * 60; // seconds

/** Presigned PUT. Content-Type and Content-Length are signed, so the browser must send exactly these. */
export async function presignUpload(key: string, contentType: string, size: number) {
  const cmd = new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: size });
  return getSignedUrl(s3(), cmd, {
    expiresIn: UPLOAD_URL_TTL,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

/** Short-lived presigned GET that forces a download with the original file name. */
export async function presignDownload(key: string, fileName: string, contentType: string) {
  const ascii = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const cmd = new GetObjectCommand({
    Bucket: bucket(),
    Key: key,
    ResponseContentDisposition: `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    ResponseContentType: contentType,
  });
  return getSignedUrl(s3(), cmd, { expiresIn: DOWNLOAD_URL_TTL });
}

export async function headObject(key: string) {
  try {
    const r = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: Number(r.ContentLength ?? 0), contentType: r.ContentType ?? null };
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || (e as Error).name === "NotFound") return null;
    throw e;
  }
}

/** First bytes of an object, used for magic-number sniffing. */
export async function readHead(key: string, bytes = 4100): Promise<Uint8Array> {
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: `bytes=0-${bytes - 1}` }));
  return r.Body ? await r.Body.transformToByteArray() : new Uint8Array();
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}
