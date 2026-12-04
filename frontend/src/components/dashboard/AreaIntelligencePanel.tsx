import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Building2,
  Car,
  CloudRain,
  Compass,
  Crosshair,
  Droplets,
  Gauge,
  GitCompareArrows,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Trees,
  Waves,
  Wind,
} from 'lucide-react';
import { InsightPanel } from '@/components/common/EvidencePanel';
import { ErrorBanner, LoadingSkeleton } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError, apiClient } from '@/services/apiClient';
import type {
  AnalyzeResponse,
  AreaSelectionRecord,
  LocationCandidate,
  MetricField,
  PromptStrategy,
  TrafficHealthResponse,
} from '@/types/environment';
import {
  describeAirQualitySimple,
  describeEuropeanAqi,
  describeTrafficSimple,
  describeUsAqi,
  formatCompassDirection,
  formatMetricValue,
  formatTimestamp,
} from '@/utils/formatters';
import { buildForecastSeries } from '@/utils/chartTransforms';
import { ChartTooltip } from '@/components/charts/ChartTooltip';

const ACTIVITY_PRESETS = [
  'travelling to college',
  'morning outdoor walk',
  'cycling commute',
  'evening outdoor errands',
];

const WINDOW_OPTIONS = [6, 12, 24, 48];

interface AreaIntelligencePanelProps {
  activePoint: AreaSelectionRecord | null;
  pointLoading: boolean;
  pointError: string | null;
  trafficHealth: TrafficHealthResponse | null;
  citySnapshotLoading: boolean;
  citySnapshotError: string | null;
  onRefreshCity: () => void;
  onRefreshPoint: (point: AreaSelectionRecord) => void;
  onClearPoint: () => void;
}

function getFeatureIcon(kind?: string) {
  switch (kind) {
    case 'building':
      return <Building2 className="h-3.5 w-3.5" />;
    case 'road':
      return <Car className="h-3.5 w-3.5" />;
    case 'park':
      return <Trees className="h-3.5 w-3.5" />;
    case 'water':
      return <Waves className="h-3.5 w-3.5" />;
    default:
      return <Crosshair className="h-3.5 w-3.5" />;
  }
}

function CompactMetricTile({
  label,
  field,
  sub,
}: {
  label: string;
  field?: MetricField | null;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
        {label}
      </p>
      <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#263531]">
        {formatMetricValue(field)}
      </p>
      {sub && <p className="mt-0.5 truncate text-[10px] text-[#52645D]">{sub}</p>}
    </div>
  );
}

/**
 * Companion side panel beside the 3D City Map.
 * Shows city overview controls before any click, and transforms into the
 * coordinate-scoped AREA INTELLIGENCE inspector upon map click.
 */
