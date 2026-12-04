import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  Database,
  Eye,
  FlaskConical,
  GitCompareArrows,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  AnimatedContent,
  BlurText,
  FadeContent,
  GlareHover,
  Magnet,
  PageTransition,
} from '@/components/animations';
import { EnvironmentalBackdrop } from '@/components/animations/EnvironmentalBackdrop';
import { CityShieldLogo } from '@/components/brand/CityShieldLogo';
import { StatusPill } from '@/components/common/StatusBadge';
import { HeroContourVisual } from '@/components/dashboard/HeroContourVisual';
import { useAppContext } from '@/hooks/useAppContext';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Observe',
    icon: Eye,
    description:
      'Retrieve real-time modelled weather, hourly forecasts, and Copernicus CAMS air-quality estimates for Bengaluru or any searched city.',
  },
  {
    step: '02',
    title: 'Validate',
    icon: ShieldCheck,
    description:
      'Verify numeric bounds, unit consistency, and timestamp freshness without ever replacing missing indicators with zero.',
  },
  {
    step: '03',
    title: 'Analyse',
    icon: Sparkles,
    description:
      'Run deterministic decision rules and configurable server-side AI prompt strategies grounded strictly in supplied snapshot evidence.',
  },
  {
    step: '04',
    title: 'Recommend',
    icon: CheckCircle2,
    description:
      'Deliver proportionate activity guidance with explicit evidence citations, data-type labels, and transparent limitations.',
  },
];

const PLATFORM_MODULES = [
  {
    to: '/dashboard',
    title: 'Live Environmental Dashboard',
    icon: LayoutDashboard,
    description:
      'Explore live weather, modelled air quality, interactive forecast charts, 3D MapLibre city geography, and AI insights.',
  },
  {
    to: '/compare',
    title: 'Location Comparison',
    icon: GitCompareArrows,
    description:
      'Compare two or three cities side by side with consistent metric units, forecast overlays, and missing-data alerts.',
  },
  {
    to: '/analyst',
    title: 'AI Environmental Analyst',
    icon: Bot,
    description:
      'Ask targeted questions about commute conditions, rainfall outlook, or missing variables with evidence-backed answers.',
  },
  {
    to: '/prompt-lab',
    title: 'Prompt Laboratory',
    icon: FlaskConical,
    description:
      'Compare Basic, Structured, and Evidence-Grounded prompts on an identical frozen snapshot with full JSON and audit inspection.',
  },
  {
    to: '/evaluation',
    title: 'Evaluation Centre',
    icon: Award,
    description:
      'Run curated 10-scenario prompt benchmarks measuring schema validity, evidence support, unsupported claims, and consistency.',
  },
  {
    to: '/about',
    title: 'Methodology & Transparency',
    icon: Database,
    description:
      'Review documented thresholds, AQI index distinctions, data-source provenance, and known system boundaries.',
  },
];

