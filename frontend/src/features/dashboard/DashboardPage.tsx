import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudRain,
  Compass,
  Droplets,
  Gauge,
  HelpCircle,
  Info,
  Sparkles,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  AnimatedContent,
  GlareHover,
  PageTransition,
} from '@/components/animations';
import {
  ForecastTimeline,
  ParticulateForecastChart,
  RainfallForecastChart,
  TemperatureTrendChart,
} from '@/components/charts/ForecastCharts';
import { AqiGauge } from '@/components/charts/AqiGauge';
import {
  HumidityGaugeCard,
  WindCompassCard,
} from '@/components/charts/HumidityWindCards';
import { PollutantComparisonChart } from '@/components/charts/PollutantComparisonChart';
import { TrafficSpeedChart } from '@/components/charts/TrafficSpeedChart';
import { WeatherConditionDonut } from '@/components/charts/WeatherConditionDonut';
import { InsightPanel } from '@/components/common/EvidencePanel';
import { ErrorBanner, LoadingSkeleton } from '@/components/common/Feedback';
import { EnvironmentalSignal } from '@/components/common/MetricCard';
import { StatusPill } from '@/components/common/StatusBadge';
import { AreaIntelligencePanel } from '@/components/dashboard/AreaIntelligencePanel';
import { CityOverview } from '@/components/dashboard/CityOverview';
import { DailyBriefingCard } from '@/components/dashboard/DailyBriefingCard';
import { EvidenceDrawer } from '@/components/dashboard/DataTransparencyPanel';
import { OutdoorPlannerCard } from '@/components/dashboard/OutdoorPlannerCard';
import { SelectionHistoryBar } from '@/components/dashboard/SelectionHistoryBar';
import { LocationMap } from '@/components/maps/LocationMap';
import { useAppContext } from '@/hooks/useAppContext';
import { ApiError, apiClient } from '@/services/apiClient';
import type { AnalyzeResponse, PromptStrategy } from '@/types/environment';
import {
  CITIZEN_GLOSSARY,
  buildCitizenActions,
  describeAirQualitySimple,
  describeEuropeanAqi,
  describeTrafficSimple,
  describeUsAqi,
  formatCompassDirection,
  formatHourLabel,
  formatLocationLabel,
  formatMetricValue,
  formatTimestamp,
} from '@/utils/formatters';

/**
 * Verdant Atelier Asymmetric Environmental Observatory:
 * - Section A: City Overview heading & geocoding search
 * - Section B: Signature 3D MapLibre city workspace (2/3 width) + Click-to-Inspect AREA INTELLIGENCE (1/3 width)
 * - Section B2: Interactive session Selection History strip
 * - Section C: Weather Telemetry & Copernicus CAMS AQ horizontal strips
 * - Section D: Multi-series Hourly Forecast Timeline
 * - Section E: Deep Evergreen Editorial AI Environmental Intelligence module
 * - Section F: Collapsible Data Provenance & Transparency drawer
 */
