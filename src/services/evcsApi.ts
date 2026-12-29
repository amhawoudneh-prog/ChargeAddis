import type {
  AppNotification,
  ChargerSlot,
  ChargingSession,
  ConnectorType,
  ControlMode,
  PlaceSnapshot,
  QueueEntry,
  QueueStatus,
  SlotStatus,
  StationOverlay,
  User,
  UserRole,
  PaymentStatus,
} from '../types/evcs';
import {
  DEFAULT_SEED_STATIONS,
  GRACE_PERIOD_MINUTES,
  estimateWaitMinutes,
  generateTelebirrRef,
  speedTierFromKw,
} from './evcsMath';
import {isSupabaseConfigured, supabase} from './supabaseClient';

/**
 * Dual-mode API layer for ChargeAddis:
 *   1. When VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY (or ANON_KEY) are set:
 *      Uses Supabase Auth, PostgreSQL (exact 3NF SRS/SDS schema), atomic RPCs, and Realtime.
 *   2. Before .env is configured:
 *      Uses localStorage + BroadcastChannel with identical SRS/SDS business rules
 *      so every flow can be tested immediately.
 */

const STORAGE_KEY = 'chargeaddis_store_v2';
const SESSION_USER_KEY = 'chargeaddis_current_user_v2';
const CHANNEL_NAME = 'chargeaddis_sync_v2';

export interface PersistedStore {
  users: User[];
  places: PlaceSnapshot[];
  overlays: Record<string, StationOverlay>;
  queues: QueueEntry[];
  sessions: ChargingSession[];
  notifications: AppNotification[];
}

export const DEMO_USERS: User[] = [
  {
    id: 'usr-driver-1',
    name: 'Amha Tadesse',
    email: 'driver@chargeaddis.et',
    phone: '+251 91 234 5678',
    role: 'driver',
    vehicleModel: 'BYD Yuan Plus (Atto 3)',
    batteryCapacityKwh: 60.5,
    preferredConnector: 'CCS2',
    createdAt: '2026-10-12T08:00:00.000Z',
  },
  {
    id: 'usr-attendant-1',
    name: 'Bitaniya Shiferaw',
    email: 'attendant@chargeaddis.et',
    phone: '+251 92 345 6789',
    role: 'attendant',
    assignedStationId: '11111111-1111-4111-8111-111111111101',
    createdAt: '2026-10-01T07:30:00.000Z',
  },
  {
    id: 'usr-admin-1',
    name: 'Dagmawi Abel',
    email: 'admin@chargeaddis.et',
    phone: '+251 93 456 7890',
    role: 'admin',
    createdAt: '2026-09-18T09:00:00.000Z',
  },
  {
    id: 'usr-driver-2',
    name: 'Bernabas Abraham',
    email: 'bernabas.ev@chargeaddis.et',
    phone: '+251 94 567 8901',
    role: 'driver',
    vehicleModel: 'Volkswagen ID.4',
    batteryCapacityKwh: 77,
    preferredConnector: 'CCS2',
    createdAt: '2026-11-02T11:20:00.000Z',
  },
  {
    id: 'usr-driver-3',
    name: 'Reyyan Tesfaye',
    email: 'reyyan.ev@chargeaddis.et',
    phone: '+251 95 678 9012',
    role: 'driver',
    vehicleModel: 'Hyundai Ioniq 5',
    batteryCapacityKwh: 72.6,
    preferredConnector: 'CCS2',
    createdAt: '2026-11-15T14:40:00.000Z',
  },
];

function roleFromDb(role: string | undefined): UserRole {
  const upper = (role ?? 'DRIVER').toUpperCase();
  if (upper === 'ADMIN') return 'admin';
  if (upper === 'ATTENDANT') return 'attendant';
  return 'driver';
}

function roleToDb(role: UserRole): 'DRIVER' | 'ATTENDANT' | 'ADMIN' {
  if (role === 'admin') return 'ADMIN';
  if (role === 'attendant') return 'ATTENDANT';
  return 'DRIVER';
}

function slotStatusFromDb(status: string | undefined): SlotStatus {
  const upper = (status ?? 'AVAILABLE').toUpperCase();
  if (upper === 'HELD' || upper === 'RESERVED') return 'held';
  if (upper === 'OCCUPIED') return 'occupied';
  if (upper === 'OUT_OF_SERVICE') return 'out_of_service';
  return 'available';
}

function slotStatusToDb(status: SlotStatus): 'AVAILABLE' | 'HELD' | 'OCCUPIED' | 'OUT_OF_SERVICE' {
  if (status === 'held') return 'HELD';
  if (status === 'occupied') return 'OCCUPIED';
  if (status === 'out_of_service') return 'OUT_OF_SERVICE';
  return 'AVAILABLE';
}

function queueStatusFromDb(status: string | undefined): QueueStatus {
  const upper = (status ?? 'WAITING').toUpperCase();
  if (upper === 'NOTIFIED') return 'notified';
  if (upper === 'FULFILLED' || upper === 'CHECKED_IN') return 'fulfilled';
  if (upper === 'CANCELLED') return 'cancelled';
  if (upper === 'REMOVED') return 'removed';
  return 'waiting';
}

