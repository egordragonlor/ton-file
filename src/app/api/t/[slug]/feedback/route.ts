import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";
import { approve, recipientGate, requestChanges } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

const Body = z.object({
  action: z.enum(["approve", "request_changes"]),
  summary: z.string().trim().max(2000).nullable().optional(),
  name: z.string().trim().max(60).nullable().optional(),
});

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  rateLimit(`t-feedback:${clientIp(req) ?? "anon"}`, 20, 10 * 60_000);
  const b = Body.parse(await readJson(req));
  const deal = await recipientGate(req, slug);
  if (b.action === "approve") await approve(deal, b.name ?? null);
  else await requestChanges(deal, { summary: b.summary ?? null, name: b.name ?? null });
  return ok({ done: true });
});
