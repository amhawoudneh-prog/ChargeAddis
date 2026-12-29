export type UserRole = 'driver' | 'attendant' | 'admin';

export type ConnectorType = 'CCS2' | 'GB/T' | 'Type 2' | 'CHAdeMO';

export type SpeedTier = 'AC Destination' | 'DC Fast' | 'Ultra-Fast';

/**
 * Per Ethiopian regulatory & ecosystem requirements (SRS FR-10 / FR-11),
 * Telebirr is the sole supported payment method (manual reconciliation or API).
 */
export type PaymentMethod = 'Telebirr';

export type PaymentStatus = 'UNPAID' | 'FLAGGED_UNPAID' | 'PAID';

export type ControlMode = 'MANUAL' | 'OCPP_1_6J' | 'OCPP_2_0_1';

export type SlotStatus = 'available' | 'held' | 'occupied' | 'out_of_service';

export type QueueStatus = 'waiting' | 'notified' | 'fulfilled' | 'cancelled' | 'removed';

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  vehicleModel?: string;
  batteryCapacityKwh?: number;
  preferredConnector?: ConnectorType;
  assignedStationId?: string;
  createdAt: string;
}

export interface ChargerSlot {
  id: string;
  stationId: string;
  label: string; // e.g., CH-01
  connectorType: ConnectorType;
  powerKw: number;
  speedTier: SpeedTier;
  controlMode: ControlMode;
  ocppIdentityKey?: string;
  firmwareVersion?: string;
  lastHeartbeatAt?: string;
  status: SlotStatus;
  expectedFinishAt?: string; // Holds grace expiry time when status === 'held'
  activeDriverId?: string;
  activeDriverName?: string;
  activeDriverPhone?: string;
  activeSessionId?: string;
  updatedAt: string;
}

export interface PlaceSnapshot {
  placeId: string;
  name: string;
  address: string;
  location: LatLngLiteral;
  googleMapsUri?: string;
  businessStatus?: string;
  isOpenNow?: boolean;
}

export interface StationOverlay {
  placeId: string;
  operatorName: string;
  tariffEtbPerKwh: number;
  serviceFeeEtb: number;
  telebirrMerchantCode: string;
  paymentMethods: PaymentMethod[];
  operatingHours: string;
  openTime?: string;
  closeTime?: string;
  isTeleEvPartner: boolean;
  isActive: boolean;
  chargers: ChargerSlot[];
  addedByAdmin?: boolean;
}

export interface Station extends PlaceSnapshot, StationOverlay {
  availableCount: number;
  heldCount: number;
  occupiedCount: number;
  outOfServiceCount: number;
  queueLength: number;
  estimatedWaitMin: number;
  distanceKm?: number;
}

export interface ConnectorGroupSummary {
  connectorType: ConnectorType;
  powerKw: number;
  available: number;
  held: number;
  occupied: number;
  outOfService: number;
  operationalTotal: number;
  queueLength: number;
  queueActive: boolean; // FR-02: true only when all operational bays are busy
}

export interface QueueEntry {
  id: string;
  stationId: string;
  stationName: string;
  driverId: string;
  driverName: string;
  driverPhone?: string;
  vehicle: string;
  connectorType: ConnectorType;
  joinedAt: string;
  effectiveTimestamp: string;
  noShowCount: number; // 0, 1 (re-queued), 2 (removed)
  status: QueueStatus;
  estimatedWaitMin: number;
  position: number;
  notifiedAt?: string;
  graceExpiresAt?: string; // 10-minute arrival window when status === 'notified'
  assignedChargerId?: string;
  assignedSlotLabel?: string;
}

/**
 * Charge Detail Record (CDR) + decoupled async Telebirr payment status (FR-08..FR-11).
 */
export interface ChargingSession {
  id: string;
  cdrNumber: number;
  stationId: string;
  stationName: string;
  slotId: string;
  slotLabel: string;
  connectorType: ConnectorType;
  powerKw: number;
  driverId?: string;
  driverName: string;
  driverPhone?: string;
  attendantId?: string;
  queueId?: string;
  vehicle: string;
  startedAt: string;
  endedAt?: string;
  // Energy & Meter Verification (FR-08)
  rawMeterKwh?: number;
  verifiedKwh?: number;
  kwhDelivered: number;
  meterOverride: boolean;
  disputeNotes?: string;
  // Tariff & Billing (FR-09..FR-11)
  tariffEtbPerKwh: number;
  serviceFeeEtb: number;
  totalEtb: number;
  sessionStatus: 'ACTIVE' | 'COMPLETED';
  // Decoupled Payment Record
  paymentId?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  telebirrMerchantCode?: string;
  telebirrTxRef?: string;
  telebirrPhone?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  // Optional live estimate hints for active sessions
  startSocPct?: number;
  targetSocPct?: number;
}

export interface AppNotification {
  id: string;
  userId: string; // 'all' or user UUID
  roleTarget?: UserRole;
  title: string;
  message: string;
  type: 'turn_ready' | 'slot_vacant' | 'payment' | 'no_show' | 'system';
  stationId?: string;
  createdAt: string;
  read: boolean;
}

export interface FilterState {
  search: string;
  connector: ConnectorType | 'All';
  speed: SpeedTier | 'All';
  availableOnly: boolean;
}

export interface RouteSummary {
  destinationPlaceId: string;
  distanceMeters: number;
  durationMillis: number;
  distanceLabel: string;
  durationLabel: string;
}

export type AppView =
  | 'discover'
  | 'queue'
  | 'session'
  | 'attendant'
  | 'admin'
  | 'profile';
