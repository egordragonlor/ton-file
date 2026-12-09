"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, SearchX } from "lucide-react";
import { clsx } from "clsx";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Empty, Skeleton } from "@/components/ui/primitives";
import { ProductCard } from "@/components/product-card";
import { useSession } from "@/lib/client/session";
import { useT, useCategoryName, type TKey } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import type { Product } from "@/lib/client/types";

const SORTS = ["new", "popular", "price_asc", "price_desc"] as const;

function SearchInner() {
  const t = useT();
  const catName = useCategoryName();
  const router = useRouter();
  const params = useSearchParams();
  const { config, status } = useSession();
  const [q, setQ] = useState(params.get("q") ?? "");
  const category = params.get("category") ?? "";
  const sort = (params.get("sort") ?? "new") as (typeof SORTS)[number];
  const [items, setItems] = useState<Product[] | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`/search?${next.toString()}`);
  };

  const load = useCallback(
    async (p: number) => {
      setLoading(true);
      const qs = new URLSearchParams({ sort, page: String(p) });
      const query = params.get("q");
      if (query) qs.set("q", query);
      if (category) qs.set("category", category);
      try {
        const r = await api<{ products: Product[]; hasMore: boolean }>(`/api/catalog?${qs}`);
        setItems((prev) => (p === 0 ? r.products : [...(prev ?? []), ...r.products]));
        setHasMore(r.hasMore);
        setPage(p);
      } finally {
        setLoading(false);
      }
    },
    [params, sort, category],
  );

  useEffect(() => {
    if (status === "ready" || status === "outside") load(0);
  }, [status, load]);

  return (
    <>
      <PageTitle title={t("search.title")} />
      <form
        role="search"
        className="relative mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          setParam("q", q.trim());
        }}
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/35" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("home.searchPlaceholder")}
          aria-label={t("home.searchPlaceholder")}
          enterKeyHint="search"
          autoFocus={!category}
          className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] pl-11 pr-4 text-white placeholder:text-white/30 outline-none focus:border-violet-500/60 focus:ring-4 focus:ring-violet-500/10"
        />
      </form>
      <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
        {[{ slug: "", name: t("search.all") }, ...(config?.categories ?? [])].map((c) => (
          <button
            key={c.slug || "all"}
            onClick={() => setParam("category", c.slug)}
            className={clsx("shrink-0 rounded-full px-3.5 py-1.5 text-sm transition", category === c.slug ? "bg-white text-black" : "border border-white/[0.08] bg-white/[0.03] text-white/70")}
          >
            {c.slug ? catName(c) : c.name}
          </button>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mb-5 flex gap-4 overflow-x-auto px-4 text-sm">
        {SORTS.map((s) => (
          <button key={s} onClick={() => setParam("sort", s === "new" ? "" : s)} className={clsx("shrink-0", sort === s ? "text-white" : "text-white/40")}>
            {t(`search.sort.${s}` as TKey)}
          </button>
        ))}
      </div>
      {items === null ? (
        <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-[4/3]" />)}</div>
      ) : items.length === 0 ? (
        <Empty icon={<SearchX className="size-6" />} title={t("search.noResults")} text={t("search.noResultsText")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          {hasMore && (
            <Button variant="secondary" className="mt-6 w-full" loading={loading} onClick={() => load(page + 1)}>
              {t("common.loadMore")}
            </Button>
          )}
        </>
      )}
    </>
  );
}

export default function SearchPage() {
  return (
    <AppShell publicOk>
      <Suspense fallback={<Skeleton className="mt-6 h-40" />}>
        <SearchInner />
      </Suspense>
    </AppShell>
  );
}
