import "server-only";
import { customAlphabet } from "nanoid";
import sharp from "sharp";
import { db } from "./supabase";
import { env } from "./env";
import { getSettings } from "./settings";
import { badRequest, conflict, forbidden, HttpError, notFound, tooMany } from "./http";
import { botApi, escapeHtml, notify } from "../telegram/bot";
import { buildStartParam, miniAppLink } from "../shared/links";
import { displayName } from "./profiles";
import { splitAmount } from "./commerce";
import { createUploadUrl, FILES_BUCKET, removeObjects } from "./storage";

/**
 * Freelance deals: one freelancer, one client, one private link.
 *   draft → in_review ⇄ revision_requested → paid → closed   (or cancelled)
 * Originals stay in the private bucket and are only signed for the freelancer,
 * or for the client once the deal is PAID (confirmed by the bot's
 * successful_payment update — never by the client).
 */

export const newDealSlug = customAlphabet("23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ", 16);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_TTL_MS = 60 * 60 * 1000;
export const PREVIEW_URL_TTL = 900;
export const PREVIEW_IMAGE_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
export const MAX_VIDEO_PREVIEW_BYTES = 40 * 1024 * 1024;

export type DealStatus = "draft" | "in_review" | "revision_requested" | "paid" | "closed" | "cancelled";
export const OPEN_STATUSES: DealStatus[] = ["draft", "in_review", "revision_requested"];

export const DEAL_SELECT = `
  id, slug, freelancer_id, client_id, client_username, title, description, price_stars, price_input_amount,
  price_input_currency, revisions_included, revisions_used, status, submitted_at, paid_at, closed_at,
  last_activity_at, created_at, updated_at,
  category:categories(slug, name, icon),
  freelancer:profiles!deals_freelancer_id_fkey(id, username, first_name, last_name, photo_url, telegram_id,
    creator_profiles(handle, display_name, avatar_url, is_verified, bio)),
  client:profiles!deals_client_id_fkey(id, username, first_name, last_name, photo_url, telegram_id)`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export function dealLink(slug: string) {
  return miniAppLink(env.botUsername(), env.appShortName(), buildStartParam({ deal: slug }));
}

