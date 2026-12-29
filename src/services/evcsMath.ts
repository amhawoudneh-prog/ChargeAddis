import type {
  ChargerSlot,
  ConnectorGroupSummary,
  ConnectorType,
  LatLngLiteral,
  PlaceSnapshot,
  QueueEntry,
  SpeedTier,
  Station,
  StationOverlay,
} from '../types/evcs';

export const ADDIS_ABABA_CENTER: LatLngLiteral = {
  lat: 9.0192,
  lng: 38.7525,
};

export const GRACE_PERIOD_MINUTES = 10;

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Masks phone numbers for operational displays (e.g. "+251 911 *** 21").
 */
export function maskPhone(phone: string | undefined): string {
  if (!phone) return 'Walk-in';
  const trimmed = phone.trim();
  if (trimmed.length < 7) return trimmed;
  return `${trimmed.slice(0, 8)} *** ${trimmed.slice(-2)}`;
}

export function haversineKm(a: LatLngLiteral, b: LatLngLiteral): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const c =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return earthKm * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
}

export function formatDistance(km: number | undefined): string {
  if (km === undefined || Number.isNaN(km)) return '—';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function formatEtb(amount: number): string {
  return `${amount.toLocaleString('en-ET', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ETB`;
}

export function formatMinutes(minutes: number): string {
  if (minutes <= 0) return 'Available now';
  if (minutes < 60) return `~${Math.round(minutes)} min wait`;
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return mins > 0 ? `~${hrs}h ${mins}m wait` : `~${hrs}h wait`;
}

export function formatDurationSeconds(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Formats countdown until an ISO expiry timestamp (e.g. 10-minute grace hold).
 */
export function formatCountdown(expiresAtIso: string | undefined, nowMs = Date.now()): {
  label: string;
  expired: boolean;
  remainingSec: number;
} {
  if (!expiresAtIso) return {label: '--:--', expired: false, remainingSec: 0};
  const diffSec = Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000);
  if (diffSec <= 0) {
    return {label: '00:00', expired: true, remainingSec: 0};
  }
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return {
    label: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    expired: false,
    remainingSec: diffSec,
  };
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString('en-ET', {
    month: 'short',
    day: 'numeric',
  });
}

export function speedTierFromKw(kw: number): SpeedTier {
  if (kw >= 120) return 'Ultra-Fast';
  if (kw >= 40) return 'DC Fast';
  return 'AC Destination';
}

export function generateTelebirrRef(cdrNumber?: number): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const suffix =
    cdrNumber !== undefined
      ? String(cdrNumber).padStart(4, '0')
      : String(Math.floor(1000 + Math.random() * 9000));
  return `TB-${ymd}-${suffix}`;
}

/**
 * Meter anomaly / spike detector (SRS FR-08).
 * Flags raw readings that exceed physical charger output * session duration (+15% tolerance).
 */
export function detectMeterSpike(
  rawMeterKwh: number,
  powerKw: number,
  durationMinutes: number
): {isSpike: boolean; maxTheoreticalKwh: number; message: string | null} {
  const effectiveHours = Math.max(durationMinutes, 5) / 60;
  const maxTheoreticalKwh = Number((powerKw * effectiveHours).toFixed(2));
  const threshold = maxTheoreticalKwh * 1.15;
  if (rawMeterKwh > threshold && rawMeterKwh > 5) {
    return {
      isSpike: true,
      maxTheoreticalKwh,
      message: `Exceeds ${powerKw} kW nominal session curve (max ~${maxTheoreticalKwh.toFixed(1)} kWh in ${Math.max(5, Math.round(durationMinutes))} min). Possible meter spike — verify BMS intake.`,
    };
  }
  return {isSpike: false, maxTheoreticalKwh, message: null};
}

/**
 * Groups chargers at a station by connector type for FR-01 / FR-02 display cards
 * (e.g. "CCS2 (60 kW) · 0 / 2 Available").
 */
