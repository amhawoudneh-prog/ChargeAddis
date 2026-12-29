import {useMemo, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  ExternalLink,
  List,
  Map as MapIcon,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ConnectorType, SpeedTier, Station} from '../types/evcs';
import {
  formatDistance,
  formatEtb,
  formatMinutes,
  groupConnectorsByType,
  recommendAlternativeStations,
} from '../services/evcsMath';
import {getChargePointAdapter} from '../services/chargePointAdapter';
import {StationMap} from './StationMap';

const CONNECTORS: Array<ConnectorType | 'All'> = [
  'All',
  'CCS2',
  'GB/T',
  'Type 2',
  'CHAdeMO',
];
const SPEEDS: Array<SpeedTier | 'All'> = [
  'All',
  'AC Destination',
  'DC Fast',
  'Ultra-Fast',
];

function slotStatusBadge(status: string): {text: string; className: string} {
  if (status === 'available') {
    return {
      text: 'AVAILABLE',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (status === 'held') {
    return {
      text: 'HELD (10m)',
      className: 'bg-amber-50 text-amber-800 border-amber-300',
    };
  }
  if (status === 'occupied') {
    return {
      text: 'OCCUPIED',
      className: 'bg-slate-100 text-slate-700 border-slate-300',
    };
  }
  return {
    text: 'OUT OF SERVICE',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  };
}

export function DriverView() {
  const {
    store,
    stations,
    selectedStation,
    selectedStationId,
    setSelectedStationId,
    filters,
    setFilters,
    currentUser,
    myActiveQueue,
    routeSummary,
    setRouteTargetStationId,
    joinQueue,
    setActiveView,
  } = useApp();

  const [mobileMode, setMobileMode] = useState<'list' | 'map'>('list');
  const [queueConnector, setQueueConnector] = useState<ConnectorType>(
    currentUser?.preferredConnector ?? 'CCS2'
  );
  const [joining, setJoining] = useState(false);

  const filteredStations = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return stations.filter((s) => {
      if (q) {
        const hay = `${s.name} ${s.address} ${s.operatorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (
        filters.connector !== 'All' &&
        !s.chargers.some((c) => c.connectorType === filters.connector)
      ) {
        return false;
      }
      if (
        filters.speed !== 'All' &&
        !s.chargers.some((c) => c.speedTier === filters.speed)
      ) {
        return false;
      }
      if (filters.availableOnly && s.availableCount === 0) {
        return false;
      }
      return true;
    });
  }, [stations, filters]);

  const connectorGroups = useMemo(() => {
    if (!selectedStation) return [];
    return groupConnectorsByType(
      selectedStation.chargers,
      store.queues,
      selectedStation.placeId
    );
  }, [selectedStation, store.queues]);

  // Keep selected queue connector aligned to one that exists at selected station
  const activeConnectorGroup =
    connectorGroups.find((g) => g.connectorType === queueConnector) ??
    connectorGroups[0] ??
    null;

  const alternatives: Station[] = useMemo(() => {
    if (!selectedStation || selectedStation.availableCount > 0) return [];
    return recommendAlternativeStations(
      selectedStation,
      stations,
      currentUser?.preferredConnector
    );
  }, [selectedStation, stations, currentUser?.preferredConnector]);

  const activeFiltersCount =
    (filters.connector !== 'All' ? 1 : 0) +
    (filters.speed !== 'All' ? 1 : 0) +
    (filters.availableOnly ? 1 : 0);

  function resetFilters() {
    setFilters({search: '', connector: 'All', speed: 'All', availableOnly: false});
  }

  function externalDirectionsUrl(station: Station): string {
    if (station.googleMapsUri) return station.googleMapsUri;
    return `https://www.google.com/maps/dir/?api=1&destination=${station.location.lat},${station.location.lng}`;
  }

  async function handleJoinFifoQueue() {
    if (!selectedStation || !activeConnectorGroup) return;
    setJoining(true);
    try {
      await joinQueue(selectedStation.placeId, activeConnectorGroup.connectorType);
    } finally {
      setJoining(false);
    }
  }

  const maxPowerKw = (station: Station) =>
    Math.max(...station.chargers.map((c) => c.powerKw), 0);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Dark Slate Operational Filter Bar (Hybrid Figure 3.2 style) */}
      <div className="bg-slate-900 text-white border-b border-slate-800 px-4 lg:px-6 py-3 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) =>
                setFilters((prev) => ({...prev, search: e.target.value}))
              }
              placeholder="Search Addis hubs or corridors..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-800 text-white placeholder:text-slate-400 border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
            />
          </div>

          <select
            aria-label="Quick select station"
            value={selectedStationId ?? ''}
            onChange={(e) => setSelectedStationId(e.target.value || null)}
            className="h-9 px-3 text-xs font-medium bg-slate-800 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500 max-w-[220px]"
          >
            <option value="">All Addis Hubs ({stations.length})</option>
            {stations.map((s) => (
              <option key={s.placeId} value={s.placeId}>
                {s.name} ({s.availableCount}/{s.chargers.length})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by connector type"
            value={filters.connector}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                connector: e.target.value as ConnectorType | 'All',
              }))
            }
            className="h-9 px-3 text-xs font-medium bg-slate-800 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
          >
            {CONNECTORS.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Connectors' : c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by charging speed"
            value={filters.speed}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                speed: e.target.value as SpeedTier | 'All',
              }))
            }
            className="h-9 px-3 text-xs font-medium bg-slate-800 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Speeds' : s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              setFilters((prev) => ({...prev, availableOnly: !prev.availableOnly}))
            }
            className={`h-9 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              filters.availableOnly
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
          >
            Open bays only
          </button>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-slate-300 hover:text-white px-2"
            >
              Reset ({activeFiltersCount})
            </button>
          )}

          {/* Telebirr-only badge */}
          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-slate-800 border border-amber-500/40 text-amber-300 rounded-md ml-auto whitespace-nowrap">
            <Smartphone className="w-3 h-3" />
            Telebirr Only
          </span>

          {/* Mobile list/map toggle */}
          <div className="lg:hidden ml-auto flex items-center p-0.5 bg-slate-800 rounded-lg border border-slate-700">
            <button
              type="button"
              onClick={() => setMobileMode('list')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 ${
                mobileMode === 'list' ? 'bg-white text-slate-900' : 'text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Hubs
            </button>
            <button
              type="button"
              onClick={() => setMobileMode('map')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 ${
                mobileMode === 'map' ? 'bg-white text-slate-900' : 'text-slate-300'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Map
            </button>
          </div>
        </div>

        {/* Active queue banner */}
        {myActiveQueue && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setActiveView('queue')}
              className={`inline-flex items-center gap-2 font-medium px-2.5 py-1 rounded-md border ${
                myActiveQueue.status === 'notified'
                  ? 'bg-emerald-600/20 border-emerald-500/60 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {myActiveQueue.status === 'notified'
                  ? `PORT HELD: ${myActiveQueue.assignedSlotLabel ?? 'Bay'} at ${myActiveQueue.stationName} · 10-min grace window`
                  : `FIFO Queue #${myActiveQueue.position} (${myActiveQueue.connectorType}) at ${myActiveQueue.stationName} · Strikes ${myActiveQueue.noShowCount}/1`}
              </span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Main split pane */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-12">
        {/* Left column: Station list or SRS Figure 3.2 Station Detail */}
        <div
          className={`lg:col-span-5 xl:col-span-5 bg-white border-r border-slate-200 flex flex-col min-h-0 overflow-hidden ${
            mobileMode === 'map' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {selectedStation ? (
            <div className="flex-1 overflow-y-auto">
              {/* Station top bar */}
              <div className="sticky top-0 z-10 bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedStationId(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All hubs ({filteredStations.length})
                </button>
                <span className="font-mono text-xs text-emerald-300 tabular-nums">
                  {selectedStation.tariffEtbPerKwh.toFixed(2)} ETB/kWh
                </span>
              </div>

              <div className="p-5 space-y-5">
                {/* Heading */}
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-semibold text-slate-900 leading-snug">
                      {selectedStation.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded shrink-0">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      Manual Verified
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{selectedStation.address}</p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 mt-2">
                    <span>{selectedStation.operatorName}</span>
                    <span>·</span>
                    <span>{selectedStation.operatingHours}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {formatDistance(selectedStation.distanceKm)}
                    </span>
                  </div>
                </div>

                {/* SRS Figure 3.2: LIVE CONNECTOR AVAILABILITY CARDS */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <h3 className="font-semibold uppercase tracking-wide text-slate-500">
                      Live connector availability
                    </h3>
                    <span className="font-mono text-slate-500 tabular-nums">
                      Merchant: {selectedStation.telebirrMerchantCode}
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {connectorGroups.map((group) => {
                      const isFull = group.queueActive;
                      return (
                        <button
                          key={group.connectorType}
                          type="button"
                          onClick={() => setQueueConnector(group.connectorType)}
                          className={`p-3 rounded-lg border-2 text-left transition-colors ${
                            isFull
                              ? 'border-rose-500 bg-rose-50/50'
                              : 'border-emerald-500 bg-emerald-50/50'
                          } ${
                            activeConnectorGroup?.connectorType === group.connectorType
                              ? 'ring-2 ring-slate-900/20'
                              : ''
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900">
                            {group.connectorType} ({group.powerKw} kW)
                          </p>
                          <p
                            className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                              isFull ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {group.available} / {group.operationalTotal} Available
                          </p>
                          <p className="text-[11px] text-slate-600 mt-1">
                            {isFull
                              ? `All ports busy · ${group.queueLength} in FIFO queue`
                              : `${group.held} held · ${group.occupied} charging`}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SRS FR-02: Conditional Digital FIFO Queue Box */}
                {activeConnectorGroup && (
                  <div
                    className={`rounded-xl border p-4 space-y-3 ${
                      activeConnectorGroup.queueActive
                        ? 'bg-slate-50 border-slate-300'
                        : 'bg-emerald-50/60 border-emerald-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Digital Waiting Queue ({activeConnectorGroup.connectorType})
                      </h3>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                          activeConnectorGroup.queueActive
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {activeConnectorGroup.queueActive ? 'Queue Active' : 'No Queue Needed'}
                      </span>
                    </div>

                    {activeConnectorGroup.queueActive ? (
                      <>
                        <div className="flex items-center justify-between gap-3 text-xs text-slate-600">
                          <span>
                            Connector:{' '}
                            <strong className="text-slate-900">
                              {activeConnectorGroup.connectorType} ({activeConnectorGroup.powerKw} kW)
                            </strong>
                          </span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {activeConnectorGroup.queueLength} waiting
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Strict FIFO ordering · 10-minute grace countdown starts automatically when a matching bay frees.
                        </p>
                        <button
                          type="button"
                          onClick={handleJoinFifoQueue}
                          disabled={joining || Boolean(myActiveQueue)}
                          className="w-full h-11 px-4 text-sm font-semibold uppercase tracking-wide text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-50"
                        >
                          {myActiveQueue
                            ? 'Already in an active queue'
                            : joining
                              ? 'Joining queue...'
                              : 'Join FIFO Queue'}
                        </button>
                      </>
                    ) : (
                      <p className="text-xs text-emerald-900 leading-relaxed">
                        {activeConnectorGroup.available} matching{' '}
                        <strong>{activeConnectorGroup.connectorType}</strong> charger(s) are open right now. Per FIFO queue rules, drive straight in — the queue only activates when all matching operational ports are occupied.
                      </p>
                    )}
                  </div>
                )}

                {/* Route summary */}
                {routeSummary?.destinationPlaceId === selectedStation.placeId && (
                  <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-emerald-900">
                    <span className="font-medium">Driving route calculated</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {routeSummary.distanceLabel} · {routeSummary.durationLabel}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRouteTargetStationId(selectedStation.placeId);
                      setMobileMode('map');
                    }}
                    className="h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    <RouteIcon className="w-3.5 h-3.5" />
                    Preview route
                  </button>
                  <a
                    href={externalDirectionsUrl(selectedStation)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Individual Charge Points */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Charge points ({selectedStation.chargers.length})
                  </h3>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedStation.chargers.map((slot) => {
                      const badge = slotStatusBadge(slot.status);
                      const adapter = getChargePointAdapter(slot.controlMode);
                      return (
                        <div
                          key={slot.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {slot.label}{' '}
                              <span className="font-normal text-slate-500">
                                · {slot.connectorType} · {slot.powerKw} kW
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {adapter.mode === 'MANUAL'
                                ? 'Mode: MANUAL (Attendant-verified)'
                                : adapter.describeStatus(slot)}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold border rounded whitespace-nowrap ${badge.className}`}
                          >
                            {badge.text}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Payment policy note */}
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                  <p className="font-semibold">Payment: Telebirr Only</p>
                  <p className="text-amber-900 mt-0.5 leading-relaxed">
                    After charging finishes, the attendant verifies kWh delivered and issues a Charge Detail Record (CDR). Your port reopens immediately while Telebirr payment confirms.
                  </p>
                </div>

                {/* Alternative Recommendations when full */}
                {alternatives.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Recommended alternatives nearby
                    </h3>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {alternatives.map((alt) => (
                        <button
                          key={alt.placeId}
                          type="button"
                          onClick={() => setSelectedStationId(alt.placeId)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {alt.name}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              {formatDistance(alt.distanceKm)} · {formatMinutes(alt.estimatedWaitMin)}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                              alt.availableCount > 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {alt.availableCount}/{alt.chargers.length} open
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600 shrink-0">
                <span className="font-mono font-semibold tabular-nums">
                  {filteredStations.length} Addis hubs
                </span>
                <span>Sorted by distance · Telebirr only</span>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {filteredStations.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-slate-900">
                      No stations match these filters
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      Reset filters
                    </button>
                  </div>
                ) : (
                  filteredStations.map((station) => {
                    const isOpen = station.availableCount > 0;
                    const connectors = Array.from(
                      new Set(station.chargers.map((c) => c.connectorType))
                    ).join(' · ');
                    return (
                      <button
                        key={station.placeId}
                        type="button"
                        onClick={() => setSelectedStationId(station.placeId)}
                        className="w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {station.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {station.address}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded border text-xs font-mono font-bold tabular-nums shrink-0 ${
                              isOpen
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : station.heldCount > 0
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {station.availableCount}/{station.chargers.length} open
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 mt-2">
                          <span>{connectors}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            Up to {maxPowerKw(station)} kW
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums font-medium text-slate-900">
                            {formatEtb(station.tariffEtbPerKwh)}/kWh
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] mt-1.5 text-slate-500">
                          <span>
                            {station.queueLength > 0
                              ? `${station.queueLength} in FIFO queue`
                              : 'No queue'}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatDistance(station.distanceKm)} ·{' '}
                            {formatMinutes(station.estimatedWaitMin)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Map Column */}
        <div
          className={`lg:col-span-7 xl:col-span-7 min-h-[460px] lg:min-h-0 ${
            mobileMode === 'list' ? 'hidden lg:block' : 'block'
          }`}
        >
          <StationMap
            stations={filteredStations}
            onSelectStation={(id) => {
              setSelectedStationId(id);
              setMobileMode('list');
            }}
          />
        </div>
      </div>
    </div>
  );
}
