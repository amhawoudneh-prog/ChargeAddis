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
  PaymentStatus,
  QueueEntry,
  RouteSummary,
  SlotStatus,
  Station,
  User,
  UserRole,
} from '../types/evcs';
import {
  evcsApi,
  loadLocalStore,
  type PersistedStore,
  subscribeStoreSync,
} from '../services/evcsApi';
import {isSupabaseConfigured, supabase} from '../services/supabaseClient';
import {hydrateStation, playTurnAlertChime} from '../services/evcsMath';
import {defaultViewForRole} from '../services/roleAccess';

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  tone: 'emerald' | 'amber' | 'slate' | 'rose';
}

interface AppContextValue {
  store: PersistedStore;
  currentUser: User | null;
  authLoading: boolean;
  isSupabaseLive: boolean;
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
  flaggedUnpaidCount: number;
  // Actions
  refreshStore: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  loginAsRole: (role: UserRole) => Promise<void>;
  registerDriver: (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    vehicleModel: string;
    batteryCapacityKwh: number;
    preferredConnector: ConnectorType;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateSlotStatus: (
    stationId: string,
    slotId: string,
    status: SlotStatus,
    expectedFinishMinutes?: number
  ) => Promise<void>;
  joinQueue: (stationId: string, connectorType: ConnectorType) => Promise<void>;
  leaveQueue: (entryId: string) => Promise<void>;
  callDriverInQueue: (stationId: string, entryId?: string) => Promise<void>;
  markNoShow: (queueId: string) => Promise<void>;
  startSession: (
    stationId: string,
    chargerId: string,
    options?: {driverId?: string; driverName?: string; driverPhone?: string; queueId?: string}
  ) => Promise<void>;
  finalizeCdrAndFreePort: (payload: {
    sessionId: string;
    rawMeterKwh: number;
    verifiedKwh: number;
    disputeNotes?: string;
    flagUnpaid: boolean;
  }) => Promise<void>;
  reconcileTelebirrPayment: (payload: {
    sessionId: string;
    paymentId?: string;
    status: PaymentStatus;
    telebirrTxRef?: string;
  }) => Promise<void>;
  addStation: (payload: {
    name: string;
    address: string;
    location: LatLngLiteral;
    googlePlaceId?: string;
    operatorName: string;
    tariffEtbPerKwh: number;
    telebirrMerchantCode: string;
    bayCount: number;
    defaultConnector: ConnectorType;
    defaultPowerKw: number;
    operatingHours: string;
  }) => Promise<void>;
  updateStationSettings: (
    stationId: string,
    payload: {
      operatorName: string;
      tariffEtbPerKwh: number;
      serviceFeeEtb: number;
      telebirrMerchantCode: string;
      openTime: string;
      closeTime: string;
    }
  ) => Promise<void>;
  updateUserRole: (
    userId: string,
    role: UserRole,
    assignedStationId?: string
  ) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({children}: {children: React.ReactNode}) {
  const [store, setStore] = useState<PersistedStore>(() => loadLocalStore());
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeView, setActiveView] = useState<AppView>('discover');
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeTargetStationId, setRouteTargetStationId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    connector: 'All',
    speed: 'All',
    availableOnly: false,
  });

  const knownNotifIdsRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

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

  const notifyIncoming = useCallback(
    (fresh: PersistedStore) => {
      const user = currentUserRef.current;
      if (user) {
        const incoming = fresh.notifications.filter(
          (n) =>
            !knownNotifIdsRef.current.has(n.id) &&
            (n.userId === user.id || n.userId === 'all' || n.roleTarget === user.role)
        );
        incoming.forEach((n) => {
          if (n.type === 'turn_ready' || n.type === 'no_show') {
            if (soundEnabledRef.current) playTurnAlertChime();
            pushToast({
              title: n.title,
              message: n.message,
              tone: n.type === 'no_show' ? 'amber' : 'emerald',
            });
          } else if (n.type === 'slot_vacant' && user.role === 'driver') {
            pushToast({title: n.title, message: n.message, tone: 'emerald'});
          } else if (n.type === 'payment' && n.userId === user.id) {
            pushToast({title: n.title, message: n.message, tone: 'amber'});
          }
        });
      }
      fresh.notifications.forEach((n) => knownNotifIdsRef.current.add(n.id));
    },
    [pushToast]
  );

  const refreshStore = useCallback(async () => {
    try {
      const fresh = await evcsApi.fetchStore();
      setStore(fresh);
      notifyIncoming(fresh);
    } catch (err) {
      console.error('Failed to refresh store:', err);
    }
  }, [notifyIncoming]);

  // Initial auth & store boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [user, initialStore] = await Promise.all([
          evcsApi.getCurrentAuthUser(),
          evcsApi.fetchStore(),
        ]);
        if (!active) return;
        initialStore.notifications.forEach((n) => knownNotifIdsRef.current.add(n.id));
        setStore(initialStore);
        setCurrentUser(user);
        if (user) setActiveView(defaultViewForRole(user.role));
      } catch (err) {
        console.error('Boot error:', err);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();

    const authSub = supabase?.auth.onAuthStateChange((event, session) => {
      if (!session) {
        setCurrentUser(null);
      } else {
        void evcsApi.getCurrentAuthUser().then((u) => {
          if (!u) return;
          setCurrentUser(u);
          if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
            setActiveView(defaultViewForRole(u.role));
          }
        });
      }
    });

    return () => {
      active = false;
      authSub?.data.subscription.unsubscribe();
    };
  }, []);

  // Listen for Google Maps Platform quota events globally
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Real-time sync (Supabase Realtime in live mode, BroadcastChannel in local demo mode)
  useEffect(() => {
    const unsubscribe = subscribeStoreSync(() => {
      void refreshStore();
    });
    return unsubscribe;
  }, [refreshStore]);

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
        (s) => s.driverId === currentUser.id && s.sessionStatus === 'ACTIVE'
      ) ?? null
    );
  }, [store.sessions, currentUser]);

  const visibleNotifications = useMemo(() => {
    if (!currentUser) return [];
    return store.notifications.filter(
      (n) =>
        n.userId === currentUser.id ||
        (n.userId === 'all' && (!n.roleTarget || n.roleTarget === currentUser.role))
    );
  }, [store.notifications, currentUser]);

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const flaggedUnpaidCount = useMemo(
    () =>
      currentUser?.role === 'attendant' && currentUser.assignedStationId
        ? store.sessions.filter(
            (s) =>
              s.stationId === currentUser.assignedStationId &&
              s.sessionStatus === 'COMPLETED' &&
              s.paymentStatus === 'FLAGGED_UNPAID'
          ).length
        : 0,
    [store.sessions, currentUser]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const user = await evcsApi.login(email, password);
      const fresh = await evcsApi.fetchStore();
      setStore(fresh);
      setCurrentUser(user);
      setActiveView(defaultViewForRole(user.role));
    },
    []
  );

  const loginAsRole = useCallback(
    async (role: UserRole) => {
      try {
        const user = await evcsApi.loginAsRole(role);
        const fresh = await evcsApi.fetchStore();
        setStore(fresh);
        setCurrentUser(user);
        setActiveView(defaultViewForRole(user.role));
        if (isSupabaseConfigured && user.role !== role) {
          pushToast({
            title: 'Demo role is not assigned',
            message: `${user.email} is currently a ${user.role}. Run supabase/demo_roles.sql after creating the demo Auth accounts to assign the attendant and admin roles.`,
            tone: 'amber',
          });
          return;
        }
        pushToast({
          title: `Signed in as ${user.name}`,
          message: `Switched to ${role.charAt(0).toUpperCase() + role.slice(1)} workspace.`,
          tone: 'slate',
        });
      } catch (err) {
        pushToast({
          title: 'Demo login unavailable',
          message: err instanceof Error ? err.message : 'Unable to switch role.',
          tone: 'amber',
        });
      }
    },
    [pushToast]
  );

  const registerDriver = useCallback(
    async (payload: {
      name: string;
      email: string;
      phone: string;
      password: string;
      vehicleModel: string;
      batteryCapacityKwh: number;
      preferredConnector: ConnectorType;
    }) => {
      const user = await evcsApi.registerDriver(payload);
      const fresh = await evcsApi.fetchStore();
      setStore(fresh);
      setCurrentUser(user);
      setActiveView('discover');
      pushToast({
        title: 'Welcome to ChargeAddis',
        message: `${user.vehicleModel} (${user.preferredConnector}) profile ready.`,
        tone: 'emerald',
      });
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    await evcsApi.logout();
    setCurrentUser(null);
    setRouteSummary(null);
    setRouteTargetStationId(null);
  }, []);

  const updateSlotStatus = useCallback(
    async (
      stationId: string,
      slotId: string,
      status: SlotStatus,
      expectedFinishMinutes?: number
    ) => {
      try {
        const next = await evcsApi.updateSlotStatus(stationId, slotId, status, expectedFinishMinutes);
        setStore(next);
        pushToast({
          title: 'Charge point updated',
          message: `Status set to ${status.replace('_', ' ')}. Live clients updated.`,
          tone: status === 'available' ? 'emerald' : status === 'held' ? 'amber' : 'slate',
        });
      } catch (err) {
        pushToast({
          title: 'Update failed',
          message: err instanceof Error ? err.message : 'Unable to update charger.',
          tone: 'rose',
        });
      }
    },
    [pushToast]
  );

  const joinQueue = useCallback(
    async (stationId: string, connectorType: ConnectorType) => {
      if (!currentUser) return;
      try {
        const next = await evcsApi.joinQueue(stationId, currentUser, connectorType);
        setStore(next);
        pushToast({
          title: 'Joined FIFO queue',
          message: `10-minute grace countdown starts automatically when a ${connectorType} charger opens.`,
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Queue unavailable',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [currentUser, pushToast]
  );

  const leaveQueue = useCallback(
    async (entryId: string) => {
      try {
        const next = await evcsApi.leaveQueue(entryId);
        setStore(next);
        pushToast({
          title: 'Queue spot cancelled',
          message: 'FIFO positions have been recalculated.',
          tone: 'slate',
        });
      } catch (err) {
        pushToast({
          title: 'Could not cancel',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [pushToast]
  );

  const callDriverInQueue = useCallback(
    async (stationId: string, entryId?: string) => {
      try {
        const next = await evcsApi.callDriverInQueue(stationId, entryId);
        setStore(next);
        if (soundEnabledRef.current) playTurnAlertChime();
        pushToast({
          title: 'Driver notified · 10-min hold started',
          message: 'Grace countdown is active for the called driver.',
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Could not notify driver',
          message: err instanceof Error ? err.message : 'No matching port available.',
          tone: 'amber',
        });
      }
    },
    [pushToast]
  );

  const markNoShow = useCallback(
    async (queueId: string) => {
      try {
        const next = await evcsApi.markNoShow(queueId);
        setStore(next);
        pushToast({
          title: 'No-show strike recorded',
          message: 'Driver was re-queued (Strike 1) or removed (Strike 2). Port reassigned.',
          tone: 'amber',
        });
      } catch (err) {
        pushToast({
          title: 'No-show action failed',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [pushToast]
  );

  const startSession = useCallback(
    async (
      stationId: string,
      chargerId: string,
      options?: {driverId?: string; driverName?: string; driverPhone?: string; queueId?: string}
    ) => {
      try {
        const next = await evcsApi.startChargingSession(stationId, chargerId, {
          ...options,
          attendantId: currentUser?.id,
        });
        setStore(next);
        pushToast({
          title: 'Charging session started',
          message: 'Charger marked OCCUPIED and active CDR opened.',
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Unable to start session',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [currentUser?.id, pushToast]
  );

  const finalizeCdrAndFreePort = useCallback(
    async (payload: {
      sessionId: string;
      rawMeterKwh: number;
      verifiedKwh: number;
      disputeNotes?: string;
      flagUnpaid: boolean;
    }) => {
      try {
        const next = await evcsApi.finalizeCdrAndFreePort({
          ...payload,
          attendantId: currentUser?.id,
        });
        setStore(next);
        pushToast({
          title: payload.flagUnpaid
            ? 'Flagged unpaid · Port reopened'
            : 'CDR finalized · Port reopened',
          message: payload.flagUnpaid
            ? 'Session logged as FLAGGED_UNPAID; charger handed to next FIFO driver.'
            : 'Telebirr bill issued asynchronously; charger is immediately available/held.',
          tone: payload.flagUnpaid ? 'amber' : 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'CDR finalization failed',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [currentUser?.id, pushToast]
  );

  const reconcileTelebirrPayment = useCallback(
    async (payload: {
      sessionId: string;
      paymentId?: string;
      status: PaymentStatus;
      telebirrTxRef?: string;
    }) => {
      try {
        const next = await evcsApi.reconcileTelebirrPayment({
          ...payload,
          confirmedBy: currentUser?.id,
        });
        setStore(next);
        pushToast({
          title: `Payment marked ${payload.status.replace('_', ' ')}`,
          message: 'Telebirr reconciliation log updated.',
          tone: payload.status === 'PAID' ? 'emerald' : 'amber',
        });
      } catch (err) {
        pushToast({
          title: 'Reconciliation failed',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [currentUser?.id, pushToast]
  );

  const addStation = useCallback(
    async (payload: {
      name: string;
      address: string;
      location: LatLngLiteral;
      googlePlaceId?: string;
      operatorName: string;
      tariffEtbPerKwh: number;
      telebirrMerchantCode: string;
      bayCount: number;
      defaultConnector: ConnectorType;
      defaultPowerKw: number;
      operatingHours: string;
    }) => {
      try {
        const next = await evcsApi.addStation(payload);
        setStore(next);
        pushToast({
          title: 'Station onboarded',
          message: `${payload.name} added with ${payload.bayCount} MANUAL charge points.`,
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Onboarding failed',
          message: err instanceof Error ? err.message : 'Please check inputs.',
          tone: 'rose',
        });
      }
    },
    [pushToast]
  );

  const updateUserRole = useCallback(
    async (userId: string, role: UserRole, assignedStationId?: string) => {
      if (role === 'attendant' && !assignedStationId) {
        pushToast({
          title: 'Station assignment required',
          message: 'Assign a station before granting the attendant role.',
          tone: 'amber',
        });
        return;
      }
      try {
        const next = await evcsApi.updateUserRole(userId, role, assignedStationId);
        setStore(next);
        pushToast({
          title: 'Account updated',
          message: `Role set to ${role.toUpperCase()}.`,
          tone: 'slate',
        });
      } catch (err) {
        pushToast({
          title: 'Update failed',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [pushToast]
  );

  const updateStationSettings = useCallback(
    async (
      stationId: string,
      payload: {
        operatorName: string;
        tariffEtbPerKwh: number;
        serviceFeeEtb: number;
        telebirrMerchantCode: string;
        openTime: string;
        closeTime: string;
      }
    ) => {
      try {
        const next = await evcsApi.updateStationSettings(stationId, payload);
        setStore(next);
        pushToast({
          title: 'Station settings saved',
          message: 'Operator, tariff, service fee, Telebirr, and operating hours were updated.',
          tone: 'emerald',
        });
      } catch (err) {
        pushToast({
          title: 'Station settings failed',
          message: err instanceof Error ? err.message : 'Please try again.',
          tone: 'rose',
        });
      }
    },
    [pushToast]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser) return;
    try {
      const next = await evcsApi.markAllNotificationsRead(currentUser.id, currentUser.role);
      setStore(next);
    } catch (err) {
      console.error(err);
    }
  }, [currentUser]);

  const resetDemoData = useCallback(() => {
    if (isSupabaseConfigured) {
      pushToast({
        title: 'Connected to Supabase',
        message: 'Demo reset only applies to local preview mode.',
        tone: 'slate',
      });
      return;
    }
    knownNotifIdsRef.current.clear();
    const next = evcsApi.resetDemoData();
    next.notifications.forEach((n) => knownNotifIdsRef.current.add(n.id));
    setStore(next);
    setRouteSummary(null);
    setRouteTargetStationId(null);
    pushToast({
      title: 'Local demo reset',
      message: 'Restored seeded Addis Ababa stations, queues, and CDRs.',
      tone: 'slate',
    });
  }, [pushToast]);

  const value: AppContextValue = {
    store,
    currentUser,
    authLoading,
    isSupabaseLive: isSupabaseConfigured,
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
    flaggedUnpaidCount,
    refreshStore,
    login,
    loginAsRole,
    registerDriver,
    logout,
    updateSlotStatus,
    joinQueue,
    leaveQueue,
    callDriverInQueue,
    markNoShow,
    startSession,
    finalizeCdrAndFreePort,
    reconcileTelebirrPayment,
    addStation,
    updateStationSettings,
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
