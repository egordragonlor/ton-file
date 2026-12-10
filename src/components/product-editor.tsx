"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { UploadCloud, X, ImagePlus, Layers, Check, ShieldCheck, Loader2, AlertTriangle } from "lucide-react";
import { clsx } from "clsx";
import { Button, Card, Field, Input, Textarea, Toggle } from "./ui/primitives";
import { FileIcon } from "./ui/file-icon";
import { ScanStatus } from "./ui/badges";
import { CategoryIcon } from "./category-icon";
import { useToast } from "./ui/toast";
import { useSession } from "@/lib/client/session";
import { useT, useCategoryName } from "@/lib/client/i18n";
import { useMainButton } from "@/lib/client/use-main-button";
import { api, uploadWithProgress } from "@/lib/client/api";
import { confirmDialog, haptic } from "@/lib/client/telegram";
import { ACCEPT_ATTR, ACCEPT_IMAGES, ALLOWED_TYPES, IMAGE_TYPES, MAX_IMAGE_BYTES, extensionOf, formatBytes } from "@/lib/shared/file-types";
import type { Product, ProductFile } from "@/lib/client/types";

// ---------------------------------------------------------------------------
// Upload helpers: reserve → PUT to signed URL → confirm (server scans the file)
// ---------------------------------------------------------------------------
export async function uploadProductFile(productId: string, file: File, onProgress: (p: number) => void, role: "original" | "preview" = "original") {
  const r = await api<{ fileId: string; upload: { url: string; contentType: string } }>(`/api/studio/products/${productId}/files`, {
    method: "POST",
    json: { fileName: file.name, size: file.size, role },
  });
  await uploadWithProgress(r.upload.url, file, r.upload.contentType, onProgress);
  const done = await api<{ file: { id: string; original_name: string; extension: string; size_bytes: number; scan_status: string; scan_note: string } }>(
    `/api/studio/products/${productId}/files/${r.fileId}`,
    { method: "POST" },
  );
  return done.file;
}

export async function uploadProductImage(productId: string, file: File) {
  const r = await api<{ image: { id: string }; upload: { url: string; contentType: string } }>(`/api/studio/products/${productId}/images`, {
    method: "POST",
    json: { fileName: file.name, size: file.size },
  });
  await uploadWithProgress(r.upload.url, file, r.upload.contentType, () => {});
  return api<{ image: { id: string; url: string } }>(`/api/studio/products/${productId}/images/${r.image.id}`, { method: "POST" });
}

interface QueuedFile {
  key: string;
  file: File;
  progress: number | null;
  error?: string;
}

interface Props {
  product?: Product;
  bundleProductIds?: string[];
  onChanged?: () => void;
}

