"use client";

import { api } from "./api";
import type { UploadPlan } from "./transfer-types";

/** PUT a blob with progress. Returns the ETag header (needed for multipart parts). */
function put(url: string, body: Blob, headers: Record<string, string>, onProgress: (loaded: number) => void, signal?: AbortSignal) {
  return new Promise<string | null>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.getResponseHeader("ETag")) : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed — network error"));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(body);
  });
}

async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      last = e;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw last;
}

/**
 * Executes a server-issued upload plan straight to storage (the file never
 * passes through our server). Multipart parts go 4 at a time with retries.
 */
export async function runUpload(plan: UploadPlan, blob: Blob, contentType: string, onProgress: (p: number) => void, signal?: AbortSignal) {
  if (plan.mode === "single") {
    await withRetry(() => put(plan.url, blob, plan.headers, (l) => onProgress(l / blob.size), signal));
    onProgress(1);
    return undefined;
  }
  const loaded = new Array(plan.urls.length).fill(0);
  const report = () => onProgress(loaded.reduce((a, b) => a + b, 0) / blob.size);
  const parts: { PartNumber: number; ETag: string }[] = [];
  let next = 0;
  const worker = async () => {
    while (next < plan.urls.length) {
      const i = next++;
      const chunk = blob.slice(i * plan.partSize, Math.min(blob.size, (i + 1) * plan.partSize));
      const etag = await withRetry(() => {
        loaded[i] = 0;
        return put(plan.urls[i], chunk, {}, (l) => ((loaded[i] = l), report()), signal);
      });
      if (!etag) throw new Error("Storage didn't return an ETag — check the bucket CORS (ExposeHeaders: ETag)");
      parts.push({ PartNumber: i + 1, ETag: etag });
      loaded[i] = chunk.size;
      report();
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, plan.urls.length) }, worker));
  return parts.sort((a, b) => a.PartNumber - b.PartNumber);
}

export interface UploadedFile {
  fileId: string;
}

/** Reserve → upload → complete, for one original file. */
export async function uploadOriginal(transferId: string, file: File, onProgress: (p: number) => void, signal?: AbortSignal): Promise<UploadedFile> {
  const { fileId, plan } = await api<{ fileId: string; plan: UploadPlan }>(`/api/transfers/${transferId}/files`, { method: "POST", json: { fileName: file.name, size: file.size } });
  try {
    const parts = await runUpload(plan, file, plan.mode === "single" ? (plan.headers["Content-Type"] ?? "application/octet-stream") : "", onProgress, signal);
    await api(`/api/transfers/${transferId}/files/${fileId}`, { method: "POST", json: { parts } });
  } catch (e) {
    await api(`/api/transfers/${transferId}/files/${fileId}`, { method: "DELETE" }).catch(() => {});
    throw e;
  }
  return { fileId };
}

/** Upload a browser-rendered video preview for an already uploaded original. */
export async function uploadVideoPreview(transferId: string, fileId: string, preview: { blob: Blob; duration?: number; width?: number; height?: number }) {
  const base = `/api/transfers/${transferId}/files/${fileId}/preview`;
  const { path, plan } = await api<{ path: string; plan: UploadPlan }>(base, { method: "POST", json: { size: preview.blob.size } });
  const parts = await runUpload(plan, preview.blob, "video/mp4", () => {});
  await api(base, {
    method: "PUT",
    json: { path, duration: preview.duration, width: preview.width, height: preview.height, uploadId: plan.mode === "multipart" ? plan.uploadId : undefined, parts },
  });
}
