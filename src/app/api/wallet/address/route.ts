import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, conflict, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { isTonAddress } from "@/lib/shared/ton-address";

export const dynamic = "force-dynamic";

const Body = z.object({ address: z.string().trim().min(48).max(70), source: z.enum(["tonconnect", "manual"]), walletApp: z.string().max(60).optional() });

/** Connect (or replace) the TON wallet that receives payouts. */
export const PUT = handle(async (req: Request) => {
  const s = await requireUser(req);
  const b = Body.parse(await readJson(req));
  if (!isTonAddress(b.address)) throw badRequest("invalid_address", "This doesn't look like a TON address");
  const supa = db();
  const { count } = await supa.from("payout_requests").select("id", { count: "exact", head: true }).eq("creator_id", s.profileId).eq("status", "requested");
  if ((count ?? 0) > 0) throw conflict("payout_open", "Wait until your open payout is processed before changing the wallet");
  const { error } = await supa
    .from("payout_wallets")
    .upsert({ profile_id: s.profileId, address: b.address, source: b.source, wallet_app: b.walletApp ?? null, connected_at: new Date().toISOString() });
  if (error) throw error;
  return ok({ ok: true });
});

export const DELETE = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const { count } = await supa.from("payout_requests").select("id", { count: "exact", head: true }).eq("creator_id", s.profileId).eq("status", "requested");
  if ((count ?? 0) > 0) throw conflict("payout_open", "Wait until your open payout is processed");
  await supa.from("payout_wallets").delete().eq("profile_id", s.profileId);
  return ok({ ok: true });
});
