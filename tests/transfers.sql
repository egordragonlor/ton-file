-- Database tests for transfer payments (4.0). Run against a SCRATCH database
-- with all migrations applied:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/transfers.sql
-- Everything runs in a transaction and is rolled back.
begin;
update platform_settings set hold_days = 0;

insert into profiles(id, telegram_id, referral_code) values
 ('00000000-0000-0000-0000-0000000001f1', 9200000001, 't_creator');

-- paid transfer that requires approval; recipient has NO account
insert into deals(id, slug, freelancer_id, title, price_stars, status, require_approval)
values ('40000000-0000-0000-0000-000000000001', 'TransferSlug0001', '00000000-0000-0000-0000-0000000001f1', 'Cut', 500, 'in_review', true);
insert into deal_versions(id, deal_id, number, status) values
 ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 1, 'submitted');
insert into orders(id, buyer_id, deal_id, creator_id, amount_stars, commission_bps, platform_fee_stars, creator_amount_stars, expires_at)
values ('42000000-0000-0000-0000-000000000001', null, '40000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-0000000001f1', 500, 1000, 50, 450, now() + interval '1 hour');

-- free transfer
insert into deals(id, slug, freelancer_id, title, price_stars, status)
values ('40000000-0000-0000-0000-000000000002', 'TransferSlug0002', '00000000-0000-0000-0000-0000000001f1', 'Free', null, 'in_review');

do $$
declare r text; b jsonb;
begin
  -- price is optional; when set it must be positive
  begin
    update deals set price_stars = 0 where id = '40000000-0000-0000-0000-000000000002';
    raise exception 'zero price accepted';
  exception when check_violation then null;
  end;

  -- not approved yet → payment refused (and later auto-refunded by the app)
  r := record_successful_payment('42000000-0000-0000-0000-000000000001', 'T_early', null, 'XTR', 500, 'x', 9299999999, '{}');
  assert r = 'deal_not_payable', 'unapproved transfer must not be paid: ' || r;

  update deals set status = 'approved', approved_at = now() where id = '40000000-0000-0000-0000-000000000001';
  -- wrong amount
  r := record_successful_payment('42000000-0000-0000-0000-000000000001', 'T_amount', null, 'XTR', 499, 'x', 9299999999, '{}');
  assert r <> 'paid', 'wrong amount must not pay: ' || r;
  -- anyone holding the link may pay (no buyer profile)
  r := record_successful_payment('42000000-0000-0000-0000-000000000001', 'T_ok', null, 'XTR', 500, 'x', 9299999999, '{}');
  assert r = 'paid', 'link holder payment: ' || r;
  r := record_successful_payment('42000000-0000-0000-0000-000000000001', 'T_ok', null, 'XTR', 500, 'x', 9299999999, '{}');
  assert r = 'duplicate_event', 'replay: ' || r;

  assert (select status from deals where id = '40000000-0000-0000-0000-000000000001') = 'paid', 'transfer paid';
  assert exists (select 1 from deal_messages where deal_id = '40000000-0000-0000-0000-000000000001' and event = 'paid'), 'paid event';
  b := creator_balance('00000000-0000-0000-0000-0000000001f1');
  assert (b->>'available')::int = 450, 'creator share: ' || b::text;

  -- counters
  perform bump_transfer_counter('40000000-0000-0000-0000-000000000002', 'view');
  perform bump_transfer_counter('40000000-0000-0000-0000-000000000002', 'view');
  perform bump_transfer_counter('40000000-0000-0000-0000-000000000002', 'download');
  assert (select view_count from deals where id = '40000000-0000-0000-0000-000000000002') = 2, 'views';
  assert (select download_count from deals where id = '40000000-0000-0000-0000-000000000002') = 1, 'downloads';
  assert (select opened_at is not null and downloaded_at is not null from deals where id = '40000000-0000-0000-0000-000000000002'), 'first open/download stamped';

  -- timecoded comment from an anonymous recipient
  insert into deal_messages(deal_id, author_role, author_name, kind, body, timecode)
  values ('40000000-0000-0000-0000-000000000002', 'client', 'Anna', 'comment', 'logo too small', 12.5);

  raise notice 'ALL TRANSFER TESTS PASSED';
end $$;
rollback;
