import {APIProvider} from '@vis.gl/react-google-maps';
import {AppProvider, useApp} from './context/AppContext';
import {AuthScreen} from './components/AuthScreen';
import {AppShell} from './components/AppShell';
import {DriverView} from './components/DriverView';
import {QueuePanel} from './components/QueuePanel';
import {SessionPaymentView} from './components/SessionPaymentView';
import {AttendantView} from './components/AttendantView';
import {AdminView} from './components/AdminView';
import {ProfileView} from './components/ProfileView';
import {PlacesStationLoader} from './components/StationMap';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';

function AppContent() {
  const {currentUser, activeView} = useApp();

  if (!currentUser) {
    return <AuthScreen />;
  }

  let content = <DriverView />;
  if (activeView === 'queue') content = <QueuePanel />;
  else if (activeView === 'session') content = <SessionPaymentView />;
  else if (activeView === 'attendant') content = <AttendantView />;
  else if (activeView === 'admin') content = <AdminView />;
  else if (activeView === 'profile') content = <ProfileView />;

  return (
    <AppShell>
      {MAPS_API_KEY && <PlacesStationLoader />}
      {content}
    </AppShell>
  );
}

export default function App() {
  const inner = (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );

  if (!MAPS_API_KEY) {
    return inner;
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      language="en"
      region="ET"
      version="weekly"
    >
      {inner}
    </APIProvider>
  );
}
