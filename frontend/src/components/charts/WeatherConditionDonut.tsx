import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Snowflake,
  Sun,
} from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import type { HourlyForecastPoint } from '@/types/environment';
import {
  buildWeatherConditionDistribution,
  type WeatherConditionCategory,
} from '@/utils/chartTransforms';

interface WeatherConditionDonutProps {
  hourly: HourlyForecastPoint[];
  windowHours: number;
  onWindowChange?: (hours: number) => void;
  timestampLabel?: string | null;
  loading?: boolean;
}

function getCategoryIcon(category: WeatherConditionCategory) {
  switch (category) {
    case 'Clear or mostly clear':
      return <Sun className="h-3.5 w-3.5 text-[#16806A]" />;
    case 'Cloudy':
      return <Cloud className="h-3.5 w-3.5 text-[#6C847B]" />;
    case 'Rain':
      return <CloudRain className="h-3.5 w-3.5 text-[#1D5B8A]" />;
    case 'Thunderstorms':
      return <CloudLightning className="h-3.5 w-3.5 text-[#9B492E]" />;
    case 'Fog':
      return <CloudFog className="h-3.5 w-3.5 text-[#9CA8A1]" />;
    case 'Snow':
      return <Snowflake className="h-3.5 w-3.5 text-[#5C9EAD]" />;
    default:
      return <Cloud className="h-3.5 w-3.5 text-[#8FA299]" />;
  }
}

/**
 * Genuine Recharts donut grouping real WMO weather codes over the selected forecast horizon.
 */
export function WeatherConditionDonut({
  hourly,
  windowHours,
  onWindowChange,
  timestampLabel,
  loading = false,
}: WeatherConditionDonutProps) {
  const dist = useMemo(
    () => buildWeatherConditionDistribution(hourly, windowHours),
    [hourly, windowHours]
  );

  const tableRows = useMemo(
    () =>
      dist.items.map((item) => ({
        category: item.category,
        hours: item.hours,
        share: item.percentage !== null ? `${item.percentage}%` : 'Unavailable',
      })),
    [dist.items]
  );

  const insight = useMemo(() => {
    if (!dist.hasData || !dist.dominantCategory) return null;
    const top = dist.items[0];
    return `Most forecast hours (${top.hours} of ${dist.validHours} mapped hours, ${top.percentage}%) fall under "${dist.dominantCategory}".${
      dist.missingHours > 0
        ? ` (${dist.missingHours} interval(s) lacked weather codes.)`
        : ''
    }`;
  }, [dist]);

  return (
    <ChartCard
      title="What Weather Is Expected?"
      subtitle={`Breakdown of actual forecast weather codes across the next ${windowHours} hours.`}
      meaningExplanation="Each slice counts how many upcoming hours are tagged with a WMO weather category (clear sky, cloudy, rain, fog, snow, or thunderstorms). Missing weather codes are never guessed."
      sourceLabel="WMO Forecast Codes"
      sourceTone="jade"
      timestampLabel={timestampLabel}
      windowHours={windowHours}
      onWindowChange={onWindowChange}
      insight={insight}
      tableColumns={[
        { key: 'category', label: 'Weather Category' },
        { key: 'hours', label: 'Forecast Hours' },
        { key: 'share', label: 'Share of Mapped Hours' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-weather-mix-${windowHours}h.csv`}
      loading={loading}
    >
      {!dist.hasData ? (
        <EmptyChartState
          icon={<Cloud className="h-4 w-4" />}
          title="Weather-code breakdown unavailable"
          description="Hourly WMO weather codes were not returned for the selected forecast intervals."
          heightClass="h-48"
        />
      ) : (
        <div className="grid items-center gap-3 sm:grid-cols-12">
          <div className="relative h-48 sm:col-span-6">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={dist.items}
                  dataKey="hours"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {dist.items.map((entry) => (
                    <Cell key={entry.category} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={
                    <ChartTooltip
                      unitMap={Object.fromEntries(
                        dist.items.map((i) => [i.category, `hrs (${i.percentage}%)`])
                      )}
                      sourceNote={`Based on ${dist.validHours} forecast intervals`}
                    />
                  }
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-base font-extrabold text-[#183A34]">
                {dist.validHours}h
              </span>
              <span className="text-[10px] font-medium text-[#52645D]">
                window
              </span>
            </div>
          </div>

          <ul className="space-y-1.5 sm:col-span-6">
            {dist.items.map((item) => (
              <li
                key={item.category}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#EAEFE9] bg-[#FFFFFF] px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-[#263531]">
                  {getCategoryIcon(item.category)}
                  <span>{item.category}</span>
                </span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-[#183A34]">
                  {item.hours}h · {item.percentage}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
