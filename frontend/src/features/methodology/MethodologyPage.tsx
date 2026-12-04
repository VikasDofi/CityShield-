import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Cpu,
  Database,
  Layers,
  Map as MapIcon,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { CityShieldLogo } from '@/components/brand/CityShieldLogo';
import { StatusPill } from '@/components/common/StatusBadge';
import { useAppContext } from '@/hooks/useAppContext';

export function MethodologyPage() {
  const { authStatus } = useAppContext();
  const isAuthed = authStatus === 'authenticated';

  return (
    <PageTransition
      className={
        isAuthed
          ? 'space-y-6'
          : 'mx-auto min-h-screen max-w-[1280px] space-y-6 bg-[#F4F1E9] px-4 py-8 text-[#263531] sm:px-6'
      }
    >
      {!isAuthed && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFE8DF] pb-4">
          <div className="flex items-center gap-4">
            <CityShieldLogo variant="compact" animated={false} />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52645D] hover:text-[#16806A]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </Link>
          </div>
          <Link to="/login" className="cs-btn-primary px-4 py-2 text-xs">
            Sign In to Workspace
          </Link>
        </div>
      )}

      <section className="cs-evergreen-panel p-6 sm:p-8">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#C9EA58]" />
          <StatusPill tone="citron">System Architecture & Methodology</StatusPill>
        </div>
        <h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#FFFFFF]">
          CityShield AI: Epistemic Clarity & Evidence-Grounded Prompt Engineering
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#DFE8DF]">
          CityShield AI separates raw environmental telemetry, deterministic validation rules, live road traffic segments, and large-language-model interpretation into distinct audited layers so residents receive practical guidance without fabricated risk claims.
        </p>
      </section>

      <section className="rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-6">
        <h3 className="font-display text-sm font-bold text-[#183A34]">
          In Everyday Words: How CityShield Helps You
        </h3>
        <div className="mt-3 grid gap-4 text-xs leading-relaxed text-[#52645D] sm:grid-cols-3">
          <div>
            <p className="font-semibold text-[#183A34]">Simple View vs Detailed View</p>
            <p className="mt-1">
              Use Simple View for fast plain-English weather, air quality meaning, traffic, and practical actions. Switch to Detailed View anytime for raw pollutants, hourly charts, and rule checks.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#183A34]">Estimated vs Local Sensors</p>
            <p className="mt-1">
              Weather and air quality come from Open-Meteo and Copernicus CAMS forecast models (~10–40 km grids), not physical ground monitors on your street.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#183A34]">Transparent Gaps</p>
            <p className="mt-1">
              CityShield never guesses missing numbers, unnamed OpenStreetMap buildings, flood alerts, or unconfigured traffic feeds — unavailable fields always say so clearly.
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-6">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#16806A]" />
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              01. Live Environmental & Traffic Data Sources
            </h3>
          </div>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#52645D]">
            <li>
              <strong className="text-[#263531]">
                Open-Meteo Weather Forecast API:
              </strong>{' '}
              Supplies 15-minute assimilated current weather variables and hourly meteorological forecasts in metric units (°C, mm, km/h, %).
            </li>
            <li>
              <strong className="text-[#263531]">
                Open-Meteo Air Quality API (Copernicus CAMS):
              </strong>{' '}
              Supplies model-derived particulate (PM2.5, PM10), trace gases (CO, NO2, SO2, O3), European AQI (EEA), and US AQI (EPA). These are coarse atmospheric model grid estimates—never direct local CPCB monitoring station readings.
            </li>
            <li>
              <strong className="text-[#263531]">
                TomTom Orbis Maps Traffic API:
              </strong>{' '}
              When configured via server-side <code className="font-mono text-[#16806A]">TOMTOM_API_KEY</code>, retrieves road-segment speed/free-flow telemetry, Orbis vector flow tiles (<code className="font-mono text-[#16806A]">relative_speed</code> 0–1), and active incident details. Derived labels are marked explicitly as CityShield-derived.
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-6">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#16806A]" />
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              02. Documented Deterministic Thresholds
            </h3>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#52645D]">
            <li>
              <strong className="text-[#263531]">
                Hourly Rainfall Rate (WMO / IMD guidance):
              </strong>{' '}
              Light &gt;0–2.5 mm/h; Moderate 2.5–7.5 mm/h; Heavy ≥7.5 mm/h. Never equated with confirmed urban flooding.
            </li>
            <li>
              <strong className="text-[#263531]">
                Thermal Comfort (Apparent Temperature):
              </strong>{' '}
              Advisory ≥32 °C; Caution ≥40 °C.
            </li>
            <li>
              <strong className="text-[#263531]">
                Wind Speed (Beaufort Scale):
              </strong>{' '}
              Advisory ≥30 km/h (Beaufort 5–6); Caution ≥50 km/h (Beaufort 7+).
            </li>
            <li>
              <strong className="text-[#263531]">Air Quality Indices:</strong>{' '}
              European AQI follows EEA bands (0–20 Good, 20–40 Fair, 40–60 Moderate, 60–80 Poor, &gt;80 Very/Extremely Poor). US AQI follows US EPA bands (0–50 Good, 51–100 Moderate, 101–150 USG, 151–200 Unhealthy). PM2.5 references WHO 2021 24-hour guideline (15 µg/m³).
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-6">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#16806A]" />
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              03. Three-Strategy Prompt Engineering Framework
            </h3>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#52645D]">
            <li>
              <strong className="text-[#263531]">
                Strategy A (Basic Prompt):
              </strong>{' '}
              Short baseline prompt providing raw environmental values without structured schema enforcement.
            </li>
            <li>
              <strong className="text-[#263531]">
                Strategy B (Structured Context Prompt):
              </strong>{' '}
              Organises location, activity, forecast window, units, timestamps, and missing fields alongside a JSON schema hint.
            </li>
            <li>
              <strong className="text-[#263531]">
                Strategy C (Evidence-Grounded Prompt):
              </strong>{' '}
              Applies a fixed 10-rule anti-hallucination system policy requiring field-level citations, current-vs-forecast separation, abstention on unsupported topics, and strict Pydantic validation.
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-6">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#9B492E]" />
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              04. Known Boundaries & Limitations
            </h3>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#52645D]">
            <li>
              • No local hydrological flood-sensor or municipal road-closure feed is inferred from weather telemetry. Unmatched or unconfigured road lookups always state their exact absence without guessing congestion.
            </li>
            <li>
              • Official municipal civil defence or IMD warning feeds are unavailable and explicitly marked unavailable.
            </li>
            <li>
              • Missing API values remain{' '}
              <code className="font-mono font-semibold text-[#9B492E]">Unavailable</code> and are never substituted with zero.
            </li>
            <li>
              • Evaluation metrics show{' '}
              <code className="font-mono font-semibold text-[#16806A]">Not evaluated</code> until an actual benchmark run executes.
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-6">
          <div className="flex items-center gap-2">
            <MapIcon className="h-4 w-4 text-[#16806A]" />
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              05. Interactive 3D Click-to-Inspect & Attribution
            </h3>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#52645D]">
            Spatial context is rendered with MapLibre GL JS and configurable vector tiles (OpenFreeMap / OpenMapTiles schema derived from OpenStreetMap contributors). Where <code className="font-mono text-[#16806A]">render_height</code> or <code className="font-mono text-[#16806A]">height</code> vector attributes exist, buildings extrude proportionally; unmapped buildings use a visual-only fallback height and are never presented as surveyed measurements. Clicking any map coordinate retrieves Open-Meteo / CAMS atmospheric grid values for that exact latitude and longitude.
          </p>
        </article>

        <article className="rounded-2xl border border-[#DFE8DF] bg-[#EAEFE9]/80 p-6">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#16806A]" />
            <h3 className="font-display text-sm font-bold text-[#183A34]">
              06. Enabling Generative AI & Live Traffic Providers
            </h3>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#263531]">
            Configure <code className="font-mono font-semibold text-[#16806A]">OPENAI_API_KEY</code> and <code className="font-mono font-semibold text-[#16806A]">TOMTOM_API_KEY</code> inside <code className="font-mono text-[#16806A]">backend/.env</code> on the Flask server and restart it—never place external provider secrets inside frontend code or build artifacts.
          </p>
        </article>
      </div>
    </PageTransition>
  );
}
