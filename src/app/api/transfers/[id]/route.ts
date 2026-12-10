import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { conflict, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { SettingsInput } from "@/lib/server/transfer-input";
import { hashPassword, logEvent, ownTransfer, rules, transferDetail } from "@/lib/server/transfers";
import { removeObjects } from "@/lib/server/blob";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const t = await ownTransfer(s.profileId, id);
  return ok({ transfer: await transferDetail(t, "creator") });
});

const Patch = SettingsInput.partial().extend({
  clear_password: z.boolean().optional(),
  clear_expiry: z.boolean().optional(),
  action: z.enum(["cancel", "close", "reopen"]).optional(),
});

/** Edit link settings, or cancel / close / reopen. */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const t = await ownTransfer(s.profileId, id);
  const b = Patch.parse(await readJson(req));
  const r = rules(t);
  const u: Record<string, unknown> = {};

  if (b.action === "cancel") {
    if (r.paid) throw conflict("paid", "Paid transfers can't be cancelled — refund via support");
    u.status = "cancelled";
  } else if (b.action === "close") {
    u.status = "closed";
    u.closed_at = new Date().toISOString();
  } else if (b.action === "reopen") {
    if (t.status !== "cancelled") throw conflict("not_cancelled", "Only cancelled transfers can be reopened");
    u.status = t.submitted_at ? "in_review" : "draft";
  }
  if (b.title !== undefined) u.title = b.title;
  if (b.message !== undefined) u.description = b.message || null;
  if (b.recipient_name !== undefined) u.recipient_name = b.recipient_name || null;
  if (b.price_stars !== undefined) {
    if (r.paid) throw conflict("paid", "Price can't change after payment");
    u.price_stars = b.price_stars;
    if (b.price_stars === null) u.download_before_payment = false;
  }
  if (b.require_approval !== undefined) u.require_approval = b.require_approval;
  if (b.download_before_payment !== undefined) u.download_before_payment = b.download_before_payment;
  if (b.password) u.password_hash = await hashPassword(b.password);
  if (b.clear_password) u.password_hash = null;
  if (b.expires_in_days) u.link_expires_at = new Date(Date.now() + b.expires_in_days * 86400_000).toISOString();
  if (b.clear_expiry) u.link_expires_at = null;

  if (Object.keys(u).length) {
    const { error } = await db().from("deals").update({ ...u, last_activity_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    if (b.action) await logEvent(id, "freelancer", b.action === "reopen" ? "reopened" : b.action === "close" ? "closed" : "cancelled");
  }
  return ok({ transfer: await transferDetail(await ownTransfer(s.profileId, id), "creator") });
});

/** Delete a transfer that was never paid (removes stored files). */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireUser(req);
  const { id } = await ctx.params;
  const t = await ownTransfer(s.profileId, id);
  const supa = db();
  const { count } = await supa.from("orders").select("id", { count: "exact", head: true }).eq("deal_id", id);
  if (rules(t).paid || (count ?? 0) > 0) {
    await supa.from("deals").update({ status: t.status === "paid" ? "closed" : "cancelled" }).eq("id", id);
    return ok({ deleted: false, archived: true });
  }
  const { data: files } = await supa.from("deal_files").select("storage_provider, storage_path, preview_path").eq("deal_id", id);
  for (const p of ["r2", "supabase"] as const) {
    const paths = (files ?? []).filter((f) => f.storage_provider === p).flatMap((f) => [f.storage_path, f.preview_path]).filter(Boolean);
    await removeObjects(p, paths);
  }
  const { error } = await supa.from("deals").delete().eq("id", id);
  if (error) throw error;
  return ok({ deleted: true });
});
