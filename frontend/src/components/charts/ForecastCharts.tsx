import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CloudRain } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartLegend } from '@/components/charts/ChartLegend';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import { EmptyState, LoadingSkeleton } from '@/components/common/Feedback';
import type { HourlyForecastPoint } from '@/types/environment';
import {
  type AqiStandard,
  buildForecastSeries,
  summarizeAqTrend,
  summarizeRainOutlook,
  summarizeTemperatureTrend,
} from '@/utils/chartTransforms';

interface ForecastChartUnitProps {
  hourly: HourlyForecastPoint[];
  hourlyUnits: Record<string, string>;
  windowHours: number;
  onWindowChange?: (hours: number) => void;
  timeZone?: string | null;
  timestampLabel?: string | null;
  loading?: boolean;
  compact?: boolean;
}

const AXIS_TICK = { fontSize: 11, fill: '#52645D' };
const GRID_STROKE = '#E4ECE5';

function toggleSeriesKey(set: Set<string>, key: string): Set<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function TemperatureTrendChart({
  hourly,
  hourlyUnits,
  windowHours,
  onWindowChange,
  timeZone,
  timestampLabel,
  loading = false,
  compact = false,
}: ForecastChartUnitProps) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const chartData = useMemo(
    () => buildForecastSeries(hourly, windowHours, timeZone),
    [hourly, windowHours, timeZone]
  );
  const insight = useMemo(() => summarizeTemperatureTrend(chartData), [chartData]);
  const tempUnit = hourlyUnits.temperature_2m || '°C';
  const hasAny = chartData.some(
    (d) => d.temperature_2m !== null || d.apparent_temperature !== null
  );

  const tableRows = useMemo(
    () =>
      chartData.map((pt) => ({
        hour: pt.hourLabel,
        temp: pt.temperature_2m,
        feels: pt.apparent_temperature,
        iso: pt.time,
      })),
    [chartData]
  );

  return (
    <ChartCard
      id="weather-intelligence-section"
      title="How the Temperature Changes"
      subtitle="See whether the day is expected to become warmer or cooler."
      meaningExplanation="Solid green line shows forecast air temperature; dashed coral line shows 'feels like' apparent temperature combining warmth, humidity, and wind."
      sourceLabel="Forecast Model"
      sourceTone="sage"
      timestampLabel={timestampLabel}
      windowHours={windowHours}
      onWindowChange={onWindowChange}
      insight={insight}
      tableColumns={[
        { key: 'hour', label: 'Local Time' },
        { key: 'temp', label: 'Air Temp', unit: tempUnit },
        { key: 'feels', label: 'Feels Like', unit: tempUnit },
        { key: 'iso', label: 'Timestamp' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-temperature-${windowHours}h.csv`}
      loading={loading}
    >
      {!hasAny ? (
        <EmptyChartState
          title="Temperature forecast unavailable"
          description="No hourly temperature values were returned for this location."
          heightClass={compact ? 'h-48' : 'h-60'}
        />
      ) : (
        <div>
          <div className={compact ? 'h-52 w-full' : 'h-60 w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="csTempGradJade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16806A" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#16806A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                <XAxis dataKey="hourLabel" tick={AXIS_TICK} stroke="#DFE8DF" />
                <YAxis
                  tick={AXIS_TICK}
                  unit={` ${tempUnit}`}
                  width={54}
                  stroke="#DFE8DF"
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      unitMap={{
                        temperature_2m: tempUnit,
                        apparent_temperature: tempUnit,
                      }}
                      sourceNote="Open-Meteo hourly forecast"
                    />
                  }
                />
                {!hidden.has('temperature_2m') && (
                  <Area
                    type="monotone"
                    dataKey="temperature_2m"
                    name="Temperature"
                    stroke="#16806A"
                    strokeWidth={2.2}
                    fill="url(#csTempGradJade)"
                    connectNulls={false}
                  />
                )}
                {!hidden.has('apparent_temperature') && (
                  <Line
                    type="monotone"
                    dataKey="apparent_temperature"
                    name="Feels Like"
                    stroke="#E27B5B"
                    strokeDasharray="4 4"
                    strokeWidth={1.8}
                    dot={false}
                    connectNulls={false}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend
            items={[
              { key: 'temperature_2m', label: `Temperature (${tempUnit})`, color: '#16806A' },
              {
                key: 'apparent_temperature',
                label: `Feels like (${tempUnit})`,
                color: '#E27B5B',
                dashed: true,
              },
            ]}
            hiddenKeys={hidden}
            onToggle={(key) => setHidden((prev) => toggleSeriesKey(prev, key))}
          />
        </div>
      )}
    </ChartCard>
  );
}

export function RainfallForecastChart({
  hourly,
  hourlyUnits,
  windowHours,
  onWindowChange,
  timeZone,
  timestampLabel,
  loading = false,
  compact = false,
}: ForecastChartUnitProps) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const chartData = useMemo(
    () => buildForecastSeries(hourly, windowHours, timeZone),
    [hourly, windowHours, timeZone]
  );
  const insight = useMemo(() => summarizeRainOutlook(chartData), [chartData]);
  const rainUnit = hourlyUnits.precipitation || 'mm';
  const hasAny = chartData.some(
    (d) => d.precipitation !== null || d.precipitation_probability !== null
  );

  const tableRows = useMemo(
    () =>
      chartData.map((pt) => ({
        hour: pt.hourLabel,
        rain: pt.precipitation,
        prob: pt.precipitation_probability,
        iso: pt.time,
      })),
    [chartData]
  );

  return (
    <ChartCard
      id="rain-chart-section"
      title="When Could It Rain?"
      subtitle="Hourly rainfall volume (bars, mm) paired cleanly with chance of rain (line, %)."
      meaningExplanation="Bars show expected rain intensity in millimetres per hour on the left axis. The line shows how likely measurable rain is during each hour (0–100% on the right axis) — 40% probability means a 4-in-10 chance of rain during that hour, not 40% of the day raining."
      sourceLabel="Forecast Model"
      sourceTone="sage"
      timestampLabel={timestampLabel}
      windowHours={windowHours}
      onWindowChange={onWindowChange}
      insight={insight}
      tableColumns={[
        { key: 'hour', label: 'Local Time' },
        { key: 'rain', label: 'Rainfall', unit: rainUnit },
        { key: 'prob', label: 'Rain Chance', unit: '%' },
        { key: 'iso', label: 'Timestamp' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-rainfall-${windowHours}h.csv`}
      loading={loading}
    >
      {!hasAny ? (
        <EmptyChartState
          icon={<CloudRain className="h-4 w-4" />}
          title="Precipitation forecast unavailable"
          description="No hourly rainfall or probability values were returned."
          heightClass={compact ? 'h-48' : 'h-60'}
        />
      ) : (
        <div>
          <div className={compact ? 'h-52 w-full' : 'h-60 w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                <XAxis dataKey="hourLabel" tick={AXIS_TICK} stroke="#DFE8DF" />
                <YAxis
                  yAxisId="rain"
                  tick={AXIS_TICK}
                  unit={` ${rainUnit}`}
                  width={52}
                  stroke="#DFE8DF"
                />
                <YAxis
                  yAxisId="prob"
                  orientation="right"
                  domain={[0, 100]}
                  tick={AXIS_TICK}
                  unit="%"
                  width={42}
                  stroke="#DFE8DF"
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      unitMap={{
                        precipitation: rainUnit,
                        precipitation_probability: '%',
                      }}
                      sourceNote="Open-Meteo hourly precipitation outlook"
                    />
                  }
                />
                {!hidden.has('precipitation') && (
                  <Bar
                    yAxisId="rain"
                    dataKey="precipitation"
                    name="Rainfall Amount"
                    fill="#16806A"
                    radius={[4, 4, 0, 0]}
                  />
                )}
                {!hidden.has('precipitation_probability') && (
                  <Line
                    yAxisId="prob"
                    type="monotone"
                    dataKey="precipitation_probability"
                    name="Rain Probability"
                    stroke="#183A34"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend
            items={[
              { key: 'precipitation', label: `Rainfall (${rainUnit})`, color: '#16806A' },
              {
                key: 'precipitation_probability',
                label: 'Rain Probability (%)',
                color: '#183A34',
              },
            ]}
            hiddenKeys={hidden}
            onToggle={(key) => setHidden((prev) => toggleSeriesKey(prev, key))}
          />
        </div>
      )}
    </ChartCard>
  );
}

export function ParticulateForecastChart({
  hourly,
  hourlyUnits,
  windowHours,
  onWindowChange,
  timeZone,
  timestampLabel,
  loading = false,
}: ForecastChartUnitProps) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const chartData = useMemo(
    () => buildForecastSeries(hourly, windowHours, timeZone),
    [hourly, windowHours, timeZone]
  );
  const pmUnit = hourlyUnits.pm2_5 || 'µg/m³';
  const insight = useMemo(() => summarizeAqTrend(chartData), [chartData]);
  const hasAny = chartData.some((d) => d.pm2_5 !== null || d.pm10 !== null);

  const tableRows = useMemo(
    () =>
      chartData.map((pt) => ({
        hour: pt.hourLabel,
        pm25: pt.pm2_5,
        pm10: pt.pm10,
        iso: pt.time,
      })),
    [chartData]
  );

  return (
    <ChartCard
      title="How Fine Dust (PM2.5 & PM10) Changes"
      subtitle={`Copernicus CAMS modelled particle concentrations (${pmUnit}).`}
      meaningExplanation="Plots PM2.5 and PM10 separately from AQI index points because particle mass (µg/m³) uses a different scale than AQI tiers."
      sourceLabel="Modelled AQ Forecast"
      sourceTone="mineral"
      timestampLabel={timestampLabel}
      windowHours={windowHours}
      onWindowChange={onWindowChange}
      insight={insight}
      tableColumns={[
        { key: 'hour', label: 'Local Time' },
        { key: 'pm25', label: 'PM2.5', unit: pmUnit },
        { key: 'pm10', label: 'PM10', unit: pmUnit },
        { key: 'iso', label: 'Timestamp' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-particulates-${windowHours}h.csv`}
      loading={loading}
    >
      {!hasAny ? (
        <EmptyChartState
          title="Particulate trend unavailable"
          description="Copernicus CAMS did not return hourly PM2.5 or PM10 values."
        />
      ) : (
        <div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                <XAxis dataKey="hourLabel" tick={AXIS_TICK} stroke="#DFE8DF" />
                <YAxis
                  tick={AXIS_TICK}
                  unit={` ${pmUnit}`}
                  width={62}
                  stroke="#DFE8DF"
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      unitMap={{ pm2_5: pmUnit, pm10: pmUnit }}
                      sourceNote="Copernicus CAMS modelled forecast (not street sensors)"
                    />
                  }
                />
                {!hidden.has('pm2_5') && (
                  <Line
                    type="monotone"
                    dataKey="pm2_5"
                    name="PM2.5"
                    stroke="#16806A"
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls={false}
                  />
                )}
                {!hidden.has('pm10') && (
                  <Line
                    type="monotone"
                    dataKey="pm10"
                    name="PM10"
                    stroke="#E27B5B"
                    strokeWidth={1.8}
                    dot={false}
                    connectNulls={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend
            items={[
              { key: 'pm2_5', label: `PM2.5 (${pmUnit})`, color: '#16806A' },
              { key: 'pm10', label: `PM10 (${pmUnit})`, color: '#E27B5B' },
            ]}
            hiddenKeys={hidden}
            onToggle={(key) => setHidden((prev) => toggleSeriesKey(prev, key))}
          />
        </div>
      )}
    </ChartCard>
  );
}

export function AqiTrendChart({
  hourly,
  windowHours,
  onWindowChange,
  timeZone,
  timestampLabel,
  loading = false,
}: Omit<ForecastChartUnitProps, 'hourlyUnits'>) {
  const [standard, setStandard] = useState<AqiStandard>('us_aqi');
  const chartData = useMemo(
    () => buildForecastSeries(hourly, windowHours, timeZone),
    [hourly, windowHours, timeZone]
  );
  const unitLabel = standard === 'us_aqi' ? 'US AQI' : 'EAQI';
  const hasAny = chartData.some((d) =>
    standard === 'us_aqi' ? d.us_aqi !== null : d.european_aqi !== null
  );

  const tableRows = useMemo(
    () =>
      chartData.map((pt) => ({
        hour: pt.hourLabel,
        aqi: standard === 'us_aqi' ? pt.us_aqi : pt.european_aqi,
        iso: pt.time,
      })),
    [chartData, standard]
  );

  return (
    <ChartCard
      title={`Modelled ${unitLabel} Trend (${windowHours}h)`}
      subtitle="Hourly AQI trajectory strictly separated between US EPA and European EEA standards."
      meaningExplanation="Shows whether modelled air quality improves or worsens over upcoming hours. Switch cleanly between US AQI and European AQI without mixing them on one axis."
      sourceLabel="Modelled AQ Forecast"
      sourceTone="mineral"
      timestampLabel={timestampLabel}
      windowHours={windowHours}
      onWindowChange={onWindowChange}
      tableColumns={[
        { key: 'hour', label: 'Local Time' },
        { key: 'aqi', label: unitLabel },
        { key: 'iso', label: 'Timestamp' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-${standard}-trend-${windowHours}h.csv`}
      loading={loading}
      headerActions={
        <div
          className="inline-flex rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-0.5 text-[10.5px]"
          role="group"
          aria-label="Select forecast AQI scale"
        >
          <button
            type="button"
            onClick={() => setStandard('us_aqi')}
            className={`rounded-md px-2 py-0.5 font-semibold ${
              standard === 'us_aqi'
                ? 'bg-[#183A34] text-[#C9EA58]'
                : 'text-[#52645D]'
            }`}
          >
            US AQI
          </button>
          <button
            type="button"
            onClick={() => setStandard('european_aqi')}
            className={`rounded-md px-2 py-0.5 font-semibold ${
              standard === 'european_aqi'
                ? 'bg-[#183A34] text-[#C9EA58]'
                : 'text-[#52645D]'
            }`}
          >
            EU AQI
          </button>
        </div>
      }
    >
      {!hasAny ? (
        <EmptyChartState
          title={`${unitLabel} forecast unavailable`}
          description={`Copernicus CAMS did not return hourly ${unitLabel} points.`}
        />
      ) : (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="hourLabel" tick={AXIS_TICK} stroke="#DFE8DF" />
              <YAxis tick={AXIS_TICK} width={44} stroke="#DFE8DF" />
              <Tooltip
                content={
                  <ChartTooltip
                    unitMap={{
                      us_aqi: 'US AQI',
                      european_aqi: 'EAQI',
                    }}
                    sourceNote="Copernicus CAMS modelled index"
                  />
                }
              />
              <Area
                type="monotone"
                dataKey={standard}
                name={unitLabel}
                stroke="#183A34"
                fill="#16806A"
                fillOpacity={0.14}
                strokeWidth={2}
                connectNulls={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}

/**
 * Full Detailed View forecast multi-chart timeline preserving existing layout API + upgrading every chart.
 */
export function ForecastTimeline({
  hourly,
  hourlyUnits,
  windowHours,
  onWindowChange,
  timeZone,
  loading = false,
}: ForecastChartUnitProps) {
  const [hiddenHumWind, setHiddenHumWind] = useState<Set<string>>(() => new Set());
  const chartData = useMemo(
    () => buildForecastSeries(hourly, windowHours, timeZone),
    [hourly, windowHours, timeZone]
  );

  if (loading) {
    return (
      <div className="grid gap-5 lg:grid-cols-2">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="cs-card p-5">
            <LoadingSkeleton rows={4} />
          </div>
        ))}
      </div>
    );
  }

  if (chartData.length === 0) {
    return (
      <EmptyState
        icon={<CloudRain className="h-5 w-5" />}
        title="Hourly forecast data unavailable"
        description="The upstream forecast series returned no hourly data points for the selected location."
      />
    );
  }

  const windUnit = hourlyUnits.wind_speed_10m || 'km/h';

  return (
    <div className="space-y-4">
      {onWindowChange && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DEE5DE] pb-3">
          <p className="text-xs text-[#66746B]">
            Showing <strong className="text-[#25342D]">{chartData.length}</strong> hourly forecast intervals from backend timeseries.
          </p>
          <div className="flex items-center gap-1.5" role="group" aria-label="Forecast range">
            {[6, 12, 24, 48].map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => onWindowChange(hrs)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition ${
                  windowHours === hrs
                    ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                    : 'border-[#DFE8DF] bg-[#FAF9F5] text-[#52645D] hover:border-[#16806A]/45 hover:text-[#263531]'
                }`}
              >
                {hrs}h
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <TemperatureTrendChart
          hourly={hourly}
          hourlyUnits={hourlyUnits}
          windowHours={windowHours}
          timeZone={timeZone}
        />

        <RainfallForecastChart
          hourly={hourly}
          hourlyUnits={hourlyUnits}
          windowHours={windowHours}
          timeZone={timeZone}
        />

        <ChartCard
          title={`Humidity & Wind Speed Trends (${windowHours}h)`}
          subtitle={`Relative humidity (%) and 10m wind speed (${windUnit}).`}
          sourceLabel="Forecast"
          sourceTone="sage"
          tableColumns={[
            { key: 'hourLabel', label: 'Local Time' },
            { key: 'relative_humidity_2m', label: 'Humidity', unit: '%' },
            { key: 'wind_speed_10m', label: 'Wind Speed', unit: windUnit },
          ]}
          tableRows={chartData.map((r) => ({
            hourLabel: r.hourLabel,
            relative_humidity_2m: r.relative_humidity_2m,
            wind_speed_10m: r.wind_speed_10m,
          }))}
          csvFilename={`cityshield-humidity-wind-${windowHours}h.csv`}
        >
          <div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                  <XAxis dataKey="hourLabel" tick={AXIS_TICK} stroke="#DFE8DF" />
                  <YAxis
                    yAxisId="hum"
                    domain={[0, 100]}
                    tick={AXIS_TICK}
                    unit="%"
                    width={42}
                    stroke="#DFE8DF"
                  />
                  <YAxis
                    yAxisId="wind"
                    orientation="right"
                    tick={AXIS_TICK}
                    unit={` ${windUnit}`}
                    width={58}
                    stroke="#DFE8DF"
                  />
                  <Tooltip
                    content={
                      <ChartTooltip
                        unitMap={{
                          relative_humidity_2m: '%',
                          wind_speed_10m: windUnit,
                        }}
                      />
                    }
                  />
                  {!hiddenHumWind.has('relative_humidity_2m') && (
                    <Line
                      yAxisId="hum"
                      type="monotone"
                      dataKey="relative_humidity_2m"
                      name="Humidity"
                      stroke="#16806A"
                      strokeWidth={2.2}
                      dot={false}
                      connectNulls={false}
                    />
                  )}
                  {!hiddenHumWind.has('wind_speed_10m') && (
                    <Line
                      yAxisId="wind"
                      type="monotone"
                      dataKey="wind_speed_10m"
                      name="Wind Speed"
                      stroke="#183A34"
                      strokeDasharray="3 3"
                      strokeWidth={1.8}
                      dot={false}
                      connectNulls={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend
              items={[
                { key: 'relative_humidity_2m', label: 'Humidity (%)', color: '#16806A' },
                {
                  key: 'wind_speed_10m',
                  label: `Wind (${windUnit})`,
                  color: '#183A34',
                  dashed: true,
                },
              ]}
              hiddenKeys={hiddenHumWind}
              onToggle={(key) => setHiddenHumWind((prev) => toggleSeriesKey(prev, key))}
            />
          </div>
        </ChartCard>

        <ParticulateForecastChart
          hourly={hourly}
          hourlyUnits={hourlyUnits}
          windowHours={windowHours}
          timeZone={timeZone}
        />

        <div className="lg:col-span-2">
          <AqiTrendChart
            hourly={hourly}
            windowHours={windowHours}
            timeZone={timeZone}
          />
        </div>
      </div>
    </div>
  );
}
