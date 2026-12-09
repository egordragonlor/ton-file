import { db } from "@/lib/server/supabase";
import { handle, ok } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { env } from "@/lib/server/env";
import { parseAddress, toFriendly } from "@/lib/ton/address";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const supa = db();
  const [{ data: stats, error }, settings, { data: recent }, { data: problems }, { data: files }] = await Promise.all([
    supa.rpc("admin_stats"),
    getSettings(),
    supa
      .from("purchases")
      .select("id, reference, status, price_nano, platform_amount_nano, created_at, paid_at, file:files(title, slug), buyer:profiles!purchases_buyer_id_fkey(username, telegram_id)")
      .order("created_at", { ascending: false })
      .limit(50),
    supa
      .from("purchases")
      .select("id, reference, status, price_nano, created_at, file:files(title)")
      .in("status", ["partial", "failed"])
      .order("created_at", { ascending: false })
      .limit(50),
    supa
      .from("files")
      .select("id, slug, title, status, price_nano, sales_count, created_at, owner:profiles!files_owner_id_fkey(username, telegram_id)")
      .neq("status", "uploading")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (error) throw error;
  const pw = parseAddress(settings.platform_wallet);
  return ok({ stats, settings: { ...settings, platform_wallet: pw ? toFriendly(pw, env.tonNetwork()) : null }, network: env.tonNetwork(), recent: recent ?? [], problems: problems ?? [], files: files ?? [] });
});
