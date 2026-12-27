import {useEffect, useMemo, useState} from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  CreditCard,
  MapPin,
  Printer,
  Smartphone,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ChargingSession, PaymentMethod} from '../types/evcs';
import {formatDurationSeconds, formatEtb} from '../services/evcsMath';

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  desc: string;
}> = [
  {id: 'Telebirr', label: 'Telebirr', desc: 'Instant mobile money checkout'},
  {id: 'NFC Tap', label: 'NFC Tap', desc: 'Contactless station badge'},
  {id: 'Bank Card', label: 'Bank Card', desc: 'Visa / Mastercard / local debit'},
  {id: 'Cash / POS', label: 'Cash / POS', desc: 'Settle with station attendant'},
];

export function SessionPaymentView() {
  const {
    currentUser,
    store,
    stations,
    myActiveSession,
    completeSessionAndPay,
    startSession,
    setActiveView,
  } = useApp();

  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveKwh, setLiveKwh] = useState(0.4);
  const [liveSoc, setLiveSoc] = useState(22);
  const [fastDemo, setFastDemo] = useState(true);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Telebirr');
  const [telebirrPhone, setTelebirrPhone] = useState(
    currentUser?.phone ?? '+251 91 234 5678'
  );
  const [telebirrPin, setTelebirrPin] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [receiptModalSession, setReceiptModalSession] =
    useState<ChargingSession | null>(null);

  const batteryCapacity = currentUser?.batteryCapacityKwh ?? 60.5;

  // Live session timer & simulated kWh / SOC ticker for presentation.
  useEffect(() => {
    if (!myActiveSession) {
      setElapsedSec(0);
      return;
    }
    const baseElapsed = Math.max(
      0,
      Math.floor((Date.now() - new Date(myActiveSession.startedAt).getTime()) / 1000)
    );
    setElapsedSec(baseElapsed);
    setLiveKwh(myActiveSession.kwhDelivered);
    setLiveSoc(myActiveSession.startSocPct);

    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      // Fast demo mode accelerates simulated energy delivery so presenters can watch cost climb.
      const rateFactor = fastDemo ? 0.14 : 0.015;
      setLiveKwh((prev) => {
        const next = Math.min(batteryCapacity * 0.78, prev + rateFactor * (myActiveSession.powerKw / 100));
        const socPct = Math.min(
          myActiveSession.targetSocPct,
          myActiveSession.startSocPct + (next / batteryCapacity) * 100
        );
        setLiveSoc(socPct);
        return Number(next.toFixed(2));
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [myActiveSession, batteryCapacity, fastDemo]);

  const paidReceipts = useMemo(() => {
    return store.sessions
      .filter((s) => s.status === 'paid')
      .sort(
        (a, b) =>
          new Date(b.paidAt ?? b.startedAt).getTime() -
          new Date(a.paidAt ?? a.startedAt).getTime()
      );
  }, [store.sessions]);

  const openStation = stations.find((s) => s.availableCount > 0) ?? null;

  const liveEnergyCost = myActiveSession
    ? liveKwh * myActiveSession.tariffEtbPerKwh
    : 0;
  const liveTotalEtb = myActiveSession
    ? liveEnergyCost + myActiveSession.serviceFeeEtb
    : 0;

  function handleConfirmPayment() {
    if (!myActiveSession) return;
    setCheckoutError(null);

    if (paymentMethod === 'Telebirr') {
      const cleaned = telebirrPhone.replace(/\s+/g, '');
      if (cleaned.length < 9) {
        setCheckoutError('Enter a valid Telebirr phone number (e.g. +251 91 234 5678).');
        return;
      }
      if (telebirrPin.trim().length < 4) {
        setCheckoutError('Enter your 4-digit Telebirr confirmation PIN to authorize payment.');
        return;
      }
    }

    setProcessingPayment(true);
    window.setTimeout(() => {
      try {
        const paid = completeSessionAndPay(myActiveSession.id, {
          kwhDelivered: Math.max(0.5, liveKwh),
          currentSocPct: Math.max(myActiveSession.startSocPct + 1, liveSoc),
          paymentMethod,
          telebirrPhone: paymentMethod === 'Telebirr' ? telebirrPhone : undefined,
        });
        setCheckoutOpen(false);
        setTelebirrPin('');
        setReceiptModalSession(paid);
      } catch (err) {
        setCheckoutError(err instanceof Error ? err.message : 'Payment failed.');
      } finally {
        setProcessingPayment(false);
      }
    }, 650);
  }

  return (
    <div className="p-5 lg:p-8 max-w-6xl w-full mx-auto space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Charging session &amp; Telebirr billing
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Track live energy delivery, estimate session cost, settle via Telebirr, and print digital receipts.
          </p>
        </div>
        {myActiveSession && (
          <button
            type="button"
            onClick={() => setFastDemo((v) => !v)}
            className={`h-9 px-3 text-xs font-medium rounded-lg border transition-colors ${
              fastDemo
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {fastDemo ? 'Demo speed: Fast (on)' : 'Demo speed: Real-time'}
          </button>
        )}
      </div>

      {/* Active Charging Session Monitor */}
      {myActiveSession ? (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                <BatteryCharging className="w-4 h-4" />
                Active charging session
              </p>
              <h3 className="text-xl font-semibold text-slate-900 mt-1">
                {myActiveSession.stationName}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {myActiveSession.slotLabel} · {myActiveSession.connectorType} ·{' '}
                {myActiveSession.powerKw} kW · {myActiveSession.vehicle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="h-11 px-5 inline-flex items-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <Wallet className="w-4 h-4" />
              <span>Stop &amp; pay with Telebirr</span>
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 py-5 border-y border-slate-200">
            <div>
              <p className="text-xs text-slate-500">Elapsed time</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {formatDurationSeconds(elapsedSec)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Energy delivered</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {liveKwh.toFixed(2)}{' '}
                <span className="text-sm font-normal text-slate-500">kWh</span>
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Battery level</p>
              <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
                {Math.round(liveSoc)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Current total</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {formatEtb(liveTotalEtb)}
              </p>
            </div>
          </div>

          {/* State of Charge progress bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>State of charge ({Math.round(liveSoc)}% of {myActiveSession.targetSocPct}% target)</span>
              <span className="font-mono tabular-nums">
                {myActiveSession.tariffEtbPerKwh.toFixed(2)} ETB/kWh + {myActiveSession.serviceFeeEtb.toFixed(2)} ETB fee
              </span>
            </div>
            <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-500 rounded-full"
                style={{width: `${Math.min(100, Math.round(liveSoc))}%`}}
              />
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
            <Zap className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            No active charging session
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Pick any station with an open bay to launch a live charging session and test Telebirr checkout.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {openStation && (
              <button
                type="button"
                onClick={() => startSession(openStation.placeId)}
                className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <Zap className="w-4 h-4" />
                <span>Start at {openStation.name}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveView('discover')}
              className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              <MapPin className="w-4 h-4" />
              <span>Browse stations</span>
            </button>
          </div>
        </section>
      )}

      {/* Payment Receipt History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            Completed sessions &amp; receipts
          </h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {paidReceipts.length} receipts
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Station &amp; Bay</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4 text-right">Energy</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paidReceipts.map((ses) => (
                <tr key={ses.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                    {ses.transactionRef ?? ses.id}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{ses.stationName}</p>
                    <p className="text-xs text-slate-500">
                      {ses.slotLabel} · {ses.connectorType} · {ses.driverName}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    {ses.paymentMethod ?? 'Telebirr'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                    {ses.kwhDelivered.toFixed(1)} kWh
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {formatEtb(ses.totalEtb)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setReceiptModalSession(ses)}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      View receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Telebirr & Multi-Method Checkout Modal */}
      {checkoutOpen && myActiveSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 no-print">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Complete charging payment
              </h3>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Close checkout"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Bill breakdown */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Energy ({liveKwh.toFixed(2)} kWh × {myActiveSession.tariffEtbPerKwh.toFixed(2)} ETB)</span>
                  <span className="font-mono tabular-nums">{formatEtb(liveEnergyCost)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Station service fee</span>
                  <span className="font-mono tabular-nums">{formatEtb(myActiveSession.serviceFeeEtb)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-semibold text-slate-900">
                  <span>Total due</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatEtb(liveTotalEtb)}
                  </span>
                </div>
              </div>

              {/* Payment method selector */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">Payment method</p>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(opt.id);
                        setCheckoutError(null);
                      }}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        paymentMethod === opt.id
                          ? 'border-emerald-600 bg-emerald-50/50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        {opt.id === 'Telebirr' ? (
                          <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>{opt.label}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Telebirr credentials simulation */}
              {paymentMethod === 'Telebirr' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Telebirr mobile number
                    </label>
                    <input
                      type="tel"
                      value={telebirrPhone}
                      onChange={(e) => setTelebirrPhone(e.target.value)}
                      placeholder="+251 91 234 5678"
                      className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Demo PIN confirmation (any 4 digits)
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      value={telebirrPin}
                      onChange={(e) => setTelebirrPin(e.target.value)}
                      placeholder="••••"
                      className="w-full h-10 px-3 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Frontend simulation — no real money or external Telebirr transaction is triggered.
                  </p>
                </div>
              )}

              {checkoutError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {checkoutError}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="flex-1 h-10 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPayment}
                  disabled={processingPayment}
                  className="flex-[1.6] h-10 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-60"
                >
                  {processingPayment
                    ? 'Confirming...'
                    : `Pay ${formatEtb(liveTotalEtb)}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptModalSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between no-print">
              <div className="flex items-center gap-2 text-emerald-700 text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Digital receipt</span>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalSession(null)}
                aria-label="Close receipt"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-semibold text-slate-900">ChargeAddis</p>
                  <p className="text-xs text-slate-500">EV Charging Payment Receipt</p>
                </div>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  {receiptModalSession.transactionRef}
                </span>
              </div>

              <div className="space-y-2 py-4 border-y border-slate-200 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Station</span>
                  <span className="font-medium text-slate-900 text-right max-w-[220px]">
                    {receiptModalSession.stationName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Bay / Connector</span>
                  <span className="font-mono text-slate-900">
                    {receiptModalSession.slotLabel} · {receiptModalSession.connectorType}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Driver / Vehicle</span>
                  <span className="text-slate-900">
                    {receiptModalSession.driverName} · {receiptModalSession.vehicle}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Method</span>
                  <span className="text-slate-900 font-medium">
                    {receiptModalSession.paymentMethod}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Paid At</span>
                  <span className="font-mono text-slate-700 tabular-nums">
                    {new Date(
                      receiptModalSession.paidAt ?? receiptModalSession.startedAt
                    ).toLocaleString('en-ET')}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>
                    Energy delivered ({receiptModalSession.kwhDelivered.toFixed(2)} kWh)
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatEtb(
                      receiptModalSession.totalEtb - receiptModalSession.serviceFeeEtb
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Service fee</span>
                  <span className="font-mono tabular-nums">
                    {formatEtb(receiptModalSession.serviceFeeEtb)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-semibold text-slate-900">
                  <span>Total paid</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatEtb(receiptModalSession.totalEtb)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 h-10 inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptModalSession(null)}
                  className="flex-1 h-10 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
