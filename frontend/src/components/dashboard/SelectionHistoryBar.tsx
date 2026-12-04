import { useNavigate } from 'react-router-dom';
import { Clock, GitCompareArrows, MapPin, Trash2 } from 'lucide-react';
import type { AreaSelectionRecord, LocationCandidate } from '@/types/environment';
import { formatMetricValue } from '@/utils/formatters';

interface SelectionHistoryBarProps {
  history: AreaSelectionRecord[];
  activePointId: string | null;
  selectedLocation: LocationCandidate;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onPrepareComparison: (locations: LocationCandidate[]) => void;
}

/**
 * Session Selection History strip enabling one-click revisitation, removal,
 * and direct multi-area comparison inside /compare.
 */
export function SelectionHistoryBar({
  history,
  activePointId,
  selectedLocation,
  onSelect,
  onRemove,
  onPrepareComparison,
}: SelectionHistoryBarProps) {
  const navigate = useNavigate();

  if (history.length === 0) {
    return null;
  }

  const handleCompareAreas = () => {
    const picked = history.slice(0, 3).map(
      (item): LocationCandidate => ({
        name: item.label,
        admin1: item.snapshot?.location?.admin1 ?? selectedLocation.admin1,
        country: item.snapshot?.location?.country ?? selectedLocation.country,
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.snapshot?.location?.timezone ?? selectedLocation.timezone,
        elevation: item.snapshot?.location?.elevation ?? null,
      })
    );
    const merged =
      picked.length === 1 ? [selectedLocation, picked[0]] : picked;
    onPrepareComparison(merged);
    navigate('/compare');
  };

  return (
    <section
      aria-label="Session Selection History"
      className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE8DF] pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#183A34] text-[#C9EA58]">
            <Clock className="h-3.5 w-3.5" />
          </span>
          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[#183A34]">
              Inspected Coordinates ({history.length})
            </h3>
            <p className="text-[11px] text-[#52645D]">
              Click any inspected marker pill to reopen its snapshot or compare areas side-by-side.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCompareAreas}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#183A34] px-3 py-1.5 text-xs font-semibold text-[#C9EA58] transition hover:bg-[#21463D]"
        >
          <GitCompareArrows className="h-3.5 w-3.5" />
          Compare Selected Areas
        </button>
      </div>

      <div className="mt-3 flex gap-2.5 overflow-x-auto pb-1">
        {history.map((item) => {
          const isActive = item.id === activePointId;
          const tempText = item.snapshot
            ? formatMetricValue(item.snapshot.weather_current?.temperature_2m)
            : '—';
          const trafficText = item.trafficSegment?.matched_road
            ? `${item.trafficSegment.current_speed_kmh ?? '—'} km/h`
            : item.trafficSegment?.configured === false
              ? 'Key unset'
              : 'No road';

          return (
            <div
              key={item.id}
              className={`flex min-w-[225px] shrink-0 items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                isActive
                  ? 'border-[#183A34] bg-[#FFFFFF] shadow-[0_6px_18px_-12px_rgba(24,58,52,0.38)]'
                  : 'border-[#DFE8DF] bg-[#F7F5EF] hover:border-[#16806A]/45 hover:bg-[#FFFFFF]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isActive ? 'bg-[#C9EA58] ring-2 ring-[#183A34]' : 'bg-[#16806A]'
                    }`}
                  />
                  <span className="truncate font-display text-xs font-bold text-[#263531]">
                    {item.label}
                  </span>
                </div>
                <p className="mt-0.5 flex items-center gap-1 font-mono text-[10px] tabular-nums text-[#52645D]">
                  <MapPin className="h-2.5 w-2.5 shrink-0 text-[#8FA299]" />
                  {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                </p>
                <p className="mt-1 text-[10.5px] font-medium text-[#183A34]">
                  {tempText} • Traffic: {trafficText}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={`Remove ${item.label} from history`}
                className="rounded-lg p-1 text-[#8FA299] transition hover:bg-[#EAEFE9] hover:text-[#B42336]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
