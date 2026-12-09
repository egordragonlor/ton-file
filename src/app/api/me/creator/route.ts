import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { conflict, handle, ok, readJson } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { ensureCreatorProfile, shareUrl } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const cp = await ensureCreatorProfile(s.profileId);
  return ok({ creator: cp, store_url: shareUrl({ store: cp.handle }) });
});

const Put = z.object({
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,32}$/, "3–32 chars: a-z, 0-9, _"),
  display_name: z.string().trim().min(1).max(64),
  bio: z.string().trim().max(500).nullable().optional(),
});

export const PUT = handle(async (req: Request) => {
  const s = await requireUser(req);
  const b = Put.parse(await readJson(req));
  await ensureCreatorProfile(s.profileId);
  const { data, error } = await db()
    .from("creator_profiles")
    .update({ handle: b.handle, display_name: b.display_name, bio: b.bio || null })
    .eq("profile_id", s.profileId)
    .select("*")
    .single();
  if (error?.code === "23505") throw conflict("handle_taken", "This store name is taken");
  if (error) throw error;
  return ok({ creator: data, store_url: shareUrl({ store: data.handle }) });
});
