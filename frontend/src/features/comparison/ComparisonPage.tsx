import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Car,
  GitCompareArrows,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { ErrorBanner, LoadingSkeleton } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { LocationSearch } from '@/components/forms/LocationSelector';
import { LocationMap } from '@/components/maps/LocationMap';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError, apiClient } from '@/services/apiClient';
import type {
  ComparisonResponse,
  LocationCandidate,
  TrafficSegmentResponse,
} from '@/types/environment';
import type { AqiStandard } from '@/utils/chartTransforms';
import {
  DEFAULT_BENGALURU,
  describeAirQualitySimple,
  describeTrafficSimple,
  formatHourLabel,
  formatLocationLabel,
  formatMetricValue,
  formatTimestamp,
} from '@/utils/formatters';

const DEFAULT_MUMBAI: LocationCandidate = {
  id: 1275339,
  name: 'Mumbai',
  admin1: 'Maharashtra',
  country: 'India',
  country_code: 'IN',
  latitude: 19.076,
  longitude: 72.8777,
  timezone: 'Asia/Kolkata',
};

const DEFAULT_DELHI: LocationCandidate = {
  id: 1273294,
  name: 'Delhi',
  admin1: 'Delhi',
  country: 'India',
  country_code: 'IN',
  latitude: 28.6139,
  longitude: 77.209,
  timezone: 'Asia/Kolkata',
};

const LINE_COLORS = ['#183A34', '#16806A', '#E27B5B'];
const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#DFE8DF',
  borderRadius: '12px',
  fontSize: '12px',
  color: '#263531',
  boxShadow: '0 10px 25px -10px rgba(24, 58, 52, 0.2)',
};

