"use client";

import { use, useState } from "react";
import { motion } from "motion/react";
import { Download, ShieldCheck, Clock } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { Ton } from "@/components/ui/ton";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/lib/client/use-api";
import { api } from "@/lib/client/api";
import { haptic, startDownload } from "@/lib/client/telegram";
import { formatBytes } from "@/lib/shared/ton-amount";

interface Meta {
  file: { id: string; slug: string; title: string; extension: string; size_bytes: number; original_name: string };
  isOwner: boolean;
  purchase: { reference: string; paid_at: string; price_nano: string } | null;
}

export default function DownloadPage({ params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = use(params);
  const toast = useToast();
  const { data, loading, error } = useApi<Meta>(`/api/downloads/${fileId}`);
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/downloads/${fileId}`, { method: "POST" });
      haptic.success();
      startDownload(r.url, r.fileName);
    } catch (e) {
      haptic.error();
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell hideNav>
      {loading ? (
        <Skeleton className="mt-6 h-80" />
      ) : error || !data ? (
        <Card className="mt-6 p-6 text-center text-sm text-white/60">{error ?? "Not available"}</Card>
      ) : (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card glow className="relative mt-4 overflow-hidden px-6 pb-8 pt-10 text-center">
            <div className="pointer-events-none absolute left-1/2 top-0 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-600/25 blur-3xl" />
            <div className="relative flex justify-center"><FileIcon ext={data.file.extension} size="xl" /></div>
            <h1 className="font-display relative mt-7 text-2xl font-semibold">{data.file.title}</h1>
            <p className="relative mt-2 truncate text-xs text-white/40">{data.file.original_name} · {formatBytes(data.file.size_bytes)}</p>
            <Button size="lg" className="relative mt-8 w-full" loading={busy} icon={<Download className="size-5" />} onClick={download}>
              Download
            </Button>
          </Card>

          <Card className="mt-3 space-y-3 p-4 text-sm">
            {data.purchase && (
              <div className="flex justify-between">
                <span className="text-white/45">Paid</span>
                <Ton nano={data.purchase.price_nano} />
              </div>
            )}
            {data.purchase && (
              <div className="flex justify-between">
                <span className="text-white/45">Reference</span>
                <code className="font-mono text-xs text-white/70">{data.purchase.reference}</code>
              </div>
            )}
            <div className="flex items-start gap-2 border-t border-white/[0.05] pt-3 text-xs text-white/40">
              <Clock className="mt-0.5 size-3.5 shrink-0" />
              Each download link is private and expires after 5 minutes. Come back any time for a fresh one.
            </div>
            <div className="flex items-start gap-2 text-xs text-white/40">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              Access is tied to your Telegram account.
            </div>
          </Card>
        </motion.div>
      )}
    </AppShell>
  );
}
