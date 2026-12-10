import "server-only";
import { db } from "./supabase";
import { isExpired } from "./commerce";

/**
 * Delivery lifecycle as the creator sees it. Derived from the product row,
 * its files and its orders — never stored, so it can't drift.
 */
export type DeliveryStatus = "draft" | "processing" | "awaiting_payment" | "paid" | "delivered" | "expired" | "archived";
export type PaymentStatus = "unpaid" | "paid" | "refunded";

interface ProductLike {
  status: string;
  kind?: string | null;
  delivery_expires_at?: string | null;
  files?: { uploaded_at: string | null; scan_status: string; role?: string | null }[] | null;
}

export function deliveryStatus(p: ProductLike, paid: boolean, downloaded: boolean): DeliveryStatus {
  if (paid) return downloaded ? "delivered" : "paid";
  if (p.status === "removed" || p.status === "unpublished") return "archived";
  const files = p.files ?? [];
  if (p.status === "pending_review" || files.some((f) => f.uploaded_at && f.scan_status === "pending")) return "processing";
  if (p.status === "draft") return "draft";
  if (isExpired(p)) return "expired";
  return "awaiting_payment";
}

export interface OrderFacts {
  paidOrderId: string | null;
  paidAt: string | null;
  refunded: boolean;
  downloaded: boolean;
  buyer: string | null;
}

/** Orders + downloads for a set of the creator's products, keyed by product id. */
export async function orderFacts(productIds: string[]): Promise<Map<string, OrderFacts>> {
  const out = new Map<string, OrderFacts>();
  if (!productIds.length) return out;
  const supa = db();
  const { data: orders } = await supa
    .from("orders")
    .select("id, product_id, status, paid_at, buyer:profiles!orders_buyer_id_fkey(username, first_name)")
    .in("product_id", productIds)
    .in("status", ["paid", "refunded"])
    .order("created_at", { ascending: false });
  const paidIds = (orders ?? []).filter((o) => o.status === "paid").map((o) => o.id);
  const downloadedOrders = new Set<string>();
  if (paidIds.length) {
    const { data: logs } = await supa.from("download_logs").select("order_id").in("order_id", paidIds).in("access", ["buyer"]);
    for (const l of logs ?? []) if (l.order_id) downloadedOrders.add(l.order_id);
  }
  for (const o of orders ?? []) {
    const cur = out.get(o.product_id) ?? { paidOrderId: null, paidAt: null, refunded: false, downloaded: false, buyer: null };
    const b = o.buyer as unknown as { username: string | null; first_name: string | null } | null;
    if (o.status === "paid" && !cur.paidOrderId) {
      cur.paidOrderId = o.id;
      cur.paidAt = o.paid_at;
      cur.downloaded = downloadedOrders.has(o.id);
      cur.buyer = b?.username ? `@${b.username}` : (b?.first_name ?? null);
    }
    if (o.status === "refunded") cur.refunded = true;
    out.set(o.product_id, cur);
  }
  return out;
}

export function paymentStatus(f: OrderFacts | undefined): PaymentStatus {
  if (f?.paidOrderId) return "paid";
  if (f?.refunded) return "refunded";
  return "unpaid";
}

/** A delivery is for one client: once someone has paid, nobody else can. */
export async function paidByOther(productId: string, viewerId: string | null) {
  const { data } = await db().from("orders").select("buyer_id").eq("product_id", productId).eq("status", "paid").limit(1).maybeSingle();
  return !!data && data.buyer_id !== viewerId;
}
