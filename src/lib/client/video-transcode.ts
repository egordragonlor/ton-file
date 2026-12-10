"use client";

/**
 * Full-length 720p H.264 MP4 preview made in the creator's browser with
 * WebCodecs (mediabunny). The original never leaves storage unless unlocked;
 * clients stream this preview. When the transfer is paid and unpaid, a
 * diagonal watermark is burned into every frame.
 * Returns null if this browser can't encode (caller falls back).
 */
export async function transcodePreview(
  file: File,
  opts: { watermark: string | null; onProgress?: (p: number) => void; signal?: AbortSignal },
): Promise<{ blob: Blob; duration: number; width: number; height: number } | null> {
  if (typeof VideoEncoder === "undefined" || typeof OffscreenCanvas === "undefined") return null;
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) return null;
  const duration = await input.computeDuration();
  const srcW = track.displayWidth;
  const srcH = track.displayHeight;
  const scale = Math.min(1, 1280 / Math.max(srcW, srcH));
  const w = Math.max(2, Math.round((srcW * scale) / 2) * 2);
  const h = Math.max(2, Math.round((srcH * scale) / 2) * 2);
  if (!(await mb.canEncodeVideo("avc", { width: w, height: h }))) return null;

  let canvas: OffscreenCanvas | null = null;
  let ctx: OffscreenCanvasRenderingContext2D | null = null;
  const label = opts.watermark;
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  const conversion = await mb.Conversion.init({
    input,
    output,
    showWarnings: false,
    video: {
      width: w,
      height: h,
      fit: "contain",
      codec: "avc",
      quality: duration > 900 ? mb.QUALITY_LOW : mb.QUALITY_MEDIUM,
      forceTranscode: true,
      ...(label
        ? {
            process: (sample) => {
              if (!canvas) {
                canvas = new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
                ctx = canvas.getContext("2d");
              }
              if (!ctx || !canvas) return sample;
              const cw = canvas.width;
              const ch = canvas.height;
              sample.draw(ctx, 0, 0, cw, ch);
              ctx.save();
              ctx.translate(cw / 2, ch / 2);
              ctx.rotate(-0.4);
              const fs = Math.max(14, Math.round(Math.min(cw, ch) / 18));
              ctx.font = `700 ${fs}px Helvetica, Arial, sans-serif`;
              ctx.fillStyle = "rgba(255,255,255,0.22)";
              ctx.textAlign = "center";
              const stepY = fs * 4;
              const stepX = ctx.measureText(label).width + fs * 3;
              for (let y = -ch; y <= ch; y += stepY) for (let x = -cw * 1.2; x <= cw * 1.2; x += stepX) ctx.fillText(label, x + ((y / stepY) % 2 ? stepX / 2 : 0), y);
              ctx.restore();
              return canvas;
            },
          }
        : {}),
    },
    audio: { codec: "aac", quality: mb.QUALITY_LOW },
  });
  if (!conversion.isValid) return null;
  if (opts.onProgress) conversion.onProgress = (p) => opts.onProgress!(p);
  opts.signal?.addEventListener("abort", () => void conversion.cancel());
  await conversion.execute();
  const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
  if (!buf) return null;
  return { blob: new Blob([buf], { type: "video/mp4" }), duration, width: w, height: h };
}
