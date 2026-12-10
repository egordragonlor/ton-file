-- Database tests for deal payments and TON payouts. Run against a SCRATCH
-- database with both migrations applied:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/deals.sql
-- Everything runs in a transaction and is rolled back.
begin;
update platform_settings set hold_days = 0, min_payout_stars = 100;

insert into profiles(id, telegram_id, referral_code) values
 ('00000000-0000-0000-0000-0000000000f1', 9100000001, 'd_free'),
 ('00000000-0000-0000-0000-0000000000c1', 9100000002, 'd_client'),
 ('00000000-0000-0000-0000-0000000000e1', 9100000003, 'd_other');

insert into deals(id, slug, freelancer_id, client_id, title, price_stars, status)
values ('30000000-0000-0000-0000-000000000001', 'DealSlugTest01', '00000000-0000-0000-0000-0000000000f1',
        '00000000-0000-0000-0000-0000000000c1', 'Logo', 1000, 'draft');
insert into deal_versions(id, deal_id, number, status) values
 ('31000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 1, 'submitted');

insert into orders(id, buyer_id, deal_id, creator_id, amount_stars, commission_bps, platform_fee_stars, creator_amount_stars, expires_at)
values ('32000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-0000000000f1', 1000, 1000, 100, 900, now() + interval '1 hour');

do $$
declare r text; b jsonb; ok boolean;
begin
  -- an order must target exactly one of product / deal
  begin
    insert into orders(buyer_id, creator_id, amount_stars, commission_bps, platform_fee_stars, creator_amount_stars, expires_at)
    values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f1', 1, 0, 0, 1, now());
    raise exception 'order without target was accepted';
  exception when check_violation then null;
  end;

  -- a draft deal can't be paid (nothing was delivered)
  r := record_successful_payment('32000000-0000-0000-0000-000000000001', 'D_draft', null, 'XTR', 1000, 'x', 9100000002, '{}');
  assert r = 'deal_not_payable', 'draft deal must not be paid: ' || r;

  update deals set status = 'in_review' where id = '30000000-0000-0000-0000-000000000001';
  r := record_successful_payment('32000000-0000-0000-0000-000000000001', 'D_foreign', null, 'XTR', 1000, 'x', 9100000003, '{}');
  assert r = 'mismatch', 'foreign payer: ' || r;
  r := record_successful_payment('32000000-0000-0000-0000-000000000001', 'D_ok', null, 'XTR', 1000, 'x', 9100000002, '{}');
  assert r = 'paid', 'valid deal payment: ' || r;
  r := record_successful_payment('32000000-0000-0000-0000-000000000001', 'D_ok', null, 'XTR', 1000, 'x', 9100000002, '{}');
  assert r = 'duplicate_event', 'replay: ' || r;

  assert (select status from deals where id = '30000000-0000-0000-0000-000000000001') = 'paid', 'deal must be paid';
  assert (select status from deal_versions where id = '31000000-0000-0000-0000-000000000001') = 'approved', 'version approved';
  assert exists (select 1 from deal_messages where deal_id = '30000000-0000-0000-0000-000000000001' and event = 'paid'), 'paid event';
  b := creator_balance('00000000-0000-0000-0000-0000000000f1');
  assert (b->>'available')::int = 900, 'freelancer share available: ' || b::text;

  -- a second order for an already paid deal is refused
  insert into orders(id, buyer_id, deal_id, creator_id, amount_stars, commission_bps, platform_fee_stars, creator_amount_stars, expires_at)
  values ('32000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-000000000001',
          '00000000-0000-0000-0000-0000000000f1', 1000, 1000, 100, 900, now() + interval '1 hour');
  r := record_successful_payment('32000000-0000-0000-0000-000000000002', 'D_second', null, 'XTR', 1000, 'x', 9100000002, '{}');
  assert r = 'deal_not_payable', 'double pay: ' || r;

  -- payouts need a wallet, respect the minimum and the available balance
  ok := false;
  begin perform request_payout('00000000-0000-0000-0000-0000000000f1', 500);
  exception when others then ok := sqlerrm = 'wallet_not_connected'; end;
  assert ok, 'payout without wallet must fail';

  insert into payout_wallets(profile_id, address) values ('00000000-0000-0000-0000-0000000000f1', 'UQ' || repeat('A', 46));
  ok := false;
  begin perform request_payout('00000000-0000-0000-0000-0000000000f1', 50);
  exception when others then ok := sqlerrm = 'payout_below_minimum'; end;
  assert ok, 'payout below minimum must fail';
  ok := false;
  begin perform request_payout('00000000-0000-0000-0000-0000000000f1', 901);
  exception when others then ok := sqlerrm = 'payout_exceeds_available'; end;
  assert ok, 'payout above balance must fail';

  perform request_payout('00000000-0000-0000-0000-0000000000f1', 600);
  ok := false;
  begin perform request_payout('00000000-0000-0000-0000-0000000000f1', 100);
  exception when unique_violation then ok := true; end;
  assert ok, 'only one open payout request';

  insert into profiles(id, telegram_id, referral_code, role) values ('00000000-0000-0000-0000-0000000000ad', 9100000009, 'd_admin', 'admin');
  perform complete_payout((select id from payout_requests where creator_id = '00000000-0000-0000-0000-0000000000f1'), 'tx-hash', '00000000-0000-0000-0000-0000000000ad');
  b := creator_balance('00000000-0000-0000-0000-0000000000f1');
  assert (b->>'available')::int = 300 and (b->>'settled')::int = 600, 'payout booked: ' || b::text;

  -- refund cancels the deal and reverses the freelancer share
  r := record_refund('32000000-0000-0000-0000-000000000001', 'D_ok', 1000, null, 'test', '{}');
  assert r = 'refunded', 'refund: ' || r;
  assert (select status from deals where id = '30000000-0000-0000-0000-000000000001') = 'cancelled', 'refunded deal cancelled';

  raise notice 'ALL DEAL TESTS PASSED';
end $$;
rollback;
