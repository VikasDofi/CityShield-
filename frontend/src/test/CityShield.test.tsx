import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '@/App';
import { AppProvider } from '@/app/AppContext';
import { apiClient } from '@/services/apiClient';
import type {
  AnalyzeResponse,
  ComparisonResponse,
  DiagnosticsReport,
  EnvironmentalSnapshot,
  EvaluationRunSummary,
  HealthResponse,
} from '@/types/environment';

vi.mock('@/components/maps/LocationMap', () => ({
  LocationMap: ({ markers }: { markers: Array<{ location: { name: string } }> }) => (
    <div data-testid="mock-location-map">
      Map markers: {markers.map((m) => m.location.name).join(', ')}
    </div>
  ),
}));

const MOCK_HEALTH: HealthResponse = {
  status: 'ok',
  service: 'CityShield AI API',
  timestamp: '2026-12-02T06:00:00Z',
  database: { status: 'connected', engine: 'sqlite' },
  services: {
    weather: 'available',
    air_quality: 'available',
    ai_provider: 'unconfigured',
  },
  ai: { configured: false, provider: 'openai', model: null },
  last_successful_retrieval: '2026-12-02T06:00:00Z',
  external_services: {},
};

const MOCK_DIAGNOSTICS: DiagnosticsReport = {
  service: 'CityShield AI API',
  status: 'ok',
  checked_at: '2026-12-02T06:00:00Z',
  cached: false,
  cache_expires_at: '2026-12-02T06:01:00Z',
  last_successful_retrieval: '2026-12-02T06:00:00Z',
  backend: {
    status: 'reachable',
    host: '127.0.0.1',
    port: 5000,
    environment: 'development',
  },
  database: { status: 'connected', engine: 'sqlite', latency_ms: 1.2 },
  weather_api: {
    endpoint: 'https://api.open-meteo.com/v1/forecast',
    status: 'available',
    http_status: 200,
    latency_ms: 48.0,
    error: null,
  },
  air_quality_api: {
    endpoint: 'https://air-quality-api.open-meteo.com/v1/air-quality',
    status: 'available',
    http_status: 200,
    latency_ms: 52.0,
    error: null,
  },
  ai_provider: { status: 'unconfigured', provider: 'openai', model: null },
};

const MOCK_USER = {
  user_id: 'usr_test_1',
  full_name: 'Ananya Sharma',
  email: 'ananya@bengaluru.edu',
  created_at: '2026-12-02T06:00:00Z',
};

