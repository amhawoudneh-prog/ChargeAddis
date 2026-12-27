import React, {useState} from 'react';
import {
  BarChart3,
  BatteryCharging,
  Bell,
  Clock,
  Code2,
  LogOut,
  MapPin,
  Menu,
  SlidersHorizontal,
  UserCircle,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {AppView, UserRole} from '../types/evcs';
import {formatRelativeTime} from '../services/evcsMath';
import {IntegrationGuideModal} from './IntegrationGuideModal';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{className?: string}>;
  roles: UserRole[];
  count?: number;
}

export function AppShell({children}: {children: React.ReactNode}) {
  const {
    currentUser,
    activeView,
    setActiveView,
    logout,
    loginAsRole,
    myActiveQueue,
    myActiveSession,
    visibleNotifications,
    unreadCount,
    markAllNotificationsRead,
    soundEnabled,
    setSoundEnabled,
    quotaExceeded,
    toasts,
    dismissToast,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);

  if (!currentUser) return null;

  const navItems: NavItem[] = [
    {
      id: 'discover',
      label: 'Find Chargers',
      icon: MapPin,
      roles: ['driver', 'attendant', 'admin'],
    },
    {
      id: 'queue',
      label: 'My Queue',
      icon: Clock,
      roles: ['driver', 'attendant', 'admin'],
      count: myActiveQueue ? 1 : undefined,
    },
    {
      id: 'session',
      label: 'Charging & Pay',
      icon: BatteryCharging,
      roles: ['driver', 'attendant', 'admin'],
      count: myActiveSession ? 1 : undefined,
    },
    {
      id: 'attendant',
      label: 'Attendant Desk',
      icon: SlidersHorizontal,
      roles: ['attendant', 'admin'],
    },
    {
      id: 'admin',
      label: 'Admin Analytics',
      icon: BarChart3,
      roles: ['admin'],
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: UserCircle,
      roles: ['driver', 'attendant', 'admin'],
    },
  ];

  const visibleNav = navItems.filter((item) => item.roles.includes(currentUser.role));

  const viewTitleMap: Record<AppView, string> = {
    discover: 'Station Discovery',
    queue: 'Queue & Wait Tracking',
    session: 'Charging Session & Payments',
    attendant: 'Attendant Operations',
    admin: 'Admin Analytics',
    profile: 'Account & Vehicle Profile',
  };

  function handleNavigate(view: AppView) {
    setActiveView(view);
    setMobileMenuOpen(false);
  }

  function handleOpenNotifications() {
    setNotifDrawerOpen(true);
    markAllNotificationsRead();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Required quota warning banner for auto-provisioned Maps Demo Key */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm no-print">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-60 shrink-0 bg-white border-r border-slate-200 no-print">
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-emerald-600 text-white shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              ChargeAddis
            </span>
          </div>

          <nav className="flex-1 p-3 space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono text-xs text-emerald-700 tabular-nums">
                      Active
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact role preview switcher for defense/demo */}
          <div className="p-3 border-t border-slate-200 space-y-2.5">
            <div className="px-2">
              <p className="text-xs font-medium text-slate-500">Preview role</p>
              <div className="grid grid-cols-3 gap-1 mt-1.5 p-1 bg-slate-100 rounded-lg">
                {(['driver', 'attendant', 'admin'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => loginAsRole(role)}
                    className={`py-1.5 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                      currentUser.role === role
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {role === 'attendant' ? 'Staff' : role}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDocsOpen(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-lg transition-colors"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>API Contract &amp; Docs</span>
            </button>

            <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-100">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {currentUser.name}
                </p>
                <p className="text-[11px] text-slate-500 capitalize truncate">
                  {currentUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex no-print">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200">
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-emerald-600 text-white">
                    <Zap className="w-4 h-4" />
                  </span>
                  <span>ChargeAddis</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 p-3 space-y-1">
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-sm font-medium ${
                        active
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-slate-200 space-y-3">
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['driver', 'attendant', 'admin'] as UserRole[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        loginAsRole(role);
                        setMobileMenuOpen(false);
                      }}
                      className={`py-2 text-xs font-medium rounded-md capitalize ${
                        currentUser.role === role
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {role === 'attendant' ? 'Staff' : role}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setDocsOpen(true);
                  }}
                  className="w-full py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  API Contract &amp; Docs
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Sign out ({currentUser.name})
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main workspace column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Top Bar */}
          <header className="h-14 lg:h-16 px-4 lg:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 no-print">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
                <span className="hidden sm:inline text-slate-400">ChargeAddis</span>
                <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                  /
                </span>
                <h1 className="font-semibold text-slate-900 truncate">
                  {viewTitleMap[activeView]}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                aria-label={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
                title={soundEnabled ? 'Turn alerts sound on' : 'Turn alerts sound off'}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={handleOpenNotifications}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Alerts</span>
                {unreadCount > 0 && (
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    ({unreadCount})
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Main viewport */}
          <main className="flex-1 min-h-0 flex flex-col overflow-auto">{children}</main>
        </div>
      </div>

      {/* Notifications Drawer */}
      {notifDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setNotifDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-sm bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Notifications</h2>
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(false)}
                aria-label="Close notifications"
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {visibleNotifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No alerts yet. Join a queue or update a bay status to receive live notifications.
                </div>
              ) : (
                visibleNotifications.map((n) => (
                  <div key={n.id} className="p-4 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{n.title}</p>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none no-print">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto bg-white border border-slate-200 shadow-lg rounded-lg p-3.5 flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p
                className={`text-sm font-semibold ${
                  toast.tone === 'emerald'
                    ? 'text-emerald-700'
                    : toast.tone === 'amber'
                      ? 'text-amber-700'
                      : toast.tone === 'rose'
                        ? 'text-rose-700'
                        : 'text-slate-900'
                }`}
              >
                {toast.title}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {toast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {docsOpen && <IntegrationGuideModal onClose={() => setDocsOpen(false)} />}
    </div>
  );
}
