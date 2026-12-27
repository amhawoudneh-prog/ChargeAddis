import {useEffect, useRef, useState} from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {Compass, ExternalLink, Loader2, LocateFixed, RefreshCw, Route as RouteIcon} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {LatLngLiteral, PlaceSnapshot, Station} from '../types/evcs';
import {ADDIS_ABABA_CENTER, formatMinutes} from '../services/evcsMath';

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '').toUpperCase();
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QUOTA') ||
    msg.includes('429')
  );
}

function extractLatLng(loc: unknown): LatLngLiteral | null {
  if (!loc || typeof loc !== 'object') return null;
  const candidate = loc as {
    lat?: number | (() => number);
    lng?: number | (() => number);
  };
  const lat = typeof candidate.lat === 'function' ? candidate.lat() : candidate.lat;
  const lng = typeof candidate.lng === 'function' ? candidate.lng() : candidate.lng;
  if (typeof lat === 'number' && typeof lng === 'number') {
    return {lat, lng};
  }
  return null;
}

/**
 * Headless Places API (New) loader mounted inside APIProvider so stations are
 * fetched once regardless of which dashboard role opens first.
 */
export function PlacesStationLoader() {
  const placesLib = useMapsLibrary('places');
  const {
    syncDiscoveredPlaces,
    setPlacesLoading,
    setPlacesError,
  } = useApp();

  const inFlightRef = useRef<{key: string; promise: Promise<void>} | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const syncRef = useRef(syncDiscoveredPlaces);
  const setLoadingRef = useRef(setPlacesLoading);
  const setErrorRef = useRef(setPlacesError);
  syncRef.current = syncDiscoveredPlaces;
  setLoadingRef.current = setPlacesLoading;
  setErrorRef.current = setPlacesError;

  const placesReady = Boolean(placesLib);

  useEffect(() => {
    if (!placesReady || !placesLib) return;
    const requestKey = 'addis-ababa-evcs-v1';
    if (lastFetchedKeyRef.current === requestKey) return;
    if (inFlightRef.current?.key === requestKey) return;

    let cancelled = false;
    setLoadingRef.current(true);
    setErrorRef.current(null);

    const runFetch = async () => {
      try {
        const PlaceClass = (placesLib as unknown as {
          Place: {
            searchNearby: (req: Record<string, unknown>) => Promise<{places?: Array<Record<string, unknown>>}>;
            searchByText: (req: Record<string, unknown>) => Promise<{places?: Array<Record<string, unknown>>}>;
          };
        }).Place;

        const fields = [
          'id',
          'displayName',
          'location',
          'formattedAddress',
          'googleMapsURI',
          'businessStatus',
        ];

        let rawPlaces: Array<Record<string, unknown>> = [];
        const nearbyRes = await PlaceClass.searchNearby({
          fields,
          locationRestriction: {
            center: ADDIS_ABABA_CENTER,
            radius: 20000,
          },
          includedPrimaryTypes: ['electric_vehicle_charging_station'],
          maxResultCount: 20,
        });
        rawPlaces = nearbyRes?.places ?? [];

        // Empty-result text search fallback only (never retry on quota/API errors).
        if (rawPlaces.length === 0) {
          const textRes = await PlaceClass.searchByText({
            textQuery: 'electric vehicle charging station Addis Ababa',
            fields,
            language: 'en',
            region: 'ET',
            maxResultCount: 16,
          });
          rawPlaces = textRes?.places ?? [];
        }

        const mapped: PlaceSnapshot[] = [];
        for (const p of rawPlaces) {
          const loc = extractLatLng(p.location);
          const id = typeof p.id === 'string' ? p.id : '';
          const name = typeof p.displayName === 'string' ? p.displayName : '';
          if (!id || !name || !loc) continue;
          mapped.push({
            placeId: id,
            name,
            address:
              typeof p.formattedAddress === 'string'
                ? p.formattedAddress
                : 'Addis Ababa, Ethiopia',
            location: loc,
            googleMapsUri:
              typeof p.googleMapsURI === 'string' ? p.googleMapsURI : undefined,
            businessStatus:
              typeof p.businessStatus === 'string' ? p.businessStatus : undefined,
          });
        }

        if (!cancelled) {
          lastFetchedKeyRef.current = requestKey;
          syncRef.current(mapped);
          if (mapped.length === 0) {
            setErrorRef.current(
              'No public EV charging locations were returned for Addis Ababa. Admins can onboard hubs manually using Places search.'
            );
          }
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) {
          lastFetchedKeyRef.current = requestKey;
          setErrorRef.current(
            isQuotaError(err)
              ? 'Google Maps Places quota reached. Please try again later or update your billing plan.'
              : 'Unable to load EV charging locations from Google Maps Places right now.'
          );
        }
      } finally {
        inFlightRef.current = null;
        if (!cancelled) setLoadingRef.current(false);
      }
    };

    inFlightRef.current = {key: requestKey, promise: runFetch()};
    return () => {
      cancelled = true;
    };
  }, [placesReady, placesLib]);

  return null;
}