export function AreaIntelligencePanel({
  activePoint,
  pointLoading,
  pointError,
  trafficHealth,
  citySnapshotLoading,
  onRefreshCity,
  onRefreshPoint,
  onClearPoint,
}: AreaIntelligencePanelProps) {
  const navigate = useNavigate();
  const {
    snapshot: citySnapshot,
    selectedLocation,
    activity,
    setActivity,
    forecastWindowHours,
    setForecastWindowHours,
    setComparisonPrefill,
    sendAssistantMessage,
    viewMode,
    notify,
  } = useAppContext();

  const handleAskAboutPoint = (point: AreaSelectionRecord) => {
    const prompt =
      point.featureMeta.featureKind === 'building'
        ? `What building did I click near ${point.label} and what are the conditions and traffic there?`
        : point.featureMeta.featureKind === 'road'
          ? `Is there traffic near ${point.label} and what should I know before heading out there?`
          : `What are the weather, air quality, and traffic conditions at ${point.label}?`;
    void sendAssistantMessage(prompt);
    navigate('/analyst');
  };

  const [strategy, setStrategy] = useState<PromptStrategy>('evidence_grounded');
  const [pointAnalyses, setPointAnalyses] = useState<Record<string, AnalyzeResponse>>({});
  const [pointAnalysisLoading, setPointAnalysisLoading] = useState(false);
  const [pointAnalysisError, setPointAnalysisError] = useState<string | null>(null);
  const [pointChartTab, setPointChartTab] = useState<'temp' | 'rain' | 'pm25'>('temp');

  const pointSeries = useMemo(
    () =>
      activePoint?.snapshot
        ? buildForecastSeries(
            activePoint.snapshot.hourly_forecast,
            12,
            activePoint.snapshot.location?.timezone
          )
        : [],
    [activePoint]
  );

  const handlePinToComparison = (point: AreaSelectionRecord) => {
    const pointLoc: LocationCandidate = {
      name: point.label,
      admin1: point.snapshot?.location?.admin1 ?? selectedLocation.admin1,
      country: point.snapshot?.location?.country ?? selectedLocation.country,
      latitude: point.latitude,
      longitude: point.longitude,
      timezone: point.snapshot?.location?.timezone ?? selectedLocation.timezone,
      elevation: point.snapshot?.location?.elevation ?? null,
    };
    setComparisonPrefill([selectedLocation, pointLoc]);
    notify({
      type: 'success',
      title: 'Pinned to Comparison',
      description: `${point.label} queued beside ${selectedLocation.name}.`,
    });
    navigate('/compare');
  };

  const handleRunPointAi = async (point: AreaSelectionRecord) => {
    if (!point.snapshot) return;
    setPointAnalysisLoading(true);
    setPointAnalysisError(null);
    try {
      const resp = await apiClient.runAnalysis({
        snapshot: point.snapshot,
        activity: activity.trim() || 'general urban commute',
        forecast_window_hours: forecastWindowHours,
        strategy,
      });
      setPointAnalyses((prev) => ({ ...prev, [point.id]: resp }));
    } catch (err) {
      setPointAnalysisError(
        err instanceof ApiError
          ? err.message
          : 'Unable to run coordinate AI assessment.'
      );
    } finally {
      setPointAnalysisLoading(false);
    }
  };

  if (!activePoint) {
    const w = citySnapshot?.weather_current;
    const aq = citySnapshot?.air_quality_current;

    return (
      <aside className="flex flex-col justify-between gap-4 rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-5 lg:col-span-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#DFE8DF] pb-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#52645D]">
                Observatory Console
              </span>
              <h2 className="font-display text-sm font-bold text-[#183A34]">
                City Baseline & Controls
              </h2>
            </div>
            {citySnapshot && (
              <button
                type="button"
                onClick={onRefreshCity}
                disabled={citySnapshotLoading}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16806A] hover:underline disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${citySnapshotLoading ? 'animate-spin' : ''}`}
                />
                Force Live Refresh
              </button>
            )}
          </div>

          <div className="cs-evergreen-panel p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#C9EA58] text-[#183A34]">
                <Crosshair className="h-4 w-4" />
              </span>
              <div>
                <p className="font-display text-xs font-bold uppercase tracking-[0.08em] text-[#FAF9F5]">
                  Area Intelligence Ready
                </p>
                <p className="text-[11px] text-[#DFE8DF]">
                  Click any building, road, or open site on the 3D map
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#DFE8DF]/90">
              Selecting a point retrieves coordinate-scoped Open-Meteo NWP weather,
              Copernicus CAMS atmospheric estimates, and TomTom Orbis traffic conditions.
            </p>
            <button
              type="button"
              onClick={() => navigate('/explorer')}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C9EA58] px-3 py-1.5 text-[11px] font-bold text-[#183A34] transition hover:bg-[#d7f179]"
            >
              <Compass className="h-3.5 w-3.5" />
              Open City Explorer & Route Planner
            </button>
          </div>

          {citySnapshotLoading && !citySnapshot ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <div className="grid grid-cols-2 gap-2.5 border-b border-[#DFE8DF] pb-4">
              <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                  Air Temp
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#263531]">
                  {formatMetricValue(w?.temperature_2m)}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-[#52645D]">
                  {w?.weather_description?.value
                    ? String(w.weather_description.value)
                    : 'Open-Meteo NWP'}
                </p>
              </div>
              <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                  CAMS US AQI
                </p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    typeof aq?.us_aqi?.value === 'number' && aq.us_aqi.value > 100
                      ? 'text-[#E27B5B]'
                      : 'text-[#183A34]'
                  }`}
                >
                  {formatMetricValue(aq?.us_aqi)}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-[#52645D]">
                  {describeUsAqi(aq?.us_aqi?.value)}
                </p>
              </div>
            </div>
          )}

          {/* Decision Calibration Inputs */}
          <div className="space-y-3 border-b border-[#DFE8DF] pb-4">
            <div>
              <label
                htmlFor="dashboard-activity"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645D]"
              >
                Intended Activity
              </label>
              <input
                id="dashboard-activity"
                type="text"
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                placeholder="e.g. travelling to college"
                className="cs-input w-full px-3 py-2 text-xs font-medium"
              />
              <div className="mt-2 flex flex-wrap gap-1">
                {ACTIVITY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setActivity(preset)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] transition ${
                      activity === preset
                        ? 'border-[#183A34] bg-[#183A34] font-semibold text-[#C9EA58]'
                        : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:border-[#16806A]/45'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="dashboard-window"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645D]"
              >
                Forecast Horizon
              </label>
              <div id="dashboard-window" className="grid grid-cols-4 gap-1.5">
                {WINDOW_OPTIONS.map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setForecastWindowHours(hrs)}
                    className={`rounded-lg border py-1.5 font-mono text-xs font-semibold tabular-nums transition ${
                      forecastWindowHours === hrs
                        ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                        : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:border-[#16806A]/45 hover:text-[#263531]'
                    }`}
                  >
                    {hrs}h
                  </button>
                ))}
              </div>
            </div>
          </div>

          {citySnapshot && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#263531]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#16806A]" />
                  Deterministic Rule Engine
                </span>
                <StatusPill tone="mineral">Non-AI</StatusPill>
              </div>
              <div className="divide-y divide-[#DFE8DF] rounded-xl border border-[#DFE8DF] bg-[#FFFFFF]">
                {citySnapshot.deterministic_rules.map((rule) => (
                  <div key={rule.rule_id} className="p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#263531]">
                        {rule.headline}
                      </span>
                      <StatusPill
                        tone={
                          rule.level === 'caution'
                            ? 'red'
                            : rule.level === 'advisory' || rule.level === 'unavailable'
                              ? 'coral'
                              : 'emerald'
                        }
                      >
                        {rule.level}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#52645D]">
                      {rule.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  }

  // Clicked-coordinate AREA INTELLIGENCE mode
  const snap = activePoint.snapshot;
  const w = snap?.weather_current;
  const aq = snap?.air_quality_current;
  const tz = snap?.location?.timezone ?? selectedLocation.timezone;
  const nextHourPrecipProb = snap?.hourly_forecast?.[0]?.precipitation_probability;
  const seg = activePoint.trafficSegment;
  const inc = activePoint.incidents;
  const currentAnalysis = pointAnalyses[activePoint.id] ?? null;
  const pointAqSimple = describeAirQualitySimple(snap);
  const pointTrafficSimple = describeTrafficSimple(seg, trafficHealth);
  const hasMappedBuildingName =
    activePoint.featureMeta.featureKind === 'building' &&
    Boolean(activePoint.featureMeta.label && activePoint.featureMeta.label.trim());

  return (
    <aside
      aria-label="Area Intelligence Inspector"
      className="flex max-h-[680px] flex-col overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] lg:col-span-4"
    >
      {/* Evergreen Inspector Header */}
      <div className="bg-[#183A34] px-4 py-3.5 text-[#FAF9F5]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#C9EA58]" />
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-[#C9EA58]">
                AREA INTELLIGENCE
              </span>
            </div>
            <h2 className="mt-1 font-display text-base font-bold leading-snug text-[#FFFFFF]">
              {activePoint.label}
            </h2>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#DFE8DF]">
              {activePoint.latitude.toFixed(5)}°, {activePoint.longitude.toFixed(5)}°
            </p>
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/explorer?mode=navigate&destLat=${activePoint.latitude}&destLon=${activePoint.longitude}&destLabel=${encodeURIComponent(activePoint.label)}`
                )
              }
              className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#C9EA58] px-2.5 py-1 text-[10px] font-bold text-[#183A34] hover:bg-[#d7f179]"
            >
              <Compass className="h-3 w-3" />
              Directions & Nearby Gems Here
            </button>
          </div>
          <button
            type="button"
            onClick={onClearPoint}
            className="inline-flex items-center gap-1 rounded-lg border border-[#2D5A4E] bg-[#21463D] px-2.5 py-1 text-[10.5px] font-semibold text-[#FAF9F5] transition hover:bg-[#2B594E]"
            title="Return to city baseline overview"
          >
            <ArrowLeft className="h-3 w-3" />
            City Overview
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#21463D] px-2 py-0.5 font-medium text-[#C9EA58]">
            {getFeatureIcon(activePoint.featureMeta.featureKind)}
            <span className="capitalize">
              {activePoint.featureMeta.featureKind === 'building' && !hasMappedBuildingName
                ? 'Unnamed Building (OSM name unmapped)'
                : activePoint.featureMeta.featureKind.replace('_', ' ')}
            </span>
            {activePoint.featureMeta.buildingHeightM !== null && (
              <span>• ~{activePoint.featureMeta.buildingHeightM}m tall</span>
            )}
          </span>
          {snap && (
            <span className="rounded-full bg-[#21463D] px-2 py-0.5 text-[#DFE8DF]">
              {snap.is_cached ? 'Cached' : 'Fresh'} •{' '}
              {formatTimestamp(snap.retrieved_at, tz)}
            </span>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAskAboutPoint(activePoint)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#C9EA58] px-2.5 py-1 text-[11px] font-bold text-[#183A34] transition hover:bg-[#d8f373]"
          >
            <Bot className="h-3 w-3" />
            Ask CityShield about this place
          </button>
          <button
            type="button"
            onClick={() => onRefreshPoint(activePoint)}
            disabled={pointLoading}
            className="inline-flex items-center gap-1 rounded-lg border border-[#346558] bg-[#21463D] px-2.5 py-1 text-[11px] font-medium text-[#FAF9F5] transition hover:bg-[#2B594E] disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${pointLoading ? 'animate-spin' : ''}`} />
            Refresh Point
          </button>
          <button
            type="button"
            onClick={() => handlePinToComparison(activePoint)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#346558] bg-[#21463D] px-2.5 py-1 text-[11px] font-medium text-[#FAF9F5] transition hover:bg-[#2B594E]"
          >
            <GitCompareArrows className="h-3 w-3" />
            Compare
          </button>
        </div>
      </div>

      {/* Scrollable Coordinate Intelligence Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {pointLoading && !snap && <LoadingSkeleton rows={6} />}

        {pointError && (
          <ErrorBanner
            title="Coordinate query failed"
            message={pointError}
            onRetry={() => onRefreshPoint(activePoint)}
          />
        )}

        {snap && (
          <>
            {/* Coordinate Scope Notice */}
            <div className="rounded-xl border border-[#DFE8DF] bg-[#F7F5EF] p-2.5 text-[11px] leading-relaxed text-[#52645D]">
              <strong className="text-[#183A34]">Spatial Resolution Note:</strong>{' '}
              {snap.coordinate_notice}
            </div>

            {/* Section 1: Weather Intelligence */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#183A34]">
                  <Thermometer className="h-3.5 w-3.5 text-[#16806A]" />
                  Weather Intelligence
                </h3>
                <StatusPill tone={snap.sources.weather?.available ? 'jade' : 'coral'}>
                  Open-Meteo NWP
                </StatusPill>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <CompactMetricTile
                  label="Air Temp"
                  field={w?.temperature_2m}
                  sub={
                    w?.weather_description?.value
                      ? String(w.weather_description.value)
                      : undefined
                  }
                />
                <CompactMetricTile label="Feels Like" field={w?.apparent_temperature} />
                <CompactMetricTile label="Precipitation" field={w?.precipitation} />
                <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                    <CloudRain className="h-3 w-3 text-[#16806A]" />
                    Next-Hr Rain Prob
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#263531]">
                    {typeof nextHourPrecipProb === 'number'
                      ? `${nextHourPrecipProb}%`
                      : 'Unavailable'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#52645D]">Hourly forecast</p>
                </div>
                <CompactMetricTile
                  label="Humidity"
                  field={w?.relative_humidity_2m}
                  sub={
                    w?.weather_code?.value !== null && w?.weather_code?.value !== undefined
                      ? `WMO ${w.weather_code.value}`
                      : undefined
                  }
                />
                <CompactMetricTile
                  label="Wind Speed"
                  field={w?.wind_speed_10m}
                  sub={formatCompassDirection(w?.wind_direction_10m?.value)}
                />
                <CompactMetricTile label="Cloud Cover" field={w?.cloud_cover} />
                <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                    <Compass className="h-3 w-3 text-[#16806A]" />
                    Wind Bearing
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#263531]">
                    {formatMetricValue(w?.wind_direction_10m)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#52645D]">
                    <Droplets className="mr-0.5 inline h-2.5 w-2.5" />
                    <Wind className="inline h-2.5 w-2.5" /> Model current
                  </p>
                </div>
              </div>
            </section>

            {/* Section 2: Air-Quality Intelligence */}
            <section className="space-y-2 border-t border-[#DFE8DF] pt-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#183A34]">
                  <Gauge className="h-3.5 w-3.5 text-[#16806A]" />
                  Air Quality: {pointAqSimple.category}
                </h3>
                <StatusPill tone={snap.sources.air_quality?.available ? 'sage' : 'coral'}>
                  Copernicus CAMS
                </StatusPill>
              </div>
              <p className="text-[10.5px] text-[#52645D]">
                {pointAqSimple.sentence} (Modelled CAMS grid — distinct from ground station monitors.)
              </p>

              {(viewMode === 'detailed' || pointAqSimple.available) && (
                <div className="grid grid-cols-2 gap-2">
                  <CompactMetricTile
                    label="US EPA AQI"
                    field={aq?.us_aqi}
                    sub={describeUsAqi(aq?.us_aqi?.value)}
                  />
                  <CompactMetricTile
                    label="European AQI"
                    field={aq?.european_aqi}
                    sub={describeEuropeanAqi(aq?.european_aqi?.value)}
                  />
                  <CompactMetricTile label="PM2.5" field={aq?.pm2_5} sub="WHO 24h ref: 15" />
                  <CompactMetricTile label="PM10" field={aq?.pm10} />
                  {viewMode === 'detailed' && (
                    <>
                      <CompactMetricTile label="NO2" field={aq?.nitrogen_dioxide} />
                      <CompactMetricTile label="Ozone (O3)" field={aq?.ozone} />
                      <CompactMetricTile label="SO2" field={aq?.sulphur_dioxide} />
                      <CompactMetricTile label="CO" field={aq?.carbon_monoxide} />
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Section 3: Live Traffic & Incidents (TomTom Orbis Maps) */}
            <section className="space-y-2 border-t border-[#DFE8DF] pt-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#183A34]">
                  <Car className="h-3.5 w-3.5 text-[#16806A]" />
                  Traffic: {pointTrafficSimple.label}
                </h3>
                <StatusPill
                  tone={
                    seg?.matched_road
                      ? seg.road_closure || (seg.relative_speed ?? 1) < 0.45
                        ? 'coral'
                        : 'jade'
                      : 'mineral'
                  }
                >
                  {pointTrafficSimple.label}
                </StatusPill>
              </div>

              {(!trafficHealth?.configured || seg?.status === 'provider_unconfigured') && (
                <div className="rounded-xl border border-[#E27B5B]/40 bg-[#E27B5B]/10 p-3 text-[11px] text-[#9B492E]">
                  <p className="font-semibold">Traffic provider configuration required.</p>
                  <p className="mt-1">
                    {seg?.message && seg.message !== 'Traffic provider configuration required.'
                      ? seg.message
                      : 'Live road speed and incidents require TOMTOM_API_KEY configured on the Flask server.'}
                  </p>
                </div>
              )}

              {trafficHealth?.configured && seg?.status === 'provider_unavailable' && (
                <div className="rounded-xl border border-[#E27B5B]/40 bg-[#E27B5B]/10 p-3 text-[11px] text-[#9B492E]">
                  <p className="font-semibold">Traffic provider unavailable</p>
                  <p className="mt-1">{seg.message}</p>
                </div>
              )}

              {trafficHealth?.configured &&
                (seg?.status === 'no_road_segment' || (seg && !seg.matched_road && seg.status === 'ok')) && (
                  <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3 text-[11px] text-[#52645D]">
                    <p className="font-semibold text-[#263531]">
                      No supported road traffic segment found at this location.
                    </p>
                    <p className="mt-1">{seg.message}</p>
                  </div>
                )}

              {seg?.matched_road && (
                <div className="space-y-2 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#263531]">
                        {seg.nearest_road_name || activePoint.featureMeta.roadName || 'Matched Roadway'}
                      </p>
                      <p className="text-[10.5px] text-[#52645D]">
                        Category: {seg.road_category ?? 'Unspecified'} •{' '}
                        {seg.road_closure ? 'Road Closed' : 'Open'}
                      </p>
                    </div>
                    <StatusPill
                      tone={
                        seg.road_closure || (seg.relative_speed ?? 1) < 0.45
                          ? 'coral'
                          : (seg.relative_speed ?? 1) < 0.75
                            ? 'mineral'
                            : 'jade'
                      }
                    >
                      {seg.condition_label}
                    </StatusPill>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums">
                    <div>
                      <p className="text-[10px] font-sans text-[#52645D]">Current</p>
                      <p className="text-xs font-bold text-[#263531]">
                        {seg.current_speed_kmh !== null ? `${seg.current_speed_kmh} km/h` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-sans text-[#52645D]">Free-Flow</p>
                      <p className="text-xs font-bold text-[#263531]">
                        {seg.free_flow_speed_kmh !== null ? `${seg.free_flow_speed_kmh} km/h` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-sans text-[#52645D]">Rel. Speed</p>
                      <p className="text-xs font-bold text-[#16806A]">
                        {seg.relative_speed !== null ? seg.relative_speed.toFixed(2) : '—'}
                      </p>
                    </div>
                  </div>

                  {seg.condition_basis && (
                    <p className="border-t border-[#DFE8DF] pt-1.5 text-[10px] text-[#52645D]">
                      {seg.condition_basis} • Retrieved {formatTimestamp(seg.retrieved_at, tz)}
                    </p>
                  )}

                  {seg.current_speed_kmh !== null && seg.free_flow_speed_kmh !== null && (
                    <div className="space-y-1.5 border-t border-[#DFE8DF] pt-2">
                      <p className="text-[10.5px] font-medium text-[#263531]">
                        Vehicles are moving at {Math.round(seg.current_speed_kmh)} km/h vs {Math.round(seg.free_flow_speed_kmh)} km/h typical free-flow.
                      </p>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAEFE9]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(Math.max(Math.round((seg.relative_speed ?? 0.5) * 100), 6), 100)}%`,
                            backgroundColor:
                              seg.road_closure || (seg.relative_speed ?? 1) < 0.45
                                ? '#B42336'
                                : (seg.relative_speed ?? 1) < 0.75
                                  ? '#E27B5B'
                                  : '#16806A',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {pointSeries.length >= 2 && (
                <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#183A34]">
                      Coordinate 12h Outlook
                    </span>
                    <div className="flex gap-1 text-[10px]">
                      {(['temp', 'rain', 'pm25'] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setPointChartTab(tab)}
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            pointChartTab === tab
                              ? 'bg-[#183A34] text-[#C9EA58]'
                              : 'bg-[#FAF9F5] text-[#52645D]'
                          }`}
                        >
                          {tab === 'temp' ? 'Temp' : tab === 'rain' ? 'Rain %' : 'PM2.5'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="h-28 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {pointChartTab === 'rain' ? (
                        <BarChart
                          data={pointSeries}
                          margin={{ top: 4, right: 4, left: -22, bottom: 0 }}
                        >
                          <XAxis dataKey="hourLabel" tick={{ fontSize: 9, fill: '#52645D' }} stroke="#DFE8DF" />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 9, fill: '#52645D' }} stroke="#DFE8DF" />
                          <Tooltip content={<ChartTooltip unitMap={{ precipitation_probability: '%' }} />} />
                          <Bar dataKey="precipitation_probability" name="Rain Chance" fill="#16806A" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      ) : (
                        <AreaChart
                          data={pointSeries}
                          margin={{ top: 4, right: 4, left: -20, bottom: 0 }}
                        >
                          <XAxis dataKey="hourLabel" tick={{ fontSize: 9, fill: '#52645D' }} stroke="#DFE8DF" />
                          <YAxis tick={{ fontSize: 9, fill: '#52645D' }} stroke="#DFE8DF" />
                          <Tooltip
                            content={
                              <ChartTooltip
                                unitMap={{
                                  temperature_2m: '°C',
                                  pm2_5: 'µg/m³',
                                }}
                              />
                            }
                          />
                          <Area
                            type="monotone"
                            dataKey={pointChartTab === 'temp' ? 'temperature_2m' : 'pm2_5'}
                            name={pointChartTab === 'temp' ? 'Temperature' : 'PM2.5'}
                            stroke="#16806A"
                            fill="#16806A"
                            fillOpacity={0.18}
                            strokeWidth={1.8}
                            connectNulls={false}
                          />
                        </AreaChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {inc?.configured && inc.available && (
                <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                    Nearby Incidents ({inc.count})
                  </p>
                  {inc.count === 0 ? (
                    <p className="mt-1 text-[11px] text-[#52645D]">
                      No active traffic incidents reported near this coordinate.
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {inc.incidents.slice(0, 4).map((item) => (
                        <li
                          key={item.incident_id}
                          className="rounded-lg border border-[#E27B5B]/30 bg-[#E27B5B]/[0.06] p-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1 font-semibold text-[#9B492E]">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {item.delay_magnitude || 'Incident'}
                            </span>
                            {item.road_numbers.length > 0 && (
                              <span className="font-mono text-[10px] text-[#52645D]">
                                {item.road_numbers.join(', ')}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[#263531]">{item.description}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {/* Section 4: Coordinate-Scoped AI Risk Analysis */}
            <section className="space-y-2 border-t border-[#DFE8DF] pt-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#183A34]">
                  <Sparkles className="h-3.5 w-3.5 text-[#16806A]" />
                  Coordinate AI Brief
                </h3>
                <select
                  aria-label="Coordinate AI Prompt Strategy"
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value as PromptStrategy)}
                  className="cs-input px-2 py-1 text-[11px]"
                >
                  <option value="evidence_grounded">Evidence-Grounded</option>
                  <option value="structured">Structured</option>
                  <option value="basic">Basic</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => void handleRunPointAi(activePoint)}
                disabled={pointAnalysisLoading}
                className="cs-btn-primary flex w-full items-center justify-center gap-1.5 py-2 text-xs disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {pointAnalysisLoading
                  ? 'Analysing Coordinate...'
                  : 'Analyse Clicked Coordinate'}
              </button>

              {pointAnalysisError && (
                <ErrorBanner title="AI Assessment Error" message={pointAnalysisError} />
              )}

              {currentAnalysis && (
                <div className="pt-1">
                  <InsightPanel analysis={currentAnalysis} showPromptDetails={false} />
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
