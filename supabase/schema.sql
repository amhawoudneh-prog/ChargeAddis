-- ============================================================================
-- ChargeAddis — EV Charging Station Availability & CPMS Schema (PostgreSQL 16+)
-- Aligned with Group 4 SRS & SDS (3NF, OCPP-Ready, Telebirr-Only Async Billing)
-- Run this once in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- Extensions
create extension if not exists pgcrypto;

-- Non-exposed schema for privileged helper functions (per Supabase security guidelines)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Domain Enums
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('DRIVER', 'ATTENDANT', 'ADMIN');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.connector_type as enum ('CCS2', 'GB/T', 'Type 2', 'CHAdeMO');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.control_mode as enum ('MANUAL', 'OCPP_1_6J', 'OCPP_2_0_1');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.charge_point_status as enum ('AVAILABLE', 'HELD', 'OCCUPIED', 'OUT_OF_SERVICE');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.queue_status as enum ('WAITING', 'NOTIFIED', 'FULFILLED', 'CANCELLED', 'REMOVED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.session_status as enum ('ACTIVE', 'COMPLETED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('UNPAID', 'FLAGGED_UNPAID', 'PAID');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- 2. Normalized 3NF Tables
-- ----------------------------------------------------------------------------

-- 2.1 Stations (Multi-Station Support)
create table if not exists public.stations (
  id uuid primary key default gen_random_uuid(),
  google_place_id text unique,
  name text not null,
  city text not null default 'Addis Ababa',
  location_address text not null,
  latitude numeric(9,6) not null,
  longitude numeric(9,6) not null,
  operator_name text not null default 'EV Charge Network',
  open_time time not null default '06:00',
  close_time time not null default '23:00',
  tariff_per_kwh numeric(10,2) not null default 12.00 check (tariff_per_kwh > 0),
  service_fee_etb numeric(10,2) not null default 0.00 check (service_fee_etb >= 0),
  telebirr_merchant_code text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2.2 Users (Profile linked 1:1 with Supabase auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text unique not null,
  phone_number text unique,
  role public.user_role not null default 'DRIVER',
  vehicle_model text,
  battery_capacity_kwh numeric(6,2) check (battery_capacity_kwh is null or battery_capacity_kwh > 0),
  preferred_connector public.connector_type,
  assigned_station_id uuid references public.stations(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2.3 Charge Points (OCPP-Ready, Phase 1 Default = MANUAL)
create table if not exists public.charge_points (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  charger_code text not null,
  connector_type public.connector_type not null,
  power_rating_kw numeric(6,2) not null check (power_rating_kw > 0),
  control_mode public.control_mode not null default 'MANUAL',
  ocpp_identity_key text unique,
  firmware_version text,
  last_heartbeat_at timestamptz,
  status public.charge_point_status not null default 'AVAILABLE',
  expected_finish_at timestamptz,
  active_driver_id uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint uq_station_charger_code unique (station_id, charger_code)
);

-- 2.4 Queue Entries (Strict FIFO + 10-Min Grace + 2-Strike No-Show Rule)
create table if not exists public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  driver_id uuid not null references public.users(id) on delete cascade,
  assigned_charger_id uuid references public.charge_points(id) on delete set null,
  connector_type public.connector_type not null,
  joined_at timestamptz not null default now(),
  effective_timestamp timestamptz not null default now(),
  no_show_count smallint not null default 0 check (no_show_count between 0 and 2),
  status public.queue_status not null default 'WAITING',
  notified_at timestamptz,
  grace_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 2.5 Charging Sessions / Charge Detail Records (CDR)
create table if not exists public.charging_sessions (
  id uuid primary key default gen_random_uuid(),
  cdr_number bigint generated by default as identity unique,
  station_id uuid not null references public.stations(id) on delete restrict,
  charger_id uuid not null references public.charge_points(id) on delete restrict,
  driver_id uuid references public.users(id) on delete set null,
  driver_phone_snapshot text,
  attendant_id uuid references public.users(id) on delete set null,
  queue_id uuid references public.queue_entries(id) on delete set null,
  ocpp_transaction_id bigint,
  start_time timestamptz not null default now(),
  end_time timestamptz,
  raw_meter_kwh numeric(10,2) check (raw_meter_kwh is null or raw_meter_kwh >= 0),
  verified_kwh numeric(10,2) check (verified_kwh is null or verified_kwh >= 0),
  meter_override boolean not null default false,
  dispute_notes text,
  status public.session_status not null default 'ACTIVE',
  created_at timestamptz not null default now()
);

-- 2.6 Payment Records (Telebirr ONLY — Decoupled Async Reconciliation)
create table if not exists public.payment_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.charging_sessions(id) on delete cascade,
  tariff_applied numeric(10,2) not null check (tariff_applied >= 0),
  total_amount_etb numeric(12,2) not null check (total_amount_etb >= 0),
  payment_method text not null default 'TELEBIRR' check (payment_method = 'TELEBIRR'),
  payment_status public.payment_status not null default 'UNPAID',
  telebirr_tx_ref text unique,
  telebirr_phone text,
  confirmed_by uuid references public.users(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2.7 Notifications (Real-time turn alerts, vacancy alerts, payment updates)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  role_target public.user_role,
  title text not null,
  message text not null,
  type text not null default 'system' check (type in ('turn_ready', 'slot_vacant', 'payment', 'no_show', 'system')),
  station_id uuid references public.stations(id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. SRS / SDS Performance & Integrity Indexes
-- ----------------------------------------------------------------------------

-- Guarantees at storage level that no driver holds duplicate active queue slots (FR-03)
create unique index if not exists idx_unique_active_driver_queue
  on public.queue_entries (driver_id)
  where status in ('WAITING', 'NOTIFIED');

-- Sub-millisecond FIFO lookup per station & connector (FR-03, NFR-01)
create index if not exists idx_fifo_queue_order
  on public.queue_entries (station_id, connector_type, effective_timestamp asc)
  where status = 'WAITING';

-- Fast attendant reconciliation queries for unpaid/flagged Telebirr bills (FR-11)
create index if not exists idx_flagged_payments
  on public.payment_records (payment_status)
  where payment_status in ('UNPAID', 'FLAGGED_UNPAID');

-- Foreign key & query support indexes
create index if not exists idx_charge_points_station on public.charge_points (station_id);
create index if not exists idx_users_assigned_station on public.users (assigned_station_id);
create index if not exists idx_queue_station_status on public.queue_entries (station_id, status);
create index if not exists idx_sessions_station_start on public.charging_sessions (station_id, start_time desc);
create index if not exists idx_sessions_driver on public.charging_sessions (driver_id);
create index if not exists idx_sessions_charger_active on public.charging_sessions (charger_id) where status = 'ACTIVE';
create index if not exists idx_notifications_user_created on public.notifications (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. Privileged Helper Functions (in private schema, never exposed to API)
-- ----------------------------------------------------------------------------

create or replace function private.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select u.role from public.users u where u.id = (select auth.uid());
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.users u
    where u.id = (select auth.uid())
      and u.role = 'ADMIN'
  );
$$;

create or replace function private.is_attendant_for_station(p_station_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.users u
    where u.id = (select auth.uid())
      and u.role = 'ATTENDANT'
      and u.assigned_station_id = p_station_id
  );
$$;

create or replace function private.can_view_station_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users station_attendant
    where station_attendant.id = (select auth.uid())
      and station_attendant.role = 'ATTENDANT'
      and station_attendant.assigned_station_id is not null
      and (
        exists (
          select 1 from public.queue_entries q
          where q.station_id = station_attendant.assigned_station_id
            and q.driver_id = p_user_id
        )
        or exists (
          select 1 from public.charging_sessions s
          where s.station_id = station_attendant.assigned_station_id
            and s.driver_id = p_user_id
        )
        or exists (
          select 1 from public.charge_points cp
          where cp.station_id = station_attendant.assigned_station_id
            and cp.active_driver_id = p_user_id
        )
      )
  );
$$;

-- Trigger: auto-create profile row on auth.users signup (ALWAYS defaults to DRIVER)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_connector public.connector_type := null;
  v_battery numeric(6,2) := null;
begin
  begin
    if new.raw_user_meta_data->>'preferred_connector' is not null then
      v_connector := (new.raw_user_meta_data->>'preferred_connector')::public.connector_type;
    end if;
  exception when others then
    v_connector := null;
  end;

  begin
    if new.raw_user_meta_data->>'battery_capacity_kwh' is not null then
      v_battery := (new.raw_user_meta_data->>'battery_capacity_kwh')::numeric(6,2);
    end if;
  exception when others then
    v_battery := null;
  end;

  insert into public.users (
    id, full_name, email, phone_number, role,
    vehicle_model, battery_capacity_kwh, preferred_connector
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    nullif(trim(new.raw_user_meta_data->>'phone_number'), ''),
    'DRIVER', -- Never trust client metadata for role assignment!
    nullif(trim(new.raw_user_meta_data->>'vehicle_model'), ''),
    v_battery,
    v_connector
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ----------------------------------------------------------------------------
-- 5. Grants & Row Level Security (RLS)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.current_user_role() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_attendant_for_station(uuid) to authenticated;
grant execute on function private.can_view_station_user(uuid) to authenticated;

revoke all privileges on table
  public.stations, public.charge_points, public.users, public.queue_entries,
  public.charging_sessions, public.payment_records, public.notifications
from public, anon, authenticated;

grant select on public.stations, public.charge_points to anon, authenticated;
grant insert, update, delete on public.stations to authenticated;
grant insert on public.charge_points to authenticated;
grant select on public.users to authenticated;
grant update (full_name, phone_number, vehicle_model, battery_capacity_kwh, preferred_connector)
  on public.users to authenticated;
grant select on public.queue_entries, public.charging_sessions, public.payment_records to authenticated;
grant select on public.notifications to authenticated;
grant update (read) on public.notifications to authenticated;

alter table public.users enable row level security;
alter table public.stations enable row level security;
alter table public.charge_points enable row level security;
alter table public.queue_entries enable row level security;
alter table public.charging_sessions enable row level security;
alter table public.payment_records enable row level security;
alter table public.notifications enable row level security;

-- users policies
drop policy if exists "users_select_own_or_staff" on public.users;
drop policy if exists "users_select_own_admin_or_station" on public.users;
create policy "users_select_own_admin_or_station" on public.users
  for select to authenticated
  using (
    (select auth.uid()) = id
    or (select private.is_admin())
    or (select private.can_view_station_user(id))
  );

drop policy if exists "users_update_own_profile" on public.users;
create policy "users_update_own_profile" on public.users
  for update to authenticated
  using ((select auth.uid()) = id or (select private.is_admin()))
  with check (
    (
      (select private.is_admin())
      and (role <> 'ATTENDANT' or assigned_station_id is not null)
    )
    or ((select auth.uid()) = id and role = (select private.current_user_role()))
  );

-- stations policies
drop policy if exists "stations_public_read" on public.stations;
create policy "stations_public_read" on public.stations
  for select to anon, authenticated
  using (true);

drop policy if exists "stations_admin_insert" on public.stations;
create policy "stations_admin_insert" on public.stations
  for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists "stations_admin_update" on public.stations;
create policy "stations_admin_update" on public.stations
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "stations_admin_delete" on public.stations;
create policy "stations_admin_delete" on public.stations
  for delete to authenticated
  using ((select private.is_admin()));

-- charge_points policies
drop policy if exists "charge_points_public_read" on public.charge_points;
create policy "charge_points_public_read" on public.charge_points
  for select to anon, authenticated
  using (true);

drop policy if exists "charge_points_staff_insert" on public.charge_points;
create policy "charge_points_staff_insert" on public.charge_points
  for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists "charge_points_staff_update" on public.charge_points;
create policy "charge_points_staff_update" on public.charge_points
  for update to authenticated
  using ((select private.is_attendant_for_station(station_id)))
  with check ((select private.is_attendant_for_station(station_id)));

-- queue_entries policies
drop policy if exists "queue_select_authenticated" on public.queue_entries;
create policy "queue_select_authenticated" on public.queue_entries
  for select to authenticated
  using (
    (select auth.uid()) = driver_id
    or (select private.is_admin())
    or (select private.is_attendant_for_station(station_id))
    or status in ('WAITING', 'NOTIFIED')
  );

drop policy if exists "queue_driver_cancel" on public.queue_entries;

-- charging_sessions policies
drop policy if exists "sessions_select_own_or_staff" on public.charging_sessions;
create policy "sessions_select_own_or_staff" on public.charging_sessions
  for select to authenticated
  using (
    (select auth.uid()) = driver_id
    or (select private.is_admin())
    or (select private.is_attendant_for_station(station_id))
  );

drop policy if exists "sessions_staff_insert" on public.charging_sessions;
create policy "sessions_staff_insert" on public.charging_sessions
  for insert to authenticated
  with check ((select private.is_attendant_for_station(station_id)));

drop policy if exists "sessions_staff_update" on public.charging_sessions;
create policy "sessions_staff_update" on public.charging_sessions
  for update to authenticated
  using ((select private.is_attendant_for_station(station_id)))
  with check ((select private.is_attendant_for_station(station_id)));

-- payment_records policies
drop policy if exists "payments_select_own_or_staff" on public.payment_records;
create policy "payments_select_own_or_staff" on public.payment_records
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1
      from public.charging_sessions s
      where s.id = session_id
        and (
          s.driver_id = (select auth.uid())
          or (select private.is_attendant_for_station(s.station_id))
        )
    )
  );

drop policy if exists "payments_staff_insert" on public.payment_records;
create policy "payments_staff_insert" on public.payment_records
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.charging_sessions s
      where s.id = session_id
        and (select private.is_attendant_for_station(s.station_id))
    )
  );

drop policy if exists "payments_staff_update" on public.payment_records;
create policy "payments_staff_update" on public.payment_records
  for update to authenticated
  using (
    exists (
      select 1
      from public.charging_sessions s
      where s.id = session_id
        and (select private.is_attendant_for_station(s.station_id))
    )
  )
  with check (
    exists (
      select 1
      from public.charging_sessions s
      where s.id = session_id
        and (select private.is_attendant_for_station(s.station_id))
    )
  );

-- notifications policies
drop policy if exists "notifications_select_visible" on public.notifications;
create policy "notifications_select_visible" on public.notifications
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and (role_target is null or role_target = (select private.current_user_role())))
    or (select private.is_admin())
  );

