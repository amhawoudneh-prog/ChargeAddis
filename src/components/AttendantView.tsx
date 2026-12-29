import {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Lock,
  Unlock,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ChargerSlot, ChargingSession} from '../types/evcs';
import {
  detectMeterSpike,
  formatCountdown,
  formatEtb,
  formatRelativeTime,
  maskPhone,
} from '../services/evcsMath';
import {getChargePointAdapter} from '../services/chargePointAdapter';

export function AttendantView() {
  const {
    currentUser,
    stations,
    store,
    updateSlotStatus,
    callDriverInQueue,
    markNoShow,
    startSession,
    finalizeCdrAndFreePort,
    reconcileTelebirrPayment,
  } = useApp();

  const [nowMs, setNowMs] = useState(() => Date.now());

  // End Session & Verify Energy (CDR) Modal state (SRS Figure 3.3)
  const [cdrModalSlot, setCdrModalSlot] = useState<ChargerSlot | null>(null);
  const [cdrModalSession, setCdrModalSession] = useState<ChargingSession | null>(null);
  const [rawMeterKwh, setRawMeterKwh] = useState('90.00');
  const [verifiedKwh, setVerifiedKwh] = useState('48.50');
  const [disputeNotes, setDisputeNotes] = useState('');
  const [submittingCdr, setSubmittingCdr] = useState(false);

  // Walk-in start session modal
  const [walkInSlot, setWalkInSlot] = useState<ChargerSlot | null>(null);
  const [walkInPhone, setWalkInPhone] = useState('+251 91 ');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const station = useMemo(() => {
    if (!currentUser?.assignedStationId) return null;
    return stations.find((s) => s.placeId === currentUser.assignedStationId) ?? null;
  }, [stations, currentUser?.assignedStationId]);

  const stationQueue = useMemo(() => {
    if (!station) return [];
    return store.queues
      .filter(
        (q) =>
          q.stationId === station.placeId &&
          (q.status === 'waiting' || q.status === 'notified')
      )
      .sort((a, b) => a.position - b.position);
  }, [store.queues, station]);

  const unpaidPayments = useMemo(() => {
    if (!station) return [];
    return store.sessions
      .filter(
        (s) =>
          s.stationId === station.placeId &&
          s.sessionStatus === 'COMPLETED' &&
          s.paymentStatus !== 'PAID'
      )
      .sort(
        (a, b) =>
          new Date(b.endedAt ?? b.startedAt).getTime() -
          new Date(a.endedAt ?? a.startedAt).getTime()
      );
  }, [store.sessions, station]);

  if (!station) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-3">
        <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-lg font-semibold text-slate-900">No station assigned</h2>
        <p className="text-sm text-slate-600">
          Ask a network administrator to assign your attendant account to an active station.
        </p>
      </div>
    );
  }

  function openCdrModal(slot: ChargerSlot) {
    const activeSes = store.sessions.find(
      (s) => s.slotId === slot.id && s.sessionStatus === 'ACTIVE'
    );
    const estDurationMin = activeSes
      ? Math.max(10, Math.round((Date.now() - new Date(activeSes.startedAt).getTime()) / 60000))
      : 50;
    const defaultKwh = activeSes?.kwhDelivered
      ? activeSes.kwhDelivered.toFixed(2)
      : Math.min(60, (slot.powerKw * estDurationMin) / 60 * 0.85).toFixed(2);

    setCdrModalSlot(slot);
    setCdrModalSession(activeSes ?? null);
    setRawMeterKwh(defaultKwh);
    setVerifiedKwh(defaultKwh);
    setDisputeNotes('');
  }

  const modalDurationMin = cdrModalSession
    ? Math.max(10, Math.round((nowMs - new Date(cdrModalSession.startedAt).getTime()) / 60000))
    : 50;
  const rawNum = Math.max(0, Number(rawMeterKwh) || 0);
  const verifiedNum = Math.max(0, Number(verifiedKwh) || 0);
  const spikeCheck = detectMeterSpike(rawNum, cdrModalSlot?.powerKw ?? 60, modalDurationMin);
  const calculatedFare = verifiedNum * station.tariffEtbPerKwh + station.serviceFeeEtb;

  async function handleFinalizeCdr(flagUnpaid: boolean) {
    if (!cdrModalSlot || !station) return;
    setSubmittingCdr(true);
    try {
      if (cdrModalSession) {
        await finalizeCdrAndFreePort({
          sessionId: cdrModalSession.id,
          rawMeterKwh: rawNum,
          verifiedKwh: verifiedNum,
          disputeNotes,
          flagUnpaid,
        });
      } else {
        // Fallback if a bay was manually marked occupied without an active CDR row
        await updateSlotStatus(station.placeId, cdrModalSlot.id, 'available');
      }
      setCdrModalSlot(null);
      setCdrModalSession(null);
    } finally {
      setSubmittingCdr(false);
    }
  }

  async function handleStartWalkIn() {
    if (!walkInSlot || !station) return;
    await startSession(station.placeId, walkInSlot.id, {
      driverName: 'Walk-in Driver',
      driverPhone: walkInPhone.trim() || undefined,
    });
    setWalkInSlot(null);
  }

  return (
    <div className="p-4 lg:p-7 max-w-7xl w-full mx-auto space-y-6">
      {/* SRS Figure 3.3: Dark Slate CPMS Station Console Header */}
      <div className="bg-slate-900 text-white rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h2 className="text-base sm:text-lg font-semibold tracking-tight whitespace-nowrap">
            CPMS Station Console
          </h2>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-sm font-medium text-slate-200">{station.name}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="px-2.5 py-1 rounded-md bg-slate-700 text-white tabular-nums">
            Queue: {stationQueue.length}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-amber-500 text-slate-950 tabular-nums">
            Unpaid: {unpaidPayments.length}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-emerald-600 text-white">
            Phase 1 Manual
          </span>
        </div>
      </div>

      {/* Live Charge Point Grid + Queue Sidebar */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Live Charge Point Grid (Station Source of Truth)
            </h3>
            <span className="font-mono text-xs text-slate-500">
              Tariff: {formatEtb(station.tariffEtbPerKwh)}/kWh
            </span>
          </div>

          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {station.chargers.map((slot) => {
              const adapter = getChargePointAdapter(slot.controlMode);
              const activeSession = store.sessions.find(
                (s) => s.slotId === slot.id && s.sessionStatus === 'ACTIVE'
              );
              const heldCountdown = formatCountdown(slot.expectedFinishAt, nowMs);
              const elapsedMin = activeSession
                ? Math.max(1, Math.round((nowMs - new Date(activeSession.startedAt).getTime()) / 60000))
                : null;
              const matchedQueue = stationQueue.find((q) => q.assignedChargerId === slot.id);

              const borderClass =
                slot.status === 'available'
                  ? 'border-emerald-500'
                  : slot.status === 'held'
                    ? 'border-amber-500'
                    : slot.status === 'out_of_service'
                      ? 'border-rose-500'
                      : 'border-amber-600/80';

              const badgeClass =
                slot.status === 'available'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                  : slot.status === 'held'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : slot.status === 'out_of_service'
                      ? 'bg-rose-50 text-rose-700 border-rose-300'
                      : 'bg-amber-100 text-amber-900 border-amber-300';

              return (
                <div
                  key={slot.id}
                  className={`bg-white border-2 ${borderClass} rounded-xl p-4 flex flex-col justify-between gap-4 shadow-sm`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {slot.label} <span className="text-slate-400">|</span> {slot.connectorType}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {slot.powerKw} kW · {slot.speedTier}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold border rounded whitespace-nowrap font-mono ${badgeClass}`}
                      >
                        {slot.status === 'held'
                          ? `HELD ${heldCountdown.label}`
                          : slot.status.replace('_', ' ').toUpperCase()}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                      <p className="font-mono text-slate-500">
                        Mode: <strong className="text-slate-800">{adapter.mode}</strong>
                        {adapter.mode !== 'MANUAL' && !slot.lastHeartbeatAt ? ' (No heartbeat)' : ''}
                      </p>
                      {slot.status === 'occupied' && (
                        <>
                          <p>Driver: {maskPhone(activeSession?.driverPhone ?? slot.activeDriverPhone)}</p>
                          <p className="font-mono">Elapsed: {elapsedMin ?? 1} mins</p>
                        </>
                      )}
                      {slot.status === 'held' && (
                        <>
                          <p>Next FIFO: {maskPhone(matchedQueue?.driverPhone ?? slot.activeDriverPhone)}</p>
                          <p className={heldCountdown.expired ? 'text-rose-600 font-semibold' : 'text-amber-700 font-medium'}>
                            {heldCountdown.expired ? 'Grace window expired!' : 'Grace Countdown Active'}
                          </p>
                        </>
                      )}
                      {slot.status === 'available' && (
                        <p className="text-emerald-700 font-medium">Ready for Next Vehicle</p>
                      )}
                      {slot.status === 'out_of_service' && (
                        <p className="text-rose-700 font-medium">Maintenance Lock Enabled</p>
                      )}
                    </div>
                  </div>

                  {/* Single primary action per card (<= 3 clicks workflow, NFR-04) */}
                  <div className="space-y-1.5">
                    {slot.status === 'occupied' && (
                      <button
                        type="button"
                        onClick={() => openCdrModal(slot)}
                        className="w-full min-h-[44px] px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                      >
                        End Session &amp; Verify kWh
                      </button>
                    )}

                    {slot.status === 'held' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void startSession(station.placeId, slot.id, {
                              driverId: matchedQueue?.driverId ?? slot.activeDriverId,
                              driverName: matchedQueue?.driverName ?? slot.activeDriverName,
                              driverPhone: matchedQueue?.driverPhone ?? slot.activeDriverPhone,
                              queueId: matchedQueue?.id,
                            })
                          }
                          className="w-full min-h-[44px] px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          Confirm Driver Arrival
                        </button>
                        {matchedQueue && (
                          <button
                            type="button"
                            onClick={() => void markNoShow(matchedQueue.id)}
                            className="w-full h-8 text-[11px] font-medium text-amber-800 hover:bg-amber-50 rounded-md"
                          >
                            Mark No-Show (Strike {matchedQueue.noShowCount + 1}/2)
                          </button>
                        )}
                      </>
                    )}

                    {slot.status === 'available' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setWalkInPhone('+251 91 ');
                            setWalkInSlot(slot);
                          }}
                          className="min-h-[44px] px-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          Start Walk-In
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateSlotStatus(station.placeId, slot.id, 'out_of_service')}
                          className="min-h-[44px] px-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Lock
                        </button>
                      </div>
                    )}

                    {slot.status === 'out_of_service' && (
                      <button
                        type="button"
                        onClick={() => void updateSlotStatus(station.placeId, slot.id, 'available')}
                        className="w-full min-h-[44px] px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg inline-flex items-center justify-center gap-1.5"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Release Maintenance Lock
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Station FIFO Queue Sidebar */}
        <section className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              FIFO Waiting Queue ({stationQueue.length})
            </h3>
            {stationQueue.some((q) => q.status === 'waiting') && (
              <button
                type="button"
                onClick={() => void callDriverInQueue(station.placeId)}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                <BellRing className="w-3.5 h-3.5" />
                Call Next
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {stationQueue.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No drivers waiting in FIFO queue at {station.name}.
              </div>
            ) : (
              stationQueue.map((entry) => {
                const cd = formatCountdown(entry.graceExpiresAt, nowMs);
                return (
                  <div key={entry.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          <span className="font-mono text-slate-400 mr-1.5">#{entry.position}</span>
                          {entry.driverName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {maskPhone(entry.driverPhone)} · {entry.connectorType} · {formatRelativeTime(entry.joinedAt)}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                          Strikes: {entry.noShowCount} / 1
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded font-mono ${
                          entry.status === 'notified'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {entry.status === 'notified' ? `HELD ${cd.label}` : 'WAITING'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {entry.status === 'waiting' ? (
                        <button
                          type="button"
                          onClick={() => void callDriverInQueue(station.placeId, entry.id)}
                          className="flex-1 h-9 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center justify-center gap-1"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Notify
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void markNoShow(entry.id)}
                          className="flex-1 h-9 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
                        >
                          No-Show
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Telebirr Manual Reconciliation Queue (FR-11) */}
      <section className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Pending &amp; Flagged Unpaid Telebirr Bills ({unpaidPayments.length})
        </h3>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs min-w-[640px]">
            <thead>
              <tr className="bg-slate-800 text-white text-left">
                <th className="py-3 px-4">CDR ID</th>
                <th className="py-3 px-4">Charger</th>
                <th className="py-3 px-4">Driver Phone</th>
                <th className="py-3 px-4">Telebirr Ref</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {unpaidPayments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 px-4 text-center text-slate-500">
                    All completed CDRs at {station.name} are reconciled via Telebirr.
                  </td>
                </tr>
              ) : (
                unpaidPayments.map((ses) => (
                  <tr key={ses.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      #CDR-{ses.cdrNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">{ses.slotLabel}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{maskPhone(ses.driverPhone)}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">{ses.telebirrTxRef ?? '—'}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      {formatEtb(ses.totalEtb)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-50 border border-amber-300 text-amber-800">
                        {ses.paymentStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          void reconcileTelebirrPayment({
                            sessionId: ses.id,
                            paymentId: ses.paymentId,
                            status: 'PAID',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Confirm Paid
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SRS Figure 3.3: END SESSION & VERIFY ENERGY (CDR) MODAL */}
      {cdrModalSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55">
          <div className="w-full max-w-2xl bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide">
                End Session &amp; Verify Energy (CDR) — Charger {cdrModalSlot.label}
              </h3>
              <button
                type="button"
                onClick={() => setCdrModalSlot(null)}
                aria-label="Close CDR modal"
                className="p-1 text-slate-300 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Raw Meter Reading + Automatic Spike Warning */}
              <div className="grid sm:grid-cols-12 gap-3 items-center">
                <label className="sm:col-span-4 text-xs font-semibold text-slate-700">
                  Raw Charger Unit Reading (kWh):
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={rawMeterKwh}
                  onChange={(e) => setRawMeterKwh(e.target.value)}
                  className={`sm:col-span-3 h-10 px-3 text-sm font-mono font-bold rounded-lg border-2 ${
                    spikeCheck.isSpike
                      ? 'border-rose-500 text-rose-700 bg-rose-50'
                      : 'border-slate-300 text-slate-900 bg-white'
                  }`}
                />
                <div className="sm:col-span-5 text-xs">
                  {spikeCheck.isSpike ? (
                    <span className="inline-flex items-start gap-1.5 text-rose-700 font-semibold leading-snug">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      {spikeCheck.message}
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      Duration: ~{modalDurationMin} min · Max nominal ~{spikeCheck.maxTheoreticalKwh.toFixed(1)} kWh
                    </span>
                  )}
                </div>
              </div>

              {/* Attendant Verified kWh + Calculated Fare */}
              <div className="grid sm:grid-cols-12 gap-3 items-center">
                <label className="sm:col-span-4 text-xs font-semibold text-slate-700">
                  Attendant Verified Energy (kWh):
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={verifiedKwh}
                  onChange={(e) => setVerifiedKwh(e.target.value)}
                  className="sm:col-span-3 h-10 px-3 text-sm font-mono font-bold text-emerald-800 bg-emerald-50 border-2 border-emerald-500 rounded-lg"
                />
                <div className="sm:col-span-5 text-xs text-slate-700">
                  Calculated Fare:{' '}
                  <strong className="font-mono text-sm text-slate-900">
                    {formatEtb(calculatedFare)}
                  </strong>{' '}
                  <span className="text-slate-500">
                    (at {station.tariffEtbPerKwh.toFixed(2)} ETB/kWh)
                  </span>
                </div>
              </div>

              {/* Meter Override Audit Note */}
              <div className="grid sm:grid-cols-12 gap-3 items-start">
                <label className="sm:col-span-4 text-xs font-semibold text-slate-700 pt-2">
                  Meter Override Audit Note:
                </label>
                <textarea
                  rows={2}
                  value={disputeNotes}
                  onChange={(e) => setDisputeNotes(e.target.value)}
                  placeholder="e.g., Unit display spiked to 90 kWh; verified vehicle BMS intake at 48.50 kWh."
                  className="sm:col-span-8 p-2.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  disabled={submittingCdr}
                  onClick={() => void handleFinalizeCdr(false)}
                  className="flex-[1.5] min-h-[44px] px-4 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                >
                  Finalize CDR, Send Telebirr Bill &amp; Immediately Free {cdrModalSlot.label}
                </button>
                <button
                  type="button"
                  disabled={submittingCdr}
                  onClick={() => void handleFinalizeCdr(true)}
                  className="flex-1 min-h-[44px] px-4 text-xs font-bold text-amber-900 bg-amber-50 border-2 border-amber-500 hover:bg-amber-100 rounded-lg disabled:opacity-60"
                >
                  Flag Unpaid &amp; Reopen Port Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Walk-in Start Modal */}
      {walkInSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Start Walk-In Session ({walkInSlot.label})
              </h3>
              <button
                type="button"
                onClick={() => setWalkInSlot(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Driver Telebirr Phone (optional)
              </label>
              <input
                type="tel"
                value={walkInPhone}
                onChange={(e) => setWalkInPhone(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWalkInSlot(null)}
                className="flex-1 h-10 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleStartWalkIn()}
                className="flex-1 h-10 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                Start Charging
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
