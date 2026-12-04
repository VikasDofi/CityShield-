import type { ReactNode } from 'react';

export interface TooltipPayloadItem {
  name?: string;
  value?: number | string | null;
  color?: string;
  dataKey?: string;
  unit?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string | number;
  unitMap?: Record<string, string>;
  sourceNote?: string;
  extraContent?: (label: string | number | undefined) => ReactNode;
}

/**
 * Verdant Atelier chart tooltip displaying exact numeric measurements, explicit units,
 * honest 'Unavailable' handling for null points, and source context.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  unitMap = {},
  sourceNote,
  extraContent,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="min-w-[180px] rounded-xl border border-[#DFE8DF] bg-[#FFFFFF]/96 px-3.5 py-2.5 text-xs text-[#263531] shadow-lg backdrop-blur-xs">
      {label !== undefined && (
        <p className="mb-1.5 border-b border-[#EAEFE9] pb-1 font-mono text-[11px] font-bold text-[#183A34]">
          {label}
        </p>
      )}
      <ul className="space-y-1">
        {payload.map((entry, idx) => {
          const key = String(entry.dataKey ?? entry.name ?? idx);
          const resolvedUnit = entry.unit || unitMap[key] || '';
          const valStr =
            entry.value === null || entry.value === undefined
              ? 'Unavailable'
              : typeof entry.value === 'number'
                ? `${Number.isInteger(entry.value) ? entry.value : entry.value.toFixed(1)}${resolvedUnit ? ` ${resolvedUnit}` : ''}`
                : `${entry.value}${resolvedUnit ? ` ${resolvedUnit}` : ''}`;

          return (
            <li key={key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[11px] text-[#52645D]">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color || '#16806A' }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-[#183A34]">
                {valStr}
              </span>
            </li>
          );
        })}
      </ul>
      {extraContent && extraContent(label)}
      {sourceNote && (
        <p className="mt-1.5 border-t border-[#EAEFE9] pt-1 text-[10px] text-[#8FA299]">
          {sourceNote}
        </p>
      )}
    </div>
  );
}
