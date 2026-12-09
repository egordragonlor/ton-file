import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { badRequest, handle, ok, readJson } from "@/lib/server/http";
import { requireUser, isAdmin } from "@/lib/server/session";
import { parseAddress, toFriendly, toRaw } from "@/lib/ton/address";
import { buildStartParam, miniAppLink } from "@/lib/shared/links";

export const dynamic = "force-dynamic";

async function load(profileId: string) {
  const { data, error } = await db()
    .from("profiles")
    .select("id, telegram_id, username, first_name, last_name, photo_url, wallet_address, wallet_friendly, referral_code, notify_sales, created_at")
    .eq("id", profileId)
    .single();
  if (error) throw error;
  return data;
}

export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const p = await load(s.profileId);
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "";
  return ok({
    ...p,
    isAdmin: isAdmin(s),
    referral_link: miniAppLink(bot, env.telegramAppShortName(), buildStartParam({ ref: p.referral_code })),
  });
});

const Patch = z.object({
  wallet_address: z.string().max(100).nullable().optional(),
  notify_sales: z.boolean().optional(),
});

/** Sets the seller payout wallet. Stored raw + non-bounceable friendly form for display. */
export const PATCH = handle(async (req: Request) => {
  const s = await requireUser(req);
  const body = Patch.parse(await readJson(req));
  const update: Record<string, unknown> = {};

  if (body.wallet_address !== undefined) {
    if (body.wallet_address === null) {
      update.wallet_address = null;
      update.wallet_friendly = null;
    } else {
      const a = parseAddress(body.wallet_address);
      if (!a || a.workChain !== 0) throw badRequest("invalid_wallet", "Not a valid TON wallet address");
      update.wallet_address = toRaw(a);
      update.wallet_friendly = toFriendly(a, env.tonNetwork());
    }
  }
  if (body.notify_sales !== undefined) update.notify_sales = body.notify_sales;

  if (Object.keys(update).length) {
    const { error } = await db().from("profiles").update(update).eq("id", s.profileId);
    if (error) throw error;
  }
  return ok(await load(s.profileId));
});
