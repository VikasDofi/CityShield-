import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Compass, Droplets, Navigation, Wind } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import { TrendSparkline } from '@/components/charts/TrendSparkline';
import type { HourlyForecastPoint, MetricField } from '@/types/environment';
import { buildForecastSeries } from '@/utils/chartTransforms';
import { formatCompassDirection } from '@/utils/formatters';

interface HumidityGaugeProps {
  humidityField?: MetricField | null;
  hourly: HourlyForecastPoint[];
  windowHours: number;
  timeZone?: string | null;
  timestampLabel?: string | null;
  loading?: boolean;
}

export function HumidityGaugeCard({
  humidityField,
  hourly,
  windowHours,
  timeZone,
  timestampLabel,
  loading = false,
}: HumidityGaugeProps) {
  const val =
    humidityField &&
    humidityField.status === 'valid' &&
    typeof humidityField.value === 'number'
      ? Math.min(Math.max(humidityField.value, 0), 100)
      : null;

  const series = useMemo(
    () => buildForecastSeries(hourly, Math.min(windowHours, 12), timeZone),
    [hourly, windowHours, timeZone]
  );

  const humidityInsight = useMemo(() => {
    if (val === null) return null;
    if (val < 30) return 'Dry air (<30%) — skin and throat can feel drier outdoors.';
    if (val <= 65) return 'Comfortable moisture range (30–65%) for everyday plans.';
    if (val <= 80) return 'Noticeably humid (66–80%) — warmer afternoons can feel muggy.';
    return 'Very high moisture (>80%) — sweat cools slowly outdoors.';
  }, [val]);

  const radialData = useMemo(
    () =>
      val !== null
        ? [
            { name: 'Max Scale', value: 100, fill: '#EAEFE9' },
            {
              name: 'Moisture in air',
              value: val,
              fill: val > 80 ? '#E27B5B' : '#16806A',
            },
          ]
        : [],
    [val]
  );

  return (
    <ChartCard
      title="Moisture in the Air"
      subtitle="Current relative humidity on a 0–100% saturation scale."
      meaningExplanation="Relative humidity shows how much water vapour is in the air compared with the maximum it can hold at the current temperature."
      sourceLabel="Open-Meteo NWP"
      timestampLabel={timestampLabel}
      insight={humidityInsight}
      loading={loading}
    >
      {val === null ? (
        <EmptyChartState
          icon={<Droplets className="h-4 w-4" />}
          title="Humidity unavailable"
          description="Current relative humidity reading was not returned."
          heightClass="h-44"
        />
      ) : (
        <div className="flex flex-col items-center gap-2">
          <div className="relative h-40 w-48">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart
                cx="50%"
                cy="55%"
                innerRadius="62%"
                outerRadius="95%"
                data={radialData}
                startAngle={210}
                endAngle={-30}
              >
                <RadialBar dataKey="value" cornerRadius={8} background={false} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-2 text-center">
              <span className="font-mono text-2xl font-extrabold text-[#183A34]">
                {Math.round(val)}%
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645D]">
                Humidity
              </span>
            </div>
          </div>

          {series.some((s) => s.relative_humidity_2m !== null) && (
            <div className="flex items-center gap-2 text-[11px] text-[#52645D]">
              <span>Next {series.length}h trend</span>
              <TrendSparkline
                values={series.map((s) => s.relative_humidity_2m)}
                label="Upcoming humidity trend"
              />
            </div>
          )}
        </div>
      )}
    </ChartCard>
  );
}

interface WindCompassCardProps {
  windSpeedField?: MetricField | null;
  windDirField?: MetricField | null;
  hourly: HourlyForecastPoint[];
  windowHours: number;
  timeZone?: string | null;
  timestampLabel?: string | null;
  loading?: boolean;
}