export function groupConnectorsByType(
  chargers: ChargerSlot[],
  queueEntries: QueueEntry[],
  stationId: string
): ConnectorGroupSummary[] {
  const map = new Map<ConnectorType, ChargerSlot[]>();
  for (const c of chargers) {
    const existing = map.get(c.connectorType) ?? [];
    existing.push(c);
    map.set(c.connectorType, existing);
  }

  return Array.from(map.entries()).map(([connectorType, slots]) => {
    const available = slots.filter((s) => s.status === 'available').length;
    const held = slots.filter((s) => s.status === 'held').length;
    const occupied = slots.filter((s) => s.status === 'occupied').length;
    const outOfService = slots.filter((s) => s.status === 'out_of_service').length;
    const operationalTotal = slots.length - outOfService;
    const maxKw = Math.max(...slots.map((s) => s.powerKw), 0);
    const queueLength = queueEntries.filter(
      (q) =>
        q.stationId === stationId &&
        q.connectorType === connectorType &&
        (q.status === 'waiting' || q.status === 'notified')
    ).length;

    return {
      connectorType,
      powerKw: maxKw,
      available,
      held,
      occupied,
      outOfService,
      operationalTotal,
      queueLength,
      // FR-02: Conditional queue active ONLY when all matching operational bays are occupied/held
      queueActive: operationalTotal > 0 && available === 0,
    };
  });
}

export function buildInitialOverlayForPlace(place: PlaceSnapshot): StationOverlay {
  const seed = hashString(place.placeId);
  const isTeleEvPartner =
    place.name.toLowerCase().includes('ethio') ||
    place.name.toLowerCase().includes('tele') ||
    seed % 2 === 0;

  const bayCount = 3 + (seed % 4);
  const connectorPool: ConnectorType[] = ['CCS2', 'GB/T', 'Type 2', 'CHAdeMO'];
  const now = Date.now();

  const chargers: ChargerSlot[] = Array.from({length: bayCount}, (_, idx) => {
    const slotSeed = hashString(`${place.placeId}-bay-${idx}`);
    const connectorType =
      idx === 0
        ? 'CCS2'
        : idx === 1
          ? 'GB/T'
          : connectorPool[slotSeed % connectorPool.length];
    const powerOptions = [60, 120, 180];
    const powerKw = powerOptions[slotSeed % powerOptions.length];
    const speedTier = speedTierFromKw(powerKw);
    const statusRoll = (slotSeed + seed) % 10;

    let status: ChargerSlot['status'] = 'available';
    let expectedFinishAt: string | undefined;

    if (seed % 4 === 0) {
      status = 'occupied';
    } else if (statusRoll < 4) {
      status = 'available';
    } else if (statusRoll < 8) {
      status = 'occupied';
    } else if (statusRoll === 8) {
      status = 'held';
    } else {
      status = 'out_of_service';
    }

    if (status === 'occupied') {
      expectedFinishAt = new Date(now + (15 + (slotSeed % 35)) * 60000).toISOString();
    } else if (status === 'held') {
      expectedFinishAt = new Date(now + GRACE_PERIOD_MINUTES * 60000).toISOString();
    }

    return {
      id: `${place.placeId}-slot-${idx + 1}`,
      stationId: place.placeId,
      label: `CH-${String(idx + 1).padStart(2, '0')}`,
      connectorType,
      powerKw,
      speedTier,
      controlMode: 'MANUAL',
      status,
      expectedFinishAt,
      updatedAt: new Date(now).toISOString(),
    };
  });

  return {
    placeId: place.placeId,
    operatorName: isTeleEvPartner ? 'teleEV Charge Hub' : 'Partner EV Hub',
    tariffEtbPerKwh: isTeleEvPartner ? 12.0 : 12.5,
    serviceFeeEtb: 0,
    telebirrMerchantCode: `TB-EV-${place.placeId.slice(-4).toUpperCase()}`,
    paymentMethods: ['Telebirr'],
    operatingHours: '06:00 – 23:00 EAT',
    openTime: '06:00',
    closeTime: '23:00',
    isTeleEvPartner,
    isActive: true,
    chargers,
  };
}