export function ComparisonPage() {
  const {
    activity,
    forecastWindowHours,
    notify,
    comparisonPrefill,
    setComparisonPrefill,
    selectionHistory,
    trafficHealth,
    viewMode,
  } = useAppContext();

  const [locations, setLocations] = useState<LocationCandidate[]>(() =>
    comparisonPrefill && comparisonPrefill.length >= 2
      ? comparisonPrefill.slice(0, 3)
      : [DEFAULT_BENGALURU, DEFAULT_MUMBAI]
  );
  const [includeAi, setIncludeAi] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<ComparisonResponse | null>(null);
  const [trafficByIdx, setTrafficByIdx] = useState<
    Record<number, TrafficSegmentResponse | null>
  >({});
  const [aqiStandard, setAqiStandard] = useState<AqiStandard>('us_aqi');

  const handleUpdateSlot = (index: number, loc: LocationCandidate) => {
    setLocations((prev) => prev.map((item, i) => (i === index ? loc : item)));
  };

  const handleAddThird = () => {
    if (locations.length >= 3) return;
    setLocations((prev) => [...prev, DEFAULT_DELHI]);
  };

  const handleRemoveSlot = (index: number) => {
    if (locations.length <= 2) return;
    setLocations((prev) => prev.filter((_, i) => i !== index));
  };

  const handleLoadInspectedPoints = () => {
    if (selectionHistory.length === 0) return;
    const mapped = selectionHistory.slice(0, 3).map(
      (item): LocationCandidate => ({
        name: item.label,
        admin1: item.snapshot?.location?.admin1,
        country: item.snapshot?.location?.country ?? DEFAULT_BENGALURU.country,
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.snapshot?.location?.timezone,
        elevation: item.snapshot?.location?.elevation ?? null,
      })
    );
    const next = mapped.length === 1 ? [DEFAULT_BENGALURU, mapped[0]] : mapped;
    setLocations(next);
    setComparisonPrefill(null);
  };

  const runComparison = async () => {
    setLoading(true);
    setError(null);
    setTrafficByIdx({});
    try {
      const [compResp, trafficResults] = await Promise.all([
        apiClient.compareLocations({
          locations,
          activity,
          forecast_window_hours: forecastWindowHours,
          include_ai: includeAi,
          strategy: 'evidence_grounded',
        }),
        Promise.allSettled(
          locations.map((loc) =>
            apiClient.fetchTrafficSegment({
              latitude: loc.latitude,
              longitude: loc.longitude,
              zoom: 15,
            })
          )
        ),
      ]);

      const nextTraffic: Record<number, TrafficSegmentResponse | null> = {};
      trafficResults.forEach((res, idx) => {
        nextTraffic[idx] = res.status === 'fulfilled' ? res.value : null;
      });
      setTrafficByIdx(nextTraffic);
      setComparison(compResp);
      setComparisonPrefill(null);
      notify({
        type: 'success',
        title: 'Location comparison updated',
        description: `Compared ${compResp.snapshots.length} areas over ${compResp.forecast_window_hours}h window.`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to run location comparison.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const overlayData = useMemo(() => {
    if (!comparison || comparison.snapshots.length === 0) return [];
    const baseHours = comparison.snapshots[0].hourly_forecast.slice(
      0,
      comparison.forecast_window_hours
    );
    return baseHours.map((pt, idx) => {
      const row: Record<string, string | number | null> = {
        hour: formatHourLabel(pt.time),
      };
      comparison.snapshots.forEach((snap, sIdx) => {
        const point = snap.hourly_forecast[idx];
        row[`temp_${sIdx}`] = point?.temperature_2m ?? null;
        row[`pm25_${sIdx}`] = point?.pm2_5 ?? null;
      });
      return row;
    });
  }, [comparison]);

  const groupedBarData = useMemo(() => {
    if (!comparison) return [];
    return comparison.snapshots.map((snap) => {
      const wc = snap.weather_current;
      const aq = snap.air_quality_current;
      const fcSlice = snap.hourly_forecast.slice(0, comparison.forecast_window_hours);
      const probs = fcSlice
        .map((p) => p.precipitation_probability)
        .filter((v): v is number => typeof v === 'number');
      const rains = fcSlice
        .map((p) => p.precipitation)
        .filter((v): v is number => typeof v === 'number');
      return {
        city: snap.location.name,
        temperature:
          typeof wc.temperature_2m?.value === 'number' ? wc.temperature_2m.value : null,
        feelsLike:
          typeof wc.apparent_temperature?.value === 'number'
            ? wc.apparent_temperature.value
            : null,
        pm25: typeof aq.pm2_5?.value === 'number' ? aq.pm2_5.value : null,
        pm10: typeof aq.pm10?.value === 'number' ? aq.pm10.value : null,
        usAqi: typeof aq.us_aqi?.value === 'number' ? aq.us_aqi.value : null,
        euAqi:
          typeof aq.european_aqi?.value === 'number' ? aq.european_aqi.value : null,
        peakRainProb: probs.length > 0 ? Math.max(...probs) : null,
        peakRainMm: rains.length > 0 ? Number(Math.max(...rains).toFixed(2)) : null,
      };
    });
  }, [comparison]);

  const factualDifferences = useMemo(() => {
    if (!comparison || groupedBarData.length < 2) return [];
    const facts: string[] = [];
    const validTemps = groupedBarData.filter(
      (d): d is typeof d & { temperature: number } => d.temperature !== null
    );
    if (validTemps.length >= 2) {
      const coolest = validTemps.reduce((a, b) =>
        a.temperature <= b.temperature ? a : b
      );
      const warmest = validTemps.reduce((a, b) =>
        a.temperature >= b.temperature ? a : b
      );
      const diff = Number((warmest.temperature - coolest.temperature).toFixed(1));
      if (diff >= 0.3 && coolest.city !== warmest.city) {
        facts.push(
          `${coolest.city} is currently ${diff}°C cooler than ${warmest.city} (${coolest.temperature.toFixed(1)}°C vs ${warmest.temperature.toFixed(1)}°C).`
        );
      }
    }
    const validPm = groupedBarData.filter(
      (d): d is typeof d & { pm25: number } => d.pm25 !== null
    );
    if (validPm.length >= 2) {
      const lowest = validPm.reduce((a, b) => (a.pm25 <= b.pm25 ? a : b));
      const highest = validPm.reduce((a, b) => (a.pm25 >= b.pm25 ? a : b));
      if (lowest.city !== highest.city) {
        facts.push(
          `${highest.city} shows higher modelled fine particulate levels (PM2.5) than ${lowest.city} (${highest.pm25.toFixed(1)} vs ${lowest.pm25.toFixed(1)} µg/m³).`
        );
      }
    }
    return facts;
  }, [comparison, groupedBarData]);

  return (
    <PageTransition className="space-y-6">
      <section className="rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-[#DFE8DF] pb-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <StatusPill tone="evergreen">Side-by-Side Observatory</StatusPill>
              {trafficHealth?.configured && (
                <StatusPill tone="jade">Traffic Segments Included</StatusPill>
              )}
            </div>
            <h2 className="mt-2 font-display text-lg font-bold text-[#183A34]">
              Select 2 or 3 Cities or Inspected Areas to Compare
            </h2>
            <p className="text-xs text-[#52645D]">
              Retrieves aligned metric snapshots across identical forecast horizons and coordinate traffic segments without artificial composite scores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectionHistory.length > 0 && (
              <button
                type="button"
                onClick={handleLoadInspectedPoints}
                className="cs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                <MapPin className="h-3.5 w-3.5 text-[#16806A]" />
                Load Map Selections ({selectionHistory.length})
              </button>
            )}
            {locations.length < 3 && (
              <button
                type="button"
                onClick={handleAddThird}
                className="cs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5 text-[#16806A]" />
                Add 3rd Location
              </button>
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#DFE8DF] bg-[#FAF9F5] px-3 py-2 text-xs text-[#263531]">
              <input
                type="checkbox"
                checked={includeAi}
                onChange={(e) => setIncludeAi(e.target.checked)}
                className="accent-[#16806A]"
              />
              <span>Include AI Comparative Explanation</span>
            </label>
            <button
              type="button"
              onClick={() => void runComparison()}
              disabled={loading}
              className="cs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              {loading ? 'Comparing...' : 'Run Comparison'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {locations.map((loc, idx) => (
            <div
              key={`${idx}-${loc.name}-${loc.latitude.toFixed(3)}`}
              className="rounded-xl border border-[#DFE8DF] bg-[#FAF9F5] p-4"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#183A34]">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: LINE_COLORS[idx] }}
                  />
                  Location {idx + 1}: {formatLocationLabel(loc)}
                </span>
                {locations.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(idx)}
                    aria-label={`Remove location ${idx + 1}`}
                    className="rounded p-1 text-[#8FA299] hover:bg-[#EAEFE9] hover:text-[#B42336]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mb-2 font-mono text-[10.5px] tabular-nums text-[#52645D]">
                {loc.latitude.toFixed(4)}°, {loc.longitude.toFixed(4)}°
              </p>
              <LocationSearch
                selectedLocation={loc}
                onSelect={(chosen) => handleUpdateSlot(idx, chosen)}
                compact
                allowGeolocation={false}
              />
            </div>
          ))}
        </div>
      </section>

      {error && (
        <ErrorBanner
          title="Comparison failed"
          message={error}
          onRetry={() => void runComparison()}
        />
      )}

      {loading && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="cs-card p-5">
            <LoadingSkeleton rows={5} />
          </div>
          <div className="cs-card p-5">
            <LoadingSkeleton rows={5} />
          </div>
        </div>
      )}

      {!loading && comparison && (
        <>
          <section
            className={`grid divide-y divide-[#DFE8DF] overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] md:divide-y-0 md:divide-x ${
              comparison.snapshots.length === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2'
            }`}
          >
            {comparison.snapshots.map((snap, idx) => {
              const tSeg = trafficByIdx[idx];
              const aqSimple = describeAirQualitySimple(snap);
              const trafficSimple = describeTrafficSimple(tSeg ?? null, trafficHealth);
              return (
                <article key={snap.snapshot_id} className="p-5">
                  <div className="flex items-start justify-between gap-2 border-b border-[#DFE8DF] pb-3">
                    <div>
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: LINE_COLORS[idx] }}
                      />
                      <h3 className="mt-1 font-display text-base font-bold text-[#183A34]">
                        {snap.display_location}
                      </h3>
                      <p className="font-mono text-[11px] tabular-nums text-[#8FA299]">
                        Retrieved{' '}
                        {formatTimestamp(snap.retrieved_at, snap.location.timezone)}
                      </p>
                    </div>
                    <StatusPill
                      tone={
                        snap.data_quality.overall_status === 'valid'
                          ? 'jade'
                          : snap.data_quality.overall_status === 'partial'
                            ? 'coral'
                            : 'red'
                      }
                    >
                      {viewMode === 'simple'
                        ? `Air: ${aqSimple.category}`
                        : snap.data_quality.overall_status}
                    </StatusPill>
                  </div>

                  {viewMode === 'simple' && (
                    <div className="mt-3 rounded-xl border border-[#DFE8DF] bg-[#FAF9F5] p-3 text-xs">
                      <p className="font-semibold text-[#183A34]">
                        {formatMetricValue(snap.weather_current.temperature_2m)} •{' '}
                        {snap.weather_current.weather_description?.value
                          ? String(snap.weather_current.weather_description.value)
                          : 'Weather update'}
                      </p>
                      <p className="mt-1 text-[#263531]">
                        Air quality: <strong>{aqSimple.category}</strong> — {aqSimple.sentence}
                      </p>
                      <p className="mt-1 text-[#52645D]">
                        Traffic: <strong>{trafficSimple.label}</strong>
                      </p>
                    </div>
                  )}

                  <dl className="mt-4 space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">Temperature</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.weather_current.temperature_2m)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">Apparent Temp</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.weather_current.apparent_temperature)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">Precipitation</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.weather_current.precipitation)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">Humidity</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.weather_current.relative_humidity_2m)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">Wind Speed (10m)</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.weather_current.wind_speed_10m)}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-[#DFE8DF] pt-2.5">
                      <dt className="text-[#52645D]">PM2.5 (CAMS Model)</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#16806A]">
                        {formatMetricValue(snap.air_quality_current.pm2_5)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">PM10 (CAMS Model)</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.air_quality_current.pm10)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">European AQI (EEA)</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.air_quality_current.european_aqi)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#52645D]">US AQI (EPA)</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#263531]">
                        {formatMetricValue(snap.air_quality_current.us_aqi)}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-[#DFE8DF] pt-2.5">
                      <dt className="flex items-center gap-1 text-[#52645D]">
                        <Car className="h-3 w-3 text-[#16806A]" />
                        Traffic Segment
                      </dt>
                      <dd className="text-right font-mono text-[11px] font-semibold text-[#183A34]">
                        {!tSeg || !tSeg.configured
                          ? 'Key unset'
                          : tSeg.matched_road
                            ? `${tSeg.current_speed_kmh ?? '—'} / ${tSeg.free_flow_speed_kmh ?? '—'} km/h`
                            : 'No road match'}
                      </dd>
                    </div>
                  </dl>

                  {snap.data_quality.missing_fields.length > 0 && (
                    <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#E27B5B]/45 bg-[#E27B5B]/12 p-2.5 text-[11px] text-[#9B492E]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Missing: {snap.data_quality.missing_fields.join(', ')}
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <div className="cs-card bg-[#FAF9F5] p-5">
              <h3 className="mb-1 font-display text-sm font-bold text-[#183A34]">
                Forecast Temperature Comparison ({comparison.forecast_window_hours}h)
              </h3>
              <p className="mb-4 text-xs text-[#52645D]">Units: °C</p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overlayData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                    <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                    <YAxis tick={{ fontSize: 11, fill: '#52645D' }} unit=" °C" width={52} stroke="#DFE8DF" />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                    {comparison.snapshots.map((snap, idx) => (
                      <Line
                        key={snap.snapshot_id}
                        type="monotone"
                        dataKey={`temp_${idx}`}
                        name={snap.location.name}
                        stroke={LINE_COLORS[idx]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="cs-card bg-[#FAF9F5] p-5">
              <h3 className="mb-1 font-display text-sm font-bold text-[#183A34]">
                Modelled PM2.5 Forecast Comparison ({comparison.forecast_window_hours}h)
              </h3>
              <p className="mb-4 text-xs text-[#52645D]">
                Units: µg/m³ (Copernicus CAMS Model)
              </p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overlayData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                    <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                    <YAxis tick={{ fontSize: 11, fill: '#52645D' }} width={48} stroke="#DFE8DF" />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                    {comparison.snapshots.map((snap, idx) => (
                      <Line
                        key={snap.snapshot_id}
                        type="monotone"
                        dataKey={`pm25_${idx}`}
                        name={snap.location.name}
                        stroke={LINE_COLORS[idx]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Grouped Current Snapshot & Pollutant Comparisons */}
          {groupedBarData.length >= 2 && (
            <section className="grid gap-5 lg:grid-cols-3">
              <ChartCard
                title="Current Temperature Comparison"
                subtitle="Side-by-side air temperature and feels-like temperature (°C)."
                sourceLabel="Open-Meteo NWP"
                insight={factualDifferences[0]}
                tableColumns={[
                  { key: 'city', label: 'Location' },
                  { key: 'temperature', label: 'Air Temp', unit: '°C' },
                  { key: 'feelsLike', label: 'Feels Like', unit: '°C' },
                ]}
                tableRows={groupedBarData}
                csvFilename="cityshield-compare-temperature.csv"
              >
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={groupedBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                      <XAxis dataKey="city" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <YAxis tick={{ fontSize: 11, fill: '#52645D' }} unit=" °C" width={48} stroke="#DFE8DF" />
                      <Tooltip content={<ChartTooltip unitMap={{ temperature: '°C', feelsLike: '°C' }} />} />
                      <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                      <Bar dataKey="temperature" name="Air Temp" fill="#183A34" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="feelsLike" name="Feels Like" fill="#16806A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title="Particulate & AQI Comparison"
                subtitle="Modelled PM2.5 / PM10 (µg/m³) with optional separate AQI comparison."
                sourceLabel="Copernicus CAMS"
                insight={factualDifferences[1]}
                tableColumns={[
                  { key: 'city', label: 'Location' },
                  { key: 'pm25', label: 'PM2.5', unit: 'µg/m³' },
                  { key: 'pm10', label: 'PM10', unit: 'µg/m³' },
                  {
                    key: aqiStandard === 'us_aqi' ? 'usAqi' : 'euAqi',
                    label: aqiStandard === 'us_aqi' ? 'US AQI' : 'EU AQI',
                  },
                ]}
                tableRows={groupedBarData}
                csvFilename="cityshield-compare-air-quality.csv"
                headerActions={
                  <div className="inline-flex rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setAqiStandard('us_aqi')}
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        aqiStandard === 'us_aqi'
                          ? 'bg-[#183A34] text-[#C9EA58]'
                          : 'text-[#52645D]'
                      }`}
                    >
                      US AQI
                    </button>
                    <button
                      type="button"
                      onClick={() => setAqiStandard('european_aqi')}
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        aqiStandard === 'european_aqi'
                          ? 'bg-[#183A34] text-[#C9EA58]'
                          : 'text-[#52645D]'
                      }`}
                    >
                      EU AQI
                    </button>
                  </div>
                }
              >
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={groupedBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                      <XAxis dataKey="city" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <YAxis tick={{ fontSize: 11, fill: '#52645D' }} width={46} stroke="#DFE8DF" />
                      <Tooltip
                        content={
                          <ChartTooltip
                            unitMap={{
                              pm25: 'µg/m³',
                              pm10: 'µg/m³',
                              usAqi: 'US AQI',
                              euAqi: 'EAQI',
                            }}
                          />
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', color: '#52645D' }} />
                      <Bar dataKey="pm25" name="PM2.5 (µg/m³)" fill="#16806A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pm10" name="PM10 (µg/m³)" fill="#9FB5AC" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title={`Peak Rain Chance (${comparison.forecast_window_hours}h)`}
                subtitle="Highest hourly rain probability (%) forecasted across each city."
                sourceLabel="Forecast"
                tableColumns={[
                  { key: 'city', label: 'Location' },
                  { key: 'peakRainProb', label: 'Peak Rain Chance', unit: '%' },
                  { key: 'peakRainMm', label: 'Peak Rain Rate', unit: 'mm/h' },
                ]}
                tableRows={groupedBarData}
                csvFilename="cityshield-compare-rain.csv"
              >
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={groupedBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" />
                      <XAxis dataKey="city" tick={{ fontSize: 11, fill: '#52645D' }} stroke="#DFE8DF" />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#52645D' }} width={44} stroke="#DFE8DF" />
                      <Tooltip content={<ChartTooltip unitMap={{ peakRainProb: '%' }} />} />
                      <Bar dataKey="peakRainProb" name="Peak Rain Chance" fill="#1D5B8A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </section>
          )}

          <section className="grid gap-6 lg:grid-cols-12">
            <div className="cs-card bg-[#FFFFFF] p-5 lg:col-span-5">
              <h3 className="mb-2 font-display text-sm font-bold text-[#183A34]">
                Deterministic Comparison Summary
              </h3>
              <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#52645D]">
                {factualDifferences.map((fact) => (
                  <li key={fact} className="font-medium text-[#183A34]">
                    {fact}
                  </li>
                ))}
                {comparison.comparison_notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>

              {comparison.ai_comparison && (
                <div className="mt-4 rounded-xl border border-[#DFE8DF] bg-[#EAEFE9]/75 p-4 text-xs">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[#16806A]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {comparison.ai_comparison.ai_executed
                        ? `AI Comparative Narrative (${comparison.ai_comparison.model})`
                        : 'AI Comparative Explanation Unavailable'}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-[#263531]">
                    {comparison.ai_comparison.explanation ||
                      comparison.ai_comparison.message}
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              <h3 className="mb-2 font-display text-sm font-bold text-[#183A34]">
                Compared Coordinates 3D Map
              </h3>
              <LocationMap
                markers={comparison.snapshots.map((s) => ({
                  location: s.location,
                  subtitle: `Temp: ${formatMetricValue(
                    s.weather_current.temperature_2m
                  )} • PM2.5: ${formatMetricValue(s.air_quality_current.pm2_5)}`,
                }))}
                zoom={4.4}
                heightClass="h-72 lg:h-80"
                trafficConfigured={Boolean(trafficHealth?.configured)}
                trafficHealthStatus={trafficHealth?.status}
              />
            </div>
          </section>
        </>
      )}
    </PageTransition>
  );
}