function createSeededSessions(): ChargingSession[] {
  const now = Date.now();
  const min = 60 * 1000;
  const hour = 3600 * 1000;
  const hub4K = '11111111-1111-4111-8111-111111111101';
  const hubBole = '11111111-1111-4111-8111-111111111102';

  return [
    // Active session on 4 Kilo CH-01 so attendants can test End Session & Verify kWh immediately
    {
      id: 'ses-active-4k-01',
      cdrNumber: 8842,
      stationId: hub4K,
      stationName: '4 Kilo EV Charge Hub',
      slotId: 'ch-4k-01',
      slotLabel: 'CH-01',
      connectorType: 'CCS2',
      powerKw: 60,
      driverId: 'usr-driver-2',
      driverName: 'Bernabas Abraham',
      driverPhone: '+251 94 567 8901',
      vehicle: 'Volkswagen ID.4',
      startedAt: new Date(now - 51 * min).toISOString(),
      kwhDelivered: 48.5,
      meterOverride: false,
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      totalEtb: 582.0,
      sessionStatus: 'ACTIVE',
      paymentMethod: 'Telebirr',
      paymentStatus: 'UNPAID',
      telebirrMerchantCode: 'TB-EV-4KILO',
      startSocPct: 24,
      targetSocPct: 90,
    },
    // Active session on 4 Kilo CH-03
    {
      id: 'ses-active-4k-03',
      cdrNumber: 8843,
      stationId: hub4K,
      stationName: '4 Kilo EV Charge Hub',
      slotId: 'ch-4k-03',
      slotLabel: 'CH-03',
      connectorType: 'GB/T',
      powerKw: 60,
      driverName: 'Walk-in Driver',
      driverPhone: '+251 91 122 3321',
      vehicle: 'Electric Vehicle',
      startedAt: new Date(now - 34 * min).toISOString(),
      kwhDelivered: 29.4,
      meterOverride: false,
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      totalEtb: 352.8,
      sessionStatus: 'ACTIVE',
      paymentMethod: 'Telebirr',
      paymentStatus: 'UNPAID',
      telebirrMerchantCode: 'TB-EV-4KILO',
      startSocPct: 30,
      targetSocPct: 85,
    },
    // Completed CDR #8841 — UNPAID (driver can test Telebirr deep-link / ref flow)
    {
      id: 'ses-hist-8841',
      cdrNumber: 8841,
      stationId: hub4K,
      stationName: '4 Kilo EV Charge Hub',
      slotId: 'ch-4k-04',
      slotLabel: 'CH-04',
      connectorType: 'GB/T',
      powerKw: 60,
      driverId: 'usr-driver-1',
      driverName: 'Amha Tadesse',
      driverPhone: '+251 91 234 5678',
      attendantId: 'usr-attendant-1',
      vehicle: 'BYD Yuan Plus (Atto 3)',
      startedAt: new Date(now - 3.1 * hour).toISOString(),
      endedAt: new Date(now - 2.2 * hour).toISOString(),
      rawMeterKwh: 42.5,
      verifiedKwh: 42.5,
      kwhDelivered: 42.5,
      meterOverride: false,
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      totalEtb: 510.0,
      sessionStatus: 'COMPLETED',
      paymentId: 'pay-8841',
      paymentMethod: 'Telebirr',
      paymentStatus: 'UNPAID',
      telebirrMerchantCode: 'TB-EV-4KILO',
      telebirrTxRef: 'TB-20261229-8841',
      telebirrPhone: '+251 91 234 5678',
    },
    // Completed CDR #8819 — Meter spike override (90.00 -> 46.00 kWh), PAID
    {
      id: 'ses-hist-8819',
      cdrNumber: 8819,
      stationId: hub4K,
      stationName: '4 Kilo EV Charge Hub',
      slotId: 'ch-4k-04',
      slotLabel: 'CH-04',
      connectorType: 'GB/T',
      powerKw: 60,
      driverId: 'usr-driver-1',
      driverName: 'Amha Tadesse',
      driverPhone: '+251 91 234 5678',
      attendantId: 'usr-attendant-1',
      vehicle: 'BYD Yuan Plus (Atto 3)',
      startedAt: new Date(now - 6.5 * hour).toISOString(),
      endedAt: new Date(now - 5.6 * hour).toISOString(),
      rawMeterKwh: 90.0,
      verifiedKwh: 46.0,
      kwhDelivered: 46.0,
      meterOverride: true,
      disputeNotes: 'Unit display spiked to 90 kWh; verified vehicle BMS intake at 46.00 kWh.',
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      totalEtb: 552.0,
      sessionStatus: 'COMPLETED',
      paymentId: 'pay-8819',
      paymentMethod: 'Telebirr',
      paymentStatus: 'PAID',
      telebirrMerchantCode: 'TB-EV-4KILO',
      telebirrTxRef: 'TB-20261229-8819',
      telebirrPhone: '+251 91 234 5678',
      confirmedBy: 'usr-attendant-1',
      confirmedAt: new Date(now - 5.55 * hour).toISOString(),
    },
    // Completed CDR #8837 — FLAGGED_UNPAID
    {
      id: 'ses-hist-8837',
      cdrNumber: 8837,
      stationId: hubBole,
      stationName: 'Bole Medhanialem Fast Hub',
      slotId: 'ch-bole-02',
      slotLabel: 'CH-02',
      connectorType: 'CCS2',
      powerKw: 120,
      driverId: 'usr-driver-3',
      driverName: 'Reyyan Tesfaye',
      driverPhone: '+251 95 678 9012',
      attendantId: 'usr-attendant-1',
      vehicle: 'Hyundai Ioniq 5',
      startedAt: new Date(now - 4.8 * hour).toISOString(),
      endedAt: new Date(now - 4.0 * hour).toISOString(),
      rawMeterKwh: 51.0,
      verifiedKwh: 51.0,
      kwhDelivered: 51.0,
      meterOverride: false,
      disputeNotes: 'Telebirr callback timed out during network drop; bay reopened immediately.',
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      totalEtb: 612.0,
      sessionStatus: 'COMPLETED',
      paymentId: 'pay-8837',
      paymentMethod: 'Telebirr',
      paymentStatus: 'FLAGGED_UNPAID',
      telebirrMerchantCode: 'TB-EV-BOLE',
      telebirrTxRef: 'TB-20261229-8837',
      telebirrPhone: '+251 95 678 9012',
    },
    // Completed CDR #8840 — PAID
    {
      id: 'ses-hist-8840',
      cdrNumber: 8840,
      stationId: hubBole,
      stationName: 'Bole Medhanialem Fast Hub',
      slotId: 'ch-bole-01',
      slotLabel: 'CH-01',
      connectorType: 'CCS2',
      powerKw: 120,
      driverId: 'usr-driver-2',
      driverName: 'Bernabas Abraham',
      driverPhone: '+251 94 567 8901',
      attendantId: 'usr-attendant-1',
      vehicle: 'Volkswagen ID.4',
      startedAt: new Date(now - 24 * hour).toISOString(),
      endedAt: new Date(now - 23.1 * hour).toISOString(),
      rawMeterKwh: 47.0,
      verifiedKwh: 47.0,
      kwhDelivered: 47.0,
      meterOverride: false,
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      totalEtb: 564.0,
      sessionStatus: 'COMPLETED',
      paymentId: 'pay-8840',
      paymentMethod: 'Telebirr',
      paymentStatus: 'PAID',
      telebirrMerchantCode: 'TB-EV-BOLE',
      telebirrTxRef: 'TB-20261228-8840',
      telebirrPhone: '+251 94 567 8901',
      confirmedBy: 'usr-attendant-1',
      confirmedAt: new Date(now - 23.0 * hour).toISOString(),
    },
  ];
}

