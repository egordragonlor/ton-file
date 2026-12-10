export type Locale = "en" | "ru" | "uk";
export type Role = "user" | "moderator" | "admin";

export interface Category {
  id: string;
  slug: string;
  name: string;
  icon: string;
}

export interface ProductFile {
  id: string;
  name: string;
  extension: string;
  size_bytes: number;
  scan_status?: "pending" | "clean" | "rejected";
  scan_note?: string | null;
  uploaded?: boolean;
}

export interface Creator {
  id: string;
  handle: string | null;
  name: string;
  avatar_url: string | null;
  is_verified: boolean;
}

export interface Product {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  price_stars: number;
  status: "draft" | "pending_review" | "published" | "unpublished" | "removed";
  is_bundle: boolean;
  is_featured: boolean;
  is_demo: boolean;
  sales_count: number;
  views_count: number;
  category: { slug: string; name: string; icon: string } | null;
  cover_url: string | null;
  images: { id: string; url: string }[];
  files: ProductFile[];
  total_size: number;
  creator: Creator | null;
  share_url: string;
  published_at: string | null;
  created_at: string;
  revenue_stars?: number;
  removed_reason?: string | null;
  kind?: "listing" | "delivery";
  previews?: ProductFile[];
  delivery_expires_at?: string | null;
  client_contact?: string | null;
}

export type DeliveryStatus = "draft" | "processing" | "awaiting_payment" | "paid" | "delivered" | "expired" | "archived";
export type PaymentStatus = "unpaid" | "paid" | "refunded";

export interface Delivery extends Product {
  delivery_status: DeliveryStatus;
  payment_status: PaymentStatus;
  paid_at: string | null;
  paid_by: string | null;
}

export interface DeliveryStats {
  deliveries: number;
  earnings_net: number;
  pending_count: number;
  pending_stars: number;
  storage_bytes: number;
  max_file_mb: number;
}

export interface Transaction {
  id: string;
  status: "paid" | "refunded" | "created";
  amount_stars: number;
  net_stars: number;
  fee_stars: number;
  created_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  is_test_env: boolean;
  charge_id: string | null;
  product: { id: string; slug: string; title: string; kind: string } | null;
  buyer: string | null;
}

export interface Me {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  locale: Locale;
  notify_sales: boolean;
  notify_purchases: boolean;
  terms_accepted_at: string | null;
  referral_code: string;
  referral_link: string;
  role: Role;
  creator: { handle: string; display_name: string; bio: string | null; avatar_url: string | null; is_verified: boolean } | null;
  created_at: string;
}

export interface PublicConfig {
  botUsername: string | null;
  appShortName: string | null;
  testEnv: boolean;
  demo: boolean;
  commissionBps: number;
  referralShareBps: number;
  holdDays: number;
  minPriceStars: number;
  maxPriceStars: number;
  maxFileSizeMb: number;
  maxFilesPerProduct: number;
  moderationRequired: boolean;
  salesEnabled: boolean;
  supportContact: string | null;
  categories: Category[];
}

export interface Balance {
  pending: number;
  available: number;
  settled: number;
  lifetime: number;
}
