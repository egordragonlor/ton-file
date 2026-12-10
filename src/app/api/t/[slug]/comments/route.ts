import { z } from "zod";
import { handle, ok, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";
import { addComment, recipientGate } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

const Body = z.object({
  fileId: z.string().uuid().nullable().optional(),
  timecode: z.number().nonnegative().max(86400).nullable().optional(),
  body: z.string().trim().min(1).max(2000),
  name: z.string().trim().max(60).nullable().optional(),
});

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  rateLimit(`t-comment:${clientIp(req) ?? "anon"}`, 60, 10 * 60_000);
  const b = Body.parse(await readJson(req));
  const deal = await recipientGate(req, slug);
  return ok({ id: await addComment(deal, { fileId: b.fileId ?? null, timecode: b.timecode ?? null, body: b.body, name: b.name ?? null }, "client") });
});