function createInitialStore(): PersistedStore {
  const now = Date.now();
  const hub4K = '11111111-1111-4111-8111-111111111101';
  const places = DEFAULT_SEED_STATIONS.map((s) => s.place);
  const overlays: Record<string, StationOverlay> = {};
  for (const s of DEFAULT_SEED_STATIONS) {
    overlays[s.place.placeId] = JSON.parse(JSON.stringify(s.overlay)) as StationOverlay;
  }

  return {
    users: DEMO_USERS,
    places,
    overlays,
    queues: [
      {
        id: 'q-seed-held',
        stationId: hub4K,
        stationName: '4 Kilo EV Charge Hub',
        driverId: 'usr-driver-3',
        driverName: 'Reyyan Tesfaye',
        driverPhone: '+251 95 678 9012',
        vehicle: 'Hyundai Ioniq 5',
        connectorType: 'CCS2',
        joinedAt: new Date(now - 18 * 60000).toISOString(),
        effectiveTimestamp: new Date(now - 18 * 60000).toISOString(),
        noShowCount: 0,
        status: 'notified',
        estimatedWaitMin: 0,
        position: 1,
        notifiedAt: new Date(now - 3.3 * 60000).toISOString(),
        graceExpiresAt: new Date(now + 6.7 * 60000).toISOString(),
        assignedChargerId: 'ch-4k-02',
        assignedSlotLabel: 'CH-02',
      },
      {
        id: 'q-seed-wait-1',
        stationId: hub4K,
        stationName: '4 Kilo EV Charge Hub',
        driverId: 'usr-driver-2',
        driverName: 'Bernabas Abraham',
        driverPhone: '+251 94 567 8901',
        vehicle: 'Volkswagen ID.4',
        connectorType: 'CCS2',
        joinedAt: new Date(now - 9 * 60000).toISOString(),
        effectiveTimestamp: new Date(now - 9 * 60000).toISOString(),
        noShowCount: 0,
        status: 'waiting',
        estimatedWaitMin: 19,
        position: 2,
      },
    ],
    sessions: createSeededSessions(),
    notifications: [
      {
        id: 'notif-welcome',
        userId: 'all',
        title: isSupabaseConfigured
          ? 'Connected to Supabase Realtime'
          : 'ChargeAddis Local Demo Mode',
        message: isSupabaseConfigured
          ? 'Live bay changes, FIFO queues, and CDR alerts sync across all connected devices.'
          : 'Running locally with seeded Addis Ababa hubs. Add VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY to .env to connect Supabase Auth, DB, and Realtime.',
        type: 'system',
        createdAt: new Date().toISOString(),
        read: false,
      },
    ],
  };
}

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function loadLocalStore(): PersistedStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialStore();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    return {
      users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : DEMO_USERS,
      places: Array.isArray(parsed.places) && parsed.places.length > 0
        ? parsed.places
        : DEFAULT_SEED_STATIONS.map((s) => s.place),
      overlays: parsed.overlays && Object.keys(parsed.overlays).length > 0
        ? parsed.overlays
        : createInitialStore().overlays,
      queues: Array.isArray(parsed.queues) ? parsed.queues : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : createSeededSessions(),
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    };
  } catch {
    return createInitialStore();
  }
}

export function saveLocalStore(store: PersistedStore, eventType = 'store_updated'): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors.
  }
  try {
    getChannel()?.postMessage({type: eventType, timestamp: Date.now()});
  } catch {
    // Ignore BroadcastChannel failures.
  }
}

export function getSavedUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_USER_KEY);
  } catch {
    return null;
  }
}

export function saveCurrentUserId(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(SESSION_USER_KEY, userId);
    else localStorage.removeItem(SESSION_USER_KEY);
  } catch {
    // Ignore.
  }
}

/**
 * Fetches full live store from Supabase PostgreSQL (6 SRS/SDS tables + notifications).
 */
