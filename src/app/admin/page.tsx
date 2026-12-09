"use client";

import { useEffect, useState } from "react";
import { Shield, RefreshCw, Ban, RotateCcw, Save } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Button, Card, Field, Input, SectionTitle, Skeleton, Toggle, Badge } from "@/components/ui/primitives";
import { Ton } from "@/components/ui/ton";
import { PurchaseStatus, FileStatus } from "@/components/ui/status";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { api } from "@/lib/client/api";
import { timeAgo } from "@/lib/client/format";
import { fromNano } from "@/lib/shared/ton-amount";

interface Overview {
  stats: { users: number; files: number; sales: number; volume_nano: string; platform_nano: string; referrer_nano: string; partial: number; sales_24h: number };
  settings: { commission_bps: number; referral_share_bps: number; platform_wallet: string | null; max_file_size_bytes: number; min_price_nano: string; sales_enabled: boolean };
  network: string;
  recent: { id: string; reference: string; status: string; price_nano: string; created_at: string; file: { title: string } | null; buyer: { username: string | null; telegram_id: number } | null }[];
  problems: { id: string; reference: string; status: string; price_nano: string; created_at: string; file: { title: string } | null }[];
  files: { id: string; slug: string; title: string; status: string; price_nano: string; sales_count: number; owner: { username: string | null; telegram_id: number } | null }[];
}

