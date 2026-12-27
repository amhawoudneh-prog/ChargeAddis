export type UserRole = 'driver' | 'attendant' | 'admin';

export type ConnectorType = 'CCS2' | 'GB/T' | 'Type 2' | 'CHAdeMO';

export type SpeedTier = 'AC Destination' | 'DC Fast' | 'Ultra-Fast';

export type PaymentMethod = 'Telebirr' | 'NFC Tap' | 'Bank Card' | 'Cash / POS';

export type SlotStatus = 'available' | 'occupied' | 'reserved' | 'out_of_service';

export type QueueStatus = 'waiting' | 'notified' | 'checked_in' | 'cancelled' | 'completed';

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
  label: string;
  connectorType: ConnectorType;
  powerKw: number;
  speedTier: SpeedTier;
  status: SlotStatus;
  expectedFinishAt?: string;
  activeDriverName?: string;
  activeSessionId?: string;
  updatedAt: string;
}

/**
 * Place metadata sourced strictly from Google Maps Places API (New) at runtime.
 */
export interface PlaceSnapshot {
  placeId: string;
  name: string;
  address: string;
  location: LatLngLiteral;
  googleMapsUri?: string;
  businessStatus?: string;
  isOpenNow?: boolean;
}

/**
 * Dynamic EVCS operational state keyed by Google Place ID.
 */
export interface StationOverlay {
  placeId: string;
  operatorName: string;
  tariffEtbPerKwh: number;
  paymentMethods: PaymentMethod[];
  operatingHours: string;
  isTeleEvPartner: boolean;
  chargers: ChargerSlot[];
  customLabel?: string;
  addedByAdmin?: boolean;
}

export interface Station extends PlaceSnapshot, StationOverlay {
  availableCount: number;
  occupiedCount: number;
  reservedCount: number;
  outOfServiceCount: number;
  queueLength: number;
  estimatedWaitMin: number;
  distanceKm?: number;
}

export interface QueueEntry {
  id: string;
  stationId: string;
  stationName: string;
  driverId: string;
  driverName: string;
  vehicle: string;
  connectorType: ConnectorType;
  joinedAt: string;
  status: QueueStatus;
  estimatedWaitMin: number;
  position: number;
  notifiedAt?: string;
  assignedSlotLabel?: string;
}

export interface ChargingSession {
  id: string;
  stationId: string;
  stationName: string;
  slotId: string;
  slotLabel: string;
  connectorType: ConnectorType;
  powerKw: number;
  driverId: string;
  driverName: string;
  vehicle: string;
  startedAt: string;
  endedAt?: string;
  targetSocPct: number;
  startSocPct: number;
  currentSocPct: number;
  kwhDelivered: number;
  tariffEtbPerKwh: number;
  serviceFeeEtb: number;
  totalEtb: number;
  status: 'active' | 'pending_payment' | 'paid';
  paymentMethod?: PaymentMethod;
  transactionRef?: string;
  telebirrPhone?: string;
  paidAt?: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  roleTarget?: UserRole;
  title: string;
  message: string;
  type: 'turn_ready' | 'slot_vacant' | 'payment' | 'system';
  stationId?: string;
  createdAt: string;
  read: boolean;
}

export interface FilterState {
  search: string;
  connector: ConnectorType | 'All';
  speed: SpeedTier | 'All';
  payment: PaymentMethod | 'All';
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
