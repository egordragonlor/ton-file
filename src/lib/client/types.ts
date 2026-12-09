export interface FileItem {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  original_name: string;
  extension: string;
  mime_type: string;
  size_bytes: number;
  price_nano: string;
  status: "uploading" | "active" | "paused" | "deleted" | "blocked";
  sales_count: number;
  revenue_nano: string;
  views_count: number;
  created_at: string;
  published_at: string | null;
  share_url: string;
}

export interface Purchase {
  id: string;
  file_id: string;
  reference: string;
  network: string;
  status: "pending" | "partial" | "paid" | "expired" | "failed";
  price_nano: string;
  seller_amount_nano: string;
  platform_amount_nano: string;
  referrer_amount_nano: string;
  expires_at: string;
  paid_at: string | null;
  created_at: string;
}

export interface TonTransactionRequest {
  validUntil: number;
  network: string;
  messages: { address: string; amount: string; payload?: string }[];
}

export interface Me {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  wallet_address: string | null;
  wallet_friendly: string | null;
  referral_code: string;
  referral_link: string;
  notify_sales: boolean;
  isAdmin: boolean;
  created_at: string;
}

export interface PublicConfig {
  network: "mainnet" | "testnet";
  botUsername: string | null;
  appShortName: string | null;
  commissionBps: number;
  referralShareBps: number;
  maxFileSizeBytes: number;
  minPriceNano: string;
  maxPriceNano: string;
  salesEnabled: boolean;
  paymentsReady: boolean;
}