export default function AdminPage() {
  const { me } = useSession();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Overview>(me?.isAdmin ? "/api/admin/overview" : null);
  const [form, setForm] = useState({ commission: "", referral: "", wallet: "", maxMb: "", minPrice: "", sales: true });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const s = data.settings;
    setForm({
      commission: (s.commission_bps / 100).toString(),
      referral: (s.referral_share_bps / 100).toString(),
      wallet: s.platform_wallet ?? "",
      maxMb: Math.round(s.max_file_size_bytes / 1048576).toString(),
      minPrice: fromNano(s.min_price_nano),
      sales: s.sales_enabled,
    });
  }, [data]);

  async function save() {
    setSaving(true);
    try {
      await api("/api/admin/settings", {
        method: "PATCH",
        json: {
          commission_bps: Math.round(parseFloat(form.commission) * 100),
          referral_share_bps: Math.round(parseFloat(form.referral) * 100),
          platform_wallet: form.wallet.trim() || null,
          max_file_size_mb: parseInt(form.maxMb, 10),
          min_price_ton: form.minPrice,
          sales_enabled: form.sales,
        },
      });
      toast("Settings saved", "success");
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function action(id: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusyId(id);
    try {
      await fn();
      toast(okMsg, "success");
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  }

  if (me && !me.isAdmin)
    return (
      <AppShell>
        <Card className="mt-6 flex flex-col items-center p-8 text-center"><Shield className="mb-3 size-6 text-white/30" /><p>Admins only</p></Card>
      </AppShell>
    );

  const s = data?.stats;
  return (
    <AppShell>
      <PageTitle title="Admin" subtitle={data ? `Network: ${data.network}` : undefined} />
      {loading || !s ? (
        error ? <Card className="p-4 text-sm text-red-300">{error}</Card> : <div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-72" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["Volume", <Ton key="v" nano={s.volume_nano} />],
              ["Platform revenue", <Ton key="p" nano={s.platform_nano} />],
              ["Sales (24h)", `${s.sales} (${s.sales_24h})`],
              ["Users / files", `${s.users} / ${s.files}`],
              ["Referral payouts", <Ton key="r" nano={s.referrer_nano} />],
              ["Need review", s.partial],
            ].map(([k, v]) => (
              <Card key={k as string} className="p-4">
                <p className="text-[11px] uppercase tracking-wider text-white/35">{k}</p>
                <div className="font-display mt-1 text-lg font-medium">{v}</div>
              </Card>
            ))}
          </div>

          <section className="mt-8">
            <SectionTitle>Platform settings</SectionTitle>
            <Card className="space-y-4 p-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Commission %"><Input inputMode="decimal" value={form.commission} onChange={(e) => setForm({ ...form, commission: e.target.value })} /></Field>
                <Field label="Referral share %" hint="of the commission"><Input inputMode="decimal" value={form.referral} onChange={(e) => setForm({ ...form, referral: e.target.value })} /></Field>
                <Field label="Max file size, MB"><Input inputMode="numeric" value={form.maxMb} onChange={(e) => setForm({ ...form, maxMb: e.target.value })} /></Field>
                <Field label="Min price, TON"><Input inputMode="decimal" value={form.minPrice} onChange={(e) => setForm({ ...form, minPrice: e.target.value })} /></Field>
              </div>
              <Field label="Platform wallet" hint="Receives the commission. Required when commission > 0.">
                <Input value={form.wallet} onChange={(e) => setForm({ ...form, wallet: e.target.value })} placeholder="UQ… / EQ…" className="font-mono text-sm" />
              </Field>
              <div className="flex items-center justify-between">
                <span className="text-sm">Sales enabled</span>
                <Toggle checked={form.sales} onChange={(v) => setForm({ ...form, sales: v })} />
              </div>
              <Button className="w-full" loading={saving} icon={<Save className="size-4" />} onClick={save}>Save settings</Button>
              <p className="text-xs text-white/35">Changes apply to new payment requests; open ones keep the split they were created with.</p>
            </Card>
          </section>

          {data.problems.length > 0 && (
            <section className="mt-8">
              <SectionTitle>Needs review</SectionTitle>
              <Card className="divide-y divide-white/[0.05]">
                {data.problems.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 p-4 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{p.file?.title}</p>
                      <p className="text-xs text-white/40">{p.reference} · {timeAgo(p.created_at)}</p>
                    </div>
                    <PurchaseStatus status={p.status} />
                    <Button size="sm" variant="secondary" loading={busyId === p.id} icon={<RefreshCw className="size-3.5" />} onClick={() => action(p.id, () => api(`/api/admin/purchases/${p.id}/verify`, { method: "POST" }), "Re-checked")} />
                  </div>
                ))}
              </Card>
            </section>
          )}

          <section className="mt-8">
            <SectionTitle>Recent payments</SectionTitle>
            <Card className="divide-y divide-white/[0.05]">
              {data.recent.length === 0 && <p className="p-4 text-sm text-white/40">No payments yet</p>}
              {data.recent.map((p) => (
                <div key={p.id} className="flex items-center gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{p.file?.title}</p>
                    <p className="text-xs text-white/40">{p.buyer?.username ? `@${p.buyer.username}` : p.buyer?.telegram_id} · {p.reference}</p>
                  </div>
                  <Ton nano={p.price_nano} glyph={false} className="text-white/70" />
                  <PurchaseStatus status={p.status} />
                </div>
              ))}
            </Card>
          </section>

          <section className="mt-8">
            <SectionTitle>Moderation</SectionTitle>
            <Card className="divide-y divide-white/[0.05]">
              {data.files.map((f) => (
                <div key={f.id} className="flex items-center gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{f.title}</p>
                    <p className="text-xs text-white/40">{f.owner?.username ? `@${f.owner.username}` : f.owner?.telegram_id} · {f.sales_count} sales</p>
                  </div>
                  <FileStatus status={f.status} />
                  {f.status === "blocked" ? (
                    <Button size="sm" variant="secondary" loading={busyId === f.id} icon={<RotateCcw className="size-3.5" />} onClick={() => action(f.id, () => api(`/api/admin/files/${f.id}`, { method: "PATCH", json: { status: "active" } }), "Restored")} />
                  ) : (
                    <Button size="sm" variant="danger" loading={busyId === f.id} icon={<Ban className="size-3.5" />} onClick={() => action(f.id, () => api(`/api/admin/files/${f.id}`, { method: "PATCH", json: { status: "blocked" } }), "Blocked")} />
                  )}
                </div>
              ))}
            </Card>
            <p className="mt-2 px-1 text-xs text-white/30"><Badge>Note</Badge> Blocking removes access for buyers too. Refunds are manual (on-chain).</p>
          </section>
        </>
      )}
    </AppShell>
  );
}