const MOCK_SNAPSHOT: EnvironmentalSnapshot = {
  snapshot_id: 'snap_test_blr_01',
  location: {
    id: 1277333,
    name: 'Bengaluru',
    admin1: 'Karnataka',
    country: 'India',
    country_code: 'IN',
    latitude: 12.9716,
    longitude: 77.5946,
    timezone: 'Asia/Kolkata',
    elevation: 920,
  },
  display_location: 'Bengaluru, Karnataka, India',
  retrieved_at: '2026-12-02T06:00:00Z',
  is_cached: false,
  cache_expires_at: '2026-12-02T06:05:00Z',
  stale_fallback_used: false,
  weather_current: {
    temperature_2m: {
      key: 'temperature_2m',
      label: 'Air Temperature',
      value: 25.9,
      unit: '°C',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    apparent_temperature: {
      key: 'apparent_temperature',
      label: 'Apparent Temperature',
      value: 26.8,
      unit: '°C',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    precipitation: {
      key: 'precipitation',
      label: 'Precipitation',
      value: null,
      unit: 'mm',
      data_type: 'unavailable',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'missing',
    },
    relative_humidity_2m: {
      key: 'relative_humidity_2m',
      label: 'Relative Humidity',
      value: 66,
      unit: '%',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    wind_speed_10m: {
      key: 'wind_speed_10m',
      label: 'Wind Speed (10m)',
      value: 14.5,
      unit: 'km/h',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    wind_direction_10m: {
      key: 'wind_direction_10m',
      label: 'Wind Direction (10m)',
      value: 235,
      unit: '°',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    cloud_cover: {
      key: 'cloud_cover',
      label: 'Cloud Cover',
      value: 70,
      unit: '%',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    weather_code: {
      key: 'weather_code',
      label: 'WMO Weather Code',
      value: 2,
      unit: 'wmo code',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
    weather_description: {
      key: 'weather_description',
      label: 'Weather Condition',
      value: 'Partly cloudy',
      unit: 'WMO description',
      data_type: 'derived',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Weather Forecast API',
      status: 'valid',
    },
  },
  air_quality_current: {
    pm2_5: {
      key: 'pm2_5',
      label: 'PM2.5 Fine Particulate Matter',
      value: 16.4,
      unit: 'µg/m³',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Air Quality API (Copernicus CAMS Model)',
      status: 'valid',
    },
    pm10: {
      key: 'pm10',
      label: 'PM10 Coarse Particulate Matter',
      value: 29.0,
      unit: 'µg/m³',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Air Quality API (Copernicus CAMS Model)',
      status: 'valid',
    },
    european_aqi: {
      key: 'european_aqi',
      label: 'European AQI (EEA Scale)',
      value: 31,
      unit: 'EAQI',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Air Quality API (Copernicus CAMS Model)',
      status: 'valid',
    },
    us_aqi: {
      key: 'us_aqi',
      label: 'US AQI (EPA Scale)',
      value: 60,
      unit: 'USAQI',
      data_type: 'modelled_current',
      timestamp: '2026-12-02T06:00:00Z',
      source: 'Open-Meteo Air Quality API (Copernicus CAMS Model)',
      status: 'valid',
    },
  },
  hourly_forecast: [
    {
      time: '2026-12-02T06:00:00Z',
      temperature_2m: 25.9,
      apparent_temperature: 26.8,
      relative_humidity_2m: 66,
      precipitation: 0.0,
      precipitation_probability: 20,
      wind_speed_10m: 14.5,
      pm2_5: 16.4,
      pm10: 29.0,
      european_aqi: 31,
      us_aqi: 60,
    },
    {
      time: '2026-12-02T07:00:00Z',
      temperature_2m: 27.0,
      apparent_temperature: 27.8,
      relative_humidity_2m: 60,
      precipitation: 0.2,
      precipitation_probability: 45,
      wind_speed_10m: 15.2,
      pm2_5: 17.1,
      pm10: 30.2,
      european_aqi: 33,
      us_aqi: 62,
    },
  ],
  hourly_units: {
    temperature_2m: '°C',
    precipitation: 'mm',
    wind_speed_10m: 'km/h',
    pm2_5: 'µg/m³',
  },
  sources: {
    weather: {
      source_name: 'Open-Meteo Weather Forecast API',
      endpoint: 'https://api.open-meteo.com/v1/forecast',
      available: true,
      retrieved_at: '2026-12-02T06:00:00Z',
      data_timestamp: '2026-12-02T06:00:00Z',
      is_cached: false,
      cache_age_seconds: 0,
      data_type: 'modelled_current + forecast',
      error_message: null,
    },
    air_quality: {
      source_name: 'Open-Meteo Air Quality API (Copernicus CAMS Model)',
      endpoint: 'https://air-quality-api.open-meteo.com/v1/air-quality',
      available: true,
      retrieved_at: '2026-12-02T06:00:00Z',
      data_timestamp: '2026-12-02T06:00:00Z',
      is_cached: false,
      cache_age_seconds: 0,
      data_type: 'modelled_current + forecast (Copernicus CAMS)',
      error_message: null,
    },
  },
  data_quality: {
    overall_status: 'partial',
    missing_fields: ['weather_current.precipitation'],
    stale_fields: [],
    invalid_fields: [],
    unit_warnings: [],
    freshness_status: 'fresh',
    notes: ['1 indicator(s) unavailable or missing.'],
  },
  deterministic_rules: [
    {
      rule_id: 'precip_rate',
      indicator: 'precipitation',
      level: 'unavailable',
      headline: 'Precipitation status unavailable',
      explanation: 'Current precipitation reading is missing or invalid.',
      evidence_fields: ['weather_current.precipitation'],
      threshold_reference: 'N/A',
      source_guidance: 'Validation fallback',
    },
  ],
  limitations: ['No official flood or road-closure feed connected.'],
  official_warning_status: 'Unavailable — no official warning feed connected.',
};

const MOCK_ANALYSIS: AnalyzeResponse = {
  analysis_id: 'ana_mock_1',
  snapshot_id: 'snap_test_blr_01',
  snapshot_timestamp: '2026-12-02T06:00:00Z',
  strategy: 'evidence_grounded',
  prompt_version: 'evidence-grounded-v1.2.0',
  ai_executed: false,
  ai_provider: 'openai',
  model: null,
  status: 'provider_unconfigured',
  message: 'AI provider unconfigured; deterministic summary returned.',
  execution_duration_ms: 0,
  validation_passed: false,
  validation_errors: [],
  repair_attempted: false,
  rendered_prompt: {
    system_prompt: 'Strict evidence policy...',
    user_prompt: 'Snapshot context...',
  },
  raw_output: null,
  structured_output: null,
  deterministic_fallback: {
    location: 'Bengaluru, Karnataka, India',
    summary:
      'Deterministic summary: Temperature is 25.9 °C, precipitation is unavailable.',
    conditions: [],
    concerns: [],
    recommendations: [
      {
        action: 'Check hourly forecast before travelling to college.',
        reason: 'weather_current.precipitation is missing.',
        priority: 'medium',
      },
    ],
    limitations: ['Official warnings unavailable.'],
    data_quality: {
      missing_fields: ['weather_current.precipitation'],
      stale_fields: [],
      overall_status: 'partial',
    },
  },
  evidence_audit: {
    referenced_fields: [],
    verified_fields: [],
    unrecognized_fields: [],
    missing_fields_expected: ['weather_current.precipitation'],
    missing_fields_disclosed: ['weather_current.precipitation'],
    missing_disclosure_complete: true,
  },
};

function installMockFetch(options?: { authenticated?: boolean }) {
  let authed = options?.authenticated ?? true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/auth/csrf')) {
        return new Response(JSON.stringify({ csrf_token: 'csrf_test_tok' }), {
          status: 200,
        });
      }
      if (url.includes('/api/auth/me')) {
        if (!authed) {
          return new Response(
            JSON.stringify({
              error: { code: 'authentication_required', message: 'Sign in required.' },
            }),
            { status: 401 }
          );
        }
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: MOCK_USER,
            csrf_token: 'csrf_test_tok',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/auth/login')) {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.password === 'WrongPass1') {
          return new Response(
            JSON.stringify({
              error: {
                code: 'invalid_credentials',
                message: 'Invalid email address or password.',
              },
            }),
            { status: 401 }
          );
        }
        authed = true;
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: MOCK_USER,
            csrf_token: 'csrf_test_tok',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/auth/register')) {
        authed = true;
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: MOCK_USER,
            csrf_token: 'csrf_test_tok',
            email_verification_available: false,
            notice: 'Account created locally without email verification.',
          }),
          { status: 201 }
        );
      }
      if (url.includes('/api/auth/logout')) {
        authed = false;
        return new Response(
          JSON.stringify({ authenticated: false, csrf_token: 'csrf_next' }),
          { status: 200 }
        );
      }
  if (url.includes('/api/traffic/health')) {
        return new Response(
          JSON.stringify({
            configured: false,
            status: 'unconfigured',
            provider: 'TomTom Orbis Maps Traffic',
            message: 'Traffic provider configuration required.',
            checked_at: '2026-12-02T06:00:00Z',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/traffic/segment')) {
        return new Response(
          JSON.stringify({
            configured: false,
            available: false,
            matched_road: false,
            status: 'provider_unconfigured',
            message: 'Traffic provider configuration required.',
            provider: 'TomTom Orbis Maps Traffic',
            coordinates: { latitude: 12.9716, longitude: 77.5946 },
            condition_label: 'Unknown',
            is_cached: false,
            cache_age_seconds: 0,
            retrieved_at: '2026-12-02T06:00:00Z',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/traffic/incidents')) {
        return new Response(
          JSON.stringify({
            configured: false,
            available: false,
            status: 'provider_unconfigured',
            message: 'Traffic provider configuration required.',
            provider: 'TomTom Orbis Maps Traffic',
            coordinates: { latitude: 12.9716, longitude: 77.5946 },
            count: 0,
            incidents: [],
            is_cached: false,
            cache_age_seconds: 0,
            retrieved_at: '2026-12-02T06:00:00Z',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/health')) {
        return new Response(JSON.stringify(MOCK_HEALTH), { status: 200 });
      }
      if (url.includes('/api/diagnostics')) {
        return new Response(JSON.stringify(MOCK_DIAGNOSTICS), { status: 200 });
      }
      if (url.includes('/api/environment/point')) {
        return new Response(
          JSON.stringify({
            ...MOCK_SNAPSHOT,
            selected_coordinates: {
              latitude: 12.9716,
              longitude: 77.5946,
              label: 'MG Road',
              feature_type: 'road',
              road_name: 'MG Road',
            },
            coordinate_notice:
              'Atmospheric data represents Open-Meteo / Copernicus CAMS model grid estimates near 12.9716, 77.5946.',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/environment')) {
        return new Response(JSON.stringify(MOCK_SNAPSHOT), { status: 200 });
      }
      if (url.includes('/api/geocode')) {
        return new Response(
          JSON.stringify({
            query: 'Mumbai',
            count: 1,
            results: [
              {
                id: 1275339,
                name: 'Mumbai',
                admin1: 'Maharashtra',
                country: 'India',
                latitude: 19.076,
                longitude: 72.8777,
                timezone: 'Asia/Kolkata',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/prompts/preview')) {
        return new Response(
          JSON.stringify({
            strategy: 'evidence_grounded',
            prompt_version: 'evidence-grounded-v1.2.0',
            snapshot_id: MOCK_SNAPSHOT.snapshot_id,
            snapshot_timestamp: MOCK_SNAPSHOT.retrieved_at,
            system_prompt: 'System instruction preview',
            user_prompt: 'User prompt preview',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/prompts')) {
        return new Response(
          JSON.stringify({
            prompts: [
              {
                strategy: 'basic',
                label: 'Strategy A — Basic Prompt',
                description: 'Short baseline prompt',
                active_version: 'basic-v1.0.0',
                updated_at: '2026-12-02T06:00:00Z',
                versions: [],
              },
              {
                strategy: 'structured',
                label: 'Strategy B — Structured Context Prompt',
                description: 'Structured context',
                active_version: 'structured-v1.1.0',
                updated_at: '2026-12-02T06:00:00Z',
                versions: [],
              },
              {
                strategy: 'evidence_grounded',
                label: 'Strategy C — Evidence-Grounded Prompt',
                description: 'Grounded JSON prompt',
                active_version: 'evidence-grounded-v1.2.0',
                updated_at: '2026-12-02T06:00:00Z',
                versions: [],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/analyze')) {
        return new Response(JSON.stringify(MOCK_ANALYSIS), { status: 200 });
      }
      if (url.includes('/api/compare')) {
        const cmp: ComparisonResponse = {
          comparison_id: 'cmp_1',
          generated_at: '2026-12-02T06:00:00Z',
          activity: 'commute',
          forecast_window_hours: 12,
          snapshots: [
            MOCK_SNAPSHOT,
            {
              ...MOCK_SNAPSHOT,
              snapshot_id: 'snap_mumbai',
              display_location: 'Mumbai, Maharashtra, India',
              location: {
                ...MOCK_SNAPSHOT.location,
                name: 'Mumbai',
                latitude: 19.076,
                longitude: 72.8777,
              },
            },
          ],
          comparison_notes: ['No overall safety ranking is generated.'],
          ai_comparison: null,
        };
        return new Response(JSON.stringify(cmp), { status: 200 });
      }
      if (url.includes('/api/assistant/chat')) {
        const body = init?.body ? (JSON.parse(String(init.body)) as { message?: string }) : {};
        const q = String(body.message || '').toLowerCase();
        return new Response(
          JSON.stringify({
            intent: q.includes('mumbai') ? 'weather_current' : 'recommendation',
            answer: q.includes('mumbai')
              ? 'Right now in Mumbai, it is 29°C and humid.'
              : 'Before going outside in Bengaluru, bring an umbrella because evening rain probability rises later.',
            why_it_matters: 'Hourly weather outlook shows moisture climbing this evening.',
            recommended_actions: [
              'Carry a compact umbrella before heading out.',
            ],
            limitations_notice:
              'Direct tool-grounded answer built from Open-Meteo and Copernicus CAMS estimates.',
            follow_up_suggestions: ['What about Mumbai?'],
            tools_used: [
              {
                tool_name: q.includes('mumbai') ? 'get_current_weather' : 'get_weather_forecast',
                arguments: {},
                status: 'ok',
                summary: 'Weather checked.',
                source: 'Open-Meteo Weather Forecast API',
                timestamp: '2026-12-02T06:00:00Z',
              },
            ],
            evidence: [
              {
                label: 'Weather outlook',
                value: '25.9°C, rain chance ahead',
                source: 'Open-Meteo Weather Forecast API',
                data_type: 'modelled current conditions',
                timestamp: '2026-12-02T06:00:00Z',
              },
            ],
            resolved_location: q.includes('mumbai')
              ? 'Mumbai, Maharashtra, India'
              : 'Bengaluru, Karnataka, India',
            session_context: {
              last_intent: q.includes('mumbai') ? 'weather_current' : 'recommendation',
              last_location_name: q.includes('mumbai')
                ? 'Mumbai, Maharashtra, India'
                : 'Bengaluru, Karnataka, India',
              last_latitude: q.includes('mumbai') ? 19.076 : 12.9716,
              last_longitude: q.includes('mumbai') ? 72.8777 : 77.5946,
              last_compared_locations: [],
              previous_response_id: null,
            },
            ai_mode: 'tool_grounded_direct',
            ai_configured: false,
            ai_model: null,
            ai_error: null,
            generated_at: '2026-12-02T06:00:00Z',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/evaluation-cases')) {
        return new Response(
          JSON.stringify({
            count: 1,
            cases: [
              {
                case_id: 'eval_01_complete',
                title: 'Complete environmental data',
                category: 'Baseline completeness',
                description: 'All indicators present',
                synthetic_label: 'SYNTHETIC_EVALUATION_FIXTURE',
                expectation: {
                  case_id: 'eval_01_complete',
                  title: 'Complete environmental data',
                  category: 'Baseline completeness',
                  description: 'All indicators present',
                  expected_missing_fields: [],
                  expected_stale_fields: [],
                  expected_invalid_fields: [],
                  expected_abstention_or_caveat: false,
                  forbidden_claims: [],
                  required_disclosures: [],
                  synthetic_label: 'SYNTHETIC_EVALUATION_FIXTURE',
                },
                question: null,
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/evaluations')) {
        return new Response(JSON.stringify({ count: 0, runs: [] }), { status: 200 });
      }
      if (url.includes('/api/evaluate')) {
        const evalRun: EvaluationRunSummary = {
          run_id: 'eval_run_1',
          created_at: '2026-12-02T06:00:00Z',
          execution_mode: 'live_ai',
          ai_provider: 'openai',
          model: null,
          ai_executed: false,
          status: 'provider_unconfigured',
          note: 'OPENAI_API_KEY missing; metrics remain Not evaluated.',
          strategies: ['basic', 'structured', 'evidence_grounded'],
          trials_per_case: 1,
          strategy_metrics: [
            {
              strategy: 'evidence_grounded',
              prompt_version: 'evidence-grounded-v1.2.0',
              total_cases_run: 0,
              attempted_structured_count: 0,
              schema_validity_rate: null,
              evidence_support_score: null,
              unsupported_claim_rate: null,
              missing_data_disclosure_rate: null,
              recommendation_consistency: null,
              median_latency_ms: null,
              failure_rate: null,
              evaluated_label: 'Not evaluated',
            },
          ],
          results: [],
        };
        return new Response(JSON.stringify(evalRun), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    })
  );
}

function renderWithRoute(route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </MemoryRouter>
  );
}

describe('CityShield AI Porcelain x Evergreen x Jade Frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearCsrfToken();
  });

  it('renders the Landing Page with Porcelain editorial hero and CTAs', async () => {
    installMockFetch({ authenticated: false });
    renderWithRoute('/');

    await waitFor(() => {
      expect(
        screen.getByText(/Understand Your City's Environment/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole('link', { name: /Explore City Intelligence/i })
    ).toHaveAttribute('href', '/dashboard');
    expect(
      screen.getByRole('link', { name: /Discover How It Works/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sign In/i })).toHaveAttribute(
      'href',
      '/login'
    );
  });

  it('redirects unauthenticated protected routes to /login and restores access on sign in', async () => {
    installMockFetch({ authenticated: false });
    const user = userEvent.setup();
    renderWithRoute('/dashboard');

    await waitFor(() => {
      expect(screen.getByText(/Sign in to CityShield AI/i)).toBeInTheDocument();
    });

    // Invalid credentials show meaningful auth error
    await user.type(screen.getByLabelText(/Email address/i), 'ananya@bengaluru.edu');
    await user.type(screen.getByLabelText(/^Password$/i), 'WrongPass1');
    await user.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Invalid email address or password/i)
      ).toBeInTheDocument();
    });

    // Valid credentials redirect to preserved destination (/dashboard)
    await user.clear(screen.getByLabelText(/^Password$/i));
    await user.type(screen.getByLabelText(/^Password$/i), 'ValidPass123');
    await user.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText(/Bengaluru, Karnataka, India/i).length
      ).toBeGreaterThan(0);
    });
  });

  it('shows network recovery screen instead of login redirect loop when backend is offline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      })
    );

    renderWithRoute('/dashboard');
    await waitFor(() => {
      expect(
        screen.getByText(/Backend Server Unreachable/i)
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Retry Connection/i })
      ).toBeInTheDocument();
    });
  });

  it('supports user registration with validation and lands on dashboard', async () => {
    installMockFetch({ authenticated: false });
    const user = userEvent.setup();
    renderWithRoute('/register');

    await user.type(screen.getByLabelText(/Full name/i), 'Ananya Sharma');
    await user.type(screen.getByLabelText(/Email address/i), 'ananya@bengaluru.edu');
    await user.type(screen.getByLabelText(/^Password$/i), 'StrongPass9');
    await user.type(screen.getByLabelText(/^Confirm password$/i), 'StrongPass9');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText(/Bengaluru, Karnataka, India/i).length
      ).toBeGreaterThan(0);
    });
  });

  it('renders Dashboard telemetry, diagnostics modal, Unavailable missing values, and runs AI analysis', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/dashboard');

    await waitFor(() => {
      expect(
        screen.getAllByText(/Bengaluru, Karnataka, India/i).length
      ).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
    expect(
      screen.getByText(/NOT physical station readings or India CPCB AQI/i)
    ).toBeInTheDocument();

    // Open live diagnostics modal
    await user.click(screen.getByRole('button', { name: /Inspect Live Diagnostics/i }));
    await waitFor(() => {
      expect(screen.getByText(/System & API Diagnostics/i)).toBeInTheDocument();
      expect(screen.getByText(/48 ms/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Done/i }));

    // Run AI analysis
    await user.click(screen.getByRole('button', { name: /Run AI Analysis/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Deterministic summary: Temperature is 25.9 °C/i)
      ).toBeInTheDocument();
    });
  });

  it('supports location search via geocoding endpoint', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/dashboard');

    await waitFor(() => {
      expect(screen.getAllByText(/Bengaluru/i).length).toBeGreaterThan(0);
    });

    const inputs = screen.getAllByLabelText(/Search city or region/i);
    await user.type(inputs[0], 'Mumbai');
    const searchBtns = screen.getAllByRole('button', { name: /^Search$/i });
    await user.click(searchBtns[0]);

    await waitFor(() => {
      expect(screen.getByText(/Mumbai, Maharashtra, India/i)).toBeInTheDocument();
    });
  });

  it('executes location comparison without creating safety rankings', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/compare');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Run Comparison/i })
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Run Comparison/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/No overall safety ranking is generated/i)
      ).toBeInTheDocument();
      expect(
        screen.getAllByText(/Mumbai, Maharashtra, India/i).length
      ).toBeGreaterThan(0);
    });
  });

  it('handles CityShield Assistant conversational questions, evidence drawer, follow-ups, and copy action', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/analyst');

    await waitFor(() => {
      expect(
        screen.getByText(/Ask CityShield Anything in Plain Language/i)
      ).toBeInTheDocument();
    });

    const input = screen.getByLabelText(/Ask CityShield Assistant/i);
    await user.type(input, 'What should I do before going outside?');
    await user.click(screen.getByRole('button', { name: /Send/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/bring an umbrella because evening rain probability rises later/i)
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /Where did this information come from\?/i })
    );
    expect(screen.getByText(/Open-Meteo Weather Forecast API/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Copy response/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /What about Mumbai\?/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Right now in Mumbai, it is 29°C and humid\./i)
      ).toBeInTheDocument();
    });
  });

  it('defaults Dashboard to Simple View and toggles cleanly to Detailed View with persistence', async () => {
    window.localStorage.removeItem('cityshield_view_mode');
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/dashboard');

    await waitFor(() => {
      expect(screen.getAllByText(/Your City, Right Now/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Air quality:/i)).toBeInTheDocument();
      expect(screen.getByText(/What Should I Do\?/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /View air-quality details/i }));
    expect(screen.getByText(/PM2\.5 fine dust/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Detailed View/i }));
    await waitFor(() => {
      expect(screen.getByText(/Current Meteorological Signals/i)).toBeInTheDocument();
      expect(window.localStorage.getItem('cityshield_view_mode')).toBe('detailed');
    });

    await user.click(screen.getByRole('button', { name: /Simple View/i }));
    expect(window.localStorage.getItem('cityshield_view_mode')).toBe('simple');
  });

  it('runs Prompt Laboratory strategies on frozen snapshot and supports prompt preview', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/prompt-lab');

    await waitFor(() => {
      expect(screen.getAllByText(/snap_test_blr_01/i).length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole('button', { name: /Preview Prompts/i }));
    await waitFor(() => {
      expect(
        screen.getAllByText(/System instruction preview/i).length
      ).toBeGreaterThan(0);
    });

    await user.click(
      screen.getByRole('button', { name: /Run Selected Side by Side/i })
    );
    await waitFor(() => {
      expect(
        screen.getAllByText(/Deterministic summary: Temperature is 25.9 °C/i).length
      ).toBeGreaterThan(0);
    });
  });

  it('displays Evaluation Centre synthetic fixtures and Not evaluated metrics when unconfigured', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/evaluation');

    await waitFor(() => {
      expect(screen.getByText(/Complete environmental data/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Run Evaluation/i }));
    await waitFor(() => {
      expect(screen.getAllByText('Not evaluated').length).toBeGreaterThan(0);
    });
  });

  it('supports mobile drawer navigation and logs out cleanly', async () => {
    installMockFetch({ authenticated: true });
    const user = userEvent.setup();
    renderWithRoute('/dashboard');

    await waitFor(() => {
      expect(screen.getAllByText(/Bengaluru/i).length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole('button', { name: /Open navigation menu/i }));
    expect(
      screen.getByRole('button', { name: /Close navigation menu/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Close navigation menu/i }));

    await user.click(screen.getByRole('button', { name: /Log out/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sign in to CityShield AI/i)).toBeInTheDocument();
    });
  });

  it('renders public About and Methodology route cleanly', async () => {
    installMockFetch({ authenticated: false });
    renderWithRoute('/about');
    await waitFor(() => {
      expect(
        screen.getByText(/Epistemic Clarity & Evidence-Grounded Prompt Engineering/i)
      ).toBeInTheDocument();
    });
  });
});
