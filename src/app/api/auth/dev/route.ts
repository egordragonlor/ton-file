import { z } from "zod";
import { env } from "@/lib/server/env";
import { handle, notFound, ok, readJson } from "@/lib/server/http";
import { upsertProfile } from "@/lib/server/profiles";
import { issueSession } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const Body = z.object({ telegramId: z.number().int().min(1).max(999).default(1), startParam: z.string().max(200).optional() });

/**
 * DEVELOPMENT ONLY — isolated test identities (Telegram ids 1–999, which real
 * Telegram accounts never use). Returns 404 unless NODE_ENV !== production AND
 * ALLOW_DEV_LOGIN=true.
 */
export const POST = handle(async (req: Request) => {
  if (!env.devLoginAllowed()) throw notFound();
  const { telegramId, startParam } = Body.parse(await readJson(req));
  const profile = await upsertProfile({ id: telegramId, first_name: `Dev ${telegramId}`, username: `dev_user_${telegramId}`, language_code: "en" });
  const { token, expiresIn } = await issueSession({ profileId: profile.id, telegramId: profile.telegram_id });
  return ok({ token, expiresIn, startParam: startParam ?? null });
});
