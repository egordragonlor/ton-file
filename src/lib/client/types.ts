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
  minPayoutStars: number;
  rates: { starUsd: number; tonUsd: number; tonLive: boolean };
  categories: Category[];
}

export type DealStatus = "draft" | "in_review" | "revision_requested" | "paid" | "closed" | "cancelled";

export interface Person {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  handle: string | null;
  is_verified: boolean;
  bio: string | null;
}

export interface DealCardData {
  id: string;
  slug: string;
  title: string;
  status: DealStatus;
  price_stars: number;
  revisions_included: number;
  revisions_used: number;
  client: Person | null;
  freelancer: Person | null;
  thumbnail_url: string | null;
  last_activity_at: string;
  created_at: string;
  paid_at: string | null;
}

export interface DealFile {
  id: string;
  version_id: string;
  name: string;
  extension: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  preview_kind: "none" | "image" | "video";
  preview_url: string | null;
  downloadable: boolean;
  scan_status?: string;
  scan_note?: string | null;
  uploaded?: boolean;
}

export interface DealVersion {
  id: string;
  number: number;
  note: string | null;
  status: "draft" | "submitted" | "changes_requested" | "approved" | "superseded";
  submitted_at: string | null;
  created_at: string;
  files: DealFile[];
}

export interface DealMessage {
  id: string;
  version_id: string | null;
  file_id: string | null;
  author_role: "client" | "freelancer" | "system";
  kind: "revision" | "reply" | "event";
  event: string | null;
  round: number | null;
  body: string | null;
  created_at: string;
}

export interface Deal {
  id: string;
  slug: string;
  viewer: "freelancer" | "client";
  title: string;
  description: string | null;
  category: { slug: string; name: string; icon: string } | null;
  price_stars: number;
  price_input_amount: number | null;
  price_input_currency: "XTR" | "USD" | "TON";
  revisions_included: number;
  revisions_used: number;
  status: DealStatus;
  client_username: string | null;
  freelancer: Person | null;
  client: Person | null;
  share_url: string;
  submitted_at: string | null;
  paid_at: string | null;
  closed_at: string | null;
  last_activity_at: string;
  created_at: string;
  versions: DealVersion[];
  messages: DealMessage[];
  order: { id: string; status: string; amount_stars: number; invoice_link: string | null } | null;
}

export interface Balance {
  pending: number;
  available: number;
  settled: number;
  lifetime: number;
}
