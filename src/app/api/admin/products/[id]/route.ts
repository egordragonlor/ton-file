import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { handle, notFound, ok, readJson, badRequest } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { logAdmin } from "@/lib/server/audit";
import { notify, escapeHtml } from "@/lib/telegram/bot";

export const dynamic = "force-dynamic";

const Body = z.object({
  action: z.enum(["approve", "reject", "remove", "restore", "feature", "unfeature", "approve_files"]),
  reason: z.string().trim().max(500).optional(),
});

/** Moderation actions. "remove" revokes access for everyone (prohibited content). */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireRole(req, "moderator");
  const { id } = await ctx.params;
  const { action, reason } = Body.parse(await readJson(req));
  const supa = db();
  const { data: p } = await supa
    .from("products")
    .select("id, title, status, published_at, creator:profiles!products_creator_id_fkey(telegram_id)")
    .eq("id", id)
    .maybeSingle();
  if (!p) throw notFound();
  const creator = p.creator as unknown as { telegram_id: number } | null;

  const update: Record<string, unknown> = {};
  let message: string | null = null;
  switch (action) {
    case "approve":
      if (p.status !== "pending_review") throw badRequest("not_pending", "Not waiting for review");
      update.status = "published";
      update.published_at = p.published_at ?? new Date().toISOString();
      message = `✅ <b>${escapeHtml(p.title)}</b> was approved and is now live.`;
      break;
    case "reject":
      update.status = "draft";
      message = `✏️ <b>${escapeHtml(p.title)}</b> needs changes before publishing.${reason ? `\n${escapeHtml(reason)}` : ""}`;
      break;
    case "remove":
      if (!reason) throw badRequest("reason_required", "A reason is required");
      update.status = "removed";
      update.removed_reason = reason;
      update.is_featured = false;
      message = `⛔ <b>${escapeHtml(p.title)}</b> was removed by moderation.\nReason: ${escapeHtml(reason)}`;
      break;
    case "restore":
      update.status = "unpublished";
      update.removed_reason = null;
      break;
    case "feature":
      update.is_featured = true;
      break;
    case "unfeature":
      update.is_featured = false;
      break;
    case "approve_files": {
      const { error } = await supa.from("product_files").update({ scan_status: "clean", scan_note: "Approved by staff" }).eq("product_id", id).eq("scan_status", "pending").not("uploaded_at", "is", null);
      if (error) throw error;
      break;
    }
  }
  if (Object.keys(update).length) {
    const { error } = await supa.from("products").update(update).eq("id", id);
    if (error) throw error;
  }
  await logAdmin(s.profileId, `product.${action}`, "product", id, { reason });
  if (message && creator) await notify(creator.telegram_id, message);
  return ok({ ok: true });
});
