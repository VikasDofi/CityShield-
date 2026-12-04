import { useMemo, type ReactNode } from 'react';
import { CountUp } from '@/components/animations';
import { DataTypeBadge, StatusPill } from '@/components/common/StatusBadge';
import type { MetricField } from '@/types/environment';
import { cn } from '@/lib/utils';
import { formatTimestamp } from '@/utils/formatters';

interface SparklineProps {
  values: Array<number | null | undefined>;
  stroke?: string;
}

function MicroSparkline({ values, stroke = '#167D65' }: SparklineProps) {
  const path = useMemo(() => {
    const nums = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
    if (nums.length < 2) return null;
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const span = max - min || 1;
    const w = 68;
    const h = 22;
    return nums
      .map((val, i) => {
        const x = (i / (nums.length - 1)) * w;
        const y = h - 2 - ((val - min) / span) * (h - 4);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [values]);

  if (!path) return null;

  return (
    <svg
      width="68"
      height="22"
      viewBox="0 0 68 22"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d={path}
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface EnvironmentalSignalProps {
  field?: MetricField | null;
  icon?: ReactNode;
  subtitle?: string;
  timeZone?: string | null;
  decimals?: number;
  highlightTone?: 'default' | 'amber' | 'red';
  trendValues?: Array<number | null | undefined>;
  accentBorder?: boolean;
  className?: string;
}

/**
 * Editorial asymmetric signal readout for horizontal data strips (never a generic boxed card).
 */
export function EnvironmentalSignal({
  field,
  icon,
  subtitle,
  timeZone,
  decimals = 1,
  highlightTone = 'default',
  trendValues,
  accentBorder = false,
  className = '',
}: EnvironmentalSignalProps) {
  const isAvailable =
    field &&
    field.value !== null &&
    field.value !== undefined &&
    field.status !== 'missing' &&
    field.status !== 'invalid';

  const isNumeric = isAvailable && typeof field.value === 'number';
  const sparkStroke =
    highlightTone === 'red'
      ? '#B42336'
      : highlightTone === 'amber'
        ? '#E27B5B'
        : '#16806A';

  return (
    <article
      className={cn(
        'flex flex-col justify-between p-4 transition-colors hover:bg-[#F7F5EF]',
        accentBorder && 'border-l-2 border-l-[#16806A]',
        className
      )}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-[#52645D]">
            {icon && (
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EAEFE9] text-[#16806A]">
                {icon}
              </span>
            )}
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em]">
              {field?.label ?? 'Indicator'}
            </span>
          </div>
          {field && (
            <div className="flex flex-wrap justify-end gap-1">
              {field.status === 'stale' && <StatusPill tone="coral">Stale</StatusPill>}
              <DataTypeBadge dataType={field.data_type} />
            </div>
          )}
        </div>

        <div className="mt-3 flex items-end justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            {!isAvailable ? (
              <span className="font-display text-lg font-semibold text-[#9B492E]">
                Unavailable
              </span>
            ) : isNumeric ? (
              <>
                <span className="font-mono tabular-nums text-2xl font-bold tracking-tight text-[#183A34]">
                  <CountUp
                    to={Number(field.value)}
                    duration={0.55}
                    decimals={Number.isInteger(field.value) ? 0 : decimals}
                    trigger="load"
                  />
                </span>
                {field.unit && (
                  <span className="text-xs font-semibold text-[#16806A]">
                    {field.unit}
                  </span>
                )}
              </>
            ) : (
              <span className="font-display text-lg font-semibold tracking-tight text-[#183A34]">
                {String(field.value)}
              </span>
            )}
          </div>

          {trendValues && trendValues.length >= 2 && (
            <MicroSparkline values={trendValues} stroke={sparkStroke} />
          )}
        </div>

        {subtitle && (
          <p className="mt-1.5 text-[11px] leading-snug text-[#52645D]">
            {subtitle}
          </p>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#DFE8DF]/80 pt-2 text-[10px] text-[#8FA299]">
        <span className="truncate" title={field?.source}>
          {field?.source ?? 'Source unknown'}
        </span>
        <span className="shrink-0 font-mono tabular-nums">
          {field?.timestamp ? formatTimestamp(field.timestamp, timeZone) : 'No timestamp'}
        </span>
      </div>
    </article>
  );
}

interface PremiumMetricProps {
  label: string;
  field?: MetricField | null;
  caption?: string;
  decimals?: number;
  tone?: 'jade' | 'champagne' | 'crimson';
}

/**
 * Large architectural summary metric for hero/map companion blocks.
 */
export function PremiumMetric({
  label,
  field,
  caption,
  decimals = 1,
  tone = 'jade',
}: PremiumMetricProps) {
  const isAvailable =
    field &&
    field.value !== null &&
    field.value !== undefined &&
    field.status !== 'missing' &&
    field.status !== 'invalid';

  const numeric = isAvailable && typeof field.value === 'number';
  const accentColor =
    tone === 'crimson'
      ? 'text-[#B42336]'
      : tone === 'champagne'
        ? 'text-[#8A5B14]'
        : 'text-[#167D65]';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#66746B]">
          {label}
        </span>
        {field && <DataTypeBadge dataType={field.data_type} />}
      </div>
      <div className="flex items-baseline gap-1.5">
        {!isAvailable ? (
          <span className="font-display text-2xl font-bold text-[#8A5B14]">
            Unavailable
          </span>
        ) : numeric ? (
          <>
            <span className="font-display tabular-nums text-4xl font-extrabold tracking-tight text-[#25342D]">
              <CountUp
                to={Number(field.value)}
                duration={0.6}
                decimals={Number.isInteger(field.value) ? 0 : decimals}
                trigger="load"
              />
            </span>
            {field.unit && (
              <span className={cn('text-sm font-semibold', accentColor)}>
                {field.unit}
              </span>
            )}
          </>
        ) : (
          <span className="font-display text-2xl font-bold text-[#25342D]">
            {String(field.value)}
          </span>
        )}
      </div>
      {caption && <p className="text-xs text-[#66746B]">{caption}</p>}
    </div>
  );
}

/** Backwards-compatible wrapper for legacy imports while adopting editorial Porcelain styling. */
export const MetricCard = EnvironmentalSignal;
