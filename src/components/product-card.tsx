"use client";

import Link from "next/link";
import { clsx } from "clsx";
import { Layers } from "lucide-react";
import { FileIcon } from "./ui/file-icon";
import { Stars } from "./ui/stars";
import { useT } from "@/lib/client/i18n";
import type { Product } from "@/lib/client/types";

function Cover({ p, className }: { p: Product; className?: string }) {
  return (
    <div className={clsx("relative overflow-hidden bg-gradient-to-br from-violet-900/40 via-black to-blue-900/30", className)}>
      {p.cover_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.cover_url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center">
          <FileIcon ext={p.files[0]?.extension ?? ""} size="lg" />
        </div>
      )}
      <div className="absolute left-2 top-2 flex gap-1">
        {p.is_bundle && (
          <span className="flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider backdrop-blur">
            <Layers className="size-3" /> Bundle
          </span>
        )}
        {p.is_demo && <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-black">Demo</span>}
      </div>
    </div>
  );
}

export function ProductCard({ p }: { p: Product }) {
  const t = useT();
  return (
    <Link href={`/p/${p.slug}`} className="group block active:scale-[0.98] transition" aria-label={p.title}>
      <Cover p={p} className="aspect-[4/3] rounded-2xl border border-white/[0.06]" />
      <div className="mt-2.5 px-0.5">
        <p className="line-clamp-1 text-[15px] font-medium leading-snug">{p.title}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="truncate text-xs text-white/40">{p.creator?.name ? t("common.by", { name: p.creator.name }) : p.category?.name}</span>
          <Stars n={p.price_stars} className="shrink-0 text-sm font-semibold" />
        </div>
      </div>
    </Link>
  );
}

export function ProductFeature({ p }: { p: Product }) {
  return (
    <Link href={`/p/${p.slug}`} className="relative block w-[78vw] max-w-[320px] shrink-0 snap-start overflow-hidden rounded-3xl border border-white/[0.08] active:scale-[0.99] transition">
      <Cover p={p} className="aspect-[16/11]" />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent p-4 pt-12">
        <p className="font-display line-clamp-1 text-lg font-semibold">{p.title}</p>
        <div className="mt-1 flex items-center justify-between text-sm">
          <span className="truncate text-white/55">{p.creator?.name}</span>
          <Stars n={p.price_stars} className="font-semibold" />
        </div>
      </div>
    </Link>
  );
}

export function ProductRow({ p, href, right }: { p: Product; href: string; right?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 p-3.5">
      <Cover p={p} className="size-14 shrink-0 rounded-xl [&_.size-16]:size-10" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{p.title}</p>
        <p className="mt-0.5 truncate text-xs text-white/40">{p.category?.name ?? ""}</p>
      </div>
      {right ?? <Stars n={p.price_stars} className="text-sm font-medium" />}
    </Link>
  );
}

export { Cover as ProductCover };
