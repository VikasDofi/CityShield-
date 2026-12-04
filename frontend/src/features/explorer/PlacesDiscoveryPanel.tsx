import {
  Camera,
  Coffee,
  Compass,
  ExternalLink,
  Gem,
  HeartHandshake,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  ShoppingBag,
  Sparkles,
  Trees,
} from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';
import { StatusPill } from '@/components/common/StatusBadge';
import type {
  DiscoveryMode,
  PlaceCategory,
  PlaceDetailResponse,
  PlaceSummary,
} from '@/types/environment';

interface PlacesDiscoveryPanelProps {
  mode: DiscoveryMode;
  onChangeMode: (mode: DiscoveryMode) => void;
  radiusMeters: number;
  onChangeRadius: (radius: number) => void;
  selectedCategories: PlaceCategory[];
  onToggleCategory: (category: PlaceCategory) => void;
  places: PlaceSummary[];
  totalAvailable: number;
  offset: number;
  pageSize: number;
  onChangeOffset: (nextOffset: number) => void;
  providersUsed: string[];
  statusMessage: string;
  loading: boolean;
  onRefresh: () => void;
  selectedPlaceId: string | null;
  onSelectPlace: (place: PlaceSummary) => void;
  placeDetail: PlaceDetailResponse | null;
  loadingDetail: boolean;
  onDirectionsToPlace: (place: PlaceSummary) => void;
}

const CATEGORY_CONFIG: Array<{
  id: PlaceCategory;
  label: string;
  icon: typeof Coffee;
}> = [
  { id: 'food_drink', label: 'Food & Drink', icon: Coffee },
  { id: 'shopping_entertainment', label: 'Shopping & Fun', icon: ShoppingBag },
  { id: 'tourism_culture', label: 'Culture', icon: Compass },
  { id: 'nature_outdoor', label: 'Nature', icon: Trees },
  { id: 'important_facilities', label: 'Facilities', icon: HeartHandshake },
];

