export type TransferStatus = "draft" | "in_review" | "revision_requested" | "approved" | "paid" | "closed" | "cancelled";

export interface TransferFile {
  id: string;
  version_id: string;
  name: string;
  extension: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  preview_kind: "none" | "image" | "video";
  preview_url: string | null;
  downloadable: boolean;
  scan_status?: string;
  scan_note?: string | null;
  uploaded?: boolean;
}

export interface TransferComment {
  id: string;
  version_id: string | null;
  file_id: string | null;
  author: "creator" | "recipient" | "system";
  author_name: string | null;
  kind: string;
  event: string | null;
  body: string | null;
  timecode: number | null;
  created_at: string;
}

export interface Transfer {
  id?: string;
  slug: string;
  title: string;
  message: string | null;
  recipient_name: string | null;
  price_stars: number | null;
  status: TransferStatus;
  require_approval: boolean;
  download_before_payment: boolean;
  link_expires_at: string | null;
  has_password: boolean;
  url: string;
  sender: { name: string; username: string | null; avatar_url: string | null };
  rules: { priced: boolean; paid: boolean; approved: boolean; unlocked: boolean; protectPreviews: boolean; canComment: boolean; canRequestChanges: boolean; canApprove: boolean; canPay: boolean };
  opened_at: string | null;
  approved_at: string | null;
  paid_at: string | null;
  downloaded_at: string | null;
  view_count: number;
  download_count: number;
  created_at: string;
  last_activity_at: string;
  current_version_id: string | null;
  versions: { id: string; number: number; note: string | null; status: string; submitted_at: string | null; files: TransferFile[] }[];
  comments: TransferComment[];
  events: TransferComment[];
  order: { status: string; amount_stars: number; invoice_link: string | null } | null;
}

export interface TransferCard {
  id: string;
  slug: string;
  title: string;
  recipient_name: string | null;
  status: TransferStatus;
  price_stars: number | null;
  files: number;
  bytes: number;
  thumbnail_url: string | null;
  opened_at: string | null;
  approved_at: string | null;
  downloaded_at: string | null;
  link_expires_at: string | null;
  url: string;
  last_activity_at: string;
  created_at: string;
}

export type UploadPlan =
  | { mode: "single"; url: string; headers: Record<string, string> }
  | { mode: "multipart"; uploadId: string; partSize: number; urls: string[] };
