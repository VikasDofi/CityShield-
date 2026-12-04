import { useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  Bike,
  Bus,
  Car,
  Crosshair,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Route,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';
import { StatusPill } from '@/components/common/StatusBadge';
import { apiClient } from '@/services/apiClient';
import type {
  AvoidOption,
  CalculatedRoute,
  DiscoveryMode,
  LocationCandidate,
  PlaceCategory,
  PlaceSummary,
  RouteCalculationResponse,
  RoutePoint,
  TrafficIncidentsResponse,
  TrafficSegmentResponse,
  TravelMode,
} from '@/types/environment';

interface RoutePlannerPanelProps {
  origin: RoutePoint | null;
  destination: RoutePoint | null;
  waypoints: RoutePoint[];
  onChangeOrigin: (pt: RoutePoint | null) => void;
  onChangeDestination: (pt: RoutePoint | null) => void;
  onRemoveWaypoint: (index: number) => void;
  onAddWaypoint: (pt: RoutePoint) => void;
  pickTarget: 'origin' | 'destination' | null;
  onSetPickTarget: (target: 'origin' | 'destination' | null) => void;
  travelMode: TravelMode;
  onChangeTravelMode: (mode: TravelMode) => void;
  avoidOptions: AvoidOption[];
  onToggleAvoid: (opt: AvoidOption) => void;
  routeResponse: RouteCalculationResponse | null;
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
  loadingRoutes: boolean;
  onCalculate: (forceRefresh?: boolean) => void;
  alongRoutePlaces: PlaceSummary[];
  loadingAlongRoute: boolean;
  alongCorridorMeters: number;
  onChangeCorridorMeters: (m: number) => void;
  alongMode: DiscoveryMode;
  onChangeAlongMode: (m: DiscoveryMode) => void;
  alongCategory: PlaceCategory | 'all';
  onChangeAlongCategory: (c: PlaceCategory | 'all') => void;
  onSearchAlongRoute: () => void;
  onSelectPlace: (place: PlaceSummary) => void;
  trafficSegment: TrafficSegmentResponse | null;
  trafficIncidents: TrafficIncidentsResponse | null;
}

function formatDurationMin(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function congestionTone(level: CalculatedRoute['congestion_level']) {
  if (level === 'free') return 'emerald' as const;
  if (level === 'moderate') return 'amber' as const;
  if (level === 'heavy' || level === 'closed') return 'red' as const;
  return 'mineral' as const;
}

function congestionLabel(route: CalculatedRoute): string {
  if (!route.traffic_aware) return 'No Live Traffic';
  switch (route.congestion_level) {
    case 'free':
      return 'Moving smoothly';
    case 'moderate':
      return 'Slowing down';
    case 'heavy':
      return 'Heavy congestion';
    case 'closed':
      return 'Road closure';
    default:
      return 'Traffic unknown';
  }
}

export function RoutePlannerPanel({
  origin,
  destination,
  waypoints,
  onChangeOrigin,
  onChangeDestination,
  onRemoveWaypoint,
  onAddWaypoint,
  pickTarget,
  onSetPickTarget,
  travelMode,
  onChangeTravelMode,
  avoidOptions,
  onToggleAvoid,
  routeResponse,
  selectedRouteId,
  onSelectRoute,
  loadingRoutes,
  onCalculate,
  alongRoutePlaces,
  loadingAlongRoute,
  alongCorridorMeters,
  onChangeCorridorMeters,
  alongMode,
  onChangeAlongMode,
  alongCategory,
  onChangeAlongCategory,
  onSearchAlongRoute,
  onSelectPlace,
  trafficSegment,
  trafficIncidents,
}: RoutePlannerPanelProps) {
  const [originQuery, setOriginQuery] = useState(origin?.label || '');
  const [destQuery, setDestQuery] = useState(destination?.label || '');
  const [originSuggestions, setOriginSuggestions] = useState<LocationCandidate[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<LocationCandidate[]>([]);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const runSearch = async (query: string, target: 'origin' | 'destination') => {
    if (target === 'origin') setOriginQuery(query);
    else setDestQuery(query);

    if (query.trim().length < 2) {
      if (target === 'origin') setOriginSuggestions([]);
      else setDestSuggestions([]);
      return;
    }
    try {
      const res = await apiClient.geocodeLocations(query.trim());
      if (target === 'origin') setOriginSuggestions(res.results.slice(0, 5));
      else setDestSuggestions(res.results.slice(0, 5));
    } catch {
      if (target === 'origin') setOriginSuggestions([]);
      else setDestSuggestions([]);
    }
  };

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('Browser geolocation is unavailable in this environment.');
      return;
    }
    setGeoStatus('Requesting device location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: RoutePoint = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          label: 'My Current Location',
        };
        onChangeOrigin(pt);
        setOriginQuery('My Current Location');
        setGeoStatus(null);
      },
      (err) => {
        setGeoStatus(
          err.code === 1
            ? 'Location permission denied. Type a place or pick on the 3D map.'
            : 'Unable to determine current location.'
        );
      },
      { timeout: 6000 }
    );
  };

  const handleSwap = () => {
    const prevO = origin;
    const prevD = destination;
    onChangeOrigin(prevD);
    onChangeDestination(prevO);
    setOriginQuery(prevD?.label || (prevD ? `${prevD.latitude.toFixed(4)}, ${prevD.longitude.toFixed(4)}` : ''));
    setDestQuery(prevO?.label || (prevO ? `${prevO.latitude.toFixed(4)}, ${prevO.longitude.toFixed(4)}` : ''));
  };

  const activeRoute =
    routeResponse?.routes.find((r) => r.route_id === selectedRouteId) ??
    routeResponse?.routes[0] ??
    null;

  return (
    <div className="space-y-4">
      {/* Plan Your Journey Card */}
      <GlassPanel padding="md">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#16806A]">
              Plan Your Journey
            </p>
            <h2 className="font-display text-base font-bold text-[#183A34]">
              Shortest vs Fastest Traffic Routes
            </h2>
          </div>
          <button
            type="button"
            onClick={handleSwap}
            disabled={!origin && !destination}
            title="Swap origin and destination"
            className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] p-1.5 text-[#52645D] transition hover:bg-[#EAEFE9] disabled:opacity-40"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Origin Input */}
        <div className="mt-3 space-y-2.5">
          <div className="relative">
            <label className="text-[11px] font-semibold text-[#52645D]" htmlFor="explorer-origin-input">
              Origin
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                id="explorer-origin-input"
                type="text"
                value={originQuery}
                onChange={(e) => void runSearch(e.target.value, 'origin')}
                placeholder={origin?.label || 'Search starting point or click map…'}
                className="w-full rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3 py-2 text-xs text-[#263531] outline-none focus:border-[#16806A]"
              />
              <button
                type="button"
                onClick={handleUseMyLocation}
                title="Use my current location"
                className="shrink-0 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-2.5 text-[#16806A] hover:bg-[#EAEFE9]"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSetPickTarget(pickTarget === 'origin' ? null : 'origin')}
                aria-pressed={pickTarget === 'origin'}
                title="Click anywhere on 3D map to set origin"
                className={`shrink-0 rounded-xl border px-2.5 text-[11px] font-semibold transition ${
                  pickTarget === 'origin'
                    ? 'border-[#183A34] bg-[#C9EA58] text-[#183A34]'
                    : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#263531] hover:bg-[#EAEFE9]'
                }`}
              >
                Map
              </button>
            </div>
            {originSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 z-30 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] shadow-lg">
                {originSuggestions.map((cand) => (
                  <button
                    key={`${cand.name}-${cand.latitude}-${cand.longitude}`}
                    type="button"
                    onClick={() => {
                      const pt: RoutePoint = {
                        latitude: cand.latitude,
                        longitude: cand.longitude,
                        label: cand.name,
                      };
                      onChangeOrigin(pt);
                      setOriginQuery(cand.name);
                      setOriginSuggestions([]);
                    }}
                    className="block w-full border-b border-[#F2F5F2] px-3 py-2 text-left text-xs hover:bg-[#F4F8F5]"
                  >
                    <span className="font-semibold text-[#183A34]">{cand.name}</span>
                    <span className="ml-1 text-[#52645D]">
                      {[cand.admin1, cand.country].filter(Boolean).join(', ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Intermediate Waypoints */}
          {waypoints.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[#DFE8DF] bg-[#F7F7F2] p-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#52645D]">
                Added Route Stops ({waypoints.length})
              </p>
              {waypoints.map((wp, idx) => (
                <div
                  key={`${wp.latitude}-${wp.longitude}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate font-medium text-[#183A34]">
                    {idx + 1}. {wp.label || `${wp.latitude.toFixed(4)}, ${wp.longitude.toFixed(4)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveWaypoint(idx)}
                    aria-label={`Remove stop ${idx + 1}`}
                    className="text-[#9B492E] hover:text-[#183A34]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Destination Input */}
          <div className="relative">
            <label className="text-[11px] font-semibold text-[#52645D]" htmlFor="explorer-dest-input">
              Destination
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                id="explorer-dest-input"
                type="text"
                value={destQuery}
                onChange={(e) => void runSearch(e.target.value, 'destination')}
                placeholder={destination?.label || 'Search destination or click map…'}
                className="w-full rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3 py-2 text-xs text-[#263531] outline-none focus:border-[#16806A]"
              />
              <button
                type="button"
                onClick={() =>
                  onSetPickTarget(pickTarget === 'destination' ? null : 'destination')
                }
                aria-pressed={pickTarget === 'destination'}
                title="Click anywhere on 3D map to set destination"
                className={`shrink-0 rounded-xl border px-2.5 text-[11px] font-semibold transition ${
                  pickTarget === 'destination'
                    ? 'border-[#E27B5B] bg-[#FDF1EC] text-[#9B492E]'
                    : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#263531] hover:bg-[#EAEFE9]'
                }`}
              >
                Map
              </button>
            </div>
            {destSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 z-30 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] shadow-lg">
                {destSuggestions.map((cand) => (
                  <button
                    key={`${cand.name}-${cand.latitude}-${cand.longitude}`}
                    type="button"
                    onClick={() => {
                      const pt: RoutePoint = {
                        latitude: cand.latitude,
                        longitude: cand.longitude,
                        label: cand.name,
                      };
                      onChangeDestination(pt);
                      setDestQuery(cand.name);
                      setDestSuggestions([]);
                    }}
                    className="block w-full border-b border-[#F2F5F2] px-3 py-2 text-left text-xs hover:bg-[#F4F8F5]"
                  >
                    <span className="font-semibold text-[#183A34]">{cand.name}</span>
                    <span className="ml-1 text-[#52645D]">
                      {[cand.admin1, cand.country].filter(Boolean).join(', ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {geoStatus && (
            <p className="text-[11px] font-medium text-[#9B492E]">{geoStatus}</p>
          )}
          {pickTarget && (
            <div className="rounded-xl border border-[#16806A]/35 bg-[#E7F2EE] px-3 py-2 text-[11px] font-medium text-[#183A34]">
              Click any point on the 3D map to set your <strong>{pickTarget}</strong> (or drag pins directly).
            </div>
          )}

          {/* Travel Mode & Avoidances */}
          <div className="grid grid-cols-4 gap-1.5 pt-1">
            {(
              [
                { id: 'car', label: 'Drive', icon: Car },
                { id: 'bicycle', label: 'Cycle', icon: Bike },
                { id: 'pedestrian', label: 'Walk', icon: Footprints },
                { id: 'bus', label: 'Bus', icon: Bus },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTravelMode(id)}
                className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition ${
                  travelMode === id
                    ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                    : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D] hover:bg-[#EAEFE9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'tollRoads', label: 'No Tolls' },
                { id: 'motorways', label: 'No Motorways' },
                { id: 'ferries', label: 'No Ferries' },
              ] as const
            ).map((opt) => {
              const active = avoidOptions.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onToggleAvoid(opt.id)}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                    active
                      ? 'border-[#16806A] bg-[#E7F2EE] text-[#183A34]'
                      : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={!origin || !destination || loadingRoutes}
              onClick={() => onCalculate(false)}
              className="cs-btn-primary flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs disabled:opacity-50"
            >
              {loadingRoutes ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              {loadingRoutes ? 'Calculating Road Routes…' : 'Compare Routes'}
            </button>
            <button
              type="button"
              disabled={!origin || !destination || loadingRoutes}
              onClick={() => onCalculate(true)}
              title="Refresh route timings"
              className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3 text-[#263531] hover:bg-[#EAEFE9] disabled:opacity-45"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </GlassPanel>

      {/* Route Options & Trade-off Comparison */}
      {routeResponse && (
        <GlassPanel padding="md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#16806A]">
                Route Analysis
              </p>
              <p className="mt-0.5 text-xs text-[#263531]">{routeResponse.message}</p>
            </div>
            <StatusPill tone={routeResponse.traffic_aware ? 'emerald' : 'mineral'}>
              {routeResponse.traffic_aware ? 'Live Traffic' : 'No Live Traffic'}
            </StatusPill>
          </div>

          {!routeResponse.available ? (
            <div className="mt-3 rounded-xl border border-[#E27B5B]/40 bg-[#FDF1EC] p-3 text-xs text-[#9B492E]">
              {routeResponse.message}
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {routeResponse.routes.map((rt) => {
                const selected = rt.route_id === activeRoute?.route_id;
                return (
                  <button
                    key={rt.route_id}
                    type="button"
                    onClick={() => onSelectRoute(rt.route_id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-[#16806A] bg-[#EBF5F0] shadow-xs'
                        : 'border-[#DFE8DF] bg-[#FFFFFF] hover:border-[#16806A]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[#183A34]">
                        <Route className="h-3.5 w-3.5 text-[#16806A]" />
                        {rt.label}
                      </span>
                      <StatusPill tone={congestionTone(rt.congestion_level)}>
                        {congestionLabel(rt)}
                      </StatusPill>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#263531]">
                      <span>{formatDurationMin(rt.travel_time_seconds)}</span>
                      <span>{rt.distance_km.toFixed(2)} km</span>
                      {rt.traffic_aware && typeof rt.traffic_delay_seconds === 'number' && (
                        <span className="text-[#9B492E]">
                          +{Math.max(0, Math.round(rt.traffic_delay_seconds / 60))}m traffic delay
                        </span>
                      )}
                      {rt.matches_shortest && rt.route_role === 'fastest' && (
                        <span className="text-[#16806A]">Matches shortest path</span>
                      )}
                    </div>
                  </button>
                );
              })}

              <p className="pt-1 text-[10px] text-[#52645D]">
                Provider: {routeResponse.provider}
                {routeResponse.stale_fallback ? ' • Cached snapshot preserved' : ''}
              </p>
            </div>
          )}
        </GlassPanel>
      )}

      {/* Discover Along the Way */}
      {activeRoute && activeRoute.geometry.coordinates.length >= 2 && (
        <GlassPanel padding="md">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#16806A]">
                Discover Along The Way
              </p>
              <h3 className="font-display text-sm font-bold text-[#183A34]">
                Places Inside Route Corridor
              </h3>
            </div>
            <button
              type="button"
              onClick={onSearchAlongRoute}
              disabled={loadingAlongRoute}
              className="inline-flex items-center gap-1 rounded-xl bg-[#183A34] px-3 py-1.5 text-[11px] font-semibold text-[#C9EA58] hover:opacity-95 disabled:opacity-50"
            >
              {loadingAlongRoute ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              Scan Route
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
            <select
              aria-label="Corridor distance"
              value={alongCorridorMeters}
              onChange={(e) => onChangeCorridorMeters(Number(e.target.value))}
              className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2 py-1 text-[#263531]"
            >
              <option value={300}>Within 300 m</option>
              <option value={500}>Within 500 m</option>
              <option value={1000}>Within 1 km</option>
              <option value={1500}>Within 1.5 km</option>
            </select>
            <select
              aria-label="Discovery style"
              value={alongMode}
              onChange={(e) => onChangeAlongMode(e.target.value as DiscoveryMode)}
              className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2 py-1 text-[#263531]"
            >
              <option value="popular">Popular Stops</option>
              <option value="hidden_gems">Hidden Gems</option>
            </select>
            <select
              aria-label="Category filter"
              value={alongCategory}
              onChange={(e) =>
                onChangeAlongCategory(e.target.value as PlaceCategory | 'all')
              }
              className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2 py-1 text-[#263531]"
            >
              <option value="all">All Categories</option>
              <option value="food_drink">Food & Coffee</option>
              <option value="nature_outdoor">Parks & Nature</option>
              <option value="tourism_culture">Culture & Landmarks</option>
              <option value="important_facilities">ATMs, Transit & Clinics</option>
            </select>
          </div>

          {alongRoutePlaces.length > 0 && (
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
              {alongRoutePlaces.map((pl) => (
                <div
                  key={pl.place_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlace(pl)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate font-semibold text-[#183A34]">{pl.name}</p>
                    <p className="truncate text-[11px] text-[#52645D]">
                      {pl.subcategory}
                      {typeof pl.distance_from_route_meters === 'number'
                        ? ` • ${pl.distance_from_route_meters} m off route`
                        : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAddWaypoint({
                        latitude: pl.latitude,
                        longitude: pl.longitude,
                        label: pl.name,
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#16806A]/35 bg-[#E7F2EE] px-2 py-1 text-[11px] font-semibold text-[#183A34] hover:bg-[#D4EAE2]"
                  >
                    <Plus className="h-3 w-3" />
                    Add Stop
                  </button>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>
      )}

      {/* Live Traffic Analyzer Card */}
      <GlassPanel padding="md">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#16806A]">
            <Activity className="h-3.5 w-3.5" />
            Live Traffic Analyzer
          </p>
          <StatusPill tone={trafficSegment?.available ? 'emerald' : 'mineral'}>
            {trafficSegment?.simple_condition_label || 'Awaiting click'}
          </StatusPill>
        </div>
        {!trafficSegment || !trafficSegment.configured ? (
          <p className="mt-2 text-xs leading-relaxed text-[#52645D]">
            {trafficSegment?.message ||
              'Click any road on the 3D map to inspect road speed & incidents (live flow speeds require backend TOMTOM_API_KEY).'}
          </p>
        ) : (
          <div className="mt-2 space-y-1.5 text-xs text-[#263531]">
            <p className="font-semibold text-[#183A34]">
              {trafficSegment.nearest_road_name || 'Selected Road Segment'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#F7F7F2] p-2">
                <p className="text-[10px] text-[#52645D]">Current Speed</p>
                <p className="font-bold text-[#183A34]">
                  {trafficSegment.current_speed_kmh !== null &&
                  trafficSegment.current_speed_kmh !== undefined
                    ? `${Math.round(trafficSegment.current_speed_kmh)} km/h`
                    : 'Unavailable'}
                </p>
              </div>
              <div className="rounded-lg bg-[#F7F7F2] p-2">
                <p className="text-[10px] text-[#52645D]">Free-Flow Speed</p>
                <p className="font-bold text-[#183A34]">
                  {trafficSegment.free_flow_speed_kmh !== null &&
                  trafficSegment.free_flow_speed_kmh !== undefined
                    ? `${Math.round(trafficSegment.free_flow_speed_kmh)} km/h`
                    : 'Unavailable'}
                </p>
              </div>
            </div>
            {trafficIncidents && trafficIncidents.count > 0 && (
              <p className="flex items-center gap-1 text-[11px] font-medium text-[#9B492E]">
                <MapPin className="h-3 w-3" />
                {trafficIncidents.count} nearby active road incident(s)
              </p>
            )}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
