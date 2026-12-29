import React, {useState} from 'react';
import {ArrowRight, Database, ShieldCheck, UserCheck, Zap} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {ConnectorType, UserRole} from '../types/evcs';

const CONNECTORS: ConnectorType[] = ['CCS2', 'GB/T', 'Type 2', 'CHAdeMO'];

export function AuthScreen() {
  const {login, loginAsRole, registerDriver, isSupabaseLive} = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [email, setEmail] = useState('driver@chargeaddis.et');
  const [password, setPassword] = useState('ChargeAddis123!');

  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('+251 9');
  const [regPassword, setRegPassword] = useState('');
  const [vehicleModel, setVehicleModel] = useState('BYD Yuan Plus');
  const [batteryKwh, setBatteryKwh] = useState('60.5');
  const [preferredConnector, setPreferredConnector] = useState<ConnectorType>('CCS2');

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
    if (!fullName.trim() || !regEmail.trim() || !phone.trim() || regPassword.length < 6) {
      setError('Complete all required fields (password minimum 6 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await registerDriver({
        name: fullName,
        email: regEmail,
        phone,
        password: regPassword,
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
      {/* Left branding panel */}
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
          <circle cx="520" cy="540" r="180" fill="none" stroke="#34d399" strokeWidth="1.2" />
          <path d="M 240 340 L 520 540 L 650 320" fill="none" stroke="#10b981" strokeWidth="2" />
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white">
              <Zap className="w-4 h-4" />
            </span>
            <span>ChargeAddis</span>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-xs text-slate-200">
            <Database className={`w-3.5 h-3.5 ${isSupabaseLive ? 'text-emerald-400' : 'text-amber-400'}`} />
            {isSupabaseLive ? 'Supabase Live' : 'Local Demo Mode'}
          </span>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="text-4xl font-semibold tracking-tight leading-tight text-balance">
            Multi-station EV charging visibility &amp; CPMS for Addis Ababa.
          </h1>
          <p className="text-slate-300 text-base leading-relaxed">
            Real-time bay availability, conditional FIFO queues with 10-minute grace holds, assistant-verified Charge Detail Records (CDR), and Telebirr-only async reconciliation.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-800">
            <div>
              <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">FIFO</p>
              <p className="text-xs text-slate-400 mt-1">10-min grace &amp; 2-strike no-show rule</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">CDR</p>
              <p className="text-xs text-slate-400 mt-1">Verified kWh &amp; meter anomaly override</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-amber-300 tabular-nums">Telebirr</p>
              <p className="text-xs text-slate-400 mt-1">Async billing; ports reopen instantly</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Addis Ababa University · School of Information Science · Group 4 CPMS
        </div>
      </div>

      {/* Right form panel */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-2.5 text-lg font-semibold text-slate-900 lg:hidden">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white">
              <Zap className="w-4 h-4" />
            </span>
            <span>ChargeAddis</span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              {mode === 'login' ? 'Sign in to ChargeAddis' : 'Register as an EV driver'}
            </h2>
            <p className="text-sm text-slate-600">
              {isSupabaseLive
                ? 'Authenticated via Supabase Auth with role-based access control.'
                : 'Previewing locally — add Supabase keys to .env anytime to switch live.'}
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-md ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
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
              className={`py-2 text-sm font-medium rounded-md ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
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
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Abebe Kebede"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone (Telebirr)</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email address</label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle model</label>
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Battery (kWh)</label>
                  <input
                    type="number"
                    min="10"
                    max="200"
                    step="0.5"
                    value={batteryKwh}
                    onChange={(e) => setBatteryKwh(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Preferred connector</label>
                  <select
                    value={preferredConnector}
                    onChange={(e) => setPreferredConnector(e.target.value as ConnectorType)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {CONNECTORS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                <span>{submitting ? 'Creating account...' : 'Register & open locator'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Quick Demo Persona Entry (kept per user request) */}
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Quick demo access {isSupabaseLive ? '(uses seeded Supabase Auth accounts)' : '(local preview)'}
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => void handleDemoRole('driver')}
                disabled={submitting}
                className="flex flex-col items-start gap-1 p-3 bg-white border border-slate-200 rounded-lg hover:border-emerald-500 hover:bg-emerald-50/40 text-left disabled:opacity-60"
              >
                <Zap className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold text-slate-900">Driver</span>
                <span className="text-[11px] text-slate-500 leading-tight">Map &amp; FIFO</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDemoRole('attendant')}
                disabled={submitting}
                className="flex flex-col items-start gap-1 p-3 bg-white border border-slate-200 rounded-lg hover:border-emerald-500 hover:bg-emerald-50/40 text-left disabled:opacity-60"
              >
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold text-slate-900">Attendant</span>
                <span className="text-[11px] text-slate-500 leading-tight">CDR Console</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDemoRole('admin')}
                disabled={submitting}
                className="flex flex-col items-start gap-1 p-3 bg-white border border-slate-200 rounded-lg hover:border-emerald-500 hover:bg-emerald-50/40 text-left disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-semibold text-slate-900">Admin</span>
                <span className="text-[11px] text-slate-500 leading-tight">Audit Log</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
