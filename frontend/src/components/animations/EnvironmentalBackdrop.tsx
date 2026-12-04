import { useEffect, useState } from 'react';
import { Particles } from '@/components/animations';

interface EnvironmentalBackdropProps {
  showContours?: boolean;
  showParticles?: boolean;
  particleCount?: number;
  className?: string;
}

/**
 * Verdant Atelier editorial surface with subtle topographic contour arcs
 * and restrained evergreen/jade atmospheric particles when WebGL2 is available.
 */
export function EnvironmentalBackdrop({
  showContours = true,
  showParticles = true,
  particleCount = 30,
  className = '',
}: EnvironmentalBackdropProps) {
  const [enableWebGL, setEnableWebGL] = useState(false);

  useEffect(() => {
    const checkCapable = () => {
      const reduced =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      const smallViewport = window.innerWidth < 768;
      const canvas = document.createElement('canvas');
      let hasWebGL2 = false;
      try {
        hasWebGL2 = Boolean(canvas.getContext('webgl2'));
      } catch {
        hasWebGL2 = false;
      }
      setEnableWebGL(!reduced && !smallViewport && hasWebGL2);
    };

    checkCapable();
    window.addEventListener('resize', checkCapable);
    return () => window.removeEventListener('resize', checkCapable);
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 12%, rgba(22, 128, 106, 0.08), transparent 46%), radial-gradient(circle at 88% 20%, rgba(201, 234, 88, 0.14), transparent 36%), radial-gradient(circle at 50% 95%, rgba(223, 232, 223, 0.52), transparent 58%)',
        }}
      />

      {showContours && (
        <svg
          viewBox="0 0 1440 720"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0 h-full w-full opacity-60"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            d="M-60 180C220 120 440 245 730 165C1020 85 1230 175 1500 110"
            stroke="#DFE8DF"
            strokeWidth="1.2"
          />
          <path
            d="M-60 280C260 215 470 330 760 250C1050 170 1260 265 1500 205"
            stroke="#16806A"
            strokeOpacity="0.22"
            strokeWidth="1"
            strokeDasharray="5 5"
          />
          <path
            d="M-60 410C290 340 520 450 820 375C1100 305 1270 390 1500 340"
            stroke="#DFE8DF"
            strokeWidth="1.2"
          />
          <path
            d="M-60 540C310 475 560 570 860 500C1140 435 1290 520 1500 470"
            stroke="#C9EA58"
            strokeOpacity="0.24"
            strokeWidth="1"
          />
        </svg>
      )}

      {enableWebGL && showParticles && (
        <Particles
          particleCount={particleCount}
          particleSpread={12}
          speed={0.05}
          particleColors={['#183A34', '#16806A', '#C9EA58']}
          particleBaseSize={44}
          sizeRandomness={0.6}
          alphaParticles
          connections={false}
          hoverEffect="parallax"
          particleHoverFactor={0.3}
          clickBurst={false}
          opacity={0.3}
        />
      )}
    </div>
  );
}
