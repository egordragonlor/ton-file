-- Run ONLY if you previously applied the TON FILE v1 (TON payments) migration.
-- Drops v1 objects so the v2 migration can be applied cleanly. Deletes v1 data.
drop function if exists public.confirm_purchase_legs(uuid, jsonb);
drop function if exists public.increment_file_views(uuid);
drop function if exists public.admin_stats();
drop table if exists public.transactions, public.downloads, public.purchases, public.files,
  public.referrals, public.platform_settings, public.profiles cascade;
drop type if exists public.file_status, public.purchase_status, public.payment_leg;
