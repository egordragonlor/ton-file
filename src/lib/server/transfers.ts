import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { customAlphabet } from "nanoid";
import sharp from "sharp";
import { SignJWT, jwtVerify } from "jose";
import { db } from "./supabase";
import { env } from "./env";
import { getSettings } from "./settings";
import { badRequest, conflict, forbidden, HttpError, notFound, tooMany } from "./http";
import { botApi, escapeHtml, notify } from "../telegram/bot";
import { displayName } from "./profiles";
import { splitAmount } from "./commerce";
import { headObject, planUpload, completeMultipart, abortMultipart, readBytes, putObject, removeObjects, signedGet, defaultProvider, maxUploadBytes, type Provider } from "./blob";
import { inspectHead } from "./scan";
import { ALLOWED_TYPES, extensionOf } from "../shared/file-types";

/**
 * Transfers — one private delivery from a creator to one recipient.
 * Stored in the `deals` tables. The recipient needs NO account: access is the
 * unguessable link (+ optional password, checked server-side). Originals are
 * only ever served through 5-minute signed URLs, and only when unlocked:
 *   free transfer      → immediately (or after approval, if required)
 *   paid transfer      → after Telegram confirms the Stars payment to the bot
 *                        (or earlier if the creator allowed download before payment)
 */

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export const newTransferSlug = customAlphabet("23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ", 16);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_TTL_MS = 60 * 60 * 1000;
export const PREVIEW_TTL = 3600;
export const DOWNLOAD_TTL = 300;
const IMAGE_PREVIEW_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
export const MAX_VIDEO_PREVIEW_BYTES = 400 * 1024 * 1024;

export type Status = "draft" | "in_review" | "revision_requested" | "approved" | "paid" | "closed" | "cancelled";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export const TRANSFER_SELECT = `
  id, slug, freelancer_id, title, description, recipient_name, price_stars, status, password_hash, link_expires_at,
  require_approval, download_before_payment, opened_at, approved_at, downloaded_at, paid_at, closed_at, submitted_at,
  view_count, download_count, last_activity_at, created_at, updated_at,
  freelancer:profiles!deals_freelancer_id_fkey(id, username, first_name, last_name, photo_url, telegram_id, notify_sales,
    creator_profiles(display_name, avatar_url))`;

export const transferUrl = (slug: string) => `${env.appUrl()}/t/${slug}`;
const studioUrl = (id: string) => `${env.appUrl()}/transfers/${id}`;
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export function senderOf(deal: Row) {
  const p = deal.freelancer as Row;
  const cp = one(p?.creator_profiles) as Row;
  return {
    name: (cp?.display_name as string | undefined) ?? displayName(p ?? {}),
    username: (p?.username as string | null) ?? null,
    avatar_url: (cp?.avatar_url as string | null | undefined) ?? (p?.photo_url as string | null) ?? null,
  };
}

export async function loadTransfer(where: { id?: string; slug?: string }) {
  const q = db().from("deals").select(TRANSFER_SELECT);
  if (where.id) {
    if (!UUID_RE.test(where.id)) throw notFound("Transfer not found");
    q.eq("id", where.id);
  } else {
    if (!where.slug || !/^[A-Za-z0-9]{12,24}$/.test(where.slug)) throw notFound("Transfer not found");
    q.eq("slug", where.slug);
  }
  const { data } = await q.maybeSingle();
  if (!data) throw notFound("Transfer not found");
  return data as Row;
}

export async function ownTransfer(profileId: string, id: string) {
  const t = await loadTransfer({ id });
  if (t.freelancer_id !== profileId) throw forbidden("Not your transfer");
  return t;
}

// ---------------------------------------------------------------------------
// Link password & access keys
// ---------------------------------------------------------------------------
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [, s, k] = stored.split("$");
  if (!s || !k) return false;
  const key = await scrypt(pw, Buffer.from(s, "base64"), 32);
  const expected = Buffer.from(k, "base64");
  return key.length === expected.length && timingSafeEqual(key, expected);
}

const keySecret = () => new TextEncoder().encode(env.session());
/** Ties a key to the current password: changing the password revokes all keys. */
const pwFingerprint = (hash: string) => createHash("sha256").update(hash).digest("base64url").slice(0, 16);

