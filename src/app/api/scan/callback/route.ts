import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { handle, ok, readJson, unauthorized } from "@/lib/server/http";
import { FILES_BUCKET, removeObjects } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

const Body = z.object({ fileId: z.string().uuid(), status: z.enum(["clean", "infected"]), note: z.string().max(500).optional() });

/** Async result from the external malware scanner (Bearer SCAN_WEBHOOK_SECRET). */
export const POST = handle(async (req: Request) => {
  const { secret } = env.scanWebhook();
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || got.length !== expected.length || !timingSafeEqual(got, expected)) throw unauthorized();
  const b = Body.parse(await readJson(req));
  const supa = db();
  const { data: f } = await supa.from("product_files").select("id, storage_path").eq("id", b.fileId).maybeSingle();
  if (!f) return ok({ ignored: true });
  if (b.status === "infected") {
    await removeObjects(FILES_BUCKET, [f.storage_path]);
    await supa.from("product_files").update({ scan_status: "rejected", scan_note: b.note ?? "Malware detected" }).eq("id", f.id);
  } else {
    await supa.from("product_files").update({ scan_status: "clean", scan_note: b.note ?? "External scan clean" }).eq("id", f.id);
  }
  return ok({ ok: true });
});
