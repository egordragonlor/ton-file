-- =============================================================================
-- TON FILE 2.0 — digital file commerce inside Telegram, paid in Telegram Stars (XTR)
--
-- Money model
--   * Buyers pay the BOT in Telegram Stars (Bot Payments API, currency XTR).
--   * Stars land on the bot's balance (owned by Telegram, withdrawable only by
--     the bot owner via Fragment after a hold period).
--   * Creators are NOT paid automatically. Each sale writes entries into an
--     auditable creator_earnings ledger; the operator settles them manually and
--     records every settlement in creator_settlements.
-- All amounts are integer Stars.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role        as enum ('user', 'moderator', 'admin');
create type public.product_status   as enum ('draft', 'pending_review', 'published', 'unpublished', 'removed');
create type public.scan_status      as enum ('pending', 'clean', 'rejected');
create type public.order_status     as enum ('created', 'paid', 'refunded', 'cancelled', 'expired');
create type public.payment_kind     as enum ('charge', 'refund');
create type public.earning_type     as enum ('sale', 'referral', 'refund', 'settlement', 'adjustment');
create type public.report_kind      as enum ('illegal', 'copyright', 'malware', 'scam', 'other', 'payment_support');
create type public.report_status    as enum ('open', 'reviewing', 'resolved', 'dismissed');

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- profile id from a JWT claim (defense-in-depth RLS; the app uses the service role)
create or replace function public.current_profile_id()
returns uuid language sql stable as $$
  select nullif(coalesce(auth.jwt() ->> 'profile_id', ''), '')::uuid
$$;

-- ---------------------------------------------------------------------------
-- profiles — one per Telegram user (ids come only from validated initData)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key default gen_random_uuid(),
  telegram_id        bigint not null unique,
  username           text,
  first_name         text,
  last_name          text,
  photo_url          text,
  language_code      text,
  locale             text not null default 'en' check (locale in ('en', 'ru', 'uk')),
  role               public.user_role not null default 'user',
  is_suspended       boolean not null default false,
  suspended_reason   text,
  notify_sales       boolean not null default true,
  notify_purchases   boolean not null default true,
  terms_accepted_at  timestamptz,
  referral_code      text not null unique,
  referred_by        uuid references public.profiles(id) on delete set null,
  is_test_env        boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  constraint profiles_no_self_referral check (referred_by is null or referred_by <> id)
);
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- creator_profiles — public storefront identity
-- ---------------------------------------------------------------------------
create table public.creator_profiles (
  profile_id     uuid primary key references public.profiles(id) on delete cascade,
  handle         text not null unique check (handle ~ '^[a-z0-9_]{3,32}$'),
  display_name   text not null check (char_length(display_name) between 1 and 64),
  bio            text check (bio is null or char_length(bio) <= 500),
  avatar_url     text,
  is_verified    boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create trigger creator_profiles_updated_at before update on public.creator_profiles for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  icon        text not null default 'file',
  sort        integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
insert into public.categories (slug, name, icon, sort) values
  ('3d',        '3D',              'box',        10),
  ('motion',    'Motion',          'sparkles',   20),
  ('video',     'Video',           'clapperboard', 30),
  ('design',    'Design',          'palette',    40),
  ('code',      'Code',            'code',       50),
  ('audio',     'Audio',           'music',      60),
  ('fonts',     'Fonts',           'type',       70),
  ('templates', 'Templates',       'layout',     80),
  ('presets',   'Presets & LUTs',  'sliders',    90),
  ('education', 'Guides & Ebooks', 'book',      100),
  ('other',     'Other',           'file',      999);

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table public.products (
  id               uuid primary key default gen_random_uuid(),
  creator_id       uuid not null references public.profiles(id) on delete restrict,
  slug             text not null unique check (slug ~ '^[A-Za-z0-9]{6,24}$'),
  title            text not null check (char_length(title) between 1 and 100),
  description      text check (description is null or char_length(description) <= 4000),
  category_id      uuid references public.categories(id) on delete set null,
  price_stars      integer not null check (price_stars between 1 and 100000),
  status           public.product_status not null default 'draft',
  is_bundle        boolean not null default false,
  is_featured      boolean not null default false,
  is_demo          boolean not null default false,
  sales_count      integer not null default 0,
  revenue_stars    bigint not null default 0,
  views_count      integer not null default 0,
  removed_reason   text,
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  search_vector    tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(description, '')), 'B')
  ) stored
);
create index products_creator_idx  on public.products(creator_id, created_at desc);
create index products_public_idx   on public.products(status, published_at desc) where status = 'published';
create index products_category_idx on public.products(category_id) where status = 'published';
create index products_featured_idx on public.products(is_featured) where status = 'published' and is_featured;
create index products_search_idx   on public.products using gin(search_vector);
create trigger products_updated_at before update on public.products for each row execute function public.set_updated_at();

