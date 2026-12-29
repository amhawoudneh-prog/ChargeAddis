import React, {useState} from 'react';
import {
  BarChart3,
  Bell,
  Clock,
  Code2,
  Database,
  LogOut,
  MapPin,
  Menu,
  ReceiptText,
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
import {canAccessView} from '../services/roleAccess';
import {IntegrationGuideModal} from './IntegrationGuideModal';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{className?: string}>;
  badge?: string;
  badgeTone?: 'emerald' | 'amber';
}

export function AppShell({children}: {children: React.ReactNode}) {
  const {
    currentUser,
    isSupabaseLive,
    activeView,
    setActiveView,
    logout,
    loginAsRole,
    myActiveQueue,
    flaggedUnpaidCount,
    visibleNotifications,
    unreadCount,
    markAllNotificationsRead,
    soundEnabled,
    setSoundEnabled,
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
    },
    {
      id: 'queue',
      label: 'FIFO Queue',
      icon: Clock,
      badge: myActiveQueue ? `#${myActiveQueue.position}` : undefined,
      badgeTone: myActiveQueue?.status === 'notified' ? 'amber' : 'emerald',
    },
    {
      id: 'session',
      label: 'CDRs & Telebirr',
      icon: ReceiptText,
    },
    {
      id: 'attendant',
      label: 'CPMS Console',
      icon: SlidersHorizontal,
      badge: flaggedUnpaidCount > 0 ? `${flaggedUnpaidCount}` : undefined,
      badgeTone: 'amber',
    },
    {
      id: 'admin',
      label: 'Admin Reports',
      icon: BarChart3,
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: UserCircle,
    },
  ];

  const visibleNav = navItems.filter((item) => canAccessView(currentUser.role, item.id));

  const viewTitleMap: Record<AppView, string> = {
    discover: 'EV Charge Network · Discovery',
    queue: 'Digital FIFO Queue',
    session: 'CDR Receipts & Telebirr Billing',
    attendant: 'CPMS Station Console',
    admin: 'Operations & Reconciliation Reports',
    profile: 'Account & Vehicle Profile',
  };

  function handleNavigate(view: AppView) {
    setActiveView(view);
    setMobileMenuOpen(false);
  }

  function handleOpenNotifications() {
    setNotifDrawerOpen(true);
    void markAllNotificationsRead();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-60 shrink-0 bg-slate-900 text-slate-100 border-r border-slate-800 no-print">
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-emerald-600 text-white shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <span className="text-base font-semibold tracking-tight text-white whitespace-nowrap">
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
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                        item.badgeTone === 'amber'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-emerald-950/60 text-emerald-200'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Backend mode indicator + demo role switcher */}
          <div className="p-3 border-t border-slate-800 space-y-2.5">
            <div className="px-2 py-1.5 rounded-md bg-slate-800/80 flex items-center gap-2 text-[11px]">
              <Database
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSupabaseLive ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className="text-slate-200 truncate">
                {isSupabaseLive ? 'Supabase Realtime' : 'Local Demo Store'}
              </span>
            </div>

            {!isSupabaseLive && (
              <div className="px-1">
                <p className="text-[11px] font-medium text-slate-400 px-1">Preview role</p>
                <div className="grid grid-cols-3 gap-1 mt-1 p-1 bg-slate-800 rounded-lg">
                  {(['driver', 'attendant', 'admin'] as UserRole[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => void loginAsRole(role)}
                      className={`py-1.5 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                        currentUser.role === role
                          ? 'bg-white text-slate-900'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {role === 'attendant' ? 'Staff' : role}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDocsOpen(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white rounded-lg"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Architecture &amp; API Docs</span>
            </button>

            <div className="flex items-center justify-between gap-2 px-2 py-2 border-t border-slate-800">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {currentUser.name}
                </p>
                <p className="text-[11px] text-slate-400 capitalize truncate">
                  {currentUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex no-print">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[82vw] bg-slate-900 text-white h-full flex flex-col border-r border-slate-800">
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
                <div className="flex items-center gap-2 font-semibold">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-emerald-600 text-white">
                    <Zap className="w-4 h-4" />
                  </span>
                  <span>ChargeAddis</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-2 text-slate-300 hover:bg-slate-800 rounded-lg"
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
                      className={`w-full flex items-center justify-between px-3.5 py-3 rounded-lg text-sm font-medium ${
                        active ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-slate-800 space-y-3">
                {!isSupabaseLive && (
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-800 rounded-lg">
                    {(['driver', 'attendant', 'admin'] as UserRole[]).map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          void loginAsRole(role);
                          setMobileMenuOpen(false);
                        }}
                        className={`py-2 text-xs font-medium rounded-md capitalize ${
                          currentUser.role === role ? 'bg-white text-slate-900' : 'text-slate-300'
                        }`}
                      >
                        {role === 'attendant' ? 'Staff' : role}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setDocsOpen(true);
                  }}
                  className="w-full py-2.5 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg"
                >
                  Architecture &amp; API Docs
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full py-2.5 text-sm font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-lg"
                >
                  Sign out ({currentUser.name})
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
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
              <h1 className="font-semibold text-slate-900 truncate text-sm sm:text-base">
                {viewTitleMap[activeView]}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                Phase 1 · Manual Verified
              </span>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                aria-label={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleOpenNotifications}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Alerts</span>
                {unreadCount > 0 && (
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    ({unreadCount})
                  </span>
                )}
              </button>
            </div>
          </header>

          <main className="flex-1 min-h-0 flex flex-col overflow-auto">{children}</main>
        </div>
      </div>

      {/* Notifications Drawer */}
      {notifDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setNotifDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-sm bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="h-16 px-5 bg-slate-900 text-white flex items-center justify-between">
              <h2 className="text-base font-semibold">Notifications</h2>
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(false)}
                aria-label="Close notifications"
                className="p-2 text-slate-300 hover:bg-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {visibleNotifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No alerts yet.
                </div>
              ) : (
                visibleNotifications.map((n) => (
                  <div key={n.id} className="p-4 hover:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{n.title}</p>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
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
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{toast.message}</p>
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
