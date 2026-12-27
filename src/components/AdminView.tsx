import React, {useMemo, useState} from 'react';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {Plus, RotateCcw, Search} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {
  ConnectorType,
  PaymentMethod,
  PlaceSnapshot,
  UserRole,
} from '../types/evcs';
import {formatEtb} from '../services/evcsMath';

const PEAK_HOURS_DATA = [
  {hour: '06:00', pct: 28, sessions: 14},
  {hour: '08:00', pct: 64, sessions: 32},
  {hour: '10:00', pct: 78, sessions: 39},
  {hour: '12:00', pct: 86, sessions: 43},
  {hour: '14:00', pct: 71, sessions: 35},
  {hour: '16:00', pct: 89, sessions: 45},
  {hour: '18:00', pct: 95, sessions: 48},
  {hour: '20:00', pct: 74, sessions: 37},
  {hour: '22:00', pct: 39, sessions: 19},
];

export function AdminView() {
  const {
    stations,
    store,
    addStationFromPlace,
    updateUserRole,
    resetDemoData,
    pushToast,
  } = useApp();
  const placesLib = useMapsLibrary('places');

  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  // Station Onboarding state (queries live Google Places API New — zero hardcoded coords).
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceSnapshot[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [pickedPlace, setPickedPlace] = useState<PlaceSnapshot | null>(null);
  const [operatorName, setOperatorName] = useState('teleEV Network Partner');
  const [tariff, setTariff] = useState('14.5');
  const [bayCount, setBayCount] = useState('4');
  const [defaultConnector, setDefaultConnector] = useState<ConnectorType>('CCS2');
  const [defaultPowerKw, setDefaultPowerKw] = useState('120');
  const [selectedPayments, setSelectedPayments] = useState<PaymentMethod[]>([
    'Telebirr',
    'NFC Tap',
    'Bank Card',
  ]);

  const totalBays = useMemo(
    () => stations.reduce((sum, s) => sum + s.chargers.length, 0),
    [stations]
  );
  const activeBays = useMemo(
    () =>
      stations.reduce(
        (sum, s) => sum + s.occupiedCount + s.reservedCount,
        0
      ),
    [stations]
  );
  const paidSessions = useMemo(
    () => store.sessions.filter((s) => s.status === 'paid'),
    [store.sessions]
  );
  const totalEnergyKwh = useMemo(
    () => paidSessions.reduce((sum, s) => sum + s.kwhDelivered, 0),
    [paidSessions]
  );
  const totalRevenueEtb = useMemo(
    () => paidSessions.reduce((sum, s) => sum + s.totalEtb, 0),
    [paidSessions]
  );
  const avgWaitMin = useMemo(() => {
    if (stations.length === 0) return 0;
    const sum = stations.reduce((acc, s) => acc + s.estimatedWaitMin, 0);
    return Math.round(sum / stations.length);
  }, [stations]);

  async function handleSearchPlaces(e: React.FormEvent) {
    e.preventDefault();
    if (!placeQuery.trim()) return;
    if (!placesLib) {
      pushToast({
        title: 'Maps library loading',
        message: 'Wait a moment and try searching again.',
        tone: 'slate',
      });
      return;
    }
    setSearchingPlaces(true);
    try {
      const PlaceClass = (placesLib as unknown as {
        Place: {
          searchByText: (req: Record<string, unknown>) => Promise<{
            places?: Array<Record<string, unknown>>;
          }>;
        };
      }).Place;
      const res = await PlaceClass.searchByText({
        textQuery: `${placeQuery.trim()} Addis Ababa`,
        fields: ['id', 'displayName', 'location', 'formattedAddress', 'googleMapsURI'],
        language: 'en',
        region: 'ET',
        maxResultCount: 5,
      });
      const mapped: PlaceSnapshot[] = [];
      for (const p of res?.places ?? []) {
        const loc = p.location as
          | {lat?: number | (() => number); lng?: number | (() => number)}
          | undefined;
        const lat = typeof loc?.lat === 'function' ? loc.lat() : loc?.lat;
        const lng = typeof loc?.lng === 'function' ? loc.lng() : loc?.lng;
        if (typeof p.id === 'string' && typeof p.displayName === 'string' && typeof lat === 'number' && typeof lng === 'number') {
          mapped.push({
            placeId: p.id,
            name: p.displayName,
            address:
              typeof p.formattedAddress === 'string'
                ? p.formattedAddress
                : 'Addis Ababa, Ethiopia',
            location: {lat, lng},
            googleMapsUri:
              typeof p.googleMapsURI === 'string' ? p.googleMapsURI : undefined,
          });
        }
      }
      setPlaceResults(mapped);
      if (mapped.length === 0) {
        pushToast({
          title: 'No matching locations',
          message: 'Try a landmark or neighborhood name in Addis Ababa.',
          tone: 'amber',
        });
      }
    } catch (err) {
      const msg = String(err ?? '').toUpperCase();
      if (msg.includes('QUOTA') || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      pushToast({
        title: 'Place search failed',
        message: 'Unable to query Google Maps Places right now.',
        tone: 'rose',
      });
    } finally {
      setSearchingPlaces(false);
    }
  }

  function togglePayment(method: PaymentMethod) {
    setSelectedPayments((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  }

  function handleOnboardStation(e: React.FormEvent) {
    e.preventDefault();
    if (!pickedPlace) return;
    addStationFromPlace(pickedPlace, {
      operatorName,
      tariffEtbPerKwh: Number(tariff) || 14.5,
      paymentMethods:
        selectedPayments.length > 0 ? selectedPayments : ['Telebirr'],
      bayCount: Number(bayCount) || 4,
      defaultConnector,
      defaultPowerKw: Number(defaultPowerKw) || 120,
      operatingHours: '06:00 – 23:00 EAT',
      isTeleEvPartner: selectedPayments.includes('Telebirr'),
    });
    setPickedPlace(null);
    setPlaceQuery('');
    setPlaceResults([]);
  }

  return (
    <div className="p-5 lg:p-8 max-w-7xl w-full mx-auto space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Admin analytics &amp; management
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Monitor station utilization, peak-hour demand, revenue, onboard new hubs, and manage accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={resetDemoData}
          className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset demo store
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Active / Total bays</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
            {activeBays}
            <span className="text-slate-400 font-normal">/{totalBays}</span>
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {stations.length} stations tracked
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Energy delivered</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
            {totalEnergyKwh.toFixed(1)}{' '}
            <span className="text-sm font-normal text-slate-500">kWh</span>
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {paidSessions.length} paid sessions
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Recorded revenue</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
            {formatEtb(totalRevenueEtb)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Telebirr, NFC &amp; card receipts
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Avg. wait time</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
            {avgWaitMin} min
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Across all active hubs
          </p>
        </div>
      </div>

      {/* Peak Hour Utilization Chart + Station Onboarding */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Peak-hour utilization
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Projected urban corridor demand profile (EAT)
              </p>
            </div>
            {hoveredBar !== null && (
              <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                {PEAK_HOURS_DATA[hoveredBar].hour} · {PEAK_HOURS_DATA[hoveredBar].pct}% ({PEAK_HOURS_DATA[hoveredBar].sessions} sessions)
              </span>
            )}
          </div>

          <div className="h-56 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200">
            {PEAK_HOURS_DATA.map((bar, idx) => (
              <div
                key={bar.hour}
                onMouseEnter={() => setHoveredBar(idx)}
                onMouseLeave={() => setHoveredBar(null)}
                className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
              >
                <div
                  className={`w-full rounded-t-md transition-colors ${
                    hoveredBar === idx
                      ? 'bg-emerald-700'
                      : bar.pct >= 85
                        ? 'bg-emerald-600'
                        : 'bg-emerald-500/75'
                  }`}
                  style={{height: `${bar.pct}%`}}
                  title={`${bar.hour}: ${bar.pct}% utilization`}
                />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 -mt-3">
            {PEAK_HOURS_DATA.map((bar) => (
              <span
                key={bar.hour}
                className="flex-1 text-center font-mono text-[11px] text-slate-500 tabular-nums"
              >
                {bar.hour.slice(0, 2)}h
              </span>
            ))}
          </div>
        </section>

        {/* Station Onboarding Form using Google Maps Places API */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Onboard charging station
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Search a real Addis Ababa location via Google Maps Places, then attach bay &amp; Telebirr specs.
            </p>
          </div>

          {!pickedPlace ? (
            <div className="space-y-3">
              <form onSubmit={handleSearchPlaces} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={placeQuery}
                    onChange={(e) => setPlaceQuery(e.target.value)}
                    placeholder="e.g., Bole Medhanialem or Kazanchis"
                    className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingPlaces}
                  className="h-9 px-3 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  {searchingPlaces ? 'Searching...' : 'Search'}
                </button>
              </form>

              {placeResults.length > 0 && (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {placeResults.map((p) => (
                    <button
                      key={p.placeId}
                      type="button"
                      onClick={() => setPickedPlace(p)}
                      className="w-full px-3 py-2.5 text-left hover:bg-slate-50 transition-colors"
                    >
                      <p className="text-xs font-semibold text-slate-900">{p.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{p.address}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleOnboardStation} className="space-y-3">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-900 truncate">
                    {pickedPlace.name}
                  </p>
                  <p className="text-[11px] text-emerald-800 truncate">
                    {pickedPlace.address}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickedPlace(null)}
                  className="text-[11px] font-medium text-emerald-900 underline shrink-0"
                >
                  Change
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Operator
                  </label>
                  <input
                    type="text"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tariff (ETB/kWh)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={tariff}
                    onChange={(e) => setTariff(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Bays
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={bayCount}
                    onChange={(e) => setBayCount(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Power (kW)
                  </label>
                  <input
                    type="number"
                    min="7"
                    max="350"
                    value={defaultPowerKw}
                    onChange={(e) => setDefaultPowerKw(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Primary connector
                </label>
                <select
                  value={defaultConnector}
                  onChange={(e) => setDefaultConnector(e.target.value as ConnectorType)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {(['CCS2', 'GB/T', 'Type 2', 'CHAdeMO'] as ConnectorType[]).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">
                  Payment methods
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['Telebirr', 'NFC Tap', 'Bank Card', 'Cash / POS'] as PaymentMethod[]).map(
                    (method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => togglePayment(method)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                          selectedPayments.includes(method)
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {method}
                      </button>
                    )
                  )}
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-10 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add station to locator</span>
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Station Throughput Table */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Station throughput &amp; availability
        </h3>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Station</th>
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4 text-right">Open / Total</th>
                <th className="py-3 px-4 text-right">Queue</th>
                <th className="py-3 px-4 text-right">Tariff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500 text-sm">
                    No stations loaded yet. Open Find Chargers or onboard a hub above.
                  </td>
                </tr>
              ) : (
                stations.map((s) => (
                  <tr key={s.placeId} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-500 truncate max-w-xs">{s.address}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{s.operatorName}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      <span
                        className={
                          s.availableCount > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-700'
                        }
                      >
                        {s.availableCount}/{s.chargers.length}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                      {s.queueLength}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900">
                      {formatEtb(s.tariffEtbPerKwh)}/kWh
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* User & Attendant Management Table */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Users &amp; role assignments
        </h3>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Vehicle / Connector</th>
                <th className="py-3 px-4 text-right">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {store.users.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-medium text-slate-900">{user.name}</td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-600">{user.email}</td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums">
                    {user.phone}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {user.vehicleModel
                      ? `${user.vehicleModel} · ${user.preferredConnector ?? '—'}`
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <select
                      aria-label={`Role for ${user.name}`}
                      value={user.role}
                      onChange={(e) =>
                        updateUserRole(user.id, e.target.value as UserRole)
                      }
                      className="h-8 px-2.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-slate-700"
                    >
                      <option value="driver">Driver</option>
                      <option value="attendant">Attendant</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