export function LandingPage() {
  const { authStatus, user } = useAppContext();

  return (
    <PageTransition className="relative min-h-screen bg-[#F4F1E9] text-[#263531]">
      <EnvironmentalBackdrop showContours showParticles particleCount={30} />

      <div className="relative z-10">
        {/* Verdant Atelier Navigation Header */}
        <header className="border-b border-[#DFE8DF] bg-[#FAF9F5]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
            <CityShieldLogo variant="full" animated />

            <nav aria-label="Landing Navigation" className="flex items-center gap-3">
              <Link
                to="/about"
                className="hidden text-xs font-medium text-[#52645D] hover:text-[#16806A] sm:inline"
              >
                Methodology
              </Link>
              {authStatus === 'authenticated' && user ? (
                <Link
                  to="/dashboard"
                  className="cs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  Open Dashboard ({user.full_name.split(' ')[0]})
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="cs-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    className="cs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                  >
                    Get Started
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </nav>
          </div>
        </header>

        {/* Architectural Editorial Hero */}
        <section className="mx-auto max-w-[1360px] px-4 pb-16 pt-12 sm:px-6 lg:px-8 lg:pb-24 lg:pt-16">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <StatusPill tone="evergreen">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C9EA58]" />
                Real-Time Urban Environmental Intelligence
              </StatusPill>

              <h1 className="mt-5 font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-[#183A34] sm:text-4xl lg:text-[46px]">
                <BlurText
                  text="Understand Your City's Environment. Make Better-Informed Decisions."
                  delay={40}
                  animateBy="words"
                  direction="top"
                  trigger="load"
                  className="font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-[#183A34] sm:text-4xl lg:text-[46px]"
                />
              </h1>

              <FadeContent trigger="mount" delay={0.16} duration={0.5}>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-[#52645D] sm:text-lg">
                  CityShield AI transforms environmental information into understandable insights and evidence-based recommendations.
                </p>
              </FadeContent>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Magnet padding={36} magnetStrength={4} maxOffset={7}>
                  <GlareHover
                    glareColor="#C9EA58"
                    glareOpacity={0.22}
                    borderRadius="10px"
                    className="inline-block"
                  >
                    <Link
                      to="/dashboard"
                      className="cs-btn-primary inline-flex items-center gap-2 px-6 py-3.5 text-sm"
                    >
                      Explore City Intelligence
                      <ArrowRight className="h-4 w-4 text-[#C9EA58]" />
                    </Link>
                  </GlareHover>
                </Magnet>

                <a
                  href="#pipeline-workflow"
                  className="cs-btn-secondary inline-flex items-center gap-2 px-5 py-3.5 text-sm"
                >
                  <Sparkles className="h-4 w-4 text-[#16806A]" />
                  Discover How It Works
                </a>
              </div>

              <div className="mt-9 grid max-w-lg grid-cols-3 gap-5 border-t border-[#DFE8DF] pt-6 text-xs">
                <div>
                  <p className="font-display font-bold text-[#16806A]">Live APIs</p>
                  <p className="mt-0.5 text-[#52645D]">
                    Open-Meteo Weather, CAMS AQ & TomTom Traffic
                  </p>
                </div>
                <div>
                  <p className="font-display font-bold text-[#183A34]">3 Strategies</p>
                  <p className="mt-0.5 text-[#52645D]">
                    Basic, Structured & Evidence-Grounded
                  </p>
                </div>
                <div>
                  <p className="font-display font-bold text-[#9B492E]">10 Scenarios</p>
                  <p className="mt-0.5 text-[#52645D]">
                    Curated SQLite QA Benchmark
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <AnimatedContent
                trigger="mount"
                distance={12}
                duration={0.35}
                initialOpacity={1}
              >
                <HeroContourVisual />
              </AnimatedContent>
            </div>
          </div>
        </section>

        {/* Core Architecture Pipeline */}
        <section
          id="pipeline-workflow"
          className="border-y border-[#DFE8DF] bg-[#FAF9F5] py-16"
        >
          <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <StatusPill tone="emerald">Core Pipeline</StatusPill>
              <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-[#183A34] sm:text-3xl">
                Observe → Validate → Analyse → Recommend
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#52645D]">
                Every indicator retains its exact unit, timestamp, source provider, and data classification before entering any prompt.
              </p>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <AnimatedContent
                    key={item.step}
                    distance={12}
                    duration={0.35}
                    delay={idx * 0.04}
                    initialOpacity={1}
                  >
                    <div className="cs-card cs-card-interactive flex h-full min-h-[185px] flex-col justify-between bg-[#FFFFFF] p-5">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#183A34] text-[#C9EA58]">
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#8FA299]">
                            {item.step}
                          </span>
                        </div>
                        <h3 className="mt-4 font-display text-base font-bold text-[#183A34]">
                          {item.title}
                        </h3>
                        <p className="mt-2 text-xs leading-relaxed text-[#52645D]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </AnimatedContent>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platform Modules Gallery */}
        <section className="mx-auto max-w-[1360px] px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <StatusPill tone="sage">Research & Commuter Suite</StatusPill>
              <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-[#183A34] sm:text-3xl">
                Built for Everyday Decisions & Prompt Research
              </h2>
            </div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16806A] hover:underline"
            >
              Access Live Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <GlareHover
                  key={mod.to}
                  glareColor="#C9EA58"
                  glareOpacity={0.08}
                  borderRadius="16px"
                  width="100%"
                  className="block"
                >
                  <Link
                    to={mod.to}
                    className="cs-card cs-card-interactive group flex h-full w-full flex-col justify-between bg-[#FFFFFF] p-5"
                  >
                    <div>
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DFE8DF] bg-[#EAEFE9] text-[#183A34] transition group-hover:bg-[#183A34] group-hover:text-[#C9EA58]">
                        <Icon className="h-5 w-5" />
                      </span>
                      <h3 className="mt-4 font-display text-base font-bold text-[#183A34]">
                        {mod.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#52645D]">
                        {mod.description}
                      </p>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#16806A]">
                      Open module
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                </GlareHover>
              );
            })}
          </div>

          {/* Epistemic Transparency Commitment in Deep Evergreen */}
          <div className="cs-evergreen-panel mt-12 p-6 sm:p-8">
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <StatusPill tone="citron">Transparency Commitment</StatusPill>
                <h3 className="mt-3 font-display text-lg font-bold text-[#FFFFFF]">
                  Clear Distinction Between Models, Forecasts & Facts
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#DFE8DF]">
                  CityShield AI is engineered never to overclaim safety or fabricate emergency intelligence.
                </p>
              </div>
              <div className="grid gap-3 text-xs sm:grid-cols-2 lg:col-span-7">
                <div className="rounded-xl border border-[#2D5A4E] bg-[#21463D] p-4">
                  <p className="font-semibold text-[#C9EA58]">
                    Modelled Air Quality Disclosure
                  </p>
                  <p className="mt-1 text-[#DFE8DF]">
                    Open-Meteo air-quality indicators are Copernicus CAMS atmospheric grid estimates, never physical station readings or India CPCB AQI.
                  </p>
                </div>
                <div className="rounded-xl border border-[#2D5A4E] bg-[#21463D] p-4">
                  <p className="font-semibold text-[#FAF9F5]">
                    No Unverified Incident Inference
                  </p>
                  <p className="mt-1 text-[#DFE8DF]">
                    Heavy rainfall never implies flooding or road closures, and normal indicators never guarantee safety.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
