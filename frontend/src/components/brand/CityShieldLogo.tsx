import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type LogoVariant = 'full' | 'compact' | 'sidebar' | 'login' | 'mobile';

interface CityShieldLogoProps {
  variant?: LogoVariant;
  tone?: 'light' | 'evergreen';
  collapsed?: boolean;
  animated?: boolean;
  showDescriptor?: boolean;
  className?: string;
}

const SIZE_MAP: Record<LogoVariant, number> = {
  full: 42,
  compact: 36,
  sidebar: 36,
  login: 46,
  mobile: 32,
};

/**
 * Custom vector identity ("The Living City Mark") for the Verdant Atelier design system:
 * faceted architectural shield, urban spires, contour lines, Jade central spire, and Citron signal node.
 */
export function CityShieldLogo({
  variant = 'full',
  tone = 'light',
  collapsed = false,
  animated = true,
  showDescriptor = true,
  className = '',
}: CityShieldLogoProps) {
  const prefersReduced = useReducedMotion();
  const shouldAnimate = animated && !prefersReduced;
  const iconPx = SIZE_MAP[variant];
  const hideWordmark = variant === 'compact' || (variant === 'sidebar' && collapsed);
  const onEvergreen = tone === 'evergreen';

  const shieldPath =
    'M24 3.5L40.5 9.8V22.5C40.5 32.8 33.4 40.4 24 44.5C14.6 40.4 7.5 32.8 7.5 22.5V9.8L24 3.5Z';
  const contourTop = 'M12.5 29.8C17.8 26.4 30.2 26.4 35.5 29.8';
  const contourBottom = 'M15.8 34.6C20.4 32.1 27.6 32.1 32.2 34.6';
  const airflowArc = 'M11.5 24.4C15.8 14.2 26.5 11.4 35.5 16.4';

  return (
    <span className={cn('inline-flex items-center gap-3 select-none', className)}>
      <svg
        width={iconPx}
        height={iconPx}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="CityShield AI Living City Mark"
        className="shrink-0"
      >
        <motion.path
          d={shieldPath}
          fill={onEvergreen ? '#21463D' : '#FAF9F5'}
          stroke={onEvergreen ? '#DFE8DF' : '#183A34'}
          strokeWidth="1.8"
          strokeLinejoin="round"
          initial={shouldAnimate ? { pathLength: 0.2, opacity: 0.4 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />

        <motion.path
          d={contourTop}
          stroke={onEvergreen ? '#83CBB0' : '#16806A'}
          strokeOpacity={onEvergreen ? 0.78 : 0.45}
          strokeWidth="1.25"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.12, ease: 'easeOut' }}
        />
        <motion.path
          d={contourBottom}
          stroke={onEvergreen ? '#C9EA58' : '#52645D'}
          strokeOpacity={onEvergreen ? 0.55 : 0.4}
          strokeWidth="1.1"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.45, delay: 0.2, ease: 'easeOut' }}
        />

        <motion.rect
          x="14.5"
          y="19.5"
          width="4.2"
          height="8.8"
          rx="0.9"
          fill={onEvergreen ? '#DFE8DF' : '#183A34'}
          fillOpacity="0.9"
          initial={shouldAnimate ? { opacity: 0, y: 2 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.16 }}
        />
        <motion.rect
          x="21.2"
          y="14.2"
          width="5.4"
          height="14.1"
          rx="1"
          fill="#16806A"
          initial={shouldAnimate ? { opacity: 0, y: 3 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.22 }}
        />
        <motion.rect
          x="29"
          y="17.8"
          width="4.4"
          height="10.5"
          rx="0.9"
          fill={onEvergreen ? '#DFE8DF' : '#183A34'}
          fillOpacity="0.9"
          initial={shouldAnimate ? { opacity: 0, y: 2 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.26 }}
        />

        <motion.path
          d={airflowArc}
          stroke={onEvergreen ? '#C9EA58' : '#16806A'}
          strokeWidth="1.75"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.circle
          cx="35.5"
          cy="16.4"
          r="2.1"
          fill="#C9EA58"
          stroke="#183A34"
          strokeWidth="0.9"
          initial={shouldAnimate ? { scale: 0, opacity: 0 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25, delay: 0.5 }}
        />
      </svg>

      {!hideWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-display font-bold tracking-[0.06em]',
              onEvergreen ? 'text-[#FAF9F5]' : 'text-[#263531]',
              variant === 'mobile'
                ? 'text-xs'
                : variant === 'login'
                  ? 'text-[15px]'
                  : 'text-sm'
            )}
          >
            CITYSHIELD AI
          </span>
          {showDescriptor && variant !== 'mobile' && (
            <span
              className={cn(
                'mt-1 text-[9.5px] font-semibold uppercase tracking-[0.16em]',
                onEvergreen ? 'text-[#8FA299]' : 'text-[#52645D]'
              )}
            >
              Urban Environmental Observatory
            </span>
          )}
        </span>
      )}
    </span>
  );
}
