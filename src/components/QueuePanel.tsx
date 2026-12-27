import {BellRing, Clock, MapPin, Volume2, VolumeX, Zap} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {formatMinutes, formatRelativeTime} from '../services/evcsMath';

export function QueuePanel() {
  const {
    stations,
    store,
    currentUser,
    myActiveQueue,
    leaveQueue,
    startSession,
    setActiveView,
    setSelectedStationId,
    soundEnabled,
    setSoundEnabled,
  } = useApp();

  if (!currentUser) return null;

  const myHistory = store.queues
    .filter(
      (q) =>
        q.driverId === currentUser.id &&
        (q.status === 'checked_in' ||
          q.status === 'cancelled' ||
          q.status === 'completed')
    )
    .sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime())
    .slice(0, 6);

  const busyStations = [...stations]
    .sort((a, b) => b.queueLength - a.queueLength || b.estimatedWaitMin - a.estimatedWaitMin)
    .slice(0, 6);

  return (
    <div className="p-5 lg:p-8 max-w-6xl w-full mx-auto space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Digital queue &amp; wait tracking
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Monitor live queue positions, estimated wait times, and instant turn-ready notifications.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-2"
        >
          {soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-slate-400" />
          )}
          <span>{soundEnabled ? 'Chime alerts on' : 'Chime alerts muted'}</span>
        </button>
      </div>

      {/* Active Queue Ticket */}
      {myActiveQueue ? (
        <section
          className={`bg-white border rounded-xl p-6 space-y-5 ${
            myActiveQueue.status === 'notified'
              ? 'border-emerald-500'
              : 'border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                {myActiveQueue.status === 'notified' ? (
                  <>
                    <BellRing className="w-4 h-4" />
                    <span>It is your turn to charge</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>Waiting in digital queue</span>
                  </>
                )}
              </div>
              <h3 className="text-xl font-semibold text-slate-900">
                {myActiveQueue.stationName}
              </h3>
              <p className="text-xs text-slate-500">
                {myActiveQueue.vehicle} · {myActiveQueue.connectorType} · Joined{' '}
                {formatRelativeTime(myActiveQueue.joinedAt)}
              </p>
            </div>

            <div className="flex items-center gap-6">
              <div className="text-right">
                <p className="text-xs text-slate-500">Position</p>
                <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                  #{myActiveQueue.position}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Est. wait</p>
                <p className="font-mono text-3xl font-semibold text-emerald-700 tabular-nums">
                  {myActiveQueue.status === 'notified'
                    ? 'NOW'
                    : `${myActiveQueue.estimatedWaitMin}m`}
                </p>
              </div>
            </div>
          </div>

          {/* Clean progress track */}
          <div className="space-y-1.5">
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                style={{
                  width:
                    myActiveQueue.status === 'notified'
                      ? '100%'
                      : `${Math.max(18, 100 - myActiveQueue.position * 25)}%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Joined queue</span>
              <span>
                {myActiveQueue.assignedSlotLabel
                  ? `Assigned: ${myActiveQueue.assignedSlotLabel}`
                  : 'Waiting for next bay'}
              </span>
              <span>Ready to plug in</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => startSession(myActiveQueue.stationId)}
              className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <Zap className="w-4 h-4" />
              <span>Check in &amp; start charging</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedStationId(myActiveQueue.stationId);
                setActiveView('discover');
              }}
              className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              <MapPin className="w-4 h-4" />
              <span>View on map</span>
            </button>
            <button
              type="button"
              onClick={() => leaveQueue(myActiveQueue.id)}
              className="h-10 px-4 text-sm font-medium text-rose-700 hover:bg-rose-50 rounded-lg ml-auto"
            >
              Leave queue
            </button>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
            <Clock className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            You are not currently in a queue
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Select a busy station on the map to reserve your place in line and receive an alert when a bay opens.
          </p>
          <button
            type="button"
            onClick={() => setActiveView('discover')}
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg mt-1"
          >
            <MapPin className="w-4 h-4" />
            <span>Explore stations</span>
          </button>
        </section>
      )}

      {/* Live Station Queue Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            Live queue overview across hubs
          </h3>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {busyStations.length} stations
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Station</th>
                <th className="py-3 px-4 text-right">Open Bays</th>
                <th className="py-3 px-4 text-right">Waiting</th>
                <th className="py-3 px-4 text-right">Est. Wait</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {busyStations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-500">
                    Open Find Chargers to load live station queues from Google Maps.
                  </td>
                </tr>
              ) : (
                busyStations.map((station) => (
                  <tr key={station.placeId} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{station.name}</p>
                      <p className="text-xs text-slate-500 truncate max-w-xs">
                        {station.address}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <span
                        className={
                          station.availableCount > 0
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-700'
                        }
                      >
                        {station.availableCount}/{station.chargers.length}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {station.queueLength}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatMinutes(station.estimatedWaitMin)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStationId(station.placeId);
                          setActiveView('discover');
                        }}
                        className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Queue History */}
      {myHistory.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-slate-900">Your queue history</h3>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {myHistory.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{item.stationName}</p>
                  <p className="text-xs text-slate-500">
                    {item.connectorType} · {formatRelativeTime(item.joinedAt)}
                  </p>
                </div>
                <span className="text-xs font-medium capitalize text-slate-600">
                  {item.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