export function PlacesDiscoveryPanel({
  mode,
  onChangeMode,
  radiusMeters,
  onChangeRadius,
  selectedCategories,
  onToggleCategory,
  places,
  totalAvailable,
  offset,
  pageSize,
  onChangeOffset,
  providersUsed,
  statusMessage,
  loading,
  onRefresh,
  selectedPlaceId,
  onSelectPlace,
  placeDetail,
  loadingDetail,
  onDirectionsToPlace,
}: PlacesDiscoveryPanelProps) {
  return (
    <div className="space-y-4">
      <GlassPanel padding="md">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#16806A]">
              World Explorer
            </p>
            <h2 className="font-display text-base font-bold text-[#183A34]">
              {mode === 'hidden_gems'
                ? 'Hidden Gem Discovery'
                : 'Must-Visit Places & Landmarks'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] font-semibold text-[#183A34] hover:bg-[#EAEFE9] disabled:opacity-50"
          >
            {loading ? 'Scanning…' : 'Scan Area'}
          </button>
        </div>

        {/* Mode A Must-Visit vs Mode B Hidden Gems Switch */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#F2F4EF] p-1">
          <button
            type="button"
            onClick={() => onChangeMode('popular')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              mode === 'popular'
                ? 'bg-[#183A34] text-[#C9EA58] shadow-xs'
                : 'text-[#52645D] hover:text-[#183A34]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Must-Visit Places
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('hidden_gems')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              mode === 'hidden_gems'
                ? 'bg-[#183A34] text-[#C9EA58] shadow-xs'
                : 'text-[#52645D] hover:text-[#183A34]'
            }`}
          >
            <Gem className="h-3.5 w-3.5" />
            Hidden Gems
          </button>
        </div>

        {mode === 'hidden_gems' && (
          <p className="mt-2 rounded-lg bg-[#F7F5EF] px-2.5 py-1.5 text-[10.5px] text-[#52645D]">
            <strong>Hidden Gem Discovery:</strong> Exploratory independent and heritage suggestions derived from category heuristics — not claimed as verified secret destinations.
          </p>
        )}

        {/* Radius Options + Custom Radius */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#52645D]">Radius:</span>
          {[500, 1000, 3000, 5000, 10000].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeRadius(r)}
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                radiusMeters === r
                  ? 'border-[#16806A] bg-[#E7F2EE] text-[#183A34]'
                  : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:bg-[#EAEFE9]'
              }`}
            >
              {r >= 1000 ? `${r / 1000} km` : `${r} m`}
            </button>
          ))}
          <label className="ml-1 inline-flex items-center gap-1 text-[10px] text-[#52645D]">
            <span>Custom</span>
            <input
              type="number"
              aria-label="Custom radius in meters"
              min={200}
              max={10000}
              step={250}
              value={radiusMeters}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v) && v >= 200 && v <= 10000) {
                  onChangeRadius(v);
                }
              }}
              className="w-16 rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-1.5 py-0.5 text-[11px] text-[#263531]"
            />
            <span>m</span>
          </label>
        </div>

        {/* Categories */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {CATEGORY_CONFIG.map(({ id, label, icon: Icon }) => {
            const active = selectedCategories.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onToggleCategory(id)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                    : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:border-[#16806A]/45'
                }`}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            );
          })}
        </div>

        <p className="mt-2.5 text-[11px] text-[#52645D]">
          {statusMessage}
          {providersUsed.length > 0 ? ` • Sources: ${providersUsed.join(', ')}` : ''}
        </p>
      </GlassPanel>

      {/* Verified Place Photo & Metadata Card when a place is selected */}
      {selectedPlaceId && (
        <GlassPanel padding="md" className="border-[#16806A]/35">
          {loadingDetail ? (
            <div className="flex items-center gap-2 py-6 text-xs text-[#52645D]">
              <Loader2 className="h-4 w-4 animate-spin text-[#16806A]" />
              Verifying Wikimedia Commons / OpenTripMap photos…
            </div>
          ) : placeDetail ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <StatusPill tone="mineral">{placeDetail.place.subcategory}</StatusPill>
                  <h3 className="mt-1 font-display text-sm font-bold text-[#183A34]">
                    {placeDetail.place.name}
                  </h3>
                  {placeDetail.place.address && (
                    <p className="mt-0.5 text-[11px] text-[#52645D]">
                      {placeDetail.place.address}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDirectionsToPlace(placeDetail.place)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#183A34] px-3 py-1.5 text-[11px] font-semibold text-[#C9EA58] hover:opacity-95"
                >
                  <Navigation className="h-3 w-3" />
                  Directions
                </button>
              </div>

              {/* Authentic Media Gallery OR Honest Unavailable Notice */}
              {placeDetail.media_status === 'available' && placeDetail.media.length > 0 ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    {placeDetail.media.slice(0, 2).map((item) => (
                      <figure
                        key={item.url}
                        className="overflow-hidden rounded-xl border border-[#DFE8DF] bg-[#FFFFFF]"
                      >
                        <img
                          src={item.thumb_url || item.url}
                          alt={item.title}
                          loading="lazy"
                          className="h-40 w-full object-cover"
                        />
                        <figcaption className="px-2.5 py-1.5 text-[10px] leading-snug text-[#52645D]">
                          <span className="font-semibold text-[#183A34]">{item.source_name}</span>
                          {` — ${item.attribution_text}`}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-[#DFE8DF] bg-[#F7F7F2] px-3 py-2.5 text-xs text-[#52645D]">
                  <Camera className="h-4 w-4 text-[#8FA299]" />
                  <span>{placeDetail.media_message || 'Photo not available.'}</span>
                </div>
              )}

              {placeDetail.place.description && (
                <p className="text-xs leading-relaxed text-[#263531]">
                  {placeDetail.place.description}
                </p>
              )}

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#52645D]">
                {placeDetail.place.opening_hours && (
                  <span>Hours: {placeDetail.place.opening_hours}</span>
                )}
                {placeDetail.place.cuisine && (
                  <span>Cuisine: {placeDetail.place.cuisine}</span>
                )}
                {placeDetail.place.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    {placeDetail.place.phone}
                  </span>
                )}
                {placeDetail.place.website && (
                  <a
                    href={placeDetail.place.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#16806A] underline"
                  >
                    Website
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <a
                  href={`https://www.openstreetmap.org/?mlat=${placeDetail.place.latitude}&mlon=${placeDetail.place.longitude}#map=18/${placeDetail.place.latitude}/${placeDetail.place.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#52645D] underline"
                >
                  Source Map ({placeDetail.place.provider})
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : null}
        </GlassPanel>
      )}

      {/* Discovered Places List + Pagination */}
      <GlassPanel padding="md">
        {loading && places.length === 0 ? (
          <div className="flex items-center gap-2 py-8 text-xs text-[#52645D]">
            <Loader2 className="h-4 w-4 animate-spin text-[#16806A]" />
            Loading places from OpenStreetMap & connected catalogs…
          </div>
        ) : places.length === 0 ? (
          <p className="py-4 text-xs text-[#52645D]">
            No places matched this filter. Try expanding the radius or switching categories.
          </p>
        ) : (
          <>
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {places.map((pl) => {
                const selected = pl.place_id === selectedPlaceId;
                return (
                  <div
                    key={pl.place_id}
                    className={`rounded-xl border p-3 transition ${
                      selected
                        ? 'border-[#16806A] bg-[#EBF5F0]'
                        : 'border-[#DFE8DF] bg-[#FFFFFF] hover:border-[#16806A]/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectPlace(pl)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#16806A]" />
                          <span className="truncate text-xs font-bold text-[#183A34]">
                            {pl.name}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#52645D]">
                          {pl.subcategory}
                          {typeof pl.distance_meters === 'number'
                            ? ` • ${pl.distance_meters} m away`
                            : ''}
                          {pl.discovery_reason ? ` • ${pl.discovery_reason}` : ''}
                        </p>
                        {pl.address && (
                          <p className="mt-0.5 truncate text-[10px] text-[#6A7E77]">
                            {pl.address}
                          </p>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDirectionsToPlace(pl)}
                        title={`Get directions to ${pl.name}`}
                        className="shrink-0 rounded-lg border border-[#DFE8DF] bg-[#F7F7F2] px-2 py-1 text-[10px] font-semibold text-[#183A34] hover:bg-[#EAEFE9]"
                      >
                        Go
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {totalAvailable > pageSize && (
              <div className="mt-3 flex items-center justify-between border-t border-[#DFE8DF] pt-2.5 text-[11px]">
                <button
                  type="button"
                  disabled={offset <= 0 || loading}
                  onClick={() => onChangeOffset(Math.max(0, offset - pageSize))}
                  className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2.5 py-1 font-semibold text-[#183A34] disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-[#52645D]">
                  {offset + 1}–{Math.min(offset + places.length, totalAvailable)} of{' '}
                  {totalAvailable}
                </span>
                <button
                  type="button"
                  disabled={offset + pageSize >= totalAvailable || loading}
                  onClick={() => onChangeOffset(offset + pageSize)}
                  className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2.5 py-1 font-semibold text-[#183A34] disabled:opacity-40"
                >
                  Next Page
                </button>
              </div>
            )}
          </>
        )}
      </GlassPanel>
    </div>
  );
}
