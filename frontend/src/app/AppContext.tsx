import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppContext, type ToastNotification } from '@/app/appContextInstance';
import { ApiError, apiClient } from '@/services/apiClient';
import type {
  AssistantChatEntry,
  AssistantChatResponse,
  AssistantSessionContext,
  AuthStatus,
  AuthUser,
  ConnectionState,
  DiagnosticsReport,
  EnvironmentalSnapshot,
  HealthResponse,
  LocationCandidate,
  AreaSelectionRecord,
  PointEnvironmentResponse,
  SelectedMapFeatureMeta,
  TrafficHealthResponse,
  TrafficIncidentsResponse,
  TrafficSegmentResponse,
  ViewMode,
} from '@/types/environment';
import { DEFAULT_BENGALURU } from '@/utils/formatters';

export function AppProvider({ children }: { children: ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>('checking');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [selectedLocation, setSelectedLocationState] =
    useState<LocationCandidate>(DEFAULT_BENGALURU);
  const [activity, setActivity] = useState<string>('travelling to college');
  const [forecastWindowHours, setForecastWindowHours] = useState<number>(12);
  const [snapshot, setSnapshot] = useState<EnvironmentalSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState<boolean>(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [lastSuccessfulUpdate, setLastSuccessfulUpdate] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [trafficHealth, setTrafficHealth] = useState<TrafficHealthResponse | null>(
    null
  );
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthChecking, setHealthChecking] = useState<boolean>(true);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<ToastNotification[]>([]);

  const [activePoint, setActivePoint] = useState<AreaSelectionRecord | null>(null);
  const [pointLoading, setPointLoading] = useState<boolean>(false);
  const [pointError, setPointError] = useState<string | null>(null);
  const [selectionHistory, setSelectionHistory] = useState<AreaSelectionRecord[]>([]);
  const [comparisonPrefill, setComparisonPrefill] = useState<
    LocationCandidate[] | null
  >(null);

  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem('cityshield_view_mode');
      return saved === 'detailed' ? 'detailed' : 'simple';
    } catch {
      return 'simple';
    }
  });
  const [assistantMessages, setAssistantMessages] = useState<AssistantChatEntry[]>([]);
  const [assistantSession, setAssistantSession] = useState<AssistantSessionContext | null>(null);
  const [assistantLoading, setAssistantLoading] = useState<boolean>(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);

  const setViewMode = useCallback((mode: ViewMode) => {
    setViewModeState(mode);
    try {
      window.localStorage.setItem('cityshield_view_mode', mode);
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  const toastSeq = useRef(0);
  const pointAbortRef = useRef<AbortController | null>(null);
  const pointReqSeqRef = useRef(0);
  const pointCacheRef = useRef<
    Map<
      string,
      {
        snapshot: PointEnvironmentResponse;
        trafficSegment: TrafficSegmentResponse | null;
        incidents: TrafficIncidentsResponse | null;
        cachedAtMs: number;
      }
    >
  >(new Map());

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((toast: Omit<ToastNotification, 'id'>) => {
    toastSeq.current += 1;
    const id = `toast-${toastSeq.current}`;
    setNotifications((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setNotifications((prev) => prev.filter((item) => item.id !== id));
    }, 4800);
  }, []);

  const refreshHealth = useCallback(async () => {
    setHealthChecking(true);
    try {
      const [data, trafficRes] = await Promise.all([
        apiClient.fetchHealth(),
        apiClient.fetchTrafficHealth().catch(
          (): TrafficHealthResponse => ({
            configured: false,
            status: 'unavailable',
            provider: 'TomTom Orbis Maps Traffic',
            message: 'Traffic health check could not complete.',
            checked_at: new Date().toISOString(),
          })
        ),
      ]);
      setHealth(data);
      setTrafficHealth(trafficRes);
      setHealthError(null);
      if (data.last_successful_retrieval) {
        setLastSuccessfulUpdate((prev) => prev ?? data.last_successful_retrieval ?? null);
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'CityShield AI could not reach the backend server.';
      setHealthError(msg);
      setHealth(null);
      setTrafficHealth(null);
    } finally {
      setHealthChecking(false);
    }
  }, []);

  const refreshDiagnostics = useCallback(async (force = false) => {
    setDiagnosticsLoading(true);
    try {
      const report = await apiClient.fetchDiagnostics(force);
      setDiagnostics(report);
      return report;
    } catch {
      return null;
    } finally {
      setDiagnosticsLoading(false);
    }
  }, []);

  const refreshSnapshot = useCallback(
    async (forceRefresh = false, locationOverride?: LocationCandidate) => {
      const target = locationOverride ?? selectedLocation;
      setSnapshotLoading(true);
      setSnapshotError(null);
      try {
        const data = await apiClient.fetchEnvironment(target, forceRefresh);
        setSnapshot(data);
        if (!data.stale_fallback_used) {
          setLastSuccessfulUpdate(data.retrieved_at);
        }
        if (forceRefresh) {
          if (data.stale_fallback_used) {
            notify({
              type: 'warning',
              title: 'Live upstream refresh failed — showing cached snapshot',
              description: `Last successful update was at ${data.retrieved_at}.`,
            });
          } else {
            notify({
              type: 'success',
              title: 'Live environmental telemetry updated',
              description: `${data.display_location} refreshed cleanly.`,
            });
          }
        }
        return data;
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : 'CityShield AI could not reach the environmental API.';
        setSnapshotError(msg);
        notify({
          type: 'error',
          title: 'Environmental telemetry unavailable',
          description: lastSuccessfulUpdate
            ? `${msg} Last successful update was at ${lastSuccessfulUpdate}.`
            : msg,
        });
        return null;
      } finally {
        setSnapshotLoading(false);
      }
    },
    [selectedLocation, notify, lastSuccessfulUpdate]
  );

  const refreshSession = useCallback(async () => {
    setAuthStatus('checking');
    setAuthError(null);
    try {
      const res = await apiClient.fetchCurrentUser();
      setUser(res.user);
      setAuthStatus('authenticated');
      setAuthError(null);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setUser(null);
        setAuthStatus('unauthenticated');
        setAuthError(null);
      } else {
        // Network or 5xx proxy error: differentiate from unauthenticated to prevent redirect loops
        setAuthStatus('network_error');
        setAuthError(
          err instanceof ApiError
            ? err.message
            : 'Unable to reach backend authentication service.'
        );
      }
    }
  }, []);

  const loginUser = useCallback(
    async (email: string, password: string, rememberMe = false) => {
      const res = await apiClient.login({
        email,
        password,
        remember_me: rememberMe,
      });
      setUser(res.user);
      setAuthStatus('authenticated');
      setAuthError(null);
      void refreshSnapshot(false);
      return res.user;
    },
    [refreshSnapshot]
  );

  const registerUser = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      password: string;
      confirm_password: string;
      terms_accepted: boolean;
    }) => {
      const res = await apiClient.register(payload);
      setUser(res.user);
      setAuthStatus('authenticated');
      setAuthError(null);
      void refreshSnapshot(false);
      return { user: res.user, notice: res.notice };
    },
    [refreshSnapshot]
  );

  const logoutUser = useCallback(async () => {
    try {
      await apiClient.logout();
    } finally {
      setUser(null);
      setAuthStatus('unauthenticated');
    }
  }, []);

  const clearActivePoint = useCallback(() => {
    pointAbortRef.current?.abort();
    pointAbortRef.current = null;
    setActivePoint(null);
    setPointLoading(false);
    setPointError(null);
  }, []);

  const selectHistoryPoint = useCallback(
    (id: string) => {
      const found = selectionHistory.find((item) => item.id === id);
      if (found) {
        setActivePoint(found);
        setPointError(null);
      }
    },
    [selectionHistory]
  );

  const removeHistoryPoint = useCallback((id: string) => {
    setSelectionHistory((prev) => prev.filter((item) => item.id !== id));
    setActivePoint((prev) => (prev?.id === id ? null : prev));
  }, []);

  const inspectMapPoint = useCallback(
    async (
      coords: { latitude: number; longitude: number },
      featureMeta: SelectedMapFeatureMeta,
      forceRefresh = false
    ) => {
      const lat = Number(coords.latitude.toFixed(5));
      const lon = Number(coords.longitude.toFixed(5));
      const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
      const selectedAt = new Date().toISOString();

      const resolvedLabel =
        featureMeta.label ||
        featureMeta.roadName ||
        (featureMeta.featureKind === 'building'
          ? 'Urban Building'
          : featureMeta.featureKind === 'road'
            ? 'Roadway Segment'
            : featureMeta.featureKind === 'park'
              ? 'Urban Green Space'
              : featureMeta.featureKind === 'water'
                ? 'Waterfront Coordinate'
                : `${lat.toFixed(4)}, ${lon.toFixed(4)}`);

      if (!forceRefresh) {
        const cached = pointCacheRef.current.get(cacheKey);
        if (cached && Date.now() - cached.cachedAtMs < 60_000) {
          const cachedRecord: AreaSelectionRecord = {
            id: cacheKey,
            label: resolvedLabel,
            latitude: lat,
            longitude: lon,
            selectedAt,
            featureMeta,
            snapshotId: `${cacheKey}-${selectedAt}`,
            snapshot: cached.snapshot,
            trafficSegment: cached.trafficSegment,
            incidents: cached.incidents,
          };
          setActivePoint(cachedRecord);
          setPointLoading(false);
          setPointError(null);
          setSelectionHistory((prev) =>
            [cachedRecord, ...prev.filter((item) => item.id !== cacheKey)].slice(0, 10)
          );
          return;
        }
      }

      pointAbortRef.current?.abort();
      const controller = new AbortController();
      pointAbortRef.current = controller;
      pointReqSeqRef.current += 1;
      const reqSeq = pointReqSeqRef.current;

      setPointLoading(true);
      setPointError(null);
      setActivePoint({
        id: cacheKey,
        label: resolvedLabel,
        latitude: lat,
        longitude: lon,
        selectedAt,
        featureMeta,
        snapshotId: null,
        snapshot: null,
        trafficSegment: null,
        incidents: null,
      });

      try {
        const [pointRes, segRes, incRes] = await Promise.allSettled([
          apiClient.fetchEnvironmentPoint(
            {
              latitude: lat,
              longitude: lon,
              label: resolvedLabel,
              feature_type: featureMeta.featureKind,
              road_name: featureMeta.roadName ?? undefined,
              refresh: forceRefresh,
            },
            controller.signal
          ),
          apiClient.fetchTrafficSegment(
            {
              latitude: lat,
              longitude: lon,
              zoom: 15,
              road_name: featureMeta.roadName ?? undefined,
              refresh: forceRefresh,
            },
            controller.signal
          ),
          apiClient.fetchTrafficIncidents(
            {
              latitude: lat,
              longitude: lon,
              radius_deg: 0.015,
              refresh: forceRefresh,
            },
            controller.signal
          ),
        ]);

        if (controller.signal.aborted || reqSeq !== pointReqSeqRef.current) {
          return;
        }

        if (pointRes.status === 'rejected') {
          const reason = pointRes.reason;
          if (reason instanceof Error && reason.name === 'AbortError') {
            return;
          }
          const errMsg =
            reason instanceof ApiError
              ? reason.message
              : 'Failed to retrieve environmental data for clicked coordinate.';
          setPointError(errMsg);
          return;
        }

        const pointSnap = pointRes.value;
        const trafficSeg = segRes.status === 'fulfilled' ? segRes.value : null;
        const incidents = incRes.status === 'fulfilled' ? incRes.value : null;

        pointCacheRef.current.set(cacheKey, {
          snapshot: pointSnap,
          trafficSegment: trafficSeg,
          incidents,
          cachedAtMs: Date.now(),
        });

        const record: AreaSelectionRecord = {
          id: cacheKey,
          label:
            featureMeta.label ||
            featureMeta.roadName ||
            pointSnap.selected_coordinates.label ||
            resolvedLabel,
          latitude: lat,
          longitude: lon,
          selectedAt,
          featureMeta,
          snapshotId: `${cacheKey}-${pointSnap.retrieved_at}`,
          snapshot: pointSnap,
          trafficSegment: trafficSeg,
          incidents,
        };

        setActivePoint(record);
        setLastSuccessfulUpdate(pointSnap.retrieved_at);
        setSelectionHistory((prev) =>
          [record, ...prev.filter((item) => item.id !== cacheKey)].slice(0, 10)
        );
      } catch (err) {
        if (controller.signal.aborted || reqSeq !== pointReqSeqRef.current) {
          return;
        }
        setPointError(
          err instanceof ApiError
            ? err.message
            : 'Coordinate inspection encountered an unexpected error.'
        );
      } finally {
        if (!controller.signal.aborted && reqSeq === pointReqSeqRef.current) {
          setPointLoading(false);
        }
      }
    },
    []
  );

  const setSelectedLocation = useCallback(
    (loc: LocationCandidate) => {
      setSelectedLocationState(loc);
      clearActivePoint();
      void refreshSnapshot(false, loc);
    },
    [clearActivePoint, refreshSnapshot]
  );

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const [healthRes, meRes, trafficRes] = await Promise.allSettled([
          apiClient.fetchHealth(),
          apiClient.fetchCurrentUser(),
          apiClient.fetchTrafficHealth(),
        ]);

        if (!active) return;

        if (trafficRes.status === 'fulfilled') {
          setTrafficHealth(trafficRes.value);
        } else {
          setTrafficHealth(null);
        }

        if (healthRes.status === 'fulfilled') {
          setHealth(healthRes.value);
          setHealthError(null);
          if (healthRes.value.last_successful_retrieval) {
            setLastSuccessfulUpdate(healthRes.value.last_successful_retrieval);
          }
        } else {
          const err = healthRes.reason;
          setHealth(null);
          setHealthError(
            err instanceof ApiError
              ? err.message
              : 'Unable to reach CityShield backend.'
          );
        }
        setHealthChecking(false);

        if (meRes.status === 'fulfilled') {
          setUser(meRes.value.user);
          setAuthStatus('authenticated');
          try {
            const snap = await apiClient.fetchEnvironment(DEFAULT_BENGALURU, false);
            if (active) {
              setSnapshot(snap);
              setSnapshotError(null);
              setLastSuccessfulUpdate(snap.retrieved_at);
            }
          } catch (envErr) {
            if (active) {
              setSnapshotError(
                envErr instanceof ApiError
                  ? envErr.message
                  : 'Unable to retrieve environmental telemetry.'
              );
            }
          }
        } else {
          const authErr = meRes.reason;
          if (
            authErr instanceof ApiError &&
            (authErr.status === 401 || authErr.status === 403)
          ) {
            setUser(null);
            setAuthStatus('unauthenticated');
          } else {
            setAuthStatus('network_error');
            setAuthError(
              authErr instanceof ApiError
                ? authErr.message
                : 'Backend connection failed during session verification.'
            );
          }
        }
      } catch {
        if (active) {
          setHealthChecking(false);
          setAuthStatus('network_error');
        }
      }
    };

    void bootstrap();
    return () => {
      active = false;
      pointAbortRef.current?.abort();
    };
  }, []);

  const clearAssistantConversation = useCallback(() => {
    setAssistantMessages([]);
    setAssistantSession(null);
    setAssistantError(null);
  }, []);

  const sendAssistantMessage = useCallback(
    async (message: string, forceRefresh = false): Promise<AssistantChatResponse | null> => {
      const cleaned = message.trim();
      if (!cleaned) return null;

      const userEntry: AssistantChatEntry = {
        id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: cleaned,
        createdAt: new Date().toISOString(),
      };
      setAssistantMessages((prev) => [...prev, userEntry]);
      setAssistantLoading(true);
      setAssistantError(null);

      const historyPayload = assistantMessages.slice(-8).map((entry) => ({
        role: entry.role,
        content: entry.content,
        intent: entry.response?.intent ?? null,
        location_name: entry.response?.resolved_location ?? null,
      }));

      const pointPayload = activePoint
        ? {
            latitude: activePoint.latitude,
            longitude: activePoint.longitude,
            label: activePoint.label,
            feature_type: activePoint.featureMeta.featureKind,
            building_name:
              activePoint.featureMeta.featureKind === 'building'
                ? activePoint.featureMeta.label
                : null,
            building_type: null,
            road_name: activePoint.featureMeta.roadName,
            road_class: activePoint.featureMeta.roadCategory,
            height_m: activePoint.featureMeta.buildingHeightM,
            levels: null,
          }
        : null;

      try {
        const reply = await apiClient.chatWithAssistant({
          message: cleaned,
          selected_location: selectedLocation,
          selected_point: pointPayload,
          conversation_history: historyPayload,
          session_context: assistantSession,
          force_refresh: forceRefresh,
        });
        const assistantEntry: AssistantChatEntry = {
          id: `ast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: reply.answer,
          createdAt: reply.generated_at,
          response: reply,
        };
        setAssistantMessages((prev) => [...prev, assistantEntry]);
        setAssistantSession(reply.session_context);
        return reply;
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : 'CityShield Assistant could not complete this request.';
        setAssistantError(msg);
        return null;
      } finally {
        setAssistantLoading(false);
      }
    },
    [activePoint, assistantMessages, assistantSession, selectedLocation]
  );

  const connectionState: ConnectionState = useMemo(() => {
    if (healthChecking && !health && !healthError) return 'checking';
    if (healthError || !health) return 'backend_disconnected';
    if (health.database.status !== 'connected') return 'database_unavailable';

    const weatherAvailable =
      snapshot?.sources?.weather?.available ??
      (health.services?.weather !== 'unavailable');
    const aqAvailable =
      snapshot?.sources?.air_quality?.available ??
      (health.services?.air_quality !== 'unavailable');

    if (!weatherAvailable && !aqAvailable) return 'weather_unavailable';
    if (!weatherAvailable) return 'weather_unavailable';
    if (!aqAvailable) return 'air_quality_unavailable';
    if (snapshot?.data_quality.overall_status === 'partial') return 'partial_data';
    if (!health.ai.configured) return 'ai_unconfigured';
    return 'connected';
  }, [healthChecking, health, healthError, snapshot]);

  return (
    <AppContext.Provider
      value={{
        authStatus,
        user,
        authError,
        loginUser,
        registerUser,
        logoutUser,
        refreshSession,
        selectedLocation,
        setSelectedLocation,
        activity,
        setActivity,
        forecastWindowHours,
        setForecastWindowHours,
        snapshot,
        snapshotLoading,
        snapshotError,
        lastSuccessfulUpdate,
        refreshSnapshot,
        connectionState,
        health,
        trafficHealth,
        healthError,
        diagnostics,
        diagnosticsLoading,
        refreshHealth,
        refreshDiagnostics,
        activePoint,
        pointLoading,
        pointError,
        selectionHistory,
        inspectMapPoint,
        selectHistoryPoint,
        removeHistoryPoint,
        clearActivePoint,
        comparisonPrefill,
        setComparisonPrefill,
        viewMode,
        setViewMode,
        assistantMessages,
        assistantSession,
        assistantLoading,
        assistantError,
        sendAssistantMessage,
        clearAssistantConversation,
        notifications,
        notify,
        dismissNotification,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