export function estimateWaitMinutes(
  chargers: ChargerSlot[],
  queueLength: number,
  connectorFilter?: ConnectorType
): number {
  const operational = chargers.filter(
    (c) =>
      c.status !== 'out_of_service' &&
      (!connectorFilter || c.connectorType === connectorFilter)
  );
  if (operational.length === 0) return 0;

  const availableCount = operational.filter((c) => c.status === 'available').length;
  if (availableCount > 0 && queueLength === 0) return 0;

  const now = Date.now();
  const occupiedRem = operational
    .filter((c) => c.status === 'occupied' || c.status === 'held')
    .map((c) => {
      if (!c.expectedFinishAt) return 35;
      const diff = (new Date(c.expectedFinishAt).getTime() - now) / 60000;
      return Math.max(5, Math.min(90, Math.round(diff)));
    })
    .sort((a, b) => a - b);

  if (availableCount > queueLength) return 0;

  const slotsNeededAhead = Math.max(0, queueLength - availableCount);
  const avgSessionMin = 45;
  const firstOpenMin = occupiedRem[0] ?? avgSessionMin;

  if (slotsNeededAhead === 0) return firstOpenMin;

  const extraWaves = Math.floor(slotsNeededAhead / operational.length);
  const offsetIndex = slotsNeededAhead % Math.max(1, occupiedRem.length);
  const baseWait = occupiedRem[offsetIndex] ?? firstOpenMin;
  return Math.max(5, Math.round(baseWait + extraWaves * avgSessionMin));
}

export function hydrateStation(
  place: PlaceSnapshot,
  overlay: StationOverlay,
  queueEntries: QueueEntry[],
  userLocation?: LatLngLiteral | null
): Station {
  const activeQueue = queueEntries.filter(
    (q) =>
      q.stationId === place.placeId &&
      (q.status === 'waiting' || q.status === 'notified')
  );
  const availableCount = overlay.chargers.filter((c) => c.status === 'available').length;
  const heldCount = overlay.chargers.filter((c) => c.status === 'held').length;
  const occupiedCount = overlay.chargers.filter((c) => c.status === 'occupied').length;
  const outOfServiceCount = overlay.chargers.filter(
    (c) => c.status === 'out_of_service'
  ).length;
  const estimatedWaitMin = estimateWaitMinutes(overlay.chargers, activeQueue.length);

  const origin = userLocation ?? ADDIS_ABABA_CENTER;
  const distanceKm = haversineKm(origin, place.location);

  return {
    ...place,
    ...overlay,
    availableCount,
    heldCount,
    occupiedCount,
    outOfServiceCount,
    queueLength: activeQueue.length,
    estimatedWaitMin,
    distanceKm,
  };
}

export function recommendAlternativeStations(
  target: Station,
  allStations: Station[],
  preferredConnector?: ConnectorType
): Station[] {
  return allStations
    .filter((s) => s.placeId !== target.placeId)
    .map((candidate) => {
      const dist = haversineKm(target.location, candidate.location);
      const hasConnector = preferredConnector
        ? candidate.chargers.some(
            (c) =>
              c.connectorType === preferredConnector &&
              c.status !== 'out_of_service'
          )
        : true;
      const availabilityBonus = candidate.availableCount > 0 ? 40 : 0;
      const connectorBonus = hasConnector ? 20 : 0;
      const waitPenalty = candidate.estimatedWaitMin * 0.9;
      const distancePenalty = dist * 3.5;
      const score = availabilityBonus + connectorBonus - waitPenalty - distancePenalty;
      return {station: candidate, score};
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => item.station);
}

export function playTurnAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext})
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [587.33, 880];
    tones.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.4);
    });
  } catch {
    // Ignore autoplay restrictions.
  }
}

/**
 * Default Addis Ababa stations used both for local demo mode (before Supabase .env
 * is connected) and as realistic placeholders when Google Maps API is unavailable.
 */
