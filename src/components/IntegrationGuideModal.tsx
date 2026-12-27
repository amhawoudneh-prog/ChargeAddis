import {X} from 'lucide-react';

const ENDPOINTS = [
  {method: 'POST', path: '/api/auth/login', desc: 'Authenticate user & issue JWT token'},
  {method: 'POST', path: '/api/auth/register', desc: 'Create driver account with EV & connector'},
  {method: 'GET', path: '/api/stations', desc: 'List stations with live slot counts & wait ETA'},
  {method: 'PATCH', path: '/api/stations/:id/slots/:slotId', desc: 'Attendant 1-tap bay state toggle'},
  {method: 'POST', path: '/api/queues', desc: 'Register driver in station digital queue'},
  {method: 'POST', path: '/api/queues/:stationId/call-next', desc: 'Reserve bay & push turn-ready alert'},
  {method: 'DELETE', path: '/api/queues/:entryId', desc: 'Cancel active queue ticket'},
  {method: 'POST', path: '/api/sessions/start', desc: 'Begin charging session & mark bay occupied'},
  {method: 'POST', path: '/api/sessions/:id/complete', desc: 'Finalize Telebirr payment & issue receipt'},
  {method: 'POST', path: '/api/admin/stations', desc: 'Onboard new station overlay profile'},
  {method: 'PATCH', path: '/api/admin/users/:userId', desc: 'Update role & attendant assignment'},
];

export function IntegrationGuideModal({onClose}: {onClose: () => void}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 no-print">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Frontend Integration Contract
            </h3>
            <p className="text-xs text-slate-500">
              100% frontend prototype ready to connect to your Node.js/Express + Socket.IO backend.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API contract"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <div className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            Currently, all calls run against local browser storage with{' '}
            <span className="font-mono text-slate-900">BroadcastChannel</span> for live cross-tab updates.
            To connect a live backend later, swap the method bodies in the frontend API adapter to call these REST endpoints and Socket.IO events (<span className="font-mono text-slate-900">slot:updated</span>, <span className="font-mono text-slate-900">queue:notified</span>, <span className="font-mono text-slate-900">session:completed</span>).
          </div>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs min-w-[480px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3">Endpoint</th>
                  <th className="py-2.5 px-3">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ENDPOINTS.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-emerald-700">
                      {ep.method}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-900">
                      {ep.path}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{ep.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
