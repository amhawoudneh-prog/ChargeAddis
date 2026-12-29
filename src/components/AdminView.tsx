import React, {useEffect, useMemo, useState} from 'react';
import {Plus, RotateCcw} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ConnectorType, UserRole} from '../types/evcs';
import {formatEtb, maskPhone} from '../services/evcsMath';

export function AdminView() {
  const {
    stations,
    store,
    isSupabaseLive,
    addStation,
    updateStationSettings,
    updateUserRole,
    resetDemoData,
    pushToast,
  } = useApp();

  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  // Station Onboarding form (works directly with DB — no Google Maps API required!)
  const [stationName, setStationName] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('9.0192');
  const [lng, setLng] = useState('38.7525');
  const [operatorName, setOperatorName] = useState('teleEV Charge Hub');
  const [merchantCode, setMerchantCode] = useState('TB-EV-NEW');
  const [tariff, setTariff] = useState('12.0');
  const [bayCount, setBayCount] = useState('4');
  const [defaultConnector, setDefaultConnector] = useState<ConnectorType>('CCS2');
  const [defaultPowerKw, setDefaultPowerKw] = useState('60');
  const [adding, setAdding] = useState(false);
  const [settingsStationId, setSettingsStationId] = useState('');
  const [settingsOperator, setSettingsOperator] = useState('');
  const [settingsTariff, setSettingsTariff] = useState('');
  const [settingsServiceFee, setSettingsServiceFee] = useState('');
  const [settingsMerchantCode, setSettingsMerchantCode] = useState('');
  const [settingsOpenTime, setSettingsOpenTime] = useState('06:00');
  const [settingsCloseTime, setSettingsCloseTime] = useState('23:00');
  const [savingSettings, setSavingSettings] = useState(false);

  const settingsStation =
    stations.find((station) => station.placeId === settingsStationId) ?? stations[0] ?? null;

  useEffect(() => {
    if (!settingsStation) return;
    setSettingsStationId(settingsStation.placeId);
    setSettingsOperator(settingsStation.operatorName);
    setSettingsTariff(String(settingsStation.tariffEtbPerKwh));
    setSettingsServiceFee(String(settingsStation.serviceFeeEtb));
    setSettingsMerchantCode(settingsStation.telebirrMerchantCode);
    setSettingsOpenTime(settingsStation.openTime ?? '06:00');
    setSettingsCloseTime(settingsStation.closeTime ?? '23:00');
  }, [
    settingsStation?.placeId,
    settingsStation?.operatorName,
    settingsStation?.tariffEtbPerKwh,
    settingsStation?.serviceFeeEtb,
    settingsStation?.telebirrMerchantCode,
    settingsStation?.openTime,
    settingsStation?.closeTime,
  ]);

  const completedSessions = useMemo(
    () => store.sessions.filter((s) => s.sessionStatus === 'COMPLETED'),
    [store.sessions]
  );

  const paidSessions = useMemo(
    () => completedSessions.filter((s) => s.paymentStatus === 'PAID'),
    [completedSessions]
  );

  const flaggedSessions = useMemo(
    () => completedSessions.filter((s) => s.paymentStatus === 'FLAGGED_UNPAID'),
    [completedSessions]
  );

  const totalVerifiedKwh = useMemo(
    () => completedSessions.reduce((sum, s) => sum + (s.verifiedKwh ?? s.kwhDelivered), 0),
    [completedSessions]
  );

  const reconciledEtb = useMemo(
    () => paidSessions.reduce((sum, s) => sum + s.totalEtb, 0),
    [paidSessions]
  );

  const flaggedEtb = useMemo(
    () => flaggedSessions.reduce((sum, s) => sum + s.totalEtb, 0),
    [flaggedSessions]
  );

  const avgDurationMin = useMemo(() => {
    if (completedSessions.length === 0) return 0;
    const total = completedSessions.reduce((sum, s) => {
      const end = s.endedAt ? new Date(s.endedAt).getTime() : Date.now();
      return sum + Math.max(5, Math.round((end - new Date(s.startedAt).getTime()) / 60000));
    }, 0);
    return Math.round(total / completedSessions.length);
  }, [completedSessions]);

  // Queue governance summary (SRS Figure 3.4 footer)
  const queueGovernance = useMemo(() => {
    const joins = store.queues.length;
    const firstStrikes = store.queues.filter((q) => q.noShowCount === 1).length;
    const secondStrikes = store.queues.filter((q) => q.status === 'removed' || q.noShowCount >= 2).length;
    return {joins, firstStrikes, secondStrikes};
  }, [store.queues]);

  // Audit log: Meter overrides + Flagged Unpaid + Unpaid CDRs
  const auditRows = useMemo(() => {
    return completedSessions
      .filter((s) => s.meterOverride || s.paymentStatus !== 'PAID')
      .sort(
        (a, b) =>
          new Date(b.endedAt ?? b.startedAt).getTime() -
          new Date(a.endedAt ?? a.startedAt).getTime()
      );
  }, [completedSessions]);

  // Real session-derived peak-hour distribution
  const hourlyBuckets = useMemo(() => {
    const hours = [6, 8, 10, 12, 14, 16, 18, 20, 22];
    const counts = hours.map((h) => ({
      hour: `${String(h).padStart(2, '0')}:00`,
      sessions: 0,
    }));
    for (const s of store.sessions) {
      const h = new Date(s.startedAt).getHours();
      const idx = counts.findIndex((_, i) => h < (hours[i] + 2));
      const target = idx === -1 ? counts.length - 1 : idx;
      counts[target].sessions += 1;
    }
    const max = Math.max(1, ...counts.map((c) => c.sessions));
    return counts.map((c) => ({...c, pct: Math.round((c.sessions / max) * 100)}));
  }, [store.sessions]);

  async function handleOnboardStation(e: React.FormEvent) {
    e.preventDefault();
    if (!stationName.trim() || !address.trim()) {
      pushToast({
        title: 'Missing station info',
        message: 'Enter both station name and Addis Ababa address.',
        tone: 'amber',
      });
      return;
    }
    setAdding(true);
    try {
      await addStation({
        name: stationName.trim(),
        address: address.trim(),
        location: {
          lat: Number(lat) || 9.0192,
          lng: Number(lng) || 38.7525,
        },
        operatorName,
        tariffEtbPerKwh: Number(tariff) || 12.0,
        telebirrMerchantCode: merchantCode.trim() || 'TB-EV-NEW',
        bayCount: Number(bayCount) || 4,
        defaultConnector,
        defaultPowerKw: Number(defaultPowerKw) || 60,
        operatingHours: '06:00 – 23:00 EAT',
      });
      setStationName('');
      setAddress('');
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveStationSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settingsStation) return;

    const tariffValue = Number(settingsTariff);
    const serviceFeeValue = Number(settingsServiceFee);
    if (
      !settingsOperator.trim() ||
      !settingsMerchantCode.trim() ||
      !Number.isFinite(tariffValue) ||
      tariffValue <= 0 ||
      !Number.isFinite(serviceFeeValue) ||
      serviceFeeValue < 0 ||
      !settingsOpenTime ||
      !settingsCloseTime
    ) {
      pushToast({
        title: 'Invalid station settings',
        message: 'Enter a positive tariff, non-negative service fee, and complete station details.',
        tone: 'amber',
      });
      return;
    }

    setSavingSettings(true);
    try {
      await updateStationSettings(settingsStation.placeId, {
        operatorName: settingsOperator.trim(),
        tariffEtbPerKwh: tariffValue,
        serviceFeeEtb: serviceFeeValue,
        telebirrMerchantCode: settingsMerchantCode.trim(),
        openTime: settingsOpenTime,
        closeTime: settingsCloseTime,
      });
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="p-4 lg:p-7 max-w-7xl w-full mx-auto space-y-7">
      {/* SRS Figure 3.4: Dark Slate Report Header */}
      <div className="bg-slate-900 text-white rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold tracking-tight">
            Multi-Station Operations, Meter Override &amp; Telebirr Reconciliation Report
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            {stations.length} Active Hubs · {new Date().toLocaleDateString('en-ET', {dateStyle: 'medium'})}
          </p>
        </div>

        {!isSupabaseLive && (
          <button
            type="button"
            onClick={resetDemoData}
            className="h-9 px-3 text-xs font-medium text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo Store
          </button>
        )}
      </div>

      {/* SRS Figure 3.4: 4 Bordered Operational KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border-2 border-emerald-600 rounded-xl p-4">
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums">
            {completedSessions.length} Sessions
          </p>
          <p className="text-xs text-slate-600 mt-1">Completed Charge Detail Records</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Peak corridor: 11:00 AM – 1:00 PM</p>
        </div>

        <div className="bg-white border-2 border-slate-300 rounded-xl p-4">
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums">
            {totalVerifiedKwh.toFixed(2)} kWh
          </p>
          <p className="text-xs text-slate-600 mt-1">Total Verified Energy</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Avg Session: {avgDurationMin} mins</p>
        </div>

        <div className="bg-white border-2 border-emerald-500 rounded-xl p-4">
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums">
            {formatEtb(reconciledEtb)}
          </p>
          <p className="text-xs text-slate-600 mt-1">Reconciled via Telebirr</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{paidSessions.length} Paid Sessions</p>
        </div>

        <div className="bg-white border-2 border-amber-500 rounded-xl p-4">
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums">
            {formatEtb(flaggedEtb)}
          </p>
          <p className="text-xs text-slate-600 mt-1">
            Flagged Unpaid ({flaggedSessions.length} Sessions)
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Ports Reopened On-Time</p>
        </div>
      </div>

      {/* SRS Figure 3.4: Flagged Unpaid Sessions & Meter Anomaly Override Audit Log */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Flagged Unpaid Sessions &amp; Meter Anomaly Override Audit Log
          </h3>
          <span className="text-xs font-mono text-slate-500">{auditRows.length} entries</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs min-w-[700px]">
            <thead>
              <tr className="bg-slate-800 text-white text-left">
                <th className="py-3 px-4">CDR ID</th>
                <th className="py-3 px-4">Charger</th>
                <th className="py-3 px-4">Driver Phone</th>
                <th className="py-3 px-4 text-right">Raw kWh</th>
                <th className="py-3 px-4 text-right">Verified kWh</th>
                <th className="py-3 px-4 text-right">Amount (ETB)</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 px-4 text-center text-slate-500">
                    No flagged unpaid sessions or meter overrides logged yet.
                  </td>
                </tr>
              ) : (
                auditRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      #CDR-{row.cdrNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">{row.slotLabel}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{maskPhone(row.driverPhone)}</td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums ${row.meterOverride ? 'text-rose-700 font-bold' : 'text-slate-700'}`}>
                      {(row.rawMeterKwh ?? row.kwhDelivered).toFixed(2)}
                      {row.meterOverride ? ' (Spike)' : ''}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                      {(row.verifiedKwh ?? row.kwhDelivered).toFixed(2)} kWh
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatEtb(row.totalEtb)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                          row.paymentStatus === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        }`}
                      >
                        {row.paymentStatus === 'PAID' && row.meterOverride
                          ? 'PAID (Override)'
                          : row.paymentStatus.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 font-mono">
            Queue Governance Summary: {queueGovernance.joins} Digital Queue Joins |{' '}
            {queueGovernance.firstStrikes} First-Strike No-Show Re-Queues |{' '}
            {queueGovernance.secondStrikes} Second-Strike Removals
          </div>
        </div>
      </section>

      {/* Peak-Hour Distribution + Station Onboarding */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Session Start Distribution (Live DB)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Derived directly from recorded charging_sessions timestamps
              </p>
            </div>
            {hoveredBar !== null && (
              <span className="text-xs font-mono font-semibold text-emerald-700">
                {hourlyBuckets[hoveredBar].hour} · {hourlyBuckets[hoveredBar].sessions} session(s)
              </span>
            )}
          </div>

          <div className="h-48 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200">
            {hourlyBuckets.map((bar, idx) => (
              <div
                key={bar.hour}
                onMouseEnter={() => setHoveredBar(idx)}
                onMouseLeave={() => setHoveredBar(null)}
                className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer"
              >
                <div
                  className={`w-full rounded-t-md transition-colors ${
                    bar.sessions === 0
                      ? 'bg-slate-100'
                      : hoveredBar === idx
                        ? 'bg-emerald-700'
                        : 'bg-emerald-500'
                  }`}
                  style={{height: `${Math.max(bar.sessions > 0 ? 14 : 4, bar.pct)}%`}}
                  title={`${bar.hour}: ${bar.sessions} sessions`}
                />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 -mt-3">
            {hourlyBuckets.map((bar) => (
              <span key={bar.hour} className="flex-1 text-center font-mono text-[11px] text-slate-500">
                {bar.hour.slice(0, 2)}h
              </span>
            ))}
          </div>
        </section>

        {/* Onboard New Charging Hub */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Onboard New Station</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Adds a station + MANUAL charge points directly to the database (Telebirr merchant code required).
            </p>
          </div>

          <form onSubmit={handleOnboardStation} className="space-y-3">
            <input
              type="text"
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              placeholder="Station name (e.g., Piassa Central EV Hub)"
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street / neighborhood, Addis Ababa"
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Latitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Longitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Tariff (ETB/kWh)</label>
                <input
                  type="number"
                  step="0.5"
                  value={tariff}
                  onChange={(e) => setTariff(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Telebirr Merchant</label>
                <input
                  type="text"
                  value={merchantCode}
                  onChange={(e) => setMerchantCode(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Charge Points</label>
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
                <label className="block text-[11px] text-slate-600 mb-0.5">Power (kW)</label>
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

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Operator</label>
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-0.5">Primary Connector</label>
                <select
                  value={defaultConnector}
                  onChange={(e) => setDefaultConnector(e.target.value as ConnectorType)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {(['CCS2', 'GB/T', 'Type 2', 'CHAdeMO'] as ConnectorType[]).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={adding}
              className="w-full h-10 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {adding ? 'Adding...' : 'Onboard Charging Station'}
            </button>
          </form>
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Station Configuration</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage operator, tariffs, Telebirr merchant, and operating hours across the network.
          </p>
        </div>
        {settingsStation ? (
          <form onSubmit={handleSaveStationSettings} className="space-y-3">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-station">
                  Station
                </label>
                <select
                  id="settings-station"
                  value={settingsStation.placeId}
                  onChange={(e) => setSettingsStationId(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {stations.map((station) => (
                    <option key={station.placeId} value={station.placeId}>
                      {station.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-operator">
                  Operator
                </label>
                <input
                  id="settings-operator"
                  value={settingsOperator}
                  onChange={(e) => setSettingsOperator(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-tariff">
                  Tariff (ETB/kWh)
                </label>
                <input
                  id="settings-tariff"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={settingsTariff}
                  onChange={(e) => setSettingsTariff(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-service-fee">
                  Service Fee (ETB)
                </label>
                <input
                  id="settings-service-fee"
                  type="number"
                  min="0"
                  step="0.01"
                  value={settingsServiceFee}
                  onChange={(e) => setSettingsServiceFee(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-merchant">
                  Telebirr Merchant Code
                </label>
                <input
                  id="settings-merchant"
                  value={settingsMerchantCode}
                  onChange={(e) => setSettingsMerchantCode(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-open-time">
                    Opens
                  </label>
                  <input
                    id="settings-open-time"
                    type="time"
                    value={settingsOpenTime}
                    onChange={(e) => setSettingsOpenTime(e.target.value)}
                    className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1" htmlFor="settings-close-time">
                    Closes
                  </label>
                  <input
                    id="settings-close-time"
                    type="time"
                    value={settingsCloseTime}
                    onChange={(e) => setSettingsCloseTime(e.target.value)}
                    className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="h-10 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              {savingSettings ? 'Saving...' : 'Save Station Settings'}
            </button>
          </form>
        ) : (
          <p className="text-sm text-slate-500">No stations are available to configure.</p>
        )}
      </section>

      {/* Users, Roles & Assigned Station Management */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Users, RBAC Roles &amp; Attendant Station Assignment
        </h3>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs min-w-[740px]">
            <thead>
              <tr className="bg-slate-800 text-white text-left">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Assigned Station (Attendants)</th>
                <th className="py-3 px-4 text-right">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {store.users.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-medium text-slate-900">{user.name}</td>
                  <td className="py-3 px-4 font-mono text-slate-600">{user.email}</td>
                  <td className="py-3 px-4 font-mono text-slate-600">{user.phone || '—'}</td>
                  <td className="py-3 px-4">
                    {user.role === 'attendant' ? (
                      <select
                        aria-label={`Assigned station for ${user.name}`}
                        value={user.assignedStationId ?? ''}
                        onChange={(e) =>
                          void updateUserRole(user.id, 'attendant', e.target.value || undefined)
                        }
                        className="h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="" disabled>Assign a station</option>
                        {stations.map((s) => (
                          <option key={s.placeId} value={s.placeId}>{s.name}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <select
                      aria-label={`Role for ${user.name}`}
                      value={user.role}
                      onChange={(e) => {
                        const role = e.target.value as UserRole;
                        const assignedStationId =
                          role === 'attendant'
                            ? user.assignedStationId ?? stations[0]?.placeId
                            : undefined;
                        void updateUserRole(user.id, role, assignedStationId);
                      }}
                      className="h-8 px-2.5 text-xs font-medium border border-slate-300 rounded bg-white"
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
