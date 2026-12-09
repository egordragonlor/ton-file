-- =============================================================================
-- TON FILE — initial schema
-- All amounts are stored in nanotons (1 TON = 1_000_000_000 nanotons) as
-- numeric(39,0) so they never lose precision.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.file_status as enum ('uploading', 'active', 'paused', 'deleted', 'blocked');
create type public.purchase_status as enum ('pending', 'partial', 'paid', 'expired', 'failed');
create type public.payment_leg as enum ('seller', 'platform', 'referrer');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Profile id taken from a JWT claim. The app talks to Postgres with the
-- service role (which bypasses RLS); these policies are defense in depth and
-- also make the schema safe if you ever expose tables to client-side
-- Supabase access with a JWT that carries a `profile_id` claim.
create or replace function public.current_profile_id()
returns uuid language sql stable as $$
  select nullif(coalesce(auth.jwt() ->> 'profile_id', ''), '')::uuid
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key default gen_random_uuid(),
  telegram_id      bigint not null unique,
  username         text,
  first_name       text,
  last_name        text,
  photo_url        text,
  language_code    text,
  is_premium       boolean not null default false,
  -- seller payout wallet (raw form "0:<hex>") + display form
  wallet_address   text,
  wallet_friendly  text,
  referral_code    text not null unique,
  referred_by      uuid references public.profiles(id) on delete set null,
  notify_sales     boolean not null default true,
  is_banned        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  constraint profiles_no_self_referral check (referred_by is null or referred_by <> id)
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- platform_settings (single row, editable from the admin dashboard)
-- ---------------------------------------------------------------------------
create table public.platform_settings (
  id                       smallint primary key default 1 check (id = 1),
  commission_bps           integer not null default 500 check (commission_bps between 0 and 5000),
  -- share of the platform commission paid to the seller's referrer
  referral_share_bps       integer not null default 2000 check (referral_share_bps between 0 and 10000),
  platform_wallet          text,
  max_file_size_bytes      bigint not null default 524288000 check (max_file_size_bytes > 0), -- 500 MB
  min_price_nano           numeric(39,0) not null default 50000000 check (min_price_nano > 0), -- 0.05 TON
  max_price_nano           numeric(39,0) not null default 100000000000000, -- 100 000 TON
  sales_enabled            boolean not null default true,
  updated_at               timestamptz not null default now(),
  updated_by               uuid references public.profiles(id) on delete set null
);
insert into public.platform_settings (id) values (1) on conflict do nothing;
create trigger platform_settings_updated_at before update on public.platform_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- files
-- ---------------------------------------------------------------------------
create table public.files (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete restrict,
  slug            text not null unique,
  title           text not null check (char_length(title) between 1 and 120),
  description     text check (description is null or char_length(description) <= 2000),
  original_name   text not null,
  extension       text not null,
  mime_type       text not null,
  size_bytes      bigint not null check (size_bytes > 0),
  storage_key     text not null unique,
  price_nano      numeric(39,0) not null check (price_nano > 0),
  status          public.file_status not null default 'uploading',
  sales_count     integer not null default 0,
  revenue_nano    numeric(39,0) not null default 0,
  views_count     integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  published_at    timestamptz
);
create index files_owner_idx on public.files(owner_id, created_at desc);
create index files_status_idx on public.files(status);
create trigger files_updated_at before update on public.files
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- purchases (one row = one payment intent)
-- ---------------------------------------------------------------------------
create table public.purchases (
  id                    uuid primary key default gen_random_uuid(),
  file_id               uuid not null references public.files(id) on delete restrict,
  buyer_id              uuid not null references public.profiles(id) on delete restrict,
  seller_id             uuid not null references public.profiles(id) on delete restrict,
  referrer_id           uuid references public.profiles(id) on delete set null,
  reference             text not null unique,            -- on-chain comment, e.g. TF-8K2M4Q9X7PZD
  network               text not null check (network in ('mainnet', 'testnet')),
  price_nano            numeric(39,0) not null check (price_nano > 0),
  commission_bps        integer not null,
  seller_amount_nano    numeric(39,0) not null check (seller_amount_nano > 0),
  platform_amount_nano  numeric(39,0) not null default 0 check (platform_amount_nano >= 0),
  referrer_amount_nano  numeric(39,0) not null default 0 check (referrer_amount_nano >= 0),
  seller_address        text not null,
  platform_address      text,
  referrer_address      text,
  buyer_wallet          text,
  status                public.purchase_status not null default 'pending',
  expires_at            timestamptz not null,
  paid_at               timestamptz,
  last_checked_at       timestamptz,
  check_count           integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint purchases_split_sums check (
    seller_amount_nano + platform_amount_nano + referrer_amount_nano = price_nano
  ),
  constraint purchases_no_self_buy check (buyer_id <> seller_id)
);
create index purchases_buyer_idx on public.purchases(buyer_id, created_at desc);
create index purchases_seller_idx on public.purchases(seller_id, created_at desc);
create index purchases_referrer_idx on public.purchases(referrer_id) where referrer_id is not null;
create index purchases_open_idx on public.purchases(status, created_at) where status in ('pending', 'partial', 'expired');
-- a buyer can own a given file only once
create unique index purchases_one_paid_per_buyer on public.purchases(file_id, buyer_id) where status = 'paid';
create trigger purchases_updated_at before update on public.purchases
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- transactions (verified on-chain transfers; one per payment leg)
-- ---------------------------------------------------------------------------
create table public.transactions (
  id             uuid primary key default gen_random_uuid(),
  purchase_id    uuid not null references public.purchases(id) on delete restrict,
  leg            public.payment_leg not null,
  tx_hash        text not null unique,     -- destination-side transaction hash: never counted twice
  lt             text not null,
  account        text not null,            -- recipient (raw form)
  source         text,                     -- sender (raw form)
  amount_nano    numeric(39,0) not null,
  comment        text not null,
  utime          timestamptz not null,
  created_at     timestamptz not null default now(),
  unique (purchase_id, leg)
);
create index transactions_created_idx on public.transactions(created_at desc);

