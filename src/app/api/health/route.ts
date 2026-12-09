import { configStatus, env } from "@/lib/server/env";
import { ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Lists which configuration groups are missing (names only, never values). */
export async function GET() {
  return ok({ ...configStatus(), network: env.tonNetwork(), devLogin: env.devLoginAllowed() });
}
