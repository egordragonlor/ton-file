import { z } from "zod";
import { env } from "@/lib/server/env";
import { forbidden, handle, ok, readJson, unauthorized, clientIp } from "@/lib/server/http";
import { validateInitData } from "@/lib/telegram/init-data";
import { upsertProfile } from "@/lib/server/profiles";
import { issueSession } from "@/lib/server/session";
import { parseStartParam } from "@/lib/shared/links";
import { rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

const Body = z.object({ initData: z.string().min(1).max(8192) });

/** Signed Telegram initData → app session. The user id comes ONLY from validated data. */
export const POST = handle(async (req: Request) => {
  rateLimit(`auth:${clientIp(req)}`, 30, 60_000);
  const { initData } = Body.parse(await readJson(req));
  let v;
  try {
    v = validateInitData(initData, env.telegram().TELEGRAM_BOT_TOKEN);
  } catch (e) {
    throw unauthorized(`Invalid Telegram data: ${(e as Error).message}`);
  }
  const profile = await upsertProfile(v.user, parseStartParam(v.startParam).ref);
  if (profile.is_suspended) throw forbidden("Account suspended");
  const { token, expiresIn } = await issueSession({ profileId: profile.id, telegramId: profile.telegram_id });
  return ok({ token, expiresIn, startParam: v.startParam });
});
