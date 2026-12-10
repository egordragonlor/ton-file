"use client";

import { useCallback, useRef, useState } from "react";
import { api, uploadWithProgress } from "./api";
import { renderVideoPreview } from "./video-preview";
import { extensionOf } from "../shared/file-types";

export type UploadStage = "queued" | "uploading" | "checking" | "preview" | "ready" | "failed";
export interface UploadItem {
  key: string;
  name: string;
  size: number;
  ext: string;
  progress: number;
  stage: UploadStage;
  error?: string;
  fileId?: string;
  localUrl?: string;
}

const VIDEO = new Set(["mp4", "mov", "webm"]);
const IMAGE = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

/**
 * Upload pipeline for a deal version:
 *  signed PUT (private bucket) → confirm + security scan + server watermark (images)
 *  → for videos: in-browser watermarked low-res preview → upload → server check.
 */
export function useDealUpload(dealId: string | null, opts: { label: string; onFileDone?: () => void }) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const patch = useCallback((key: string, p: Partial<UploadItem>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i))), []);

  const run = useCallback(
    async (id: string, key: string, file: File) => {
      const ext = extensionOf(file.name);
      try {
        patch(key, { stage: "uploading" });
        const r = await api<{ fileId: string; upload: { url: string; contentType: string } }>(`/api/deals/${id}/files`, { method: "POST", json: { fileName: file.name, size: file.size } });
        patch(key, { fileId: r.fileId });
        await uploadWithProgress(r.upload.url, file, r.upload.contentType, (p) => patch(key, { progress: p }));
        patch(key, { stage: "checking", progress: 1 });
        await api(`/api/deals/${id}/files/${r.fileId}`, { method: "POST" });
        if (VIDEO.has(ext)) {
          patch(key, { stage: "preview", progress: 0 });
          const preview = await renderVideoPreview(file, optsRef.current.label, (p) => patch(key, { progress: p }));
          if (preview) {
            const up = await api<{ upload: { url: string; contentType: string }; path: string }>(`/api/deals/${id}/files/${r.fileId}/preview`, {
              method: "POST",
              json: { ext: preview.ext, size: preview.blob.size },
            });
            await uploadWithProgress(up.upload.url, new File([preview.blob], `preview.${preview.ext}`), up.upload.contentType, () => {});
            await api(`/api/deals/${id}/files/${r.fileId}/preview`, { method: "PUT", json: { path: up.path } });
          }
        }
        patch(key, { stage: "ready", progress: 1 });
        optsRef.current.onFileDone?.();
      } catch (e) {
        patch(key, { stage: "failed", error: (e as Error).message });
      }
    },
    [patch],
  );

  const add = useCallback(
    (files: FileList | File[], id = dealId) => {
      if (!id) return;
      for (const file of Array.from(files)) {
        const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const ext = extensionOf(file.name);
        setItems((all) => [
          ...all,
          { key, name: file.name, size: file.size, ext, progress: 0, stage: "queued", localUrl: IMAGE.has(ext) ? URL.createObjectURL(file) : undefined },
        ]);
        queue.current = queue.current.then(() => run(id, key, file));
      }
    },
    [dealId, run],
  );

  const dismiss = useCallback((key: string) => setItems((all) => all.filter((i) => i.key !== key)), []);
  const busy = items.some((i) => !["ready", "failed"].includes(i.stage));
  return { items, add, dismiss, busy, setItems };
}