export async function fetchSupabaseStore(): Promise<PersistedStore> {
  if (!supabase) return loadLocalStore();

  const [stationsRes, chargersRes, queuesRes, sessionsRes, paymentsRes, notifsRes, usersRes] =
    await Promise.all([
      supabase.from('stations').select('*').order('created_at', {ascending: true}),
      supabase.from('charge_points').select('*').order('charger_code', {ascending: true}),
      supabase.from('queue_entries').select('*').order('effective_timestamp', {ascending: true}),
      supabase.from('charging_sessions').select('*').order('start_time', {ascending: false}),
      supabase.from('payment_records').select('*'),
      supabase.from('notifications').select('*').order('created_at', {ascending: false}).limit(50),
      supabase.from('users').select('*'),
    ]);

  const users: User[] = (usersRes.data ?? []).map((u) => ({
    id: u.id,
    name: u.full_name,
    email: u.email,
    phone: u.phone_number ?? '',
    role: roleFromDb(u.role),
    vehicleModel: u.vehicle_model ?? undefined,
    batteryCapacityKwh: u.battery_capacity_kwh ? Number(u.battery_capacity_kwh) : undefined,
    preferredConnector: (u.preferred_connector as ConnectorType) ?? undefined,
    assignedStationId: u.assigned_station_id ?? undefined,
    createdAt: u.created_at,
  }));

  const userMap = new Map(users.map((u) => [u.id, u]));
  const stationMap = new Map<string, Record<string, unknown>>();
  for (const s of stationsRes.data ?? []) {
    stationMap.set(s.id, s);
  }

  const places: PlaceSnapshot[] = (stationsRes.data ?? []).map((s) => ({
    placeId: s.id,
    name: s.name,
    address: s.location_address,
    location: {lat: Number(s.latitude), lng: Number(s.longitude)},
  }));

  const overlays: Record<string, StationOverlay> = {};
  for (const s of stationsRes.data ?? []) {
    const stationChargers: ChargerSlot[] = (chargersRes.data ?? [])
      .filter((c) => c.station_id === s.id)
      .map((c) => {
        const driver = c.active_driver_id ? userMap.get(c.active_driver_id) : undefined;
        return {
          id: c.id,
          stationId: c.station_id,
          label: c.charger_code,
          connectorType: c.connector_type as ConnectorType,
          powerKw: Number(c.power_rating_kw),
          speedTier: speedTierFromKw(Number(c.power_rating_kw)),
          controlMode: (c.control_mode as ControlMode) ?? 'MANUAL',
          ocppIdentityKey: c.ocpp_identity_key ?? undefined,
          firmwareVersion: c.firmware_version ?? undefined,
          lastHeartbeatAt: c.last_heartbeat_at ?? undefined,
          status: slotStatusFromDb(c.status),
          expectedFinishAt: c.expected_finish_at ?? undefined,
          activeDriverId: c.active_driver_id ?? undefined,
          activeDriverName: driver?.name,
          activeDriverPhone: driver?.phone,
          updatedAt: c.updated_at,
        };
      });

    overlays[s.id] = {
      placeId: s.id,
      operatorName: s.operator_name ?? 'EV Charge Network',
      tariffEtbPerKwh: Number(s.tariff_per_kwh ?? 12),
      serviceFeeEtb: Number(s.service_fee_etb ?? 0),
      telebirrMerchantCode: s.telebirr_merchant_code ?? 'TB-EV-HUB',
      paymentMethods: ['Telebirr'],
      operatingHours: `${String(s.open_time ?? '06:00').slice(0, 5)} – ${String(s.close_time ?? '23:00').slice(0, 5)} EAT`,
      openTime: s.open_time ?? '06:00',
      closeTime: s.close_time ?? '23:00',
      isTeleEvPartner: String(s.operator_name ?? '').toLowerCase().includes('tele'),
      isActive: Boolean(s.is_active ?? true),
      chargers: stationChargers,
    };
  }

  const chargerMap = new Map<string, ChargerSlot>();
  Object.values(overlays).forEach((ov) =>
    ov.chargers.forEach((c) => chargerMap.set(c.id, c))
  );

  const queues: QueueEntry[] = (queuesRes.data ?? []).map((q) => {
    const driver = userMap.get(q.driver_id);
    const station = stationMap.get(q.station_id);
    const assigned = q.assigned_charger_id ? chargerMap.get(q.assigned_charger_id) : undefined;
    return {
      id: q.id,
      stationId: q.station_id,
      stationName: String(station?.name ?? 'Charging Hub'),
      driverId: q.driver_id,
      driverName: driver?.name ?? 'EV Driver',
      driverPhone: driver?.phone,
      vehicle: driver?.vehicleModel ?? 'Electric Vehicle',
      connectorType: q.connector_type as ConnectorType,
      joinedAt: q.joined_at,
      effectiveTimestamp: q.effective_timestamp,
      noShowCount: Number(q.no_show_count ?? 0),
      status: queueStatusFromDb(q.status),
      estimatedWaitMin: 0,
      position: 0,
      notifiedAt: q.notified_at ?? undefined,
      graceExpiresAt: q.grace_expires_at ?? undefined,
      assignedChargerId: q.assigned_charger_id ?? undefined,
      assignedSlotLabel: assigned?.label,
    };
  });

  // Compute live FIFO positions & ETAs per station + connector
  const grouped = new Map<string, QueueEntry[]>();
  queues
    .filter((q) => q.status === 'waiting' || q.status === 'notified')
    .sort((a, b) => new Date(a.effectiveTimestamp).getTime() - new Date(b.effectiveTimestamp).getTime())
    .forEach((q) => {
      const key = `${q.stationId}:${q.connectorType}`;
      const list = grouped.get(key) ?? [];
      list.push(q);
      grouped.set(key, list);
    });

  grouped.forEach((list, key) => {
    const [stationId, connector] = key.split(':');
    const chargers = overlays[stationId]?.chargers ?? [];
    list.forEach((entry, idx) => {
      entry.position = idx + 1;
      entry.estimatedWaitMin =
        entry.status === 'notified'
          ? 0
          : estimateWaitMinutes(chargers, idx, connector as ConnectorType);
    });
  });

  const paymentBySession = new Map<string, Record<string, unknown>>();
  for (const p of paymentsRes.data ?? []) {
    paymentBySession.set(p.session_id, p);
  }

  const sessions: ChargingSession[] = (sessionsRes.data ?? []).map((s) => {
    const charger = chargerMap.get(s.charger_id);
    const station = stationMap.get(s.station_id);
    const driver = s.driver_id ? userMap.get(s.driver_id) : undefined;
    const pay = paymentBySession.get(s.id);
    const tariff = Number(pay?.tariff_applied ?? station?.tariff_per_kwh ?? 12);
    const verifiedKwh = s.verified_kwh !== null && s.verified_kwh !== undefined ? Number(s.verified_kwh) : undefined;
    const rawMeterKwh = s.raw_meter_kwh !== null && s.raw_meter_kwh !== undefined ? Number(s.raw_meter_kwh) : undefined;
    const kwhDelivered = verifiedKwh ?? rawMeterKwh ?? 0;

    return {
      id: s.id,
      cdrNumber: Number(s.cdr_number ?? 0),
      stationId: s.station_id,
      stationName: String(station?.name ?? 'Charging Hub'),
      slotId: s.charger_id,
      slotLabel: charger?.label ?? 'CH-01',
      connectorType: charger?.connectorType ?? 'CCS2',
      powerKw: charger?.powerKw ?? 60,
      driverId: s.driver_id ?? undefined,
      driverName: driver?.name ?? 'Walk-in Driver',
      driverPhone: s.driver_phone_snapshot ?? driver?.phone ?? undefined,
      attendantId: s.attendant_id ?? undefined,
      queueId: s.queue_id ?? undefined,
      vehicle: driver?.vehicleModel ?? 'Electric Vehicle',
      startedAt: s.start_time,
      endedAt: s.end_time ?? undefined,
      rawMeterKwh,
      verifiedKwh,
      kwhDelivered,
      meterOverride: Boolean(s.meter_override),
      disputeNotes: s.dispute_notes ?? undefined,
      tariffEtbPerKwh: tariff,
      serviceFeeEtb: Number(station?.service_fee_etb ?? 0),
      totalEtb: Number(pay?.total_amount_etb ?? kwhDelivered * tariff),
      sessionStatus: s.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE',
      paymentId: pay?.id ? String(pay.id) : undefined,
      paymentMethod: 'Telebirr',
      paymentStatus: ((pay?.payment_status as PaymentStatus) ?? 'UNPAID'),
      telebirrMerchantCode: station?.telebirr_merchant_code ? String(station.telebirr_merchant_code) : undefined,
      telebirrTxRef: pay?.telebirr_tx_ref ? String(pay.telebirr_tx_ref) : undefined,
      telebirrPhone: pay?.telebirr_phone ? String(pay.telebirr_phone) : undefined,
      confirmedBy: pay?.confirmed_by ? String(pay.confirmed_by) : undefined,
      confirmedAt: pay?.confirmed_at ? String(pay.confirmed_at) : undefined,
    };
  });

  const notifications: AppNotification[] = (notifsRes.data ?? []).map((n) => ({
    id: n.id,
    userId: n.user_id ?? 'all',
    roleTarget: n.role_target ? roleFromDb(n.role_target) : undefined,
    title: n.title,
    message: n.message,
    type: n.type as AppNotification['type'],
    stationId: n.station_id ?? undefined,
    createdAt: n.created_at,
    read: Boolean(n.read),
  }));

  return {users, places, overlays, queues, sessions, notifications};
}

/**
 * Subscribe to cross-device live updates via Supabase Realtime (when configured),
 * or cross-tab updates via BroadcastChannel (in local demo mode).
 */
export function subscribeStoreSync(onSync: () => void): () => void {
  if (supabase) {
    const rtChannel = supabase
      .channel('chargeaddis-live')
      .on('postgres_changes', {event: '*', schema: 'public', table: 'stations'}, onSync)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'charge_points'}, onSync)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'queue_entries'}, onSync)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'charging_sessions'}, onSync)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'payment_records'}, onSync)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'notifications'}, onSync)
      .subscribe();

    return () => {
      void supabase?.removeChannel(rtChannel);
    };
  }

  const ch = getChannel();
  const handleMessage = () => onSync();
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) onSync();
  };
  ch?.addEventListener('message', handleMessage);
  window.addEventListener('storage', handleStorage);
  return () => {
    ch?.removeEventListener('message', handleMessage);
    window.removeEventListener('storage', handleStorage);
  };
}

// Local helpers for SRS/SDS queue & notification logic
function recalculateLocalQueues(store: PersistedStore, stationId: string): void {
  const overlay = store.overlays[stationId];
  const chargers = overlay?.chargers ?? [];
  const byConn = new Map<ConnectorType, QueueEntry[]>();

  store.queues
    .filter((q) => q.stationId === stationId && (q.status === 'waiting' || q.status === 'notified'))
    .sort((a, b) => new Date(a.effectiveTimestamp).getTime() - new Date(b.effectiveTimestamp).getTime())
    .forEach((entry) => {
      const list = byConn.get(entry.connectorType) ?? [];
      list.push(entry);
      byConn.set(entry.connectorType, list);
    });

  byConn.forEach((list, conn) => {
    list.forEach((entry, idx) => {
      entry.position = idx + 1;
      entry.estimatedWaitMin =
        entry.status === 'notified' ? 0 : estimateWaitMinutes(chargers, idx, conn);
    });
  });
}

function pushLocalNotif(
  store: PersistedStore,
  notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
): void {
  store.notifications = [
    {
      ...notif,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      read: false,
    },
    ...store.notifications,
  ].slice(0, 50);
}

