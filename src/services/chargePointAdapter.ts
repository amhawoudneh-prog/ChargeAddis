import type {ChargerSlot, ControlMode, SlotStatus} from '../types/evcs';

/**
 * Hardware Abstraction Layer — Charge Point Adapter Interface (SRS FR-13)
 * ---------------------------------------------------------------------------
 * Decouples charger state transitions from the UI so ChargeAddis can operate
 * with human-assisted attendant verification today (Phase 1: MANUAL) and
 * transition cleanly to automated OCPP 1.6J / 2.0.1 WebSocket chargers later
 * (Phase 2) without altering queue, CDR, or Telebirr billing logic.
 */

export interface ChargerStatusCommand {
  chargerId: string;
  stationId: string;
  nextStatus: SlotStatus;
  expectedFinishMinutes?: number;
}

export interface ChargePointAdapter {
  readonly mode: ControlMode;
  readonly description: string;
  supportsRemoteCommands(): boolean;
  describeStatus(slot: ChargerSlot): string;
}

/**
 * Phase 1 (Active): Attendant console & database act as the source of truth.
 */
export class ManualChargePointAdapter implements ChargePointAdapter {
  readonly mode: ControlMode = 'MANUAL';
  readonly description = 'Phase 1 · Assistant-verified source of truth';

  supportsRemoteCommands(): boolean {
    return false;
  }

  describeStatus(slot: ChargerSlot): string {
    if (slot.status === 'held') return 'Held · 10-min grace window';
    if (slot.status === 'occupied') return 'Occupied · Active session';
    if (slot.status === 'out_of_service') return 'Maintenance lock';
    return 'Available · Ready for next EV';
  }
}

/**
 * Phase 2 (Planned): OCPP 1.6J / 2.0.1 JSON-over-WebSocket adapter stub.
 * Real charger connections terminate on the Express CSMS WebSocket gateway
 * and update public.charge_points via the following standard messages:
 *   - BootNotification
 *   - StatusNotification
 *   - MeterValues
 *   - RemoteStartTransaction
 *   - RemoteStopTransaction
 */
export class OcppChargePointAdapter implements ChargePointAdapter {
  readonly mode: ControlMode;
  readonly description: string;

  constructor(mode: 'OCPP_1_6J' | 'OCPP_2_0_1' = 'OCPP_1_6J') {
    this.mode = mode;
    this.description = `${mode} · Automated WebSocket telemetry (Phase 2)`;
  }

  supportsRemoteCommands(): boolean {
    return false; // Flip to true once Express CSMS WebSocket gateway is active.
  }

  describeStatus(slot: ChargerSlot): string {
    if (!slot.lastHeartbeatAt) {
      return `${this.mode} configured · No live heartbeat yet`;
    }
    const minsAgo = Math.max(
      0,
      Math.round((Date.now() - new Date(slot.lastHeartbeatAt).getTime()) / 60000)
    );
    return `${this.mode} · Last heartbeat ${minsAgo}m ago`;
  }
}

export function getChargePointAdapter(controlMode: ControlMode): ChargePointAdapter {
  if (controlMode === 'OCPP_1_6J' || controlMode === 'OCPP_2_0_1') {
    return new OcppChargePointAdapter(controlMode);
  }
  return new ManualChargePointAdapter();
}
