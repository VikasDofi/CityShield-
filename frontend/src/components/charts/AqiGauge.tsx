import { useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Wind } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import { StatusPill } from '@/components/common/StatusBadge';
import type { MetricField } from '@/types/environment';
import { type AqiStandard, normalizeAqiScale } from '@/utils/chartTransforms';

interface AqiGaugeProps {
  usAqiField?: MetricField | null;
  euAqiField?: MetricField | null;
  timestampLabel?: string | null;
  loading?: boolean;
  defaultStandard?: AqiStandard;
}

/**
 * Radial segmented AQI gauge keeping US EPA (0-500) and European EEA (0-120) scales strictly separate.
 */
export function AqiGauge({
  usAqiField,
  euAqiField,
  timestampLabel,
  loading = false,
  defaultStandard = 'us_aqi',
}: AqiGaugeProps) {
  const [standard, setStandard] = useState<AqiStandard>(defaultStandard);

  const rawValue = useMemo(() => {
    const field = standard === 'us_aqi' ? usAqiField : euAqiField;
    return field && field.status === 'valid' && typeof field.value === 'number'
      ? field.value
      : null;
  }, [standard, usAqiField, euAqiField]);

  const info = useMemo(() => normalizeAqiScale(standard, rawValue), [standard, rawValue]);

  const gaugeSlices = useMemo(() => {
    if (info.value === null) return [];
    const clamped = Math.min(Math.max(info.value, 0), info.maxScale);
    const remainder = Math.max(0, info.maxScale - clamped);
    return [
      {
        name: `${info.standardLabel}: ${info.category}`,
        value: Math.max(clamped, 1),
        displayVal: info.value,
        fill: info.color,
      },
      {
        name: 'Remaining headroom',
        value: remainder,
        displayVal: null,
        fill: '#EAEFE9',
      },
    ];
  }, [info]);

  const tableRows = useMemo(
    () =>
      info.bands.map((b) => ({
        tier: b.label,
        range: `${b.min}–${b.max}`,
        status:
          info.value !== null && info.value >= b.min && info.value <= b.max
            ? 'Current tier'
            : '',
      })),
    [info]
  );

  const pillTone =
    info.tone === 'emerald'
      ? 'jade'
      : info.tone === 'amber'
        ? 'coral'
        : info.tone === 'rose'
          ? 'red'
          : 'mineral';

  return (
    <ChartCard
      id="air-quality-section"
      title="How Clean Is the Air?"
      subtitle={`Current air-quality reading under the ${info.standardLabel} standard.`}
      meaningExplanation="AQI summarizes pollution levels into one scale. Lower values mean cleaner breathing air. US EPA (0–500) and European EEA (0–100+) use different numeric tiers and are never mixed."
      sourceLabel="Copernicus CAMS Model"
      sourceTone={info.value !== null ? 'sage' : 'coral'}
      timestampLabel={timestampLabel}
      insight={
        info.value !== null
          ? `Air quality is ${info.category} (${Math.round(info.value)} on ${standard === 'us_aqi' ? 'US EPA' : 'European EEA'} scale). ${info.description}`
          : undefined
      }
      tableColumns={[
        { key: 'tier', label: 'Category Tier' },
        { key: 'range', label: 'Index Range' },
        { key: 'status', label: 'Active Status' },
      ]}
      tableRows={tableRows}
      csvFilename={`cityshield-aqi-${standard}.csv`}
      loading={loading}
      headerActions={
        <div
          className="inline-flex rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-0.5 text-[10.5px]"
          role="group"
          aria-label="Select AQI standard"
        >
          <button
            type="button"
            onClick={() => setStandard('us_aqi')}
            aria-pressed={standard === 'us_aqi'}
            className={`rounded-md px-2 py-0.5 font-semibold transition ${
              standard === 'us_aqi'
                ? 'bg-[#183A34] text-[#C9EA58]'
                : 'text-[#52645D] hover:text-[#183A34]'
            }`}
          >
            US AQI
          </button>
          <button
            type="button"
            onClick={() => setStandard('european_aqi')}
            aria-pressed={standard === 'european_aqi'}
            className={`rounded-md px-2 py-0.5 font-semibold transition ${
              standard === 'european_aqi'
                ? 'bg-[#183A34] text-[#C9EA58]'
                : 'text-[#52645D] hover:text-[#183A34]'
            }`}
          >
            EU AQI
          </button>
        </div>
      }
    >
      {info.value === null ? (
        <EmptyChartState
          icon={<Wind className="h-4 w-4" />}
          title={`${info.standardLabel} unavailable`}
          description="Copernicus CAMS atmospheric modelling did not supply a valid value for this index."
          heightClass="h-48"
        />
      ) : (
        <div className="space-y-3">
          <div className="relative mx-auto h-44 w-full max-w-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={gaugeSlices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="78%"
                  startAngle={180}
                  endAngle={0}
                  innerRadius={62}
                  outerRadius={84}
                  stroke="none"
                  paddingAngle={1}
                >
                  {gaugeSlices.map((slice) => (
                    <Cell key={slice.name} fill={slice.fill} />
                  ))}
                </Pie>
                <Tooltip
                  content={
                    <ChartTooltip
                      sourceNote={`${info.standardLabel} • Modelled CAMS grid`}
                    />
                  }
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="pointer-events-none absolute inset-x-0 bottom-4 flex flex-col items-center text-center">
              <span className="font-mono text-3xl font-extrabold tabular-nums text-[#183A34]">
                {Math.round(info.value)}
              </span>
              <StatusPill tone={pillTone}>{info.category}</StatusPill>
            </div>
          </div>

          <div
            className="grid grid-cols-3 gap-1.5 text-[10px] sm:grid-cols-6"
            aria-label={`${info.standardLabel} bands`}
          >
            {info.bands.map((band) => {
              const isActive =
                info.value !== null && info.value >= band.min && info.value <= band.max;
              return (
                <div
                  key={band.label}
                  className={`rounded-lg border px-1.5 py-1 text-center ${
                    isActive
                      ? 'border-[#183A34] bg-[#FFFFFF] font-bold text-[#183A34] shadow-xs'
                      : 'border-[#EAEFE9] bg-[#FFFFFF]/65 text-[#52645D]'
                  }`}
                >
                  <span
                    className="mx-auto mb-0.5 block h-1.5 w-full rounded-full"
                    style={{ backgroundColor: band.color }}
                  />
                  <span className="block truncate">{band.label}</span>
                  <span className="font-mono text-[9px] text-[#8FA299]">
                    {band.min}–{band.max}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] leading-relaxed text-[#52645D]">
            Measured using Copernicus CAMS regional air modelling — NOT physical street-corner ground sensors or India CPCB AQI.
          </p>
        </div>
      )}
    </ChartCard>
  );
}
