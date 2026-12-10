"use client";

/**
 * Renders a reduced-quality, watermarked preview of a video in the
 * freelancer's browser (canvas → MediaRecorder). Only this preview is shown to
 * the client before payment; the original stays in the private bucket.
 * Returns null where the browser can't record (the client then sees a locked
 * file card instead).
 */
const MAX_SECONDS = 20;
const MAX_WIDTH = 640;

function pickMime() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4;codecs=avc1", "video/mp4"]) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {}
  }
  return null;
}

export async function renderVideoPreview(file: File, label: string, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: "webm" | "mp4" } | null> {
  const mime = pickMime();
  const canvasProto = typeof HTMLCanvasElement !== "undefined" ? HTMLCanvasElement.prototype : null;
  if (!mime || !canvasProto || !("captureStream" in canvasProto)) return null;

  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    await new Promise<void>((res, rej) => {
      video.onloadedmetadata = () => res();
      video.onerror = () => rej(new Error("Can't decode video"));
      setTimeout(() => rej(new Error("timeout")), 15000);
    });
    const scale = Math.min(1, MAX_WIDTH / (video.videoWidth || MAX_WIDTH));
    const w = Math.max(2, Math.round((video.videoWidth || 640) * scale / 2) * 2);
    const h = Math.max(2, Math.round((video.videoHeight || 360) * scale / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const stream = (canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(24);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 650_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopAt = Math.min(video.duration || MAX_SECONDS, MAX_SECONDS);
    const fs = Math.max(12, Math.round(w / 32));

    const draw = () => {
      ctx.drawImage(video, 0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.42);
      ctx.font = `700 ${fs}px Helvetica, Arial, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      const text = `TON FILE · PREVIEW · ${label}`;
      const tw = ctx.measureText(text).width + fs * 3;
      for (let y = -h; y < h; y += fs * 5) for (let x = -w * 1.5; x < w * 1.5; x += tw) ctx.fillText(text, x + ((y / (fs * 5)) % 2) * (tw / 2), y);
      ctx.restore();
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(0, h - fs * 2.2, w, fs * 2.2);
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = `700 ${Math.round(fs * 0.8)}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("PREVIEW — ORIGINAL UNLOCKS AFTER PAYMENT", w / 2, h - fs * 0.75);
      ctx.textAlign = "start";
    };

    const done = new Promise<Blob>((res) => {
      rec.onstop = () => res(new Blob(chunks, { type: mime.split(";")[0] }));
    });
    rec.start(500);
    await video.play();
    await new Promise<void>((res) => {
      const tick = () => {
        draw();
        onProgress?.(Math.min(1, video.currentTime / stopAt));
        if (video.currentTime >= stopAt || video.ended) return res();
        requestAnimationFrame(tick);
      };
      tick();
    });
    video.pause();
    rec.stop();
    const blob = await done;
    return blob.size ? { blob, ext: mime.startsWith("video/mp4") ? "mp4" : "webm" } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
