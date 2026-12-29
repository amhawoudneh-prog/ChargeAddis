import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Printer,
  ReceiptText,
  Smartphone,
  X,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ChargingSession} from '../types/evcs';
import {formatEtb} from '../services/evcsMath';

function paymentBadge(status: ChargingSession['paymentStatus']): {
  label: string;
  className: string;
} {
  if (status === 'PAID') {
    return {
      label: 'PAID',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (status === 'FLAGGED_UNPAID') {
    return {
      label: 'FLAGGED UNPAID',
      className: 'bg-amber-50 text-amber-800 border-amber-300',
    };
  }
  return {
    label: 'UNPAID (PENDING SYNC)',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

function durationLabel(startIso: string, endIso?: string): string {
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const mins = Math.max(1, Math.round((end - new Date(startIso).getTime()) / 60000));
  return `${mins} mins`;
}

export function SessionPaymentView() {
  const {currentUser, store, myActiveSession, reconcileTelebirrPayment, pushToast} = useApp();
  const [selectedCdr, setSelectedCdr] = useState<ChargingSession | null>(null);
  const [manualTxRef, setManualTxRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isStaff = currentUser?.role === 'attendant' || currentUser?.role === 'admin';

  // Drivers see only their own CDRs; staff/admins can view all network CDRs
  const completedCdrs = useMemo(() => {
    return store.sessions
      .filter((s) => s.sessionStatus === 'COMPLETED')
      .filter((s) => isStaff || s.driverId === currentUser?.id)
      .sort(
        (a, b) =>
          new Date(b.endedAt ?? b.startedAt).getTime() -
          new Date(a.endedAt ?? a.startedAt).getTime()
      );
  }, [store.sessions, isStaff, currentUser?.id]);

  // Highlight latest unpaid CDR first (SRS Figure 3.2 right screen)
  const featuredCdr =
    selectedCdr ??
    completedCdrs.find((c) => c.paymentStatus !== 'PAID') ??
    completedCdrs[0] ??
    null;

  async function handleTelebirrLaunch(cdr: ChargingSession) {
    const merchant = cdr.telebirrMerchantCode || 'TB-EV-HUB';
    const ref = cdr.telebirrTxRef || `TB-${cdr.cdrNumber}`;
    const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/payments/telebirr/initiate`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            paymentId: cdr.paymentId ?? cdr.id,
            telebirrTxRef: ref,
            amountEtb: cdr.totalEtb,
            merchantCode: merchant,
          }),
        });
        const data = await res.json();
        pushToast({
          title: 'Telebirr Payment Reference Ready',
          message:
            data.message ||
            `Pay ${formatEtb(cdr.totalEtb)} to merchant ${merchant} with Ref: ${ref}.`,
          tone: 'amber',
        });
        return;
      } catch {
        // Express API optional when running frontend-only; fall through cleanly.
      }
    }

    pushToast({
      title: 'Telebirr SuperApp / QR Reference',
      message: `Pay ${formatEtb(cdr.totalEtb)} to merchant ${merchant} with Ref: ${ref}. The attendant can confirm once received.`,
      tone: 'amber',
    });
  }

  async function handleConfirmManualPayment(cdr: ChargingSession) {
    setSubmitting(true);
    try {
      await reconcileTelebirrPayment({
        sessionId: cdr.id,
        paymentId: cdr.paymentId,
        status: 'PAID',
        telebirrTxRef: manualTxRef.trim() || cdr.telebirrTxRef,
      });
      setManualTxRef('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="p-5 lg:p-8 max-w-6xl w-full mx-auto space-y-7">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Session Receipts (CDR) &amp; Telebirr Billing
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Telebirr is the sole accepted payment method · Ports reopen immediately while payment syncs asynchronously.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold">
          <Smartphone className="w-3.5 h-3.5" />
          Telebirr Only
        </span>
      </div>

      {/* Active session notice */}
      {myActiveSession && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-950">
                Active charging session · {myActiveSession.stationName} ({myActiveSession.slotLabel})
              </p>
              <p className="text-xs text-emerald-800">
                Started {new Date(myActiveSession.startedAt).toLocaleTimeString('en-ET', {hour: '2-digit', minute: '2-digit'})} · The attendant will verify delivered kWh and issue your CDR when finished.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-emerald-700 text-white">
            ACTIVE
          </span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* SRS Figure 3.2 Right: Featured CDR Receipt & Telebirr Deep-Link Card */}
        <section className="lg:col-span-5">
          {featuredCdr ? (
            <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
              <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Session Receipt &amp; Payment</span>
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-emerald-600 text-white tabular-nums">
                  CDR #{featuredCdr.cdrNumber}
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {featuredCdr.stationName} | Charger {featuredCdr.slotLabel} ({featuredCdr.powerKw} kW)
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {featuredCdr.connectorType} · {featuredCdr.driverName}
                  </p>
                </div>

                <div className="space-y-2 py-3 border-y border-slate-200 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Session Duration</span>
                    <span className="font-medium text-slate-900 font-mono tabular-nums">
                      {durationLabel(featuredCdr.startedAt, featuredCdr.endedAt)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Verified Energy</span>
                    <span className="font-semibold text-emerald-700 font-mono tabular-nums">
                      {(featuredCdr.verifiedKwh ?? featuredCdr.kwhDelivered).toFixed(2)} kWh (Attendant Verified)
                    </span>
                  </div>
                  {featuredCdr.meterOverride && (
                    <div className="rounded bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900">
                      <strong>Meter override applied:</strong> Raw {featuredCdr.rawMeterKwh?.toFixed(2)} kWh → Verified {featuredCdr.verifiedKwh?.toFixed(2)} kWh.
                      {featuredCdr.disputeNotes ? ` (${featuredCdr.disputeNotes})` : ''}
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Applied Tariff</span>
                    <span className="font-mono text-slate-900 tabular-nums">
                      {featuredCdr.tariffEtbPerKwh.toFixed(2)} ETB / kWh
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-100 text-sm font-bold text-slate-900">
                    <span>TOTAL FARE DUE</span>
                    <span className="font-mono tabular-nums">{formatEtb(featuredCdr.totalEtb)}</span>
                  </div>
                </div>

                {/* Telebirr-only CTA */}
                {featuredCdr.paymentStatus !== 'PAID' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleTelebirrLaunch(featuredCdr)}
                      className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-bold uppercase tracking-wide text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
                    >
                      <Smartphone className="w-4 h-4" />
                      <span>Pay {formatEtb(featuredCdr.totalEtb)} via Telebirr App</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <p className="text-[11px] text-center text-slate-500 -mt-2">
                      Pre-fills merchant <span className="font-mono">{featuredCdr.telebirrMerchantCode ?? 'TB-EV-HUB'}</span> &amp; amount (manual reconciliation active until live merchant API keys are enabled).
                    </p>

                    <div className="rounded-lg bg-amber-50 border border-amber-300 p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>PAYMENT STATUS: {paymentBadge(featuredCdr.paymentStatus).label}</span>
                      </div>
                      <p className="text-[11px] text-amber-900 leading-relaxed">
                        Charger {featuredCdr.slotLabel} was <strong>reopened immediately</strong> for the next waiting driver while your Telebirr transaction awaits confirmation.
                      </p>
                      <div className="bg-white border border-amber-300 rounded px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-900">
                        Telebirr Ref: {featuredCdr.telebirrTxRef ?? `TB-${featuredCdr.cdrNumber}`}
                      </div>
                    </div>

                    {isStaff && (
                      <div className="pt-2 border-t border-slate-100 space-y-2 no-print">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Attendant Manual Confirmation
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={manualTxRef}
                            onChange={(e) => setManualTxRef(e.target.value)}
                            placeholder={featuredCdr.telebirrTxRef ?? 'Telebirr tx ref'}
                            className="flex-1 h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleConfirmManualPayment(featuredCdr)}
                            className="h-9 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
                          >
                            Mark PAID
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3.5 space-y-1.5 text-xs text-emerald-900">
                    <div className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>TELEBIRR PAYMENT CONFIRMED</span>
                    </div>
                    <p className="font-mono text-[11px]">
                      Ref: {featuredCdr.telebirrTxRef}
                    </p>
                    {featuredCdr.confirmedAt && (
                      <p className="text-[11px] text-emerald-800">
                        Confirmed {new Date(featuredCdr.confirmedAt).toLocaleString('en-ET')}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full h-9 inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg no-print"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print CDR Receipt
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
              <ReceiptText className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">No CDR receipts yet</p>
              <p className="text-xs text-slate-500">
                Completed charging sessions appear here with verified kWh and Telebirr references.
              </p>
            </div>
          )}
        </section>

        {/* CDR History Table */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {isStaff ? 'All Charge Detail Records (CDRs)' : 'Your Charge Detail Records'}
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {completedCdrs.length} records
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs min-w-[540px]">
              <thead>
                <tr className="bg-slate-800 text-white text-left font-medium">
                  <th className="py-3 px-3.5">CDR</th>
                  <th className="py-3 px-3.5">Hub &amp; Port</th>
                  <th className="py-3 px-3.5 text-right">Verified kWh</th>
                  <th className="py-3 px-3.5 text-right">Total</th>
                  <th className="py-3 px-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedCdrs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                      No completed charging sessions yet.
                    </td>
                  </tr>
                ) : (
                  completedCdrs.map((cdr) => {
                    const badge = paymentBadge(cdr.paymentStatus);
                    const isSelected = featuredCdr?.id === cdr.id;
                    return (
                      <tr
                        key={cdr.id}
                        onClick={() => setSelectedCdr(cdr)}
                        className={`cursor-pointer hover:bg-slate-50 ${
                          isSelected ? 'bg-emerald-50/50' : ''
                        }`}
                      >
                        <td className="py-3 px-3.5 font-mono font-semibold text-slate-900 tabular-nums">
                          #{cdr.cdrNumber}
                        </td>
                        <td className="py-3 px-3.5">
                          <p className="font-medium text-slate-900">{cdr.stationName}</p>
                          <p className="text-[11px] text-slate-500">
                            {cdr.slotLabel} · {cdr.connectorType}
                            {cdr.meterOverride ? ' · Override' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700">
                          {(cdr.verifiedKwh ?? cdr.kwhDelivered).toFixed(2)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatEtb(cdr.totalEtb)}
                        </td>
                        <td className="py-3 px-3.5 text-right">
                          <span className={`inline-block px-2 py-0.5 text-[10px] font-bold border rounded whitespace-nowrap ${badge.className}`}>
                            {cdr.paymentStatus === 'PAID' && cdr.meterOverride
                              ? 'PAID (Override)'
                              : badge.label.replace(' (PENDING SYNC)', '')}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {selectedCdr && (
            <button
              type="button"
              onClick={() => setSelectedCdr(null)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
            >
              <X className="w-3 h-3" />
              Show latest unpaid CDR
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
