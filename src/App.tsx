import {useEffect} from 'react';
import {APIProvider} from '@vis.gl/react-google-maps';
import {Loader2, Zap} from 'lucide-react';
import {AppProvider, useApp} from './context/AppContext';
import {AuthScreen} from './components/AuthScreen';
import {AppShell} from './components/AppShell';
import {DriverView} from './components/DriverView';
import {QueuePanel} from './components/QueuePanel';
import {SessionPaymentView} from './components/SessionPaymentView';
import {AttendantView} from './components/AttendantView';
import {AdminView} from './components/AdminView';
import {ProfileView} from './components/ProfileView';
import {canAccessView, defaultViewForRole} from './services/roleAccess';

const RAW_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
export const HAS_MAPS_API_KEY = Boolean(RAW_MAPS_KEY && RAW_MAPS_KEY !== 'MY_GOOGLE_MAPS_API_KEY');

function AppContent() {
  const {currentUser, authLoading, activeView, setActiveView} = useApp();

  const view =
    currentUser && canAccessView(currentUser.role, activeView)
      ? activeView
      : currentUser
        ? defaultViewForRole(currentUser.role)
        : activeView;

  useEffect(() => {
    if (currentUser && view !== activeView) {
      setActiveView(view);
    }
  }, [activeView, currentUser, setActiveView, view]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center gap-3">
        <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-emerald-600">
          <Zap className="w-5 h-5" />
        </span>
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Connecting to ChargeAddis...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen />;
  }

  let content = <DriverView />;
  if (view === 'queue') content = <QueuePanel />;
  else if (view === 'session') content = <SessionPaymentView />;
  else if (view === 'attendant') content = <AttendantView />;
  else if (view === 'admin') content = <AdminView />;
  else if (view === 'profile') content = <ProfileView />;

  return <AppShell>{content}</AppShell>;
}

export default function App() {
  const inner = (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );

  if (!HAS_MAPS_API_KEY) {
    return inner;
  }

  return (
    <APIProvider
      apiKey={RAW_MAPS_KEY}
      language="en"
      region="ET"
      version="weekly"
    >
      {inner}
    </APIProvider>
  );
}
