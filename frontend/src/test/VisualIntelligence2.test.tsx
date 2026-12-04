import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '@/App';
import { AppProvider } from '@/app/AppContext';
import { AqiGauge } from '@/components/charts/AqiGauge';
import { TrafficSpeedChart } from '@/components/charts/TrafficSpeedChart';
import { WeatherConditionDonut } from '@/components/charts/WeatherConditionDonut';
import type { HourlyForecastPoint, MetricField } from '@/types/environment';
import {
  buildComparablePollutants,
  buildCsvContent,
  buildForecastSeries,
  buildWeatherConditionDistribution,
  classifyWmoCodeCategory,
  evaluateOutdoorPlanner,
  normalizeAqiScale,
  summarizeRainOutlook,
  summarizeTemperatureTrend,
} from '@/utils/chartTransforms';

function makeHourlySeries(count = 24, includeWeatherCodes = true): HourlyForecastPoint[] {
  const base = Date.UTC(2026, 11, 3, 6, 0, 0);
  return Array.from({ length: count }, (_, idx) => ({
    time: new Date(base + idx * 3600_000).toISOString(),
    temperature_2m: idx === 5 ? null : 24 + Math.sin(idx / 3) * 4,
    apparent_temperature: 25 + Math.sin(idx / 3) * 4,
    relative_humidity_2m: 58 + (idx % 6) * 3,
    precipitation: idx >= 10 && idx <= 12 ? 1.4 : 0.0,
    precipitation_probability: idx >= 10 && idx <= 12 ? 75 : 15,
    wind_speed_10m: 10 + (idx % 5),
    weather_code: includeWeatherCodes
      ? idx < 8
        ? 0
        : idx < 12
          ? 61
          : 2
      : null,
    pm2_5: 15 + idx * 0.4,
    pm10: 28 + idx * 0.6,
    european_aqi: 25 + idx,
    us_aqi: 55 + idx,
  }));
}

describe('Visual Intelligence 2.0 — Chart Data Accuracy & Transforms', () => {
  it('slices time windows accurately and keeps missing values as explicit null', () => {
    const hourly = makeHourlySeries(24);
    const sixHour = buildForecastSeries(hourly, 6, 'Asia/Kolkata');
    expect(sixHour).toHaveLength(6);
    expect(sixHour[5].temperature_2m).toBeNull();

    const twelveHour = buildForecastSeries(hourly, 12, 'Asia/Kolkata');
    expect(twelveHour).toHaveLength(12);

    const tempSummary = summarizeTemperatureTrend(twelveHour);
    expect(tempSummary).toBeTruthy();

    const rainSummary = summarizeRainOutlook(twelveHour);
    expect(rainSummary).toMatch(/75%/);
    expect(rainSummary).not.toMatch(/75% of the day/i);
  });

  it('groups WMO weather codes into valid categories and avoids guessing when codes are missing', () => {
    expect(classifyWmoCodeCategory(0)).toBe('Clear or mostly clear');
    expect(classifyWmoCodeCategory(3)).toBe('Cloudy');
    expect(classifyWmoCodeCategory(63)).toBe('Rain');
    expect(classifyWmoCodeCategory(73)).toBe('Snow');
    expect(classifyWmoCodeCategory(95)).toBe('Thunderstorms');
    expect(classifyWmoCodeCategory(null)).toBe('Unavailable');

    const dist = buildWeatherConditionDistribution(makeHourlySeries(18, true), 18);
    expect(dist.hasData).toBe(true);
    expect(dist.validHours).toBe(18);
    expect(dist.missingHours).toBe(0);
    const totalHours = dist.items.reduce((acc, item) => acc + item.hours, 0);
    expect(totalHours).toBe(18);

    const missingDist = buildWeatherConditionDistribution(makeHourlySeries(12, false), 12);
    expect(missingDist.hasData).toBe(false);
    expect(missingDist.items).toHaveLength(0);
    expect(missingDist.missingHours).toBe(12);
  });

  it('keeps US EPA AQI (0-500) and European EEA AQI strictly separate', () => {
    const us = normalizeAqiScale('us_aqi', 68);
    expect(us.maxScale).toBe(500);
    expect(us.category).toBe('Moderate');
    expect(us.standardLabel).toMatch(/US EPA/i);

    const eu = normalizeAqiScale('european_aqi', 68);
    expect(eu.maxScale).toBe(120);
    expect(eu.category).toBe('Poor');
    expect(eu.standardLabel).toMatch(/European AQI/i);

    const missing = normalizeAqiScale('us_aqi', null);
    expect(missing.category).toBe('Unavailable');
    expect(missing.value).toBeNull();
  });

  it('filters comparable pollutants strictly by valid numeric µg/m³ unit', () => {
    const fields: Record<string, MetricField> = {
      pm2_5: {
        key: 'pm2_5',
        label: 'PM2.5',
        value: 16.2,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-03T05:00:00Z',
        source: 'CAMS',
        status: 'valid',
      },
      pm10: {
        key: 'pm10',
        label: 'PM10',
        value: 31.4,
        unit: 'µg/m³',
        data_type: 'modelled_current',
        timestamp: '2026-12-03T05:00:00Z',
        source: 'CAMS',
        status: 'valid',
      },
      ozone: {
        key: 'ozone',
        label: 'O3',
        value: 12.1,
        unit: 'ppm', // incompatible unit should be excluded from µg/m³ bars
        data_type: 'modelled_current',
        timestamp: '2026-12-03T05:00:00Z',
        source: 'CAMS',
        status: 'valid',
      },
      nitrogen_dioxide: {
        key: 'nitrogen_dioxide',
        label: 'NO2',
        value: null,
        unit: 'µg/m³',
        data_type: 'unavailable',
        timestamp: null,
        source: 'CAMS',
        status: 'missing',
      },
    };

    const { items } = buildComparablePollutants(fields, false);
    expect(items.map((i) => i.key)).toEqual(['pm2_5', 'pm10']);
  });

  it('formats CSV export cleanly with units, headers, and escaped cells', () => {
    const csv = buildCsvContent(
      ['Time', 'Temperature (°C)', 'Note'],
      [['06:00', 25.4, 'Cloudy, "mild"']]
    );
    expect(csv).toContain('Time,Temperature (°C),Note');
    expect(csv).toContain('06:00,25.4,"Cloudy, ""mild"""');
  });

  it('evaluates outdoor planner hours deterministically without fabricating missing slots', () => {
    const hourly = makeHourlySeries(8, true);
    hourly[2] = {
      time: hourly[2].time,
      temperature_2m: null,
      apparent_temperature: null,
      relative_humidity_2m: null,
      precipitation: null,
      precipitation_probability: null,
      wind_speed_10m: null,
      weather_code: null,
      pm2_5: null,
      pm10: null,
      european_aqi: null,
      us_aqi: null,
    };
    const plan = evaluateOutdoorPlanner(hourly, 8, 'cycling', 'Asia/Kolkata');
    expect(plan.slots[2].status).toBe('Incomplete data');
  });
});