export function DashboardPage() {
  const {
    selectedLocation,
    setSelectedLocation,
    activity,
    forecastWindowHours,
    setForecastWindowHours,
    snapshot,
    snapshotLoading,
    snapshotError,
    lastSuccessfulUpdate,
    refreshSnapshot,
    connectionState,
    trafficHealth,
    activePoint,
    pointLoading,
    pointError,
    selectionHistory,
    inspectMapPoint,
    selectHistoryPoint,
    removeHistoryPoint,
    clearActivePoint,
    setComparisonPrefill,
    notify,
    viewMode,
    setViewMode,
  } = useAppContext();

  const [strategy, setStrategy] = useState<PromptStrategy>('evidence_grounded');
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [aqDetailsExpanded, setAqDetailsExpanded] = useState(false);
  const [glossaryExpanded, setGlossaryExpanded] = useState(false);

  const handleRunAnalysis = async () => {
    if (!snapshot) return;
    setAnalysisLoading(true);
    setAnalysisError(null);
    try {
      const resp = await apiClient.runAnalysis({
        snapshot,
        activity: activity.trim() || 'general urban commute',
        forecast_window_hours: forecastWindowHours,
        strategy,
      });
      setAnalysis(resp);
      if (!resp.ai_executed && resp.status === 'provider_unconfigured') {
        notify({
          type: 'info',
          title: 'Deterministic fallback generated',
          description:
            'Backend AI provider is unconfigured; showing deterministic rule summary.',
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to execute environmental analysis.';
      setAnalysisError(msg);
      notify({
        type: 'error',
        title: 'Analysis failed',
        description: msg,
      });
    } finally {
      setAnalysisLoading(false);
    }
  };

  const w = snapshot?.weather_current;
  const aq = snapshot?.air_quality_current;
  const tz = snapshot?.location.timezone;

  const simpleAq = useMemo(() => describeAirQualitySimple(snapshot), [snapshot]);
  const simpleTraffic = useMemo(
    () => describeTrafficSimple(activePoint?.trafficSegment ?? null, trafficHealth),
    [activePoint?.trafficSegment, trafficHealth]
  );
  const citizenActions = useMemo(
    () => buildCitizenActions(snapshot, activePoint),
    [snapshot, activePoint]
  );
  const nextHoursPreview = useMemo(
    () => (snapshot?.hourly_forecast ?? []).slice(0, 6),
    [snapshot?.hourly_forecast]
  );

  const sparklines = useMemo(() => {
    const slice = (snapshot?.hourly_forecast ?? []).slice(0, 12);
    return {
      temp: slice.map((p) => p.temperature_2m),
      apparent: slice.map((p) => p.apparent_temperature),
      precip: slice.map((p) => p.precipitation),
      humidity: slice.map((p) => p.relative_humidity_2m),
      wind: slice.map((p) => p.wind_speed_10m),
      pm25: slice.map((p) => p.pm2_5),
      pm10: slice.map((p) => p.pm10),
      eaqi: slice.map((p) => p.european_aqi),
    };
  }, [snapshot?.hourly_forecast]);

  return (
    <PageTransition className="space-y-8">
      {/* Section A — Editorial City Introduction */}
      <CityOverview
        selectedLocation={selectedLocation}
        snapshot={snapshot}
        connectionState={connectionState}
        onSelectLocation={(loc) => {
          setAnalysis(null);
          setSelectedLocation(loc);
        }}
      />

      {snapshotError && (
        <ErrorBanner
          title="Unable to load live environmental snapshot"
          message={
            lastSuccessfulUpdate
              ? `${snapshotError} The last successful update was at ${formatTimestamp(lastSuccessfulUpdate, tz)}. Please check the backend connection and retry.`
              : snapshotError
          }
          onRetry={() => void refreshSnapshot(true)}
        />
      )}

      {snapshot?.stale_fallback_used && (
        <div className="flex items-start gap-3 rounded-xl border border-[#E27B5B]/45 bg-[#E27B5B]/12 p-4 text-xs text-[#9B492E]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              Upstream refresh failed — displaying last successful cached snapshot
            </p>
            <p className="mt-0.5 text-[#263531]/85">
              Cached retrieval timestamp: {formatTimestamp(snapshot.retrieved_at, tz)}. Data shown is cached, not freshly retrieved.
            </p>
          </div>
        </div>
      )}

      {/* Citizen-First Simple View Overview (Default) */}
      {viewMode === 'simple' && (
        <section aria-label="Your City Right Now Summary" className="space-y-6">
          {snapshotLoading && !snapshot ? (
            <div className="rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-6">
              <LoadingSkeleton rows={4} />
            </div>
          ) : (
            <>
              {/* Featured Daily Briefing Strip */}
              <DailyBriefingCard
                snapshot={snapshot}
                activePoint={activePoint}
                trafficHealth={trafficHealth}
                windowHours={forecastWindowHours}
                locationLabel={formatLocationLabel(selectedLocation)}
              />

              <div className="grid gap-5 lg:grid-cols-3">
                {/* Section A — Everyday Weather */}
                <article className="flex flex-col justify-between rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-5 shadow-xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#16806A]">
                        <Thermometer className="h-3.5 w-3.5" />
                        Weather
                      </span>
                      <StatusPill tone="mineral">Estimated current conditions</StatusPill>
                    </div>

                    <div className="mt-3 flex items-baseline gap-3">
                      <p className="font-display text-4xl font-extrabold tracking-tight text-[#183A34]">
                        {formatMetricValue(w?.temperature_2m)}
                      </p>
                      <p className="text-sm font-medium text-[#263531]">
                        {w?.weather_description?.value
                          ? String(w.weather_description.value)
                          : 'Weather condition unavailable'}
                      </p>
                    </div>

                    <p className="mt-1 text-xs text-[#52645D]">
                      Feels like{' '}
                      <strong className="text-[#183A34]">
                        {formatMetricValue(w?.apparent_temperature)}
                      </strong>
                    </p>

                    <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-[#DFE8DF] pt-3 text-xs">
                      <div>
                        <dt className="text-[11px] text-[#52645D]">Moisture in air</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-[#263531]">
                          {formatMetricValue(w?.relative_humidity_2m)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#52645D]">Rainfall</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-[#263531]">
                          {formatMetricValue(w?.precipitation)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#52645D]">Wind speed</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-[#263531]">
                          {formatMetricValue(w?.wind_speed_10m)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {nextHoursPreview.length > 0 && (
                    <div className="mt-4 border-t border-[#DFE8DF] pt-3">
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                        Next Few Hours Outlook
                      </p>
                      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-[11px]">
                        {nextHoursPreview.slice(0, 3).map((pt) => (
                          <div
                            key={pt.time}
                            className="rounded-lg border border-[#DFE8DF] bg-[#FAF9F5] px-2 py-1.5"
                          >
                            <p className="font-mono text-[10px] text-[#52645D]">
                              {formatHourLabel(pt.time, tz)}
                            </p>
                            <p className="font-mono font-bold text-[#183A34]">
                              {pt.temperature_2m !== null && pt.temperature_2m !== undefined
                                ? `${Math.round(pt.temperature_2m)}°C`
                                : '—'}
                            </p>
                            <p className="text-[10px] text-[#16806A]">
                              {pt.precipitation_probability !== null &&
                              pt.precipitation_probability !== undefined
                                ? `${pt.precipitation_probability}% rain`
                                : 'No rain %'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>

                {/* Section B — Plain-English Air Quality */}
                <article className="flex flex-col justify-between rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-5 shadow-xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#16806A]">
                        <Gauge className="h-3.5 w-3.5" />
                        Air Quality
                      </span>
                      <StatusPill
                        tone={
                          simpleAq.tone === 'emerald'
                            ? 'jade'
                            : simpleAq.tone === 'amber'
                              ? 'coral'
                              : simpleAq.tone === 'rose'
                                ? 'red'
                                : 'mineral'
                        }
                      >
                        {simpleAq.category}
                      </StatusPill>
                    </div>

                    <div className="mt-3 flex items-baseline gap-2.5">
                      <p className="font-display text-2xl font-extrabold text-[#183A34]">
                        Air quality: {simpleAq.category}
                      </p>
                      {simpleAq.usAqi !== null && (
                        <span className="rounded-md bg-[#EAEFE9] px-2 py-0.5 font-mono text-xs font-bold text-[#183A34]">
                          US AQI {Math.round(simpleAq.usAqi)}
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#263531]">
                      {simpleAq.sentence}
                    </p>

                    <p className="mt-2 text-[11px] text-[#52645D]">
                      {simpleAq.standardLabel} — atmospheric model estimate (NOT physical station readings or India CPCB AQI).
                    </p>
                  </div>

                  <div className="mt-4 border-t border-[#DFE8DF] pt-3">
                    <button
                      type="button"
                      onClick={() => setAqDetailsExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#16806A] hover:underline"
                    >
                      {aqDetailsExpanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          Hide air-quality details
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          View air-quality details
                        </>
                      )}
                    </button>

                    {aqDetailsExpanded && (
                      <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2">
                          <dt className="text-[#52645D]">PM2.5 fine dust</dt>
                          <dd className="font-mono font-bold text-[#263531]">
                            {formatMetricValue(aq?.pm2_5)}
                          </dd>
                        </div>
                        <div className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2">
                          <dt className="text-[#52645D]">PM10 dust</dt>
                          <dd className="font-mono font-bold text-[#263531]">
                            {formatMetricValue(aq?.pm10)}
                          </dd>
                        </div>
                        <div className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2">
                          <dt className="text-[#52645D]">European AQI</dt>
                          <dd className="font-mono font-bold text-[#263531]">
                            {formatMetricValue(aq?.european_aqi)}
                          </dd>
                        </div>
                        <div className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-2">
                          <dt className="text-[#52645D]">Ozone / NO2</dt>
                          <dd className="font-mono font-bold text-[#263531]">
                            {formatMetricValue(aq?.ozone)}
                          </dd>
                        </div>
                      </dl>
                    )}
                  </div>
                </article>

                {/* Section C — Plain-English Traffic */}
                <article className="flex flex-col justify-between rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-5 shadow-xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#16806A]">
                        <Car className="h-3.5 w-3.5" />
                        Traffic
                      </span>
                      <StatusPill
                        tone={
                          simpleTraffic.tone === 'emerald'
                            ? 'jade'
                            : simpleTraffic.tone === 'amber'
                              ? 'coral'
                              : simpleTraffic.tone === 'rose'
                                ? 'red'
                                : 'mineral'
                        }
                      >
                        {simpleTraffic.label}
                      </StatusPill>
                    </div>

                    <p className="mt-3 font-display text-2xl font-extrabold text-[#183A34]">
                      {simpleTraffic.label}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#263531]">
                      {simpleTraffic.sentence}
                    </p>

                    {activePoint?.trafficSegment?.matched_road && (
                      <p className="mt-2 font-mono text-[11px] text-[#52645D]">
                        Speed: {Math.round(activePoint.trafficSegment.current_speed_kmh ?? 0)} km/h
                        {' '}vs {Math.round(activePoint.trafficSegment.free_flow_speed_kmh ?? 0)} km/h typical
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#DFE8DF] pt-3 text-xs">
                    <span className="text-[#52645D]">
                      {activePoint
                        ? `Spot: ${activePoint.label}`
                        : 'Select any road on map below'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewMode('detailed')}
                      className="font-semibold text-[#16806A] hover:underline"
                    >
                      Detailed metrics →
                    </button>
                  </div>
                </article>
              </div>

              {/* Visual Intelligence Feature Grid in Simple View */}
              {snapshot && (
                <div className="space-y-5">
                  <div className="grid gap-5 lg:grid-cols-2">
                    <TemperatureTrendChart
                      hourly={snapshot.hourly_forecast}
                      hourlyUnits={snapshot.hourly_units}
                      windowHours={forecastWindowHours}
                      onWindowChange={setForecastWindowHours}
                      timeZone={tz}
                      timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                      compact
                    />
                    <RainfallForecastChart
                      hourly={snapshot.hourly_forecast}
                      hourlyUnits={snapshot.hourly_units}
                      windowHours={forecastWindowHours}
                      onWindowChange={setForecastWindowHours}
                      timeZone={tz}
                      timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                      compact
                    />
                  </div>

                  <div className="grid gap-5 lg:grid-cols-2">
                    <AqiGauge
                      usAqiField={aq?.us_aqi}
                      euAqiField={aq?.european_aqi}
                      timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                    />
                    <WeatherConditionDonut
                      hourly={snapshot.hourly_forecast}
                      windowHours={forecastWindowHours}
                      onWindowChange={setForecastWindowHours}
                      timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                    />
                  </div>

                  {aqDetailsExpanded && (
                    <div className="grid gap-5 lg:grid-cols-2">
                      <PollutantComparisonChart
                        aqFields={aq}
                        timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                      />
                      <ParticulateForecastChart
                        hourly={snapshot.hourly_forecast}
                        hourlyUnits={snapshot.hourly_units}
                        windowHours={forecastWindowHours}
                        onWindowChange={setForecastWindowHours}
                        timeZone={tz}
                        timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                      />
                    </div>
                  )}

                  <div className="grid gap-5 lg:grid-cols-3">
                    <HumidityGaugeCard
                      humidityField={w?.relative_humidity_2m}
                      hourly={snapshot.hourly_forecast}
                      windowHours={forecastWindowHours}
                      timeZone={tz}
                      timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                    />
                    <WindCompassCard
                      windSpeedField={w?.wind_speed_10m}
                      windDirField={w?.wind_direction_10m}
                      hourly={snapshot.hourly_forecast}
                      windowHours={forecastWindowHours}
                      timeZone={tz}
                      timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                    />
                    <TrafficSpeedChart
                      segment={activePoint?.trafficSegment ?? null}
                      incidents={activePoint?.incidents ?? null}
                      trafficHealth={trafficHealth}
                      compact
                      timeZone={tz}
                    />
                  </div>

                  <OutdoorPlannerCard
                    hourly={snapshot.hourly_forecast}
                    windowHours={forecastWindowHours}
                    timeZone={tz}
                    timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
                  />
                </div>
              )}

              {/* Section D & E — What Does This Mean? + What Should I Do? */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-5 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#183A34]">
                      <HelpCircle className="h-4 w-4 text-[#16806A]" />
                      What Does This Mean?
                    </h2>
                    <button
                      type="button"
                      onClick={() => setGlossaryExpanded((prev) => !prev)}
                      className="text-xs font-semibold text-[#16806A] hover:underline"
                    >
                      {glossaryExpanded ? 'Hide guide' : 'Explain terms'}
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#263531]">
                    Weather and air-quality numbers represent current atmospheric model estimates for{' '}
                    <strong>{formatLocationLabel(selectedLocation)}</strong>.
                    {snapshot?.data_quality.overall_status === 'partial' &&
                      ' Some measurements are marked Unavailable because live feeds did not supply them.'}
                  </p>
                  {glossaryExpanded && (
                    <dl className="mt-3 space-y-2 border-t border-[#DFE8DF] pt-3 text-xs">
                      {CITIZEN_GLOSSARY.map((item) => (
                        <div key={item.term}>
                          <dt className="font-semibold text-[#183A34]">{item.term}</dt>
                          <dd className="text-[#52645D]">{item.short}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                <div className="rounded-2xl border border-[#2D5A4E] bg-[#183A34] p-5 text-[#FAF9F5] lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#FFFFFF]">
                      <CheckCircle2 className="h-4 w-4 text-[#C9EA58]" />
                      What Should I Do?
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRunAnalysis()}
                        disabled={!snapshot || analysisLoading}
                        className="rounded-lg border border-[#346558] bg-[#21463D] px-2.5 py-1 text-[11px] font-semibold text-[#FAF9F5] transition hover:bg-[#2B594E] disabled:opacity-60"
                      >
                        {analysisLoading ? 'Checking...' : 'Run AI Analysis'}
                      </button>
                      <Link
                        to="/analyst"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#C9EA58] px-3 py-1 text-[11px] font-bold text-[#183A34] hover:bg-[#d7f170]"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        Ask CityShield
                      </Link>
                    </div>
                  </div>

                  <ul className="mt-3 space-y-2 text-xs">
                    {citizenActions.map((act) => (
                      <li
                        key={act.title}
                        className="rounded-xl border border-[#2D5A4E] bg-[#21463D] px-3.5 py-2.5"
                      >
                        <p className="font-semibold text-[#FFFFFF]">{act.title}</p>
                        <p className="mt-0.5 text-[#DFE8DF]">{act.reason}</p>
                      </li>
                    ))}
                  </ul>

                  {analysis && (
                    <div className="mt-4 rounded-xl bg-[#FFFFFF] p-4 text-[#263531]">
                      <InsightPanel analysis={analysis} showPromptDetails={false} />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* Section B — Primary 3D City Map (2/3) + AREA INTELLIGENCE Inspector (1/3) */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#183A34]">
                {viewMode === 'simple'
                  ? 'Explore the 3D City Map'
                  : '3D Urban Geography & Click-to-Inspect Observatory'}
              </h2>
              <p className="text-xs text-[#52645D]">
                Click any building, road, or park on the map to see local conditions and traffic at that exact spot.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill tone="mineral">MapLibre GL • OpenFreeMap / OSM</StatusPill>
              <StatusPill tone={trafficHealth?.configured ? 'jade' : 'coral'}>
                {trafficHealth?.configured ? 'TomTom Traffic Active' : 'Traffic Key Unset'}
              </StatusPill>
            </div>
          </div>

          <LocationMap
            markers={[
              {
                location: snapshot?.location ?? selectedLocation,
                subtitle: snapshot
                  ? `Temp: ${w?.temperature_2m?.value ?? 'Unavailable'} °C • CAMS PM2.5: ${aq?.pm2_5?.value ?? 'Unavailable'} µg/m³`
                  : 'Loading coordinates...',
              },
            ]}
            heightClass="h-[420px] sm:h-[490px] lg:h-[600px]"
            onInspectCoordinate={(coords, meta) => void inspectMapPoint(coords, meta)}
            inspectedPoint={activePoint}
            historyPoints={selectionHistory}
            trafficConfigured={Boolean(trafficHealth?.configured)}
            trafficHealthStatus={trafficHealth?.status}
            onSelectHistoryPoint={selectHistoryPoint}
          />
        </div>

        <AreaIntelligencePanel
          activePoint={activePoint}
          pointLoading={pointLoading}
          pointError={pointError}
          trafficHealth={trafficHealth}
          citySnapshotLoading={snapshotLoading}
          citySnapshotError={snapshotError}
          onRefreshCity={() => void refreshSnapshot(true)}
          onRefreshPoint={(pt) =>
            void inspectMapPoint(
              { latitude: pt.latitude, longitude: pt.longitude },
              pt.featureMeta,
              true
            )
          }
          onClearPoint={clearActivePoint}
        />
      </section>

      {/* Section B2 — Session Selection History & Cross-Area Compare Launcher */}
      <SelectionHistoryBar
        history={selectionHistory}
        activePointId={activePoint?.id ?? null}
        selectedLocation={selectedLocation}
        onSelect={selectHistoryPoint}
        onRemove={removeHistoryPoint}
        onPrepareComparison={setComparisonPrefill}
      />

      {/* Detailed Technical Strips, Charts & Evidence Audit (Visible in Detailed View) */}
      {viewMode === 'detailed' && (
        <>
      {/* Section C — Asymmetric Environmental Signal Strips */}
      <section className="space-y-6">
        {/* Weather Telemetry Strip */}
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#183A34]">
                Current Meteorological Signals
              </h2>
              <p className="text-xs text-[#52645D]">
                Modelled current conditions from Open-Meteo NWP assimilation — distinct from upcoming hourly forecasts.
              </p>
            </div>
            {snapshot && (
              <StatusPill tone={snapshot.sources.weather?.available ? 'jade' : 'red'}>
                {snapshot.sources.weather?.available
                  ? `Weather API Live (${snapshot.is_cached ? 'Cached' : 'Fresh'})`
                  : 'Weather API Unavailable'}
              </StatusPill>
            )}
          </div>

          {snapshotLoading && !snapshot ? (
            <div className="rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-6">
              <LoadingSkeleton rows={3} />
            </div>
          ) : (
            <AnimatedContent trigger="mount" distance={12} duration={0.4}>
              <div className="grid divide-y divide-[#DFE8DF] overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] sm:grid-cols-2 sm:divide-x lg:grid-cols-4">
                <EnvironmentalSignal
                  field={w?.temperature_2m}
                  icon={<Thermometer className="h-3.5 w-3.5" />}
                  timeZone={tz}
                  trendValues={sparklines.temp}
                  accentBorder
                  subtitle={
                    w?.weather_description?.value
                      ? `Condition: ${w.weather_description.value}`
                      : undefined
                  }
                />
                <EnvironmentalSignal
                  field={w?.apparent_temperature}
                  icon={<Gauge className="h-3.5 w-3.5" />}
                  timeZone={tz}
                  trendValues={sparklines.apparent}
                  highlightTone={
                    typeof w?.apparent_temperature?.value === 'number' &&
                    w.apparent_temperature.value >= 32
                      ? 'amber'
                      : 'default'
                  }
                />
                <EnvironmentalSignal
                  field={w?.precipitation}
                  icon={<CloudRain className="h-3.5 w-3.5" />}
                  timeZone={tz}
                  trendValues={sparklines.precip}
                  highlightTone={
                    typeof w?.precipitation?.value === 'number' &&
                    w.precipitation.value >= 7.5
                      ? 'amber'
                      : 'default'
                  }
                />
                <EnvironmentalSignal
                  field={w?.relative_humidity_2m}
                  icon={<Droplets className="h-3.5 w-3.5" />}
                  timeZone={tz}
                  trendValues={sparklines.humidity}
                />
                <EnvironmentalSignal
                  field={w?.wind_speed_10m}
                  icon={<Wind className="h-3.5 w-3.5" />}
                  timeZone={tz}
                  trendValues={sparklines.wind}
                  subtitle={`Direction: ${formatCompassDirection(
                    w?.wind_direction_10m?.value
                  )}`}
                />
                <EnvironmentalSignal
                  field={w?.cloud_cover}
                  icon={<Cloud className="h-3.5 w-3.5" />}
                  timeZone={tz}
                />
                <EnvironmentalSignal
                  field={w?.wind_direction_10m}
                  icon={<Compass className="h-3.5 w-3.5" />}
                  timeZone={tz}
                />
                <EnvironmentalSignal
                  field={w?.weather_description}
                  icon={<Info className="h-3.5 w-3.5" />}
                  timeZone={tz}
                  subtitle={
                    w?.weather_code?.value !== null &&
                    w?.weather_code?.value !== undefined
                      ? `WMO Code ${w.weather_code.value}`
                      : undefined
                  }
                />
              </div>
            </AnimatedContent>
          )}
        </div>

        {/* Model-Derived Air Quality Strip */}
        {snapshot && (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#183A34]">
                  Atmospheric & Air-Quality Indicators (Model-Derived)
                </h2>
                <p className="text-xs text-[#52645D]">
                  Copernicus CAMS atmospheric model grid estimates via Open-Meteo — NOT physical station readings or India CPCB AQI.
                </p>
              </div>
              <StatusPill tone={snapshot.sources.air_quality?.available ? 'emerald' : 'red'}>
                {snapshot.sources.air_quality?.available
                  ? 'CAMS Model Available'
                  : 'Air Quality API Unavailable'}
              </StatusPill>
            </div>

            <div className="grid divide-y divide-[#DFE8DF] overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] sm:grid-cols-2 sm:divide-x lg:grid-cols-4">
              <EnvironmentalSignal
                field={aq?.pm2_5}
                timeZone={tz}
                trendValues={sparklines.pm25}
                accentBorder
                subtitle="WHO 24h reference: 15 µg/m³"
                highlightTone={
                  typeof aq?.pm2_5?.value === 'number' && aq.pm2_5.value > 35
                    ? 'red'
                    : typeof aq?.pm2_5?.value === 'number' && aq.pm2_5.value > 15
                      ? 'amber'
                      : 'default'
                }
              />
              <EnvironmentalSignal
                field={aq?.pm10}
                timeZone={tz}
                trendValues={sparklines.pm10}
              />
              <EnvironmentalSignal
                field={aq?.european_aqi}
                timeZone={tz}
                decimals={0}
                trendValues={sparklines.eaqi}
                subtitle={describeEuropeanAqi(aq?.european_aqi?.value)}
              />
              <EnvironmentalSignal
                field={aq?.us_aqi}
                timeZone={tz}
                decimals={0}
                subtitle={describeUsAqi(aq?.us_aqi?.value)}
              />
              <EnvironmentalSignal field={aq?.nitrogen_dioxide} timeZone={tz} />
              <EnvironmentalSignal field={aq?.ozone} timeZone={tz} />
              <EnvironmentalSignal field={aq?.sulphur_dioxide} timeZone={tz} />
              <EnvironmentalSignal field={aq?.carbon_monoxide} timeZone={tz} />
            </div>
          </div>
        )}
      </section>

      {/* Section D — Full-Width Forecast Experience */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#183A34]">
              Hourly Environmental Forecast ({forecastWindowHours} Hours)
            </h2>
            <p className="text-xs text-[#52645D]">
              Forecast projections separated explicitly from current-condition telemetry.
            </p>
          </div>
          <StatusPill tone="sage">Forecast Horizon: {forecastWindowHours}h</StatusPill>
        </div>
        <ForecastTimeline
          hourly={snapshot?.hourly_forecast ?? []}
          hourlyUnits={snapshot?.hourly_units ?? {}}
          windowHours={forecastWindowHours}
          onWindowChange={setForecastWindowHours}
          timeZone={tz}
          loading={snapshotLoading && !snapshot}
        />
      </section>

      {/* Detailed Technical Analytics: Gauges, Pollutant Bars & Traffic */}
      {snapshot && (
        <section className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <AqiGauge
              usAqiField={aq?.us_aqi}
              euAqiField={aq?.european_aqi}
              timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
            />
            <PollutantComparisonChart
              aqFields={aq}
              timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
            />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <HumidityGaugeCard
              humidityField={w?.relative_humidity_2m}
              hourly={snapshot.hourly_forecast}
              windowHours={forecastWindowHours}
              timeZone={tz}
              timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
            />
            <WindCompassCard
              windSpeedField={w?.wind_speed_10m}
              windDirField={w?.wind_direction_10m}
              hourly={snapshot.hourly_forecast}
              windowHours={forecastWindowHours}
              timeZone={tz}
              timestampLabel={formatTimestamp(snapshot.retrieved_at, tz)}
            />
            <TrafficSpeedChart
              segment={activePoint?.trafficSegment ?? null}
              incidents={activePoint?.incidents ?? null}
              trafficHealth={trafficHealth}
              timeZone={tz}
            />
          </div>
        </section>
      )}

      {/* Section E — Verdant Evergreen Editorial AI Environmental Intelligence Panel */}
      <GlareHover
        glareColor="#C9EA58"
        glareOpacity={0.07}
        borderRadius="18px"
        width="100%"
        className="block"
      >
        <section className="w-full overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF]">
          <div className="flex flex-col justify-between gap-4 bg-[#183A34] px-6 py-5 text-[#FAF9F5] md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#C9EA58]" />
                <h2 className="font-display text-base font-bold text-[#FFFFFF]">
                  AI Environmental Intelligence & Decision Support
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#DFE8DF]">
                Generates evidence-cited interpretations and recommendations calibrated for “{activity}”.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Prompt Strategy"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as PromptStrategy)}
                className="rounded-xl border border-[#346558] bg-[#21463D] px-3 py-2 text-xs font-medium text-[#FAF9F5] focus:border-[#C9EA58] focus:outline-none"
              >
                <option value="evidence_grounded">
                  Strategy C — Evidence-Grounded
                </option>
                <option value="structured">
                  Strategy B — Structured Context
                </option>
                <option value="basic">Strategy A — Basic Prompt</option>
              </select>

              <button
                type="button"
                onClick={() => void handleRunAnalysis()}
                disabled={!snapshot || analysisLoading}
                className="cs-btn-citron inline-flex items-center gap-2 px-4 py-2.5 text-xs disabled:opacity-60"
              >
                <Sparkles
                  className={`h-3.5 w-3.5 ${analysisLoading ? 'animate-pulse' : ''}`}
                />
                {analysisLoading ? 'Analysing Snapshot...' : 'Run AI Analysis'}
              </button>
            </div>
          </div>

          <div className="p-6">
            {analysisLoading && (
              <div className="cs-surface-sage p-6">
                <p className="mb-3 text-xs font-semibold text-[#16806A]">
                  Evaluating environmental snapshot against {strategy} prompt rules...
                </p>
                <LoadingSkeleton rows={4} />
              </div>
            )}

            {analysisError && (
              <ErrorBanner
                title="AI Analysis Error"
                message={analysisError}
                onRetry={() => void handleRunAnalysis()}
              />
            )}

            {!analysisLoading && !analysisError && analysis && (
              <InsightPanel analysis={analysis} showPromptDetails />
            )}

            {!analysisLoading && !analysisError && !analysis && (
              <div className="cs-surface-porcelain flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="text-xs">
                  <p className="font-semibold text-[#263531]">
                    Ready to analyse{' '}
                    {formatLocationLabel(snapshot?.location ?? selectedLocation)}
                  </p>
                  <p className="mt-1 text-[#52645D]">
                    Click “Run AI Analysis” to evaluate current conditions and the {forecastWindowHours}-hour forecast for “{activity}”.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRunAnalysis()}
                  disabled={!snapshot}
                  className="cs-btn-secondary shrink-0 px-4 py-2 text-xs text-[#16806A]"
                >
                  Analyse Now
                </button>
              </div>
            )}
          </div>
        </section>
      </GlareHover>

      {/* Section F — Collapsible Data Provenance Audit */}
      {snapshot && <EvidenceDrawer snapshot={snapshot} />}
        </>
      )}
    </PageTransition>
  );
}
