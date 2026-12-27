import type {
  ChargerSlot,
  ConnectorType,
  LatLngLiteral,
  PaymentMethod,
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

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Deterministic haversine distance (km) for sorting and fallback ranking
 * before an explicit Google Routes API calculation is requested.
 */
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
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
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

export function generateTransactionRef(method: PaymentMethod): string {
  const prefix =
    method === 'Telebirr'
      ? 'TB'
      : method === 'NFC Tap'
        ? 'NFC'
        : method === 'Bank Card'
          ? 'CRD'
          : 'POS';
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const stamp = String(Date.now()).slice(-4);
  return `${prefix}-${stamp}-${rand}`;
}

/**
 * Generates realistic initial EVCS operational overlay (bays, connectors, tariffs,
 * payment methods) deterministically keyed to a Google Place ID returned at runtime.
 */
export function buildInitialOverlayForPlace(place: PlaceSnapshot): StationOverlay {
  const seed = hashString(place.placeId);
  const isTeleEvPartner =
    place.name.toLowerCase().includes('ethio') ||
    place.name.toLowerCase().includes('tele') ||
    seed % 2 === 0;

  const bayCount = 3 + (seed % 5); // 3 to 7 bays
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
    const powerOptions = isTeleEvPartner
      ? [60, 120, 180, 250]
      : [22, 50, 60, 120];
    const powerKw = powerOptions[slotSeed % powerOptions.length];
    const speedTier = speedTierFromKw(powerKw);

    // Ensure a balanced mix of available, occupied, reserved, and occasional maintenance.
    const statusRoll = (slotSeed + seed) % 10;
    let status: ChargerSlot['status'] = 'available';
    let expectedFinishAt: string | undefined;
    let activeDriverName: string | undefined;

    if (seed % 5 === 0) {
      // Simulate at least one fully occupied hub so queue & alternative routing are easy to demo.
      status = idx === bayCount - 1 && bayCount > 4 ? 'reserved' : 'occupied';
    } else if (statusRoll < 4) {
      status = 'available';
    } else if (statusRoll < 8) {
      status = 'occupied';
    } else if (statusRoll === 8) {
      status = 'reserved';
    } else {
      status = 'out_of_service';
    }

    if (status === 'occupied') {
      const remMinutes = 12 + (slotSeed % 38);
      expectedFinishAt = new Date(now + remMinutes * 60000).toISOString();
      activeDriverName = 'Active Session';
    } else if (status === 'reserved') {
      expectedFinishAt = new Date(now + 15 * 60000).toISOString();
    }

    return {
      id: `${place.placeId}-slot-${idx + 1}`,
      label: `Bay ${String(idx + 1).padStart(2, '0')}`,
      connectorType,
      powerKw,
      speedTier,
      status,
      expectedFinishAt,
      activeDriverName,
      updatedAt: new Date(now).toISOString(),
    };
  });

  const paymentMethods: PaymentMethod[] = isTeleEvPartner
    ? ['Telebirr', 'NFC Tap', 'Bank Card']
    : seed % 3 === 0
      ? ['Telebirr', 'Cash / POS']
      : ['Telebirr', 'Bank Card', 'Cash / POS'];

  return {
    placeId: place.placeId,
    operatorName: isTeleEvPartner ? 'teleEV Network Partner' : 'Independent EV Hub',
    tariffEtbPerKwh: isTeleEvPartner ? 14.5 : 13 + (seed % 5),
    paymentMethods,
    operatingHours: '06:00 – 23:00 EAT',
    isTeleEvPartner,
    chargers,
  };
}

/**
 * Estimates expected wait time (minutes) based on live occupied bay finish times
 * and waiting queue depth divided across operational chargers.
 */
export function estimateWaitMinutes(
  chargers: ChargerSlot[],
  queueLength: number
): number {
  const operational = chargers.filter((c) => c.status !== 'out_of_service');
  if (operational.length === 0) return 0;

  const availableCount = operational.filter((c) => c.status === 'available').length;
  if (availableCount > 0 && queueLength === 0) return 0;

  const now = Date.now();
  const occupiedRem = operational
    .filter((c) => c.status === 'occupied' || c.status === 'reserved')
    .map((c) => {
      if (!c.expectedFinishAt) return 28;
      const diff = (new Date(c.expectedFinishAt).getTime() - now) / 60000;
      return Math.max(5, Math.min(90, Math.round(diff)));
    })
    .sort((a, b) => a - b);

  if (availableCount > queueLength) return 0;

  const slotsNeededAhead = Math.max(0, queueLength - availableCount);
  const avgSessionMin = 30;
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
  const occupiedCount = overlay.chargers.filter((c) => c.status === 'occupied').length;
  const reservedCount = overlay.chargers.filter((c) => c.status === 'reserved').length;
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
    occupiedCount,
    reservedCount,
    outOfServiceCount,
    queueLength: activeQueue.length,
    estimatedWaitMin,
    distanceKm,
  };
}

/**
 * Ranks alternative nearby stations when a selected hub is full or congested.
 * Weights: immediate availability > short wait > proximity > connector match.
 */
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

/**
 * Optional gentle audio notification chime using Web Audio API.
 */
export function playTurnAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext})
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [587.33, 880]; // D5 -> A5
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
    // Audio playback may be blocked until user interacts with page.
  }
}