-- bundles: a product with is_bundle = true grants access to its items
create table public.bundle_items (
  bundle_id   uuid not null references public.products(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (bundle_id, product_id),
  constraint bundle_not_self check (bundle_id <> product_id)
);
create index bundle_items_product_idx on public.bundle_items(product_id);

-- ---------------------------------------------------------------------------
-- product_files (private bucket) and product_images (public bucket)
-- ---------------------------------------------------------------------------
create table public.product_files (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references public.products(id) on delete cascade,
  storage_path    text not null unique,
  original_name   text not null,
  extension       text not null,
  mime_type       text not null,
  size_bytes      bigint not null check (size_bytes > 0),
  scan_status     public.scan_status not null default 'pending',
  scan_note       text,
  uploaded_at     timestamptz,           -- set when the upload is confirmed
  created_at      timestamptz not null default now()
);
create index product_files_product_idx on public.product_files(product_id);

create table public.product_images (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references public.products(id) on delete cascade,
  storage_path   text not null unique,
  public_url     text not null,
  sort           integer not null default 0,
  created_at     timestamptz not null default now()
);
create index product_images_product_idx on public.product_images(product_id, sort);

-- ---------------------------------------------------------------------------
-- orders — one row per checkout attempt; the invoice payload is the order id
-- ---------------------------------------------------------------------------
create table public.orders (
  id                     uuid primary key default gen_random_uuid(),
  buyer_id               uuid not null references public.profiles(id) on delete restrict,
  product_id             uuid not null references public.products(id) on delete restrict,
  creator_id             uuid not null references public.profiles(id) on delete restrict,
  referrer_id            uuid references public.profiles(id) on delete set null,
  amount_stars           integer not null check (amount_stars > 0),
  commission_bps         integer not null check (commission_bps between 0 and 10000),
  platform_fee_stars     integer not null check (platform_fee_stars >= 0),
  referrer_amount_stars  integer not null default 0 check (referrer_amount_stars >= 0),
  creator_amount_stars   integer not null check (creator_amount_stars >= 0),
  status                 public.order_status not null default 'created',
  invoice_link           text,
  terms_accepted         boolean not null default false,
  is_test_env            boolean not null default false,
  expires_at             timestamptz not null,
  paid_at                timestamptz,
  refunded_at            timestamptz,
  refund_reason          text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint orders_split check (creator_amount_stars + platform_fee_stars = amount_stars),
  constraint orders_ref_within_fee check (referrer_amount_stars <= platform_fee_stars),
  constraint orders_no_self_buy check (buyer_id <> creator_id)
);
create index orders_buyer_idx    on public.orders(buyer_id, created_at desc);
create index orders_creator_idx  on public.orders(creator_id, created_at desc);
create index orders_product_idx  on public.orders(product_id, status);
create unique index orders_one_paid_per_buyer on public.orders(product_id, buyer_id) where status = 'paid';
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- payments — append-only record of every Telegram payment event
-- ---------------------------------------------------------------------------
create table public.payments (
  id                            uuid primary key default gen_random_uuid(),
  order_id                      uuid references public.orders(id) on delete restrict,
  kind                          public.payment_kind not null,
  telegram_payment_charge_id    text not null,
  provider_payment_charge_id    text,
  currency                      text not null,
  total_amount                  integer not null,
  invoice_payload               text,
  telegram_user_id              bigint,
  outcome                       text not null,   -- paid | duplicate_order | amount_mismatch | order_not_found | refunded ...
  raw                           jsonb not null default '{}'::jsonb,
  created_at                    timestamptz not null default now(),
  unique (telegram_payment_charge_id, kind)       -- idempotency: each Telegram event processed once
);
create index payments_order_idx on public.payments(order_id);
create index payments_created_idx on public.payments(created_at desc);

-- ---------------------------------------------------------------------------
-- creator_earnings — append-only ledger (signed amounts, never updated)
--   pending   = sum(amount) where available_at >  now()
--   available = sum(amount) where available_at <= now()   (settlements are negative)
-- ---------------------------------------------------------------------------
create table public.creator_settlements (
  id            uuid primary key default gen_random_uuid(),
  creator_id    uuid not null references public.profiles(id) on delete restrict,
  amount_stars  integer not null check (amount_stars > 0),
  method        text not null check (char_length(method) between 1 and 60),
  reference     text check (reference is null or char_length(reference) <= 200),
  note          text check (note is null or char_length(note) <= 1000),
  created_by    uuid not null references public.profiles(id) on delete restrict,
  created_at    timestamptz not null default now()
);
create index creator_settlements_creator_idx on public.creator_settlements(creator_id, created_at desc);

create table public.creator_earnings (
  id             uuid primary key default gen_random_uuid(),
  creator_id     uuid not null references public.profiles(id) on delete restrict,
  order_id       uuid references public.orders(id) on delete restrict,
  settlement_id  uuid references public.creator_settlements(id) on delete restrict,
  type           public.earning_type not null,
  amount_stars   integer not null check (amount_stars <> 0),
  available_at   timestamptz not null,
  note           text,
  created_at     timestamptz not null default now(),
  unique (order_id, creator_id, type)   -- one sale/referral/refund entry per order and beneficiary
);
create index creator_earnings_creator_idx on public.creator_earnings(creator_id, created_at desc);

-- ---------------------------------------------------------------------------
-- download_logs, referrals, reports, admin_actions, platform_settings
-- ---------------------------------------------------------------------------
create table public.download_logs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  product_file_id  uuid not null references public.product_files(id) on delete cascade,
  order_id         uuid references public.orders(id) on delete set null,
  access           text not null,  -- buyer | bundle | owner | staff
  ip               text,
  user_agent       text,
  created_at       timestamptz not null default now()
);
create index download_logs_user_idx on public.download_logs(user_id, product_file_id, created_at desc);

