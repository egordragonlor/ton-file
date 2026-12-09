import { z } from "zod";
import { env } from "@/lib/server/env";
import { handle, ok, readJson, unauthorized, forbidden } from "@/lib/server/http";
import { validateInitData } from "@/lib/telegram/init-data";
import { upsertProfile } from "@/lib/server/profiles";
import { issueSession, isAdmin } from "@/lib/server/session";
import { parseStartParam } from "@/lib/shared/links";

export const dynamic = "force-dynamic";

const Body = z.object({ initData: z.string().min(1).max(8192) });

/** Exchanges signed Telegram initData for an app session. The user id comes ONLY from validated data. */
export const POST = handle(async (req: Request) => {
  const { initData } = Body.parse(await readJson(req));
  const { TELEGRAM_BOT_TOKEN } = env.telegram();

  let validated;
  try {
    validated = validateInitData(initData, TELEGRAM_BOT_TOKEN);
  } catch (e) {
    throw unauthorized(`Invalid Telegram data: ${(e as Error).message}`);
  }

  const { ref } = parseStartParam(validated.startParam);
  const profile = await upsertProfile(validated.user, ref);
  if (profile.is_banned) throw forbidden("Account suspended");

  const session = { profileId: profile.id, telegramId: profile.telegram_id };
  const { token, expiresIn } = await issueSession(session);
  return ok({
    token,
    expiresIn,
    isAdmin: isAdmin(session),
    startParam: validated.startParam,
    profile: {
      id: profile.id,
      username: profile.username,
      first_name: profile.first_name,
      photo_url: profile.photo_url,
      wallet_friendly: profile.wallet_friendly,
      referral_code: profile.referral_code,
    },
  });
});
