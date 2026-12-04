import { createContext } from 'react';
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
  ViewMode,
} from '@/types/environment';

export interface ToastNotification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export interface AppContextValue {
  // Auth
  authStatus: AuthStatus;
  user: AuthUser | null;
  authError: string | null;
  loginUser: (email: string, password: string, rememberMe?: boolean) => Promise<AuthUser>;
  registerUser: (payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
    terms_accepted: boolean;
  }) => Promise<{ user: AuthUser; notice?: string }>;
  logoutUser: () => Promise<void>;
  refreshSession: () => Promise<void>;

  // Location & Telemetry
  selectedLocation: LocationCandidate;
  setSelectedLocation: (location: LocationCandidate) => void;
  activity: string;
  setActivity: (activity: string) => void;
  forecastWindowHours: number;
  setForecastWindowHours: (hours: number) => void;
  snapshot: EnvironmentalSnapshot | null;
  snapshotLoading: boolean;
  snapshotError: string | null;
  lastSuccessfulUpdate: string | null;
  refreshSnapshot: (
    forceRefresh?: boolean,
    locationOverride?: LocationCandidate
  ) => Promise<EnvironmentalSnapshot | null>;

  // Health & Diagnostics
  connectionState: ConnectionState;
  health: HealthResponse | null;
  trafficHealth: import('../types/environment').TrafficHealthResponse | null;

  // Click-to-Inspect Area Intelligence
  activePoint: import('../types/environment').AreaSelectionRecord | null;
  pointLoading: boolean;
  pointError: string | null;
  selectionHistory: import('../types/environment').AreaSelectionRecord[];
  inspectMapPoint: (
    coords: { latitude: number; longitude: number },
    featureMeta: import('../types/environment').SelectedMapFeatureMeta,
    forceRefresh?: boolean
  ) => Promise<void>;
  selectHistoryPoint: (id: string) => void;
  removeHistoryPoint: (id: string) => void;
  clearActivePoint: () => void;

  // Cross-view Comparison Prefill
  comparisonPrefill: LocationCandidate[] | null;
  setComparisonPrefill: (locations: LocationCandidate[] | null) => void;
  healthError: string | null;
  diagnostics: DiagnosticsReport | null;
  diagnosticsLoading: boolean;
  refreshHealth: () => Promise<void>;
  refreshDiagnostics: (force?: boolean) => Promise<DiagnosticsReport | null>;

  // Citizen-first UI mode + CityShield Assistant session state
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  assistantMessages: AssistantChatEntry[];
  assistantSession: AssistantSessionContext | null;
  assistantLoading: boolean;
  assistantError: string | null;
  sendAssistantMessage: (
    message: string,
    forceRefresh?: boolean
  ) => Promise<AssistantChatResponse | null>;
  clearAssistantConversation: () => void;

  // Notifications
  notifications: ToastNotification[];
  notify: (toast: Omit<ToastNotification, 'id'>) => void;
  dismissNotification: (id: string) => void;
}

export const AppContext = createContext<AppContextValue | null>(null);