create table public.referrals (
  id           uuid primary key default gen_random_uuid(),
  referrer_id  uuid not null references public.profiles(id) on delete cascade,
  referred_id  uuid not null unique references public.profiles(id) on delete cascade,
  source       text,
  created_at   timestamptz not null default now(),
  constraint referrals_no_self check (referrer_id <> referred_id)
);
create index referrals_referrer_idx on public.referrals(referrer_id);

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid references public.profiles(id) on delete set null,
  product_id       uuid references public.products(id) on delete set null,
  creator_id       uuid references public.profiles(id) on delete set null,
  order_id         uuid references public.orders(id) on delete set null,
  kind             public.report_kind not null,
  message          text check (message is null or char_length(message) <= 2000),
  status           public.report_status not null default 'open',
  resolution_note  text,
  resolved_by      uuid references public.profiles(id) on delete set null,
  resolved_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index reports_status_idx on public.reports(status, created_at desc);

create table public.admin_actions (
  id           uuid primary key default gen_random_uuid(),
  admin_id     uuid references public.profiles(id) on delete set null,
  action       text not null,
  target_type  text not null,
  target_id    text,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index admin_actions_created_idx on public.admin_actions(created_at desc);

create table public.platform_settings (
  id                     smallint primary key default 1 check (id = 1),
  commission_bps         integer not null default 1000 check (commission_bps between 0 and 9000),
  referral_share_bps     integer not null default 2000 check (referral_share_bps between 0 and 10000),
  hold_days              integer not null default 21 check (hold_days between 0 and 365),
  min_price_stars        integer not null default 1 check (min_price_stars >= 1),
  max_price_stars        integer not null default 100000 check (max_price_stars <= 100000),
  max_file_size_mb       integer not null default 50 check (max_file_size_mb between 1 and 5120),
  max_files_per_product  integer not null default 10 check (max_files_per_product between 1 and 50),
  moderation_required    boolean not null default false,
  sales_enabled          boolean not null default true,
  support_contact        text,
  updated_at             timestamptz not null default now(),
  updated_by             uuid references public.profiles(id) on delete set null
);
insert into public.platform_settings (id) values (1) on conflict do nothing;
create trigger platform_settings_updated_at before update on public.platform_settings for each row execute function public.set_updated_at();

-- =============================================================================
-- Payment processing — atomic and idempotent
-- =============================================================================

-- Called for every successful_payment update. Never trusts the client.
create or replace function public.record_successful_payment(
  p_order_id uuid,
  p_charge_id text,
  p_provider_charge_id text,
  p_currency text,
  p_total integer,
  p_payload text,
  p_tg_user bigint,
  p_raw jsonb
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_payment_id uuid;
  v_buyer_tg bigint;
  v_hold integer;
  v_outcome text;
begin
  -- 1) idempotency on the Telegram charge id
  insert into public.payments (order_id, kind, telegram_payment_charge_id, provider_payment_charge_id,
                               currency, total_amount, invoice_payload, telegram_user_id, outcome, raw)
  values (null, 'charge', p_charge_id, p_provider_charge_id, p_currency, p_total, p_payload, p_tg_user, 'processing', coalesce(p_raw, '{}'))
  on conflict (telegram_payment_charge_id, kind) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    return 'duplicate_event';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    update public.payments set outcome = 'order_not_found' where id = v_payment_id;
    return 'order_not_found';
  end if;
  update public.payments set order_id = v_order.id where id = v_payment_id;

  select telegram_id into v_buyer_tg from public.profiles where id = v_order.buyer_id;

  if p_currency <> 'XTR' or p_total <> v_order.amount_stars or v_buyer_tg is distinct from p_tg_user then
    v_outcome := 'mismatch';
  elsif v_order.status = 'paid' then
    v_outcome := 'duplicate_order';
  elsif exists (select 1 from public.orders where product_id = v_order.product_id and buyer_id = v_order.buyer_id
                and status = 'paid' and id <> v_order.id) then
    v_outcome := 'already_owned';
  else
    v_outcome := 'paid';
  end if;

  update public.payments set outcome = v_outcome where id = v_payment_id;
  if v_outcome <> 'paid' then
    return v_outcome;   -- caller refunds the charge automatically
  end if;

  update public.orders set status = 'paid', paid_at = now() where id = v_order.id;

  update public.products
     set sales_count = sales_count + 1, revenue_stars = revenue_stars + v_order.amount_stars
   where id = v_order.product_id;

  select hold_days into v_hold from public.platform_settings where id = 1;

  if v_order.creator_amount_stars > 0 then
    insert into public.creator_earnings (creator_id, order_id, type, amount_stars, available_at)
    values (v_order.creator_id, v_order.id, 'sale', v_order.creator_amount_stars, now() + make_interval(days => v_hold));
  end if;
  if v_order.referrer_id is not null and v_order.referrer_amount_stars > 0 then
    insert into public.creator_earnings (creator_id, order_id, type, amount_stars, available_at)
    values (v_order.referrer_id, v_order.id, 'referral', v_order.referrer_amount_stars, now() + make_interval(days => v_hold));
  end if;

  return 'paid';
end $$;

-- Records a refund (after refundStarPayment succeeded, or when Telegram reports refunded_payment).
create or replace function public.record_refund(
  p_order_id uuid,
  p_charge_id text,
  p_total integer,
  p_admin uuid,
  p_reason text,
  p_raw jsonb
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_entry record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return 'order_not_found';
  end if;

  insert into public.payments (order_id, kind, telegram_payment_charge_id, currency, total_amount, outcome, raw)
  values (v_order.id, 'refund', p_charge_id, 'XTR', p_total, 'refunded', coalesce(p_raw, '{}'))
  on conflict (telegram_payment_charge_id, kind) do nothing;

  if v_order.status = 'refunded' then
    return 'already_refunded';
  end if;
  if v_order.status <> 'paid' then
    -- auto-refund of a charge that never granted access (duplicate / mismatch)
    return 'refund_recorded';
  end if;

  update public.orders set status = 'refunded', refunded_at = now(), refund_reason = p_reason where id = v_order.id;
  update public.products
     set sales_count = greatest(sales_count - 1, 0), revenue_stars = greatest(revenue_stars - v_order.amount_stars, 0)
   where id = v_order.product_id;

  -- reverse every positive ledger entry of this order, effective immediately
  for v_entry in
    select creator_id, sum(amount_stars) as amt from public.creator_earnings
     where order_id = v_order.id and type in ('sale', 'referral') group by creator_id
  loop
    insert into public.creator_earnings (creator_id, order_id, type, amount_stars, available_at, note)
    values (v_entry.creator_id, v_order.id, 'refund', -v_entry.amt, now(), p_reason)
    on conflict do nothing;
  end loop;

  if p_admin is not null then
    insert into public.admin_actions (admin_id, action, target_type, target_id, details)
    values (p_admin, 'order.refund', 'order', v_order.id::text, jsonb_build_object('reason', p_reason, 'stars', v_order.amount_stars));
  end if;
  return 'refunded';
end $$;

create or replace function public.creator_balance(p_creator uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pending',   coalesce(sum(amount_stars) filter (where available_at > now()), 0),
    'available', coalesce(sum(amount_stars) filter (where available_at <= now()), 0),
    'settled',   coalesce(-sum(amount_stars) filter (where type = 'settlement'), 0),
    'lifetime',  coalesce(sum(amount_stars) filter (where type in ('sale', 'referral', 'refund', 'adjustment')), 0)
  )
  from public.creator_earnings where creator_id = p_creator
$$;

-- Admin records an off-platform settlement; cannot exceed the available balance.
create or replace function public.record_settlement(
  p_creator uuid, p_amount integer, p_method text, p_reference text, p_note text, p_admin uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_available integer;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('settle:' || p_creator::text));
  select coalesce(sum(amount_stars), 0) into v_available
    from public.creator_earnings where creator_id = p_creator and available_at <= now();
  if p_amount <= 0 or p_amount > v_available then
    raise exception 'settlement_exceeds_available' using hint = v_available::text;
  end if;
  insert into public.creator_settlements (creator_id, amount_stars, method, reference, note, created_by)
  values (p_creator, p_amount, p_method, p_reference, p_note, p_admin) returning id into v_id;
  insert into public.creator_earnings (creator_id, settlement_id, type, amount_stars, available_at, note)
  values (p_creator, v_id, 'settlement', -p_amount, now(), p_method);
  insert into public.admin_actions (admin_id, action, target_type, target_id, details)
  values (p_admin, 'settlement.create', 'profile', p_creator::text,
          jsonb_build_object('settlement_id', v_id, 'stars', p_amount, 'method', p_method, 'reference', p_reference));
  return v_id;
end $$;

create or replace function public.increment_product_views(p_product_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.products set views_count = views_count + 1 where id = p_product_id;
$$;

create or replace function public.admin_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'users',          (select count(*) from public.profiles),
    'creators',       (select count(distinct creator_id) from public.products),
    'products',       (select count(*) from public.products where status = 'published'),
    'pending_review', (select count(*) from public.products where status = 'pending_review'),
    'orders_paid',    (select count(*) from public.orders where status = 'paid'),
    'orders_24h',     (select count(*) from public.orders where status = 'paid' and paid_at > now() - interval '24 hours'),
    'refunds',        (select count(*) from public.orders where status = 'refunded'),
    'gross_stars',    (select coalesce(sum(amount_stars), 0) from public.orders where status = 'paid'),
    'fees_stars',     (select coalesce(sum(platform_fee_stars - referrer_amount_stars), 0) from public.orders where status = 'paid'),
    'owed_stars',        (select coalesce(sum(amount_stars), 0) from public.creator_earnings),
    'settled_stars',  (select coalesce(-sum(amount_stars), 0) from public.creator_earnings where type = 'settlement'),
    'open_reports',   (select count(*) from public.reports where status in ('open', 'reviewing')),
    'payment_issues', (select count(*) from public.payments c where c.kind = 'charge' and c.outcome <> 'paid'
                        and not exists (select 1 from public.payments r where r.kind = 'refund'
                                        and r.telegram_payment_charge_id = c.telegram_payment_charge_id))
  )
$$;

-- functions are server-only
revoke all on function public.record_successful_payment(uuid, text, text, text, integer, text, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.record_refund(uuid, text, integer, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.record_settlement(uuid, integer, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.creator_balance(uuid) from public, anon, authenticated;
revoke all on function public.increment_product_views(uuid) from public, anon, authenticated;
revoke all on function public.admin_stats() from public, anon, authenticated;
grant execute on function public.record_successful_payment(uuid, text, text, text, integer, text, bigint, jsonb) to service_role;
grant execute on function public.record_refund(uuid, text, integer, uuid, text, jsonb) to service_role;
grant execute on function public.record_settlement(uuid, integer, text, text, text, uuid) to service_role;
grant execute on function public.creator_balance(uuid) to service_role;
grant execute on function public.increment_product_views(uuid) to service_role;
grant execute on function public.admin_stats() to service_role;

-- =============================================================================
-- Row Level Security
-- The browser never talks to Postgres directly: every request goes through the
-- Next.js server, which validates the Telegram session and uses the service
-- role. RLS below is defense in depth: anon gets nothing; `authenticated`
-- (only with a JWT carrying a profile_id claim) may read public catalog data
-- and its own rows. Ledger, payments and admin tables are never client-readable.
-- =============================================================================
do $$
declare t text;
begin
  foreach t in array array['profiles','creator_profiles','categories','products','bundle_items','product_files',
                           'product_images','orders','payments','creator_earnings','creator_settlements',
                           'download_logs','referrals','reports','admin_actions','platform_settings']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- public catalog (read-only)
grant select on public.categories, public.creator_profiles, public.product_images, public.bundle_items to authenticated;
grant select (id, creator_id, slug, title, description, category_id, price_stars, status, is_bundle, is_featured,
              is_demo, sales_count, views_count, published_at, created_at, updated_at)
  on public.products to authenticated;
grant select (id, product_id, original_name, extension, mime_type, size_bytes, scan_status, created_at)
  on public.product_files to authenticated;   -- never storage_path
grant select on public.orders, public.download_logs, public.referrals to authenticated;
grant select (id, telegram_id, username, first_name, last_name, photo_url, locale, role, created_at)
  on public.profiles to authenticated;

create policy categories_read on public.categories for select to authenticated using (is_active);
create policy creator_profiles_read on public.creator_profiles for select to authenticated using (true);
create policy products_read on public.products for select to authenticated
  using (status = 'published' or creator_id = public.current_profile_id());
create policy product_images_read on public.product_images for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and (p.status = 'published' or p.creator_id = public.current_profile_id())));
create policy product_files_read on public.product_files for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and (p.status = 'published' or p.creator_id = public.current_profile_id())));
create policy bundle_items_read on public.bundle_items for select to authenticated
  using (exists (select 1 from public.products p where p.id = bundle_id and p.status = 'published'));
create policy profiles_read_own on public.profiles for select to authenticated using (id = public.current_profile_id());
create policy orders_read_party on public.orders for select to authenticated
  using (buyer_id = public.current_profile_id() or creator_id = public.current_profile_id());
create policy download_logs_read_own on public.download_logs for select to authenticated using (user_id = public.current_profile_id());
create policy referrals_read_own on public.referrals for select to authenticated
  using (referrer_id = public.current_profile_id() or referred_id = public.current_profile_id());
-- payments, creator_earnings, creator_settlements, reports, admin_actions, platform_settings:
-- RLS on, no grants, no policies → server only.

-- =============================================================================
-- Storage buckets (Supabase Storage)
--   product-files  : PRIVATE. Paid files. Accessed only through short-lived signed URLs.
--   product-images : public thumbnails/covers only (never paid content). 5 MB, images only.
-- Size limits are also enforced per upload by the server (platform_settings.max_file_size_mb).
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-files', 'product-files', false, 52428800, null)   -- 50 MB (Supabase free-plan limit); raise on paid plans,
  ('product-images', 'product-images', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
