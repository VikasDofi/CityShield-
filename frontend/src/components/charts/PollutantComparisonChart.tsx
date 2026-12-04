import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Factory } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { EmptyChartState } from '@/components/charts/EmptyChartState';
import type { MetricField } from '@/types/environment';
import { buildComparablePollutants } from '@/utils/chartTransforms';

interface PollutantComparisonChartProps {
  aqFields?: Record<string, MetricField> | null;
  timestampLabel?: string | null;
  loading?: boolean;
}

/**
 * Unit-compatible (µg/m³) horizontal level comparison of CAMS pollutants.
 * Never rendered as a pie/donut chart because PM10 contains PM2.5.
 */
export function PollutantComparisonChart({
  aqFields,
  timestampLabel,
  loading = false,
}: PollutantComparisonChartProps) {
  const { items, coField } = useMemo(
    () => buildComparablePollutants(aqFields, false),
    [aqFields]
  );

  const tableRows = useMemo(
    () =>
      items.map((it) => ({
        pollutant: it.label,
        concentration: it.value,
        unit: it.unit,
        reference: it.whoReference ? `${it.whoReference} ${it.unit}` : '—',
      })),
    [items]
  );

  return (
    <ChartCard
      title="Individual Pollutant Concentrations (µg/m³)"
      subtitle="Side-by-side modelled pollutant concentrations sharing identical µg/m³ units."
      meaningExplanation="Bars compare current airborne particulate and gas concentrations in micrograms per cubic metre (µg/m³). PM10 already includes PM2.5 particles, so they are compared as bars rather than slices of a whole."
      sourceLabel="Copernicus CAMS"
      sourceTone="sage"
      timestampLabel={timestampLabel}
      tableColumns={[
        { key: 'pollutant', label: 'Pollutant' },
        { key: 'concentration', label: 'Modelled Value', unit: 'µg/m³' },
        { key: 'reference', label: 'WHO 24h Reference' },
      ]}
      tableRows={tableRows}
      csvFilename="cityshield-pollutants-ugm3.csv"
      loading={loading}
    >
      {items.length === 0 ? (
        <EmptyChartState
          icon={<Factory className="h-4 w-4" />}
          title="Pollutant levels unavailable"
          description="No unit-compatible (µg/m³) pollutant measurements were returned from CAMS."
          heightClass="h-48"
        />
      ) : (
        <div className="space-y-2.5">
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={items}
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E4ECE5" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#52645D' }}
                  unit=" µg/m³"
                  stroke="#DFE8DF"
                />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: '#183A34', fontWeight: 600 }}
                  width={84}
                  stroke="#DFE8DF"
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      unitMap={{ value: 'µg/m³' }}
                      sourceNote="Note: PM10 includes the PM2.5 fine particle fraction."
                    />
                  }
                />
                <Bar
                  dataKey="value"
                  name="Concentration"
                  radius={[0, 6, 6, 0]}
                  barSize={18}
                >
                  {items.map((item) => {
                    const overRef =
                      item.whoReference !== undefined && item.value > item.whoReference;
                    return (
                      <Cell
                        key={item.key}
                        fill={overRef ? '#E27B5B' : '#16806A'}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {coField && coField.status === 'valid' && typeof coField.value === 'number' && (
            <p className="text-[11px] text-[#52645D]">
              Carbon Monoxide (CO, plotted separately due to scale):{' '}
              <strong className="font-mono text-[#183A34]">
                {coField.value} {coField.unit || 'µg/m³'}
              </strong>
              .
            </p>
          )}
        </div>
      )}
    </ChartCard>
  );
}