function assignNextLocalFifoOrFree(
  store: PersistedStore,
  stationId: string,
  slot: ChargerSlot
): void {
  const place = store.places.find((p) => p.placeId === stationId);
  const nextWaiting = store.queues
    .filter(
      (q) =>
        q.stationId === stationId &&
        q.connectorType === slot.connectorType &&
        q.status === 'waiting'
    )
    .sort((a, b) => new Date(a.effectiveTimestamp).getTime() - new Date(b.effectiveTimestamp).getTime())[0];

  const nowIso = new Date().toISOString();
  slot.activeSessionId = undefined;

  if (nextWaiting && place) {
    const expiresIso = new Date(Date.now() + GRACE_PERIOD_MINUTES * 60000).toISOString();
    slot.status = 'held';
    slot.activeDriverId = nextWaiting.driverId;
    slot.activeDriverName = nextWaiting.driverName;
    slot.activeDriverPhone = nextWaiting.driverPhone;
    slot.expectedFinishAt = expiresIso;
    slot.updatedAt = nowIso;

    nextWaiting.status = 'notified';
    nextWaiting.assignedChargerId = slot.id;
    nextWaiting.assignedSlotLabel = slot.label;
    nextWaiting.notifiedAt = nowIso;
    nextWaiting.graceExpiresAt = expiresIso;
    nextWaiting.estimatedWaitMin = 0;

    pushLocalNotif(store, {
      userId: nextWaiting.driverId,
      title: `It's your turn at ${place.name}`,
      message: `${slot.label} (${slot.connectorType} · ${slot.powerKw} kW) is HELD for you for 10 minutes.`,
      type: 'turn_ready',
      stationId,
    });
  } else {
    slot.status = 'available';
    slot.activeDriverId = undefined;
    slot.activeDriverName = undefined;
    slot.activeDriverPhone = undefined;
    slot.expectedFinishAt = undefined;
    slot.updatedAt = nowIso;

    if (place) {
      pushLocalNotif(store, {
        userId: 'all',
        roleTarget: 'driver',
        title: `Charger open at ${place.name}`,
        message: `${slot.label} (${slot.connectorType} · ${slot.powerKw} kW) is now available.`,
        type: 'slot_vacant',
        stationId,
      });
    }
  }
}

