"use client";

import Link from "next/link";
import { FolderUp, Eye, ShoppingCart } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, Empty, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { FileStatus } from "@/components/ui/status";
import { Ton } from "@/components/ui/ton";
import { useApi } from "@/lib/client/use-api";
import { formatBytes } from "@/lib/shared/ton-amount";
import type { FileItem } from "@/lib/client/types";

export default function UploadsPage() {
  const { data, loading, error } = useApi<{ files: FileItem[] }>("/api/files");
  const files = data?.files ?? [];
  return (
    <AppShell>
      <PageTitle title="My files" subtitle={data ? `${files.length} file${files.length === 1 ? "" : "s"}` : undefined} action={<Link href="/upload"><Button size="sm">New</Button></Link>} />
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : error ? (
        <Card className="p-4 text-sm text-red-300">{error}</Card>
      ) : files.length === 0 ? (
        <Empty icon={<FolderUp className="size-6" />} title="Nothing here yet" text="Upload your first file and start selling in a minute." action={<Link href="/upload"><Button>Upload file</Button></Link>} />
      ) : (
        <div className="space-y-3">
          {files.map((f) => (
            <Link key={f.id} href={`/files/${f.id}`} className="block">
              <Card className="p-4 transition active:scale-[0.99]">
                <div className="flex items-center gap-3">
                  <FileIcon ext={f.extension} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{f.title}</p>
                    <p className="text-xs text-white/40">{f.extension.toUpperCase()} · {formatBytes(f.size_bytes)}</p>
                  </div>
                  <Ton nano={f.price_nano} className="font-display font-medium" />
                </div>
                <div className="mt-3 flex items-center gap-4 border-t border-white/[0.05] pt-3 text-xs text-white/45">
                  <FileStatus status={f.status} />
                  <span className="flex items-center gap-1"><ShoppingCart className="size-3.5" />{f.sales_count}</span>
                  <span className="flex items-center gap-1"><Eye className="size-3.5" />{f.views_count}</span>
                  <span className="ml-auto"><Ton nano={f.revenue_nano} glyph={false} className="text-white/70" /></span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
