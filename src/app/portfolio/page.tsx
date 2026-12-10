"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { clsx } from "clsx";
import { ArrowUpRight, BadgeCheck, Compass, ImageIcon, Library, PencilLine, Plus, Share2 } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Skeleton } from "@/components/ui/primitives";
import { Stars } from "@/components/ui/stars";
import { Avatar } from "@/components/deals/bits";
import { useApi } from "@/lib/client/use-api";
import { useSession } from "@/lib/client/session";
import { useD } from "@/lib/client/i18n-deals";
import { shareLink } from "@/lib/client/telegram";
import type { DealCardData, Product } from "@/lib/client/types";

interface StudioOverview {
  store: { handle: string; name: string; url: string };
  totals: { orders: number; published: number };
}

/**
 * Portfolio: the freelancer's public showcase (their storefront products),
 * presented Behance-style. The marketplace is reachable from here but is
 * secondary to the deal flow.
 */
export default function PortfolioPage() {
  const d = useD();
  const { me } = useSession();
  const overview = useApi<StudioOverview>("/api/studio/overview");
  const products = useApi<{ products: Product[] }>("/api/studio/products");
  const deals = useApi<{ deals: DealCardData[] }>("/api/deals");

  const works = (products.data?.products ?? []).filter((p) => p.status !== "removed");
  const published = works.filter((p) => p.status === "published");
  const completed = (deals.data?.deals ?? []).filter((x) => x.status === "paid" || x.status === "closed").length;
  const minPrice = published.length ? Math.min(...published.map((p) => p.price_stars)) : null;
  const name = me?.creator?.display_name ?? [me?.first_name, me?.last_name].filter(Boolean).join(" ") ?? "";
  const store = overview.data?.store;

  return (
    <AppShell>
      {/* Profile hero */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="relative mt-3 overflow-hidden rounded-[28px] border border-white/[0.07]">
        <div className="relative h-28 bg-[linear-gradient(120deg,color-mix(in_srgb,var(--a1)_38%,#141420),#141420_50%,color-mix(in_srgb,var(--a2)_24%,#0c0c12))]">
          <div className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,.4)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.4)_1px,transparent_1px)] [background-size:28px_28px]" />
          <div className="absolute -right-8 -top-10 size-40 rounded-full bg-violet-500/30 blur-3xl" />
        </div>
        <div className="relative bg-[#111116] px-5 pb-5">
          <div className="-mt-9 flex items-end justify-between">
            <Avatar person={{ name: name || "?", avatar_url: me?.creator?.avatar_url ?? me?.photo_url ?? null }} size={72} className="ring-4 ring-[#111116]" />
            <Link href="/studio/store">
              <Button size="sm" variant="secondary" icon={<PencilLine className="size-3.5" />}>
                {d("pf.edit")}
              </Button>
            </Link>
          </div>
          <h1 className="mt-3 flex items-center gap-1.5 font-display text-[22px] font-semibold tracking-tight">
            {name || d("pf.title")}
            {me?.creator?.is_verified && <BadgeCheck className="size-5 text-sky-400" />}
          </h1>
          {store?.handle && <p className="text-sm text-[#92929f]">@{store.handle}</p>}
          <p className="mt-2 text-sm leading-relaxed text-white/70">{me?.creator?.bio || d("pf.subtitle")}</p>

          <div className="mt-4 grid grid-cols-3 divide-x divide-white/[0.06] rounded-2xl bg-white/[0.03] py-3 text-center">
            <Stat value={String(published.length)} label={d("pf.works")} />
            <Stat value={String(completed)} label={d("pf.statDeals")} />
            <Stat value={minPrice !== null ? <Stars n={minPrice} /> : "—"} label={d("pf.statFrom")} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button disabled={!store} icon={<Share2 className="size-4" />} onClick={() => store && shareLink(store.url, name)}>
              {d("pf.share")}
            </Button>
            <Link href="/studio/new">
              <Button variant="secondary" className="w-full" icon={<Plus className="size-4" />}>
                {d("pf.add")}
              </Button>
            </Link>
          </div>
        </div>
      </motion.section>

      {/* Works grid */}
      <div className="mb-3 mt-7 flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold tracking-tight">{d("pf.works")}</h2>
        {works.length > 0 && (
          <Link href="/studio/products" className="text-xs text-violet-300">
            {d("pf.services")} →
          </Link>
        )}
      </div>

      {products.loading ? (
        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className={clsx("rounded-[20px]", i % 3 === 0 ? "h-56" : "h-44")} />
          ))}
        </div>
      ) : works.length === 0 ? (
        <div className="card-solid flex flex-col items-center rounded-[24px] px-6 py-10 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-[linear-gradient(135deg,color-mix(in_srgb,var(--a1)_25%,transparent),color-mix(in_srgb,var(--a2)_15%,transparent))]">
            <ImageIcon className="size-6 text-violet-200" />
          </span>
          <p className="mt-4 font-display text-lg font-semibold">{d("pf.empty")}</p>
          <p className="mt-1.5 max-w-xs text-sm text-[#92929f]">{d("pf.emptyText")}</p>
          <Link href="/studio/new" className="mt-5">
            <Button icon={<Plus className="size-4" />}>{d("pf.add")}</Button>
          </Link>
        </div>
      ) : (
        <div className="columns-2 gap-2.5 [column-fill:_balance]">
          {works.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="mb-2.5 break-inside-avoid">
              <Link href={`/studio/products/${p.id}`} className="group block overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#17171f]">
                <div className={clsx("relative overflow-hidden bg-white/[0.03]", i % 3 === 0 ? "aspect-[4/5]" : "aspect-square")}>
                  {p.cover_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.cover_url} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-active:scale-[1.03]" />
                  ) : (
                    <div className="grid size-full place-items-center text-white/20">
                      <ImageIcon className="size-8" />
                    </div>
                  )}
                  {p.status !== "published" && (
                    <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] uppercase tracking-wide text-white/70 backdrop-blur">{p.status.replace("_", " ")}</span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />
                  <Stars n={p.price_stars} className="absolute bottom-2 left-2.5 text-xs font-medium text-white" />
                </div>
                <div className="px-3 py-2.5">
                  <p className="line-clamp-2 text-[13px] font-medium leading-snug">{p.title}</p>
                  {p.category && <p className="mt-0.5 text-[11px] text-[#92929f]">{p.category.name}</p>}
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      )}

      {/* Secondary: marketplace */}
      <div className="mt-6 grid grid-cols-2 gap-2.5">
        <SecondaryLink href="/explore" icon={<Compass className="size-4" />} label={d("pf.explore")} />
        <SecondaryLink href="/library" icon={<Library className="size-4" />} label={d("pf.purchases")} />
      </div>
    </AppShell>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="px-1">
      <p className="font-display text-lg font-semibold tabular-nums">{value}</p>
      <p className="truncate text-[10px] uppercase tracking-[0.1em] text-[#92929f]">{label}</p>
    </div>
  );
}

function SecondaryLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link href={href} className="panel flex items-center gap-2.5 rounded-[18px] px-4 py-3.5 text-sm">
      <span className="text-violet-300">{icon}</span>
      <span className="flex-1">{label}</span>
      <ArrowUpRight className="size-4 text-white/30" />
    </Link>
  );
}