export function dealAppUrl(slug: string) {
  return `${env.appUrl()}/d/${slug}`;
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

function personDto(p: Row) {
  if (!p) return null;
  const cp = one(p.creator_profiles) as Row;
  return {
    id: p.id as string,
    name: (cp?.display_name as string | undefined) ?? displayName(p),
    username: (p.username as string | null) ?? null,
    avatar_url: (cp?.avatar_url as string | null | undefined) ?? (p.photo_url as string | null) ?? null,
    handle: (cp?.handle as string | null | undefined) ?? null,
    is_verified: !!cp?.is_verified,
    bio: (cp?.bio as string | null | undefined) ?? null,
  };
}

export async function loadDeal(where: { id?: string; slug?: string }) {
  const q = db().from("deals").select(DEAL_SELECT);
  if (where.id) {
    if (!UUID_RE.test(where.id)) throw notFound("Deal not found");
    q.eq("id", where.id);
  } else if (where.slug) {
    if (!/^[A-Za-z0-9]{12,24}$/.test(where.slug)) throw notFound("Deal not found");
    q.eq("slug", where.slug);
  }
  const { data } = await q.maybeSingle();
  if (!data) throw notFound("Deal not found");
  return data as Row;
}

export async function ownDeal(profileId: string, id: string) {
  const deal = await loadDeal({ id });
  if (deal.freelancer_id !== profileId) throw forbidden("Not your deal");
  return deal;
}

/**
 * Opens a deal by its link. The first Telegram user who opens it (and matches
 * the @username the freelancer entered, if any) becomes the client. After that
 * only the freelancer and that client can see it.
 */
export async function openDealAsClient(user: { profileId: string }, slug: string) {
  const deal = await loadDeal({ slug });
  if (deal.freelancer_id === user.profileId) return { deal, viewer: "freelancer" as const };
  if (deal.client_id === user.profileId) return { deal, viewer: "client" as const };
  if (deal.client_id) throw forbidden("This deal belongs to another client");
  if (deal.status === "cancelled") throw notFound("Deal not found");

  const supa = db();
  if (deal.client_username) {
    const { data: me } = await supa.from("profiles").select("username").eq("id", user.profileId).single();
    if ((me?.username ?? "").toLowerCase() !== String(deal.client_username).toLowerCase()) {
      throw new HttpError(403, "wrong_client", `This deal was sent to @${deal.client_username}`);
    }
  }
  const { data: claimed } = await supa
    .from("deals")
    .update({ client_id: user.profileId, last_activity_at: new Date().toISOString() })
    .eq("id", deal.id)
    .is("client_id", null)
    .select("id")
    .maybeSingle();
  if (!claimed) throw forbidden("This deal belongs to another client");
  const fresh = await loadDeal({ id: deal.id });
  const client = personDto(fresh.client);
  const fl = fresh.freelancer as Row;
  await notify(fl.telegram_id, `👀 <b>${escapeHtml(client?.name ?? "Your client")}</b> opened the deal <b>${escapeHtml(fresh.title)}</b>.`, [
    { text: "Open deal", web_app: { url: `${env.appUrl()}/deals/${fresh.id}` } },
  ]);
  return { deal: fresh, viewer: "client" as const };
}

async function signPreview(path: string) {
  const { data } = await db().storage.from(FILES_BUCKET).createSignedUrl(path, PREVIEW_URL_TTL);
  return data?.signedUrl ?? null;
}

/**
 * Full deal payload. `viewer` decides what is included:
 *  - freelancer: everything, including draft versions and scan notes
 *  - client: only submitted versions; previews only, never originals
 */
export async function dealDetail(deal: Row, viewer: "freelancer" | "client") {
  const supa = db();
  const [{ data: versions }, { data: files }, { data: messages }, { data: openOrder }] = await Promise.all([
    supa.from("deal_versions").select("id, number, note, status, submitted_at, created_at").eq("deal_id", deal.id).order("number"),
    supa
      .from("deal_files")
      .select("id, version_id, preview_path, preview_kind, original_name, extension, mime_type, size_bytes, width, height, scan_status, scan_note, uploaded_at, created_at")
      .eq("deal_id", deal.id)
      .order("created_at"),
    supa
      .from("deal_messages")
      .select("id, version_id, file_id, author_role, kind, event, round, body, created_at")
      .eq("deal_id", deal.id)
      .order("created_at"),
    supa
      .from("orders")
      .select("id, status, invoice_link, expires_at, amount_stars")
      .eq("deal_id", deal.id)
      .in("status", ["created", "paid"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const visible = (versions ?? []).filter((v: Row) => viewer === "freelancer" || v.status !== "draft");
  const visibleIds = new Set(visible.map((v: Row) => v.id));
  const fileRows = (files ?? []).filter(
    (f: Row) => visibleIds.has(f.version_id) && (viewer === "freelancer" || (f.uploaded_at && f.scan_status === "clean")),
  );
  const previews = await Promise.all(fileRows.map((f: Row) => (f.preview_path ? signPreview(f.preview_path) : Promise.resolve(null))));
  const unlocked = viewer === "freelancer" || deal.status === "paid" || deal.status === "closed";

  const fileDto = fileRows.map((f: Row, i: number) => ({
    id: f.id as string,
    version_id: f.version_id as string,
    name: f.original_name as string,
    extension: f.extension as string,
    mime_type: f.mime_type as string,
    size_bytes: Number(f.size_bytes),
    width: f.width as number | null,
    height: f.height as number | null,
    preview_kind: f.preview_kind as "none" | "image" | "video",
    preview_url: previews[i],
    downloadable: unlocked && f.scan_status === "clean",
    ...(viewer === "freelancer" ? { scan_status: f.scan_status as string, scan_note: f.scan_note as string | null, uploaded: !!f.uploaded_at } : {}),
  }));

  const order = openOrder && (openOrder.status === "paid" || new Date(openOrder.expires_at) > new Date()) ? openOrder : null;
  return {
    id: deal.id as string,
    slug: deal.slug as string,
    viewer,
    title: deal.title as string,
    description: (deal.description as string | null) ?? null,
    category: one(deal.category) as { slug: string; name: string; icon: string } | null,
    price_stars: Number(deal.price_stars),
    price_input_amount: deal.price_input_amount === null ? null : Number(deal.price_input_amount),
    price_input_currency: deal.price_input_currency as "XTR" | "USD" | "TON",
    revisions_included: Number(deal.revisions_included),
    revisions_used: Number(deal.revisions_used),
    status: deal.status as DealStatus,
    client_username: (deal.client_username as string | null) ?? null,
    freelancer: personDto(deal.freelancer),
    client: personDto(deal.client),
    share_url: dealLink(deal.slug),
    submitted_at: deal.submitted_at as string | null,
    paid_at: deal.paid_at as string | null,
    closed_at: deal.closed_at as string | null,
    last_activity_at: deal.last_activity_at as string,
    created_at: deal.created_at as string,
    versions: visible.map((v: Row) => ({
      id: v.id as string,
      number: Number(v.number),
      note: (v.note as string | null) ?? null,
      status: v.status as string,
      submitted_at: (v.submitted_at as string | null) ?? null,
      created_at: v.created_at as string,
      files: fileDto.filter((f) => f.version_id === v.id),
    })),
    messages: (messages ?? []).map((m: Row) => ({
      id: m.id as string,
      version_id: m.version_id as string | null,
      file_id: m.file_id as string | null,
      author_role: m.author_role as "client" | "freelancer" | "system",
      kind: m.kind as "revision" | "reply" | "event",
      event: m.event as string | null,
      round: m.round as number | null,
      body: m.body as string | null,
      created_at: m.created_at as string,
    })),
    order: order
      ? { id: order.id as string, status: order.status as string, amount_stars: Number(order.amount_stars), invoice_link: order.status === "created" ? (order.invoice_link as string | null) : null }
      : null,
  };
}
export type DealDetail = Awaited<ReturnType<typeof dealDetail>>;

/** Compact card used in lists and the dashboard. */
export async function dealCards(rows: Row[], viewer: "freelancer" | "client") {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const { data: files } = await db()
    .from("deal_files")
    .select("deal_id, preview_path, preview_kind, created_at, version:deal_versions(status)")
    .in("deal_id", ids)
    .eq("preview_kind", "image")
    .order("created_at", { ascending: false });
  const thumbs = new Map<string, string>();
  for (const f of files ?? []) {
    const v = one(f.version) as Row;
    if (thumbs.has(f.deal_id) || !f.preview_path) continue;
    if (viewer === "client" && v?.status === "draft") continue;
    thumbs.set(f.deal_id, f.preview_path);
  }
  const signed = new Map<string, string | null>();
  await Promise.all([...thumbs].map(async ([id, path]) => signed.set(id, await signPreview(path))));
  return rows.map((d) => ({
    id: d.id as string,
    slug: d.slug as string,
    title: d.title as string,
    status: d.status as DealStatus,
    price_stars: Number(d.price_stars),
    revisions_included: Number(d.revisions_included),
    revisions_used: Number(d.revisions_used),
    client: personDto(d.client) ?? (d.client_username ? { id: "", name: `@${d.client_username}`, username: d.client_username, avatar_url: null, handle: null, is_verified: false, bio: null } : null),
    freelancer: personDto(d.freelancer),
    thumbnail_url: signed.get(d.id) ?? null,
    last_activity_at: d.last_activity_at as string,
    created_at: d.created_at as string,
    paid_at: d.paid_at as string | null,
  }));
}

// ---------------------------------------------------------------------------
// Versions & files
// ---------------------------------------------------------------------------

export async function draftVersion(dealId: string, create = true) {
  const supa = db();
  const { data: existing } = await supa.from("deal_versions").select("id, number").eq("deal_id", dealId).eq("status", "draft").maybeSingle();
  if (existing || !create) return existing;
  const { data: last } = await supa.from("deal_versions").select("number").eq("deal_id", dealId).order("number", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supa
    .from("deal_versions")
    .insert({ deal_id: dealId, number: (last?.number ?? 0) + 1 })
    .select("id, number")
    .single();
  if (error?.code === "23505") return draftVersion(dealId, false);
  if (error) throw error;
  return data;
}

export function assertEditable(deal: Row) {
  if (!OPEN_STATUSES.includes(deal.status)) throw conflict("deal_locked", "This deal is already paid or closed");
}

/** Watermarked, downscaled JPEG preview of an image original (server-side, sharp). */
export async function makeImagePreview(file: { id: string; deal_id: string; storage_path: string; extension: string }, freelancerName: string) {
  if (!PREVIEW_IMAGE_EXT.has(file.extension)) return null;
  const supa = db();
  const { data: signed } = await supa.storage.from(FILES_BUCKET).createSignedUrl(file.storage_path, 120);
  if (!signed) return null;
  const res = await fetch(signed.signedUrl, { cache: "no-store" });
  if (!res.ok) return null;
  const input = Buffer.from(await res.arrayBuffer());

  const base = sharp(input, { animated: false, limitInputPixels: 100_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true });
  const { data: resized, info } = await base.toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const label = `TON FILE · PREVIEW · ${freelancerName}`.replace(/[<>&"']/g, "");
  const step = Math.max(220, Math.round(Math.min(w, h) / 3));
  const fs = Math.max(14, Math.round(step / 11));
  let rows = "";
  for (let y = -h; y < h * 2; y += step) {
    for (let x = -w; x < w * 2; x += step * 2.4) {
      rows += `<text x="${x}" y="${y}" font-size="${fs}" font-family="Helvetica, Arial, sans-serif" font-weight="700" fill="white" fill-opacity="0.22" letter-spacing="2">${label}</text>`;
    }
  }
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g transform="rotate(-28 ${w / 2} ${h / 2})">${rows}</g>` +
      `<rect x="0" y="${h - fs * 2.6}" width="${w}" height="${fs * 2.6}" fill="black" fill-opacity="0.35"/>` +
      `<text x="${w / 2}" y="${h - fs}" text-anchor="middle" font-size="${fs}" font-family="Helvetica, Arial, sans-serif" font-weight="700" fill="white" fill-opacity="0.85">PREVIEW — ORIGINAL UNLOCKS AFTER PAYMENT</text></svg>`,
  );
  const out = await sharp(resized).composite([{ input: svg, top: 0, left: 0 }]).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
  const previewPath = `deals/${file.deal_id}/previews/${file.id}.jpg`;
  const { error } = await supa.storage.from(FILES_BUCKET).upload(previewPath, out, { contentType: "image/jpeg", upsert: true });
  if (error) {
    console.warn("[deals] preview upload failed", error.message);
    return null;
  }
  return { previewPath, width: w, height: h };
}

export async function videoPreviewUploadUrl(file: { id: string; deal_id: string }, ext: "webm" | "mp4") {
  const path = `deals/${file.deal_id}/previews/${file.id}-v.${ext}`;
  await removeObjects(FILES_BUCKET, [path]);
  return { path, url: await createUploadUrl(FILES_BUCKET, path) };
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

async function logEvent(dealId: string, actor: string | null, role: "client" | "freelancer" | "system", event: string, extra: Record<string, unknown> = {}) {
  await db().from("deal_messages").insert({ deal_id: dealId, author_id: actor, author_role: role, kind: "event", event, ...extra });
}

export async function touch(dealId: string, fields: Record<string, unknown> = {}) {
  const { error } = await db().from("deals").update({ ...fields, last_activity_at: new Date().toISOString() }).eq("id", dealId);
  if (error) throw error;
}

export async function submitVersion(deal: Row, profileId: string, note: string | null) {
  assertEditable(deal);
  const supa = db();
  const draft = await draftVersion(deal.id, false);
  if (!draft) throw badRequest("no_draft", "Upload files for the new version first");
  const { data: files } = await supa.from("deal_files").select("id, scan_status, uploaded_at").eq("version_id", draft.id);
  const ready = (files ?? []).filter((f) => f.uploaded_at && f.scan_status === "clean");
  if (!ready.length) throw badRequest("no_files", "Add at least one checked file");
  if ((files ?? []).some((f) => !f.uploaded_at || f.scan_status === "pending")) throw conflict("files_pending", "Some files are still uploading or being checked");

  const now = new Date().toISOString();
  await supa.from("deal_versions").update({ status: "superseded" }).eq("deal_id", deal.id).in("status", ["submitted", "changes_requested"]);
  const { error } = await supa.from("deal_versions").update({ status: "submitted", submitted_at: now, note }).eq("id", draft.id);
  if (error) throw error;
  await touch(deal.id, { status: "in_review", submitted_at: now });
  await logEvent(deal.id, profileId, "freelancer", "submitted", { version_id: draft.id, body: note });

  const client = deal.client as Row;
  const fl = personDto(deal.freelancer);
  if (client?.telegram_id) {
    await notify(
      client.telegram_id,
      `🎨 <b>${escapeHtml(fl?.name ?? "Your freelancer")}</b> delivered version ${draft.number} of <b>${escapeHtml(deal.title)}</b>.\nReview it, request changes or approve & pay.`,
      [{ text: "Review delivery", web_app: { url: dealAppUrl(deal.slug) } }],
    );
  }
  return draft.number as number;
}

export async function requestRevisions(deal: Row, profileId: string, input: { summary: string; comments: { fileId?: string | null; body: string }[] }) {
  if (deal.status !== "in_review") throw conflict("not_in_review", "There is no delivery waiting for your review");
  if (deal.revisions_used >= deal.revisions_included) throw conflict("no_revisions_left", "All included revision rounds are used");
  const supa = db();
  const { data: version } = await supa
    .from("deal_versions")
    .select("id, number")
    .eq("deal_id", deal.id)
    .eq("status", "submitted")
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!version) throw conflict("not_in_review", "There is no delivery waiting for your review");

  const fileIds = input.comments.map((c) => c.fileId).filter(Boolean) as string[];
  if (fileIds.length) {
    const { data: own } = await supa.from("deal_files").select("id").eq("version_id", version.id).in("id", fileIds);
    if ((own ?? []).length !== new Set(fileIds).size) throw badRequest("bad_file", "Comment refers to an unknown file");
  }
  const round = deal.revisions_used + 1;
  // optimistic lock on the revision counter so two taps can't spend two rounds
  const { data: locked } = await supa
    .from("deals")
    .update({ revisions_used: round, status: "revision_requested", last_activity_at: new Date().toISOString() })
    .eq("id", deal.id)
    .eq("revisions_used", deal.revisions_used)
    .eq("status", "in_review")
    .select("id")
    .maybeSingle();
  if (!locked) throw conflict("stale", "The deal changed, please reload");

  const rows = [
    { deal_id: deal.id, version_id: version.id, file_id: null, author_id: profileId, author_role: "client", kind: "revision", round, body: input.summary },
    ...input.comments.map((c) => ({ deal_id: deal.id, version_id: version.id, file_id: c.fileId ?? null, author_id: profileId, author_role: "client", kind: "revision", round, body: c.body })),
  ].filter((r) => r.body?.trim());
  const { error } = await supa.from("deal_messages").insert(rows);
  if (error) throw error;
  await supa.from("deal_versions").update({ status: "changes_requested" }).eq("id", version.id);

  const fl = deal.freelancer as Row;
  const client = personDto(deal.client);
  await notify(
    fl.telegram_id,
    `✏️ <b>Revision round ${round}</b> for <b>${escapeHtml(deal.title)}</b>\n${escapeHtml(client?.name ?? "Client")}: ${escapeHtml(input.summary.slice(0, 300))}`,
    [{ text: "Open deal", web_app: { url: `${env.appUrl()}/deals/${deal.id}` } }],
  );
  return round;
}

/** Client approves the current delivery: creates (or reuses) a Stars invoice for the deal. */
export async function createDealOrder(clientId: string, deal: Row) {
  if (deal.client_id !== clientId) throw forbidden("Only the client of this deal can pay");
  if (!["in_review", "revision_requested"].includes(deal.status)) throw conflict("not_payable", "There is nothing to approve yet");
  const supa = db();
  const settings = await getSettings();
  if (!settings.sales_enabled) throw new HttpError(503, "sales_paused", "Payments are temporarily paused");

  const { data: paid } = await supa.from("orders").select("id").eq("deal_id", deal.id).eq("status", "paid").maybeSingle();
  if (paid) throw conflict("already_paid", "This deal is already paid");

  const { data: open } = await supa
    .from("orders")
    .select("id, invoice_link, amount_stars, expires_at")
    .eq("deal_id", deal.id)
    .eq("buyer_id", clientId)
    .eq("status", "created")
    .gt("expires_at", new Date(Date.now() + 5 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open?.invoice_link && open.amount_stars === deal.price_stars) return { orderId: open.id as string, invoiceLink: open.invoice_link as string };

  const { count } = await supa
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("buyer_id", clientId)
    .gt("created_at", new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= 20) throw tooMany("Too many checkout attempts, try again later");

  const { data: profile } = await supa.from("profiles").select("terms_accepted_at").eq("id", clientId).single();
  if (!profile?.terms_accepted_at) await supa.from("profiles").update({ terms_accepted_at: new Date().toISOString() }).eq("id", clientId);

  const split = splitAmount(deal.price_stars, settings.commission_bps, settings.referral_share_bps, false);
  const { data: order, error } = await supa
    .from("orders")
    .insert({
      buyer_id: clientId,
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

  const fl = personDto(deal.freelancer);
  const title = deal.title.length > 32 ? deal.title.slice(0, 31) + "…" : deal.title;
  const invoiceLink = await botApi<string>("createInvoiceLink", {
    title,
    description: `Final files from ${fl?.name ?? "your freelancer"} — delivered via TON FILE`.slice(0, 255),
    payload: order.id,
    provider_token: "",
    currency: "XTR",
    prices: [{ label: title, amount: deal.price_stars }],
  });
  await supa.from("orders").update({ invoice_link: invoiceLink }).eq("id", order.id);
  return { orderId: order.id as string, invoiceLink };
}

/** pre_checkout_query validation for deal orders. */
export async function checkDealPreCheckout(order: Row): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: deal } = await db().from("deals").select("status, price_stars, client_id").eq("id", order.deal_id).maybeSingle();
  if (!deal) return { ok: false, error: "This deal no longer exists." };
  if (deal.client_id !== order.buyer_id) return { ok: false, error: "This invoice belongs to another account." };
  if (!["in_review", "revision_requested"].includes(deal.status)) return { ok: false, error: "This deal can't be paid right now." };
  if (deal.price_stars !== order.amount_stars) return { ok: false, error: "The price changed. Please reopen the deal." };
  const { data: paid } = await db().from("orders").select("id").eq("deal_id", order.deal_id).eq("status", "paid").maybeSingle();
  if (paid) return { ok: false, error: "This deal is already paid." };
  return { ok: true };
}

export async function notifyDealPaid(orderId: string) {
  const { data: order } = await db().from("orders").select("id, amount_stars, creator_amount_stars, deal_id").eq("id", orderId).single();
  if (!order?.deal_id) return;
  const deal = await loadDeal({ id: order.deal_id });
  const client = deal.client as Row;
  const fl = deal.freelancer as Row;
  if (client?.telegram_id) {
    await notify(client.telegram_id, `✅ Payment received. The original files of <b>${escapeHtml(deal.title)}</b> are unlocked.`, [
      { text: "Download originals", web_app: { url: dealAppUrl(deal.slug) } },
    ]);
  }
  await notify(
    fl.telegram_id,
    `💸 <b>${escapeHtml(deal.title)}</b> is approved and paid: ${order.amount_stars} ⭐\nYour share: ${order.creator_amount_stars} ⭐ — see Wallet.`,
    [{ text: "Open wallet", web_app: { url: `${env.appUrl()}/wallet` } }],
  );
}

export { logEvent };
