import "server-only";
import { env } from "./env";
import { buildStartParam, miniAppLink } from "../shared/links";

export function shareLink(slug: string, refCode?: string | null) {
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "";
  return miniAppLink(bot, env.telegramAppShortName(), buildStartParam({ slug, ref: refCode ?? undefined }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fileDto(f: any, refCode?: string | null) {
  return {
    id: f.id as string,
    slug: f.slug as string,
    title: f.title as string,
    description: (f.description as string | null) ?? null,
    original_name: f.original_name as string,
    extension: f.extension as string,
    mime_type: f.mime_type as string,
    size_bytes: Number(f.size_bytes),
    price_nano: String(f.price_nano),
    status: f.status as string,
    sales_count: Number(f.sales_count ?? 0),
    revenue_nano: String(f.revenue_nano ?? "0"),
    views_count: Number(f.views_count ?? 0),
    created_at: f.created_at as string,
    published_at: (f.published_at as string | null) ?? null,
    share_url: shareLink(f.slug, refCode),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function purchaseDto(p: any) {
  return {
    id: p.id as string,
    file_id: p.file_id as string,
    reference: p.reference as string,
    network: p.network as string,
    status: p.status as string,
    price_nano: String(p.price_nano),
    seller_amount_nano: String(p.seller_amount_nano),
    platform_amount_nano: String(p.platform_amount_nano),
    referrer_amount_nano: String(p.referrer_amount_nano),
    expires_at: p.expires_at as string,
    paid_at: (p.paid_at as string | null) ?? null,
    created_at: p.created_at as string,
  };
}