export function WindCompassCard({
  windSpeedField,
  windDirField,
  hourly,
  windowHours,
  timeZone,
  timestampLabel,
  loading = false,
}: WindCompassCardProps) {
  const speed =
    windSpeedField &&
    windSpeedField.status === 'valid' &&
    typeof windSpeedField.value === 'number'
      ? windSpeedField.value
      : null;

  const directionDeg =
    windDirField &&
    windDirField.status === 'valid' &&
    typeof windDirField.value === 'number'
      ? windDirField.value
      : null;

  const windSeries = useMemo(
    () => buildForecastSeries(hourly, Math.min(windowHours, 12), timeZone),
    [hourly, windowHours, timeZone]
  );
  const hasWindTrend = windSeries.filter((p) => p.wind_speed_10m !== null).length >= 2;

  const insight = useMemo(() => {
    if (speed === null) return null;
    if (speed < 8) return 'Calm to light breeze outdoors right now.';
    if (speed <= 20) return 'Gentle-to-moderate breeze helping disperse stagnant urban air.';
    if (speed <= 35) return 'Breezy conditions — cycling against headwinds will take extra effort.';
    return 'Strong wind speeds — secure lightweight outdoor items.';
  }, [speed]);

  return (
    <ChartCard
      title="Wind Speed & Direction"
      subtitle="10m surface wind speed with meteorological compass bearing."
      meaningExplanation="Wind direction shows where the wind is blowing from (in degrees around the compass) paired with speed in km/h."
      sourceLabel="Open-Meteo NWP"
      timestampLabel={timestampLabel}
      insight={insight}
      loading={loading}
    >
      {speed === null && directionDeg === null ? (
        <EmptyChartState
          icon={<Wind className="h-4 w-4" />}
          title="Wind telemetry unavailable"
          description="Current 10m wind speed and compass direction were not returned."
          heightClass="h-44"
        />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#EAEFE9] bg-[#FFFFFF] p-3.5">
            <div>
              <p className="font-mono text-2xl font-extrabold text-[#183A34]">
                {speed !== null ? `${speed.toFixed(1)} km/h` : 'Unavailable'}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-[#52645D]">
                <Compass className="h-3.5 w-3.5 text-[#16806A]" />
                {directionDeg !== null
                  ? `From ${formatCompassDirection(directionDeg)}`
                  : 'Direction unavailable'}
              </p>
            </div>

            {directionDeg !== null && (
              <div
                className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-[#DFE8DF] bg-[#FAF9F5]"
                role="img"
                aria-label={`Wind compass bearing ${Math.round(directionDeg)} degrees`}
              >
                <span className="absolute top-0.5 text-[8px] font-bold text-[#8FA299]">
                  N
                </span>
                <span className="absolute right-1 text-[8px] font-bold text-[#8FA299]">
                  E
                </span>
                <span className="absolute bottom-0.5 text-[8px] font-bold text-[#8FA299]">
                  S
                </span>
                <span className="absolute left-1 text-[8px] font-bold text-[#8FA299]">
                  W
                </span>
                <Navigation
                  className="h-6 w-6 text-[#16806A] transition-transform duration-300"
                  style={{ transform: `rotate(${directionDeg}deg)` }}
                />
              </div>
            )}
          </div>

          {hasWindTrend && (
            <div className="h-24 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={windSeries}
                  margin={{ top: 4, right: 6, left: -18, bottom: 0 }}
                >
                  <XAxis
                    dataKey="hourLabel"
                    tick={{ fontSize: 10, fill: '#52645D' }}
                    stroke="#DFE8DF"
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#52645D' }}
                    width={42}
                    stroke="#DFE8DF"
                  />
                  <Tooltip
                    content={
                      <ChartTooltip unitMap={{ wind_speed_10m: 'km/h' }} />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="wind_speed_10m"
                    name="Wind Speed"
                    stroke="#183A34"
                    fill="#16806A"
                    fillOpacity={0.14}
                    strokeWidth={1.8}
                    connectNulls={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </ChartCard>
  );
}
