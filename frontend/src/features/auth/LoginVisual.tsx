import { Link } from 'react-router-dom';
import { BlurText, TiltedCard } from '@/components/animations';
import { CityShieldLogo } from '@/components/brand/CityShieldLogo';
import { StatusPill } from '@/components/common/StatusBadge';

interface LoginVisualProps {
  badge?: string;
  headline?: string;
  description?: string;
  footerItems?: Array<{ title: string; detail: string }>;
}

const DEFAULT_FOOTER_ITEMS = [
  {
    title: 'Live Open-Meteo Feeds',
    detail: 'Assimilated weather & Copernicus CAMS air quality with full provenance.',
  },
  {
    title: '3-Strategy Prompt Lab',
    detail: 'Inspect evidence citations, schema validation, and evaluation benchmarks.',
  },
];

/**
 * Architectural split-screen visual with custom CityShield Living City Mark,
 * interactive isometric 3D city model scene, topographic contour arcs, and soft Jade illumination.
 */
export function LoginVisual({
  badge = 'Urban Observatory Access',
  headline = 'Understand Your City. Stay Informed.',
  description = 'Environmental intelligence, grounded in real-world data and designed for better everyday decisions.',
  footerItems = DEFAULT_FOOTER_ITEMS,
}: LoginVisualProps) {
  return (
    <div className="relative flex flex-col justify-between overflow-hidden border-b border-[#21463D] bg-[#183A34] p-6 text-[#FAF9F5] sm:p-10 lg:col-span-6 lg:border-b-0 lg:border-r">
      {/* Subtle Topographic Contours & Soft Citron/Jade Lighting */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 28% 35%, rgba(22, 128, 106, 0.25), transparent 52%), radial-gradient(circle at 75% 78%, rgba(201, 234, 88, 0.14), transparent 46%)',
          }}
        />
        <svg
          viewBox="0 0 600 720"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full opacity-55"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            d="M-40 160C110 115 240 215 390 155C495 112 560 148 640 120"
            stroke="#2D5A4E"
            strokeWidth="1.2"
          />
          <path
            d="M-40 270C125 225 255 315 415 255C510 220 570 250 640 225"
            stroke="#16806A"
            strokeOpacity="0.6"
            strokeWidth="1.1"
            strokeDasharray="4 4"
          />
          <path
            d="M-40 530C120 480 265 565 420 510C520 475 575 505 640 480"
            stroke="#C9EA58"
            strokeOpacity="0.28"
            strokeWidth="1"
          />
        </svg>
      </div>

      {/* Custom Living City Mark Logo */}
      <Link to="/" className="relative z-10 inline-flex self-start">
        <CityShieldLogo variant="login" tone="evergreen" animated />
      </Link>

      {/* Center Interactive Isometric 3D Architectural City Model */}
      <div className="relative z-10 my-8 flex flex-col items-start">
        <div className="mb-7 hidden w-full max-w-[340px] self-center sm:block">
          <TiltedCard
            containerWidth="100%"
            containerHeight="210px"
            imageWidth="100%"
            imageHeight="100%"
            rotateAmplitude={7}
            scaleOnHover={1.02}
            glare={0.18}
            glareColor="#C9EA58"
            radius={20}
            showTooltip={false}
          >
            <div className="flex h-full w-full items-center justify-center rounded-2xl border border-[#2D5A4E] bg-[#FAF9F5] p-4 shadow-[0_18px_38px_-22px_rgba(10,24,20,0.4)]">
              <svg
                viewBox="0 0 320 185"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-full w-full"
                aria-label="Isometric architectural 3D urban blocks visualization"
              >
                <path
                  d="M160 156L34 102L160 48L286 102L160 156Z"
                  fill="#F4F1E9"
                  stroke="#16806A"
                  strokeWidth="1.2"
                />
                <path
                  d="M97 75L223 129M223 75L97 129"
                  stroke="#DFE8DF"
                  strokeWidth="1"
                />
                <polygon points="104,70 132,58 160,70 132,82" fill="#FFFFFF" stroke="#DFE8DF" />
                <polygon points="104,70 132,82 132,120 104,108" fill="#E4ECE5" stroke="#DFE8DF" />
                <polygon points="132,82 160,70 160,108 132,120" fill="#D5E3DC" stroke="#DFE8DF" />
                <polygon points="146,34 176,22 206,34 176,46" fill="#C9EA58" stroke="#183A34" />
                <polygon points="146,34 176,46 176,112 146,100" fill="#16806A" stroke="#183A34" />
                <polygon points="176,46 206,34 206,100 176,112" fill="#183A34" stroke="#183A34" />
                <polygon points="196,68 224,56 252,68 224,80" fill="#FAF9F5" stroke="#DFE8DF" />
                <polygon points="196,68 224,80 224,116 196,104" fill="#EAE7DD" stroke="#DFE8DF" />
                <polygon points="224,80 252,68 252,104 224,116" fill="#D5E3DC" stroke="#DFE8DF" />
                <circle cx="176" cy="18" r="4" fill="#C9EA58" stroke="#183A34" strokeWidth="1" />
                <circle cx="176" cy="18" r="9" stroke="#C9EA58" strokeOpacity="0.55" strokeWidth="1.2" />
              </svg>
            </div>
          </TiltedCard>
        </div>

        <StatusPill tone="citron">{badge}</StatusPill>
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-[#FFFFFF] sm:text-4xl">
          <BlurText
            text={headline}
            delay={40}
            animateBy="words"
            trigger="load"
            className="font-display text-3xl font-extrabold tracking-tight text-[#FFFFFF] sm:text-4xl"
          />
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-[#DFE8DF]">
          {description}
        </p>
      </div>

      {/* Grounded Footer Notes */}
      <div className="relative z-10 grid gap-3 text-xs sm:grid-cols-2">
        {footerItems.map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-[#2D5A4E] bg-[#21463D] p-3.5"
          >
            <p className="font-semibold text-[#C9EA58]">{item.title}</p>
            <p className="mt-1 text-[#DFE8DF]">{item.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
