import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Car } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import type {
  TrafficHealthResponse,
  TrafficIncidentsResponse,
  TrafficSegmentResponse,
} from '@/types/environment';
import { describeTrafficSimple, formatTimestamp } from '@/utils/formatters';

interface TrafficSpeedChartProps {
  segment: TrafficSegmentResponse | null;
  incidents: TrafficIncidentsResponse | null;
  trafficHealth: TrafficHealthResponse | null;
  compact?: boolean;
  timeZone?: string | null;
}

const DELAY_COLORS: Record<string, string> = {
  major: '#B42336',
  moderate: '#E27B5B',
  minor: '#C59217',
  unknown: '#8FA299',
};

/**
 * Real road-speed bullet/bar comparison against free-flow speed + verified incidents.
 * Never generates fake traffic speeds or single-road pie charts.
 */
export function TrafficSpeedChart({
  segment,
  incidents,
  trafficHealth,
  compact = false,
  timeZone,
}: TrafficSpeedChartProps) {
  const simple = useMemo(
    () => describeTrafficSimple(segment, trafficHealth),
    [segment, trafficHealth]
  );

  const speedBars = useMemo(() => {
    if (
      !segment ||
      !segment.matched_road ||
      segment.current_speed_kmh === null ||
      segment.free_flow_speed_kmh === null
    ) {
      return [];
    }
    return [
      {
        metric: 'Current Speed',
        speed: segment.current_speed_kmh,
        fill:
          segment.road_closure || (segment.relative_speed ?? 1) < 0.45
            ? '#B42336'
            : (segment.relative_speed ?? 1) < 0.75
              ? '#E27B5B'
              : '#16806A',
      },
      {
        metric: 'Free-Flow Speed',
        speed: segment.free_flow_speed_kmh,
        fill: '#9FB5AC',
      },
    ];
  }, [segment]);

  const incidentCategories = useMemo(() => {
    const list = incidents?.incidents ?? [];
    if (list.length < 2) return [];
    const counts = new Map<string, number>();
    for (const item of list) {
      const key = (item.delay_magnitude || 'unknown').toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([category, count]) => ({
      category,
      count,
      fill: DELAY_COLORS[category] || '#8FA299',
    }));
  }, [incidents]);

  const pillTone =
    simple.tone === 'emerald'
      ? 'jade'
      : simple.tone === 'amber'
        ? 'coral'
        : simple.tone === 'rose'
          ? 'red'
          : 'mineral';

  const explanationSentence =
    segment?.matched_road &&
    segment.current_speed_kmh !== null &&
    segment.free_flow_speed_kmh !== null
      ? `Vehicles are currently moving at ${Math.round(segment.current_speed_kmh)} km/h compared with their usual free-flow speed of ${Math.round(segment.free_flow_speed_kmh)} km/h.`
      : simple.sentence;

  const tableRows = speedBars.map((b) => ({
    metric: b.metric,
    speed: `${b.speed} km/h`,
    road: segment?.nearest_road_name || 'Selected road',
    ratio:
      segment?.relative_speed !== null && segment?.relative_speed !== undefined
        ? `${Math.round(segment.relative_speed * 100)}%`
        : 'Unavailable',
  }));

  return (
    <ChartCard
      id="traffic-section"
      title="Road Speed vs Usual Flow"
      subtitle={
        segment?.nearest_road_name
          ? `${segment.nearest_road_name} • Live speed comparison`
          : 'Click any road on the 3D map to inspect real traffic speeds.'
      }
      meaningExplanation="Compares how fast vehicles are moving right now against the uncongested free-flow speed on the same road. When live traffic is unconfigured or a spot is off-road, no fake speeds are shown."
      sourceLabel={simple.label}
      sourceTone={pillTone}
      timestampLabel={
        segment?.retrieved_at ? formatTimestamp(segment.retrieved_at, timeZone) : null
      }
      insight={explanationSentence}
      tableColumns={
        tableRows.length > 0
          ? [
              { key: 'road', label: 'Road' },
              { key: 'metric', label: 'Measurement' },
              { key: 'speed', label: 'Speed' },
              { key: 'ratio', label: 'Relative Flow' },
            ]
          : undefined
      }
      tableRows={tableRows.length > 0 ? tableRows : undefined}
      csvFilename="cityshield-traffic-segment.csv"
    >
      {speedBars.length === 0 ? (
        <EmptyChartState
          icon={<Car className="h-4 w-4" />}
          title={simple.label}
          description={simple.sentence}
          heightClass={compact ? 'h-32' : 'h-44'}
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#183A34]">
              {segment?.nearest_road_name || 'Matched Road Segment'}
            </span>
            <div className="flex items-center gap-2">
              {segment?.relative_speed !== null &&
                segment?.relative_speed !== undefined && (
                  <span className="font-mono text-[11px] font-bold text-[#16806A]">
                    Flow ratio: {segment.relative_speed.toFixed(2)}
                  </span>
                )}
            </div>
          </div>

          <div className={compact ? 'h-28 w-full' : 'h-36 w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={speedBars}
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#52645D' }}
                  unit=" km/h"
                  stroke="#DFE8DF"
                />
                <YAxis
                  type="category"
                  dataKey="metric"
                  tick={{ fontSize: 11, fill: '#183A34', fontWeight: 600 }}
                  width={106}
                  stroke="#DFE8DF"
                />
                <Tooltip content={<ChartTooltip unitMap={{ speed: 'km/h' }} />} />
                <Bar dataKey="speed" name="Speed" radius={[0, 6, 6, 0]} barSize={18}>
                  {speedBars.map((b) => (
                    <Cell key={b.metric} fill={b.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Multi-incident breakdown donut rendered strictly when >=2 real incidents exist */}
          {incidentCategories.length > 0 && incidents && (
            <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#9B492E]">
                <AlertTriangle className="h-3.5 w-3.5" />
                Nearby Incident Breakdown ({incidents.count} verified)
              </p>
              <div className="grid items-center gap-3 sm:grid-cols-12">
                <div className="h-28 sm:col-span-5">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={incidentCategories}
                        dataKey="count"
                        nameKey="category"
                        cx="50%"
                        cy="50%"
                        innerRadius={24}
                        outerRadius={42}
                      >
                        {incidentCategories.map((entry) => (
                          <Cell key={entry.category} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip unitMap={{ count: 'incidents' }} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-1 text-[11px] sm:col-span-7">
                  {incidents.incidents.slice(0, 3).map((item) => (
                    <li key={item.incident_id} className="truncate text-[#263531]">
                      <strong className="uppercase text-[#9B492E]">
                        {item.delay_magnitude}:
                      </strong>{' '}
                      {item.description}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </ChartCard>
  );
}
