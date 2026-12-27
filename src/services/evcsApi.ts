import type {
  AppNotification,
  ChargerSlot,
  ChargingSession,
  ConnectorType,
  PaymentMethod,
  PlaceSnapshot,
  QueueEntry,
  SlotStatus,
  StationOverlay,
  User,
  UserRole,
} from '../types/evcs';
import {
  buildInitialOverlayForPlace,
  estimateWaitMinutes,
  generateTransactionRef,
  speedTierFromKw,
} from './evcsMath';

/**
 * Frontend-only API adapter backed by localStorage and BroadcastChannel.
 *
 * Designed as a drop-in async contract mirroring future backend REST/WebSocket
 * endpoints (e.g., POST /api/auth/login, PATCH /api/stations/:id/slots/:slotId,
 * POST /api/queues, Socket.IO room events). Zero backend code is required to run.
 */

const STORAGE_KEY = 'chargeaddis_store_v1';
const SESSION_USER_KEY = 'chargeaddis_current_user_v1';
const CHANNEL_NAME = 'chargeaddis_sync_v1';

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
    preferredConnector: 'GB/T',
    createdAt: '2026-10-12T08:00:00.000Z',
  },
  {
    id: 'usr-attendant-1',
    name: 'Bitaniya Shiferaw',
    email: 'attendant@chargeaddis.et',
    phone: '+251 92 345 6789',
    role: 'attendant',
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

function createSeededSessions(): ChargingSession[] {
  const now = Date.now();
  const hour = 3600 * 1000;
  return [
    {
      id: 'ses-hist-1',
      stationId: 'hub-sample-1',
      stationName: 'Recent Addis EV Session',
      slotId: 'slot-01',
      slotLabel: 'Bay 01',
      connectorType: 'CCS2',
      powerKw: 180,
      driverId: 'usr-driver-2',
      driverName: 'Bernabas Abraham',
      vehicle: 'Volkswagen ID.4',
      startedAt: new Date(now - 26 * hour).toISOString(),
      endedAt: new Date(now - 25.3 * hour).toISOString(),
      targetSocPct: 90,
      startSocPct: 24,
      currentSocPct: 90,
      kwhDelivered: 42.6,
      tariffEtbPerKwh: 14.5,
      serviceFeeEtb: 15,
      totalEtb: 632.7,
      status: 'paid',
      paymentMethod: 'Telebirr',
      transactionRef: 'TB-4102-A98F31',
      telebirrPhone: '+251 94 567 8901',
      paidAt: new Date(now - 25.25 * hour).toISOString(),
    },
    {
      id: 'ses-hist-2',
      stationId: 'hub-sample-2',
      stationName: 'Recent Addis EV Session',
      slotId: 'slot-02',
      slotLabel: 'Bay 02',
      connectorType: 'GB/T',
      powerKw: 120,
      driverId: 'usr-driver-1',
      driverName: 'Amha Tadesse',
      vehicle: 'BYD Yuan Plus (Atto 3)',
      startedAt: new Date(now - 19 * hour).toISOString(),
      endedAt: new Date(now - 18.4 * hour).toISOString(),
      targetSocPct: 85,
      startSocPct: 31,
      currentSocPct: 85,
      kwhDelivered: 32.7,
      tariffEtbPerKwh: 14.5,
      serviceFeeEtb: 15,
      totalEtb: 489.15,
      status: 'paid',
      paymentMethod: 'Telebirr',
      transactionRef: 'TB-3829-C71B04',
      telebirrPhone: '+251 91 234 5678',
      paidAt: new Date(now - 18.35 * hour).toISOString(),
    },
    {
      id: 'ses-hist-3',
      stationId: 'hub-sample-3',
      stationName: 'Recent Addis EV Session',
      slotId: 'slot-03',
      slotLabel: 'Bay 03',
      connectorType: 'CCS2',
      powerKw: 250,
      driverId: 'usr-driver-3',
      driverName: 'Reyyan Tesfaye',
      vehicle: 'Hyundai Ioniq 5',
      startedAt: new Date(now - 7 * hour).toISOString(),
      endedAt: new Date(now - 6.55 * hour).toISOString(),
      targetSocPct: 80,
      startSocPct: 18,
      currentSocPct: 80,
      kwhDelivered: 45.0,
      tariffEtbPerKwh: 14.5,
      serviceFeeEtb: 15,
      totalEtb: 667.5,
      status: 'paid',
      paymentMethod: 'NFC Tap',
      transactionRef: 'NFC-7714-E20D99',
      paidAt: new Date(now - 6.5 * hour).toISOString(),
    },
    {
      id: 'ses-hist-4',
      stationId: 'hub-sample-1',
      stationName: 'Recent Addis EV Session',
      slotId: 'slot-01',
      slotLabel: 'Bay 01',
      connectorType: 'Type 2',
      powerKw: 22,
      driverId: 'usr-driver-2',
      driverName: 'Bernabas Abraham',
      vehicle: 'Volkswagen ID.4',
      startedAt: new Date(now - 4 * hour).toISOString(),
      endedAt: new Date(now - 2.9 * hour).toISOString(),
      targetSocPct: 95,
      startSocPct: 58,
      currentSocPct: 95,
      kwhDelivered: 24.1,
      tariffEtbPerKwh: 13.0,
      serviceFeeEtb: 10,
      totalEtb: 323.3,
      status: 'paid',
      paymentMethod: 'Bank Card',
      transactionRef: 'CRD-9032-B44C12',
      paidAt: new Date(now - 2.85 * hour).toISOString(),
    },
  ];
}

function createInitialStore(): PersistedStore {
  return {
    users: DEMO_USERS,
    places: [],
    overlays: {},
    queues: [],
    sessions: createSeededSessions(),
    notifications: [
      {
        id: 'notif-welcome',
        userId: 'all',
        title: 'Welcome to ChargeAddis',
        message:
          'Open Driver and Attendant views in two tabs to experience live cross-tab availability sync and queue turn alerts.',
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

export function loadStore(): PersistedStore {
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
      places: Array.isArray(parsed.places) ? parsed.places : [],
      overlays: parsed.overlays ?? {},
      queues: Array.isArray(parsed.queues) ? parsed.queues : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : createSeededSessions(),
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    };
  } catch {
    return createInitialStore();
  }
}

export function saveStore(store: PersistedStore, eventType = 'store_updated'): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota failures in restricted browsing contexts.
  }
  try {
    getChannel()?.postMessage({type: eventType, timestamp: Date.now()});
  } catch {
    // Ignore BroadcastChannel failures.
  }
}

export function subscribeStoreSync(onSync: () => void): () => void {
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

export function getSavedUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_USER_KEY);
  } catch {
    return null;
  }
}

