-- ============================================================================
-- ChargeAddis — Initial Addis Ababa Stations & Charge Points Seed Data
-- Run this AFTER schema.sql in Supabase Dashboard -> SQL Editor
-- Note: All charge points default to control_mode = 'MANUAL' (Phase 1).
--       ocpp_identity_key / firmware_version / last_heartbeat_at stay NULL
--       until real OCPP 1.6J / 2.0.1 hardware is connected in Phase 2.
-- ============================================================================

insert into public.stations (
  id, name, city, location_address, latitude, longitude,
  operator_name, open_time, close_time, tariff_per_kwh, service_fee_etb, telebirr_merchant_code, is_active
)
values
  (
    '11111111-1111-4111-8111-111111111101',
    '4 Kilo EV Charge Hub',
    'Addis Ababa',
    'King George VI St, 4 Kilo, Arada, Addis Ababa',
    9.0358, 38.7636,
    'teleEV Charge Hub', '06:00', '23:00', 12.00, 0.00, 'TB-EV-4KILO', true
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Bole Medhanialem Fast Hub',
    'Addis Ababa',
    'Cameroon St, Bole Medhanialem, Addis Ababa',
    8.9974, 38.7866,
    'teleEV Charge Hub', '06:00', '23:30', 12.50, 0.00, 'TB-EV-BOLE', true
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'Kazanchis Business Corridor Hub',
    'Addis Ababa',
    'Guinea Conakry St, Kazanchis, Kirkos, Addis Ababa',
    9.0156, 38.7690,
    'Ethio E-Mobility Partner', '06:00', '22:30', 12.00, 0.00, 'TB-EV-KAZ', true
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'Meskel Square Express Charge',
    'Addis Ababa',
    'Meskel Square, Kirkos, Addis Ababa',
    9.0104, 38.7611,
    'teleEV Charge Hub', '00:00', '23:59', 13.00, 0.00, 'TB-EV-MSQ', true
  ),
  (
    '11111111-1111-4111-8111-111111111105',
    'CMC Michael Charging Station',
    'Addis Ababa',
    'CMC Road, Yeka, Addis Ababa',
    9.0209, 38.8421,
    'Independent EV Hub', '06:30', '22:00', 11.50, 0.00, 'TB-EV-CMC', true
  )
on conflict (id) do nothing;

-- Charge Points per station
-- 4 Kilo Hub is intentionally ALL OCCUPIED/HELD so FR-02 conditional FIFO queue can be tested immediately.
insert into public.charge_points (
  station_id, charger_code, connector_type, power_rating_kw, control_mode, status, expected_finish_at
)
values
  -- 4 Kilo Hub (full hub -> FIFO queue active!)
  ('11111111-1111-4111-8111-111111111101', 'CH-01', 'CCS2', 60, 'MANUAL', 'OCCUPIED', now() + interval '22 minutes'),
  ('11111111-1111-4111-8111-111111111101', 'CH-02', 'CCS2', 60, 'MANUAL', 'OCCUPIED', now() + interval '38 minutes'),
  ('11111111-1111-4111-8111-111111111101', 'CH-03', 'GB/T', 60, 'MANUAL', 'OCCUPIED', now() + interval '18 minutes'),
  ('11111111-1111-4111-8111-111111111101', 'CH-04', 'GB/T', 60, 'MANUAL', 'OCCUPIED', now() + interval '44 minutes'),
  ('11111111-1111-4111-8111-111111111101', 'CH-05', 'CHAdeMO', 60, 'MANUAL', 'OUT_OF_SERVICE', null),

  -- Bole Medhanialem Fast Hub (mixed availability)
  ('11111111-1111-4111-8111-111111111102', 'CH-01', 'CCS2', 120, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111102', 'CH-02', 'CCS2', 120, 'MANUAL', 'OCCUPIED', now() + interval '25 minutes'),
  ('11111111-1111-4111-8111-111111111102', 'CH-03', 'GB/T', 60, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111102', 'CH-04', 'GB/T', 60, 'MANUAL', 'OCCUPIED', now() + interval '35 minutes'),

  -- Kazanchis Business Corridor Hub
  ('11111111-1111-4111-8111-111111111103', 'CH-01', 'CCS2', 60, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111103', 'CH-02', 'GB/T', 60, 'MANUAL', 'OCCUPIED', now() + interval '15 minutes'),
  ('11111111-1111-4111-8111-111111111103', 'CH-03', 'Type 2', 22, 'MANUAL', 'AVAILABLE', null),

  -- Meskel Square Express Charge
  ('11111111-1111-4111-8111-111111111104', 'CH-01', 'CCS2', 180, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111104', 'CH-02', 'CCS2', 120, 'MANUAL', 'OCCUPIED', now() + interval '30 minutes'),
  ('11111111-1111-4111-8111-111111111104', 'CH-03', 'GB/T', 120, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111104', 'CH-04', 'CHAdeMO', 60, 'MANUAL', 'AVAILABLE', null),

  -- CMC Michael Charging Station
  ('11111111-1111-4111-8111-111111111105', 'CH-01', 'GB/T', 60, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111105', 'CH-02', 'CCS2', 60, 'MANUAL', 'AVAILABLE', null),
  ('11111111-1111-4111-8111-111111111105', 'CH-03', 'Type 2', 22, 'MANUAL', 'OUT_OF_SERVICE', null)
on conflict (station_id, charger_code) do nothing;

-- For the optional demo accounts' ATTENDANT and ADMIN roles, run
-- demo_roles.sql after creating the accounts in Supabase Authentication.