export async function issueAccessKey(slug: string, passwordHash: string) {
  return new SignJWT({ pv: pwFingerprint(passwordHash) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(slug)
    .setAudience("ton-file-transfer")
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(keySecret());
}

async function hasValidKey(req: Request, deal: Row) {
  const key = req.headers.get("x-transfer-key");
  if (!key) return false;
  try {
    const { payload } = await jwtVerify(key, keySecret(), { audience: "ton-file-transfer", algorithms: ["HS256"] });
    return payload.sub === deal.slug && payload.pv === pwFingerprint(deal.password_hash);
  } catch {
    return false;
  }
}

export class GateError extends HttpError {
  constructor(status: number, code: string, message: string, public info: Record<string, unknown>) {
    super(status, code, message);
  }
}

/** Resolves a transfer for the recipient: link must be live, password (if any) unlocked. */
export async function recipientGate(req: Request, slug: string) {
  const deal = await loadTransfer({ slug });
  const sender = senderOf(deal);
  if (deal.status === "draft" || deal.status === "cancelled") throw notFound("This link is no longer available");
  const paidOrClosed = deal.status === "paid" || deal.status === "closed";
  if (deal.link_expires_at && new Date(deal.link_expires_at) < new Date() && !paidOrClosed) {
    throw new GateError(410, "expired", "This link has expired", { title: deal.title, sender: sender.name });
  }
  if (deal.password_hash && !(await hasValidKey(req, deal))) {
    throw new GateError(401, "password_required", "This transfer is password-protected", { title: deal.title, sender: sender.name });
  }
  return deal;
}

// ---------------------------------------------------------------------------
// State rules (single source of truth for UI and API)
// ---------------------------------------------------------------------------
export function rules(deal: Row) {
  const priced = deal.price_stars !== null && deal.price_stars !== undefined;
  const paid = deal.status === "paid" || deal.status === "closed";
  const approved = !!deal.approved_at || paid;
  const open = ["in_review", "revision_requested", "approved"].includes(deal.status);
  const unlocked = priced ? paid || !!deal.download_before_payment : !deal.require_approval || approved;
  return {
    priced,
    paid,
    approved,
    unlocked,
    /** previews get a watermark while the work is unpaid */
    protectPreviews: priced && !paid && !deal.download_before_payment,
    canComment: open,
    canRequestChanges: deal.status === "in_review" || deal.status === "approved" ? !paid : false,
    canApprove: open && !approved,
    canPay: priced && !paid && open && (!deal.require_approval || approved),
  };
}

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------
async function signPreview(provider: Provider, path: string | null) {
  if (!path) return null;
  try {
    return await signedGet(provider, path, PREVIEW_TTL);
  } catch {
    return null;
  }
}

/** Full payload. `creator` sees drafts, scan notes and settings; the recipient never sees originals' paths. */
export async function transferDetail(deal: Row, viewer: "creator" | "recipient") {
  const supa = db();
  const [{ data: versions }, { data: files }, { data: messages }, { data: openOrder }] = await Promise.all([
    supa.from("deal_versions").select("id, number, note, status, submitted_at, created_at").eq("deal_id", deal.id).order("number"),
    supa
      .from("deal_files")
      .select("id, version_id, storage_provider, preview_path, preview_kind, original_name, extension, mime_type, size_bytes, width, height, duration_seconds, scan_status, scan_note, uploaded_at, created_at")
      .eq("deal_id", deal.id)
      .order("created_at"),
    supa
      .from("deal_messages")
      .select("id, version_id, file_id, author_role, author_name, kind, event, body, timecode, created_at")
      .eq("deal_id", deal.id)
      .order("created_at"),
    supa.from("orders").select("id, status, invoice_link, expires_at, amount_stars").eq("deal_id", deal.id).in("status", ["created", "paid"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const r = rules(deal);
  const visible = (versions ?? []).filter((v: Row) => viewer === "creator" || v.status !== "draft");
  const visibleIds = new Set(visible.map((v: Row) => v.id));
  const rows = (files ?? []).filter((f: Row) => visibleIds.has(f.version_id) && (viewer === "creator" || (f.uploaded_at && f.scan_status === "clean")));
  const previews = await Promise.all(rows.map((f: Row) => signPreview(f.storage_provider, f.preview_path)));

  const fileDto = rows.map((f: Row, i: number) => ({
    id: f.id as string,
    version_id: f.version_id as string,
    name: f.original_name as string,
    extension: f.extension as string,
    mime_type: f.mime_type as string,
    size_bytes: Number(f.size_bytes),
    width: f.width as number | null,
    height: f.height as number | null,
    duration: f.duration_seconds === null ? null : Number(f.duration_seconds),
    preview_kind: f.preview_kind as "none" | "image" | "video",
    preview_url: previews[i],
    downloadable: (viewer === "creator" || r.unlocked) && f.scan_status === "clean" && !!f.uploaded_at,
    ...(viewer === "creator" ? { scan_status: f.scan_status as string, scan_note: (f.scan_note as string | null) ?? null, uploaded: !!f.uploaded_at } : {}),
  }));

  const allMessages = (messages ?? []).map((m: Row) => ({
    id: m.id as string,
    version_id: (m.version_id as string | null) ?? null,
    file_id: (m.file_id as string | null) ?? null,
    author: m.author_role === "freelancer" ? "creator" : m.author_role === "client" ? "recipient" : "system",
    author_name: (m.author_name as string | null) ?? null,
    kind: m.kind as string,
    event: (m.event as string | null) ?? null,
    body: (m.body as string | null) ?? null,
    timecode: m.timecode === null ? null : Number(m.timecode),
    created_at: m.created_at as string,
  }));
  const order = openOrder && (openOrder.status === "paid" || new Date(openOrder.expires_at) > new Date()) ? openOrder : null;
  const current = [...visible].reverse().find((v: Row) => v.status !== "draft") ?? null;
  const sender = senderOf(deal);

  return {
    id: viewer === "creator" ? (deal.id as string) : undefined,
    slug: deal.slug as string,
    title: deal.title as string,
    message: (deal.description as string | null) ?? null,
    recipient_name: (deal.recipient_name as string | null) ?? null,
    price_stars: deal.price_stars === null ? null : Number(deal.price_stars),
    status: deal.status as Status,
    require_approval: !!deal.require_approval,
    download_before_payment: !!deal.download_before_payment,
    link_expires_at: (deal.link_expires_at as string | null) ?? null,
    has_password: !!deal.password_hash,
    url: transferUrl(deal.slug),
    sender,
    rules: r,
    opened_at: deal.opened_at as string | null,
    approved_at: deal.approved_at as string | null,
    paid_at: deal.paid_at as string | null,
    downloaded_at: deal.downloaded_at as string | null,
    view_count: Number(deal.view_count ?? 0),
    download_count: Number(deal.download_count ?? 0),
    created_at: deal.created_at as string,
    last_activity_at: deal.last_activity_at as string,
    current_version_id: (current?.id as string | undefined) ?? null,
    versions: visible.map((v: Row) => ({
      id: v.id as string,
      number: Number(v.number),
      note: (v.note as string | null) ?? null,
      status: v.status as string,
      submitted_at: (v.submitted_at as string | null) ?? null,
      files: fileDto.filter((f) => f.version_id === v.id),
    })),
    comments: allMessages.filter((m) => m.kind === "comment" || m.kind === "revision" || m.kind === "reply"),
    events: viewer === "creator" ? allMessages.filter((m) => m.kind === "event") : [],
    order: order ? { status: order.status as string, amount_stars: Number(order.amount_stars), invoice_link: order.status === "created" ? (order.invoice_link as string | null) : null } : null,
  };
}
export type TransferDetail = Awaited<ReturnType<typeof transferDetail>>;

/** Compact list cards for the creator's home screen. */
export async function transferCards(rows: Row[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const { data: files } = await db()
    .from("deal_files")
    .select("deal_id, storage_provider, preview_path, preview_kind, size_bytes, created_at")
    .in("deal_id", ids)
    .order("created_at", { ascending: true });
  const thumbs = new Map<string, { p: Provider; path: string }>();
  const stats = new Map<string, { count: number; bytes: number }>();
  for (const f of files ?? []) {
    const s = stats.get(f.deal_id) ?? { count: 0, bytes: 0 };
    s.count += 1;
    s.bytes += Number(f.size_bytes);
    stats.set(f.deal_id, s);
    if (!thumbs.has(f.deal_id) && f.preview_kind === "image" && f.preview_path) thumbs.set(f.deal_id, { p: f.storage_provider, path: f.preview_path });
  }
  const signed = new Map<string, string | null>();
  await Promise.all([...thumbs].map(async ([id, t]) => signed.set(id, await signPreview(t.p, t.path))));
  return rows.map((d) => ({
    id: d.id as string,
    slug: d.slug as string,
    title: d.title as string,
    recipient_name: (d.recipient_name as string | null) ?? null,
    status: d.status as Status,
    price_stars: d.price_stars === null ? null : Number(d.price_stars),
    files: stats.get(d.id)?.count ?? 0,
    bytes: stats.get(d.id)?.bytes ?? 0,
    thumbnail_url: signed.get(d.id) ?? null,
    opened_at: d.opened_at as string | null,
    approved_at: d.approved_at as string | null,
    downloaded_at: d.downloaded_at as string | null,
    link_expires_at: d.link_expires_at as string | null,
    url: transferUrl(d.slug),
    last_activity_at: d.last_activity_at as string,
    created_at: d.created_at as string,
  }));
}

// ---------------------------------------------------------------------------
// Creator actions
// ---------------------------------------------------------------------------
export async function logEvent(dealId: string, role: "client" | "freelancer" | "system", event: string, extra: Record<string, unknown> = {}) {
  await db().from("deal_messages").insert({ deal_id: dealId, author_role: role, kind: "event", event, ...extra });
}

async function touch(dealId: string, fields: Record<string, unknown> = {}) {
  const { error } = await db().from("deals").update({ ...fields, last_activity_at: new Date().toISOString() }).eq("id", dealId);
  if (error) throw error;
}

export async function draftVersion(dealId: string, create = true): Promise<{ id: string; number: number } | null> {
  const supa = db();
  const { data: existing } = await supa.from("deal_versions").select("id, number").eq("deal_id", dealId).eq("status", "draft").maybeSingle();
  if (existing || !create) return existing;
  const { data: last } = await supa.from("deal_versions").select("number").eq("deal_id", dealId).order("number", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supa.from("deal_versions").insert({ deal_id: dealId, number: (last?.number ?? 0) + 1 }).select("id, number").single();
  if (error?.code === "23505") return draftVersion(dealId, false);
  if (error) throw error;
  return data;
}

export function assertEditable(deal: Row) {
  if (["paid", "closed", "cancelled"].includes(deal.status)) throw conflict("locked", "This transfer is already paid or closed");
}

/** Reserve a file in the current draft version and return a signed upload plan. */
export async function addFile(deal: Row, input: { fileName: string; size: number }) {
  assertEditable(deal);
  const settings = await getSettings();
  const ext = extensionOf(input.fileName);
  const type = ALLOWED_TYPES[ext];
  const mime = type?.mime ?? "application/octet-stream";
  if (!ext || ["exe", "msi", "bat", "cmd", "sh", "app", "dmg", "apk", "jar", "scr", "com", "ps1", "vbs"].includes(ext)) {
    throw badRequest("file_type_not_allowed", `.${ext || "?"} files can't be sent`);
  }
  const max = maxUploadBytes(settings.max_file_size_mb);
  if (input.size > max) throw badRequest("file_too_large", `Max file size is ${Math.round(max / 1048576)} MB`);

  const version = await draftVersion(deal.id);
  const supa = db();
  const { count } = await supa.from("deal_files").select("id", { count: "exact", head: true }).eq("version_id", version!.id);
  if ((count ?? 0) >= 50) throw badRequest("too_many_files", "Max 50 files per version");

  const provider = defaultProvider();
  const safeName = input.fileName.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").slice(-150);
  const path = `t/${deal.id}/${randomBytes(12).toString("hex")}.${ext}`;
  const plan = await planUpload(provider, path, input.size, mime);
  const { data, error } = await supa
    .from("deal_files")
    .insert({
      deal_id: deal.id,
      version_id: version!.id,
      storage_path: path,
      storage_provider: provider,
      upload_id: plan.mode === "multipart" ? plan.uploadId : null,
      original_name: safeName,
      extension: ext,
      mime_type: mime,
      size_bytes: input.size,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { fileId: data.id as string, versionNumber: version!.number, plan };
}

/** Watermarked (or clean) downscaled JPEG preview of an image original. */
async function makeImagePreview(f: Row, watermark: string | null) {
  if (!IMAGE_PREVIEW_EXT.has(f.extension) || Number(f.size_bytes) > 80 * 1024 * 1024) return null;
  const input = Buffer.from(await readBytes(f.storage_provider, f.storage_path));
  const { data: resized, info } = await sharp(input, { animated: false, limitInputPixels: 150_000_000 })
    .rotate()
    .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true });
  let img = sharp(resized);
  if (watermark) {
    const w = info.width;
    const h = info.height;
    const label = watermark.replace(/[<>&"']/g, "");
    const step = Math.max(220, Math.round(Math.min(w, h) / 3));
    const fs = Math.max(14, Math.round(step / 11));
    let rows = "";
    for (let y = -h; y < h * 2; y += step) for (let x = -w; x < w * 2; x += step * 2.4) rows += `<text x="${x}" y="${y}" font-size="${fs}" font-family="Helvetica, Arial, sans-serif" font-weight="700" fill="white" fill-opacity="0.2" letter-spacing="2">${label}</text>`;
    img = img.composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g transform="rotate(-28 ${w / 2} ${h / 2})">${rows}</g></svg>`), top: 0, left: 0 }]);
  }
  const out = await img.jpeg({ quality: 78, mozjpeg: true }).toBuffer();
  const previewPath = `t/${f.deal_id}/previews/${f.id}.jpg`;
  await putObject(f.storage_provider, previewPath, out, "image/jpeg");
  return { previewPath, width: info.width, height: info.height };
}

export async function completeFile(deal: Row, fileId: string, parts?: { PartNumber: number; ETag: string }[]) {
  const supa = db();
  const { data: f } = await supa.from("deal_files").select("*").eq("id", fileId).eq("deal_id", deal.id).maybeSingle();
  if (!f) throw notFound("File not found");
  if (f.uploaded_at) return { id: f.id, scan_status: f.scan_status };

  const fail = async (code: string, msg: string) => {
    await removeObjects(f.storage_provider, [f.storage_path]);
    await supa.from("deal_files").delete().eq("id", f.id);
    throw badRequest(code, msg);
  };
  if (f.upload_id) {
    if (!parts?.length) throw badRequest("parts_required", "Upload parts are missing");
    try {
      await completeMultipart(f.storage_path, f.upload_id, parts);
    } catch (e) {
      await abortMultipart(f.storage_path, f.upload_id);
      await fail("upload_failed", `Upload could not be completed: ${(e as Error).message}`);
    }
  }
  const head = await headObject(f.storage_provider, f.storage_path);
  if (!head) throw badRequest("upload_missing", "Upload not found — please retry");
  if (head.size && head.size !== Number(f.size_bytes)) await fail("size_mismatch", "Uploaded size doesn't match");

  const rejected = await inspectHead(await readBytes(f.storage_provider, f.storage_path, 4100), f.extension);
  if (rejected && rejected.status === "rejected" && !/doesn't match/.test(rejected.note)) await fail("file_rejected", rejected.note);

  let preview: { previewPath: string; width: number; height: number } | null = null;
  try {
    preview = await makeImagePreview(f, rules(deal).protectPreviews ? `TON FILE · PREVIEW · ${senderOf(deal).name}` : null);
  } catch (e) {
    console.warn("[transfers] image preview failed", (e as Error).message);
  }
  const { error } = await supa
    .from("deal_files")
    .update({
      uploaded_at: new Date().toISOString(),
      upload_id: null,
      scan_status: "clean",
      scan_note: rejected?.note ?? "Built-in checks passed",
      ...(preview ? { preview_path: preview.previewPath, preview_kind: "image", width: preview.width, height: preview.height } : {}),
    })
    .eq("id", f.id);
  if (error) throw error;
  return { id: f.id as string, scan_status: "clean" };
}

/** Upload URL for a browser-rendered video preview (720p MP4, watermarked when unpaid). */
export async function videoPreviewPlan(deal: Row, fileId: string, size: number) {
  if (size > MAX_VIDEO_PREVIEW_BYTES) throw badRequest("preview_too_large", "Preview is too large");
  const { data: f } = await db().from("deal_files").select("id, deal_id, storage_provider, preview_path").eq("id", fileId).eq("deal_id", deal.id).maybeSingle();
  if (!f) throw notFound("File not found");
  const path = `t/${deal.id}/previews/${f.id}-v.mp4`;
  if (f.storage_provider === "supabase" && size > 50 * 1024 * 1024) throw badRequest("preview_too_large", "Preview is too large for the current storage");
  const plan = await planUpload(f.storage_provider, path, size, "video/mp4");
  return { path, plan };
}

export async function confirmVideoPreview(deal: Row, fileId: string, input: { path: string; duration?: number; width?: number; height?: number; parts?: { PartNumber: number; ETag: string }[]; uploadId?: string }) {
  const supa = db();
  const { data: f } = await supa.from("deal_files").select("id, storage_provider").eq("id", fileId).eq("deal_id", deal.id).maybeSingle();
  if (!f) throw notFound("File not found");
  if (input.path !== `t/${deal.id}/previews/${f.id}-v.mp4`) throw badRequest("bad_path", "Invalid preview");
  if (input.uploadId && input.parts?.length) await completeMultipart(input.path, input.uploadId, input.parts);
  if (!(await headObject(f.storage_provider, input.path))) throw badRequest("preview_missing", "Preview upload not found");
  await supa
    .from("deal_files")
    .update({ preview_path: input.path, preview_kind: "video", duration_seconds: input.duration ?? null, width: input.width ?? null, height: input.height ?? null })
    .eq("id", f.id);
  return { ok: true };
}

export async function deleteFile(deal: Row, fileId: string) {
  const supa = db();
  const { data: f } = await supa.from("deal_files").select("id, storage_provider, storage_path, preview_path, upload_id, version:deal_versions(status)").eq("id", fileId).eq("deal_id", deal.id).maybeSingle();
  if (!f) throw notFound("File not found");
  if ((one(f.version) as Row)?.status !== "draft") throw conflict("sent", "Files in a sent version can't be removed — send a new version instead");
  if (f.upload_id) await abortMultipart(f.storage_path, f.upload_id);
  await removeObjects(f.storage_provider as Provider, [f.storage_path, f.preview_path].filter(Boolean) as string[]);
  await supa.from("deal_files").delete().eq("id", f.id);
}

/** Send the draft version: the link starts working (v1) or the recipient sees v2, v3… */
export async function sendVersion(deal: Row, note: string | null) {
  assertEditable(deal);
  const supa = db();
  const draft = await draftVersion(deal.id, false);
  if (!draft) throw badRequest("no_draft", "Add files first");
  const { data: files } = await supa.from("deal_files").select("id, scan_status, uploaded_at").eq("version_id", draft.id);
  if (!(files ?? []).some((f) => f.uploaded_at && f.scan_status === "clean")) throw badRequest("no_files", "Add at least one file");
  if ((files ?? []).some((f) => !f.uploaded_at)) throw conflict("files_pending", "Some files are still uploading");

  const now = new Date().toISOString();
  await supa.from("deal_versions").update({ status: "superseded" }).eq("deal_id", deal.id).in("status", ["submitted", "changes_requested", "approved"]);
  const { error } = await supa.from("deal_versions").update({ status: "submitted", submitted_at: now, note }).eq("id", draft.id);
  if (error) throw error;
  // a new version needs a new approval
  await touch(deal.id, { status: "in_review", submitted_at: deal.submitted_at ?? now, approved_at: null });
  await logEvent(deal.id, "freelancer", draft.number === 1 ? "sent" : "new_version", { version_id: draft.id, body: note });
  return { number: draft.number, url: transferUrl(deal.slug) };
}

// ---------------------------------------------------------------------------
// Recipient actions (no account; identified only by the link)
// ---------------------------------------------------------------------------
/** Creator's chat for activity pings (respects the "transfer updates" toggle). Payments always notify. */
const creatorTg = (deal: Row, always = false) => {
  const p = deal.freelancer as Row;
  return always || p?.notify_sales !== false ? (p?.telegram_id as number | undefined) : undefined;
};
const who = (name?: string | null) => (name?.trim() ? escapeHtml(name.trim().slice(0, 60)) : "Your recipient");

export async function recordOpen(deal: Row) {
  const first = !deal.opened_at;
  await db().rpc("bump_transfer_counter", { p_deal: deal.id, p_field: "view" });
  if (first) {
    await logEvent(deal.id, "client", "opened");
    const tg = creatorTg(deal);
    if (tg) await notify(tg, `👀 <b>${escapeHtml(deal.recipient_name || "Your recipient")}</b> opened <b>${escapeHtml(deal.title)}</b>.`, [{ text: "Open transfer", web_app: { url: studioUrl(deal.id) } }]);
  }
}

async function currentVersion(dealId: string) {
  const { data } = await db()
    .from("deal_versions")
    .select("id, number")
    .eq("deal_id", dealId)
    .in("status", ["submitted", "changes_requested", "approved"])
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { id: string; number: number } | null;
}

export async function addComment(deal: Row, input: { fileId: string | null; timecode: number | null; body: string; name: string | null }, author: "client" | "freelancer") {
  if (!rules(deal).canComment && author === "client") throw conflict("closed", "Comments are closed for this transfer");
  const v = await currentVersion(deal.id);
  if (!v) throw conflict("no_version", "Nothing to comment on yet");
  if (input.fileId) {
    const { data: f } = await db().from("deal_files").select("id").eq("id", input.fileId).eq("deal_id", deal.id).maybeSingle();
    if (!f) throw badRequest("bad_file", "Unknown file");
  }
  const { data, error } = await db()
    .from("deal_messages")
    .insert({
      deal_id: deal.id,
      version_id: v.id,
      file_id: input.fileId,
      author_role: author,
      author_name: author === "client" ? input.name?.trim().slice(0, 60) || null : null,
      kind: author === "client" ? "comment" : "reply",
      body: input.body.trim().slice(0, 2000),
      timecode: input.timecode,
    })
    .select("id")
    .single();
  if (error) throw error;
  await touch(deal.id);
  return data.id as string;
}

export async function requestChanges(deal: Row, input: { summary: string | null; name: string | null }) {
  if (!rules(deal).canRequestChanges) throw conflict("not_allowed", "Changes can't be requested right now");
  const v = await currentVersion(deal.id);
  if (!v) throw conflict("no_version", "Nothing to review yet");
  const { count } = await db().from("deal_messages").select("id", { count: "exact", head: true }).eq("version_id", v.id).eq("kind", "comment");
  if (!input.summary?.trim() && !count) throw badRequest("empty", "Describe what to change or leave comments first");
  await db().from("deal_versions").update({ status: "changes_requested" }).eq("id", v.id);
  await touch(deal.id, { status: "revision_requested", approved_at: null });
  await logEvent(deal.id, "client", "changes_requested", { version_id: v.id, body: input.summary?.trim().slice(0, 2000) || null, author_name: input.name?.trim().slice(0, 60) || null });
  const tg = creatorTg(deal);
  if (tg) {
    await notify(
      tg,
      `✏️ <b>${who(input.name || deal.recipient_name)}</b> asked for changes on <b>${escapeHtml(deal.title)}</b> (v${v.number})${count ? ` · ${count} comment${count === 1 ? "" : "s"}` : ""}${input.summary ? `\n${escapeHtml(input.summary.slice(0, 300))}` : ""}`,
      [{ text: "Open comments", web_app: { url: studioUrl(deal.id) } }],
    );
  }
}

export async function approve(deal: Row, name: string | null) {
  if (!rules(deal).canApprove) throw conflict("not_allowed", "Already approved");
  const v = await currentVersion(deal.id);
  if (v) await db().from("deal_versions").update({ status: "approved" }).eq("id", v.id);
  const { data } = await db()
    .from("deals")
    .update({ status: "approved", approved_at: new Date().toISOString(), last_activity_at: new Date().toISOString() })
    .eq("id", deal.id)
    .in("status", ["in_review", "revision_requested"])
    .select("id")
    .maybeSingle();
  if (!data) throw conflict("stale", "The transfer changed, please reload");
  await logEvent(deal.id, "client", "approved", { version_id: v?.id ?? null, author_name: name?.trim().slice(0, 60) || null });
  const tg = creatorTg(deal);
  if (tg) {
    const pay = deal.price_stars ? `\nWaiting for payment: ${deal.price_stars} ⭐` : "";
    await notify(tg, `✅ <b>${who(name || deal.recipient_name)}</b> approved <b>${escapeHtml(deal.title)}</b>${v ? ` (v${v.number})` : ""}.${pay}`, [{ text: "Open transfer", web_app: { url: studioUrl(deal.id) } }]);
  }
}

/** Stars invoice for the transfer. Anyone with the link may pay; access follows the link. */
export async function createTransferOrder(deal: Row) {
  const r = rules(deal);
  if (!r.canPay) throw conflict("not_payable", r.paid ? "Already paid" : "Approve the work before paying");
  const supa = db();
  const settings = await getSettings();
  if (!settings.sales_enabled) throw new HttpError(503, "sales_paused", "Payments are temporarily paused");
  const { data: open } = await supa
    .from("orders")
    .select("id, invoice_link, amount_stars")
    .eq("deal_id", deal.id)
    .eq("status", "created")
    .gt("expires_at", new Date(Date.now() + 5 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open?.invoice_link && open.amount_stars === deal.price_stars) return { invoiceLink: open.invoice_link as string };
  const { count } = await supa.from("orders").select("id", { count: "exact", head: true }).eq("deal_id", deal.id).gt("created_at", new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= 20) throw tooMany("Too many payment attempts, try again later");

  const split = splitAmount(deal.price_stars, settings.commission_bps, settings.referral_share_bps, false);
  const { data: order, error } = await supa
    .from("orders")
    .insert({
      buyer_id: null,
      deal_id: deal.id,
      creator_id: deal.freelancer_id,
      amount_stars: deal.price_stars,
      commission_bps: settings.commission_bps,
      platform_fee_stars: split.fee,
      referrer_amount_stars: 0,
      creator_amount_stars: split.creator,
      terms_accepted: true,
      is_test_env: env.telegramTestEnv(),
      expires_at: new Date(Date.now() + ORDER_TTL_MS).toISOString(),
    })
    .select("id")
    .single();
  if (error || !order) throw error ?? new Error("Order insert failed");
  const title = deal.title.length > 32 ? deal.title.slice(0, 31) + "…" : deal.title;
  const invoiceLink = await botApi<string>("createInvoiceLink", {
    title,
    description: `Files from ${senderOf(deal).name} — delivered via TON FILE`.slice(0, 255),
    payload: order.id,
    provider_token: "",
    currency: "XTR",
    prices: [{ label: title, amount: deal.price_stars }],
  });
  await supa.from("orders").update({ invoice_link: invoiceLink }).eq("id", order.id);
  return { invoiceLink };
}

/** pre_checkout_query validation for transfer orders. */
export async function checkTransferPreCheckout(order: Row): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: deal } = await db().from("deals").select("status, price_stars, require_approval, approved_at, link_expires_at").eq("id", order.deal_id).maybeSingle();
  if (!deal) return { ok: false, error: "This transfer no longer exists." };
  if (!["in_review", "revision_requested", "approved"].includes(deal.status)) return { ok: false, error: "This transfer can't be paid right now." };
  if (deal.require_approval && !deal.approved_at) return { ok: false, error: "Please approve the work first." };
  if (deal.price_stars !== order.amount_stars) return { ok: false, error: "The price changed. Please reopen the link." };
  const { data: paid } = await db().from("orders").select("id").eq("deal_id", order.deal_id).eq("status", "paid").maybeSingle();
  if (paid) return { ok: false, error: "This transfer is already paid." };
  return { ok: true };
}

export async function notifyTransferPaid(orderId: string, payerTelegramId: number) {
  const { data: order } = await db().from("orders").select("amount_stars, creator_amount_stars, deal_id").eq("id", orderId).single();
  if (!order?.deal_id) return;
  const deal = await loadTransfer({ id: order.deal_id });
  await notify(payerTelegramId, `✅ Payment received. <b>${escapeHtml(deal.title)}</b> is unlocked — download the original files.`, [{ text: "Open files", url: transferUrl(deal.slug) }]);
  const tg = creatorTg(deal, true);
  if (tg) {
    await notify(tg, `💸 <b>${escapeHtml(deal.title)}</b> is paid: ${order.amount_stars} ⭐\nYour share: ${order.creator_amount_stars} ⭐`, [{ text: "Open earnings", web_app: { url: `${env.appUrl()}/wallet` } }]);
  }
}

export async function downloadUrl(deal: Row, fileId: string, as: "creator" | "recipient") {
  const { data: f } = await db()
    .from("deal_files")
    .select("id, storage_provider, storage_path, original_name, scan_status, uploaded_at, version:deal_versions(status)")
    .eq("id", fileId)
    .eq("deal_id", deal.id)
    .maybeSingle();
  if (!f || !f.uploaded_at) throw notFound("File not found");
  if (as === "recipient") {
    if ((one(f.version) as Row)?.status === "draft") throw notFound("File not found");
    if (!rules(deal).unlocked) throw forbidden(deal.price_stars ? "Pay to download the original" : "Approve the work to download");
    if (f.scan_status !== "clean") throw forbidden("File is being checked");
    const first = !deal.downloaded_at;
    await db().rpc("bump_transfer_counter", { p_deal: deal.id, p_field: "download" });
    await logEvent(deal.id, "client", "downloaded", { file_id: f.id, body: f.original_name });
    if (first) {
      const tg = creatorTg(deal);
      if (tg) await notify(tg, `⬇️ <b>${escapeHtml(deal.recipient_name || "Your recipient")}</b> downloaded <b>${escapeHtml(deal.title)}</b>.`, [{ text: "Open transfer", web_app: { url: studioUrl(deal.id) } }]);
    }
  }
  return { url: await signedGet(f.storage_provider, f.storage_path, DOWNLOAD_TTL, f.original_name), fileName: f.original_name as string };
}

export function isUuid(v: string) {
  return UUID_RE.test(v);
}
