import { db } from "@/lib/server/supabase";
import { handle, notFound, ok } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { getSettings } from "@/lib/server/settings";
import { publicProfile } from "@/lib/server/profiles";
import { purchaseDto } from "@/lib/server/dto";

export const dynamic = "force-dynamic";

/** Public product page data. Never exposes storage keys or seller wallet. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  if (!/^[A-Za-z0-9]{4,32}$/.test(slug)) throw notFound();
  const supa = db();
  const { data: f } = await supa
    .from("files")
    .select("id, slug, title, description, extension, mime_type, size_bytes, price_nano, status, sales_count, created_at, owner_id")
    .eq("slug", slug)
    .maybeSingle();
  if (!f || f.status === "uploading" || f.status === "blocked") throw notFound("File not found");

  const session = await getSession(req);
  const isOwner = session?.profileId === f.owner_id;
  let owned = false;
  let openPurchase = null;
  if (session && !isOwner) {
    const { data: ps } = await supa
      .from("purchases")
      .select("*")
      .eq("file_id", f.id)
      .eq("buyer_id", session.profileId)
      .in("status", ["paid", "pending", "partial"])
      .order("created_at", { ascending: false })
      .limit(5);
    owned = !!ps?.some((p) => p.status === "paid");
    const open = ps?.find((p) => p.status !== "paid");
    if (!owned && open) openPurchase = purchaseDto(open);
  }

  // Deleted / paused files are visible only to people who already own them
  if ((f.status === "deleted" || f.status === "paused") && !owned && !isOwner) throw notFound("File is no longer for sale");

  const [{ data: seller }, settings] = await Promise.all([
    supa.from("profiles").select("id, username, first_name, last_name, photo_url, wallet_address").eq("id", f.owner_id).single(),
    getSettings(),
  ]);
  if (!isOwner) await supa.rpc("increment_file_views", { p_file_id: f.id });

  return ok({
    file: {
      id: f.id,
      slug: f.slug,
      title: f.title,
      description: f.description,
      extension: f.extension,
      mime_type: f.mime_type,
      size_bytes: Number(f.size_bytes),
      price_nano: String(f.price_nano),
      status: f.status,
      sales_count: f.sales_count,
      created_at: f.created_at,
    },
    seller: seller ? publicProfile(seller) : null,
    viewer: { authenticated: !!session, isOwner, owned, openPurchase },
    purchasable: f.status === "active" && !!seller?.wallet_address && settings.sales_enabled,
    sellerHasWallet: !!seller?.wallet_address,
  });
});
