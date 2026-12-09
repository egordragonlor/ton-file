import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { notify } from "@/lib/telegram/bot";

export const dynamic = "force-dynamic";

const Body = z.object({
  creatorId: z.string().uuid(),
  amount: z.number().int().positive(),
  method: z.string().trim().min(1).max(60),
  reference: z.string().trim().max(200).optional(),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Records an OFF-PLATFORM settlement already made to a creator (Stars cannot be
 * transferred to users by the Bot API). Cannot exceed the available balance.
 */
export const POST = handle(async (req: Request) => {
  const s = await requireRole(req, "admin");
  const b = Body.parse(await readJson(req));
  const supa = db();
  const { data, error } = await supa.rpc("record_settlement", {
    p_creator: b.creatorId,
    p_amount: b.amount,
    p_method: b.method,
    p_reference: b.reference ?? null,
    p_note: b.note ?? null,
    p_admin: s.profileId,
  });
  if (error) {
    if (error.message.includes("settlement_exceeds_available")) throw badRequest("exceeds_available", `Available balance is ${error.hint ?? "lower"} Stars`);
    throw error;
  }
  const { data: creator } = await supa.from("profiles").select("telegram_id").eq("id", b.creatorId).single();
  if (creator) await notify(creator.telegram_id, `💸 A settlement of ${b.amount} ⭐-equivalent was recorded for you (${b.method}).`);
  return ok({ id: data });
});