describe('Visual Intelligence 2.0 — Component & UI Integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('allows switching AQI gauge between US AQI and European AQI without mixing tiers', async () => {
    const user = userEvent.setup();
    render(
      <AqiGauge
        usAqiField={{
          key: 'us_aqi',
          label: 'US AQI',
          value: 68,
          unit: 'USAQI',
          data_type: 'modelled_current',
          timestamp: '2026-12-03T05:00:00Z',
          source: 'CAMS',
          status: 'valid',
        }}
        euAqiField={{
          key: 'european_aqi',
          label: 'EAQI',
          value: 68,
          unit: 'EAQI',
          data_type: 'modelled_current',
          timestamp: '2026-12-03T05:00:00Z',
          source: 'CAMS',
          status: 'valid',
        }}
      />
    );

    expect(screen.getAllByText('Moderate').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'EU AQI' }));
    expect(screen.getAllByText('Poor').length).toBeGreaterThan(0);
  });

  it('renders honest empty state for WeatherConditionDonut when weather codes are missing', () => {
    render(
      <WeatherConditionDonut hourly={makeHourlySeries(12, false)} windowHours={12} />
    );
    expect(
      screen.getByText(/Weather-code breakdown unavailable/i)
    ).toBeInTheDocument();
  });

  it('renders plain-English speed comparison on live TrafficSpeedChart and honest empty state when unconfigured', () => {
    const { rerender } = render(
      <TrafficSpeedChart
        segment={null}
        incidents={null}
        trafficHealth={{
          configured: false,
          status: 'unconfigured',
          provider: 'TomTom Orbis',
          message: 'Unconfigured',
          checked_at: '2026-12-03T05:00:00Z',
        }}
      />
    );
    expect(screen.getAllByText('Road information unavailable').length).toBeGreaterThan(0);

    rerender(
      <TrafficSpeedChart
        segment={{
          configured: true,
          available: true,
          matched_road: true,
          status: 'ok',
          message: 'ok',
          provider: 'TomTom Orbis',
          coordinates: { latitude: 12.97, longitude: 77.59 },
          nearest_road_name: 'Kasturba Road',
          road_category: 'FRC2',
          current_speed_kmh: 22,
          free_flow_speed_kmh: 45,
          relative_speed: 0.49,
          current_travel_time_s: 100,
          free_flow_travel_time_s: 49,
          confidence: 0.9,
          road_closure: false,
          condition_label: 'Slower Traffic',
          simple_condition_label: 'Slowing down',
          condition_basis: 'CityShield-derived',
          is_cached: false,
          cache_age_seconds: 0,
          retrieved_at: '2026-12-03T05:00:00Z',
        }}
        incidents={{
          configured: true,
          available: true,
          status: 'ok',
          message: 'ok',
          provider: 'TomTom Orbis',
          coordinates: { latitude: 12.97, longitude: 77.59 },
          count: 0,
          incidents: [],
          is_cached: false,
          cache_age_seconds: 0,
          retrieved_at: '2026-12-03T05:00:00Z',
        }}
        trafficHealth={{
          configured: true,
          status: 'available',
          provider: 'TomTom Orbis',
          message: 'ok',
          checked_at: '2026-12-03T05:00:00Z',
        }}
      />
    );
    expect(
      screen.getByText(
        /Vehicles are currently moving at 22 km\/h compared with their usual free-flow speed of 45 km\/h\./i
      )
    ).toBeInTheDocument();
  });

  it('renders accessible table toggle and Simple View visual charts cleanly', async () => {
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
                full_name: 'Citizen QA',
                email: 'qa@city.ai',
                created_at: '2026-12-03T05:00:00Z',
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
              timestamp: '2026-12-03T05:00:00Z',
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
              provider: 'TomTom Orbis',
              message: 'Unconfigured',
              checked_at: '2026-12-03T05:00:00Z',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/environment')) {
          return new Response(
            JSON.stringify({
              snapshot_id: 'snap_vi2',
              location: {
                id: 1277333,
                name: 'Bengaluru',
                admin1: 'Karnataka',
                country: 'India',
                latitude: 12.9716,
                longitude: 77.5946,
                timezone: 'Asia/Kolkata',
                elevation: 920,
              },
              display_location: 'Bengaluru, Karnataka, India',
              retrieved_at: '2026-12-03T05:00:00Z',
              is_cached: false,
              stale_fallback_used: false,
              weather_current: {
                temperature_2m: {
                  key: 'temperature_2m',
                  label: 'Air Temperature',
                  value: 26.5,
                  unit: '°C',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
                apparent_temperature: {
                  key: 'apparent_temperature',
                  label: 'Apparent Temperature',
                  value: 27.1,
                  unit: '°C',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
                relative_humidity_2m: {
                  key: 'relative_humidity_2m',
                  label: 'Relative Humidity',
                  value: 64,
                  unit: '%',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
                precipitation: {
                  key: 'precipitation',
                  label: 'Precipitation',
                  value: 0,
                  unit: 'mm',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
                wind_speed_10m: {
                  key: 'wind_speed_10m',
                  label: 'Wind Speed',
                  value: 14,
                  unit: 'km/h',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
                wind_direction_10m: {
                  key: 'wind_direction_10m',
                  label: 'Wind Direction',
                  value: 180,
                  unit: '°',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
                weather_description: {
                  key: 'weather_description',
                  label: 'Condition',
                  value: 'Mainly clear',
                  unit: '',
                  data_type: 'derived',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'Open-Meteo',
                  status: 'valid',
                },
              },
              air_quality_current: {
                us_aqi: {
                  key: 'us_aqi',
                  label: 'US AQI',
                  value: 58,
                  unit: 'USAQI',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'CAMS',
                  status: 'valid',
                },
                european_aqi: {
                  key: 'european_aqi',
                  label: 'EU AQI',
                  value: 29,
                  unit: 'EAQI',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'CAMS',
                  status: 'valid',
                },
                pm2_5: {
                  key: 'pm2_5',
                  label: 'PM2.5',
                  value: 14.5,
                  unit: 'µg/m³',
                  data_type: 'modelled_current',
                  timestamp: '2026-12-03T05:00:00Z',
                  source: 'CAMS',
                  status: 'valid',
                },
              },
              hourly_forecast: makeHourlySeries(12, true),
              hourly_units: { temperature_2m: '°C', precipitation: 'mm', wind_speed_10m: 'km/h', pm2_5: 'µg/m³' },
              sources: {
                weather: {
                  source_name: 'Open-Meteo',
                  endpoint: 'https://api.open-meteo.com',
                  available: true,
                  retrieved_at: '2026-12-03T05:00:00Z',
                  data_timestamp: '2026-12-03T05:00:00Z',
                  is_cached: false,
                  cache_age_seconds: 0,
                  data_type: 'modelled_current',
                  error_message: null,
                },
                air_quality: {
                  source_name: 'CAMS',
                  endpoint: 'https://air-quality-api.open-meteo.com',
                  available: true,
                  retrieved_at: '2026-12-03T05:00:00Z',
                  data_timestamp: '2026-12-03T05:00:00Z',
                  is_cached: false,
                  cache_age_seconds: 0,
                  data_type: 'modelled_current',
                  error_message: null,
                },
              },
              data_quality: {
                overall_status: 'valid',
                missing_fields: [],
                stale_fields: [],
                invalid_fields: [],
                unit_warnings: [],
                freshness_status: 'fresh',
                notes: [],
              },
              deterministic_rules: [],
              limitations: [],
              official_warning_status: 'No civil alert feed integrated.',
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Your City's Daily Briefing/i)).toBeInTheDocument();
      expect(screen.getByText(/How the Temperature Changes/i)).toBeInTheDocument();
      expect(screen.getByText(/When Could It Rain\?/i)).toBeInTheDocument();
      expect(screen.getByText(/How Clean Is the Air\?/i)).toBeInTheDocument();
      expect(screen.getByText(/What Weather Is Expected\?/i)).toBeInTheDocument();
      expect(screen.getByText(/Best Time to Step Outside/i)).toBeInTheDocument();
    });

    const tableButtons = screen.getAllByRole('button', { name: /^Table$/i });
    await user.click(tableButtons[0]);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});