export function ProductEditor({ product, bundleProductIds = [], onChanged }: Props) {
  const t = useT();
  const catName = useCategoryName();
  const toast = useToast();
  const router = useRouter();
  const { config } = useSession();
  const isNew = !product;
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(product?.title ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [category, setCategory] = useState(product?.category?.slug ?? "");
  const [price, setPrice] = useState(product ? String(product.price_stars) : "");
  const [isBundle, setIsBundle] = useState(product?.is_bundle ?? false);
  const [bundleIds, setBundleIds] = useState<string[]>(bundleProductIds);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [newImages, setNewImages] = useState<{ key: string; file: File; preview: string }[]>([]);
  const [busy, setBusy] = useState<null | "draft" | "publish">(null);
  const [mine, setMine] = useState<Product[] | null>(null);

  const maxBytes = (config?.maxFileSizeMb ?? 50) * 1024 * 1024;
  const priceN = Number(price);
  const priceValid = Number.isInteger(priceN) && priceN >= (config?.minPriceStars ?? 1) && priceN <= (config?.maxPriceStars ?? 100000);
  const net = priceValid ? priceN - Math.floor((priceN * (config?.commissionBps ?? 0)) / 10000) : 0;
  const existingFiles = product?.files ?? [];
  const hasFiles = existingFiles.some((f) => f.uploaded && f.scan_status === "clean") || queue.length > 0;
  const canPublish = title.trim().length > 0 && priceValid && (isBundle ? bundleIds.length >= 2 : hasFiles) && !busy && product?.status !== "removed";
  const dirty =
    !product ||
    title !== product.title ||
    (description || "") !== (product.description || "") ||
    category !== (product.category?.slug ?? "") ||
    price !== String(product.price_stars);

  useEffect(() => {
    if (!isBundle) return;
    api<{ products: Product[] }>("/api/studio/products")
      .then((r) => setMine(r.products.filter((p) => !p.is_bundle && p.id !== product?.id && p.status !== "removed")))
      .catch(() => setMine([]));
  }, [isBundle, product?.id]);

  useEffect(() => () => newImages.forEach((i) => URL.revokeObjectURL(i.preview)), [newImages]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next: QueuedFile[] = [];
    for (const f of Array.from(list)) {
      const ext = extensionOf(f.name);
      if (!ALLOWED_TYPES[ext]) {
        toast(`.${ext || "?"} — not supported`, "error");
        continue;
      }
      if (f.size > maxBytes) {
        toast(`${f.name}: max ${config?.maxFileSizeMb} MB`, "error");
        continue;
      }
      next.push({ key: `${f.name}-${f.size}-${Math.random()}`, file: f, progress: null });
    }
    const limit = (config?.maxFilesPerProduct ?? 10) - existingFiles.length;
    setQueue((q) => [...q, ...next].slice(0, Math.max(0, limit)));
    if (next.length) haptic.select();
    if (!isNew && product) uploadQueued(product.id, next);
  }

  function addImages(list: FileList | null) {
    if (!list) return;
    const next = Array.from(list)
      .filter((f) => IMAGE_TYPES[extensionOf(f.name)] && f.size <= MAX_IMAGE_BYTES)
      .slice(0, 6 - (product?.images.length ?? 0) - newImages.length)
      .map((file) => ({ key: Math.random().toString(36), file, preview: URL.createObjectURL(file) }));
    if (!next.length) return toast("PNG, JPG, WEBP or GIF up to 5 MB", "error");
    if (!isNew && product) {
      (async () => {
        for (const im of next) {
          try {
            await uploadProductImage(product.id, im.file);
          } catch (e) {
            toast((e as Error).message, "error");
          }
        }
        onChanged?.();
      })();
    } else setNewImages((x) => [...x, ...next]);
  }

  async function uploadQueued(productId: string, items: QueuedFile[]) {
    let failed = 0;
    for (const item of items) {
      try {
        setQueue((q) => q.map((x) => (x.key === item.key ? { ...x, progress: 0, error: undefined } : x)));
        await uploadProductFile(productId, item.file, (p) => setQueue((q) => q.map((x) => (x.key === item.key ? { ...x, progress: p } : x))));
        setQueue((q) => q.filter((x) => x.key !== item.key));
      } catch (e) {
        failed++;
        setQueue((q) => q.map((x) => (x.key === item.key ? { ...x, progress: null, error: (e as Error).message } : x)));
      }
    }
    onChanged?.();
    return failed;
  }

  async function save(publish: boolean) {
    if (!title.trim() || !priceValid) {
      haptic.error();
      return toast(!title.trim() ? t("editor.title") : t("editor.price"), "error");
    }
    setBusy(publish ? "publish" : "draft");
    try {
      let id = product?.id;
      if (!id) {
        const r = await api<{ product: Product }>("/api/studio/products", {
          method: "POST",
          json: { title: title.trim(), description: description.trim(), category: category || undefined, price_stars: priceN, is_bundle: isBundle },
        });
        id = r.product.id;
        for (const im of newImages) await uploadProductImage(id, im.file).catch((e) => toast((e as Error).message, "error"));
        const failed = await uploadQueued(id, queue);
        if (failed) {
          router.replace(`/studio/products/${id}`);
          throw new Error(`${failed} file(s) failed to upload`);
        }
      } else if (dirty) {
        await api(`/api/studio/products/${id}`, {
          method: "PATCH",
          json: { title: title.trim(), description: description.trim() || null, category: category || null, price_stars: priceN },
        });
      }
      if (isBundle) await api(`/api/studio/products/${id}/bundle`, { method: "PUT", json: { productIds: bundleIds } });
      if (publish) {
        const r = await api<{ product: Product }>(`/api/studio/products/${id}/publish`, { method: "POST", json: { action: "publish" } });
        toast(r.product.status === "pending_review" ? t("editor.inReview") : t("editor.published"), "success");
      } else toast(t("editor.saved"), "success");
      haptic.success();
      if (isNew) router.replace(`/studio/products/${id}`);
      else onChanged?.();
    } catch (e) {
      haptic.error();
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function removeFile(f: ProductFile) {
    if (!product || !(await confirmDialog(`${t("common.delete")} ${f.name}?`))) return;
    try {
      await api(`/api/studio/products/${product.id}/files/${f.id}`, { method: "DELETE" });
      onChanged?.();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function removeImage(id: string) {
    if (!product) return;
    try {
      await api(`/api/studio/products/${product.id}/images/${id}`, { method: "DELETE" });
      onChanged?.();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const publishLabel = config?.moderationRequired ? t("editor.submitReview") : t("editor.publish");
  const showPublish = !product || ["draft", "unpublished"].includes(product.status);
  const { native } = useMainButton({ text: publishLabel, onClick: () => save(true), visible: showPublish, loading: busy === "publish", enabled: canPublish });

  const images = useMemo(
    () => [...(product?.images ?? []).map((i) => ({ key: i.id, url: i.url, saved: true })), ...newImages.map((i) => ({ key: i.key, url: i.preview, saved: false }))],
    [product?.images, newImages],
  );

  return (
    <div className="space-y-6">
      {/* Cover & previews */}
      <section>
        <p className="mb-2 px-1 text-[13px] font-medium text-white/60">{t("editor.cover")}</p>
        <input ref={imageInput} type="file" accept={ACCEPT_IMAGES} multiple className="hidden" onChange={(e) => { addImages(e.target.files); e.target.value = ""; }} />
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {images.map((im, i) => (
            <div key={im.key} className="relative size-24 shrink-0 overflow-hidden rounded-2xl border border-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.url} alt="" className="size-full object-cover" />
              {i === 0 && <span className="absolute bottom-1 left-1 rounded-md bg-black/70 px-1.5 text-[10px]">Cover</span>}
              <button
                aria-label="Remove image"
                onClick={() => (im.saved ? removeImage(im.key) : setNewImages((x) => x.filter((y) => y.key !== im.key)))}
                className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/70"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
          {images.length < 6 && (
            <button onClick={() => imageInput.current?.click()} className="grid size-24 shrink-0 place-items-center rounded-2xl border border-dashed border-white/15 text-white/40 transition hover:border-violet-400/50">
              <span className="flex flex-col items-center gap-1 text-[11px]"><ImagePlus className="size-5" />{t("editor.addImage")}</span>
            </button>
          )}
        </div>
      </section>

      <Field label={t("editor.title")}>
        <Input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder={t("editor.titlePh")} />
      </Field>
      <Field label={t("editor.description")}>
        <Textarea value={description} maxLength={4000} rows={5} onChange={(e) => setDescription(e.target.value)} placeholder={t("editor.descriptionPh")} />
      </Field>

      <div>
        <p className="mb-2 px-1 text-[13px] font-medium text-white/60">{t("editor.category")}</p>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {config?.categories.map((c) => (
            <button
              key={c.slug}
              role="radio"
              aria-checked={category === c.slug}
              onClick={() => { haptic.select(); setCategory(category === c.slug ? "" : c.slug); }}
              className={clsx("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition", category === c.slug ? "border-violet-500/70 bg-violet-500/15 text-white" : "border-white/[0.08] text-white/60")}
            >
              <CategoryIcon icon={c.icon} className="size-3.5" />
              {catName(c)}
            </button>
          ))}
        </div>
      </div>

      <Field label={t("editor.price")} hint={priceValid ? t("editor.youGet", { n: net, pct: ((config?.commissionBps ?? 0) / 100).toFixed(0) }) : `${config?.minPriceStars ?? 1}–${config?.maxPriceStars ?? 100000} ⭐`}>
        <div className="relative">
          <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="250" className="pr-20 font-display text-lg" />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-amber-300/90">⭐ Stars</span>
        </div>
      </Field>

      {(isNew || product?.is_bundle) && (
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Layers className="size-5 text-sky-300" />
            <div className="flex-1">
              <p className="text-sm font-medium">{t("editor.bundle")}</p>
              <p className="text-xs text-white/45">{t("editor.bundleHint")}</p>
            </div>
            {isNew && <Toggle checked={isBundle} onChange={setIsBundle} />}
          </div>
          {isBundle && (
            <div className="mt-4 space-y-1.5">
              <p className="text-xs text-white/40">{t("editor.bundleItems")} · {bundleIds.length}</p>
              {mine === null ? (
                <Loader2 className="size-4 animate-spin text-white/30" />
              ) : (
                mine.map((p) => {
                  const on = bundleIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      onClick={() => setBundleIds(on ? bundleIds.filter((x) => x !== p.id) : [...bundleIds, p.id])}
                      className={clsx("flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition", on ? "border-violet-500/60 bg-violet-500/10" : "border-white/[0.06]")}
                    >
                      <span className={clsx("grid size-5 place-items-center rounded-md border", on ? "border-violet-500 bg-violet-600" : "border-white/25")}>{on && <Check className="size-3.5" />}</span>
                      <span className="flex-1 truncate">{p.title}</span>
                      <span className="text-xs text-white/40">{p.price_stars} ⭐</span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </Card>
      )}

      {!isBundle && (
        <section>
          <p className="mb-2 px-1 text-[13px] font-medium text-white/60">{t("editor.files")}</p>
          <input ref={fileInput} type="file" accept={ACCEPT_ATTR} multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <button
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
            className="gradient-border glass flex w-full flex-col items-center rounded-3xl px-6 py-8 text-center"
          >
            <div className="relative mb-3">
              <div className="absolute inset-0 rounded-2xl bg-violet-600/40 blur-xl" />
              <div className="relative grid size-12 place-items-center rounded-2xl bg-[linear-gradient(135deg,#7c3aed,#2563eb)]">
                <UploadCloud className="size-6 text-white" />
              </div>
            </div>
            <p className="font-medium">{t("editor.dropFiles")}</p>
            <p className="mt-1 text-xs text-white/40">{t("editor.dropHint", { mb: config?.maxFileSizeMb ?? 50, n: config?.maxFilesPerProduct ?? 10 })}</p>
          </button>

          {(existingFiles.length > 0 || queue.length > 0) && (
            <Card className="mt-3 divide-y divide-white/[0.05]">
              {existingFiles.map((f) => (
                <div key={f.id} className="flex items-center gap-3 p-3.5">
                  <FileIcon ext={f.extension} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{f.name}</p>
                    <p className="text-xs text-white/40">{formatBytes(f.size_bytes)}{f.scan_status === "rejected" && f.scan_note ? ` · ${f.scan_note}` : ""}</p>
                  </div>
                  {f.uploaded ? <ScanStatus status={f.scan_status ?? "pending"} /> : <AlertTriangle className="size-4 text-amber-300" aria-label="Upload incomplete" />}
                  {product?.status !== "removed" && (
                    <button aria-label={`${t("common.delete")} ${f.name}`} onClick={() => removeFile(f)} className="grid size-7 place-items-center rounded-full bg-white/[0.06]">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <AnimatePresence>
                {queue.map((q) => (
                  <motion.div key={q.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="p-3.5">
                    <div className="flex items-center gap-3">
                      <FileIcon ext={extensionOf(q.file.name)} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{q.file.name}</p>
                        <p className={clsx("text-xs", q.error ? "text-red-300" : "text-white/40")}>
                          {q.error ?? (q.progress === null ? formatBytes(q.file.size) : q.progress < 1 ? `${Math.round(q.progress * 100)}%` : t("editor.checking"))}
                        </p>
                      </div>
                      {q.progress === null ? (
                        <button aria-label="Remove" onClick={() => setQueue((x) => x.filter((y) => y.key !== q.key))} className="grid size-7 place-items-center rounded-full bg-white/[0.06]">
                          <X className="size-3.5" />
                        </button>
                      ) : (
                        <Loader2 className="size-4 animate-spin text-violet-300" />
                      )}
                    </div>
                    {q.progress !== null && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div className="h-full rounded-full bg-[linear-gradient(90deg,#7c3aed,#3b82f6,#22d3ee)]" animate={{ width: `${q.progress * 100}%` }} />
                      </div>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </Card>
          )}
          <p className="mt-2 flex items-start gap-2 px-1 text-xs text-white/35">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            Files are stored privately and scanned before sale. Buyers only get short-lived personal links.
          </p>
        </section>
      )}

      <div className="grid gap-2 pt-2">
        {showPublish && !native && (
          <Button size="lg" disabled={!canPublish} loading={busy === "publish"} onClick={() => save(true)}>{publishLabel}</Button>
        )}
        {(isNew || dirty || isBundle) && (
          <Button variant="secondary" loading={busy === "draft"} disabled={!!busy || product?.status === "removed"} onClick={() => save(false)}>
            {isNew ? t("editor.saveDraft") : t("common.save")}
          </Button>
        )}
      </div>
    </div>
  );
}
