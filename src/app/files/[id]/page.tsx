"use client";

import { use, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "motion/react";
import { Copy, Share2, Pause, Play, Trash2, Download, ExternalLink, PartyPopper, Pencil, Check } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Field, Input, SectionTitle, Skeleton, Textarea } from "@/components/ui/primitives";
import { FileIcon } from "@/components/ui/file-icon";
import { FileStatus } from "@/components/ui/status";
import { Ton } from "@/components/ui/ton";
import { useToast } from "@/components/ui/toast";
import { useApi } from "@/lib/client/use-api";
import { api } from "@/lib/client/api";
import { confirmDialog, haptic, shareLink, startDownload } from "@/lib/client/telegram";
import { copyText, timeAgo } from "@/lib/client/format";
import { formatBytes, fromNano } from "@/lib/shared/ton-amount";
import type { FileItem, Purchase } from "@/lib/client/types";

interface Detail {
  file: FileItem;
  sales: (Purchase & { buyer: string })[];
}

export default function FileDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const isNew = useSearchParams().get("new") === "1";
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Detail>(`/api/files/${id}`);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", price: "" });
  const [busy, setBusy] = useState<string | null>(null);

  const f = data?.file;

  async function patch(body: Record<string, unknown>, label: string) {
    setBusy(label);
    try {
      await api(`/api/files/${id}`, { method: "PATCH", json: body });
      haptic.success();
      await reload();
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!(await confirmDialog("Delete this file? Buyers keep access to files they already purchased."))) return;
    setBusy("delete");
    try {
      await api(`/api/files/${id}`, { method: "DELETE" });
      toast("File deleted", "success");
      router.replace("/uploads");
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(null);
    }
  }

  async function download() {
    setBusy("download");
    try {
      const r = await api<{ url: string; fileName: string }>(`/api/downloads/${id}`, { method: "POST" });
      startDownload(r.url, r.fileName);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppShell>
      {loading ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-40" /><Skeleton className="h-24" /></div>
      ) : error || !f ? (
        <Card className="mt-4 p-5 text-sm text-red-300">{error ?? "Not found"}</Card>
      ) : (
        <>
          {isNew && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="mb-4 mt-3 flex items-center gap-3 border-emerald-400/20 bg-emerald-400/[0.04] p-4">
                <PartyPopper className="size-5 text-emerald-300" />
                <p className="text-sm">Your file is live. Share the link below to start selling.</p>
              </Card>
            </motion.div>
          )}

          <Card glow className="relative mt-3 overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-blue-600/20 blur-3xl" />
            <div className="relative flex items-start gap-4">
              <FileIcon ext={f.extension} size="lg" />
              <div className="min-w-0 flex-1">
                <FileStatus status={f.status} />
                <h1 className="font-display mt-2 text-xl font-semibold leading-snug">{f.title}</h1>
                <p className="mt-1 truncate text-xs text-white/40">{f.original_name} · {formatBytes(f.size_bytes)}</p>
              </div>
            </div>
            <div className="relative mt-5 grid grid-cols-3 gap-2 text-center">
              {[
                ["Price", <Ton key="p" nano={f.price_nano} className="font-medium" />],
                ["Sales", <span key="s" className="font-medium">{f.sales_count}</span>],
                ["Earned", <Ton key="e" nano={f.revenue_nano} glyph={false} className="font-medium" />],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-2xl bg-white/[0.03] px-2 py-3">
                  <p className="text-[10px] uppercase tracking-wider text-white/35">{k}</p>
                  <div className="mt-1 text-sm">{v}</div>
                </div>
              ))}
            </div>
          </Card>

          {f.status === "active" && (
            <section className="mt-6">
              <SectionTitle>Purchase link</SectionTitle>
              <Card className="p-4">
                <p className="break-all rounded-xl bg-black/50 px-3 py-2.5 font-mono text-xs text-violet-200">{f.share_url}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" icon={<Copy className="size-4" />} onClick={async () => { await copyText(f.share_url); haptic.success(); toast("Link copied", "success"); }}>
                    Copy
                  </Button>
                  <Button icon={<Share2 className="size-4" />} onClick={() => shareLink(f.share_url, `${f.title} — ${fromNano(f.price_nano)} TON on TON FILE`)}>
                    Share
                  </Button>
                </div>
                <Link href={`/f/${f.slug}`} className="mt-3 flex items-center justify-center gap-1.5 text-xs text-white/45">
                  Preview buyer page <ExternalLink className="size-3" />
                </Link>
              </Card>
            </section>
          )}

          <section className="mt-6">
            <SectionTitle
              action={
                !editing && f.status !== "blocked" && (
                  <button className="flex items-center gap-1 text-xs text-violet-300" onClick={() => { setForm({ title: f.title, description: f.description ?? "", price: fromNano(f.price_nano) }); setEditing(true); }}>
                    <Pencil className="size-3" /> Edit
                  </button>
                )
              }
            >
              Details
            </SectionTitle>
            {editing ? (
              <Card className="space-y-4 p-4">
                <Field label="Title"><Input value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
                <Field label="Description"><Textarea value={form.description} maxLength={2000} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
                <Field label="Price (TON)" hint="New price applies to new purchases only."><Input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^0-9.,]/g, "") })} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
                  <Button loading={busy === "save"} icon={<Check className="size-4" />} onClick={async () => { if (await patch({ title: form.title, description: form.description, price: form.price }, "save")) setEditing(false); }}>Save</Button>
                </div>
              </Card>
            ) : (
              <Card className="p-4 text-sm text-white/60">{f.description || <span className="text-white/30">No description</span>}</Card>
            )}
          </section>

          <section className="mt-6 grid grid-cols-2 gap-2">
            {f.status === "active" && <Button variant="secondary" loading={busy === "pause"} icon={<Pause className="size-4" />} onClick={() => patch({ status: "paused" }, "pause")}>Pause sales</Button>}
            {f.status === "paused" && <Button variant="secondary" loading={busy === "resume"} icon={<Play className="size-4" />} onClick={() => patch({ status: "active" }, "resume")}>Resume</Button>}
            {f.status !== "blocked" && <Button variant="secondary" loading={busy === "download"} icon={<Download className="size-4" />} onClick={download}>Download</Button>}
            <Button variant="danger" className="col-span-2" loading={busy === "delete"} icon={<Trash2 className="size-4" />} onClick={remove}>Delete file</Button>
          </section>

          <section className="mt-8">
            <SectionTitle>Sales</SectionTitle>
            {data.sales.length === 0 ? (
              <Card className="p-4 text-sm text-white/40">No sales yet. Share your link!</Card>
            ) : (
              <Card className="divide-y divide-white/[0.05]">
                {data.sales.map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-4 text-sm">
                    <div>
                      <p className="font-medium">{s.buyer}</p>
                      <p className="text-xs text-white/40">{timeAgo(s.paid_at)} · {s.reference}</p>
                    </div>
                    <Ton nano={s.seller_amount_nano} className="text-emerald-300" />
                  </div>
                ))}
              </Card>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
