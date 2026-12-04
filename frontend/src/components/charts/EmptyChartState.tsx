import { BarChart3 } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyChartStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  heightClass?: string;
}

export function EmptyChartState({
  title,
  description,
  icon,
  heightClass = 'h-56',
}: EmptyChartStateProps) {
  return (
    <div
      className={`flex ${heightClass} flex-col items-center justify-center rounded-xl border border-dashed border-[#DFE8DF] bg-[#F7F5EF]/75 px-4 text-center`}
      role="status"
    >
      <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAEFE9] text-[#52645D]">
        {icon ?? <BarChart3 className="h-4 w-4" />}
      </span>
      <p className="font-display text-xs font-bold text-[#183A34]">{title}</p>
      <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-[#52645D]">
        {description}
      </p>
    </div>
  );
}
