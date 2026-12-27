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
  Zap,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {
  ConnectorType,
  PaymentMethod,
  SpeedTier,
  Station,
} from '../types/evcs';
import {
  formatDistance,
  formatEtb,
  formatMinutes,
  recommendAlternativeStations,
} from '../services/evcsMath';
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
const PAYMENTS: Array<PaymentMethod | 'All'> = [
  'All',
  'Telebirr',
  'NFC Tap',
  'Bank Card',
  'Cash / POS',
];

function slotStatusLabel(status: string): {text: string; className: string} {
  if (status === 'available') {
    return {text: 'Available', className: 'text-emerald-700 font-medium'};
  }
  if (status === 'reserved') {
    return {text: 'Reserved', className: 'text-amber-700 font-medium'};
  }
  if (status === 'occupied') {
    return {text: 'Occupied', className: 'text-slate-700 font-medium'};
  }
  return {text: 'Out of service', className: 'text-rose-700 font-medium'};
}

export function DriverView() {
  const {
    stations,
    selectedStation,
    selectedStationId,
    setSelectedStationId,
    filters,
    setFilters,
    currentUser,
    placesLoading,
    myActiveQueue,
    myActiveSession,
    routeSummary,
    setRouteTargetStationId,
    joinQueue,
    startSession,
    setActiveView,
  } = useApp();

  const [mobileMode, setMobileMode] = useState<'list' | 'map'>('map');
  const [queueConnector, setQueueConnector] = useState<ConnectorType>(
    currentUser?.preferredConnector ?? 'CCS2'
  );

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
      if (
        filters.payment !== 'All' &&
        !s.paymentMethods.includes(filters.payment)
      ) {
        return false;
      }
      if (filters.availableOnly && s.availableCount === 0) {
        return false;
      }
      return true;
    });
  }, [stations, filters]);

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
    (filters.payment !== 'All' ? 1 : 0) +
    (filters.availableOnly ? 1 : 0);

  function resetFilters() {
    setFilters({
      search: '',
      connector: 'All',
      speed: 'All',
      payment: 'All',
      availableOnly: false,
    });
  }

  function externalDirectionsUrl(station: Station): string {
    if (station.googleMapsUri) return station.googleMapsUri;
    return `https://www.google.com/maps/dir/?api=1&destination=${station.location.lat},${station.location.lng}`;
  }

  const maxPowerKw = (station: Station) =>
    Math.max(...station.chargers.map((c) => c.powerKw), 0);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Compact filter bar */}
      <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) =>
                setFilters((prev) => ({...prev, search: e.target.value}))
              }
              placeholder="Search stations or areas..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <select
            aria-label="Filter by connector type"
            value={filters.connector}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                connector: e.target.value as ConnectorType | 'All',
              }))
            }
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-emerald-600"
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
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Speeds' : s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by payment method"
            value={filters.payment}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                payment: e.target.value as PaymentMethod | 'All',
              }))
            }
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            {PAYMENTS.map((p) => (
              <option key={p} value={p}>
                {p === 'All' ? 'All Payments' : p}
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
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Open bays only
          </button>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2"
            >
              Reset ({activeFiltersCount})
            </button>
          )}

          {/* Mobile list/map toggle */}
          <div className="lg:hidden ml-auto flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setMobileMode('map')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 ${
                mobileMode === 'map'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Map
            </button>
            <button
              type="button"
              onClick={() => setMobileMode('list')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 ${
                mobileMode === 'list'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>
        </div>

        {/* Active queue / session reminder strip */}
        {(myActiveQueue || myActiveSession) && (
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 text-xs">
            {myActiveQueue && (
              <button
                type="button"
                onClick={() => setActiveView('queue')}
                className="inline-flex items-center gap-2 text-emerald-800 hover:text-emerald-900 font-medium"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {myActiveQueue.status === 'notified'
                    ? `It's your turn at ${myActiveQueue.stationName} (${myActiveQueue.assignedSlotLabel ?? 'Bay open'})`
                    : `Queue #${myActiveQueue.position} at ${myActiveQueue.stationName} · ~${myActiveQueue.estimatedWaitMin} min wait`}
                </span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            {myActiveSession && (
              <button
                type="button"
                onClick={() => setActiveView('session')}
                className="inline-flex items-center gap-2 text-emerald-800 hover:text-emerald-900 font-medium"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>
                  Charging active at {myActiveSession.stationName} ({myActiveSession.slotLabel})
                </span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main split pane: List / Detail + Interactive Google Map */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-12">
        {/* Left List / Station Detail Column */}
        <div
          className={`lg:col-span-5 xl:col-span-4 bg-white border-r border-slate-200 flex flex-col min-h-0 overflow-hidden ${
            mobileMode === 'map' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {selectedStation ? (
            <div className="flex-1 overflow-y-auto">
              <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedStationId(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All stations ({filteredStations.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRouteTargetStationId(selectedStation.placeId);
                    setMobileMode('map');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                >
                  <RouteIcon className="w-3.5 h-3.5" />
                  Show route
                </button>
              </div>

              <div className="p-5 space-y-6">
                {/* Station Heading & Key Specs */}
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 leading-snug">
                    {selectedStation.name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {selectedStation.address}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 mt-2.5">
                    <span>{selectedStation.operatorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedStation.operatingHours}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatDistance(selectedStation.distanceKm)}
                    </span>
                  </div>
                </div>

                {/* Flat availability summary row */}
                <div className="grid grid-cols-3 gap-4 py-4 border-y border-slate-200">
                  <div>
                    <p className="text-xs text-slate-500">Available</p>
                    <p
                      className={`font-mono text-xl font-semibold tabular-nums mt-0.5 ${
                        selectedStation.availableCount > 0
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {selectedStation.availableCount}/{selectedStation.chargers.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Wait time</p>
                    <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                      {selectedStation.estimatedWaitMin === 0
                        ? '0 min'
                        : `${selectedStation.estimatedWaitMin} min`}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Tariff</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                      {selectedStation.tariffEtbPerKwh.toFixed(1)}
                      <span className="text-xs font-normal text-slate-500"> ETB</span>
                    </p>
                  </div>
                </div>

                {/* Route summary if computed */}
                {routeSummary?.destinationPlaceId === selectedStation.placeId && (
                  <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-emerald-900">
                    <span className="font-medium">Driving route calculated</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {routeSummary.distanceLabel} · {routeSummary.durationLabel}
                    </span>
                  </div>
                )}

                {/* Primary Actions */}
                <div className="space-y-3">
                  {selectedStation.availableCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => startSession(selectedStation.placeId)}
                      disabled={Boolean(myActiveSession)}
                      className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Zap className="w-4 h-4" />
                      <span>
                        {myActiveSession
                          ? 'Finish active session first'
                          : 'Start charging session'}
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 font-medium">
                          Select connector for queue
                        </span>
                        <select
                          value={queueConnector}
                          onChange={(e) =>
                            setQueueConnector(e.target.value as ConnectorType)
                          }
                          className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                        >
                          {Array.from(
                            new Set(
                              selectedStation.chargers.map((c) => c.connectorType)
                            )
                          ).map((conn) => (
                            <option key={conn} value={conn}>
                              {conn}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          joinQueue(selectedStation.placeId, queueConnector)
                        }
                        className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                      >
                        <Clock className="w-4 h-4" />
                        <span>
                          Join queue ({selectedStation.queueLength} waiting)
                        </span>
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRouteTargetStationId(selectedStation.placeId);
                        setMobileMode('map');
                      }}
                      className="h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <RouteIcon className="w-3.5 h-3.5" />
                      <span>Preview route</span>
                    </button>
                    <a
                      href={externalDirectionsUrl(selectedStation)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <span>Open Google Maps</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Payment Methods */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500">
                    Accepted payments
                  </h3>
                  <p className="text-sm text-slate-800">
                    {selectedStation.paymentMethods.join(' · ')}
                  </p>
                </div>

                {/* Individual Charger Bays */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">
                    Charging bays ({selectedStation.chargers.length})
                  </h3>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedStation.chargers.map((slot) => {
                      const state = slotStatusLabel(slot.status);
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
                              {slot.speedTier}
                              {slot.status === 'occupied' && slot.expectedFinishAt
                                ? ` · Est. free ${new Date(
                                    slot.expectedFinishAt
                                  ).toLocaleTimeString('en-ET', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={state.className}>{state.text}</span>
                            {slot.status === 'available' && !myActiveSession && (
                              <button
                                type="button"
                                onClick={() =>
                                  startSession(selectedStation.placeId, slot.id)
                                }
                                className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                              >
                                Use
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Alternative Recommendations when full */}
                {alternatives.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-200">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">
                        Recommended alternatives nearby
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Ranked by live bay availability, wait time, distance, and connector match.
                      </p>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {alternatives.map((alt) => (
                        <button
                          key={alt.placeId}
                          type="button"
                          onClick={() => setSelectedStationId(alt.placeId)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-2"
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
                              alt.availableCount > 0
                                ? 'text-emerald-700'
                                : 'text-amber-700'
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
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500 shrink-0">
                <span className="font-mono tabular-nums">
                  {filteredStations.length} stations shown
                </span>
                <span>Sorted by distance</span>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {placesLoading && stations.length === 0 ? (
                  <div className="p-4 space-y-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="space-y-2 animate-pulse">
                        <div className="h-4 w-3/4 bg-slate-200 rounded" />
                        <div className="h-3 w-1/2 bg-slate-100 rounded" />
                        <div className="h-3 w-2/3 bg-slate-100 rounded" />
                      </div>
                    ))}
                  </div>
                ) : filteredStations.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-slate-900">
                      No stations match these filters
                    </p>
                    <p className="text-xs text-slate-500">
                      Adjust connector type, speed, or payment method to view available hubs.
                    </p>
                    {activeFiltersCount > 0 && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  filteredStations.map((station) => {
                    const isSelected = station.placeId === selectedStationId;
                    const connectors = Array.from(
                      new Set(station.chargers.map((c) => c.connectorType))
                    ).join(' · ');
                    return (
                      <button
                        key={station.placeId}
                        type="button"
                        onClick={() => setSelectedStationId(station.placeId)}
                        className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 transition-colors ${
                          isSelected ? 'bg-emerald-50/50' : ''
                        }`}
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
                            className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                              station.availableCount > 0
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {station.availableCount}/{station.chargers.length} open
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 mt-2">
                          <span>{connectors}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Up to {maxPowerKw(station)} kW
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatEtb(station.tariffEtbPerKwh)}/kWh
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] mt-1.5 text-slate-500">
                          <span className="truncate">
                            {station.paymentMethods.join(' · ')}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 ml-2">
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
          className={`lg:col-span-7 xl:col-span-8 min-h-[460px] lg:min-h-0 ${
            mobileMode === 'list' ? 'hidden lg:block' : 'block'
          }`}
        >
          <StationMap
            stations={filteredStations}
            onSelectStation={(id) => setSelectedStationId(id)}
          />
        </div>
      </div>
    </div>
  );
}
