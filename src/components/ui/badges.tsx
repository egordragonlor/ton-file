"use client";

import { Badge } from "./primitives";
import { useT, type TKey } from "@/lib/client/i18n";

const PRODUCT_TONE = { draft: "neutral", pending_review: "warn", published: "success", unpublished: "neutral", removed: "danger" } as const;
const ORDER_TONE = { paid: "success", refunded: "warn", created: "neutral", cancelled: "neutral", expired: "neutral" } as const;
const SCAN_TONE = { pending: "warn", clean: "success", rejected: "danger" } as const;

export function ProductStatus({ status }: { status: keyof typeof PRODUCT_TONE }) {
  const t = useT();
  return <Badge tone={PRODUCT_TONE[status] ?? "neutral"}>{t(`status.${status}` as TKey)}</Badge>;
}
export function OrderStatus({ status }: { status: string }) {
  const t = useT();
  return <Badge tone={ORDER_TONE[status as keyof typeof ORDER_TONE] ?? "neutral"}>{t(`status.${status}` as TKey)}</Badge>;
}
export function ScanStatus({ status }: { status: string }) {
  const t = useT();
  return <Badge tone={SCAN_TONE[status as keyof typeof SCAN_TONE] ?? "neutral"}>{t(`scan.${status}` as TKey)}</Badge>;
}
