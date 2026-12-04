import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PAD_MAP = {
  none: '',
  sm: 'p-2.5',
  md: 'p-4',
  lg: 'p-6',
};

/**
 * Warm Porcelain frosted glass container for floating map overlays and telemetry strips.
 */
export function GlassPanel({
  children,
  className = '',
  padding = 'md',
}: GlassPanelProps) {
  return (
    <div
      className={cn(
        'cs-glass rounded-2xl text-[#263531]',
        PAD_MAP[padding],
        className
      )}
    >
      {children}
    </div>
  );
}