-- ---------------------------------------------------------------------------
-- downloads (audit log)
-- ---------------------------------------------------------------------------
create table public.downloads (
  id           uuid primary key default gen_random_uuid(),
  file_id      uuid not null references public.files(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  purchase_id  uuid references public.purchases(id) on delete set null,
  is_owner     boolean not null default false,
  ip           text,
  user_agent   text,
  created_at   timestamptz not null default now()
);
create index downloads_user_file_idx on public.downloads(user_id, file_id, created_at desc);

-- ---------------------------------------------------------------------------
-- referrals
-- ---------------------------------------------------------------------------
create table public.referrals (
  id            uuid primary key default gen_random_uuid(),
  referrer_id   uuid not null references public.profiles(id) on delete cascade,
  referred_id   uuid not null unique references public.profiles(id) on delete cascade,
  source        text,  -- e.g. 'link', 'file:<slug>'
  created_at    timestamptz not null default now(),
  constraint referrals_no_self check (referrer_id <> referred_id)
);
create index referrals_referrer_idx on public.referrals(referrer_id);

-- =============================================================================
-- Atomic payment confirmation.
-- Called by the server after it has verified every payment leg on-chain.
-- * locks the purchase row (no concurrent double processing)
-- * tx_hash is UNIQUE: a blockchain transaction can never be reused
-- * marks the purchase paid only when every required leg is recorded
-- * updates file counters exactly once
-- =============================================================================
create or replace function public.confirm_purchase_legs(p_purchase_id uuid, p_legs jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases%rowtype;
  v_leg jsonb;
  v_required int;
  v_have int;
begin
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found then
    raise exception 'purchase_not_found';
  end if;

  if v_purchase.status = 'paid' then
    return 'already_paid';
  end if;

  for v_leg in select * from jsonb_array_elements(coalesce(p_legs, '[]'::jsonb)) loop
    insert into public.transactions (purchase_id, leg, tx_hash, lt, account, source, amount_nano, comment, utime)
    values (
      p_purchase_id,
      (v_leg ->> 'leg')::public.payment_leg,
      v_leg ->> 'tx_hash',
      v_leg ->> 'lt',
      v_leg ->> 'account',
      v_leg ->> 'source',
      (v_leg ->> 'amount_nano')::numeric,
      v_leg ->> 'comment',
      to_timestamp((v_leg ->> 'utime')::bigint)
    )
    on conflict do nothing;
  end loop;

  v_required := 1
    + (case when v_purchase.platform_amount_nano > 0 then 1 else 0 end)
    + (case when v_purchase.referrer_amount_nano > 0 then 1 else 0 end);

  select count(*) into v_have from public.transactions where purchase_id = p_purchase_id;

  if v_have >= v_required then
    -- if the buyer already owns this file via another purchase, keep this one as 'failed'
    -- (money was still received; visible to admin for a manual refund)
    if exists (
      select 1 from public.purchases
      where file_id = v_purchase.file_id and buyer_id = v_purchase.buyer_id
        and status = 'paid' and id <> p_purchase_id
    ) then
      update public.purchases set status = 'failed', last_checked_at = now() where id = p_purchase_id;
      return 'duplicate';
    end if;

    update public.purchases
      set status = 'paid', paid_at = now(), last_checked_at = now()
      where id = p_purchase_id;

    update public.files
      set sales_count = sales_count + 1,
          revenue_nano = revenue_nano + v_purchase.seller_amount_nano
      where id = v_purchase.file_id;

    return 'paid';
  elsif v_have > 0 then
    update public.purchases set status = 'partial', last_checked_at = now() where id = p_purchase_id;
    return 'partial';
  end if;

  update public.purchases set last_checked_at = now() where id = p_purchase_id;
  return v_purchase.status::text;
end $$;

revoke all on function public.confirm_purchase_legs(uuid, jsonb) from public, anon, authenticated;

create or replace function public.increment_file_views(p_file_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.files set views_count = views_count + 1 where id = p_file_id;
$$;
revoke all on function public.increment_file_views(uuid) from public, anon, authenticated;

-- Aggregated stats for the admin dashboard
create or replace function public.admin_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'files', (select count(*) from public.files where status in ('active','paused')),
    'sales', (select count(*) from public.purchases where status = 'paid'),
    'volume_nano', (select coalesce(sum(price_nano),0)::text from public.purchases where status = 'paid'),
    'platform_nano', (select coalesce(sum(platform_amount_nano),0)::text from public.purchases where status = 'paid'),
    'referrer_nano', (select coalesce(sum(referrer_amount_nano),0)::text from public.purchases where status = 'paid'),
    'partial', (select count(*) from public.purchases where status in ('partial','failed')),
    'sales_24h', (select count(*) from public.purchases where status = 'paid' and paid_at > now() - interval '24 hours')
  )
$$;
revoke all on function public.admin_stats() from public, anon, authenticated;

-- =============================================================================
-- Row Level Security
-- Every table has RLS enabled. The anon role gets nothing. The `authenticated`
-- role (only reachable with a Supabase JWT carrying a profile_id claim) can
-- read its own rows. All writes go through the server (service role).
-- =============================================================================
alter table public.profiles          enable row level security;
alter table public.platform_settings enable row level security;
alter table public.files             enable row level security;
alter table public.purchases         enable row level security;
alter table public.transactions      enable row level security;
alter table public.downloads         enable row level security;
alter table public.referrals         enable row level security;

revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = public.current_profile_id());

create policy files_select_own_or_active on public.files
  for select to authenticated
  using (owner_id = public.current_profile_id() or status = 'active');

create policy purchases_select_party on public.purchases
  for select to authenticated
  using (buyer_id = public.current_profile_id()
      or seller_id = public.current_profile_id()
      or referrer_id = public.current_profile_id());

create policy transactions_select_party on public.transactions
  for select to authenticated
  using (exists (
    select 1 from public.purchases p
    where p.id = transactions.purchase_id
      and (p.buyer_id = public.current_profile_id() or p.seller_id = public.current_profile_id())
  ));

create policy downloads_select_own on public.downloads
  for select to authenticated using (user_id = public.current_profile_id());

create policy referrals_select_own on public.referrals
  for select to authenticated
  using (referrer_id = public.current_profile_id() or referred_id = public.current_profile_id());

create policy settings_select_all on public.platform_settings
  for select to authenticated using (true);

-- storage_key must never be readable by clients, even for active files:
-- replace the table-level grant with a column-level one that omits it.
revoke select on public.files from authenticated;
grant select (id, owner_id, slug, title, description, original_name, extension, mime_type,
              size_bytes, price_nano, status, sales_count, revenue_nano, views_count,
              created_at, updated_at, published_at)
  on public.files to authenticated;

-- functions are callable only by the service role
revoke execute on function public.current_profile_id() from anon;

-- The server uses the service_role key: make its function access explicit.
grant execute on function public.confirm_purchase_legs(uuid, jsonb) to service_role;
grant execute on function public.increment_file_views(uuid) to service_role;
grant execute on function public.admin_stats() to service_role;
