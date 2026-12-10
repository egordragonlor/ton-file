import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";

/** TON Connect app manifest (wallets fetch it to show who is asking to connect). */
export function GET() {
  const url = env.appUrl();
  return Response.json(
    { url, name: "TON FILE", iconUrl: `${url}/icon-180.png`, termsOfUseUrl: `${url}/terms`, privacyPolicyUrl: `${url}/privacy` },
    { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } },
  );
}
