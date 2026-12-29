import {useEffect, useRef, useState} from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Route as RouteIcon,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {LatLngLiteral, Station} from '../types/evcs';
import {ADDIS_ABABA_CENTER, formatDistance, formatMinutes} from '../services/evcsMath';

const RAW_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
const MAPS_KEY_CONFIGURED = Boolean(RAW_MAPS_KEY && RAW_MAPS_KEY !== 'MY_GOOGLE_MAPS_API_KEY');

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '').toUpperCase();
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QUOTA') ||
    msg.includes('429')
  );
}

interface StationMapProps {
  stations: Station[];
  onSelectStation: (stationId: string) => void;
}

/**
 * Interactive Addis Ababa fallback map placeholder rendered whenever
 * VITE_GOOGLE_MAPS_API_KEY is missing, invalid, or hits quota limits.
 */
function FallbackMapPlaceholder({
  stations,
  selectedStationId,
  onSelectStation,
  reason,
}: {
  stations: Station[];
  selectedStationId: string | null;
  onSelectStation: (id: string) => void;
  reason: string;
}) {
  // Project Addis Ababa lat/lng loosely onto a stylized 100x100 grid so markers stay spatially meaningful.
  const minLat = 8.985;
  const maxLat = 9.055;
  const minLng = 38.725;
  const maxLng = 38.86;

  function toPercent(loc: LatLngLiteral): {left: string; top: string} {
    const x = ((loc.lng - minLng) / (maxLng - minLng)) * 78 + 11;
    const y = (1 - (loc.lat - minLat) / (maxLat - minLat)) * 72 + 14;
    return {
      left: `${Math.max(8, Math.min(92, x))}%`,
      top: `${Math.max(12, Math.min(86, y))}%`,
    };
  }

  return (
    <div className="relative w-full h-full min-h-[420px] bg-slate-900 text-white overflow-hidden flex flex-col">
      {/* Subtle Addis Ababa street-grid SVG placeholder */}
      <svg
        className="absolute inset-0 w-full h-full opacity-20 pointer-events-none"
        aria-hidden="true"
        viewBox="0 0 800 600"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern id="fallback-grid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#64748b" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="800" height="600" fill="url(#fallback-grid)" />
        <path
          d="M 80 420 Q 260 280 420 260 T 720 180"
          fill="none"
          stroke="#10b981"
          strokeWidth="2.5"
          strokeDasharray="8 6"
        />
        <path
          d="M 210 90 L 360 280 L 520 490"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        <circle cx="380" cy="270" r="145" fill="none" stroke="#334155" strokeWidth="1.5" />
        <circle cx="380" cy="270" r="75" fill="none" stroke="#334155" strokeWidth="1" />
      </svg>

      {/* Top info banner */}
      <div className="relative z-10 m-3 bg-slate-800/95 backdrop-blur-sm border border-slate-700 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5 max-w-md shadow-lg">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <p className="font-semibold text-white">Map preview placeholder active</p>
          <p className="text-slate-300 mt-0.5">{reason}</p>
        </div>
      </div>

      {/* Interactive station pins positioned by relative Addis Ababa coordinates */}
      <div className="relative flex-1 min-h-[260px]">
        {stations.map((station) => {
          const pos = toPercent(station.location);
          const isSelected = station.placeId === selectedStationId;
          const isOpen = station.availableCount > 0;
          const badgeClass = isOpen
            ? 'bg-emerald-600 border-emerald-400 text-white'
            : station.heldCount > 0
              ? 'bg-amber-500 border-amber-300 text-slate-950'
              : 'bg-rose-600 border-rose-400 text-white';

          return (
            <button
              key={station.placeId}
              type="button"
              onClick={() => onSelectStation(station.placeId)}
              style={{left: pos.left, top: pos.top}}
              className={`absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center gap-1 transition-transform ${
                isSelected ? 'z-20 scale-110' : 'z-10 hover:scale-105'
              }`}
            >
              <span
                className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold shadow-lg tabular-nums whitespace-nowrap ${badgeClass} ${
                  isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''
                }`}
              >
                {station.availableCount}/{station.chargers.length}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[10px] font-medium text-slate-100 whitespace-nowrap max-w-[140px] truncate">
                {station.name.replace(' EV Charge Hub', '').replace(' Charging Station', '')}
              </span>
            </button>
          );
        })}

        {stations.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
            <MapPin className="w-6 h-6" />
            <span>No stations match the active filters.</span>
          </div>
        )}
      </div>

      {/* Bottom quick-legend */}
      <div className="relative z-10 p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-950/75 border-t border-slate-800 text-[11px] text-slate-300">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
            Held (10m)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
            Full / FIFO Queue
          </span>
        </div>
        <span className="font-mono text-slate-400">
          Addis Ababa schematic · {stations.length} hubs
        </span>
      </div>
    </div>
  );
}

function MapController({
  selectedStation,
  routeTargetStation,
  userLocation,
}: {
  selectedStation: Station | null;
  routeTargetStation: Station | null;
  userLocation: LatLngLiteral | null;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const coreLib = useMapsLibrary('core');
  const coreLibRef = useRef(coreLib);
  coreLibRef.current = coreLib;
  const {setRouteSummary, pushToast} = useApp();
  const polylinesRef = useRef<Array<{setMap: (m: null) => void}>>([]);
  const lastRouteKeyRef = useRef<string | null>(null);
  const setRouteSummaryRef = useRef(setRouteSummary);
  const pushToastRef = useRef(pushToast);
  setRouteSummaryRef.current = setRouteSummary;
  pushToastRef.current = pushToast;

  const selectedId = selectedStation?.placeId ?? null;
  const selectedLat = selectedStation?.location.lat ?? null;
  const selectedLng = selectedStation?.location.lng ?? null;

  useEffect(() => {
    if (!map || selectedLat === null || selectedLng === null) return;
    map.panTo({lat: selectedLat, lng: selectedLng});
    const zoom = map.getZoom() ?? 12;
    if (zoom < 13) map.setZoom(14);
  }, [map, selectedId, selectedLat, selectedLng]);

  const targetId = routeTargetStation?.placeId ?? null;
  const targetLat = routeTargetStation?.location.lat ?? null;
  const targetLng = routeTargetStation?.location.lng ?? null;
  const originLat = (userLocation ?? ADDIS_ABABA_CENTER).lat;
  const originLng = (userLocation ?? ADDIS_ABABA_CENTER).lng;
  const routesReady = Boolean(routesLib);

  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !routesReady || !routesLib || !targetId || targetLat === null || targetLng === null) {
      if (!targetId) {
        lastRouteKeyRef.current = null;
        setRouteSummaryRef.current(null);
      }
      return;
    }

    const requestKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}->${targetId}`;
    if (lastRouteKeyRef.current === requestKey) return;

    let cancelled = false;
    const RouteClass = (routesLib as unknown as {
      Route: {
        computeRoutes: (req: Record<string, unknown>) => Promise<{
          routes?: Array<{
            path?: LatLngLiteral[];
            distanceMeters?: number;
            durationMillis?: number;
            createPolylines: (opts?: Record<string, unknown>) => Array<{setMap: (m: unknown) => void}>;
          }>;
        }>;
      };
    }).Route;

    RouteClass.computeRoutes({
      origin: {lat: originLat, lng: originLng},
      destination: {lat: targetLat, lng: targetLng},
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis'],
    })
      .then((res) => {
        if (cancelled) return;
        lastRouteKeyRef.current = requestKey;
        const route = res?.routes?.[0];
        if (!route) return;

        const lines = route.createPolylines({
          strokeColor: '#059669',
          strokeOpacity: 0.9,
          strokeWeight: 5,
        });
        lines.forEach((line) => line.setMap(map));
        polylinesRef.current = lines;

        const distM = route.distanceMeters ?? 0;
        const durMs = route.durationMillis ?? 0;
        const durMin = Math.max(1, Math.round(durMs / 60000));
        setRouteSummaryRef.current({
          destinationPlaceId: targetId,
          distanceMeters: distM,
          durationMillis: durMs,
          distanceLabel: distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`,
          durationLabel: `${durMin} min drive`,
        });

        const BoundsCtor = (coreLibRef.current as unknown as {
          LatLngBounds?: new () => {extend: (pt: LatLngLiteral) => void};
        })?.LatLngBounds;
        if (route.path && route.path.length > 0 && BoundsCtor) {
          const bounds = new BoundsCtor();
          route.path.forEach((pt) => bounds.extend(pt));
          map.fitBounds(bounds as unknown as Parameters<typeof map.fitBounds>[0], 72);
        }
      })
      .catch((err) => {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) {
          lastRouteKeyRef.current = requestKey;
          pushToastRef.current({
            title: 'Route unavailable',
            message: 'Use the external Google Maps link for turn-by-turn directions.',
            tone: 'amber',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesReady, routesLib, targetId, targetLat, targetLng, originLat, originLng]);

  return null;
}

export function StationMap({stations, onSelectStation}: StationMapProps) {
  const {
    selectedStationId,
    selectedStation,
    userLocation,
    setUserLocation,
    routeTargetStationId,
    setRouteTargetStationId,
    quotaExceeded,
    pushToast,
  } = useApp();

  const [infoWindowId, setInfoWindowId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  if (!MAPS_KEY_CONFIGURED || quotaExceeded) {
    return (
      <FallbackMapPlaceholder
        stations={stations}
        selectedStationId={selectedStationId}
        onSelectStation={onSelectStation}
        reason={
          quotaExceeded
            ? 'Google Maps failed to load or exceeded quota. All station pins, queues, and live updates continue to work normally below.'
            : 'Add VITE_GOOGLE_MAPS_API_KEY to .env to enable live Google Maps tiles. Using interactive Addis Ababa schematic view in the meantime.'
        }
      />
    );
  }

  const infoStation = stations.find((s) => s.placeId === infoWindowId) ?? null;
  const routeTargetStation =
    stations.find((s) => s.placeId === routeTargetStationId) ?? null;

  function handleLocateUser() {
    if (!navigator.geolocation) {
      pushToast({
        title: 'Geolocation unavailable',
        message: 'Using central Addis Ababa as your reference point.',
        tone: 'slate',
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({lat: pos.coords.latitude, lng: pos.coords.longitude});
        setLocating(false);
        pushToast({
          title: 'Location updated',
          message: 'Distances recalculated from your GPS position.',
          tone: 'emerald',
        });
      },
      () => {
        setLocating(false);
        pushToast({
          title: 'Location permission declined',
          message: 'Using central Addis Ababa as default.',
          tone: 'slate',
        });
      },
      {timeout: 8000}
    );
  }

  return (
    <div className="relative w-full h-full min-h-[420px] bg-slate-100 overflow-hidden">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={ADDIS_ABABA_CENTER}
        defaultZoom={12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        className="w-full h-full"
      >
        <MapController
          selectedStation={selectedStation}
          routeTargetStation={routeTargetStation}
          userLocation={userLocation}
        />

        {userLocation && (
          <AdvancedMarker position={userLocation} title="Your location">
            <div className="w-4 h-4 rounded-full bg-slate-900 border-2 border-white shadow-md" />
          </AdvancedMarker>
        )}

        {stations.map((station) => {
          const isSelected = station.placeId === selectedStationId;
          const isOpen = station.availableCount > 0;
          const bgClass = isOpen
            ? 'bg-emerald-600 text-white border-emerald-700'
            : station.heldCount > 0
              ? 'bg-amber-500 text-slate-950 border-amber-600'
              : 'bg-rose-600 text-white border-rose-700';

          return (
            <AdvancedMarker
              key={station.placeId}
              position={station.location}
              title={station.name}
              zIndex={isSelected ? 50 : isOpen ? 20 : 10}
              onClick={() => {
                onSelectStation(station.placeId);
                setInfoWindowId(station.placeId);
              }}
            >
              <button
                type="button"
                className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold shadow-md transition-transform whitespace-nowrap tabular-nums ${bgClass} ${
                  isSelected ? 'scale-110 ring-2 ring-white ring-offset-1' : 'hover:scale-105'
                }`}
              >
                {station.availableCount}/{station.chargers.length}
              </button>
            </AdvancedMarker>
          );
        })}

        {infoStation && (
          <InfoWindow
            position={infoStation.location}
            onCloseClick={() => setInfoWindowId(null)}
            pixelOffset={[0, -34]}
          >
            <div className="min-w-[210px] max-w-[250px] p-0.5 text-slate-900">
              <p className="text-sm font-semibold leading-snug">{infoStation.name}</p>
              <p className="text-xs text-slate-500 mt-0.5">{infoStation.address}</p>
              <div className="flex items-center gap-2 text-xs mt-2 font-mono tabular-nums">
                <span className={infoStation.availableCount > 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  {infoStation.availableCount}/{infoStation.chargers.length} open
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-600">
                  {formatMinutes(infoStation.estimatedWaitMin)} · {formatDistance(infoStation.distanceKm)}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRouteTargetStationId(infoStation.placeId)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                >
                  <RouteIcon className="w-3.5 h-3.5" />
                  <span>Show route</span>
                </button>
                <a
                  href={
                    infoStation.googleMapsUri ||
                    `https://www.google.com/maps/dir/?api=1&destination=${infoStation.location.lat},${infoStation.location.lng}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 ml-auto"
                >
                  <span>Directions</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {/* Legend */}
      <div className="absolute bottom-3 left-3 bg-slate-900/95 text-slate-100 border border-slate-700 rounded-lg px-3 py-2 shadow-sm text-[11px] flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
          Open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
          Held (10m)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
          Full / Queue
        </span>
      </div>

      {/* Controls */}
      <div className="absolute top-3 right-3 flex items-center gap-2">
        {routeTargetStationId && (
          <button
            type="button"
            onClick={() => setRouteTargetStationId(null)}
            className="h-9 px-3 bg-white border border-slate-200 rounded-lg shadow-sm text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Compass className="w-3.5 h-3.5" />
            Clear route
          </button>
        )}
        <button
          type="button"
          onClick={handleLocateUser}
          className="h-9 px-3 bg-white border border-slate-200 rounded-lg shadow-sm text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
        >
          {locating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <LocateFixed className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">My location</span>
        </button>
      </div>
    </div>
  );
}
