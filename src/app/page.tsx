"use client";

import Link from "next/link";
import { ArrowUpRight, Plus, Wallet, Sparkles, ChevronRight, ShoppingBag, FolderUp } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { Ton } from "@/components/ui/ton";
import { FileIcon } from "@/components/ui/file-icon";
import { FileStatus, PurchaseStatus } from "@/components/ui/status";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { timeAgo } from "@/lib/client/format";
import type { FileItem, Purchase } from "@/lib/client/types";

interface Earnings {
  totals: { seller_nano: string; last30_nano: string; sales_count: number; referral_nano: string };
  daily: { date: string; nano: string }[];
}

function Spark({ daily }: { daily: { nano: string }[] }) {
  const vals = daily.map((d) => Number(BigInt(d.nano) / BigInt(1_000_000)));
  const max = Math.max(1, ...vals);
  return (
    <div className="flex h-12 items-end gap-[3px]">
      {vals.map((v, i) => (
        <div
          key={i}
          className="flex-1 rounded-sm bg-gradient-to-t from-violet-600/60 to-blue-400/80"
          style={{ height: `${Math.max(6, (v / max) * 100)}%`, opacity: v ? 1 : 0.18 }}
        />
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { me } = useSession();
  const earnings = useApi<Earnings>("/api/earnings");
  const files = useApi<{ files: FileItem[] }>("/api/files");
  const purchases = useApi<{ purchases: (Purchase & { file: { title: string; extension: string; slug: string } | null })[] }>("/api/purchases");

  return (
    <AppShell>
      <div className="mb-6 mt-4">
        <p className="text-sm text-white/45">Hello{me?.first_name ? `, ${me.first_name}` : ""}</p>
        <h1 className="font-display mt-1 text-[30px] font-semibold leading-[1.1] tracking-tight">
          Your files,<br />
          <span className="gradient-text">your revenue.</span>
        </h1>
      </div>

      <Card glow className="relative mb-4 overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-violet-600/25 blur-3xl" />
        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/40">Total earned</p>
            {earnings.loading ? (
              <Skeleton className="mt-2 h-9 w-40" />
            ) : (
              <Ton nano={earnings.data?.totals.seller_nano ?? "0"} className="font-display mt-1 text-[34px] font-semibold" />
            )}
            <p className="mt-1 text-xs text-white/40">
              {earnings.data ? (
                <>
                  <Ton nano={earnings.data.totals.last30_nano} glyph={false} className="text-white/70" /> last 30 days · {earnings.data.totals.sales_count} sales
                </>
              ) : (
                " "
              )}
            </p>
          </div>
          <Link href="/earnings" className="grid size-9 place-items-center rounded-full bg-white/[0.06]">
            <ArrowUpRight className="size-4" />
          </Link>
        </div>
        {earnings.data && (
          <div className="relative mt-5">
            <Spark daily={earnings.data.daily} />
          </div>
        )}
      </Card>

      {me && !me.wallet_address && (
        <Link href="/wallet">
          <Card className="mb-4 flex items-center gap-3 border-amber-400/20 p-4">
            <div className="grid size-10 place-items-center rounded-xl bg-amber-400/10">
              <Wallet className="size-5 text-amber-300" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium">Connect a payout wallet</p>
              <p className="text-xs text-white/45">Buyers pay straight to it. Required to sell.</p>
            </div>
            <ChevronRight className="size-4 text-white/30" />
          </Card>
        </Link>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3">
        <Link href="/upload">
          <Card className="flex h-full flex-col gap-6 p-4 transition active:scale-[0.98]">
            <div className="grid size-10 place-items-center rounded-xl bg-violet-600/20">
              <Plus className="size-5 text-violet-300" />
            </div>
            <div>
              <p className="font-medium">Upload file</p>
              <p className="text-xs text-white/40">Set a price, share a link</p>
            </div>
          </Card>
        </Link>
        <Link href="/settings#referrals">
          <Card className="flex h-full flex-col gap-6 p-4 transition active:scale-[0.98]">
            <div className="grid size-10 place-items-center rounded-xl bg-blue-600/20">
              <Sparkles className="size-5 text-blue-300" />
            </div>
            <div>
              <p className="font-medium">Invite creators</p>
              <p className="text-xs text-white/40">Earn from their sales</p>
            </div>
          </Card>
        </Link>
      </div>

      <section className="mb-8">
        <SectionTitle action={<Link href="/uploads" className="text-xs text-violet-300">See all</Link>}>Your files</SectionTitle>
        {files.loading ? (
          <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
        ) : files.data?.files.length ? (
          <Card className="divide-y divide-white/[0.05]">
            {files.data.files.slice(0, 3).map((f) => (
              <Link key={f.id} href={`/files/${f.id}`} className="flex items-center gap-3 p-4">
                <FileIcon ext={f.extension} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{f.title}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-white/40">
                    <FileStatus status={f.status} /> {f.sales_count} sales
                  </div>
                </div>
                <Ton nano={f.price_nano} className="text-sm font-medium" />
              </Link>
            ))}
          </Card>
        ) : (
          <Card className="flex items-center gap-3 p-4">
            <FolderUp className="size-5 text-white/30" />
            <p className="flex-1 text-sm text-white/50">No files yet</p>
            <Link href="/upload"><Button size="sm">Upload</Button></Link>
          </Card>
        )}
      </section>

      <section>
        <SectionTitle action={<Link href="/purchases" className="text-xs text-violet-300">Library</Link>}>Recent purchases</SectionTitle>
        {purchases.loading ? (
          <Skeleton className="h-[72px]" />
        ) : purchases.data?.purchases.length ? (
          <Card className="divide-y divide-white/[0.05]">
            {purchases.data.purchases.slice(0, 3).map((p) => (
              <Link key={p.id} href={p.status === "paid" ? `/download/${p.file_id}` : `/pay/${p.id}`} className="flex items-center gap-3 p-4">
                <FileIcon ext={p.file?.extension ?? ""} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.file?.title ?? "File"}</p>
                  <p className="text-xs text-white/40">{timeAgo(p.paid_at ?? p.created_at)}</p>
                </div>
                <PurchaseStatus status={p.status} />
              </Link>
            ))}
          </Card>
        ) : (
          <Card className="flex items-center gap-3 p-4">
            <ShoppingBag className="size-5 text-white/30" />
            <p className="text-sm text-white/50">Files you buy will appear here</p>
          </Card>
        )}
      </section>
    </AppShell>
  );
}
