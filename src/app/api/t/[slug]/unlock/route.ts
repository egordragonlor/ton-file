import { z } from "zod";
import { forbidden, handle, ok, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";
import { issueAccessKey, loadTransfer, verifyPassword } from "@/lib/server/transfers";

export const dynamic = "force-dynamic";

/** Password check (server-side, scrypt). Returns a 7-day key bound to the current password. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  rateLimit(`t-unlock:${clientIp(req) ?? "anon"}:${slug}`, 10, 10 * 60_000);
  const { password } = z.object({ password: z.string().min(1).max(100) }).parse(await readJson(req));
  const deal = await loadTransfer({ slug });
  if (!deal.password_hash) return ok({ key: null });
  if (!(await verifyPassword(password, deal.password_hash))) throw forbidden("Wrong password");
  return ok({ key: await issueAccessKey(slug, deal.password_hash) });
});