export const DEFAULT_SEED_STATIONS: Array<{place: PlaceSnapshot; overlay: StationOverlay}> = [
  {
    place: {
      placeId: '11111111-1111-4111-8111-111111111101',
      name: '4 Kilo EV Charge Hub',
      address: 'King George VI St, 4 Kilo, Arada, Addis Ababa',
      location: {lat: 9.0358, lng: 38.7636},
    },
    overlay: {
      placeId: '11111111-1111-4111-8111-111111111101',
      operatorName: 'teleEV Charge Hub',
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      telebirrMerchantCode: 'TB-EV-4KILO',
      paymentMethods: ['Telebirr'],
      operatingHours: '06:00 – 23:00 EAT',
      openTime: '06:00',
      closeTime: '23:00',
      isTeleEvPartner: true,
      isActive: true,
      chargers: [
        {
          id: 'ch-4k-01',
          stationId: '11111111-1111-4111-8111-111111111101',
          label: 'CH-01',
          connectorType: 'CCS2',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 19 * 60000).toISOString(),
          activeDriverId: 'usr-driver-2',
          activeDriverName: 'Bernabas Abraham',
          activeDriverPhone: '+251 94 567 8901',
          activeSessionId: 'ses-active-4k-01',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-4k-02',
          stationId: '11111111-1111-4111-8111-111111111101',
          label: 'CH-02',
          connectorType: 'CCS2',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'held',
          expectedFinishAt: new Date(Date.now() + 6.7 * 60000).toISOString(),
          activeDriverId: 'usr-driver-3',
          activeDriverName: 'Reyyan Tesfaye',
          activeDriverPhone: '+251 95 678 9012',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-4k-03',
          stationId: '11111111-1111-4111-8111-111111111101',
          label: 'CH-03',
          connectorType: 'GB/T',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 34 * 60000).toISOString(),
          activeDriverName: 'Walk-in Driver',
          activeDriverPhone: '+251 91 122 3321',
          activeSessionId: 'ses-active-4k-03',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-4k-04',
          stationId: '11111111-1111-4111-8111-111111111101',
          label: 'CH-04',
          connectorType: 'GB/T',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 42 * 60000).toISOString(),
          activeDriverName: 'Walk-in Driver',
          activeDriverPhone: '+251 91 344 5589',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-4k-05',
          stationId: '11111111-1111-4111-8111-111111111101',
          label: 'CH-05',
          connectorType: 'CHAdeMO',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'out_of_service',
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  },
  {
    place: {
      placeId: '11111111-1111-4111-8111-111111111102',
      name: 'Bole Medhanialem Fast Hub',
      address: 'Cameroon St, Bole Medhanialem, Addis Ababa',
      location: {lat: 8.9974, lng: 38.7866},
    },
    overlay: {
      placeId: '11111111-1111-4111-8111-111111111102',
      operatorName: 'teleEV Charge Hub',
      tariffEtbPerKwh: 12.5,
      serviceFeeEtb: 0,
      telebirrMerchantCode: 'TB-EV-BOLE',
      paymentMethods: ['Telebirr'],
      operatingHours: '06:00 – 23:30 EAT',
      openTime: '06:00',
      closeTime: '23:30',
      isTeleEvPartner: true,
      isActive: true,
      chargers: [
        {
          id: 'ch-bole-01',
          stationId: '11111111-1111-4111-8111-111111111102',
          label: 'CH-01',
          connectorType: 'CCS2',
          powerKw: 120,
          speedTier: 'Ultra-Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-bole-02',
          stationId: '11111111-1111-4111-8111-111111111102',
          label: 'CH-02',
          connectorType: 'CCS2',
          powerKw: 120,
          speedTier: 'Ultra-Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 26 * 60000).toISOString(),
          activeDriverName: 'Walk-in Driver',
          activeDriverPhone: '+251 91 888 4410',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-bole-03',
          stationId: '11111111-1111-4111-8111-111111111102',
          label: 'CH-03',
          connectorType: 'GB/T',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-bole-04',
          stationId: '11111111-1111-4111-8111-111111111102',
          label: 'CH-04',
          connectorType: 'GB/T',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 31 * 60000).toISOString(),
          activeDriverName: 'Walk-in Driver',
          activeDriverPhone: '+251 92 777 6621',
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  },
  {
    place: {
      placeId: '11111111-1111-4111-8111-111111111103',
      name: 'Kazanchis Business Corridor Hub',
      address: 'Guinea Conakry St, Kazanchis, Kirkos, Addis Ababa',
      location: {lat: 9.0156, lng: 38.769},
    },
    overlay: {
      placeId: '11111111-1111-4111-8111-111111111103',
      operatorName: 'Ethio E-Mobility Partner',
      tariffEtbPerKwh: 12.0,
      serviceFeeEtb: 0,
      telebirrMerchantCode: 'TB-EV-KAZ',
      paymentMethods: ['Telebirr'],
      operatingHours: '06:00 – 22:30 EAT',
      openTime: '06:00',
      closeTime: '22:30',
      isTeleEvPartner: true,
      isActive: true,
      chargers: [
        {
          id: 'ch-kaz-01',
          stationId: '11111111-1111-4111-8111-111111111103',
          label: 'CH-01',
          connectorType: 'CCS2',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-kaz-02',
          stationId: '11111111-1111-4111-8111-111111111103',
          label: 'CH-02',
          connectorType: 'GB/T',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 14 * 60000).toISOString(),
          activeDriverName: 'Walk-in Driver',
          activeDriverPhone: '+251 93 666 5511',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-kaz-03',
          stationId: '11111111-1111-4111-8111-111111111103',
          label: 'CH-03',
          connectorType: 'Type 2',
          powerKw: 22,
          speedTier: 'AC Destination',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  },
  {
    place: {
      placeId: '11111111-1111-4111-8111-111111111104',
      name: 'Meskel Square Express Charge',
      address: 'Meskel Square, Kirkos, Addis Ababa',
      location: {lat: 9.0104, lng: 38.7611},
    },
    overlay: {
      placeId: '11111111-1111-4111-8111-111111111104',
      operatorName: 'teleEV Charge Hub',
      tariffEtbPerKwh: 13.0,
      serviceFeeEtb: 0,
      telebirrMerchantCode: 'TB-EV-MSQ',
      paymentMethods: ['Telebirr'],
      operatingHours: '00:00 – 23:59 EAT',
      openTime: '00:00',
      closeTime: '23:59',
      isTeleEvPartner: true,
      isActive: true,
      chargers: [
        {
          id: 'ch-msq-01',
          stationId: '11111111-1111-4111-8111-111111111104',
          label: 'CH-01',
          connectorType: 'CCS2',
          powerKw: 180,
          speedTier: 'Ultra-Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-msq-02',
          stationId: '11111111-1111-4111-8111-111111111104',
          label: 'CH-02',
          connectorType: 'CCS2',
          powerKw: 120,
          speedTier: 'Ultra-Fast',
          controlMode: 'MANUAL',
          status: 'occupied',
          expectedFinishAt: new Date(Date.now() + 28 * 60000).toISOString(),
          activeDriverName: 'Walk-in Driver',
          activeDriverPhone: '+251 94 222 1088',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-msq-03',
          stationId: '11111111-1111-4111-8111-111111111104',
          label: 'CH-03',
          connectorType: 'GB/T',
          powerKw: 120,
          speedTier: 'Ultra-Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-msq-04',
          stationId: '11111111-1111-4111-8111-111111111104',
          label: 'CH-04',
          connectorType: 'CHAdeMO',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  },
  {
    place: {
      placeId: '11111111-1111-4111-8111-111111111105',
      name: 'CMC Michael Charging Station',
      address: 'CMC Road, Yeka, Addis Ababa',
      location: {lat: 9.0209, lng: 38.8421},
    },
    overlay: {
      placeId: '11111111-1111-4111-8111-111111111105',
      operatorName: 'Independent EV Hub',
      tariffEtbPerKwh: 11.5,
      serviceFeeEtb: 0,
      telebirrMerchantCode: 'TB-EV-CMC',
      paymentMethods: ['Telebirr'],
      operatingHours: '06:30 – 22:00 EAT',
      openTime: '06:30',
      closeTime: '22:00',
      isTeleEvPartner: false,
      isActive: true,
      chargers: [
        {
          id: 'ch-cmc-01',
          stationId: '11111111-1111-4111-8111-111111111105',
          label: 'CH-01',
          connectorType: 'GB/T',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-cmc-02',
          stationId: '11111111-1111-4111-8111-111111111105',
          label: 'CH-02',
          connectorType: 'CCS2',
          powerKw: 60,
          speedTier: 'DC Fast',
          controlMode: 'MANUAL',
          status: 'available',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ch-cmc-03',
          stationId: '11111111-1111-4111-8111-111111111105',
          label: 'CH-03',
          connectorType: 'Type 2',
          powerKw: 22,
          speedTier: 'AC Destination',
          controlMode: 'MANUAL',
          status: 'out_of_service',
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  },
];