interface StationMapProps {
  stations: Station[];
  onSelectStation: (stationId: string) => void;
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

  // Pan smoothly to selected station.
  const selectedId = selectedStation?.placeId ?? null;
  const selectedLat = selectedStation?.location.lat ?? null;
  const selectedLng = selectedStation?.location.lng ?? null;

  useEffect(() => {
    if (!map || selectedLat === null || selectedLng === null) return;
    map.panTo({lat: selectedLat, lng: selectedLng});
    const zoom = map.getZoom() ?? 12;
    if (zoom < 13) map.setZoom(14);
  }, [map, selectedId, selectedLat, selectedLng]);

  // Compute and draw route polyline with Route.computeRoutes() (modern Routes API).
  const targetId = routeTargetStation?.placeId ?? null;
  const targetLat = routeTargetStation?.location.lat ?? null;
  const targetLng = routeTargetStation?.location.lng ?? null;
  const originLat = (userLocation ?? ADDIS_ABABA_CENTER).lat;
  const originLng = (userLocation ?? ADDIS_ABABA_CENTER).lng;
  const routesReady = Boolean(routesLib);

  useEffect(() => {
    // Clear existing polylines on route change or clear.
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
            message: 'Unable to calculate driving route right now. Use external Google Maps directions instead.',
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
    placesLoading,
    placesError,
    pushToast,
  } = useApp();

  const [infoWindowId, setInfoWindowId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const infoStation = stations.find((s) => s.placeId === infoWindowId) ?? null;
  const routeTargetStation =
    stations.find((s) => s.placeId === routeTargetStationId) ?? null;

  function handleLocateUser() {
    if (!navigator.geolocation) {
      pushToast({
        title: 'Geolocation unavailable',
        message: 'Using central Addis Ababa as your starting location.',
        tone: 'slate',
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocating(false);
        pushToast({
          title: 'Location updated',
          message: 'Distances recalculated from your current GPS position.',
          tone: 'emerald',
        });
      },
      () => {
        setLocating(false);
        pushToast({
          title: 'Location permission declined',
          message: 'Using central Addis Ababa as the default reference point.',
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
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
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

        {/* User origin pin */}
        {userLocation && (
          <AdvancedMarker position={userLocation} title="Your location">
            <div className="w-4 h-4 rounded-full bg-slate-900 border-2 border-white shadow-md" />
          </AdvancedMarker>
        )}

        {/* Live EV station markers */}
        {stations.map((station) => {
          const isSelected = station.placeId === selectedStationId;
          const isOpen = station.availableCount > 0;
          const bgClass = isOpen
            ? 'bg-emerald-600 text-white border-emerald-700'
            : station.reservedCount > 0
              ? 'bg-amber-500 text-white border-amber-600'
              : 'bg-slate-800 text-white border-slate-900';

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
                  isSelected ? 'scale-110 ring-2 ring-emerald-300 ring-offset-1' : 'hover:scale-105'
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
            <div className="min-w-[200px] max-w-[240px] p-0.5 text-slate-900">
              <p className="text-sm font-semibold leading-snug">{infoStation.name}</p>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                {infoStation.address}
              </p>
              <div className="flex items-center gap-2 text-xs mt-2 font-mono tabular-nums">
                <span
                  className={
                    infoStation.availableCount > 0
                      ? 'text-emerald-700 font-semibold'
                      : 'text-amber-700 font-semibold'
                  }
                >
                  {infoStation.availableCount}/{infoStation.chargers.length} open
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-600">
                  {formatMinutes(infoStation.estimatedWaitMin)}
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
                {infoStation.googleMapsUri && (
                  <a
                    href={infoStation.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 ml-auto"
                  >
                    <span>Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {/* Compact legend overlay (bottom-left) */}
      <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-[11px] text-slate-700 flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
          Open bays
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
          Reserved
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-800" />
          Full
        </span>
      </div>

      {/* Geolocation + Route reset controls (top-right) */}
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

      {/* Loading / empty / error overlays */}
      {placesLoading && (
        <div className="absolute top-3 left-3 bg-white/95 border border-slate-200 rounded-lg px-3 py-2 shadow-sm flex items-center gap-2 text-xs text-slate-700">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
          <span>Loading charging stations...</span>
        </div>
      )}

      {!placesLoading && placesError && (
        <div className="absolute top-3 left-3 max-w-xs bg-white border border-amber-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs text-amber-900 flex items-start gap-2">
          <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
          <span>{placesError}</span>
        </div>
      )}
    </div>
  );
}
