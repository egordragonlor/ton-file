import { z } from "zod";
import { db } from "@/lib/server/supabase";
import { badRequest, handle, ok, readJson, tooMany } from "@/lib/server/http";
import { requireUser } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { newSlug } from "@/lib/server/ids";
import { presignUpload } from "@/lib/server/storage";
import { fileDto } from "@/lib/server/dto";
import { ALLOWED_TYPES, extensionOf } from "@/lib/shared/file-types";
import { toNano } from "@/lib/shared/ton-amount";

export const dynamic = "force-dynamic";

/** My uploads */
export const GET = handle(async (req: Request) => {
  const s = await requireUser(req);
  const supa = db();
  const [{ data, error }, { data: me }] = await Promise.all([
    supa
      .from("files")
      .select("*")
      .eq("owner_id", s.profileId)
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(200),
    supa.from("profiles").select("referral_code").eq("id", s.profileId).single(),
  ]);
  if (error) throw error;
  return ok({ files: (data ?? []).map((f) => fileDto(f, me?.referral_code)) });
});

const Create = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional().default(""),
  price: z.string().trim().min(1).max(30), // TON as decimal string, e.g. "2.5"
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
});

/**
 * Step 1 of upload: validate metadata, create a draft row and return a
 * short-lived presigned PUT URL. The browser uploads directly to private storage.
 */
export const POST = handle(async (req: Request) => {
  const s = await requireUser(req);
  const body = Create.parse(await readJson(req));
  const settings = await getSettings();

  const ext = extensionOf(body.fileName);
  const type = ALLOWED_TYPES[ext];
  if (!type) throw badRequest("file_type_not_allowed", `.${ext || "?"} files are not supported`);
  if (body.size > settings.max_file_size_bytes)
    throw badRequest("file_too_large", `Max file size is ${Math.floor(settings.max_file_size_bytes / 1048576)} MB`);

  let price: bigint;
  try {
    price = toNano(body.price);
  } catch {
    throw badRequest("invalid_price", "Price must be a number with up to 9 decimals");
  }
  if (price < BigInt(settings.min_price_nano) || price > BigInt(settings.max_price_nano))
    throw badRequest("price_out_of_range", "Price is outside the allowed range");

  const supa = db();
  const { count } = await supa
    .from("files")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", s.profileId)
    .gt("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
  if ((count ?? 0) >= 50) throw tooMany("Daily upload limit reached");

  const safeName = body.fileName.replace(/[^\w.\- ]+/g, "_").slice(-120);
  const id = crypto.randomUUID();
  const storageKey = `files/${s.profileId}/${id}/${crypto.randomUUID()}.${ext}`;

  let row;
  for (let attempt = 0; attempt < 3 && !row; attempt++) {
    const { data, error } = await supa
      .from("files")
      .insert({
        id,
        owner_id: s.profileId,
        slug: newSlug(),
        title: body.title,
        description: body.description || null,
        original_name: safeName,
        extension: ext,
        mime_type: type.mime,
        size_bytes: body.size,
        storage_key: storageKey,
        price_nano: price.toString(),
        status: "uploading",
      })
      .select("*")
      .single();
    if (!error) row = data;
    else if (error.code !== "23505") throw error;
  }
  if (!row) throw new Error("Could not allocate slug");

  const uploadUrl = await presignUpload(storageKey, type.mime, body.size);
  return ok({ file: fileDto(row), upload: { url: uploadUrl, method: "PUT", headers: { "Content-Type": type.mime } } });
});
