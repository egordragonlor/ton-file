-- =============================================================================
-- TON FILE 4.0 — person-to-person transfers
--
-- A transfer is one private delivery from a creator to one recipient:
--   UPLOAD → LINK → PREVIEW → (comments / changes) → APPROVE → (PAY) → DOWNLOAD
-- It is stored in the existing `deals` tables (so the proven Stars payment
-- pipeline, ledger and payouts keep working) with these additions:
--   * access is by the secret link (+ optional password), NOT by a Telegram
--     account: recipients need no account and can open the link in any browser
--   * price is optional (free transfers), optional expiry, optional approval
--   * timecoded review comments, view/download tracking
--   * files can live in Cloudflare R2 (large files) or Supabase Storage
-- Additive and idempotent where possible. Apply after 20261210100000_deals.sql.
-- =============================================================================

alter type public.deal_status add value if not exists 'approved' after 'revision_requested';

-- price becomes optional (free transfers)
alter table public.deals alter column price_stars drop not null;
alter table public.deals drop constraint if exists deals_price_stars_check;
alter table public.deals add constraint deals_price_stars_check check (price_stars is null or price_stars between 1 and 100000);

alter table public.deals
  add column if not exists recipient_name          text check (recipient_name is null or char_length(recipient_name) <= 80),
  add column if not exists password_hash           text,
  add column if not exists link_expires_at         timestamptz,
  add column if not exists require_approval        boolean not null default false,
  add column if not exists download_before_payment boolean not null default false,
  add column if not exists opened_at               timestamptz,
  add column if not exists approved_at             timestamptz,
  add column if not exists downloaded_at           timestamptz,
  add column if not exists view_count              integer not null default 0,
  add column if not exists download_count          integer not null default 0;

-- review comments from people without an account, optionally at a video timecode
alter table public.deal_messages
  add column if not exists author_name text check (author_name is null or char_length(author_name) <= 60),
  add column if not exists timecode    numeric(10, 3) check (timecode is null or timecode >= 0);
alter table public.deal_messages drop constraint if exists deal_messages_kind_check;
alter table public.deal_messages add constraint deal_messages_kind_check check (kind in ('revision', 'reply', 'event', 'comment'));
create index if not exists deal_messages_file_idx on public.deal_messages(file_id, created_at) where file_id is not null;

-- where the original lives; R2 handles multi-GB files
alter table public.deal_files
  add column if not exists storage_provider text not null default 'supabase' check (storage_provider in ('supabase', 'r2')),
  add column if not exists upload_id        text,
  add column if not exists duration_seconds numeric(10, 3);

-- a transfer payment can come from someone without a TON FILE profile
alter table public.orders alter column buyer_id drop not null;

-- larger default file size (effective limit is lower when R2 isn't configured)
alter table public.platform_settings drop constraint if exists platform_settings_max_file_size_mb_check;
alter table public.platform_settings add constraint platform_settings_max_file_size_mb_check check (max_file_size_mb between 1 and 51200);
update public.platform_settings set max_file_size_mb = 10240 where id = 1 and max_file_size_mb <= 50;

-- =============================================================================
-- Payments: transfer orders are paid by whoever holds the link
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

  if v_order.buyer_id is not null then
    select telegram_id into v_buyer_tg from public.profiles where id = v_order.buyer_id;
  end if;
  if v_order.deal_id is not null then
    select * into v_deal from public.deals where id = v_order.deal_id for update;
  end if;

  if p_currency <> 'XTR' or p_total <> v_order.amount_stars
     or (v_order.buyer_id is not null and v_buyer_tg is distinct from p_tg_user) then
    v_outcome := 'mismatch';
  elsif v_order.status = 'paid' then
    v_outcome := 'duplicate_order';
  elsif v_order.product_id is not null and exists (
          select 1 from public.orders where product_id = v_order.product_id and buyer_id = v_order.buyer_id
           and status = 'paid' and id <> v_order.id) then
    v_outcome := 'already_owned';
  elsif v_order.deal_id is not null and (
          v_deal.status not in ('in_review', 'revision_requested', 'approved')
          or v_deal.price_stars is distinct from v_order.amount_stars
          or (v_deal.require_approval and v_deal.approved_at is null)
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
    update public.deals
       set status = 'paid', paid_at = now(), approved_at = coalesce(approved_at, now()), last_activity_at = now()
     where id = v_deal.id;
    update public.deal_versions set status = 'approved'
     where id = (select id from public.deal_versions where deal_id = v_deal.id and status in ('submitted', 'changes_requested', 'approved')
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

revoke all on function public.record_successful_payment(uuid, text, text, text, integer, text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.record_successful_payment(uuid, text, text, text, integer, text, bigint, jsonb) to service_role;

-- counters bumped atomically from the API
create or replace function public.bump_transfer_counter(p_deal uuid, p_field text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_field = 'view' then
    update public.deals set view_count = view_count + 1, opened_at = coalesce(opened_at, now()) where id = p_deal;
  elsif p_field = 'download' then
    update public.deals set download_count = download_count + 1, downloaded_at = coalesce(downloaded_at, now()) where id = p_deal;
  end if;
end $$;
revoke all on function public.bump_transfer_counter(uuid, text) from public, anon, authenticated;
grant execute on function public.bump_transfer_counter(uuid, text) to service_role;
