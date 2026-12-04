import { Link } from 'react-router-dom';
import { Calendar, Cpu, MapPin, Mountain } from 'lucide-react';
import { BlurText } from '@/components/animations';
import { StatusPill } from '@/components/common/StatusBadge';
import { LocationSearch } from '@/components/forms/LocationSelector';
import type {
  ConnectionState,
  EnvironmentalSnapshot,
  LocationCandidate,
} from '@/types/environment';
import { formatLocationLabel, formatTimestamp } from '@/utils/formatters';

interface CityOverviewProps {
  selectedLocation: LocationCandidate;
  snapshot: EnvironmentalSnapshot | null;
  connectionState: ConnectionState;
  onSelectLocation: (loc: LocationCandidate) => void;
}

/**
 * Section A — Editorial City Introduction header with architectural display typography,
 * live provenance metadata, neutral geolocation UX, and honest AI configuration state.
 */
export function CityOverview({
  selectedLocation,
  snapshot,
  connectionState,
  onSelectLocation,
}: CityOverviewProps) {
  const tz = snapshot?.location.timezone ?? selectedLocation.timezone;
  const currentDateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: tz || undefined,
  }).format(new Date());

  const elevation = snapshot?.location.elevation ?? selectedLocation.elevation;

  return (
    <section className="border-b border-[#DFE8DF] pb-6">
      <div className="grid items-end gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="evergreen">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C9EA58]" />
              Your City, Right Now
            </StatusPill>
            <span className="inline-flex items-center gap-1 text-xs text-[#52645D]">
              <Calendar className="h-3.5 w-3.5 text-[#16806A]" />
              {currentDateLabel}
            </span>
          </div>

          <h1 className="mt-3 font-display text-3xl font-extrabold uppercase tracking-tight text-[#183A34] sm:text-4xl lg:text-5xl">
            <BlurText
              key={selectedLocation.name}
              text={selectedLocation.name}
              delay={35}
              animateBy="words"
              trigger="load"
              className="font-display text-3xl font-extrabold uppercase tracking-tight text-[#183A34] sm:text-4xl lg:text-5xl"
            />
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#52645D]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#263531]">
              <MapPin className="h-3.5 w-3.5 text-[#16806A]" />
              {formatLocationLabel(selectedLocation)}
            </span>
            <span className="font-mono tabular-nums text-[11px]">
              {selectedLocation.latitude.toFixed(4)}° N,{' '}
              {selectedLocation.longitude.toFixed(4)}° E
            </span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Mountain className="h-3.5 w-3.5 text-[#8FA299]" />
              {elevation !== null && elevation !== undefined
                ? `${Math.round(elevation)} m above sea level`
                : 'Elevation unavailable'}
            </span>
            {snapshot && (
              <span className="font-mono tabular-nums text-[#16806A]">
                Last updated:{' '}
                {formatTimestamp(snapshot.retrieved_at, snapshot.location.timezone)}
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-5">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#52645D]">
            Check Another City or Area
          </p>
          <LocationSearch
            selectedLocation={selectedLocation}
            onSelect={onSelectLocation}
          />
        </div>
      </div>

      {connectionState === 'ai_unconfigured' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E27B5B]/40 bg-[#FAF9F5] px-4 py-2.5 text-xs text-[#263531]">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 shrink-0 text-[#9B492E]" />
            <span>
              <strong>AI analysis configuration required.</strong> Live Open-Meteo weather & CAMS telemetry remain active; configure <code className="font-mono text-[#16806A]">OPENAI_API_KEY</code> on the server to unlock generative responses. Deterministic rule summaries remain active.
            </span>
          </div>
          <Link
            to="/about"
            className="shrink-0 font-semibold text-[#16806A] hover:underline"
          >
            Setup & Methodology →
          </Link>
        </div>
      )}
    </section>
  );
}