drop policy if exists "notifications_update_read" on public.notifications;
create policy "notifications_update_read" on public.notifications
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and (role_target is null or role_target = (select private.current_user_role())))
  )
  with check (
    user_id = (select auth.uid())
    or (user_id is null and (role_target is null or role_target = (select private.current_user_role())))
  );

drop function if exists private.is_staff();

-- ----------------------------------------------------------------------------
-- 6. Atomic Business-Logic RPCs (ACID Row-Level Locking per NFR-02)
-- ----------------------------------------------------------------------------

-- 6.1 Internal helper: assign freed charger to top FIFO waiting driver (10-min grace)
create or replace function private.assign_next_fifo_or_free(p_charger_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_charger public.charge_points%rowtype;
  v_station public.stations%rowtype;
  v_next public.queue_entries%rowtype;
begin
  select * into v_charger from public.charge_points where id = p_charger_id for update;
  if not found then
    raise exception 'Charger not found';
  end if;

  select * into v_station from public.stations where id = v_charger.station_id;

  -- Lock oldest WAITING entry matching station + connector type
  select * into v_next
  from public.queue_entries
  where station_id = v_charger.station_id
    and connector_type = v_charger.connector_type
    and status = 'WAITING'
  order by effective_timestamp asc
  limit 1
  for update skip locked;

  if found then
    update public.charge_points
      set status = 'HELD',
          active_driver_id = v_next.driver_id,
          expected_finish_at = now() + interval '10 minutes',
          updated_at = now()
      where id = p_charger_id;

    update public.queue_entries
      set status = 'NOTIFIED',
          assigned_charger_id = p_charger_id,
          notified_at = now(),
          grace_expires_at = now() + interval '10 minutes',
          updated_at = now()
      where id = v_next.id;

    insert into public.notifications (user_id, title, message, type, station_id)
    values (
      v_next.driver_id,
      'It''s your turn at ' || v_station.name,
      v_charger.charger_code || ' (' || v_charger.connector_type || ' · ' || v_charger.power_rating_kw || ' kW) is held for you for 10 minutes.',
      'turn_ready',
      v_station.id
    );
    return v_next.id;
  else
    update public.charge_points
      set status = 'AVAILABLE',
          active_driver_id = null,
          expected_finish_at = null,
          updated_at = now()
      where id = p_charger_id;

    insert into public.notifications (user_id, role_target, title, message, type, station_id)
    values (
      null,
      'DRIVER',
      'Charger open at ' || v_station.name,
      v_charger.charger_code || ' (' || v_charger.connector_type || ' · ' || v_charger.power_rating_kw || ' kW) is now available.',
      'slot_vacant',
      v_station.id
    );
    return null;
  end if;
end;
$$;

-- 6.2 Join Conditional FIFO Queue (FR-02, FR-03)
create or replace function public.join_fifo_queue(
  p_station_id uuid,
  p_connector_type public.connector_type
)
returns public.queue_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_open_count int;
  v_op_count int;
  v_entry public.queue_entries%rowtype;
  v_station_name text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if (select private.current_user_role()) is distinct from 'DRIVER' then
    raise exception 'Only drivers can join a FIFO queue.';
  end if;

  -- Prevent duplicate active queue entries
  if exists (
    select 1 from public.queue_entries
    where driver_id = v_uid and status in ('WAITING', 'NOTIFIED')
  ) then
    raise exception 'You already hold an active queue reservation.';
  end if;

  -- FR-02: Conditional queue activation — only when ALL matching operational chargers are occupied/held
  select count(*) filter (where status <> 'OUT_OF_SERVICE'),
         count(*) filter (where status = 'AVAILABLE')
    into v_op_count, v_open_count
  from public.charge_points
  where station_id = p_station_id and connector_type = p_connector_type;

  if v_op_count = 0 then
    raise exception 'No operational % chargers at this station right now.', p_connector_type;
  end if;

  if v_open_count > 0 then
    raise exception 'Open % charger(s) are available now — no queue needed. Head straight to the station.', p_connector_type;
  end if;

  select name into v_station_name from public.stations where id = p_station_id;

  insert into public.queue_entries (
    station_id, driver_id, connector_type, joined_at, effective_timestamp, status
  )
  values (p_station_id, v_uid, p_connector_type, now(), now(), 'WAITING')
  returning * into v_entry;

  insert into public.notifications (user_id, title, message, type, station_id)
  values (
    v_uid,
    'Joined FIFO queue',
    'You joined the ' || p_connector_type || ' queue at ' || coalesce(v_station_name, 'station') || '. A 10-minute grace hold starts when a charger frees.',
    'system',
    p_station_id
  );

  insert into public.notifications (user_id, role_target, title, message, type, station_id)
  values (
    null,
    'ATTENDANT',
    'New driver in FIFO queue',
    'A ' || p_connector_type || ' driver joined the queue at ' || coalesce(v_station_name, 'station') || '.',
    'system',
    p_station_id
  );

  return v_entry;
end;
$$;

create or replace function public.driver_cancel_fifo_queue(p_queue_id uuid)
returns public.queue_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_entry public.queue_entries%rowtype;
  v_charger public.charge_points%rowtype;
  v_charger_id uuid;
begin
  if v_uid is null or (select private.current_user_role()) is distinct from 'DRIVER' then
    raise exception 'Only authenticated drivers can cancel their own queue entries.';
  end if;

  select assigned_charger_id into v_charger_id
  from public.queue_entries
  where id = p_queue_id and driver_id = v_uid;
  if not found then
    raise exception 'Queue entry not found.';
  end if;
  if v_charger_id is not null then
    select * into v_charger
    from public.charge_points
    where id = v_charger_id
    for update;
  end if;

  select * into v_entry
  from public.queue_entries
  where id = p_queue_id and driver_id = v_uid
  for update;
  if not found then
    raise exception 'Queue entry not found.';
  end if;
  if v_entry.assigned_charger_id is distinct from v_charger_id then
    raise exception 'Queue assignment changed; retry the cancellation.';
  end if;
  if v_entry.status not in ('WAITING', 'NOTIFIED') then
    raise exception 'Only an active queue entry can be cancelled.';
  end if;

  update public.queue_entries
    set status = 'CANCELLED',
        assigned_charger_id = null,
        grace_expires_at = null,
        updated_at = now()
    where id = p_queue_id
    returning * into v_entry;

  if v_charger_id is not null
     and v_charger.status = 'HELD'
     and v_charger.active_driver_id = v_uid then
    perform private.assign_next_fifo_or_free(v_charger_id);
  end if;

  return v_entry;
end;
$$;

create or replace function public.admin_update_user_role(
  p_user_id uuid,
  p_role public.user_role,
  p_assigned_station_id uuid default null
)
returns public.users
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
begin
  if (select private.current_user_role()) is distinct from 'ADMIN' then
    raise exception 'Only administrators can assign user roles.';
  end if;
  if p_role = 'ATTENDANT' and p_assigned_station_id is null then
    raise exception 'An attendant must be assigned to a station.';
  end if;

  update public.users
    set role = p_role,
        assigned_station_id = case when p_role = 'ATTENDANT' then p_assigned_station_id else null end
    where id = p_user_id
    returning * into v_user;
  if not found then
    raise exception 'User not found.';
  end if;
  return v_user;
end;
$$;

-- 6.3 Attendant: Toggle Charger Status / Release Port (triggers FIFO auto-hold)
create or replace function public.attendant_update_charge_point_status(
  p_charger_id uuid,
  p_status public.charge_point_status,
  p_expected_finish_minutes int default null
)
returns public.charge_points
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result public.charge_points%rowtype;
  v_charger public.charge_points%rowtype;
begin
  select * into v_charger
  from public.charge_points
  where id = p_charger_id
  for update;
  if not found then
    raise exception 'Charger not found';
  end if;

  if not (select private.is_attendant_for_station(v_charger.station_id)) then
    raise exception 'Only the station''s assigned attendant can update charge point statuses.';
  end if;

  if p_status = 'AVAILABLE' then
    perform private.assign_next_fifo_or_free(p_charger_id);
  elsif p_status = 'OUT_OF_SERVICE' then
    update public.charge_points
      set status = 'OUT_OF_SERVICE',
          active_driver_id = null,
          expected_finish_at = null,
          updated_at = now()
      where id = p_charger_id;
  else
    update public.charge_points
      set status = p_status,
          expected_finish_at = now() + make_interval(mins => coalesce(p_expected_finish_minutes, case when p_status = 'HELD' then 10 else 50 end)),
          updated_at = now()
      where id = p_charger_id;
  end if;

  select * into v_result from public.charge_points where id = p_charger_id;
  return v_result;
end;
$$;

-- 6.4 Attendant: Start Charging Session (Confirm Arrival or Walk-In)
create or replace function public.attendant_start_session(
  p_charger_id uuid,
  p_driver_id uuid default null,
  p_driver_phone text default null,
  p_queue_id uuid default null
)
returns public.charging_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_charger public.charge_points%rowtype;
  v_driver_id uuid := p_driver_id;
  v_phone text := p_driver_phone;
  v_session public.charging_sessions%rowtype;
begin
  select * into v_charger from public.charge_points where id = p_charger_id for update;
  if not found then
    raise exception 'Charger not found';
  end if;

  if not (select private.is_attendant_for_station(v_charger.station_id)) then
    raise exception 'Only the station''s assigned attendant can start charging sessions.';
  end if;

  if v_charger.status not in ('AVAILABLE', 'HELD') then
    raise exception 'Only an available or held charger can start a session.';
  end if;

  if p_queue_id is not null then
    update public.queue_entries
      set status = 'FULFILLED', updated_at = now()
      where id = p_queue_id
        and station_id = v_charger.station_id
        and assigned_charger_id = p_charger_id
        and status = 'NOTIFIED'
      returning driver_id into v_driver_id;
    if not found then
      raise exception 'The queue entry is not assigned to this charger.';
    end if;
    if v_charger.status <> 'HELD' or v_charger.active_driver_id <> v_driver_id then
      raise exception 'The held charger does not match the queued driver.';
    end if;
  end if;

  if v_driver_id is null then
    v_driver_id := v_charger.active_driver_id;
  end if;

  if v_phone is null and v_driver_id is not null then
    select phone_number into v_phone from public.users where id = v_driver_id;
  end if;

  update public.charge_points
    set status = 'OCCUPIED',
        active_driver_id = v_driver_id,
        expected_finish_at = now() + interval '50 minutes',
        updated_at = now()
    where id = p_charger_id;

  insert into public.charging_sessions (
    station_id, charger_id, driver_id, driver_phone_snapshot, attendant_id, queue_id, start_time, status
  )
  values (
    v_charger.station_id, p_charger_id, v_driver_id, v_phone, v_uid, p_queue_id, now(), 'ACTIVE'
  )
  returning * into v_session;

  return v_session;
end;
$$;

-- 6.5 Attendant: No-Show Timeout Handling (1st strike = re-queue, 2nd strike = remove, FR-05)
create or replace function public.attendant_mark_no_show(p_queue_id uuid)
returns public.queue_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.queue_entries%rowtype;
  v_charger public.charge_points%rowtype;
  v_charger_id uuid;
  v_station_name text;
begin
  select * into v_entry
  from public.queue_entries
  where id = p_queue_id;
  if not found then
    raise exception 'Queue entry not found';
  end if;
  if not (select private.is_attendant_for_station(v_entry.station_id)) then
    raise exception 'Only the station''s assigned attendant can process no-shows.';
  end if;
  v_charger_id := v_entry.assigned_charger_id;
  if v_charger_id is not null then
    select * into v_charger
    from public.charge_points
    where id = v_charger_id
    for update;
  end if;

  select * into v_entry from public.queue_entries where id = p_queue_id for update;
  if not found then
    raise exception 'Queue entry not found';
  end if;
  if v_entry.assigned_charger_id is distinct from v_charger_id then
    raise exception 'Queue assignment changed; retry no-show processing.';
  end if;
  if v_entry.status <> 'NOTIFIED' then
    raise exception 'Only a notified queue entry can be marked as a no-show.';
  end if;

  if not (select private.is_attendant_for_station(v_entry.station_id)) then
    raise exception 'Only the station''s assigned attendant can process no-shows.';
  end if;

  select name into v_station_name from public.stations where id = v_entry.station_id;

  if v_entry.no_show_count = 0 then
    -- 1st strike: demote to back of FIFO queue
    update public.queue_entries
      set no_show_count = 1,
          status = 'WAITING',
          assigned_charger_id = null,
          notified_at = null,
          grace_expires_at = null,
          effective_timestamp = now(),
          updated_at = now()
      where id = p_queue_id
      returning * into v_entry;

    insert into public.notifications (user_id, title, message, type, station_id)
    values (
      v_entry.driver_id,
      'Missed 10-min grace window (Strike 1/2)',
      'You have been moved to the back of the queue at ' || coalesce(v_station_name, 'station') || '. A second consecutive no-show removes you from the queue.',
      'no_show',
      v_entry.station_id
    );
  else
    -- 2nd strike: permanently remove from queue
    update public.queue_entries
      set no_show_count = 2,
          status = 'REMOVED',
          assigned_charger_id = null,
          grace_expires_at = null,
          updated_at = now()
      where id = p_queue_id
      returning * into v_entry;

    insert into public.notifications (user_id, title, message, type, station_id)
    values (
      v_entry.driver_id,
      'Removed from queue (Strike 2/2)',
      'You missed two consecutive 10-minute grace holds at ' || coalesce(v_station_name, 'station') || '.',
      'no_show',
      v_entry.station_id
    );
  end if;

  if v_charger_id is not null
     and v_charger.status = 'HELD'
     and v_charger.active_driver_id = v_entry.driver_id then
    perform private.assign_next_fifo_or_free(v_charger_id);
  end if;

  return v_entry;
end;
$$;

-- 6.6 Attendant: Finalize CDR, Record Telebirr Bill, and IMMEDIATELY Free Port (FR-08, FR-09, FR-10)
create or replace function public.attendant_finalize_cdr(
  p_session_id uuid,
  p_raw_meter_kwh numeric,
  p_verified_kwh numeric,
  p_dispute_notes text default null,
  p_flag_unpaid boolean default false
)
returns public.payment_records
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.charging_sessions%rowtype;
  v_station public.stations%rowtype;
  v_override boolean;
  v_total numeric(12,2);
  v_payment public.payment_records%rowtype;
  v_ref text;
begin
  select * into v_session from public.charging_sessions where id = p_session_id for update;
  if not found then
    raise exception 'Charging session not found';
  end if;

  if not (select private.is_attendant_for_station(v_session.station_id)) then
    raise exception 'Only the station''s assigned attendant can finalize charging sessions.';
  end if;
  if v_session.status <> 'ACTIVE' then
    raise exception 'Only active charging sessions can be finalized.';
  end if;

  select * into v_station from public.stations where id = v_session.station_id;
  v_override := abs(coalesce(p_raw_meter_kwh, 0) - coalesce(p_verified_kwh, 0)) > 0.05;

  update public.charging_sessions
    set end_time = now(),
        raw_meter_kwh = round(p_raw_meter_kwh, 2),
        verified_kwh = round(p_verified_kwh, 2),
        meter_override = v_override,
        dispute_notes = nullif(trim(p_dispute_notes), ''),
        attendant_id = v_uid,
        status = 'COMPLETED'
    where id = p_session_id
    returning * into v_session;

  v_total := round(v_session.verified_kwh * v_station.tariff_per_kwh + v_station.service_fee_etb, 2);
  v_ref := 'TB-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(v_session.cdr_number::text, 4, '0');

  insert into public.payment_records (
    session_id, tariff_applied, total_amount_etb, payment_method, payment_status, telebirr_tx_ref
  )
  values (
    v_session.id,
    v_station.tariff_per_kwh,
    v_total,
    'TELEBIRR',
    case when p_flag_unpaid then 'FLAGGED_UNPAID'::public.payment_status else 'UNPAID'::public.payment_status end,
    v_ref
  )
  on conflict (session_id) do update
    set total_amount_etb = excluded.total_amount_etb,
        payment_status = excluded.payment_status
  returning * into v_payment;

  -- IMMEDIATELY reopen port / hand off to next FIFO driver regardless of Telebirr sync status
  perform private.assign_next_fifo_or_free(v_session.charger_id);

  if v_session.driver_id is not null then
    insert into public.notifications (user_id, title, message, type, station_id)
    values (
      v_session.driver_id,
      'CDR #' || v_session.cdr_number || ' ready for Telebirr payment',
      'Verified energy: ' || v_session.verified_kwh || ' kWh · Total due: ' || v_total || ' ETB (Ref: ' || v_ref || ').',
      'payment',
      v_session.station_id
    );
  end if;

  return v_payment;
end;
$$;

-- 6.7 Assigned Attendant: Manually Reconcile Telebirr Payment (FR-11)
create or replace function public.reconcile_telebirr_payment(
  p_payment_id uuid,
  p_status public.payment_status,
  p_telebirr_tx_ref text default null
)
returns public.payment_records
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_payment public.payment_records%rowtype;
  v_station_id uuid;
begin
  select s.station_id into v_station_id
  from public.payment_records p
  join public.charging_sessions s on s.id = p.session_id
  where p.id = p_payment_id
  for update of p;
  if not found then
    raise exception 'Payment record not found';
  end if;

  if not (select private.is_attendant_for_station(v_station_id)) then
    raise exception 'Only the station''s assigned attendant can reconcile Telebirr payments.';
  end if;

  update public.payment_records
    set payment_status = p_status,
        telebirr_tx_ref = coalesce(nullif(trim(p_telebirr_tx_ref), ''), telebirr_tx_ref),
        confirmed_by = case when p_status = 'PAID' then v_uid else confirmed_by end,
        confirmed_at = case when p_status = 'PAID' then now() else confirmed_at end
    where id = p_payment_id
    returning * into v_payment;

  if not found then
    raise exception 'Payment record not found';
  end if;

  return v_payment;
end;
$$;

-- Restrict RPC execution to authenticated users
revoke all on function public.join_fifo_queue(uuid, public.connector_type) from public, anon;
revoke all on function public.driver_cancel_fifo_queue(uuid) from public, anon;
revoke all on function public.admin_update_user_role(uuid, public.user_role, uuid) from public, anon;
revoke all on function public.attendant_update_charge_point_status(uuid, public.charge_point_status, int) from public, anon;
revoke all on function public.attendant_start_session(uuid, uuid, text, uuid) from public, anon;
revoke all on function public.attendant_mark_no_show(uuid) from public, anon;
revoke all on function public.attendant_finalize_cdr(uuid, numeric, numeric, text, boolean) from public, anon;
revoke all on function public.reconcile_telebirr_payment(uuid, public.payment_status, text) from public, anon;

grant execute on function public.join_fifo_queue(uuid, public.connector_type) to authenticated;
grant execute on function public.driver_cancel_fifo_queue(uuid) to authenticated;
grant execute on function public.admin_update_user_role(uuid, public.user_role, uuid) to authenticated;
grant execute on function public.attendant_update_charge_point_status(uuid, public.charge_point_status, int) to authenticated;
grant execute on function public.attendant_start_session(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.attendant_mark_no_show(uuid) to authenticated;
grant execute on function public.attendant_finalize_cdr(uuid, numeric, numeric, text, boolean) to authenticated;
grant execute on function public.reconcile_telebirr_payment(uuid, public.payment_status, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. Supabase Realtime Publication (Replaces BroadcastChannel)
-- ----------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.stations;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.charge_points;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.queue_entries;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.charging_sessions;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.payment_records;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;
