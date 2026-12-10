import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { logAdmin } from "@/lib/server/audit";
import { notify } from "@/lib/telegram/bot";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireRole(req, "admin");
  const { data, error } = await db()
    .from("payout_requests")
    .select("id, amount_stars, ton_address, status, created_at, processed_at, creator:profiles!payout_requests_creator_id_fkey(id, username, telegram_id)")
    .order("status")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return ok({ requests: data ?? [] });
});

const Body = z.object({ id: z.string().uuid(), action: z.enum(["complete", "reject"]), reference: z.string().trim().max(200).optional() });

export const POST = handle(async (req: Request) => {
  const s = await requireRole(req, "admin");
  const b = Body.parse(await readJson(req));
  const supa = db();
  const { data: r } = await supa.from("payout_requests").select("id, amount_stars, status, creator:profiles!payout_requests_creator_id_fkey(telegram_id)").eq("id", b.id).maybeSingle();
  if (!r || r.status !== "requested") throw badRequest("not_open", "Request is not open");
  const tgId = (r.creator as unknown as { telegram_id: number }).telegram_id;
  if (b.action === "complete") {
    if (!b.reference) throw badRequest("reference_required", "Paste the transaction hash");
    const { error } = await supa.rpc("complete_payout", { p_request: b.id, p_reference: b.reference, p_admin: s.profileId });
    if (error) throw badRequest("payout_failed", error.message);
    await notify(tgId, `✅ Your TON payout for ${r.amount_stars} ⭐ was sent.`, [{ text: "Open wallet", web_app: { url: `${env.appUrl()}/wallet` } }]);
  } else {
    await supa.from("payout_requests").update({ status: "rejected", processed_by: s.profileId, processed_at: new Date().toISOString() }).eq("id", b.id);
    await logAdmin(s.profileId, "payout.reject", "payout_request", b.id);
    await notify(tgId, `Your payout request for ${r.amount_stars} ⭐ was declined. Contact support for details.`);
  }
  return ok({ ok: true });
});