export function saveCurrentUserId(userId: string | null): void {
  try {
    if (userId) {
      localStorage.setItem(SESSION_USER_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_USER_KEY);
    }
  } catch {
    // Ignore storage failures.
  }
}

function recalculateQueuePositions(store: PersistedStore, stationId: string): void {
  const overlay = store.overlays[stationId];
  const chargers = overlay?.chargers ?? [];
  const waiting = store.queues
    .filter(
      (q) =>
        q.stationId === stationId &&
        (q.status === 'waiting' || q.status === 'notified')
    )
    .sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());

  waiting.forEach((entry, index) => {
    entry.position = index + 1;
    entry.estimatedWaitMin =
      entry.status === 'notified' ? 0 : estimateWaitMinutes(chargers, index);
  });
}

function pushNotification(
  store: PersistedStore,
  notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
): AppNotification {
  const created: AppNotification = {
    ...notif,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    read: false,
  };
  store.notifications = [created, ...store.notifications].slice(0, 40);
  return created;
}

/**
 * Frontend API client mirroring future REST endpoints.
 */
export const evcsApi = {
  // POST /api/auth/login
  async login(email: string, _password: string): Promise<User> {
    const store = loadStore();
    const normalized = email.trim().toLowerCase();
    const user = store.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) {
      throw new Error('No account found for that email. Try a demo account or register.');
    }
    saveCurrentUserId(user.id);
    return user;
  },

  // POST /api/auth/demo-login
  async loginAsRole(role: UserRole): Promise<User> {
    const store = loadStore();
    const user = store.users.find((u) => u.role === role) ?? store.users[0];
    saveCurrentUserId(user.id);
    return user;
  },

  // POST /api/auth/register
  async registerDriver(payload: {
    name: string;
    email: string;
    phone: string;
    vehicleModel: string;
    batteryCapacityKwh: number;
    preferredConnector: ConnectorType;
  }): Promise<User> {
    const store = loadStore();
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
    pushNotification(store, {
      userId: newUser.id,
      title: 'Account created',
      message: `Your ${newUser.vehicleModel} (${newUser.preferredConnector}) profile is ready.`,
      type: 'system',
    });
    saveStore(store, 'user_registered');
    saveCurrentUserId(newUser.id);
    return newUser;
  },

  // POST /api/auth/logout
  async logout(): Promise<void> {
    saveCurrentUserId(null);
  },

  // PUT /api/stations/sync-places
  syncDiscoveredPlaces(places: PlaceSnapshot[]): PersistedStore {
    const store = loadStore();
    const byId: Record<string, PlaceSnapshot> = {};

    // Preserve any admin-added places returned from Places API selections.
    for (const existing of store.places) {
      if (store.overlays[existing.placeId]?.addedByAdmin) {
        byId[existing.placeId] = existing;
      }
    }
    for (const place of places) {
      byId[place.placeId] = place;
      if (!store.overlays[place.placeId]) {
        store.overlays[place.placeId] = buildInitialOverlayForPlace(place);
      }
    }
    store.places = Object.values(byId);

    // Seed 2 realistic waiting queue entries on the first full station once so queue displays are live.
    if (store.queues.length === 0 && store.places.length > 0) {
      const fullPlace =
        store.places.find(
          (p) =>
            store.overlays[p.placeId]?.chargers.every(
              (c) => c.status !== 'available'
            )
        ) ?? store.places[0];
      if (fullPlace) {
        const now = Date.now();
        store.queues = [
          {
            id: 'q-seed-1',
            stationId: fullPlace.placeId,
            stationName: fullPlace.name,
            driverId: 'usr-driver-2',
            driverName: 'Bernabas Abraham',
            vehicle: 'Volkswagen ID.4',
            connectorType: 'CCS2',
            joinedAt: new Date(now - 11 * 60000).toISOString(),
            status: 'waiting',
            estimatedWaitMin: 14,
            position: 1,
          },
          {
            id: 'q-seed-2',
            stationId: fullPlace.placeId,
            stationName: fullPlace.name,
            driverId: 'usr-driver-3',
            driverName: 'Reyyan Tesfaye',
            vehicle: 'Hyundai Ioniq 5',
            connectorType: 'CCS2',
            joinedAt: new Date(now - 5 * 60000).toISOString(),
            status: 'waiting',
            estimatedWaitMin: 26,
            position: 2,
          },
        ];
        recalculateQueuePositions(store, fullPlace.placeId);
      }
    }

    // Relabel sample historical sessions to live station names for cleaner analytics.
    if (store.places.length > 0) {
      store.sessions = store.sessions.map((ses, idx) => {
        if (ses.stationId.startsWith('hub-sample-')) {
          const target = store.places[idx % store.places.length];
          return {...ses, stationId: target.placeId, stationName: target.name};
        }
        return ses;
      });
    }

    saveStore(store, 'places_synced');
    return store;
  },

  // PATCH /api/stations/:stationId/slots/:slotId
  updateSlotStatus(
    stationId: string,
    slotId: string,
    status: SlotStatus,
    expectedFinishMinutes?: number
  ): PersistedStore {
    const store = loadStore();
    const overlay = store.overlays[stationId];
    const place = store.places.find((p) => p.placeId === stationId);
    if (!overlay || !place) return store;

    const slot = overlay.chargers.find((c) => c.id === slotId);
    if (!slot) return store;

    const prevStatus = slot.status;
    slot.status = status;
    slot.updatedAt = new Date().toISOString();

    if (status === 'available' || status === 'out_of_service') {
      slot.expectedFinishAt = undefined;
      slot.activeDriverName = undefined;
      slot.activeSessionId = undefined;
    } else if (status === 'occupied' || status === 'reserved') {
      const mins = expectedFinishMinutes ?? (status === 'occupied' ? 30 : 15);
      slot.expectedFinishAt = new Date(Date.now() + mins * 60000).toISOString();
      if (!slot.activeDriverName) {
        slot.activeDriverName = status === 'occupied' ? 'Walk-in Driver' : 'Reserved Bay';
      }
    }

    // Auto-notify next waiting driver when a bay becomes vacant.
    if (prevStatus !== 'available' && status === 'available') {
      const nextDriver = store.queues
        .filter((q) => q.stationId === stationId && q.status === 'waiting')
        .sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime())[0];

      if (nextDriver) {
        nextDriver.status = 'notified';
        nextDriver.notifiedAt = new Date().toISOString();
        nextDriver.assignedSlotLabel = slot.label;
        nextDriver.estimatedWaitMin = 0;

        pushNotification(store, {
          userId: nextDriver.driverId,
          title: `It's your turn at ${place.name}`,
          message: `${slot.label} (${slot.connectorType} · ${slot.powerKw} kW) is now open. Please check in within 15 minutes.`,
          type: 'turn_ready',
          stationId,
        });
      } else {
        pushNotification(store, {
          userId: 'all',
          roleTarget: 'driver',
          title: `Bay opened at ${place.name}`,
          message: `${slot.label} (${slot.connectorType} · ${slot.powerKw} kW) is now available.`,
          type: 'slot_vacant',
          stationId,
        });
      }
    }

    recalculateQueuePositions(store, stationId);
    saveStore(store, 'slot_updated');
    return store;
  },

  // POST /api/queues
  joinQueue(stationId: string, driver: User, connectorType: ConnectorType): PersistedStore {
    const store = loadStore();
    const place = store.places.find((p) => p.placeId === stationId);
    const overlay = store.overlays[stationId];
    if (!place || !overlay) return store;

    const alreadyActive = store.queues.find(
      (q) =>
        q.driverId === driver.id &&
        (q.status === 'waiting' || q.status === 'notified')
    );
    if (alreadyActive) {
      throw new Error(`You are already in the queue at ${alreadyActive.stationName}.`);
    }

    const activeCount = store.queues.filter(
      (q) =>
        q.stationId === stationId &&
        (q.status === 'waiting' || q.status === 'notified')
    ).length;

    const entry: QueueEntry = {
      id: `q-${Date.now()}`,
      stationId,
      stationName: place.name,
      driverId: driver.id,
      driverName: driver.name,
      vehicle: driver.vehicleModel || 'Electric Vehicle',
      connectorType,
      joinedAt: new Date().toISOString(),
      status: 'waiting',
      estimatedWaitMin: estimateWaitMinutes(overlay.chargers, activeCount),
      position: activeCount + 1,
    };

    store.queues.push(entry);
    recalculateQueuePositions(store, stationId);

    pushNotification(store, {
      userId: driver.id,
      title: 'Joined charging queue',
      message: `You are #${entry.position} at ${place.name}. Estimated wait: ${entry.estimatedWaitMin} min.`,
      type: 'system',
      stationId,
    });

    pushNotification(store, {
      userId: 'all',
      roleTarget: 'attendant',
      title: 'New driver in queue',
      message: `${driver.name} (${connectorType}) joined the queue at ${place.name}.`,
      type: 'system',
      stationId,
    });

    saveStore(store, 'queue_joined');
    return store;
  },

  // DELETE /api/queues/:entryId
  leaveQueue(entryId: string): PersistedStore {
    const store = loadStore();
    const entry = store.queues.find((q) => q.id === entryId);
    if (!entry) return store;
    entry.status = 'cancelled';
    recalculateQueuePositions(store, entry.stationId);
    saveStore(store, 'queue_cancelled');
    return store;
  },

  // POST /api/queues/:stationId/call-next
  callNextInQueue(stationId: string, preferredSlotId?: string): PersistedStore {
    const store = loadStore();
    const overlay = store.overlays[stationId];
    const place = store.places.find((p) => p.placeId === stationId);
    if (!overlay || !place) return store;

    const nextDriver = store.queues
      .filter((q) => q.stationId === stationId && q.status === 'waiting')
      .sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime())[0];

    if (!nextDriver) return store;

    const slot =
      overlay.chargers.find((c) => c.id === preferredSlotId) ??
      overlay.chargers.find((c) => c.status === 'available') ??
      overlay.chargers.find((c) => c.status !== 'out_of_service');

    nextDriver.status = 'notified';
    nextDriver.notifiedAt = new Date().toISOString();
    nextDriver.assignedSlotLabel = slot?.label ?? 'Next open bay';
    nextDriver.estimatedWaitMin = 0;

    if (slot && slot.status === 'available') {
      slot.status = 'reserved';
      slot.activeDriverName = nextDriver.driverName;
      slot.expectedFinishAt = new Date(Date.now() + 15 * 60000).toISOString();
      slot.updatedAt = new Date().toISOString();
    }

    pushNotification(store, {
      userId: nextDriver.driverId,
      title: `It's your turn at ${place.name}`,
      message: `${nextDriver.assignedSlotLabel} is ready for ${nextDriver.vehicle}. Head to the bay to check in.`,
      type: 'turn_ready',
      stationId,
    });

    recalculateQueuePositions(store, stationId);
    saveStore(store, 'queue_called');
    return store;
  },

  // POST /api/sessions/start
  startChargingSession(
    stationId: string,
    driver: User,
    preferredSlotId?: string,
    startSocPct = 22,
    targetSocPct = 85
  ): {store: PersistedStore; session: ChargingSession} {
    const store = loadStore();
    const place = store.places.find((p) => p.placeId === stationId);
    const overlay = store.overlays[stationId];
    if (!place || !overlay) {
      throw new Error('Selected station is not available.');
    }

    const slot =
      overlay.chargers.find((c) => c.id === preferredSlotId) ??
      overlay.chargers.find((c) => c.status === 'available') ??
      overlay.chargers.find((c) => c.status === 'reserved');

    if (!slot) {
      throw new Error('No open charging bay right now. Please join the queue.');
    }

    const sessionId = `ses-${Date.now()}`;
    const session: ChargingSession = {
      id: sessionId,
      stationId,
      stationName: place.name,
      slotId: slot.id,
      slotLabel: slot.label,
      connectorType: slot.connectorType,
      powerKw: slot.powerKw,
      driverId: driver.id,
      driverName: driver.name,
      vehicle: driver.vehicleModel || 'Electric Vehicle',
      startedAt: new Date().toISOString(),
      targetSocPct,
      startSocPct,
      currentSocPct: startSocPct,
      kwhDelivered: 0.4,
      tariffEtbPerKwh: overlay.tariffEtbPerKwh,
      serviceFeeEtb: 15,
      totalEtb: Number((0.4 * overlay.tariffEtbPerKwh + 15).toFixed(2)),
      status: 'active',
    };

    slot.status = 'occupied';
    slot.activeDriverName = driver.name;
    slot.activeSessionId = sessionId;
    slot.expectedFinishAt = new Date(Date.now() + 35 * 60000).toISOString();
    slot.updatedAt = new Date().toISOString();

    // Mark driver's active queue entry checked-in if present.
    const activeQueue = store.queues.find(
      (q) =>
        q.driverId === driver.id &&
        (q.status === 'waiting' || q.status === 'notified')
    );
    if (activeQueue) {
      activeQueue.status = 'checked_in';
      recalculateQueuePositions(store, activeQueue.stationId);
    }

    store.sessions = [session, ...store.sessions];
    recalculateQueuePositions(store, stationId);
    saveStore(store, 'session_started');
    return {store, session};
  },

  // POST /api/sessions/:id/complete
  completeSessionAndPay(
    sessionId: string,
    payload: {
      kwhDelivered: number;
      currentSocPct: number;
      paymentMethod: PaymentMethod;
      telebirrPhone?: string;
    }
  ): {store: PersistedStore; session: ChargingSession} {
    const store = loadStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Charging session not found.');

    const energyCost = payload.kwhDelivered * session.tariffEtbPerKwh;
    const totalEtb = Number((energyCost + session.serviceFeeEtb).toFixed(2));
    const txRef = generateTransactionRef(payload.paymentMethod);
    const nowIso = new Date().toISOString();

    session.kwhDelivered = Number(payload.kwhDelivered.toFixed(2));
    session.currentSocPct = Math.min(100, Math.round(payload.currentSocPct));
    session.endedAt = nowIso;
    session.paidAt = nowIso;
    session.totalEtb = totalEtb;
    session.status = 'paid';
    session.paymentMethod = payload.paymentMethod;
    session.transactionRef = txRef;
    session.telebirrPhone = payload.telebirrPhone;

    // Free bay and automatically call the next queued driver if one is waiting.
    const overlay = store.overlays[session.stationId];
    const place = store.places.find((p) => p.placeId === session.stationId);
    const slot = overlay?.chargers.find((c) => c.id === session.slotId);
    if (slot) {
      slot.status = 'available';
      slot.activeDriverName = undefined;
      slot.activeSessionId = undefined;
      slot.expectedFinishAt = undefined;
      slot.updatedAt = nowIso;

      const nextWaiting = store.queues
        .filter((q) => q.stationId === session.stationId && q.status === 'waiting')
        .sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime())[0];

      if (nextWaiting && place) {
        nextWaiting.status = 'notified';
        nextWaiting.notifiedAt = nowIso;
        nextWaiting.assignedSlotLabel = slot.label;
        nextWaiting.estimatedWaitMin = 0;

        pushNotification(store, {
          userId: nextWaiting.driverId,
          title: `It's your turn at ${place.name}`,
          message: `${slot.label} just freed up. Head in to begin charging.`,
          type: 'turn_ready',
          stationId: session.stationId,
        });
      }
    }

    pushNotification(store, {
      userId: session.driverId,
      title: 'Payment receipt issued',
      message: `Paid ${totalEtb.toFixed(2)} ETB via ${payload.paymentMethod} (${txRef}) for ${session.kwhDelivered.toFixed(1)} kWh.`,
      type: 'payment',
      stationId: session.stationId,
    });

    recalculateQueuePositions(store, session.stationId);
    saveStore(store, 'session_paid');
    return {store, session};
  },

  // POST /api/admin/stations
  addStationFromPlace(
    place: PlaceSnapshot,
    config: {
      operatorName: string;
      tariffEtbPerKwh: number;
      paymentMethods: PaymentMethod[];
      bayCount: number;
      defaultConnector: ConnectorType;
      defaultPowerKw: number;
      operatingHours: string;
      isTeleEvPartner: boolean;
    }
  ): PersistedStore {
    const store = loadStore();
    if (!store.places.some((p) => p.placeId === place.placeId)) {
      store.places = [place, ...store.places];
    }
    const chargers: ChargerSlot[] = Array.from(
      {length: Math.max(1, Math.min(12, config.bayCount))},
      (_, idx) => ({
        id: `${place.placeId}-slot-${idx + 1}`,
        label: `Bay ${String(idx + 1).padStart(2, '0')}`,
        connectorType: idx === 0 ? config.defaultConnector : idx % 2 === 0 ? 'CCS2' : 'GB/T',
        powerKw: config.defaultPowerKw,
        speedTier: speedTierFromKw(config.defaultPowerKw),
        status: 'available',
        updatedAt: new Date().toISOString(),
      })
    );
    store.overlays[place.placeId] = {
      placeId: place.placeId,
      operatorName: config.operatorName.trim() || 'Partner EV Hub',
      tariffEtbPerKwh: config.tariffEtbPerKwh,
      paymentMethods: config.paymentMethods.length > 0 ? config.paymentMethods : ['Telebirr'],
      operatingHours: config.operatingHours.trim() || '06:00 – 23:00 EAT',
      isTeleEvPartner: config.isTeleEvPartner,
      chargers,
      addedByAdmin: true,
    };
    pushNotification(store, {
      userId: 'all',
      title: 'New EV hub onboarded',
      message: `${place.name} is now active with ${chargers.length} charging bays.`,
      type: 'system',
      stationId: place.placeId,
    });
    saveStore(store, 'station_added');
    return store;
  },

  // PATCH /api/admin/users/:userId
  updateUserRole(
    userId: string,
    role: UserRole,
    assignedStationId?: string
  ): PersistedStore {
    const store = loadStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return store;
    user.role = role;
    user.assignedStationId = role === 'attendant' ? assignedStationId : undefined;
    saveStore(store, 'user_updated');
    return store;
  },

  // PATCH /api/notifications/read-all
  markAllNotificationsRead(userId: string, role: UserRole): PersistedStore {
    const store = loadStore();
    store.notifications = store.notifications.map((n) => {
      if (n.userId === 'all' || n.userId === userId || n.roleTarget === role) {
        return {...n, read: true};
      }
      return n;
    });
    saveStore(store, 'notifications_read');
    return store;
  },

  // Reset local demo store (useful during UAT/presentations).
  resetDemoData(): PersistedStore {
    const seeded = createInitialStore();
    saveStore(seeded, 'store_reset');
    return seeded;
  },
};
