import { z } from "zod";
import { env } from "@/lib/server/env";
import { handle, ok, readJson, notFound } from "@/lib/server/http";
import { upsertProfile } from "@/lib/server/profiles";
import { issueSession, isAdmin } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const Body = z.object({ telegramId: z.number().int().positive().default(1000001), ref: z.string().optional() });

/** Local development only: sign in without Telegram. Disabled in production builds. */
export const POST = handle(async (req: Request) => {
  if (!env.devLoginAllowed()) throw notFound();
  const { telegramId, ref } = Body.parse(await readJson(req));
  const profile = await upsertProfile({ id: telegramId, first_name: "Dev", username: `dev${telegramId}` }, ref);
  const session = { profileId: profile.id, telegramId: profile.telegram_id };
  const { token, expiresIn } = await issueSession(session);
  return ok({ token, expiresIn, isAdmin: isAdmin(session), startParam: null, profile });
});
