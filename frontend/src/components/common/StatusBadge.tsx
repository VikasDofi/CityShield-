import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PillTone =
  | 'evergreen'
  | 'citron'
  | 'jade'
  | 'emerald'
  | 'lime'
  | 'mineral'
  | 'sage'
  | 'champagne'
  | 'amber'
  | 'coral'
  | 'red';

const TONE_CLASSES: Record<PillTone, string> = {
  evergreen: 'bg-[#183A34] text-[#FAF9F5] border-[#21463D]',
  citron: 'bg-[#C9EA58] text-[#183A34] border-[#B2D341]',
  jade: 'bg-[#16806A]/10 text-[#16806A] border-[#16806A]/30',
  emerald: 'bg-[#E5ECE6] text-[#183A34] border-[#C9D8CC]',
  lime: 'bg-[#C9EA58] text-[#183A34] border-[#B2D341]',
  mineral: 'bg-[#F7F5EF] text-[#52645D] border-[#DFE8DF]',
  sage: 'bg-[#EAEFE9] text-[#263531] border-[#D3E0D4]',
  champagne: 'bg-[#E27B5B]/10 text-[#9B492E] border-[#E27B5B]/35',
  amber: 'bg-[#E27B5B]/12 text-[#9B492E] border-[#E27B5B]/38',
  coral: 'bg-[#E27B5B]/14 text-[#9B492E] border-[#E27B5B]/45',
  red: 'bg-[#B42336]/10 text-[#B42336] border-[#B42336]/30',
};

interface StatusPillProps {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
}

/**
 * Compact editorial status pill calibrated to the Verdant Atelier 60-30-10 system.
 */
export function StatusPill({
  tone = 'mineral',
  children,
  className = '',
}: StatusPillProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-tight',
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/** Alias preserved for backwards compatibility across existing modules and tests. */
export const StatusBadge = StatusPill;

export function DataTypeBadge({ dataType }: { dataType: string }) {
  if (dataType === 'unavailable') {
    return <StatusPill tone="coral">Unavailable</StatusPill>;
  }
  if (dataType === 'forecast') {
    return <StatusPill tone="sage">Forecast</StatusPill>;
  }
  if (dataType === 'derived') {
    return <StatusPill tone="mineral">Derived</StatusPill>;
  }
  if (dataType === 'observation') {
    return <StatusPill tone="jade">Observation</StatusPill>;
  }
  return <StatusPill tone="emerald">Modelled Current</StatusPill>;
}
