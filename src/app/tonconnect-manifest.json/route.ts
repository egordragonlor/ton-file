import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";

/** TON Connect manifest — must be publicly reachable with absolute URLs. */
export function GET() {
  const url = env.appUrl();
  return Response.json(
    { url, name: "TON FILE", iconUrl: `${url}/icon-180.png`, termsOfUseUrl: `${url}/terms`, privacyPolicyUrl: `${url}/privacy` },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } },
  );
}
