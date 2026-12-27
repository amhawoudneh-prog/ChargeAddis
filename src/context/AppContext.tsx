import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AppNotification,
  AppView,
  ChargingSession,
  ConnectorType,
  FilterState,
  LatLngLiteral,
  PaymentMethod,
  PlaceSnapshot,
  QueueEntry,
  RouteSummary,
  SlotStatus,
  Station,
  User,
  UserRole,
} from '../types/evcs';
import {
  evcsApi,
  getSavedUserId,
  loadStore,
  type PersistedStore,
  subscribeStoreSync,
} from '../services/evcsApi';
import {hydrateStation, playTurnAlertChime} from '../services/evcsMath';

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  tone: 'emerald' | 'amber' | 'slate' | 'rose';
}

interface AppContextValue {
  store: PersistedStore;
  currentUser: User | null;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  stations: Station[];
  selectedStationId: string | null;
  setSelectedStationId: (id: string | null) => void;
  selectedStation: Station | null;
  userLocation: LatLngLiteral | null;
  setUserLocation: (loc: LatLngLiteral | null) => void;
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  routeSummary: RouteSummary | null;
  setRouteSummary: (summary: RouteSummary | null) => void;
  routeTargetStationId: string | null;
  setRouteTargetStationId: (id: string | null) => void;
  placesLoading: boolean;
  setPlacesLoading: (loading: boolean) => void;
  placesError: string | null;
  setPlacesError: (err: string | null) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  quotaExceeded: boolean;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  myActiveQueue: QueueEntry | null;
  myActiveSession: ChargingSession | null;
  visibleNotifications: AppNotification[];
  unreadCount: number;
  // Actions
  login: (email: string, password: string) => Promise<void>;
  loginAsRole: (role: UserRole) => Promise<void>;
  registerDriver: (payload: {
    name: string;
    email: string;
    phone: string;
    vehicleModel: string;
    batteryCapacityKwh: number;
    preferredConnector: ConnectorType;
  }) => Promise<void>;
  logout: () => Promise<void>;
  syncDiscoveredPlaces: (places: PlaceSnapshot[]) => void;
  updateSlotStatus: (
    stationId: string,
    slotId: string,
    status: SlotStatus,
    expectedFinishMinutes?: number
  ) => void;
  joinQueue: (stationId: string, connectorType: ConnectorType) => void;
  leaveQueue: (entryId: string) => void;
  callNextInQueue: (stationId: string, preferredSlotId?: string) => void;
  startSession: (
    stationId: string,
    preferredSlotId?: string,
    startSocPct?: number,
    targetSocPct?: number
  ) => void;
  completeSessionAndPay: (
    sessionId: string,
    payload: {
      kwhDelivered: number;
      currentSocPct: number;
      paymentMethod: PaymentMethod;
      telebirrPhone?: string;
    }
  ) => ChargingSession;
  addStationFromPlace: (
    place: PlaceSnapshot,
    config: {
      operatorName: string;
      tariffEtbPerKwh: number;
      paymentMethods: PaymentMethod[];
      bayCount: number;
      defaultConnector: ConnectorType;
      defaultPowerKw: number;
      operatingHours: string;
      isTeleEvPartner: boolean;
    }
  ) => void;
  updateUserRole: (
    userId: string,
    role: UserRole,
    assignedStationId?: string
  ) => void;
  markAllNotificationsRead: () => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function defaultViewForRole(role: UserRole): AppView {
  if (role === 'attendant') return 'attendant';
  if (role === 'admin') return 'admin';
  return 'discover';
}

export function AppProvider({children}: {children: React.ReactNode}) {
  const [store, setStore] = useState<PersistedStore>(() => loadStore());
  const [currentUserId, setCurrentUserId] = useState<string | null>(() =>
    getSavedUserId()
  );
  const [activeView, setActiveView] = useState<AppView>(() => {
    const savedId = getSavedUserId();
    const initial = loadStore();
    const found = initial.users.find((u) => u.id === savedId);
    return found ? defaultViewForRole(found.role) : 'discover';
  });
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeTargetStationId, setRouteTargetStationId] = useState<string | null>(
    null
  );
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    connector: 'All',
    speed: 'All',
    payment: 'All',
    availableOnly: false,
  });

  const knownNotifIdsRef = useRef<Set<string>>(
    new Set(store.notifications.map((n) => n.id))
  );
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{...toast, id}, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const currentUser = useMemo(
    () => store.users.find((u) => u.id === currentUserId) ?? null,
    [store.users, currentUserId]
  );

  // Listen for Google Maps Platform quota events globally.
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Cross-tab live sync (simulates WebSocket room updates between Driver & Attendant tabs).
  useEffect(() => {
    const unsubscribe = subscribeStoreSync(() => {
      const fresh = loadStore();
      setStore(fresh);
      const user = fresh.users.find((u) => u.id === currentUserId);
      if (user) {
        const incoming = fresh.notifications.filter(
          (n) =>
            !knownNotifIdsRef.current.has(n.id) &&
            (n.userId === user.id ||
              n.userId === 'all' ||
              n.roleTarget === user.role)
        );
        incoming.forEach((n) => {
          knownNotifIdsRef.current.add(n.id);
          if (n.type === 'turn_ready') {
            if (soundEnabledRef.current) playTurnAlertChime();
            pushToast({
              title: n.title,
              message: n.message,
              tone: 'emerald',
            });
          } else if (n.type === 'slot_vacant' && user.role === 'driver') {
            pushToast({
              title: n.title,
              message: n.message,
              tone: 'emerald',
            });
          }
        });
      }
      fresh.notifications.forEach((n) => knownNotifIdsRef.current.add(n.id));
    });
    return unsubscribe;
  }, [currentUserId, pushToast]);

  const stations = useMemo(() => {
    const hydrated = store.places
      .map((place) => {
        const overlay = store.overlays[place.placeId];
        if (!overlay) return null;
        return hydrateStation(place, overlay, store.queues, userLocation);
      })
      .filter((s): s is Station => s !== null);

    return hydrated.sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99));
  }, [store.places, store.overlays, store.queues, userLocation]);

  const selectedStation = useMemo(
    () => stations.find((s) => s.placeId === selectedStationId) ?? null,
    [stations, selectedStationId]
  );

  const myActiveQueue = useMemo(() => {
    if (!currentUser) return null;
    return (
      store.queues.find(
        (q) =>
          q.driverId === currentUser.id &&
          (q.status === 'waiting' || q.status === 'notified')
      ) ?? null
    );
  }, [store.queues, currentUser]);

  const myActiveSession = useMemo(() => {
    if (!currentUser) return null;
    return (
      store.sessions.find(
        (s) => s.driverId === currentUser.id && s.status === 'active'
      ) ?? null
    );
  }, [store.sessions, currentUser]);

  const visibleNotifications = useMemo(() => {
    if (!currentUser) return [];
    return store.notifications.filter(
      (n) =>
        n.userId === currentUser.id ||
        (n.userId === 'all' &&
          (!n.roleTarget || n.roleTarget === currentUser.role))
    );
  }, [store.notifications, currentUser]);

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const login = useCallback(async (email: string, password: string) => {
    const user = await evcsApi.login(email, password);
    setStore(loadStore());
    setCurrentUserId(user.id);
    setActiveView(defaultViewForRole(user.role));
  }, []);

  const loginAsRole = useCallback(
    async (role: UserRole) => {
      const user = await evcsApi.loginAsRole(role);
      setStore(loadStore());
      setCurrentUserId(user.id);
      setActiveView(defaultViewForRole(user.role));
      pushToast({
        title: `Signed in as ${user.name}`,
        message: `Switched to ${role.charAt(0).toUpperCase() + role.slice(1)} workspace.`,
        tone: 'slate',
      });
    },
    [pushToast]
  );

  const registerDriver = useCallback(
    async (payload: {
      name: string;
      email: string;
      phone: string;
      vehicleModel: string;
      batteryCapacityKwh: number;
      preferredConnector: ConnectorType;
    }) => {
      const user = await evcsApi.registerDriver(payload);
      setStore(loadStore());
      setCurrentUserId(user.id);
      setActiveView('discover');
      pushToast({
        title: 'Welcome to ChargeAddis',
        message: `${user.vehicleModel} (${user.preferredConnector}) added to your profile.`,
        tone: 'emerald',
      });
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    await evcsApi.logout();
    setCurrentUserId(null);
    setRouteSummary(null);
    setRouteTargetStationId(null);
  }, []);

  const syncDiscoveredPlaces = useCallback((places: PlaceSnapshot[]) => {
    const next = evcsApi.syncDiscoveredPlaces(places);
    setStore(next);
  }, []);

  const updateSlotStatus = useCallback(
    (
      stationId: string,
      slotId: string,
      status: SlotStatus,
      expectedFinishMinutes?: number
    ) => {
      const next = evcsApi.updateSlotStatus(
        stationId,
        slotId,
        status,
        expectedFinishMinutes
      );
      setStore(next);
      const label = status.replace('_', ' ');
      pushToast({
        title: 'Bay status updated',
        message: `Marked as ${label}. Connected Driver views updated.`,
        tone: status === 'available' ? 'emerald' : status === 'reserved' ? 'amber' : 'slate',
      });
    },
    [pushToast]
  );

  const joinQueue = useCallback(
    (stationId: string, connectorType: ConnectorType) => {
      if (!currentUser) return;
      try {
        const next = evcsApi.joinQueue(stationId, currentUser, connectorType);
        setStore(next);
        const entry = next.queues.find(
          (q) =>
            q.driverId === currentUser.id &&
            q.stationId === stationId &&
            (q.status === 'waiting' || q.status === 'notified')
        );
        pushToast({
          title: 'Added to digital queue',
          message: entry
            ? `Position #${entry.position} · Estimated wait ${entry.estimatedWaitMin} min.`
            : 'Queue entry confirmed.',
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Could not join queue',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [currentUser, pushToast]
  );

  const leaveQueue = useCallback(
    (entryId: string) => {
      const next = evcsApi.leaveQueue(entryId);
      setStore(next);
      pushToast({
        title: 'Left queue',
        message: 'Queue positions have been updated.',
        tone: 'slate',
      });
    },
    [pushToast]
  );

  const callNextInQueue = useCallback(
    (stationId: string, preferredSlotId?: string) => {
      const next = evcsApi.callNextInQueue(stationId, preferredSlotId);
      setStore(next);
      if (soundEnabledRef.current) playTurnAlertChime();
      pushToast({
        title: 'Next driver notified',
        message: 'Turn-ready alert sent to the waiting driver.',
        tone: 'emerald',
      });
    },
    [pushToast]
  );

  const startSession = useCallback(
    (
      stationId: string,
      preferredSlotId?: string,
      startSocPct = 22,
      targetSocPct = 85
    ) => {
      if (!currentUser) return;
      try {
        const {store: next, session} = evcsApi.startChargingSession(
          stationId,
          currentUser,
          preferredSlotId,
          startSocPct,
          targetSocPct
        );
        setStore(next);
        setActiveView('session');
        pushToast({
          title: 'Charging session started',
          message: `${session.slotLabel} at ${session.stationName} (${session.powerKw} kW).`,
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Unable to start session',
          message: err instanceof Error ? err.message : 'No bay available.',
          tone: 'rose',
        });
      }
    },
    [currentUser, pushToast]
  );

  const completeSessionAndPay = useCallback(
    (
      sessionId: string,
      payload: {
        kwhDelivered: number;
        currentSocPct: number;
        paymentMethod: PaymentMethod;
        telebirrPhone?: string;
      }
    ) => {
      const {store: next, session} = evcsApi.completeSessionAndPay(
        sessionId,
        payload
      );
      setStore(next);
      pushToast({
        title: 'Payment complete',
        message: `Receipt ${session.transactionRef} issued via ${session.paymentMethod}.`,
        tone: 'emerald',
      });
      return session;
    },
    [pushToast]
  );

  const addStationFromPlace = useCallback(
    (
      place: PlaceSnapshot,
      config: {
        operatorName: string;
        tariffEtbPerKwh: number;
        paymentMethods: PaymentMethod[];
        bayCount: number;
        defaultConnector: ConnectorType;
        defaultPowerKw: number;
        operatingHours: string;
        isTeleEvPartner: boolean;
      }
    ) => {
      const next = evcsApi.addStationFromPlace(place, config);
      setStore(next);
      pushToast({
        title: 'Station onboarded',
        message: `${place.name} added with ${config.bayCount} bays.`,
        tone: 'emerald',
      });
    },
    [pushToast]
  );

  const updateUserRole = useCallback(
    (userId: string, role: UserRole, assignedStationId?: string) => {
      const next = evcsApi.updateUserRole(userId, role, assignedStationId);
      setStore(next);
      pushToast({
        title: 'Account updated',
        message: `User role set to ${role}.`,
        tone: 'slate',
      });
    },
    [pushToast]
  );

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    setStore(evcsApi.markAllNotificationsRead(currentUser.id, currentUser.role));
  }, [currentUser]);

  const resetDemoData = useCallback(() => {
    const next = evcsApi.resetDemoData();
    setStore(next);
    setRouteSummary(null);
    setRouteTargetStationId(null);
    pushToast({
      title: 'Demo data reset',
      message: 'Reloading stations from Google Maps Places.',
      tone: 'slate',
    });
  }, [pushToast]);

  const value: AppContextValue = {
    store,
    currentUser,
    activeView,
    setActiveView,
    stations,
    selectedStationId,
    setSelectedStationId,
    selectedStation,
    userLocation,
    setUserLocation,
    filters,
    setFilters,
    routeSummary,
    setRouteSummary,
    routeTargetStationId,
    setRouteTargetStationId,
    placesLoading,
    setPlacesLoading,
    placesError,
    setPlacesError,
    soundEnabled,
    setSoundEnabled,
    quotaExceeded,
    toasts,
    dismissToast,
    pushToast,
    myActiveQueue,
    myActiveSession,
    visibleNotifications,
    unreadCount,
    login,
    loginAsRole,
    registerDriver,
    logout,
    syncDiscoveredPlaces,
    updateSlotStatus,
    joinQueue,
    leaveQueue,
    callNextInQueue,
    startSession,
    completeSessionAndPay,
    addStationFromPlace,
    updateUserRole,
    markAllNotificationsRead,
    resetDemoData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
