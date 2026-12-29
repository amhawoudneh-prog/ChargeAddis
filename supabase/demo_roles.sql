-- Demo-only role setup. Run after schema.sql, seed.sql, and creating the
-- corresponding accounts in Supabase Authentication -> Users.
-- Public sign-ups intentionally remain DRIVER; do not use this for production
-- role management.

update public.users
set role = 'ATTENDANT',
    assigned_station_id = '11111111-1111-4111-8111-111111111101'
where lower(email) = 'attendant@chargeaddis.et';

update public.users
set role = 'ADMIN',
    assigned_station_id = null
where lower(email) = 'admin@chargeaddis.et';
