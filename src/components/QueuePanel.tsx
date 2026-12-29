import {useEffect, useState} from 'react';
import {AlertTriangle, BellRing, Clock, MapPin, Volume2, VolumeX} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {
  formatCountdown,
  formatMinutes,
  formatRelativeTime,
} from '../services/evcsMath';

export function QueuePanel() {
  const {
    stations,
    store,
    currentUser,
    myActiveQueue,
    leaveQueue,
    setActiveView,
    setSelectedStationId,
    soundEnabled,
    setSoundEnabled,
  } = useApp();

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!currentUser) return null;

  const grace = formatCountdown(myActiveQueue?.graceExpiresAt, nowMs);

  const myHistory = store.queues
    .filter(
      (q) =>
        q.driverId === currentUser.id &&
        (q.status === 'fulfilled' || q.status === 'cancelled' || q.status === 'removed')
    )
    .sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime())
    .slice(0, 8);

  const busyStations = [...stations].sort(
    (a, b) => b.queueLength - a.queueLength || b.estimatedWaitMin - a.estimatedWaitMin
  );

  return (
    <div className="p-5 lg:p-8 max-w-5xl w-full mx-auto space-y-7">
      {/* Dark Header Banner */}
      <div className="bg-slate-900 text-white rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Digital FIFO Queue &amp; 10-Min Grace Tracking
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Strict FIFO per station &amp; connector · 1st no-show re-queues at back · 2nd no-show removes spot.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="h-9 px-3 text-xs font-medium text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg inline-flex items-center gap-2"
        >
          {soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-slate-400" />
          )}
          <span>{soundEnabled ? 'Chime alerts on' : 'Muted'}</span>
        </button>
      </div>

      {/* Active Queue Ticket (SRS Figure 3.2 style) */}
      {myActiveQueue ? (
        <section
          className={`bg-white border-2 rounded-xl overflow-hidden shadow-sm ${
            myActiveQueue.status === 'notified'
              ? 'border-amber-500'
              : 'border-emerald-600'
          }`}
        >
          <div
            className={`px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold ${
              myActiveQueue.status === 'notified'
                ? 'bg-amber-50 text-amber-900 border-b border-amber-200'
                : 'bg-emerald-50 text-emerald-900 border-b border-emerald-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 uppercase tracking-wide">
              {myActiveQueue.status === 'notified' ? (
                <>
                  <BellRing className="w-4 h-4" />
                  <span>Port Held · Arrive Before Countdown Ends</span>
                </>
              ) : (
                <>
                  <Clock className="w-4 h-4" />
                  <span>Your Active Queue Reservation</span>
                </>
              )}
            </span>
            <span className="font-mono">
              Strikes: {myActiveQueue.noShowCount} / 1
            </span>
          </div>

          <div className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-xl font-semibold text-slate-900">
                  {myActiveQueue.stationName}
                </h3>
                <p className="text-xs text-slate-600">
                  Queue Position: <strong className="font-mono">#{myActiveQueue.position} ({myActiveQueue.connectorType})</strong>
                  {' · '}Joined {formatRelativeTime(myActiveQueue.joinedAt)}
                </p>
                <p className="text-xs text-slate-500">
                  {myActiveQueue.status === 'notified'
                    ? `Assigned port: ${myActiveQueue.assignedSlotLabel ?? 'Bay held'}. Check in with the station attendant.`
                    : 'Status: WAITING · Your 10-minute arrival grace timer starts automatically when a matching port is held.'}
                </p>
              </div>

              <div className="flex items-center gap-5">
                <div className="text-right">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Position</p>
                  <p className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                    #{myActiveQueue.position}
                  </p>
                </div>
                {myActiveQueue.status === 'notified' ? (
                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wide text-amber-700">Grace Left</p>
                    <p
                      className={`font-mono text-3xl font-bold tabular-nums ${
                        grace.expired ? 'text-rose-600' : 'text-amber-600'
                      }`}
                    >
                      {grace.label}
                    </p>
                  </div>
                ) : (
                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wide text-slate-500">Est. Wait</p>
                    <p className="font-mono text-3xl font-bold text-emerald-700 tabular-nums">
                      {myActiveQueue.estimatedWaitMin}m
                    </p>
                  </div>
                )}
              </div>
            </div>

            {myActiveQueue.noShowCount === 1 && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  <strong>Strike 1/1 warning:</strong> You missed a previous 10-minute grace window and were moved to the back. A second consecutive no-show removes you from the queue.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setSelectedStationId(myActiveQueue.stationId);
                  setActiveView('discover');
                }}
                className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <MapPin className="w-4 h-4" />
                <span>View Station</span>
              </button>
              <button
                type="button"
                onClick={() => leaveQueue(myActiveQueue.id)}
                className="h-10 px-5 text-sm font-semibold text-rose-700 bg-white border-2 border-rose-500 hover:bg-rose-50 rounded-lg ml-auto"
              >
                Cancel Spot
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
            <Clock className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            No active FIFO queue reservation
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Select a full hub (try <strong>4 Kilo EV Charge Hub</strong>) on Find Chargers to join the conditional FIFO queue and test the 10-minute grace hold.
          </p>
          <button
            type="button"
            onClick={() => setActiveView('discover')}
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg mt-1"
          >
            <MapPin className="w-4 h-4" />
            <span>Explore Stations</span>
          </button>
        </section>
      )}

      {/* Hub Queue Overview Table */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Live queue status across hubs
        </h3>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="bg-slate-800 text-white text-left text-xs font-medium">
                <th className="py-3 px-4">Station</th>
                <th className="py-3 px-4 text-right">Open / Total</th>
                <th className="py-3 px-4 text-right">Held</th>
                <th className="py-3 px-4 text-right">Waiting</th>
                <th className="py-3 px-4 text-right">Est. Wait</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {busyStations.map((station) => (
                <tr key={station.placeId} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{station.name}</p>
                    <p className="text-xs text-slate-500 truncate max-w-xs">{station.address}</p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    <span className={station.availableCount > 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                      {station.availableCount}/{station.chargers.length}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                    {station.heldCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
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
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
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
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{item.stationName}</p>
                  <p className="text-xs text-slate-500">
                    {item.connectorType} · {formatRelativeTime(item.joinedAt)} · Strikes: {item.noShowCount}/2
                  </p>
                </div>
                <span className="text-xs font-semibold uppercase text-slate-600">
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
