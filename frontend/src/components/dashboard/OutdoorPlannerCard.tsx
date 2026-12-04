import { useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import { StatusPill } from '@/components/common/StatusBadge';
import type { HourlyForecastPoint } from '@/types/environment';
import {
  evaluateOutdoorPlanner,
  type PlannerActivity,
} from '@/utils/chartTransforms';

interface OutdoorPlannerCardProps {
  hourly: HourlyForecastPoint[];
  windowHours: number;
  timeZone?: string | null;
  timestampLabel?: string | null;
}

const ACTIVITIES: Array<{ key: PlannerActivity; label: string }> = [
  { key: 'walking', label: 'Walking' },
  { key: 'cycling', label: 'Cycling' },
  { key: 'errands', label: 'Outdoor errands' },
  { key: 'exercise', label: 'Outdoor exercise' },
];

export function OutdoorPlannerCard({
  hourly,
  windowHours,
  timeZone,
  timestampLabel,
}: OutdoorPlannerCardProps) {
  const [activity, setActivity] = useState<PlannerActivity>('walking');

  const { slots, favourableCount } = useMemo(
    () => evaluateOutdoorPlanner(hourly, windowHours, activity, timeZone),
    [hourly, windowHours, activity, timeZone]
  );

  const insight = useMemo(() => {
    if (slots.length === 0) return null;
    if (favourableCount === 0) {
      return `None of the next ${slots.length} hours meet all comfort bounds cleanly for ${activity}; check rain, warmth, or air alerts before going out.`;
    }
    const firstFav = slots.find((s) => s.status === 'Favourable');
    return `${favourableCount} of the next ${slots.length} hours look favourable for ${activity}${firstFav ? `, starting around ${firstFav.hourLabel}` : ''}.`;
  }, [slots, favourableCount, activity]);

  const tableRows = useMemo(
    () =>
      slots.map((s) => ({
        hour: s.hourLabel,
        status: s.status,
        temp: s.temperature_c !== null ? `${s.temperature_c.toFixed(1)}°C` : 'Unavailable',
        rain: s.rain_prob_pct !== null ? `${s.rain_prob_pct}%` : 'Unavailable',
        aqi: s.us_aqi !== null ? Math.round(s.us_aqi) : 'Unavailable',
        note: s.reason,
      })),
    [slots]
  );

  return (
    <ChartCard
      title="Best Time to Step Outside"
      subtitle="Transparent hour-by-hour activity outlook using documented rainfall, heat, and AQI rules — not medical advice."
      meaningExplanation="Evaluates each upcoming hour separately against rain chance (<35%), temperature comfort limits, and modelled US AQI without creating an opaque numeric score. Missing hours are marked Incomplete."
      sourceLabel="Rule-Based Planner"
      sourceTone="jade"
      timestampLabel={timestampLabel}
      insight={insight}
      tableColumns={[
        { key: 'hour', label: 'Hour' },
        { key: 'status', label: 'Outlook' },
        { key: 'temp', label: 'Temp' },
        { key: 'rain', label: 'Rain %' },
        { key: 'aqi', label: 'US AQI' },
        { key: 'note', label: 'Basis' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-outdoor-planner-${activity}.csv`}
      headerActions={
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Choose outdoor activity"
        >
          {ACTIVITIES.map((act) => (
            <button
              key={act.key}
              type="button"
              onClick={() => setActivity(act.key)}
              aria-pressed={activity === act.key}
              className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
                activity === act.key
                  ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                  : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:text-[#183A34]'
              }`}
            >
              {act.label}
            </button>
          ))}
        </div>
      }
    >
      {slots.length === 0 ? (
        <EmptyChartState
          icon={<CalendarClock className="h-4 w-4" />}
          title="Hourly planner unavailable"
          description="Upcoming hourly forecast data is required to evaluate outdoor timing."
          heightClass="h-36"
        />
      ) : (
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {slots.slice(0, 6).map((slot) => {
            const tone =
              slot.status === 'Favourable'
                ? 'jade'
                : slot.status === 'Moderate caution'
                  ? 'coral'
                  : slot.status === 'Challenging'
                    ? 'red'
                    : 'mineral';
            return (
              <div
                key={slot.time}
                className="flex flex-col justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono font-bold text-[#183A34]">
                      {slot.hourLabel}
                    </span>
                    <StatusPill tone={tone}>{slot.status}</StatusPill>
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-[#263531]">
                    {slot.temperature_c !== null
                      ? `${slot.temperature_c.toFixed(0)}°C`
                      : 'Temp —'}
                    {' • '}
                    {slot.rain_prob_pct !== null
                      ? `${slot.rain_prob_pct}% rain`
                      : 'Rain —'}
                  </p>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-snug text-[#52645D]">
                  {slot.reason}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </ChartCard>
  );
}
