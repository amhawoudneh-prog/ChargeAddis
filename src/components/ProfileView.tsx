import {BatteryCharging, Mail, Phone, Shield, Zap} from 'lucide-react';
import {useApp} from '../context/AppContext';

export function ProfileView() {
  const {currentUser, store, logout} = useApp();
  if (!currentUser) return null;

  const mySessions = store.sessions.filter(
    (s) => s.driverId === currentUser.id && s.sessionStatus === 'COMPLETED'
  );
  const totalKwh = mySessions.reduce(
    (sum, s) => sum + (s.verifiedKwh ?? s.kwhDelivered),
    0
  );

  return (
    <div className="p-5 lg:p-8 max-w-4xl w-full mx-auto space-y-6">
      <div className="bg-slate-900 text-white rounded-xl px-5 py-4">
        <h2 className="text-lg font-semibold tracking-tight">Account Profile</h2>
        <p className="text-xs text-slate-300 mt-0.5">
          {currentUser.role === 'driver'
            ? 'Your account details, Telebirr contact number, and EV preferences.'
            : 'Your account details and assigned system role.'}
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-xl font-semibold text-slate-900">{currentUser.name}</h3>
            <p className="text-xs font-semibold uppercase text-emerald-700 inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              {currentUser.role} account
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="h-9 px-4 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Sign out
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 text-sm">
          <div className="flex items-center gap-2.5 text-slate-700">
            <Mail className="w-4 h-4 text-slate-400" />
            <span className="font-mono text-xs">{currentUser.email}</span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700">
            <Phone className="w-4 h-4 text-slate-400" />
            <span className="font-mono text-xs tabular-nums">
              {currentUser.phone || 'Not provided'}
            </span>
          </div>
          {currentUser.role === 'driver' && currentUser.vehicleModel && (
            <div className="flex items-center gap-2.5 text-slate-700">
              <BatteryCharging className="w-4 h-4 text-slate-400" />
              <span>
                {currentUser.vehicleModel} ({currentUser.batteryCapacityKwh ?? 60} kWh)
              </span>
            </div>
          )}
          {currentUser.role === 'driver' && currentUser.preferredConnector && (
            <div className="flex items-center gap-2.5 text-slate-700">
              <Zap className="w-4 h-4 text-slate-400" />
              <span>Preferred connector: {currentUser.preferredConnector}</span>
            </div>
          )}
        </div>
      </section>

      {currentUser.role === 'driver' && (
        <section className="grid sm:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Completed CDR sessions</p>
            <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {mySessions.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Lifetime verified energy</p>
            <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
              {totalKwh.toFixed(2)}{' '}
              <span className="text-sm font-normal text-slate-500">kWh</span>
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
