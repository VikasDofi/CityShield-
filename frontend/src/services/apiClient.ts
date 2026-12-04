import type {
  AlongRoutePlacesRequest,
  AlongRoutePlacesResponse,
  AnalyzeRequest,
  AnalyzeResponse,
  AssistantChatRequest,
  AssistantChatResponse,
  AuthUser,
  ComparisonResponse,
  DiagnosticsReport,
  DiscoveryMode,
  EnvironmentalSnapshot,
  EvaluationCaseInfo,
  EvaluationRunSummary,
  HealthResponse,
  LocationCandidate,
  PlaceCategory,
  PlaceDetailResponse,
  PlaceMediaResponse,
  PlacesNearbyResponse,
  PromptPreviewResponse,
  PromptStrategy,
  PromptTemplateInfo,
  RoadsNearbyResponse,
  RouteCalculateRequest,
  RouteCalculationResponse,
  SimulationNetworkResponse,
  TransitHealthResponse,
  VegetationHealthResponse,
  VegetationNearbyResponse,
  VehiclePositionsResponse,
} from '@/types/environment';

// Uses relative '/api' paths in local dev (Vite same-origin proxy to Flask);
// set VITE_API_BASE_URL only for separate-origin production deployments.
const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

let inMemoryCsrfToken: string | null = null;

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status = 500, code = 'api_error', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function ensureCsrfToken(): Promise<string> {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;
  const resp = await fetch(`${BASE_URL}/api/auth/csrf`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!resp.ok) {
    throw new ApiError('Unable to initialize CSRF protection token.', resp.status, 'csrf_init_failed');
  }
  const data = (await resp.json()) as { csrf_token?: string };
  if (data.csrf_token) {
    inMemoryCsrfToken = data.csrf_token;
  }
  return inMemoryCsrfToken ?? '';
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };

  if (isMutation && path !== '/api/auth/csrf') {
    try {
      const csrf = await ensureCsrfToken();
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
    } catch {
      throw new ApiError(
        'CityShield AI could not reach the backend server to obtain a security token. Check that Flask is running and retry.',
        0,
        'network_error'
      );
    }
  }

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });
  } catch (err) {
    if (
      init?.signal?.aborted ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw err;
    }
    throw new ApiError(
      'CityShield AI could not reach the backend API. Please verify the Flask server is running and retry.',
      0,
      'network_error'
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (body && typeof body === 'object' && 'csrf_token' in body) {
    const token = (body as { csrf_token?: unknown }).csrf_token;
    if (typeof token === 'string' && token) {
      inMemoryCsrfToken = token;
    }
  }

  if (!response.ok) {
    const errObj =
      body && typeof body === 'object' && 'error' in body
        ? (body as { error: { message?: string; code?: string; details?: unknown } }).error
        : null;
    if (response.status >= 502 && response.status <= 504 && !errObj?.message) {
      throw new ApiError(
        'Backend proxy could not reach the Flask server (HTTP ' + response.status + '). Verify Flask is running.',
        response.status,
        'backend_unreachable'
      );
    }
    throw new ApiError(
      errObj?.message || `Request failed with HTTP ${response.status}`,
      response.status,
      errObj?.code || 'http_error',
      errObj?.details
    );
  }

  return body as T;
}

export const apiClient = {
  getBaseUrl: () => BASE_URL || window.location.origin,

  clearCsrfToken: () => {
    inMemoryCsrfToken = null;
  },

  fetchHealth: () => requestJson<HealthResponse>('/api/health'),

  fetchDiagnostics: (refresh = false) =>
    requestJson<DiagnosticsReport>(
      refresh ? '/api/diagnostics?refresh=true' : '/api/diagnostics'
    ),

  fetchCurrentUser: () =>
    requestJson<{ authenticated: boolean; user: AuthUser; csrf_token?: string }>(
      '/api/auth/me'
    ),

  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
    terms_accepted: boolean;
  }) =>
    requestJson<{
      authenticated: boolean;
      user: AuthUser;
      csrf_token?: string;
      email_verification_available?: boolean;
      notice?: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string; remember_me?: boolean }) =>
    requestJson<{
      authenticated: boolean;
      user: AuthUser;
      csrf_token?: string;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    requestJson<{ authenticated: boolean; csrf_token?: string }>(
      '/api/auth/logout',
      { method: 'POST', body: JSON.stringify({}) }
    ),

  geocodeLocations: (query: string, count = 8) =>
    requestJson<{ query: string; count: number; results: LocationCandidate[] }>(
      `/api/geocode?q=${encodeURIComponent(query)}&count=${count}`
    ),

  fetchEnvironment: (location?: LocationCandidate, refresh = false) => {
    const params = new URLSearchParams();
    if (location) {
      params.set('latitude', String(location.latitude));
      params.set('longitude', String(location.longitude));
      params.set('name', location.name);
      if (location.admin1) params.set('admin1', location.admin1);
      if (location.country) params.set('country', location.country);
      if (location.timezone) params.set('timezone', location.timezone);
    }
    if (refresh) params.set('refresh', 'true');
    const qs = params.toString();
    return requestJson<EnvironmentalSnapshot>(
      qs ? `/api/environment?${qs}` : '/api/environment'
    );
  },

  fetchEnvironmentPoint: (
    params: {
      latitude: number;
      longitude: number;
      label?: string;
      feature_type?: string;
      road_name?: string;
      refresh?: boolean;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
    });
    if (params.label) query.set('label', params.label);
    if (params.feature_type) query.set('feature_type', params.feature_type);
    if (params.road_name) query.set('road_name', params.road_name);
    if (params.refresh) query.set('refresh', 'true');
    return requestJson<import('../types/environment').PointEnvironmentResponse>(
      `/api/environment/point?${query.toString()}`,
      { signal }
    );
  },

  fetchTrafficHealth: () =>
    requestJson<import('../types/environment').TrafficHealthResponse>(
      '/api/traffic/health'
    ),

  fetchTrafficSegment: (
    params: {
      latitude: number;
      longitude: number;
      zoom?: number;
      road_name?: string;
      refresh?: boolean;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
    });
    if (params.zoom !== undefined) query.set('zoom', String(params.zoom));
    if (params.road_name) query.set('road_name', params.road_name);
    if (params.refresh) query.set('refresh', 'true');
    return requestJson<import('../types/environment').TrafficSegmentResponse>(
      `/api/traffic/segment?${query.toString()}`,
      { signal }
    );
  },

  fetchTrafficIncidents: (
    params: {
      latitude: number;
      longitude: number;
      radius_deg?: number;
      refresh?: boolean;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
    });
    if (params.radius_deg !== undefined) query.set('radius_deg', String(params.radius_deg));
    if (params.refresh) query.set('refresh', 'true');
    return requestJson<import('../types/environment').TrafficIncidentsResponse>(
      `/api/traffic/incidents?${query.toString()}`,
      { signal }
    );
  },

  runAnalysis: (payload: AnalyzeRequest) =>
    requestJson<AnalyzeResponse>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  chatWithAssistant: (payload: AssistantChatRequest) =>
    requestJson<AssistantChatResponse>('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  compareLocations: (payload: {
    locations: LocationCandidate[];
    activity: string;
    forecast_window_hours: number;
    include_ai?: boolean;
    strategy?: PromptStrategy;
  }) =>
    requestJson<ComparisonResponse>('/api/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchPrompts: () =>
    requestJson<{ prompts: PromptTemplateInfo[] }>('/api/prompts'),

  previewPrompt: (payload: AnalyzeRequest) =>
    requestJson<PromptPreviewResponse>('/api/prompts/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchEvaluationCases: () =>
    requestJson<{ count: number; cases: EvaluationCaseInfo[] }>(
      '/api/evaluation-cases'
    ),

  runEvaluation: (payload: {
    strategies: PromptStrategy[];
    case_ids?: string[];
    trials_per_case?: number;
    execution_mode: 'live_ai' | 'deterministic_dry_run';
  }) =>
    requestJson<EvaluationRunSummary>('/api/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchEvaluationHistory: () =>
    requestJson<{ count: number; runs: EvaluationRunSummary[] }>(
      '/api/evaluations'
    ),

  fetchEvaluationDetail: (runId: string) =>
    requestJson<EvaluationRunSummary>(`/api/evaluations/${encodeURIComponent(runId)}`),

  updateResultHumanReview: (
    resultId: string,
    human_review_status: 'unreviewed' | 'reviewed',
    human_review_notes: string | null
  ) =>
    requestJson<{
      result_id: string;
      human_review_status: 'unreviewed' | 'reviewed';
      human_review_notes: string | null;
    }>(`/api/evaluations/results/${encodeURIComponent(resultId)}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ human_review_status, human_review_notes }),
    }),

  calculateRoutes: (payload: RouteCalculateRequest) =>
    requestJson<RouteCalculationResponse>('/api/routes/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  refreshRoutes: (payload: RouteCalculateRequest) =>
    requestJson<RouteCalculationResponse>('/api/routes/refresh', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchNearbyPlaces: (params: {
    latitude: number;
    longitude: number;
    radius?: number;
    categories?: PlaceCategory[];
    mode?: DiscoveryMode;
    limit?: number;
    offset?: number;
    refresh?: boolean;
  }) => {
    const q = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
      radius: String(params.radius ?? 2000),
      mode: params.mode ?? 'popular',
      limit: String(params.limit ?? 25),
      offset: String(params.offset ?? 0),
    });
    if (params.categories && params.categories.length > 0) {
      q.set('categories', params.categories.join(','));
    }
    if (params.refresh) {
      q.set('refresh', 'true');
    }
    return requestJson<PlacesNearbyResponse>(`/api/places/nearby?${q.toString()}`);
  },

  fetchPlaceDetail: (
    placeId: string,
    fallback?: { name: string; latitude: number; longitude: number; category?: PlaceCategory }
  ) => {
    const q = new URLSearchParams();
    if (fallback) {
      q.set('name', fallback.name);
      q.set('latitude', String(fallback.latitude));
      q.set('longitude', String(fallback.longitude));
      if (fallback.category) q.set('category', fallback.category);
    }
    const qs = q.toString();
    return requestJson<PlaceDetailResponse>(
      `/api/places/${encodeURIComponent(placeId)}${qs ? `?${qs}` : ''}`
    );
  },

  fetchPlaceImages: (
    placeId: string,
    fallback?: { name: string; latitude: number; longitude: number; category?: PlaceCategory }
  ) => {
    const q = new URLSearchParams();
    if (fallback) {
      q.set('name', fallback.name);
      q.set('latitude', String(fallback.latitude));
      q.set('longitude', String(fallback.longitude));
      if (fallback.category) q.set('category', fallback.category);
    }
    const qs = q.toString();
    return requestJson<PlaceMediaResponse>(
      `/api/places/${encodeURIComponent(placeId)}/images${qs ? `?${qs}` : ''}`
    );
  },

  searchPlacesAlongRoute: (payload: AlongRoutePlacesRequest) =>
    requestJson<AlongRoutePlacesResponse>('/api/places/along-route', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchVehiclesHealth: (refresh = false) =>
    requestJson<TransitHealthResponse>(
      `/api/vehicles/health${refresh ? '?refresh=true' : ''}`
    ),

  fetchVehiclePositions: (params?: { bbox?: [number, number, number, number]; refresh?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.bbox) {
      q.set('bbox', params.bbox.join(','));
    }
    if (params?.refresh) {
      q.set('refresh', 'true');
    }
    const qs = q.toString();
    return requestJson<VehiclePositionsResponse>(
      `/api/vehicles/positions${qs ? `?${qs}` : ''}`
    );
  },

  fetchVegetationHealth: () =>
    requestJson<VegetationHealthResponse>('/api/vegetation/health'),

  fetchVegetationNearby: (params: {
    latitude: number;
    longitude: number;
    radius?: number;
    refresh?: boolean;
  }) => {
    const q = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
      radius: String(params.radius ?? 900),
    });
    if (params.refresh) q.set('refresh', 'true');
    return requestJson<VegetationNearbyResponse>(
      `/api/vegetation/nearby?${q.toString()}`
    );
  },

  fetchRoadsNearby: (params: {
    latitude: number;
    longitude: number;
    radius?: number;
    refresh?: boolean;
  }) => {
    const q = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
      radius: String(params.radius ?? 900),
    });
    if (params.refresh) q.set('refresh', 'true');
    return requestJson<RoadsNearbyResponse>(`/api/roads/nearby?${q.toString()}`);
  },

  fetchSimulationNetwork: (params: {
    latitude: number;
    longitude: number;
    radius?: number;
    country?: string | null;
    refresh?: boolean;
  }) => {
    const q = new URLSearchParams({
      latitude: String(params.latitude),
      longitude: String(params.longitude),
      radius: String(params.radius ?? 900),
    });
    if (params.country) q.set('country', params.country);
    if (params.refresh) q.set('refresh', 'true');
    return requestJson<SimulationNetworkResponse>(
      `/api/vehicles/simulation-network?${q.toString()}`
    );
  },
};
