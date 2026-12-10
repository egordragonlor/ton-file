import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, conflict, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { env } from "@/lib/server/env";
import { notify } from "@/lib/telegram/bot";

export const dynamic = "force-dynamic";

/** Request a TON payout of available earnings. Validated and reserved atomically in request_payout(). */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  rateLimit(`payout:${s.profileId}`, 5, 60 * 60_000);
  const { amount } = z.object({ amount: z.number().int().positive() }).parse(await readJson(req));
  const { data, error } = await db().rpc("request_payout", { p_creator: s.profileId, p_amount: amount });
  if (error) {
    if (error.message.includes("wallet_not_connected")) throw badRequest("wallet_not_connected", "Connect a TON wallet first");
    if (error.message.includes("payout_below_minimum")) throw badRequest("payout_below_minimum", `Minimum payout is ${error.hint} ⭐`);
    if (error.message.includes("payout_exceeds_available")) throw badRequest("payout_exceeds_available", `Only ${error.hint} ⭐ are available`);
    if (error.code === "23505") throw conflict("payout_open", "You already have a payout in progress");
    throw error;
  }
  for (const id of env.adminTelegramIds()) {
    await notify(id, `🏦 New TON payout request: ${amount} ⭐`, [{ text: "Open admin", web_app: { url: `${env.appUrl()}/admin` } }]);
  }
  return ok({ id: data });
});
