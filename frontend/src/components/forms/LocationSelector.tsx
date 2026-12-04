import { useState, type FormEvent } from 'react';
import { Info, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { ApiError, apiClient } from '@/services/apiClient';
import type { LocationCandidate } from '@/types/environment';
import { DEFAULT_BENGALURU, formatLocationLabel } from '@/utils/formatters';

const PRESET_CITIES: LocationCandidate[] = [
  DEFAULT_BENGALURU,
  {
    id: 1275339,
    name: 'Mumbai',
    admin1: 'Maharashtra',
    country: 'India',
    country_code: 'IN',
    latitude: 19.076,
    longitude: 72.8777,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 1273294,
    name: 'Delhi',
    admin1: 'Delhi',
    country: 'India',
    country_code: 'IN',
    latitude: 28.6139,
    longitude: 77.209,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 1264527,
    name: 'Chennai',
    admin1: 'Tamil Nadu',
    country: 'India',
    country_code: 'IN',
    latitude: 13.0827,
    longitude: 80.2707,
    timezone: 'Asia/Kolkata',
  },
];

interface LocationSearchProps {
  selectedLocation: LocationCandidate;
  onSelect: (location: LocationCandidate) => void;
  compact?: boolean;
  allowGeolocation?: boolean;
}

/**
 * Location search, quick city switcher, and non-intrusive geolocation control.
 * Keeps city search fully usable even when device geolocation is turned off.
 */
export function LocationSearch({
  selectedLocation,
  onSelect,
  compact = false,
  allowGeolocation = true,
}: LocationSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const handleSearch = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = query.trim();
    if (cleaned.length < 2) {
      setError('Enter at least 2 characters to search.');
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    setOpen(true);
    try {
      const resp = await apiClient.geocodeLocations(cleaned, 6);
      setResults(resp.results);
      if (resp.results.length === 0) {
        setError(`No matching locations found for "${cleaned}".`);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Location search failed.'
      );
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleGeolocation = () => {
    if (!('geolocation' in navigator)) {
      setNotice(
        'Location access is turned off. You can still explore any city using search.'
      );
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLoading(false);
        setOpen(false);
        onSelect({
          name: 'Browser Coordinates',
          country: 'Local Device Position',
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
        });
      },
      () => {
        setLoading(false);
        setNotice(
          'Location access is turned off. You can still explore any city using search.'
        );
      },
      { timeout: 8000 }
    );
  };

  const chooseCandidate = (loc: LocationCandidate) => {
    onSelect(loc);
    setOpen(false);
    setError(null);
    setNotice(null);
    setQuery('');
  };

  return (
    <div className="relative w-full">
      <form
        onSubmit={handleSearch}
        className={
          compact
            ? 'flex flex-nowrap items-center gap-1.5'
            : 'flex flex-wrap items-center gap-2'
        }
        role="search"
        aria-label="Search urban location"
      >
        <div className={compact ? 'relative min-w-[140px] flex-1' : 'relative min-w-[190px] flex-1'}>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8FA299]" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (error) setError(null);
            }}
            onFocus={() => setOpen(true)}
            placeholder={`Search city (active: ${selectedLocation.name})...`}
            aria-label="Search city or region"
            className="cs-input w-full py-2 pl-9 pr-8 text-xs sm:text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setError(null);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8FA299] hover:text-[#263531]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="cs-btn-primary px-3.5 py-2 text-xs disabled:opacity-60"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>

        {allowGeolocation && (
          <button
            type="button"
            onClick={handleGeolocation}
            disabled={loading}
            className="cs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-60"
            title="Use current browser coordinates if permission is granted"
          >
            <LocateFixed className="h-3.5 w-3.5 text-[#16806A]" />
            <span className="hidden sm:inline">My Location</span>
          </button>
        )}
      </form>

      {!compact && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#8FA299]">Quick presets:</span>
          {PRESET_CITIES.map((city) => {
            const active =
              city.name.toLowerCase() === selectedLocation.name.toLowerCase();
            return (
              <button
                key={city.name}
                type="button"
                onClick={() => chooseCandidate(city)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                    : 'border-[#DFE8DF] bg-[#FAF9F5] text-[#52645D] hover:border-[#16806A]/45 hover:text-[#263531]'
                }`}
              >
                {city.name}
              </button>
            );
          })}
        </div>
      )}

      {notice && (
        <div className="mt-2 flex items-start gap-2 rounded-xl border border-[#DFE8DF] bg-[#EAEFE9] px-3 py-2 text-xs text-[#263531]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16806A]" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <p className="mt-1.5 text-xs font-medium text-[#B42336]">{error}</p>
      )}

      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 z-40 mt-2 max-h-72 overflow-auto rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-1.5 shadow-[0_14px_34px_-12px_rgba(24,58,52,0.22)]">
          <div className="flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#8FA299]">
            <span>Matching Coordinates (Open-Meteo Geocoding)</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[#16806A] hover:underline"
            >
              Close
            </button>
          </div>
          {results.map((item, idx) => (
            <button
              key={`${item.name}-${item.latitude}-${idx}`}
              type="button"
              onClick={() => chooseCandidate(item)}
              className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-[#EAEFE9]"
            >
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16806A]" />
                <div>
                  <p className="font-semibold text-[#263531]">
                    {formatLocationLabel(item)}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-[#52645D]">
                    Lat {item.latitude.toFixed(4)}, Lon {item.longitude.toFixed(4)}
                    {item.timezone ? ` • ${item.timezone}` : ''}
                  </p>
                </div>
              </div>
              {typeof item.elevation === 'number' && (
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#8FA299]">
                  {Math.round(item.elevation)} m
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Alias preserving existing imports across pages and tests. */
export const LocationSelector = LocationSearch;
