import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '@/App';
import { AppProvider } from '@/app/AppContext';
import type { SelectedMapFeatureMeta } from '@/types/environment';

// Capture onInspectCoordinate passed by DashboardPage into LocationMap
let capturedInspect:
  | ((
      coords: { latitude: number; longitude: number },
      meta: SelectedMapFeatureMeta
    ) => void)
  | undefined;

vi.mock('@/components/maps/LocationMap', () => ({
  LocationMap: ({
    markers,
    onInspectCoordinate,
  }: {
    markers: Array<{ location: { name: string } }>;
    onInspectCoordinate?: (
      coords: { latitude: number; longitude: number },
      meta: SelectedMapFeatureMeta
    ) => void;
  }) => {
    capturedInspect = onInspectCoordinate;
    return (
      <div data-testid="mock-inspect-map">
        Markers: {markers.map((m) => m.location.name).join(', ')}
        <button
          type="button"
          onClick={() =>
            onInspectCoordinate?.(
              { latitude: 12.9752, longitude: 77.6066 },
              {
                featureKind: 'road',
                label: 'MG Road',
                roadName: 'MG Road',
                roadCategory: 'primary',
                buildingHeightM: null,
                buildingMinHeightM: null,
                sourceLayer: 'transportation',
              }
            )
          }
        >
          Simulate Road Click
        </button>
        <button
          type="button"
          onClick={() =>
            onInspectCoordinate?.(
              { latitude: 12.9765, longitude: 77.5929 },
              {
                featureKind: 'park',
                label: 'Cubbon Park',
                roadName: null,
                roadCategory: null,
                buildingHeightM: null,
                buildingMinHeightM: null,
                sourceLayer: 'park',
              }
            )
          }
        >
          Simulate Park Click
        </button>
      </div>
    );
  },
}));

