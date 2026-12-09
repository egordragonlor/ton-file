"use client";

import Link from "next/link";
import { ShoppingBag, ChevronRight } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Card, Empty, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { PurchaseStatus } from "@/components/ui/status";
import { Ton } from "@/components/ui/ton";
import { useApi } from "@/lib/client/use-api";
import { timeAgo } from "@/lib/client/format";
import { formatBytes } from "@/lib/shared/ton-amount";
import type { Purchase } from "@/lib/client/types";

type Row = Purchase & { file: { id: string; slug: string; title: string; extension: string; size_bytes: number } | null };

export default function PurchasesPage() {
  const { data, loading, error } = useApi<{ purchases: Row[] }>("/api/purchases");
  const rows = data?.purchases ?? [];
  const owned = rows.filter((r) => r.status === "paid");
  const other = rows.filter((r) => r.status !== "paid");
  return (
    <AppShell>
      <PageTitle title="Library" subtitle="Files you've bought" />
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : error ? (
        <Card className="p-4 text-sm text-red-300">{error}</Card>
      ) : rows.length === 0 ? (
        <Empty icon={<ShoppingBag className="size-6" />} title="No purchases yet" text="Open a TON FILE link someone shared with you to buy a file." />
      ) : (
        <div className="space-y-8">
          {owned.length > 0 && (
            <Card className="divide-y divide-white/[0.05]">
              {owned.map((p) => (
                <Link key={p.id} href={`/download/${p.file_id}`} className="flex items-center gap-3 p-4">
                  <FileIcon ext={p.file?.extension ?? ""} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.file?.title ?? "File"}</p>
                    <p className="text-xs text-white/40">{p.file ? formatBytes(p.file.size_bytes) : ""} · {timeAgo(p.paid_at)}</p>
                  </div>
                  <ChevronRight className="size-4 text-white/25" />
                </Link>
              ))}
            </Card>
          )}
          {other.length > 0 && (
            <div>
              <p className="mb-3 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">Payment history</p>
              <Card className="divide-y divide-white/[0.05]">
                {other.map((p) => (
                  <Link key={p.id} href={`/pay/${p.id}`} className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{p.file?.title ?? "File"}</p>
                      <p className="text-xs text-white/40">{timeAgo(p.created_at)} · <Ton nano={p.price_nano} glyph={false} /></p>
                    </div>
                    <PurchaseStatus status={p.status} />
                  </Link>
                ))}
              </Card>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
