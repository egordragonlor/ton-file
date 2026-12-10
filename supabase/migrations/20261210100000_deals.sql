-- =============================================================================
-- TON FILE 3.0 — freelance deals
--
-- A deal is a private, link-based workspace between ONE freelancer and ONE
-- client:  draft → in_review ⇄ revision_requested → paid → closed
--
--   * The freelancer uploads versions (v1, v2 …). Files live in the PRIVATE
--     bucket; the client only ever sees watermarked previews until payment.
--   * The client requests revisions (optionally per file) or approves & pays.
--   * Payment reuses the existing Stars pipeline: an `orders` row with
--     deal_id instead of product_id, the same idempotent
--     record_successful_payment(), the same earnings ledger and hold.
--   * Freelancers connect a TON wallet and request payouts; staff settle them
--     with the existing record_settlement() (method "TON").
-- Apply after 20261209100000_tonfile_v2.sql.
-- =============================================================================

create type public.deal_status as enum ('draft', 'in_review', 'revision_requested', 'paid', 'closed', 'cancelled');
create type public.deal_version_status as enum ('draft', 'submitted', 'changes_requested', 'approved', 'superseded');
create type public.payout_status as enum ('requested', 'paid', 'rejected', 'cancelled');

-- ---------------------------------------------------------------------------
-- deals
-- ---------------------------------------------------------------------------
create table public.deals (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique check (slug ~ '^[A-Za-z0-9]{12,24}$'),   -- unguessable link token
  freelancer_id        uuid not null references public.profiles(id) on delete restrict,
  client_id            uuid references public.profiles(id) on delete restrict,       -- bound when the client first opens the link
  client_username      text check (client_username is null or client_username ~ '^[A-Za-z0-9_]{4,32}$'),
  title                text not null check (char_length(title) between 1 and 100),
  description          text check (description is null or char_length(description) <= 4000),
  category_id          uuid references public.categories(id) on delete set null,
  price_stars          integer not null check (price_stars between 1 and 100000),
  price_input_amount   numeric(14, 4),
  price_input_currency text not null default 'XTR' check (price_input_currency in ('XTR', 'USD', 'TON')),
  revisions_included   integer not null default 2 check (revisions_included between 0 and 20),
  revisions_used       integer not null default 0 check (revisions_used >= 0),
  status               public.deal_status not null default 'draft',
  submitted_at         timestamptz,
  paid_at              timestamptz,
  closed_at            timestamptz,
  last_activity_at     timestamptz not null default now(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint deals_client_not_freelancer check (client_id is null or client_id <> freelancer_id)
);
create index deals_freelancer_idx on public.deals(freelancer_id, last_activity_at desc);
create index deals_client_idx on public.deals(client_id, last_activity_at desc) where client_id is not null;
create trigger deals_updated_at before update on public.deals for each row execute function public.set_updated_at();

create table public.deal_versions (
  id            uuid primary key default gen_random_uuid(),
  deal_id       uuid not null references public.deals(id) on delete cascade,
  number        integer not null check (number >= 1),
  note          text check (note is null or char_length(note) <= 2000),
  status        public.deal_version_status not null default 'draft',
  submitted_at  timestamptz,
  created_at    timestamptz not null default now(),
  unique (deal_id, number)
);
-- at most one unsent draft per deal
create unique index deal_versions_one_draft on public.deal_versions(deal_id) where status = 'draft';

create table public.deal_files (
  id                uuid primary key default gen_random_uuid(),
  deal_id           uuid not null references public.deals(id) on delete cascade,
  version_id        uuid not null references public.deal_versions(id) on delete cascade,
  storage_path      text not null unique,             -- original (private bucket)
  preview_path      text unique,                      -- watermarked preview (private bucket)
  preview_kind      text not null default 'none' check (preview_kind in ('none', 'image', 'video')),
  original_name     text not null,
  extension         text not null,
  mime_type         text not null,
  size_bytes        bigint not null check (size_bytes > 0),
  width             integer,
  height            integer,
  scan_status       public.scan_status not null default 'pending',
  scan_note         text,
  uploaded_at       timestamptz,
  created_at        timestamptz not null default now()
);
create index deal_files_version_idx on public.deal_files(version_id, created_at);
create index deal_files_deal_idx on public.deal_files(deal_id);

-- Conversation-like timeline: revision requests, replies and lifecycle events.
create table public.deal_messages (
  id           uuid primary key default gen_random_uuid(),
  deal_id      uuid not null references public.deals(id) on delete cascade,
  version_id   uuid references public.deal_versions(id) on delete set null,
  file_id      uuid references public.deal_files(id) on delete set null,
  author_id    uuid references public.profiles(id) on delete set null,
  author_role  text not null check (author_role in ('client', 'freelancer', 'system')),
  kind         text not null check (kind in ('revision', 'reply', 'event')),
  event        text,     -- created | submitted | revision | approved | paid | closed | cancelled | refunded
  round        integer,
  body         text check (body is null or char_length(body) <= 2000),
  created_at   timestamptz not null default now()
);
create index deal_messages_deal_idx on public.deal_messages(deal_id, created_at);

-- ---------------------------------------------------------------------------
-- orders: a payment is for a product OR for a deal
-- ---------------------------------------------------------------------------
alter table public.orders alter column product_id drop not null;
alter table public.orders add column deal_id uuid references public.deals(id) on delete restrict;
alter table public.orders add constraint orders_one_target check ((product_id is null) <> (deal_id is null));
create index orders_deal_idx on public.orders(deal_id, status) where deal_id is not null;
create unique index orders_one_paid_per_deal on public.orders(deal_id) where status = 'paid' and deal_id is not null;

-- ---------------------------------------------------------------------------
-- TON payouts
-- ---------------------------------------------------------------------------
create table public.payout_wallets (
  profile_id    uuid primary key references public.profiles(id) on delete cascade,
  address       text not null check (char_length(address) between 48 and 70),
  source        text not null default 'manual' check (source in ('tonconnect', 'manual')),
  wallet_app    text,
  connected_at  timestamptz not null default now()
);

create table public.payout_requests (
  id              uuid primary key default gen_random_uuid(),
  creator_id      uuid not null references public.profiles(id) on delete restrict,
  amount_stars    integer not null check (amount_stars > 0),
  ton_address     text not null,
  status          public.payout_status not null default 'requested',
  settlement_id   uuid references public.creator_settlements(id) on delete restrict,
  note            text check (note is null or char_length(note) <= 1000),
  processed_by    uuid references public.profiles(id) on delete set null,
  processed_at    timestamptz,
  created_at      timestamptz not null default now()
);
create index payout_requests_creator_idx on public.payout_requests(creator_id, created_at desc);
create index payout_requests_open_idx on public.payout_requests(status, created_at) where status = 'requested';
create unique index payout_requests_one_open on public.payout_requests(creator_id) where status = 'requested';

-- conversion helpers for showing Stars in real money (editable in admin settings)
alter table public.platform_settings add column star_usd_rate numeric(10, 6) not null default 0.013 check (star_usd_rate > 0);
alter table public.platform_settings add column ton_usd_fallback numeric(12, 4) not null default 3.0 check (ton_usd_fallback > 0);
alter table public.platform_settings add column min_payout_stars integer not null default 1000 check (min_payout_stars >= 1);

-- =============================================================================
-- Payment processing — product orders unchanged, deal orders added
-- =============================================================================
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
  v_deal public.deals%rowtype;
  v_payment_id uuid;
  v_buyer_tg bigint;
  v_hold integer;
  v_outcome text;
begin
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
  if v_order.deal_id is not null then
    select * into v_deal from public.deals where id = v_order.deal_id for update;
  end if;

  if p_currency <> 'XTR' or p_total <> v_order.amount_stars or v_buyer_tg is distinct from p_tg_user then
    v_outcome := 'mismatch';
  elsif v_order.status = 'paid' then
    v_outcome := 'duplicate_order';
  elsif v_order.product_id is not null and exists (
          select 1 from public.orders where product_id = v_order.product_id and buyer_id = v_order.buyer_id
           and status = 'paid' and id <> v_order.id) then
    v_outcome := 'already_owned';
  elsif v_order.deal_id is not null and (
          v_deal.status not in ('in_review', 'revision_requested')
          or v_deal.client_id is distinct from v_order.buyer_id
          or exists (select 1 from public.orders where deal_id = v_order.deal_id and status = 'paid' and id <> v_order.id)) then
    v_outcome := 'deal_not_payable';
  else
    v_outcome := 'paid';
  end if;

  update public.payments set outcome = v_outcome where id = v_payment_id;
  if v_outcome <> 'paid' then
    return v_outcome;   -- caller refunds the charge automatically
  end if;

  update public.orders set status = 'paid', paid_at = now() where id = v_order.id;

  if v_order.product_id is not null then
    update public.products
       set sales_count = sales_count + 1, revenue_stars = revenue_stars + v_order.amount_stars
     where id = v_order.product_id;
  else
    update public.deals set status = 'paid', paid_at = now(), last_activity_at = now() where id = v_deal.id;
    update public.deal_versions set status = 'approved'
     where id = (select id from public.deal_versions where deal_id = v_deal.id and status in ('submitted', 'changes_requested')
                 order by number desc limit 1);
    insert into public.deal_messages (deal_id, author_id, author_role, kind, event, body)
    values (v_deal.id, v_order.buyer_id, 'client', 'event', 'paid', v_order.amount_stars::text);
  end if;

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
    return 'refund_recorded';
  end if;

  update public.orders set status = 'refunded', refunded_at = now(), refund_reason = p_reason where id = v_order.id;
  if v_order.product_id is not null then
    update public.products
       set sales_count = greatest(sales_count - 1, 0), revenue_stars = greatest(revenue_stars - v_order.amount_stars, 0)
     where id = v_order.product_id;
  else
    -- a refunded deal is cancelled: originals are locked again
    update public.deals set status = 'cancelled', last_activity_at = now() where id = v_order.deal_id;
    insert into public.deal_messages (deal_id, author_role, kind, event, body)
    values (v_order.deal_id, 'system', 'event', 'refunded', p_reason);
  end if;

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

-- Freelancer asks for a TON payout. Cannot exceed what is available minus other open requests.
create or replace function public.request_payout(p_creator uuid, p_amount integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_available integer;
  v_min integer;
  v_wallet text;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('settle:' || p_creator::text));
  select address into v_wallet from public.payout_wallets where profile_id = p_creator;
  if v_wallet is null then
    raise exception 'wallet_not_connected';
  end if;
  select min_payout_stars into v_min from public.platform_settings where id = 1;
  select coalesce(sum(amount_stars), 0) into v_available
    from public.creator_earnings where creator_id = p_creator and available_at <= now();
  if p_amount < v_min then
    raise exception 'payout_below_minimum' using hint = v_min::text;
  end if;
  if p_amount > v_available then
    raise exception 'payout_exceeds_available' using hint = v_available::text;
  end if;
  insert into public.payout_requests (creator_id, amount_stars, ton_address)
  values (p_creator, p_amount, v_wallet) returning id into v_id;
  return v_id;
end $$;

-- Staff marks a payout request as paid: books the settlement in the ledger atomically.
create or replace function public.complete_payout(p_request uuid, p_reference text, p_admin uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_req public.payout_requests%rowtype;
  v_settlement uuid;
begin
  select * into v_req from public.payout_requests where id = p_request for update;
  if not found or v_req.status <> 'requested' then
    raise exception 'payout_not_open';
  end if;
  v_settlement := public.record_settlement(v_req.creator_id, v_req.amount_stars, 'TON', p_reference,
                                           'payout to ' || v_req.ton_address, p_admin);
  update public.payout_requests
     set status = 'paid', settlement_id = v_settlement, processed_by = p_admin, processed_at = now()
   where id = v_req.id;
  return v_settlement;
end $$;

revoke all on function public.request_payout(uuid, integer) from public, anon, authenticated;
revoke all on function public.complete_payout(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.request_payout(uuid, integer) to service_role;
grant execute on function public.complete_payout(uuid, text, uuid) to service_role;
revoke all on function public.record_successful_payment(uuid, text, text, text, integer, text, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.record_refund(uuid, text, integer, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_successful_payment(uuid, text, text, text, integer, text, bigint, jsonb) to service_role;
grant execute on function public.record_refund(uuid, text, integer, uuid, text, jsonb) to service_role;

-- =============================================================================
-- RLS: deal data is server-only (the app talks to Postgres with the service
-- role after validating the Telegram session). Parties may read their own deals.
-- =============================================================================
do $$
declare t text;
begin
  foreach t in array array['deals', 'deal_versions', 'deal_files', 'deal_messages', 'payout_wallets', 'payout_requests']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.deals, public.deal_versions, public.deal_messages to authenticated;
grant select (id, deal_id, version_id, preview_kind, original_name, extension, mime_type, size_bytes, width, height, scan_status, uploaded_at, created_at)
  on public.deal_files to authenticated;   -- never storage paths
create policy deals_read_party on public.deals for select to authenticated
  using (freelancer_id = public.current_profile_id() or client_id = public.current_profile_id());
create policy deal_versions_read_party on public.deal_versions for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id
                 and (d.freelancer_id = public.current_profile_id() or d.client_id = public.current_profile_id())));
create policy deal_files_read_party on public.deal_files for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id
                 and (d.freelancer_id = public.current_profile_id() or d.client_id = public.current_profile_id())));
create policy deal_messages_read_party on public.deal_messages for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id
                 and (d.freelancer_id = public.current_profile_id() or d.client_id = public.current_profile_id())));