function makeBaseSnapshot(lat = 12.9716, lon = 77.5946, temp = 25.4) {
  return {
    snapshot_id: `snap_${lat.toFixed(4)}`,
    location: {
      id: 1277333,
      name: 'Bengaluru',
      admin1: 'Karnataka',
      country: 'India',
      country_code: 'IN',
      latitude: lat,
      longitude: lon,
      timezone: 'Asia/Kolkata',
      elevation: 920,
    },
    display_location: 'Bengaluru, Karnataka, India',
    retrieved_at: '2026-12-02T08:00:00Z',
    is_cached: false,
    cache_expires_at: '2026-12-02T08:05:00Z',
    stale_fallback_used: false,
    weather_current: {
      temperature_2m: {
        key: 'temperature_2m',
        label: 'Air Temperature',
        value: temp,
        unit: '°C',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      apparent_temperature: {
        key: 'apparent_temperature',
        label: 'Apparent Temperature',
        value: temp + 1,
        unit: '°C',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      precipitation: {
        key: 'precipitation',
        label: 'Precipitation',
        value: 0,
        unit: 'mm',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      relative_humidity_2m: {
        key: 'relative_humidity_2m',
        label: 'Relative Humidity',
        value: 62,
        unit: '%',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      wind_speed_10m: {
        key: 'wind_speed_10m',
        label: 'Wind Speed (10m)',
        value: 12.2,
        unit: 'km/h',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      wind_direction_10m: {
        key: 'wind_direction_10m',
        label: 'Wind Direction (10m)',
        value: 210,
        unit: '°',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      cloud_cover: {
        key: 'cloud_cover',
        label: 'Cloud Cover',
        value: 40,
        unit: '%',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      weather_code: {
        key: 'weather_code',
        label: 'WMO Code',
        value: 2,
        unit: '',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
      weather_description: {
        key: 'weather_description',
        label: 'Condition',
        value: 'Partly Cloudy',
        unit: '',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Open-Meteo Weather Forecast API',
        status: 'valid',
      },
    },
    air_quality_current: {
      pm2_5: {
        key: 'pm2_5',
        label: 'PM2.5',
        value: 14.2,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      pm10: {
        key: 'pm10',
        label: 'PM10',
        value: 24.5,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      us_aqi: {
        key: 'us_aqi',
        label: 'US AQI',
        value: 52,
        unit: 'AQI',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      european_aqi: {
        key: 'european_aqi',
        label: 'European AQI',
        value: 28,
        unit: 'EAQI',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      nitrogen_dioxide: {
        key: 'nitrogen_dioxide',
        label: 'NO2',
        value: 18,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      ozone: {
        key: 'ozone',
        label: 'O3',
        value: 41,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      sulphur_dioxide: {
        key: 'sulphur_dioxide',
        label: 'SO2',
        value: 6.1,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
      carbon_monoxide: {
        key: 'carbon_monoxide',
        label: 'CO',
        value: 220,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-02T08:00:00Z',
        source: 'Copernicus CAMS',
        status: 'valid',
      },
    },
    hourly_forecast: [
      {
        time: '2026-12-02T09:00:00Z',
        temperature_2m: temp,
        apparent_temperature: temp + 1,
        precipitation: 0,
        precipitation_probability: 15,
        relative_humidity_2m: 60,
        wind_speed_10m: 12,
        pm2_5: 14,
        pm10: 24,
        european_aqi: 28,
      },
    ],
    hourly_units: { precipitation_probability: '%' },
    sources: {
      weather: {
        source_name: 'Open-Meteo Weather Forecast API',
        endpoint: 'https://api.open-meteo.com/v1/forecast',
        data_type: 'modelled_current',
        available: true,
        is_cached: false,
        retrieved_at: '2026-12-02T08:00:00Z',
        cache_age_seconds: 0,
      },
      air_quality: {
        source_name: 'Open-Meteo Air Quality API',
        endpoint: 'https://air-quality-api.open-meteo.com/v1/air-quality',
        data_type: 'modelled_current',
        available: true,
        is_cached: false,
        retrieved_at: '2026-12-02T08:00:00Z',
        cache_age_seconds: 0,
      },
    },
    data_quality: {
      overall_status: 'valid',
      missing_fields: [],
      stale_fields: [],
      invalid_fields: [],
      unit_warnings: [],
    },
    deterministic_rules: [],
    limitations: [],
    official_warning_status: 'Unavailable',
  };
}

describe('Click-to-Inspect AREA INTELLIGENCE & TomTom Traffic Integration', () => {
  beforeEach(() => {
    capturedInspect = undefined;
  });

  it('renders live TomTom segment + incidents on road click and honest non-road message on park click', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/me')) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              user: {
                user_id: 'u1',
                full_name: 'Vikash Kumar',
                email: 'vikash@cityshield.ai',
                created_at: '2026-12-02T08:00:00Z',
              },
              csrf_token: 'tok',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'CityShield AI API',
              timestamp: '2026-12-02T08:00:00Z',
              database: { status: 'connected', engine: 'sqlite' },
              services: { weather: 'available', air_quality: 'available', ai_provider: 'unconfigured', traffic: 'available' },
              ai: { configured: false, provider: 'openai', model: null },
              traffic: {
                configured: true,
                status: 'available',
                provider: 'TomTom Orbis Maps Traffic',
                message: 'Configured and reachable.',
                checked_at: '2026-12-02T08:00:00Z',
              },
              external_services: {},
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/traffic/health')) {
          return new Response(
            JSON.stringify({
              configured: true,
              status: 'available',
              provider: 'TomTom Orbis Maps Traffic',
              message: 'TomTom Orbis Traffic API reachable.',
              checked_at: '2026-12-02T08:00:00Z',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/environment/point')) {
          const isPark = url.includes('12.9765');
          return new Response(
            JSON.stringify({
              ...makeBaseSnapshot(isPark ? 12.9765 : 12.9752, isPark ? 77.5929 : 77.6066, isPark ? 24.8 : 27.1),
              selected_coordinates: {
                latitude: isPark ? 12.9765 : 12.9752,
                longitude: isPark ? 77.5929 : 77.6066,
                label: isPark ? 'Cubbon Park' : 'MG Road',
                feature_type: isPark ? 'park' : 'road',
                road_name: isPark ? null : 'MG Road',
              },
              coordinate_notice: 'Model grid estimate for inspected coordinate.',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/environment')) {
          return new Response(JSON.stringify(makeBaseSnapshot()), { status: 200 });
        }
        if (url.includes('/api/traffic/segment')) {
          const isPark = url.includes('12.9765');
          if (isPark) {
            return new Response(
              JSON.stringify({
                configured: true,
                available: true,
                matched_road: false,
                status: 'no_road_segment',
                message: 'No supported road traffic segment found at this location.',
                provider: 'TomTom Orbis Maps Traffic',
                coordinates: { latitude: 12.9765, longitude: 77.5929 },
                condition_label: 'Unknown',
                is_cached: false,
                cache_age_seconds: 0,
                retrieved_at: '2026-12-02T08:00:00Z',
              }),
              { status: 200 }
            );
          }
          return new Response(
            JSON.stringify({
              configured: true,
              available: true,
              matched_road: true,
              status: 'ok',
              message: 'Live road traffic segment retrieved from TomTom Orbis.',
              provider: 'TomTom Orbis Maps Traffic',
              coordinates: { latitude: 12.9752, longitude: 77.6066 },
              nearest_road_name: 'MG Road',
              road_category: 'primary',
              current_speed_kmh: 22,
              free_flow_speed_kmh: 45,
              relative_speed: 0.49,
              current_travel_time_s: 120,
              free_flow_travel_time_s: 60,
              confidence: 0.94,
              road_closure: false,
              condition_label: 'Moderate Flow (CityShield-derived)',
              condition_basis: 'Derived from raw TomTom relative_speed=0.49',
              is_cached: false,
              cache_age_seconds: 0,
              retrieved_at: '2026-12-02T08:00:00Z',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/traffic/incidents')) {
          return new Response(
            JSON.stringify({
              configured: true,
              available: true,
              status: 'ok',
              message: 'Incident details retrieved.',
              provider: 'TomTom Orbis Maps Traffic',
              coordinates: { latitude: 12.9752, longitude: 77.6066 },
              count: 1,
              incidents: [
                {
                  incident_id: 'inc_mg_1',
                  delay_magnitude: 'MODERATE',
                  delay_code: 2,
                  description: 'Lane restriction near Trinity Metro Junction',
                  road_numbers: ['MG Rd'],
                  from_location: 'Trinity',
                  to_location: 'Anil Kumble Circle',
                  start_time: null,
                  end_time: null,
                  coordinates: [],
                  geometry_type: 'LineString',
                },
              ],
              is_cached: false,
              cache_age_seconds: 0,
              retrieved_at: '2026-12-02T08:00:00Z',
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Simulate Road Click')).toBeInTheDocument();
    });

    await user.click(screen.getByText('Simulate Road Click'));

    await waitFor(() => {
      expect(screen.getByText('AREA INTELLIGENCE')).toBeInTheDocument();
      expect(screen.getAllByText('MG Road').length).toBeGreaterThan(0);
      expect(screen.getByText('22 km/h')).toBeInTheDocument();
      expect(screen.getByText('45 km/h')).toBeInTheDocument();
      expect(screen.getByText('0.49')).toBeInTheDocument();
      expect(screen.getByText(/Moderate Flow \(CityShield-derived\)/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Lane restriction near Trinity Metro Junction/i)
      ).toBeInTheDocument();
      expect(screen.getByText('Inspected Coordinates (1)')).toBeInTheDocument();
    });

    // Click park coordinate with no road traffic match
    await user.click(screen.getByText('Simulate Park Click'));

    await waitFor(() => {
      expect(screen.getAllByText('Cubbon Park').length).toBeGreaterThan(0);
      expect(
        screen.getAllByText(
          /No supported road traffic segment found at this location\./i
        ).length
      ).toBeGreaterThan(0);
      expect(screen.getByText('Inspected Coordinates (2)')).toBeInTheDocument();
    });
  });

  it('cancels stale rapid-click requests cleanly via AbortSignal and avoids overwriting newest point', async () => {
    const seenSignals: Array<{ url: string; signal?: AbortSignal }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.signal) {
          seenSignals.push({ url, signal: init.signal });
        }
        if (url.includes('/api/auth/me')) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              user: { user_id: 'u1', full_name: 'QA User', email: 'qa@city.ai', created_at: '2026-12-02T08:00:00Z' },
              csrf_token: 'tok',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              service: 'CityShield AI API',
              timestamp: '2026-12-02T08:00:00Z',
              database: { status: 'connected', engine: 'sqlite' },
              services: { weather: 'available', air_quality: 'available', ai_provider: 'unconfigured' },
              ai: { configured: false, provider: 'openai', model: null },
              external_services: {},
            }),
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
              checked_at: '2026-12-02T08:00:00Z',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/environment/point')) {
          if (url.includes('12.9001')) {
            // Simulate slow first coordinate request aborted before completion
            await new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
              });
            });
          }
          return new Response(
            JSON.stringify({
              ...makeBaseSnapshot(12.9999, 77.6111, 29.4),
              selected_coordinates: {
                latitude: 12.9999,
                longitude: 77.6111,
                label: 'Indiranagar 100ft Rd',
                feature_type: 'road',
                road_name: '100ft Road',
              },
              coordinate_notice: 'Grid estimate.',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/environment')) {
          return new Response(JSON.stringify(makeBaseSnapshot()), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            configured: false,
            available: false,
            matched_road: false,
            status: 'provider_unconfigured',
            message: 'Traffic provider configuration required.',
            provider: 'TomTom Orbis Maps Traffic',
            coordinates: { latitude: 12.9999, longitude: 77.6111 },
            condition_label: 'Unknown',
            count: 0,
            incidents: [],
            is_cached: false,
            cache_age_seconds: 0,
            retrieved_at: '2026-12-02T08:00:00Z',
          }),
          { status: 200 }
        );
      })
    );

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mock-inspect-map')).toBeInTheDocument();
      expect(capturedInspect).toBeDefined();
    });

    await act(async () => {
      void capturedInspect?.(
        { latitude: 12.9001, longitude: 77.5101 },
        {
          featureKind: 'open_area',
          label: 'Slow First Coordinate',
          roadName: null,
          roadCategory: null,
          buildingHeightM: null,
          buildingMinHeightM: null,
          sourceLayer: null,
        }
      );
      void capturedInspect?.(
        { latitude: 12.9999, longitude: 77.6111 },
        {
          featureKind: 'road',
          label: 'Indiranagar 100ft Rd',
          roadName: '100ft Road',
          roadCategory: 'secondary',
          buildingHeightM: null,
          buildingMinHeightM: null,
          sourceLayer: 'transportation',
        }
      );
    });

    await waitFor(() => {
      expect(
        screen.getAllByText('Indiranagar 100ft Rd').length
      ).toBeGreaterThan(0);
      expect(screen.getByText('29.4 °C')).toBeInTheDocument();
      expect(
        screen.getAllByText(/Traffic provider configuration required\./i).length
      ).toBeGreaterThan(0);
    });

    const abortedPointSignal = seenSignals.find((s) =>
      s.url.includes('/api/environment/point?latitude=12.9001')
    )?.signal;
    expect(abortedPointSignal?.aborted).toBe(true);
    expect(screen.queryByText('Slow First Coordinate')).not.toBeInTheDocument();
  });
});
