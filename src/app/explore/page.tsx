"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Search, Sparkles, FlaskConical } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { ProductCard, ProductFeature } from "@/components/product-card";
import { CategoryIcon } from "@/components/category-icon";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { useT, useCategoryName } from "@/lib/client/i18n";
import type { Product } from "@/lib/client/types";

interface Home {
  featured: Product[];
  recent: Product[];
  popular: Product[];
}

export default function HomePage() {
  const t = useT();
  const catName = useCategoryName();
  const router = useRouter();
  const { config, status } = useSession();
  const { data, loading } = useApi<Home>("/api/catalog?view=home", { public: true });
  const [q, setQ] = useState("");

  const empty = data && !data.recent.length;
  return (
    <AppShell publicOk>
      <section className="mb-6 mt-4">
        <h1 className="font-display text-[32px] font-semibold leading-[1.05] tracking-tight">
          {t("home.heroTitle")}
          <br />
          <span className="gradient-text">{t("home.heroTitle2")}</span>
        </h1>
        <p className="mt-2 max-w-xs text-sm text-white/50">{t("home.heroText")}</p>
        <form
          role="search"
          className="relative mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/search${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
          }}
        >
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/35" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("home.searchPlaceholder")}
            aria-label={t("home.searchPlaceholder")}
            enterKeyHint="search"
            className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] pl-11 pr-4 text-white placeholder:text-white/30 outline-none transition focus:border-violet-500/60 focus:ring-4 focus:ring-violet-500/10"
          />
        </form>
      </section>

      {(config?.demo || config?.testEnv) && (
        <Card className="mb-6 flex items-center gap-3 border-sky-400/20 bg-sky-400/[0.04] p-3.5 text-xs text-sky-100/80">
          <FlaskConical className="size-4 shrink-0 text-sky-300" />
          {t("home.demoBanner")}
        </Card>
      )}

      {config && (
        <section className="mb-8" aria-label={t("home.categories")}>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {config.categories.map((c) => (
              <Link
                key={c.slug}
                href={`/search?category=${c.slug}`}
                className="flex shrink-0 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-sm text-white/80 transition active:scale-95"
              >
                <CategoryIcon icon={c.icon} className="size-4 text-violet-300" />
                {catName(c)}
              </Link>
            ))}
          </div>
        </section>
      )}

      {loading ? (
        <div className="space-y-6">
          <Skeleton className="h-56 w-4/5" />
          <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[4/3]" />)}</div>
        </div>
      ) : empty ? (
        <Card className="flex flex-col items-center px-6 py-12 text-center">
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-violet-600/15">
            <Sparkles className="size-6 text-violet-300" />
          </div>
          <p className="font-display text-lg font-medium">{t("home.emptyTitle")}</p>
          <p className="mt-1 text-sm text-white/45">{t("home.emptyText")}</p>
          {status === "ready" && (
            <Link href="/studio/new" className="mt-5"><Button>{t("home.sellCta")}</Button></Link>
          )}
        </Card>
      ) : (
        data && (
          <>
            {data.featured.length > 0 && (
              <section className="mb-8">
                <SectionTitle>{t("home.featured")}</SectionTitle>
                <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
                  {data.featured.map((p) => <ProductFeature key={p.id} p={p} />)}
                </div>
              </section>
            )}
            {data.popular.length > 0 && (
              <section className="mb-8">
                <SectionTitle action={<Link href="/search?sort=popular" className="text-xs text-violet-300">{t("common.seeAll")}</Link>}>{t("home.popular")}</SectionTitle>
                <div className="grid grid-cols-2 gap-x-3 gap-y-5">{data.popular.slice(0, 4).map((p) => <ProductCard key={p.id} p={p} />)}</div>
              </section>
            )}
            <section>
              <SectionTitle action={<Link href="/search" className="text-xs text-violet-300">{t("common.seeAll")}</Link>}>{t("home.recent")}</SectionTitle>
              <div className="grid grid-cols-2 gap-x-3 gap-y-5">{data.recent.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            </section>
          </>
        )
      )}
    </AppShell>
  );
}
