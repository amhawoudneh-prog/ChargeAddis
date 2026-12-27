import {useMemo, useState} from 'react';
import {BellRing, Clock, UserCheck, Wrench, X} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ChargerSlot, SlotStatus} from '../types/evcs';
import {formatRelativeTime} from '../services/evcsMath';

const STATUS_ACTIONS: Array<{
  status: SlotStatus;
  label: string;
  activeClass: string;
}> = [
  {
    status: 'available',
    label: 'Available',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
  },
  {
    status: 'occupied',
    label: 'Occupied',
    activeClass: 'bg-slate-800 text-white border-slate-800',
  },
  {
    status: 'reserved',
    label: 'Reserved',
    activeClass: 'bg-amber-500 text-white border-amber-500',
  },
  {
    status: 'out_of_service',
    label: 'Out of service',
    activeClass: 'bg-rose-600 text-white border-rose-600',
  },
];

export function AttendantView() {
  const {
    stations,
    store,
    updateSlotStatus,
    callNextInQueue,
    leaveQueue,
    setActiveView,
  } = useApp();

  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [editingSlot, setEditingSlot] = useState<ChargerSlot | null>(null);
  const [finishMinutes, setFinishMinutes] = useState('30');

  const station = useMemo(() => {
    if (selectedStationId) {
      return stations.find((s) => s.placeId === selectedStationId) ?? stations[0] ?? null;
    }
    // Default to the busiest station so attendants immediately see active queue + bays.
    return (
      [...stations].sort((a, b) => b.queueLength - a.queueLength)[0] ??
      stations[0] ??
      null
    );
  }, [stations, selectedStationId]);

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

  if (!station) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-3">
        <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-lg font-semibold text-slate-900">
          Loading charging stations from Google Maps
        </h2>
        <p className="text-sm text-slate-600">
          Once hubs load, you can toggle bay statuses in one tap and call waiting drivers.
        </p>
        <button
          type="button"
          onClick={() => setActiveView('discover')}
          className="h-10 px-4 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
        >
          Go to Station Discovery
        </button>
      </div>
    );
  }

  function handleSaveFinishTime() {
    if (!station || !editingSlot) return;
    const mins = Math.max(5, Math.min(240, Number(finishMinutes) || 30));
    updateSlotStatus(
      station.placeId,
      editingSlot.id,
      editingSlot.status === 'available' ? 'occupied' : editingSlot.status,
      mins
    );
    setEditingSlot(null);
  }

  return (
    <div className="p-5 lg:p-8 max-w-7xl w-full mx-auto space-y-7">
      {/* Header + station selector */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Attendant bay controls
          </h2>
          <p className="text-sm text-slate-600">
            One-tap status updates sync immediately to waiting drivers and the live map.
          </p>
        </div>

        <div className="flex flex-col gap-1 min-w-[260px]">
          <label
            htmlFor="attendant-station-select"
            className="text-xs font-medium text-slate-500"
          >
            Active station
          </label>
          <select
            id="attendant-station-select"
            value={station.placeId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          >
            {stations.map((s) => (
              <option key={s.placeId} value={s.placeId}>
                {s.name} ({s.availableCount}/{s.chargers.length} open · {s.queueLength} queued)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Available</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-0.5">
            {station.availableCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Occupied</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">
            {station.occupiedCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Reserved</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums mt-0.5">
            {station.reservedCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Out of service</p>
          <p className="font-mono text-2xl font-semibold text-rose-700 tabular-nums mt-0.5">
            {station.outOfServiceCount}
          </p>
        </div>
        <div className="p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">Waiting queue</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">
            {stationQueue.length}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Charger Bay Control Grid */}
        <section className="lg:col-span-8 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            Charger bays ({station.chargers.length})
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            {station.chargers.map((slot) => (
              <div
                key={slot.id}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold text-slate-900">
                      {slot.label}
                    </p>
                    <p className="text-xs text-slate-500">
                      {slot.connectorType} · {slot.powerKw} kW · {slot.speedTier}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold capitalize ${
                      slot.status === 'available'
                        ? 'text-emerald-700'
                        : slot.status === 'reserved'
                          ? 'text-amber-700'
                          : slot.status === 'out_of_service'
                            ? 'text-rose-700'
                            : 'text-slate-700'
                    }`}
                  >
                    {slot.status.replace('_', ' ')}
                  </span>
                </div>

                {(slot.status === 'occupied' || slot.status === 'reserved') && (
                  <div className="flex items-center justify-between text-xs text-slate-600 py-2 border-y border-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      {slot.expectedFinishAt
                        ? `Est. done ${new Date(slot.expectedFinishAt).toLocaleTimeString(
                            'en-ET',
                            {hour: '2-digit', minute: '2-digit'}
                          )}`
                        : 'Finish time not set'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSlot(slot);
                        setFinishMinutes('25');
                      }}
                      className="font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      Edit ETA
                    </button>
                  </div>
                )}

                {/* ≥44px touch targets for rapid tablet/mobile attendant operation */}
                <div className="grid grid-cols-2 gap-2">
                  {STATUS_ACTIONS.map((action) => {
                    const active = slot.status === action.status;
                    return (
                      <button
                        key={action.status}
                        type="button"
                        onClick={() =>
                          updateSlotStatus(station.placeId, slot.id, action.status)
                        }
                        className={`min-h-[44px] px-2.5 text-xs font-medium rounded-lg border transition-colors ${
                          active
                            ? action.activeClass
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {action.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Waiting Queue Operations */}
        <section className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              Station queue ({stationQueue.length})
            </h3>
            {stationQueue.some((q) => q.status === 'waiting') && (
              <button
                type="button"
                onClick={() => callNextInQueue(station.placeId)}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Call next</span>
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {stationQueue.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No drivers waiting at this station right now.
              </div>
            ) : (
              stationQueue.map((entry) => (
                <div key={entry.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="font-mono text-slate-400 mr-1.5">
                          #{entry.position}
                        </span>
                        {entry.driverName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {entry.vehicle} · {entry.connectorType} ·{' '}
                        {formatRelativeTime(entry.joinedAt)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        entry.status === 'notified'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {entry.status === 'notified' ? 'Called' : 'Waiting'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {entry.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={() => callNextInQueue(station.placeId)}
                        className="flex-1 h-9 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center justify-center gap-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Notify
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => leaveQueue(entry.id)}
                      className="flex-1 h-9 text-xs font-medium text-slate-600 border border-slate-200 hover:bg-slate-50 rounded-lg"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Edit Finish Time Modal */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Set expected finish ({editingSlot.label})
              </h3>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                aria-label="Close ETA editor"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Minutes remaining
              </label>
              <input
                type="number"
                min="5"
                max="240"
                value={finishMinutes}
                onChange={(e) => setFinishMinutes(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="flex-1 h-10 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveFinishTime}
                className="flex-1 h-10 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                Update ETA
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
