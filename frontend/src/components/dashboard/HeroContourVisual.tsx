import { TiltedCard } from '@/components/animations';

/**
 * Architectural 3D Verdant Atelier showcase card on the Landing Hero.
 */
export function HeroContourVisual() {
  return (
    <TiltedCard
      containerWidth="100%"
      containerHeight="455px"
      imageWidth="100%"
      imageHeight="100%"
      rotateAmplitude={6}
      scaleOnHover={1.012}
      glare={0.16}
      glareColor="#C9EA58"
      radius={22}
      showTooltip={false}
      className="w-full"
    >
      <div className="relative overflow-hidden rounded-3xl border border-[#2D5A4E] bg-[#183A34] p-6 text-[#FAF9F5] shadow-[0_24px_48px_-24px_rgba(24,58,52,0.4)] sm:p-8">
        <div className="pointer-events-none absolute inset-0 opacity-60">
          <svg
            viewBox="0 0 560 400"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-full w-full"
            aria-hidden="true"
          >
            <path
              d="M-30 88C95 45 190 138 308 92C426 46 490 108 590 68"
              stroke="#2D5A4E"
              strokeWidth="1.2"
            />
            <path
              d="M-30 152C115 100 198 190 322 142C445 94 502 158 590 120"
              stroke="#16806A"
              strokeOpacity="0.65"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <circle cx="405" cy="142" r="74" stroke="#C9EA58" strokeOpacity="0.25" strokeDasharray="3 5" />
          </svg>
        </div>

        <div className="relative z-10 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-[#C9EA58] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#183A34]">
              Verdant Atelier 3D Geography
            </span>
            <span className="font-mono text-[11px] text-[#DFE8DF]">
              12.9716° N • 77.5946° E
            </span>
          </div>

          <div className="flex items-center justify-center rounded-2xl border border-[#2D5A4E] bg-[#FAF9F5] py-4">
            <svg
              viewBox="0 0 360 170"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-40 w-full max-w-[340px]"
              aria-label="3D architectural urban blocks preview"
            >
              <path
                d="M180 148L40 94L180 40L320 94L180 148Z"
                fill="#F4F1E9"
                stroke="#16806A"
                strokeWidth="1.2"
              />
              <polygon points="108,76 138,64 168,76 138,88" fill="#FAF9F5" stroke="#DFE8DF" />
              <polygon points="108,76 138,88 138,118 108,106" fill="#E4ECE5" stroke="#DFE8DF" />
              <polygon points="138,88 168,76 168,106 138,118" fill="#D5E3DC" stroke="#DFE8DF" />

              <polygon points="154,32 184,20 214,32 184,44" fill="#C9EA58" stroke="#183A34" />
              <polygon points="154,32 184,44 184,114 154,102" fill="#16806A" stroke="#183A34" />
              <polygon points="184,44 214,32 214,102 184,114" fill="#183A34" stroke="#183A34" />

              <polygon points="212,68 242,56 272,68 242,80" fill="#FAF9F5" stroke="#DFE8DF" />
              <polygon points="212,68 242,80 242,112 212,100" fill="#EAE7DD" stroke="#DFE8DF" />
              <polygon points="242,80 272,68 272,100 242,112" fill="#D5E3DC" stroke="#DFE8DF" />

              <circle cx="184" cy="15" r="4" fill="#C9EA58" stroke="#183A34" strokeWidth="1" />
              <circle cx="184" cy="15" r="9" stroke="#C9EA58" strokeOpacity="0.6" />
            </svg>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#2D5A4E] bg-[#21463D] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C9EA58]">
                01. Coordinate Inspection
              </p>
              <p className="mt-1 font-display text-xs font-bold text-[#FFFFFF]">
                Open-Meteo, CAMS & TomTom
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#DFE8DF]">
                Click any building or road to inspect localized atmosphere and road traffic.
              </p>
            </div>

            <div className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-4 text-[#263531]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#16806A]">
                02. Grounded Intelligence
              </p>
              <p className="mt-1 font-display text-xs font-bold text-[#183A34]">
                3-Strategy Prompt QA
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#52645D]">
                Pydantic schema verification, field citations, and clean abstention.
              </p>
            </div>
          </div>
        </div>
      </div>
    </TiltedCard>
  );
}
