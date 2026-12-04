import { Activity, Cloud, Cpu, Database, Navigation, Sparkles } from 'lucide-react';
import { StatusPill } from '@/components/common/StatusBadge';
import type {
  ConnectionState,
  EnvironmentalSnapshot,
  HealthResponse,
  TrafficHealthResponse,
} from '@/types/environment';
import { cn } from '@/lib/utils';

interface DataSourceIndicatorProps {
  connectionState: ConnectionState;
  health: HealthResponse | null;
  trafficHealth?: TrafficHealthResponse | null;
  snapshot?: EnvironmentalSnapshot | null;
  onInspectDiagnostics?: () => void;
  compact?: boolean;
  className?: string;
}

/**
 * Displays live connection status across Backend API, Open-Meteo Weather,
 * Copernicus CAMS Air Quality, TomTom Orbis Traffic, and AI configuration truthfully.
 */
export function DataSourceIndicator({
  connectionState,
  health,
  trafficHealth,
  snapshot,
  onInspectDiagnostics,
  compact = false,
  className = '',
}: DataSourceIndicatorProps) {
  const backendOnline =
    connectionState !== 'backend_disconnected' && health?.status === 'ok';
  const weatherAvailable =
    snapshot?.sources.weather?.available ??
    health?.services?.weather === 'available';
  const aqAvailable =
    snapshot?.sources.air_quality?.available ??
    health?.services?.air_quality === 'available';
  const aiConfigured = Boolean(health?.ai?.configured);

  const resolvedTraffic: TrafficHealthResponse | null =
    trafficHealth ??
    (health?.services?.traffic
      ? {
          configured: health.services.traffic !== 'unconfigured',
          status: health.services.traffic,
          provider: 'TomTom Orbis Maps Traffic',
          message: '',
          checked_at: health.timestamp,
        }
      : null);
  const trafficConfigured = Boolean(resolvedTraffic?.configured);
  const trafficStatus = resolvedTraffic?.status ?? 'unconfigured';

  const weatherLabel = snapshot
    ? snapshot.sources.weather?.available
      ? snapshot.is_cached
        ? 'Weather: Live (Cached)'
        : 'Weather: Live & Fresh'
      : 'Weather: Unavailable'
    : weatherAvailable
      ? 'Weather: Ready'
      : 'Weather: Checking';

  const aqLabel = aqAvailable ? 'CAMS AQ: Active' : 'CAMS AQ: Unavailable';

  const trafficLabel = !resolvedTraffic
    ? 'Traffic: Checking'
    : !trafficConfigured
      ? 'Traffic: Key Unset'
      : trafficStatus === 'available'
        ? 'Traffic: Live'
        : 'Traffic: Unavailable';

  const trafficTone = !resolvedTraffic
    ? 'mineral'
    : !trafficConfigured
      ? 'coral'
      : trafficStatus === 'available'
        ? 'jade'
        : 'coral';

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <button
        type="button"
        onClick={onInspectDiagnostics}
        disabled={!onInspectDiagnostics}
        className="inline-flex items-center"
        title="Inspect backend and API diagnostics"
      >
        <StatusPill
          tone={
            backendOnline
              ? 'emerald'
              : connectionState === 'checking'
                ? 'coral'
                : 'red'
          }
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              backendOnline
                ? 'bg-[#16806A]'
                : connectionState === 'checking'
                  ? 'bg-[#E27B5B]'
                  : 'bg-[#B42336]'
            )}
          />
          <Activity className="h-3 w-3" />
          <span>
            {backendOnline
              ? 'Backend Online'
              : connectionState === 'checking'
                ? 'Checking Backend'
                : 'Backend Offline'}
          </span>
        </StatusPill>
      </button>

      {!compact && (
        <>
          <StatusPill tone={weatherAvailable ? 'jade' : 'red'}>
            <Cloud className="h-3 w-3" />
            <span>{weatherLabel}</span>
          </StatusPill>

          <StatusPill tone={aqAvailable ? 'sage' : 'coral'}>
            <Database className="h-3 w-3" />
            <span>{aqLabel}</span>
          </StatusPill>

          <StatusPill tone={trafficTone}>
            <Navigation className="h-3 w-3" />
            <span>{trafficLabel}</span>
          </StatusPill>
        </>
      )}

      <StatusPill tone={aiConfigured ? 'jade' : 'mineral'}>
        {aiConfigured ? (
          <>
            <Sparkles className="h-3 w-3" />
            <span>AI: {health?.ai?.model || 'Configured'}</span>
          </>
        ) : (
          <>
            <Cpu className="h-3 w-3" />
            <span>AI Config Required</span>
          </>
        )}
      </StatusPill>
    </div>
  );
}
