import React, {useState} from 'react';
import {ArrowRight, ShieldCheck, UserCheck, Zap} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ConnectorType, UserRole} from '../types/evcs';

const CONNECTORS: ConnectorType[] = ['CCS2', 'GB/T', 'Type 2', 'CHAdeMO'];

export function AuthScreen() {
  const {login, loginAsRole, registerDriver} = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Login state
  const [email, setEmail] = useState('driver@chargeaddis.et');
  const [password, setPassword] = useState('demo1234');

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('+251 9');
  const [regPassword, setRegPassword] = useState('');
  const [vehicleModel, setVehicleModel] = useState('BYD Yuan Plus');
  const [batteryKwh, setBatteryKwh] = useState('60.5');
  const [preferredConnector, setPreferredConnector] = useState<ConnectorType>('GB/T');

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password.trim()) {
      setError('Enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !regEmail.trim() || !phone.trim() || regPassword.length < 4) {
      setError('Complete all required fields (password minimum 4 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await registerDriver({
        name: fullName,
        email: regEmail,
        phone,
        vehicleModel,
        batteryCapacityKwh: Number(batteryKwh) || 60,
        preferredConnector,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoRole(role: UserRole) {
    setError(null);
    setSubmitting(true);
    try {
      await loginAsRole(role);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12">
      {/* Left urban utility branding panel */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 flex-col justify-between bg-slate-900 text-white p-12 overflow-hidden">
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.14] pointer-events-none"
          aria-hidden="true"
          viewBox="0 0 800 900"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <pattern id="ev-grid" width="56" height="56" patternUnits="userSpaceOnUse">
              <path d="M 56 0 L 0 0 0 56" fill="none" stroke="#94a3b8" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="800" height="900" fill="url(#ev-grid)" />
          <circle cx="240" cy="340" r="140" fill="none" stroke="#10b981" strokeWidth="1.5" />
          <circle cx="240" cy="340" r="64" fill="none" stroke="#10b981" strokeWidth="1" />
          <circle cx="520" cy="540" r="180" fill="none" stroke="#34d399" strokeWidth="1.2" />
          <path d="M 240 340 L 520 540 L 650 320" fill="none" stroke="#10b981" strokeWidth="2" />
          <circle cx="240" cy="340" r="6" fill="#10b981" />
          <circle cx="520" cy="540" r="6" fill="#34d399" />
          <circle cx="650" cy="320" r="5" fill="#10b981" />
        </svg>

        <div className="relative z-10">
          <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight whitespace-nowrap">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white">
              <Zap className="w-4 h-4" />
            </span>
            <span>ChargeAddis</span>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="text-4xl font-semibold tracking-tight leading-tight text-balance">
            Real-time EV charging visibility across Addis Ababa.
          </h1>
          <p className="text-slate-300 text-base leading-relaxed">
            Locate compatible charging hubs on Google Maps, track live bay availability and wait times, join digital queues with turn-ready alerts, and settle charging sessions via Telebirr.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-800">
            <div>
              <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                4 Roles
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Driver, Queue, Attendant &amp; Admin flows
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                Live Sync
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Instant updates across open browser tabs
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                Telebirr
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Session billing and printable receipts
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Addis Ababa University · School of Information Science · EVCS Frontend Prototype
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-7">
          {/* Mobile brand mark */}
          <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-slate-900 lg:hidden">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white">
              <Zap className="w-4 h-4" />
            </span>
            <span>ChargeAddis</span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              {mode === 'login' ? 'Sign in to your account' : 'Register as an EV driver'}
            </h2>
            <p className="text-sm text-slate-600">
              {mode === 'login'
                ? 'Access live station discovery, queue tracking, attendant controls, or admin analytics.'
                : 'Set up your vehicle and connector profile to filter compatible chargers and join queues.'}
            </p>
          </div>

          {/* Segmented Login / Register switcher */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="p-3 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="driver@chargeaddis.et"
                  autoComplete="email"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-60"
              >
                <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Full name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Abebe Kebede"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Phone (Telebirr)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251 91 000 0000"
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Vehicle model
                  </label>
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="BYD Yuan Plus"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Battery (kWh)
                  </label>
                  <input
                    type="number"
                    min="10"
                    max="200"
                    step="0.5"
                    value={batteryKwh}
                    onChange={(e) => setBatteryKwh(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Connector type
                  </label>
                  <select
                    value={preferredConnector}
                    onChange={(e) => setPreferredConnector(e.target.value as ConnectorType)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  >
                    {CONNECTORS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 4 characters"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-60"
              >
                <span>{submitting ? 'Creating account...' : 'Register & open locator'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Quick Demo Persona Entry */}
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Quick demo access (frontend prototype)
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleDemoRole('driver')}
                className="flex flex-col items-start gap-1 p-3 bg-white border border-slate-200 rounded-lg hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors text-left"
              >
                <Zap className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold text-slate-900">Driver</span>
                <span className="text-[11px] text-slate-500 leading-tight">
                  Map &amp; Queue
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDemoRole('attendant')}
                className="flex flex-col items-start gap-1 p-3 bg-white border border-slate-200 rounded-lg hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors text-left"
              >
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold text-slate-900">Attendant</span>
                <span className="text-[11px] text-slate-500 leading-tight">
                  Bay Controls
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDemoRole('admin')}
                className="flex flex-col items-start gap-1 p-3 bg-white border border-slate-200 rounded-lg hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors text-left"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold text-slate-900">Admin</span>
                <span className="text-[11px] text-slate-500 leading-tight">
                  Analytics
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
