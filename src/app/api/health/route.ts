import { configStatus, env } from "@/lib/server/env";
import { ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Which configuration groups are missing (names only). */
export async function GET() {
  return ok({ ...configStatus(), devLogin: env.devLoginAllowed(), testEnv: env.telegramTestEnv(), demo: env.demoMode() });
}