export const evcsApi = {
  // Restore current Supabase Auth session if configured
  async getCurrentAuthUser(): Promise<User | null> {
    if (supabase) {
      const {data} = await supabase.auth.getUser();
      if (!data.user) return null;
      const {data: profile} = await supabase
        .from('users')
        .select('*')
        .eq('id', data.user.id)
        .maybeSingle();
      if (!profile) {
        return {
          id: data.user.id,
          name: (data.user.user_metadata?.full_name as string) || data.user.email || 'User',
          email: data.user.email ?? '',
          phone: (data.user.user_metadata?.phone_number as string) || '',
          role: 'driver',
          createdAt: data.user.created_at,
        };
      }
      return {
        id: profile.id,
        name: profile.full_name,
        email: profile.email,
        phone: profile.phone_number ?? '',
        role: roleFromDb(profile.role),
        vehicleModel: profile.vehicle_model ?? undefined,
        batteryCapacityKwh: profile.battery_capacity_kwh ? Number(profile.battery_capacity_kwh) : undefined,
        preferredConnector: (profile.preferred_connector as ConnectorType) ?? undefined,
        assignedStationId: profile.assigned_station_id ?? undefined,
        createdAt: profile.created_at,
      };
    }

    const savedId = getSavedUserId();
    if (!savedId) return null;
    const store = loadLocalStore();
    return store.users.find((u) => u.id === savedId) ?? null;
  },

  async login(email: string, password: string): Promise<User> {
    if (supabase) {
      const {data, error} = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'Invalid email or password.');
      }
      const user = await this.getCurrentAuthUser();
      if (!user) throw new Error('Account profile could not be loaded.');
      return user;
    }

    const store = loadLocalStore();
    const user = store.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) {
      throw new Error('No demo account found for that email. Try a quick demo button or register.');
    }
    saveCurrentUserId(user.id);
    return user;
  },

  async loginAsRole(role: UserRole): Promise<User> {
    if (supabase) {
      const demoEmail =
        role === 'admin'
          ? 'admin@chargeaddis.et'
          : role === 'attendant'
            ? 'attendant@chargeaddis.et'
            : 'driver@chargeaddis.et';
      const demoPassword =
        (import.meta.env.VITE_DEMO_PASSWORD as string | undefined) || 'ChargeAddis123!';
      try {
        return await this.login(demoEmail, demoPassword);
      } catch {
        throw new Error(
          `Create demo user "${demoEmail}" (password: ${demoPassword}) in Supabase Auth to use this quick button, or sign in with your own account.`
        );
      }
    }

    const store = loadLocalStore();
    const user = store.users.find((u) => u.role === role) ?? store.users[0];
    saveCurrentUserId(user.id);
    return user;
  },

  async registerDriver(payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    vehicleModel: string;
    batteryCapacityKwh: number;
    preferredConnector: ConnectorType;
  }): Promise<User> {
    if (supabase) {
      const {data, error} = await supabase.auth.signUp({
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
        options: {
          data: {
            full_name: payload.name.trim(),
            phone_number: payload.phone.trim(),
            vehicle_model: payload.vehicleModel.trim() || 'Electric Vehicle',
            battery_capacity_kwh: payload.batteryCapacityKwh || 60,
            preferred_connector: payload.preferredConnector,
          },
        },
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'Registration failed.');
      }
      if (!data.session) {
        throw new Error('Account created! Please check your email to confirm before signing in.');
      }
      const user = await this.getCurrentAuthUser();
      if (!user) throw new Error('Profile created; please sign in.');
      return user;
    }

    const store = loadLocalStore();
    const email = payload.email.trim().toLowerCase();
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('An account with this email already exists.');
    }
    const newUser: User = {
      id: `usr-${Date.now()}`,
      name: payload.name.trim(),
      email,
      phone: payload.phone.trim(),
      role: 'driver',
      vehicleModel: payload.vehicleModel.trim() || 'Electric Vehicle',
      batteryCapacityKwh: payload.batteryCapacityKwh || 60,
      preferredConnector: payload.preferredConnector,
      createdAt: new Date().toISOString(),
    };
    store.users = [newUser, ...store.users];
    saveLocalStore(store, 'user_registered');
    saveCurrentUserId(newUser.id);
    return newUser;
  },

  async logout(): Promise<void> {
    if (supabase) {
      await supabase.auth.signOut();
      return;
    }
    saveCurrentUserId(null);
  },

  async fetchStore(): Promise<PersistedStore> {
    if (supabase) return fetchSupabaseStore();
    return loadLocalStore();
  },

  async updateSlotStatus(
    stationId: string,
    slotId: string,
    status: SlotStatus,
    expectedFinishMinutes?: number
  ): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('attendant_update_charge_point_status', {
        p_charger_id: slotId,
        p_status: slotStatusToDb(status),
        p_expected_finish_minutes: expectedFinishMinutes ?? null,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const slot = store.overlays[stationId]?.chargers.find((c) => c.id === slotId);
    if (!slot) return store;

    if (status === 'available') {
      assignNextLocalFifoOrFree(store, stationId, slot);
    } else if (status === 'out_of_service') {
      slot.status = 'out_of_service';
      slot.activeDriverId = undefined;
      slot.activeDriverName = undefined;
      slot.activeDriverPhone = undefined;
      slot.expectedFinishAt = undefined;
      slot.updatedAt = new Date().toISOString();
    } else {
      const mins = expectedFinishMinutes ?? (status === 'held' ? GRACE_PERIOD_MINUTES : 50);
      slot.status = status;
      slot.expectedFinishAt = new Date(Date.now() + mins * 60000).toISOString();
      slot.updatedAt = new Date().toISOString();
    }

    recalculateLocalQueues(store, stationId);
    saveLocalStore(store, 'slot_updated');
    return store;
  },

  /**
   * Conditional FIFO Queue Join (FR-02, FR-03)
   */
  async joinQueue(
    stationId: string,
    driver: User,
    connectorType: ConnectorType
  ): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('join_fifo_queue', {
        p_station_id: stationId,
        p_connector_type: connectorType,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const place = store.places.find((p) => p.placeId === stationId);
    const overlay = store.overlays[stationId];
    if (!place || !overlay) throw new Error('Station not found.');

    if (
      store.queues.some(
        (q) => q.driverId === driver.id && (q.status === 'waiting' || q.status === 'notified')
      )
    ) {
      throw new Error('You already hold an active queue reservation.');
    }

    // FR-02: Conditional activation — only when ALL matching operational chargers are occupied/held
    const matching = overlay.chargers.filter(
      (c) => c.connectorType === connectorType && c.status !== 'out_of_service'
    );
    if (matching.length === 0) {
      throw new Error(`No operational ${connectorType} chargers at this station right now.`);
    }
    if (matching.some((c) => c.status === 'available')) {
      throw new Error(
        `Open ${connectorType} charger(s) are available now — no queue needed. Head straight to the station.`
      );
    }

    const nowIso = new Date().toISOString();
    store.queues.push({
      id: `q-${Date.now()}`,
      stationId,
      stationName: place.name,
      driverId: driver.id,
      driverName: driver.name,
      driverPhone: driver.phone,
      vehicle: driver.vehicleModel || 'Electric Vehicle',
      connectorType,
      joinedAt: nowIso,
      effectiveTimestamp: nowIso,
      noShowCount: 0,
      status: 'waiting',
      estimatedWaitMin: 25,
      position: 1,
    });

    recalculateLocalQueues(store, stationId);
    pushLocalNotif(store, {
      userId: driver.id,
      title: 'Joined FIFO queue',
      message: `Joined ${connectorType} queue at ${place.name}. A 10-minute grace hold starts when a charger frees.`,
      type: 'system',
      stationId,
    });
    saveLocalStore(store, 'queue_joined');
    return store;
  },

  async leaveQueue(entryId: string): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('driver_cancel_fifo_queue', {
        p_queue_id: entryId,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const entry = store.queues.find((q) => q.id === entryId);
    if (!entry) return store;
    const heldChargerId = entry.assignedChargerId;
    entry.status = 'cancelled';
    entry.assignedChargerId = undefined;
    entry.graceExpiresAt = undefined;

    // If they had a held charger, immediately release it to the next FIFO driver
    if (heldChargerId) {
      const slot = store.overlays[entry.stationId]?.chargers.find((c) => c.id === heldChargerId);
      if (slot && slot.status === 'held') {
        assignNextLocalFifoOrFree(store, entry.stationId, slot);
      }
    }

    recalculateLocalQueues(store, entry.stationId);
    saveLocalStore(store, 'queue_cancelled');
    return store;
  },

  /**
   * Call/notify a specific waiting driver (fixes old AttendantView bug) or top FIFO driver.
   */
  async callDriverInQueue(stationId: string, entryId?: string): Promise<PersistedStore> {
    if (supabase) {
      const {data: chargers} = await supabase
        .from('charge_points')
        .select('id, status, connector_type')
        .eq('station_id', stationId)
        .eq('status', 'AVAILABLE');
      const open = chargers?.[0];
      if (!open) {
        throw new Error('Free up a charger bay first so it can be held for 10 minutes.');
      }
      const {error} = await supabase.rpc('attendant_update_charge_point_status', {
        p_charger_id: open.id,
        p_status: 'AVAILABLE',
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const place = store.places.find((p) => p.placeId === stationId);
    const overlay = store.overlays[stationId];
    if (!place || !overlay) return store;

    const target = entryId
      ? store.queues.find((q) => q.id === entryId && q.status === 'waiting')
      : store.queues
          .filter((q) => q.stationId === stationId && q.status === 'waiting')
          .sort((a, b) => new Date(a.effectiveTimestamp).getTime() - new Date(b.effectiveTimestamp).getTime())[0];

    if (!target) return store;

    const matchingSlot =
      overlay.chargers.find(
        (c) => c.connectorType === target.connectorType && c.status === 'available'
      ) ??
      overlay.chargers.find((c) => c.connectorType === target.connectorType && c.status !== 'out_of_service');

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + GRACE_PERIOD_MINUTES * 60000).toISOString();
    target.status = 'notified';
    target.notifiedAt = nowIso;
    target.graceExpiresAt = expiresIso;
    target.assignedChargerId = matchingSlot?.id;
    target.assignedSlotLabel = matchingSlot?.label ?? 'Next open port';
    target.estimatedWaitMin = 0;

    if (matchingSlot && matchingSlot.status === 'available') {
      matchingSlot.status = 'held';
      matchingSlot.activeDriverId = target.driverId;
      matchingSlot.activeDriverName = target.driverName;
      matchingSlot.activeDriverPhone = target.driverPhone;
      matchingSlot.expectedFinishAt = expiresIso;
      matchingSlot.updatedAt = nowIso;
    }

    pushLocalNotif(store, {
      userId: target.driverId,
      title: `It's your turn at ${place.name}`,
      message: `${target.assignedSlotLabel} is HELD for ${target.vehicle} for 10 minutes.`,
      type: 'turn_ready',
      stationId,
    });

    recalculateLocalQueues(store, stationId);
    saveLocalStore(store, 'queue_called');
    return store;
  },

  /**
   * 10-Min Grace Timeout / No-Show Escalation (FR-05):
   *   Strike 1 (noShowCount 0 -> 1): re-queue at back of FIFO line.
   *   Strike 2 (noShowCount 1 -> 2): permanently remove from queue.
   */
  async markNoShow(queueId: string): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('attendant_mark_no_show', {
        p_queue_id: queueId,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const entry = store.queues.find((q) => q.id === queueId);
    if (!entry) return store;

    const heldChargerId = entry.assignedChargerId;
    const place = store.places.find((p) => p.placeId === entry.stationId);

    if (entry.noShowCount === 0) {
      entry.noShowCount = 1;
      entry.status = 'waiting';
      entry.assignedChargerId = undefined;
      entry.assignedSlotLabel = undefined;
      entry.notifiedAt = undefined;
      entry.graceExpiresAt = undefined;
      entry.effectiveTimestamp = new Date().toISOString();

      pushLocalNotif(store, {
        userId: entry.driverId,
        title: 'Missed 10-min grace window (Strike 1/2)',
        message: `Moved to the back of the queue at ${place?.name ?? 'station'}. A second no-show removes your spot.`,
        type: 'no_show',
        stationId: entry.stationId,
      });
    } else {
      entry.noShowCount = 2;
      entry.status = 'removed';
      entry.assignedChargerId = undefined;
      entry.assignedSlotLabel = undefined;
      entry.graceExpiresAt = undefined;

      pushLocalNotif(store, {
        userId: entry.driverId,
        title: 'Removed from queue (Strike 2/2)',
        message: `Two consecutive missed arrival windows at ${place?.name ?? 'station'}.`,
        type: 'no_show',
        stationId: entry.stationId,
      });
    }

    if (heldChargerId) {
      const slot = store.overlays[entry.stationId]?.chargers.find((c) => c.id === heldChargerId);
      if (slot && slot.status === 'held') {
        assignNextLocalFifoOrFree(store, entry.stationId, slot);
      }
    }

    recalculateLocalQueues(store, entry.stationId);
    saveLocalStore(store, 'queue_no_show');
    return store;
  },

  /**
   * Attendant confirms driver arrival (from HELD) or starts a walk-in session.
   */
  async startChargingSession(
    stationId: string,
    chargerId: string,
    options?: {driverId?: string; driverName?: string; driverPhone?: string; queueId?: string; attendantId?: string}
  ): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('attendant_start_session', {
        p_charger_id: chargerId,
        p_driver_id: options?.driverId ?? null,
        p_driver_phone: options?.driverPhone ?? null,
        p_queue_id: options?.queueId ?? null,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const place = store.places.find((p) => p.placeId === stationId);
    const overlay = store.overlays[stationId];
    const slot = overlay?.chargers.find((c) => c.id === chargerId);
    if (!place || !overlay || !slot) throw new Error('Charger bay not found.');

    const matchedQueue = options?.queueId
      ? store.queues.find((q) => q.id === options.queueId)
      : store.queues.find((q) => q.assignedChargerId === chargerId && q.status === 'notified');

    const driverId = options?.driverId ?? matchedQueue?.driverId ?? slot.activeDriverId;
    const driver = driverId ? store.users.find((u) => u.id === driverId) : undefined;
    const maxCdr = store.sessions.reduce((max, s) => Math.max(max, s.cdrNumber || 8800), 8843);
    const sessionId = `ses-${Date.now()}`;
    const nowIso = new Date().toISOString();

    store.sessions.unshift({
      id: sessionId,
      cdrNumber: maxCdr + 1,
      stationId,
      stationName: place.name,
      slotId: slot.id,
      slotLabel: slot.label,
      connectorType: slot.connectorType,
      powerKw: slot.powerKw,
      driverId,
      driverName: options?.driverName ?? driver?.name ?? matchedQueue?.driverName ?? 'Walk-in Driver',
      driverPhone: options?.driverPhone ?? driver?.phone ?? matchedQueue?.driverPhone,
      attendantId: options?.attendantId,
      queueId: matchedQueue?.id,
      vehicle: driver?.vehicleModel ?? matchedQueue?.vehicle ?? 'Electric Vehicle',
      startedAt: nowIso,
      kwhDelivered: 0,
      meterOverride: false,
      tariffEtbPerKwh: overlay.tariffEtbPerKwh,
      serviceFeeEtb: overlay.serviceFeeEtb,
      totalEtb: 0,
      sessionStatus: 'ACTIVE',
      paymentMethod: 'Telebirr',
      paymentStatus: 'UNPAID',
      telebirrMerchantCode: overlay.telebirrMerchantCode,
    });

    if (matchedQueue) {
      matchedQueue.status = 'fulfilled';
      matchedQueue.assignedChargerId = undefined;
      matchedQueue.graceExpiresAt = undefined;
    }

    slot.status = 'occupied';
    slot.activeDriverId = driverId;
    slot.activeDriverName = driver?.name ?? matchedQueue?.driverName ?? options?.driverName ?? 'Walk-in Driver';
    slot.activeDriverPhone = driver?.phone ?? matchedQueue?.driverPhone ?? options?.driverPhone;
    slot.activeSessionId = sessionId;
    slot.expectedFinishAt = new Date(Date.now() + 50 * 60000).toISOString();
    slot.updatedAt = nowIso;

    recalculateLocalQueues(store, stationId);
    saveLocalStore(store, 'session_started');
    return store;
  },

  /**
   * Attendant Finalizes CDR with Raw vs Verified kWh & IMMEDIATELY frees the port (FR-08..FR-10).
   */
  async finalizeCdrAndFreePort(payload: {
    sessionId: string;
    rawMeterKwh: number;
    verifiedKwh: number;
    disputeNotes?: string;
    flagUnpaid: boolean;
    attendantId?: string;
  }): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('attendant_finalize_cdr', {
        p_session_id: payload.sessionId,
        p_raw_meter_kwh: payload.rawMeterKwh,
        p_verified_kwh: payload.verifiedKwh,
        p_dispute_notes: payload.disputeNotes ?? null,
        p_flag_unpaid: payload.flagUnpaid,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const session = store.sessions.find((s) => s.id === payload.sessionId);
    if (!session) throw new Error('Charging session not found.');

    const nowIso = new Date().toISOString();
    const isOverride = Math.abs(payload.rawMeterKwh - payload.verifiedKwh) > 0.05;
    const totalEtb = Number(
      (payload.verifiedKwh * session.tariffEtbPerKwh + session.serviceFeeEtb).toFixed(2)
    );
    const txRef = generateTelebirrRef(session.cdrNumber);

    session.endedAt = nowIso;
    session.rawMeterKwh = Number(payload.rawMeterKwh.toFixed(2));
    session.verifiedKwh = Number(payload.verifiedKwh.toFixed(2));
    session.kwhDelivered = Number(payload.verifiedKwh.toFixed(2));
    session.meterOverride = isOverride;
    session.disputeNotes = payload.disputeNotes?.trim() || undefined;
    session.attendantId = payload.attendantId;
    session.totalEtb = totalEtb;
    session.sessionStatus = 'COMPLETED';
    session.paymentId = `pay-${session.cdrNumber}`;
    session.paymentMethod = 'Telebirr';
    session.paymentStatus = payload.flagUnpaid ? 'FLAGGED_UNPAID' : 'UNPAID';
    session.telebirrTxRef = txRef;

    // Immediately reopen port or hand off to top FIFO driver (decoupled from Telebirr confirmation!)
    const slot = store.overlays[session.stationId]?.chargers.find((c) => c.id === session.slotId);
    if (slot) {
      assignNextLocalFifoOrFree(store, session.stationId, slot);
    }

    if (session.driverId) {
      pushLocalNotif(store, {
        userId: session.driverId,
        title: `CDR #${session.cdrNumber} ready for Telebirr`,
        message: `Verified: ${session.verifiedKwh.toFixed(2)} kWh · Due: ${totalEtb.toFixed(2)} ETB (Ref: ${txRef}).`,
        type: 'payment',
        stationId: session.stationId,
      });
    }

    recalculateLocalQueues(store, session.stationId);
    saveLocalStore(store, 'cdr_finalized');
    return store;
  },

  /**
   * Manual Telebirr reconciliation (FR-11): UNPAID / FLAGGED_UNPAID -> PAID
   */
  async reconcileTelebirrPayment(payload: {
    sessionId: string;
    paymentId?: string;
    status: PaymentStatus;
    telebirrTxRef?: string;
    confirmedBy?: string;
  }): Promise<PersistedStore> {
    if (supabase && payload.paymentId) {
      const {error} = await supabase.rpc('reconcile_telebirr_payment', {
        p_payment_id: payload.paymentId,
        p_status: payload.status,
        p_telebirr_tx_ref: payload.telebirrTxRef ?? null,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const session = store.sessions.find((s) => s.id === payload.sessionId);
    if (!session) throw new Error('CDR not found.');

    session.paymentStatus = payload.status;
    if (payload.telebirrTxRef?.trim()) {
      session.telebirrTxRef = payload.telebirrTxRef.trim();
    }
    if (payload.status === 'PAID') {
      session.confirmedBy = payload.confirmedBy;
      session.confirmedAt = new Date().toISOString();
    }

    saveLocalStore(store, 'payment_reconciled');
    return store;
  },

  async addStation(payload: {
    name: string;
    address: string;
    location: {lat: number; lng: number};
    googlePlaceId?: string;
    operatorName: string;
    tariffEtbPerKwh: number;
    telebirrMerchantCode: string;
    bayCount: number;
    defaultConnector: ConnectorType;
    defaultPowerKw: number;
    operatingHours: string;
  }): Promise<PersistedStore> {
    if (supabase) {
      const {data: stationRow, error: sErr} = await supabase
        .from('stations')
        .insert({
          google_place_id: payload.googlePlaceId ?? null,
          name: payload.name,
          location_address: payload.address,
          latitude: payload.location.lat,
          longitude: payload.location.lng,
          operator_name: payload.operatorName.trim() || 'EV Charge Network',
          tariff_per_kwh: payload.tariffEtbPerKwh,
          telebirr_merchant_code: payload.telebirrMerchantCode.trim() || 'TB-EV-NEW',
          is_active: true,
        })
        .select()
        .single();
      if (sErr || !stationRow) throw new Error(sErr?.message || 'Failed to add station.');

      const chargerRows = Array.from(
        {length: Math.max(1, Math.min(12, payload.bayCount))},
        (_, idx) => ({
          station_id: stationRow.id,
          charger_code: `CH-${String(idx + 1).padStart(2, '0')}`,
          connector_type: idx === 0 ? payload.defaultConnector : idx % 2 === 0 ? 'CCS2' : 'GB/T',
          power_rating_kw: payload.defaultPowerKw,
          control_mode: 'MANUAL',
          status: 'AVAILABLE',
        })
      );
      const {error: cErr} = await supabase.from('charge_points').insert(chargerRows);
      if (cErr) throw new Error(cErr.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const id = payload.googlePlaceId || `stn-${Date.now()}`;
    const place: PlaceSnapshot = {
      placeId: id,
      name: payload.name,
      address: payload.address,
      location: payload.location,
    };
    const chargers: ChargerSlot[] = Array.from(
      {length: Math.max(1, Math.min(12, payload.bayCount))},
      (_, idx) => ({
        id: `${id}-ch-${idx + 1}`,
        stationId: id,
        label: `CH-${String(idx + 1).padStart(2, '0')}`,
        connectorType: idx === 0 ? payload.defaultConnector : idx % 2 === 0 ? 'CCS2' : 'GB/T',
        powerKw: payload.defaultPowerKw,
        speedTier: speedTierFromKw(payload.defaultPowerKw),
        controlMode: 'MANUAL',
        status: 'available',
        updatedAt: new Date().toISOString(),
      })
    );
    store.places = [place, ...store.places];
    store.overlays[id] = {
      placeId: id,
      operatorName: payload.operatorName.trim() || 'EV Charge Network',
      tariffEtbPerKwh: payload.tariffEtbPerKwh,
      serviceFeeEtb: 0,
      telebirrMerchantCode: payload.telebirrMerchantCode.trim() || 'TB-EV-NEW',
      paymentMethods: ['Telebirr'],
      operatingHours: payload.operatingHours || '06:00 – 23:00 EAT',
      isTeleEvPartner: true,
      isActive: true,
      chargers,
      addedByAdmin: true,
    };
    saveLocalStore(store, 'station_added');
    return store;
  },

  async updateStationSettings(
    stationId: string,
    payload: {
      operatorName: string;
      tariffEtbPerKwh: number;
      serviceFeeEtb: number;
      telebirrMerchantCode: string;
      openTime: string;
      closeTime: string;
    }
  ): Promise<PersistedStore> {
    if (supabase) {
      const {data, error} = await supabase
        .from('stations')
        .update({
          operator_name: payload.operatorName.trim(),
          tariff_per_kwh: payload.tariffEtbPerKwh,
          service_fee_etb: payload.serviceFeeEtb,
          telebirr_merchant_code: payload.telebirrMerchantCode.trim(),
          open_time: payload.openTime,
          close_time: payload.closeTime,
        })
        .eq('id', stationId)
        .select('id')
        .maybeSingle();
      if (error || !data) {
        throw new Error(error?.message || 'Station not found or access denied.');
      }
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const overlay = store.overlays[stationId];
    if (!overlay) throw new Error('Station not found.');
    overlay.operatorName = payload.operatorName.trim();
    overlay.tariffEtbPerKwh = payload.tariffEtbPerKwh;
    overlay.serviceFeeEtb = payload.serviceFeeEtb;
    overlay.telebirrMerchantCode = payload.telebirrMerchantCode.trim();
    overlay.openTime = payload.openTime;
    overlay.closeTime = payload.closeTime;
    overlay.operatingHours = `${payload.openTime} – ${payload.closeTime} EAT`;
    saveLocalStore(store, 'station_settings_updated');
    return store;
  },

  async updateUserRole(
    userId: string,
    role: UserRole,
    assignedStationId?: string
  ): Promise<PersistedStore> {
    if (supabase) {
      const {error} = await supabase.rpc('admin_update_user_role', {
        p_user_id: userId,
        p_role: roleToDb(role),
        p_assigned_station_id: role === 'attendant' ? assignedStationId ?? null : null,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return store;
    user.role = role;
    user.assignedStationId = role === 'attendant' ? assignedStationId : undefined;
    saveLocalStore(store, 'user_updated');
    return store;
  },

  async markAllNotificationsRead(userId: string, role: UserRole): Promise<PersistedStore> {
    if (supabase) {
      await supabase
        .from('notifications')
        .update({read: true})
        .or(`user_id.eq.${userId},and(user_id.is.null,role_target.eq.${roleToDb(role)}),and(user_id.is.null,role_target.is.null)`);
      return fetchSupabaseStore();
    }

    const store = loadLocalStore();
    store.notifications = store.notifications.map((n) =>
      n.userId === 'all' || n.userId === userId || n.roleTarget === role
        ? {...n, read: true}
        : n
    );
    saveLocalStore(store, 'notifications_read');
    return store;
  },

  resetDemoData(): PersistedStore {
    const seeded = createInitialStore();
    saveLocalStore(seeded, 'store_reset');
    return seeded;
  },
};
