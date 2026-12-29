import {X} from 'lucide-react';

const RPCS = [
  {name: 'join_fifo_queue(station_id, connector)', desc: 'FR-02/03 conditional FIFO join with duplicate prevention'},
  {name: 'driver_cancel_fifo_queue(queue_id)', desc: 'Driver-only cancellation; safely releases a held charger'},
  {name: 'admin_update_user_role(user_id, role, station_id)', desc: 'Admin-only role and attendant station assignment'},
  {name: 'attendant_update_charge_point_status(...)', desc: 'Updates port status; freeing a port auto-holds top FIFO driver (10m)'},
  {name: 'attendant_start_session(...)', desc: 'Confirms arrival / walk-in and opens active CDR'},
  {name: 'attendant_mark_no_show(queue_id)', desc: 'FR-05: Strike 1 re-queues at back; Strike 2 removes driver'},
  {name: 'attendant_finalize_cdr(...)', desc: 'FR-08..10: Saves raw & verified kWh, bills Telebirr, frees port instantly'},
  {name: 'reconcile_telebirr_payment(...)', desc: 'FR-11: Manual reconciliation (UNPAID / FLAGGED_UNPAID -> PAID)'},
];

const EXPRESS_ROUTES = [
  {method: 'GET', path: '/api/health', desc: 'Service, Supabase admin, and Telebirr mode status'},
  {method: 'POST', path: '/api/payments/telebirr/initiate', desc: 'Generates Telebirr deep-link / manual payment payload'},
  {method: 'POST', path: '/api/payments/telebirr/callback', desc: 'Async Telebirr webhook -> marks payment_records PAID'},
  {method: 'GET', path: '/api/ocpp/status', desc: 'Phase 2 OCPP 1.6J / 2.0.1 WebSocket gateway placeholder'},
];

export function IntegrationGuideModal({onClose}: {onClose: () => void}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 no-print">
      <div className="w-full max-w-2xl bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-semibold">
              ChargeAddis Architecture &amp; API Docs
            </h3>
            <p className="text-xs text-slate-300">
              React + Supabase (Auth, Postgres 3NF, Realtime) + Express (Telebirr &amp; future OCPP)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close docs"
            className="p-1.5 text-slate-300 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-slate-700 leading-relaxed">
            <strong>Hardware Abstraction (FR-13):</strong> All charge points default to{' '}
            <code className="font-mono font-semibold text-slate-900">control_mode = 'MANUAL'</code>{' '}
            via <code className="font-mono">ManualChargePointAdapter</code>. Nullable columns (
            <code className="font-mono">ocpp_identity_key</code>,{' '}
            <code className="font-mono">firmware_version</code>,{' '}
            <code className="font-mono">last_heartbeat_at</code>) and{' '}
            <code className="font-mono">OcppChargePointAdapter</code> prepare Phase 2 migration cleanly.
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-slate-700 leading-relaxed">
            <strong>Role boundaries:</strong> Drivers use discovery, their own queue, and their own
            CDRs. Attendants operate only their assigned station. Admins manage network
            configuration and reports without routine charger controls.
          </div>

          <div className="space-y-2">
            <h4 className="font-bold uppercase tracking-wide text-slate-500">
              Supabase Atomic Postgres RPCs (supabase/schema.sql)
            </h4>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full min-w-[460px]">
                <tbody className="divide-y divide-slate-100">
                  {RPCS.map((rpc) => (
                    <tr key={rpc.name}>
                      <td className="py-2 px-3 font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {rpc.name}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{rpc.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold uppercase tracking-wide text-slate-500">
              Express Backend Endpoints (server/index.ts)
            </h4>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full min-w-[460px]">
                <tbody className="divide-y divide-slate-100">
                  {EXPRESS_ROUTES.map((ep) => (
                    <tr key={ep.path}>
                      <td className="py-2 px-3 font-mono font-bold text-amber-700">{ep.method}</td>
                      <td className="py-2 px-3 font-mono text-slate-900">{ep.path}</td>
                      <td className="py-2 px-3 text-slate-600">{ep.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
