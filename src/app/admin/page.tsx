"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield, Check, X, Ban, RotateCcw, Star as StarIcon, Search, ShieldCheck, Undo2 } from "lucide-react";
import { AppShell, PageTitle } from "@/components/shell";
import { Badge, Button, Card, Field, Input, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import { Stars } from "@/components/ui/stars";
import { Bars } from "@/components/ui/bars";
import { Sheet } from "@/components/ui/sheet";
import { OrderStatus, ProductStatus } from "@/components/ui/badges";
import { ProductCover } from "@/components/product-card";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { useApi } from "@/lib/client/use-api";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { confirmDialog } from "@/lib/client/telegram";
import type { Product } from "@/lib/client/types";

type Tab = "overview" | "review" | "products" | "orders" | "payments" | "reports" | "users" | "creators" | "settings" | "audit";

/* eslint-disable @typescript-eslint/no-explicit-any */

function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, done?: () => void, msg = "Done") => {
    setBusy(key);
    try {
      await fn();
      toast(msg, "success");
      done?.();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

function Overview() {
  const { data } = useApi<{ stats: any; daily: { date: string; gross: number; fees: number; orders: number }[]; testEnv: boolean }>("/api/admin/overview");
  if (!data) return <Skeleton className="h-64" />;
  const s = data.stats;
  const tiles: [string, React.ReactNode][] = [
    ["Gross volume", <Stars key="g" n={s.gross_stars} />],
    ["Platform fees", <Stars key="f" n={s.fees_stars} />],
    ["Paid orders (24h)", `${s.orders_paid} (${s.orders_24h})`],
    ["Refunds", s.refunds],
    ["Users / creators", `${s.users} / ${s.creators}`],
    ["Live products", s.products],
    ["Owed to creators", <Stars key="o" n={s.owed_stars} />],
    ["Settled", <Stars key="s" n={s.settled_stars} />],
    ["Awaiting review", s.pending_review],
    ["Open reports", s.open_reports],
    ["Payment issues", s.payment_issues],
  ];
  return (
    <>
      {data.testEnv && <Card className="mb-3 border-amber-400/20 p-3 text-xs text-amber-200">Bot is connected to Telegram&apos;s TEST environment — payments use test Stars.</Card>}
      <Card className="mb-3 p-4">
        <Bars label="Gross Stars, 14 days" data={data.daily.map((d) => ({ date: d.date, value: d.gross }))} format={(v) => `${v} ⭐`} height={90} />
      </Card>
      <div className="grid grid-cols-2 gap-2">
        {tiles.map(([k, v]) => (
          <Card key={k} className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-white/35">{k}</p>
            <div className="font-display mt-1 text-lg font-semibold">{v}</div>
          </Card>
        ))}
      </div>
    </>
  );
}

function ProductsTab({ status }: { status?: string }) {
  const { locale } = useLocale();
  const { data, reload } = useApi<{ products: Product[] }>(`/api/admin/products${status ? `?status=${status}` : ""}`);
  const { busy, run } = useAction();
  const [removeTarget, setRemoveTarget] = useState<Product | null>(null);
  const [reason, setReason] = useState("");
  const act = (p: Product, action: string, r?: string) => run(p.id + action, () => api(`/api/admin/products/${p.id}`, { method: "PATCH", json: { action, reason: r } }), reload);
  if (!data) return <Skeleton className="h-64" />;
  if (!data.products.length) return <Card className="p-6 text-center text-sm text-white/40">Nothing here</Card>;
  return (
    <>
      <div className="space-y-3">
        {data.products.map((p) => {
          const pending = p.files.some((f) => f.scan_status === "pending" && f.uploaded);
          return (
            <Card key={p.id} className="p-3.5">
              <div className="flex gap-3">
                <ProductCover p={p} className="size-16 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <Link href={`/p/${p.slug}`} className="block truncate font-medium">{p.title}</Link>
                  <p className="truncate text-xs text-white/40">{p.creator?.name} · {p.price_stars} ⭐ · {p.sales_count} sales · {formatDate(p.created_at, locale)}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <ProductStatus status={p.status} />
                    {p.is_featured && <Badge tone="violet">Featured</Badge>}
                    {pending && <Badge tone="warn">Scan pending</Badge>}
                    {p.files.some((f) => f.scan_status === "rejected") && <Badge tone="danger">Rejected file</Badge>}
                  </div>
                  {p.files.length > 0 && <p className="mt-1.5 truncate text-[11px] text-white/35">{p.files.map((f) => `${f.name} (${f.scan_status})`).join(", ")}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.status === "pending_review" && (
                  <>
                    <Button size="sm" loading={busy === p.id + "approve"} icon={<Check className="size-3.5" />} onClick={() => act(p, "approve")}>Approve</Button>
                    <Button size="sm" variant="secondary" loading={busy === p.id + "reject"} icon={<X className="size-3.5" />} onClick={() => act(p, "reject", "Please review the listing guidelines")}>Request changes</Button>
                  </>
                )}
                {pending && <Button size="sm" variant="secondary" loading={busy === p.id + "approve_files"} icon={<ShieldCheck className="size-3.5" />} onClick={() => act(p, "approve_files")}>Clear scan</Button>}
                {p.status === "published" && (
                  <Button size="sm" variant="secondary" icon={<StarIcon className="size-3.5" />} loading={busy === p.id + "feature"} onClick={() => act(p, p.is_featured ? "unfeature" : "feature")}>
                    {p.is_featured ? "Unfeature" : "Feature"}
                  </Button>
                )}
                {p.status === "removed" ? (
                  <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} loading={busy === p.id + "restore"} onClick={() => act(p, "restore")}>Restore</Button>
                ) : (
                  <Button size="sm" variant="danger" icon={<Ban className="size-3.5" />} onClick={() => { setRemoveTarget(p); setReason(""); }}>Remove</Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <Sheet open={!!removeTarget} onClose={() => setRemoveTarget(null)} title="Remove product">
        <p className="mb-3 text-sm text-white/55">Removing revokes access for everyone, including buyers. Consider refunding affected orders.</p>
        <Textarea placeholder="Reason (shown to the creator)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button variant="danger" className="mt-3 w-full" disabled={reason.trim().length < 3} loading={!!removeTarget && busy === removeTarget.id + "remove"} onClick={() => removeTarget && act(removeTarget, "remove", reason).then(() => setRemoveTarget(null))}>
          Remove product
        </Button>
      </Sheet>
    </>
  );
}

function OrdersTab({ isAdmin }: { isAdmin: boolean }) {
  const { locale } = useLocale();
  const [status, setStatus] = useState("paid");
  const { data, reload } = useApi<{ orders: any[] }>(`/api/admin/orders?status=${status}`);
  const { busy, run } = useAction();
  const [refund, setRefund] = useState<any | null>(null);
  const [reason, setReason] = useState("");
  return (
    <>
      <div className="mb-3 flex gap-2">
        {["paid", "refunded", "created", "expired"].map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-3 py-1 text-xs ${status === s ? "bg-white text-black" : "bg-white/[0.06] text-white/60"}`}>{s}</button>
        ))}
      </div>
      {!data ? <Skeleton className="h-64" /> : (
        <Card className="divide-y divide-white/[0.05]">
          {data.orders.length === 0 && <p className="p-4 text-sm text-white/40">No orders</p>}
          {data.orders.map((o) => (
            <div key={o.id} className="p-3.5 text-sm">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate font-medium">{o.product?.title ?? (o.deal ? `Deal · ${o.deal.title}` : "")}</p>
                <Stars n={o.amount_stars} />
                <OrderStatus status={o.status} />
              </div>
              <p className="mt-0.5 text-xs text-white/40">
                <code className="font-mono">{o.id.slice(0, 8)}</code> · buyer {o.buyer?.username ? `@${o.buyer.username}` : o.buyer?.telegram_id} · creator {o.creator?.username ? `@${o.creator.username}` : o.creator?.telegram_id} · fee {o.platform_fee_stars} · {formatDate(o.paid_at ?? o.created_at, locale)}
                {o.is_test_env ? " · TEST" : ""}
              </p>
              {o.refund_reason && <p className="mt-0.5 text-xs text-amber-200/70">{o.refund_reason}</p>}
              {isAdmin && o.status === "paid" && (
                <Button size="sm" variant="danger" className="mt-2" icon={<Undo2 className="size-3.5" />} onClick={() => { setRefund(o); setReason(""); }}>Refund</Button>
              )}
            </div>
          ))}
        </Card>
      )}
      <Sheet open={!!refund} onClose={() => setRefund(null)} title="Refund order">
        <p className="mb-3 text-sm text-white/55">Calls Telegram refundStarPayment, revokes the buyer&apos;s access and reverses the creator ledger. This can&apos;t be undone.</p>
        <Textarea placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button variant="danger" className="mt-3 w-full" disabled={reason.trim().length < 3} loading={!!refund && busy === refund.id}
          onClick={() => refund && run(refund.id, () => api(`/api/admin/orders/${refund.id}/refund`, { method: "POST", json: { reason } }), () => { setRefund(null); reload(); }, "Refunded")}>
          Refund {refund?.amount_stars} ⭐
        </Button>
      </Sheet>
    </>
  );
}

function PaymentsTab() {
  const { locale } = useLocale();
  const { data } = useApi<{ payments: any[] }>("/api/admin/payments");
  if (!data) return <Skeleton className="h-64" />;
  return (
    <Card className="divide-y divide-white/[0.05]">
      {data.payments.length === 0 && <p className="p-4 text-sm text-white/40">No payment events yet</p>}
      {data.payments.map((p) => (
        <div key={p.id} className="p-3.5 text-xs">
          <div className="flex items-center gap-2 text-sm">
            <Badge tone={p.kind === "charge" ? "success" : "warn"}>{p.kind}</Badge>
            <span className="min-w-0 flex-1 truncate font-mono text-white/70">{p.telegram_payment_charge_id}</span>
            <span>{p.total_amount} {p.currency}</span>
          </div>
          <p className="mt-1 text-white/40">outcome: <span className={p.outcome === "paid" || p.outcome === "refunded" ? "text-white/70" : "text-amber-300"}>{p.outcome}</span> · user {p.telegram_user_id ?? "—"} · order {p.order_id?.slice(0, 8) ?? "—"} · {formatDate(p.created_at, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
        </div>
      ))}
    </Card>
  );
}

function ReportsTab() {
  const { locale } = useLocale();
  const [status, setStatus] = useState("open");
  const { data, reload } = useApi<{ reports: any[] }>(`/api/admin/reports?status=${status}`);
  const { busy, run } = useAction();
  return (
    <>
      <div className="mb-3 flex gap-2">
        {["open", "resolved", "dismissed", "all"].map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-3 py-1 text-xs ${status === s ? "bg-white text-black" : "bg-white/[0.06] text-white/60"}`}>{s}</button>
        ))}
      </div>
      {!data ? <Skeleton className="h-64" /> : (
        <div className="space-y-2">
          {data.reports.length === 0 && <Card className="p-4 text-sm text-white/40">No reports</Card>}
          {data.reports.map((r) => (
            <Card key={r.id} className="p-3.5 text-sm">
              <div className="flex items-center gap-2">
                <Badge tone={r.kind === "payment_support" ? "blue" : "danger"}>{r.kind.replace("_", " ")}</Badge>
                <Badge>{r.status}</Badge>
                <span className="ml-auto text-xs text-white/35">{formatDate(r.created_at, locale)}</span>
              </div>
              {r.product && <Link href={`/p/${r.product.slug}`} className="mt-2 block truncate text-violet-300">{r.product.title} ({r.product.status})</Link>}
              {r.order_id && <p className="mt-1 text-xs text-white/45">Order <code className="font-mono">{r.order_id.slice(0, 8)}</code></p>}
              {r.message && <p className="mt-1.5 whitespace-pre-line text-white/70">{r.message}</p>}
              <p className="mt-1 text-xs text-white/35">from {r.reporter?.username ? `@${r.reporter.username}` : r.reporter?.telegram_id ?? "—"}</p>
              {r.resolution_note && <p className="mt-1 text-xs text-emerald-200/70">{r.resolution_note}</p>}
              {(r.status === "open" || r.status === "reviewing") && (
                <div className="mt-2 flex gap-1.5">
                  <Button size="sm" loading={busy === r.id + "resolved"} onClick={() => run(r.id + "resolved", () => api(`/api/admin/reports/${r.id}`, { method: "PATCH", json: { status: "resolved" } }), reload)}>Resolve</Button>
                  <Button size="sm" variant="secondary" loading={busy === r.id + "dismissed"} onClick={() => run(r.id + "dismissed", () => api(`/api/admin/reports/${r.id}`, { method: "PATCH", json: { status: "dismissed" } }), reload)}>Dismiss</Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function UsersTab({ isAdmin }: { isAdmin: boolean }) {
  const { locale } = useLocale();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const { data, reload } = useApi<{ users: any[] }>(`/api/admin/users?q=${encodeURIComponent(query)}`);
  const { busy, run } = useAction();
  return (
    <>
      <form className="relative mb-3" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/35" />
        <Input className="pl-11" placeholder="Username, name or Telegram ID" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {!data ? <Skeleton className="h-64" /> : (
        <Card className="divide-y divide-white/[0.05]">
          {data.users.map((u) => (
            <div key={u.id} className="p-3.5 text-sm">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate font-medium">{[u.first_name, u.last_name].filter(Boolean).join(" ") || "—"} {u.username && <span className="text-white/40">@{u.username}</span>}</p>
                {u.role !== "user" && <Badge tone="violet">{u.role}</Badge>}
                {u.is_suspended && <Badge tone="danger">suspended</Badge>}
              </div>
              <p className="mt-0.5 text-xs text-white/40">ID {u.telegram_id} · joined {formatDate(u.created_at, locale)} · seen {formatDate(u.last_seen_at, locale)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" variant={u.is_suspended ? "secondary" : "danger"} loading={busy === u.id}
                  onClick={async () => {
                    if (!u.is_suspended && !(await confirmDialog("Suspend this account? Their products will be hidden."))) return;
                    run(u.id, () => api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { is_suspended: !u.is_suspended, reason: "Policy violation" } }), reload);
                  }}>
                  {u.is_suspended ? "Restore" : "Suspend"}
                </Button>
                {isAdmin && ["user", "moderator", "admin"].filter((r) => r !== u.role).map((r) => (
                  <Button key={r} size="sm" variant="ghost" loading={busy === u.id + r} onClick={() => run(u.id + r, () => api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { role: r } }), reload)}>→ {r}</Button>
                ))}
              </div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

function PayoutRequests({ onDone }: { onDone: () => void }) {
  const { locale } = useLocale();
  const { data, reload } = useApi<{ requests: any[] }>("/api/admin/payouts");
  const { busy, run } = useAction();
  const [target, setTarget] = useState<any | null>(null);
  const [reference, setReference] = useState("");
  if (!data) return <Skeleton className="mb-3 h-24" />;
  return (
    <>
      <p className="mb-2 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">TON payout requests</p>
      <Card className="mb-6 divide-y divide-white/[0.05]">
        {data.requests.length === 0 && <p className="p-4 text-sm text-white/40">No open requests</p>}
        {data.requests.map((r) => (
          <div key={r.id} className="p-3.5 text-sm">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate font-medium">{r.creator?.username ? `@${r.creator.username}` : r.creator?.telegram_id}</p>
              <Stars n={r.amount_stars} />
            </div>
            <p className="mt-0.5 break-all font-mono text-[11px] text-white/45">{r.ton_address}</p>
            <p className="text-xs text-white/35">{formatDate(r.created_at, locale)} · {r.status}</p>
            {r.status === "requested" && (
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => { setTarget(r); setReference(""); }}>Mark paid</Button>
                <Button size="sm" variant="danger" loading={busy === r.id + "rej"} onClick={() => run(r.id + "rej", () => api("/api/admin/payouts", { method: "POST", json: { id: r.id, action: "reject" } }), reload, "Rejected")}>Reject</Button>
              </div>
            )}
          </div>
        ))}
      </Card>
      <Sheet open={!!target} onClose={() => setTarget(null)} title="Complete TON payout">
        <div className="space-y-3">
          <p className="text-xs text-white/50">Send the TON equivalent of {target?.amount_stars} ⭐ to the address below, then paste the transaction hash. The settlement is booked in the ledger atomically.</p>
          <p className="break-all rounded-xl bg-white/[0.04] p-3 font-mono text-xs">{target?.ton_address}</p>
          <Field label="Transaction hash"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Button className="w-full" disabled={!reference.trim()} loading={!!target && busy === target.id}
            onClick={() => target && run(target.id, () => api("/api/admin/payouts", { method: "POST", json: { id: target.id, action: "complete", reference } }), () => { setTarget(null); reload(); onDone(); }, "Payout recorded")}>
            Record payout
          </Button>
        </div>
      </Sheet>
    </>
  );
}

function CreatorsTab() {
  const { locale } = useLocale();
  const { data, reload } = useApi<{ creators: any[]; settlements: any[] }>("/api/admin/creators");
  const { busy, run } = useAction();
  const [target, setTarget] = useState<any | null>(null);
  const [form, setForm] = useState({ amount: "", method: "TON transfer", reference: "", note: "" });
  if (!data) return <Skeleton className="h-64" />;
  return (
    <>
      <PayoutRequests onDone={reload} />
      <Card className="mb-3 p-3.5 text-xs leading-relaxed text-white/55">
        Telegram Stars can&apos;t be sent to users by bots. Withdraw the bot balance via Fragment (bot owner, after the hold period), pay creators off-platform under your agreement, then record each settlement here. Records are append-only and audited.
      </Card>
      <Card className="divide-y divide-white/[0.05]">
        {data.creators.length === 0 && <p className="p-4 text-sm text-white/40">No earnings yet</p>}
        {data.creators.map((c) => (
          <div key={c.id} className="flex items-center gap-3 p-3.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{c.creator_profiles?.handle ? `@${c.creator_profiles.handle}` : c.username ?? c.telegram_id}</p>
              <p className="text-xs text-white/40">hold {c.balance.pending} · available {c.balance.available} · settled {c.balance.settled}</p>
            </div>
            <Button size="sm" variant="secondary" disabled={c.balance.available <= 0} onClick={() => { setTarget(c); setForm({ amount: String(c.balance.available), method: "TON transfer", reference: "", note: "" }); }}>Settle</Button>
          </div>
        ))}
      </Card>
      <p className="mb-2 mt-6 px-1 text-[13px] font-medium uppercase tracking-[0.14em] text-white/40">Settlement records</p>
      <Card className="divide-y divide-white/[0.05]">
        {data.settlements.length === 0 && <p className="p-4 text-sm text-white/40">None yet</p>}
        {data.settlements.map((s) => (
          <div key={s.id} className="p-3.5 text-xs">
            <div className="flex justify-between text-sm"><span>{s.method}</span><Stars n={s.amount_stars} /></div>
            <p className="mt-0.5 text-white/40">{formatDate(s.created_at, locale)} · {s.reference ?? "no ref"} · by @{s.admin?.username ?? "admin"}</p>
          </div>
        ))}
      </Card>
      <Sheet open={!!target} onClose={() => setTarget(null)} title="Record settlement">
        <div className="space-y-3">
          <Field label={`Amount (Stars-equivalent, max ${target?.balance.available ?? 0})`}><Input inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/\D/g, "") })} /></Field>
          <Field label="Method"><Input value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} /></Field>
          <Field label="Reference (tx hash, invoice no.)"><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
          <Field label="Note"><Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          <Button className="w-full" loading={!!target && busy === target.id}
            onClick={() => target && run(target.id, () => api("/api/admin/settlements", { method: "POST", json: { creatorId: target.id, amount: Number(form.amount), method: form.method, reference: form.reference || undefined, note: form.note || undefined } }), () => { setTarget(null); reload(); }, "Settlement recorded")}>
            Record settlement
          </Button>
        </div>
      </Sheet>
    </>
  );
}

function SettingsTab() {
  const { data } = useApi<{ settings: any }>("/api/admin/settings");
  const { busy, run } = useAction();
  const [f, setF] = useState<any>(null);
  useEffect(() => {
    if (data) setF({ ...data.settings, commission_pct: data.settings.commission_bps / 100, referral_pct: data.settings.referral_share_bps / 100 });
  }, [data]);
  if (!f) return <Skeleton className="h-64" />;
  const num = (k: string) => ({ value: String(f[k] ?? ""), inputMode: "decimal" as const, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Card className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Commission %"><Input {...num("commission_pct")} /></Field>
        <Field label="Referral share % (of fee)"><Input {...num("referral_pct")} /></Field>
        <Field label="Earnings hold, days"><Input {...num("hold_days")} /></Field>
        <Field label="Max file, MB"><Input {...num("max_file_size_mb")} /></Field>
        <Field label="Min price ⭐"><Input {...num("min_price_stars")} /></Field>
        <Field label="Max price ⭐"><Input {...num("max_price_stars")} /></Field>
        <Field label="Files per product"><Input {...num("max_files_per_product")} /></Field>
        <Field label="1 ⭐ in USD (payout value)"><Input {...num("star_usd_rate")} /></Field>
        <Field label="TON/USD fallback"><Input {...num("ton_usd_fallback")} /></Field>
        <Field label="Min payout ⭐"><Input {...num("min_payout_stars")} /></Field>
      </div>
      <Field label="Support contact"><Input value={f.support_contact ?? ""} onChange={(e) => setF({ ...f, support_contact: e.target.value })} /></Field>
      <div className="flex items-center justify-between"><span className="text-sm">Pre-moderation required</span><Toggle checked={f.moderation_required} onChange={(v) => setF({ ...f, moderation_required: v })} /></div>
      <div className="flex items-center justify-between"><span className="text-sm">Sales enabled</span><Toggle checked={f.sales_enabled} onChange={(v) => setF({ ...f, sales_enabled: v })} /></div>
      <Button className="w-full" loading={busy === "save"}
        onClick={() => run("save", () => api("/api/admin/settings", { method: "PATCH", json: {
          commission_bps: Math.round(Number(f.commission_pct) * 100),
          referral_share_bps: Math.round(Number(f.referral_pct) * 100),
          hold_days: Number(f.hold_days), max_file_size_mb: Number(f.max_file_size_mb), min_price_stars: Number(f.min_price_stars),
          max_price_stars: Number(f.max_price_stars), max_files_per_product: Number(f.max_files_per_product),
          star_usd_rate: Number(f.star_usd_rate), ton_usd_fallback: Number(f.ton_usd_fallback), min_payout_stars: Number(f.min_payout_stars),
          moderation_required: f.moderation_required, sales_enabled: f.sales_enabled, support_contact: f.support_contact || null,
        } }), undefined, "Settings saved")}>
        Save settings
      </Button>
      <p className="text-xs text-white/35">Changes apply to new orders only. Every change is written to the audit log.</p>
    </Card>
  );
}

function AuditTab() {
  const { locale } = useLocale();
  const { data } = useApi<{ actions: any[] }>("/api/admin/audit");
  if (!data) return <Skeleton className="h-64" />;
  return (
    <Card className="divide-y divide-white/[0.05]">
      {data.actions.length === 0 && <p className="p-4 text-sm text-white/40">No actions yet</p>}
      {data.actions.map((a) => (
        <div key={a.id} className="p-3.5 text-xs">
          <div className="flex justify-between text-sm"><code className="font-mono text-violet-200">{a.action}</code><span className="text-white/35">{formatDate(a.created_at, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>
          <p className="mt-0.5 text-white/40">@{a.admin?.username ?? a.admin?.telegram_id ?? "system"} · {a.target_type} {a.target_id?.slice(0, 8)}</p>
          {a.details && Object.keys(a.details).length > 0 && <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all text-[11px] text-white/45">{JSON.stringify(a.details)}</pre>}
        </div>
      ))}
    </Card>
  );
}

export default function AdminPage() {
  const t = useT();
  const { me } = useSession();
  const [tab, setTab] = useState<Tab>("overview");
  const isStaff = me && me.role !== "user";
  const isAdmin = me?.role === "admin";

  if (me && !isStaff)
    return (
      <AppShell>
        <Card className="mt-6 flex flex-col items-center p-8 text-center"><Shield className="mb-3 size-6 text-white/30" /><p>Staff only</p></Card>
      </AppShell>
    );

  const tabs: { value: Tab; label: string; admin?: boolean }[] = [
    { value: "overview", label: t("admin.overview") },
    { value: "review", label: t("admin.review") },
    { value: "products", label: t("admin.products") },
    { value: "reports", label: t("admin.reports") },
    { value: "orders", label: t("admin.orders") },
    { value: "payments", label: t("admin.payments"), admin: true },
    { value: "users", label: t("admin.users") },
    { value: "creators", label: t("admin.creators"), admin: true },
    { value: "settings", label: t("admin.settings"), admin: true },
    { value: "audit", label: t("admin.audit"), admin: true },
  ];

  return (
    <AppShell hideNav>
      <PageTitle title={t("admin.title")} subtitle={me ? `${me.role}` : undefined} />
      <Tabs id="admin" value={tab} onChange={setTab} tabs={tabs.filter((x) => !x.admin || isAdmin)} />
      {tab === "overview" && <Overview />}
      {tab === "review" && <ProductsTab status="pending_review" />}
      {tab === "products" && <ProductsTab />}
      {tab === "orders" && <OrdersTab isAdmin={!!isAdmin} />}
      {tab === "payments" && <PaymentsTab />}
      {tab === "reports" && <ReportsTab />}
      {tab === "users" && <UsersTab isAdmin={!!isAdmin} />}
      {tab === "creators" && <CreatorsTab />}
      {tab === "settings" && <SettingsTab />}
      {tab === "audit" && <AuditTab />}
    </AppShell>
  );
}
