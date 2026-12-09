"use client";

import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Check, Clock, Loader2, RotateCcw, XCircle, Download } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { Stars } from "@/components/ui/stars";
import { OrderStatus } from "@/components/ui/badges";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/client/session";
import { useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { haptic, openInvoice, openTelegramLink } from "@/lib/client/telegram";

interface OrderData {
  order: { id: string; status: "created" | "paid" | "refunded" | "cancelled" | "expired"; amount_stars: number; invoice_link: string | null; paid_at: string | null };
  product: { id: string; slug: string; title: string; cover_url: string | null };
}

const POLL_MS = 1500;
const POLL_WINDOW_MS = 90_000;

function Checkout({ orderId }: { orderId: string }) {
  const t = useT();
  const toast = useToast();
  const { status: session } = useSession();
  const hint = useSearchParams().get("r"); // openInvoice callback status (UI hint only)
  const [d, setD] = useState<OrderData | null>(null);
  const [uiHint, setUiHint] = useState(hint);
  const [pollUntil, setPollUntil] = useState(() => (hint === "paid" || hint === "pending" ? Date.now() + POLL_WINDOW_MS : Date.now() + 8000));
  const [paying, setPaying] = useState(false);
  const celebrated = useRef(false);

  const load = useCallback(async () => {
    try {
      setD(await api<OrderData>(`/api/orders/${orderId}`));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }, [orderId, toast]);

  useEffect(() => {
    if (session === "ready") load();
  }, [session, load]);

  const st = d?.order.status;
  useEffect(() => {
    if (st !== "created" || Date.now() > pollUntil) return;
    const timer = setInterval(() => (Date.now() > pollUntil ? clearInterval(timer) : load()), POLL_MS);
    return () => clearInterval(timer);
  }, [st, pollUntil, load]);

  useEffect(() => {
    if (st === "paid" && !celebrated.current) {
      celebrated.current = true;
      haptic.success();
    }
  }, [st]);

  async function payAgain() {
    if (!d?.order.invoice_link) return;
    setPaying(true);
    const r = await openInvoice(d.order.invoice_link);
    if (r === "unsupported") openTelegramLink(d.order.invoice_link);
    setUiHint(r);
    setPollUntil(Date.now() + POLL_WINDOW_MS);
    setPaying(false);
    load();
  }

  if (!d) return <div className="mt-6 space-y-3"><Skeleton className="h-72" /><Skeleton className="h-28" /></div>;

  const polling = st === "created" && Date.now() < pollUntil && (uiHint === "paid" || uiHint === "pending");
  const view =
    st === "paid" ? "paid" : st === "refunded" ? "refunded" : st === "expired" || st === "cancelled" ? "expired" : polling ? "confirming" : uiHint === "cancelled" ? "cancelled" : uiHint === "failed" ? "failed" : "waiting";

  const title = { paid: t("checkout.paid"), refunded: t("checkout.refunded"), expired: t("checkout.expired"), confirming: t("checkout.confirming"), cancelled: t("checkout.cancelled"), failed: t("checkout.failed"), waiting: t("checkout.waiting") }[view];
  const text = { paid: t("checkout.paidText"), refunded: "", expired: "", confirming: t("checkout.confirmingText"), cancelled: t("checkout.cancelledText"), failed: t("checkout.cancelledText"), waiting: t("checkout.waitingText") }[view];

  return (
    <>
      <Card glow className="relative mt-4 overflow-hidden px-6 py-10 text-center" aria-live="polite">
        <div className="pointer-events-none absolute left-1/2 top-0 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/25 blur-3xl" />
        <AnimatePresence mode="wait">
          <motion.div
            key={view}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
            className={`relative mx-auto grid size-20 place-items-center rounded-full ${view === "paid" ? "bg-emerald-400/15" : view === "cancelled" || view === "failed" || view === "expired" ? "bg-white/[0.05]" : "bg-violet-500/10"}`}
          >
            {(view === "paid" || view === "confirming") && <span className={`absolute inset-0 animate-pulse-ring rounded-full ${view === "paid" ? "bg-emerald-400/20" : "bg-violet-500/25"}`} />}
            {view === "paid" && <Check className="size-9 text-emerald-300" strokeWidth={2.5} />}
            {view === "confirming" && <Loader2 className="size-8 animate-spin text-violet-300" />}
            {view === "waiting" && <Clock className="size-8 text-violet-300" />}
            {(view === "cancelled" || view === "failed" || view === "expired") && <XCircle className="size-8 text-white/40" />}
            {view === "refunded" && <RotateCcw className="size-8 text-amber-300" />}
          </motion.div>
        </AnimatePresence>
        <h1 className="font-display relative mt-6 text-2xl font-semibold">{title}</h1>
        {text && <p className="relative mx-auto mt-2 max-w-xs text-sm text-white/50">{text}</p>}
        <div className="relative mt-6"><Stars n={d.order.amount_stars} className="font-display text-3xl font-semibold" /></div>
      </Card>

      <Card className="mt-3 divide-y divide-white/[0.05] text-sm">
        <div className="flex items-center gap-3 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {d.product.cover_url ? <img src={d.product.cover_url} alt="" className="size-10 rounded-lg object-cover" /> : null}
          <p className="flex-1 truncate font-medium">{d.product.title}</p>
        </div>
        <div className="flex justify-between p-4"><span className="text-white/45">{t("checkout.orderNo")}</span><code className="font-mono text-xs text-white/70">{d.order.id.slice(0, 8)}</code></div>
        <div className="flex items-center justify-between p-4"><span className="text-white/45">{t("checkout.status")}</span><OrderStatus status={d.order.status} /></div>
      </Card>

      <div className="mt-6 space-y-2">
        {view === "paid" && (
          <Link href={`/library/${d.order.id}`}><Button size="lg" className="w-full" icon={<Download className="size-4" />}>{t("checkout.openFiles")}</Button></Link>
        )}
        {(view === "waiting" || view === "cancelled" || view === "failed") && d.order.invoice_link && (
          <Button size="lg" className="w-full" loading={paying} onClick={payAgain}>{t("checkout.payAgain")}</Button>
        )}
        <Link href={`/p/${d.product.slug}`}><Button variant="ghost" className="w-full">{t("checkout.back")}</Button></Link>
      </div>
    </>
  );
}

export default function CheckoutPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  return (
    <AppShell hideNav>
      <Suspense fallback={<Skeleton className="mt-6 h-72" />}>
        <Checkout orderId={orderId} />
      </Suspense>
    </AppShell>
  );
}
