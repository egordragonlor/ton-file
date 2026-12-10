-- ===========================================================================
-- TON FILE 2.1 — Deliveries
--
-- A delivery is a private product made for one client: the creator uploads the
-- finished work (originals) plus an optional preview, shares one private link,
-- the client previews, approves and pays in Stars, and the originals unlock.
--
-- Deliveries reuse the whole product pipeline (orders, Stars payments, ledger,
-- downloads, scanning). This migration is additive and safe to run on a live
-- 2.0 database.
-- ===========================================================================

do $$ begin
  create type public.product_kind as enum ('listing', 'delivery');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.file_role as enum ('original', 'preview');
exception when duplicate_object then null; end $$;

alter table public.products
  add column if not exists kind                public.product_kind not null default 'listing',
  add column if not exists client_contact      text check (client_contact is null or char_length(client_contact) <= 120),
  add column if not exists delivery_expires_at timestamptz;

-- Previews are stored in the same PRIVATE bucket and are only ever served
-- through short-lived signed URLs by /api/deliveries/[slug]/preview.
alter table public.product_files
  add column if not exists role public.file_role not null default 'original';

create index if not exists products_delivery_idx
  on public.products(creator_id, created_at desc) where kind = 'delivery';

-- Deliveries are private: keep them out of the public catalog indexes' hot path.
create index if not exists products_listing_public_idx
  on public.products(published_at desc) where status = 'published' and kind = 'listing';

-- Column-level grants for authenticated clients (storage_path and client_contact stay hidden).
grant select (kind, delivery_expires_at) on public.products to authenticated;
grant select (role) on public.product_files to authenticated;

-- RLS: a published delivery is NOT public. Only listings are readable by
-- everyone; deliveries are readable by their creator (clients reach them only
-- through the server, which knows the private slug).
drop policy if exists products_read on public.products;
create policy products_read on public.products for select to authenticated
  using ((status = 'published' and kind = 'listing') or creator_id = public.current_profile_id());

drop policy if exists product_images_read on public.product_images;
create policy product_images_read on public.product_images for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and ((p.status = 'published' and p.kind = 'listing') or p.creator_id = public.current_profile_id())));

drop policy if exists product_files_read on public.product_files;
create policy product_files_read on public.product_files for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and ((p.status = 'published' and p.kind = 'listing') or p.creator_id = public.current_profile_id())));

-- Dashboard figures for a creator (server only).
create or replace function public.delivery_stats(p_creator uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'deliveries',    (select count(*) from products where creator_id = p_creator and kind = 'delivery' and status <> 'removed'),
    'storage_bytes', (select coalesce(sum(f.size_bytes), 0) from product_files f join products p on p.id = f.product_id
                       where p.creator_id = p_creator and f.uploaded_at is not null)
  );
$$;
revoke all on function public.delivery_stats(uuid) from public, anon, authenticated;
grant execute on function public.delivery_stats(uuid) to service_role;
