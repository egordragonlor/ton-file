-- Database-level tests for the payment ledger. Run against a SCRATCH database
-- that has the migration applied (e.g. a Supabase branch or local Postgres):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/payments.sql
-- Everything runs in a transaction and is rolled back.
begin;
update platform_settings set hold_days = 21;

insert into profiles(id, telegram_id, referral_code) values
 ('00000000-0000-0000-0000-0000000000c1', 9000000001, 't_creator'),
 ('00000000-0000-0000-0000-0000000000b1', 9000000002, 't_buyer'),
 ('00000000-0000-0000-0000-0000000000a1', 9000000003, 't_ref');
update profiles set referred_by = '00000000-0000-0000-0000-0000000000a1' where id = '00000000-0000-0000-0000-0000000000c1';
insert into products(id, creator_id, slug, title, price_stars, status)
 values ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', 'TestSlug01', 'Test', 500, 'published');
insert into orders(id, buyer_id, product_id, creator_id, referrer_id, amount_stars, commission_bps, platform_fee_stars, referrer_amount_stars, creator_amount_stars, expires_at)
 values ('20000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000f1',
         '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 500, 1000, 50, 10, 450, now() + interval '1 hour');

do $$
declare r text; b jsonb;
begin
  r := record_successful_payment('20000000-0000-0000-0000-0000000000e1', 'T_wrong', null, 'XTR', 499, 'x', 9000000002, '{}');
  assert r = 'mismatch', 'amount mismatch must not grant access: ' || r;
  r := record_successful_payment('20000000-0000-0000-0000-0000000000e1', 'T_user', null, 'XTR', 500, 'x', 1, '{}');
  assert r = 'mismatch', 'foreign payer must not grant access: ' || r;
  r := record_successful_payment('20000000-0000-0000-0000-0000000000e1', 'T_ok', null, 'XTR', 500, 'x', 9000000002, '{}');
  assert r = 'paid', 'valid payment: ' || r;
  r := record_successful_payment('20000000-0000-0000-0000-0000000000e1', 'T_ok', null, 'XTR', 500, 'x', 9000000002, '{}');
  assert r = 'duplicate_event', 'replayed update must be ignored: ' || r;
  r := record_successful_payment('20000000-0000-0000-0000-0000000000e1', 'T_second', null, 'XTR', 500, 'x', 9000000002, '{}');
  assert r = 'duplicate_order', 'second charge must be flagged for refund: ' || r;
  assert (select sales_count from products where id = '10000000-0000-0000-0000-0000000000f1') = 1, 'sales counted once';

  b := creator_balance('00000000-0000-0000-0000-0000000000c1');
  assert (b->>'pending')::int = 450 and (b->>'available')::int = 0, 'creator share is on hold: ' || b::text;
  assert (creator_balance('00000000-0000-0000-0000-0000000000a1')->>'pending')::int = 10, 'referrer share recorded';

  update creator_earnings set available_at = now() - interval '1 minute';
  begin
    perform record_settlement('00000000-0000-0000-0000-0000000000c1', 451, 'x', null, null, '00000000-0000-0000-0000-0000000000a1');
    assert false, 'over-settlement must fail';
  exception when others then
    assert sqlerrm = 'settlement_exceeds_available', sqlerrm;
  end;
  perform record_settlement('00000000-0000-0000-0000-0000000000c1', 400, 'TON transfer', 'ref', null, '00000000-0000-0000-0000-0000000000a1');
  b := creator_balance('00000000-0000-0000-0000-0000000000c1');
  assert (b->>'available')::int = 50 and (b->>'settled')::int = 400, 'after settlement: ' || b::text;

  r := record_refund('20000000-0000-0000-0000-0000000000e1', 'T_ok', 500, null, 'test', '{}');
  assert r = 'refunded', r;
  r := record_refund('20000000-0000-0000-0000-0000000000e1', 'T_ok', 500, null, 'test', '{}');
  assert r = 'already_refunded', r;
  assert (select status from orders where id = '20000000-0000-0000-0000-0000000000e1') = 'refunded', 'order refunded';
  assert (creator_balance('00000000-0000-0000-0000-0000000000a1')->>'lifetime')::int = 0, 'referral reversed';
  raise notice 'ALL PAYMENT LEDGER TESTS PASSED';
end $$;

rollback;
