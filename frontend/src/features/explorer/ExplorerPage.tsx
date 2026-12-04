import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award,
  Bus,
  Car,
  Compass,
  Navigation,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Trees,
} from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';
import { StatusPill } from '@/components/common/StatusBadge';
import { CityMap3D } from '@/components/maps/CityMap3D';
import {
  CITYSHIELD_EASTER_EGGS,
  claimEasterEgg,
  loadEasterEggProgress,
  matchEasterEggByQuery,
  playEasterEggChime,
  saveEasterEggProgress,
  type EasterEggItem,
} from '@/components/maps/EasterEggRegistry';
import {
  inferDrivingSide,
  type TrafficDensityMode,
} from '@/components/maps/ThreeCityVehiclesLayer';
import { useAppContext } from '@/hooks/useAppContext';
import { apiClient } from '@/services/apiClient';
import { PlacesDiscoveryPanel } from '@/features/explorer/PlacesDiscoveryPanel';
import { RoutePlannerPanel } from '@/features/explorer/RoutePlannerPanel';
import { EasterEggToastModal } from '@/features/explorer/EasterEggToastModal';
import type {
  AvoidOption,
  DiscoveryMode,
  PlaceCategory,
  PlaceDetailResponse,
  PlaceSummary,
  RouteCalculationResponse,
  RoutePoint,
  SelectedMapFeatureMeta,
  SimulationNetworkResponse,
  TrafficIncidentsResponse,
  TrafficSegmentResponse,
  TravelMode,
  VehiclePositionsResponse,
} from '@/types/environment';
import { formatLocationLabel } from '@/utils/formatters';

type ExplorerWorkspaceMode = 'explore' | 'navigate' | 'live_city';

export function ExplorerPage() {
  const {
    selectedLocation,
    setSelectedLocation,
    trafficHealth,
    activePoint,
    selectionHistory,
    inspectMapPoint,
    selectHistoryPoint,
  } = useAppContext();

  const [searchParams] = useSearchParams();
  const initialModeParam = searchParams.get('mode');
  const [workspaceMode, setWorkspaceMode] = useState<ExplorerWorkspaceMode>(() =>
    initialModeParam === 'navigate'
      ? 'navigate'
      : initialModeParam === 'live_city'
        ? 'live_city'
        : 'explore'
  );

  // Quick explorer search bar (geocodes cities/landmarks AND unlocks secret Easter egg phrases)
  const [explorerQuery, setExplorerQuery] = useState('');
  const [searchNotice, setSearchNotice] = useState<string | null>(null);

  // Places state (World Explorer)
  const PAGE_SIZE = 20;
  const [placeMode, setPlaceMode] = useState<DiscoveryMode>('popular');
  const [radiusMeters, setRadiusMeters] = useState<number>(2000);
  const [selectedCategories, setSelectedCategories] = useState<PlaceCategory[]>([]);
  const [placeOffset, setPlaceOffset] = useState<number>(0);
  const [placesTotal, setPlacesTotal] = useState<number>(0);
  const [places, setPlaces] = useState<PlaceSummary[]>([]);
  const [placesProviders, setPlacesProviders] = useState<string[]>([]);
  const [placesMessage, setPlacesMessage] = useState(
    'Click Scan Area or pan to a city to explore mapped POIs.'
  );
  const [placesLoading, setPlacesLoading] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [focusPlaceTrigger, setFocusPlaceTrigger] = useState<PlaceSummary | null>(null);
  const [placeDetail, setPlaceDetail] = useState<PlaceDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Route Navigation state
  const [routeOrigin, setRouteOrigin] = useState<RoutePoint | null>(() => ({
    latitude: selectedLocation.latitude,
    longitude: selectedLocation.longitude,
    label: selectedLocation.name,
  }));
  const [routeDestination, setRouteDestination] = useState<RoutePoint | null>(() => {
    const dLat = searchParams.get('destLat');
    const dLon = searchParams.get('destLon');
    const dLabel = searchParams.get('destLabel');
    if (dLat && dLon && !Number.isNaN(Number(dLat)) && !Number.isNaN(Number(dLon))) {
      return {
        latitude: Number(dLat),
        longitude: Number(dLon),
        label: dLabel || `${Number(dLat).toFixed(4)}, ${Number(dLon).toFixed(4)}`,
      };
    }
    return null;
  });
  const [routeWaypoints, setRouteWaypoints] = useState<RoutePoint[]>([]);
  const [pickTarget, setPickTarget] = useState<'origin' | 'destination' | null>(null);
  const [travelMode, setTravelMode] = useState<TravelMode>('car');
  const [avoidOptions, setAvoidOptions] = useState<AvoidOption[]>([]);
  const [routeResponse, setRouteResponse] = useState<RouteCalculationResponse | null>(
    null
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [routesLoading, setRoutesLoading] = useState(false);

  // Along-route POI discovery state
  const [alongPlaces, setAlongPlaces] = useState<PlaceSummary[]>([]);
  const [alongLoading, setAlongLoading] = useState(false);
  const [alongCorridor, setAlongCorridor] = useState<number>(500);
  const [alongMode, setAlongMode] = useState<DiscoveryMode>('popular');
  const [alongCategory, setAlongCategory] = useState<PlaceCategory | 'all'>('all');

  // Traffic inspector state
  const [trafficSegment, setTrafficSegment] = useState<TrafficSegmentResponse | null>(
    null
  );
  const [trafficIncidents, setTrafficIncidents] =
    useState<TrafficIncidentsResponse | null>(null);

  // Digital Twin simulation & GTFS-Realtime live transit state
  const [simNetwork, setSimNetwork] = useState<SimulationNetworkResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [trafficDensity, setTrafficDensity] = useState<TrafficDensityMode>('balanced');
  const [transitData, setTransitData] = useState<VehiclePositionsResponse | null>(null);
  const [transitLoading, setTransitLoading] = useState(false);

  // Easter Eggs state (strictly separated from real OSM/TomTom records)
  const [eggProgress, setEggProgress] = useState(() => loadEasterEggProgress());
  const [activeEggUnlock, setActiveEggUnlock] = useState<{
    egg: EasterEggItem;
    newlyUnlocked: boolean;
  } | null>(null);
  const [eggDrawerOpen, setEggDrawerOpen] = useState(false);
  const dismissEggTimerRef = useRef<number | null>(null);

  const triggerEasterEgg = useCallback(
    (egg: EasterEggItem) => {
      const res = claimEasterEgg(egg.id, eggProgress.discoveredIds);
      const nextState = {
        discoveredIds: res.nextDiscovered,
        soundEnabled: eggProgress.soundEnabled,
      };
      setEggProgress(nextState);
      saveEasterEggProgress(nextState);
      if (eggProgress.soundEnabled && res.newlyUnlocked) {
        playEasterEggChime();
      }
      setActiveEggUnlock({ egg, newlyUnlocked: res.newlyUnlocked });
      if (dismissEggTimerRef.current) {
        window.clearTimeout(dismissEggTimerRef.current);
      }
      dismissEggTimerRef.current = window.setTimeout(() => {
        setActiveEggUnlock(null);
      }, 6000);
    },
    [eggProgress]
  );

  const loadNearbyPlaces = useCallback(
    async (forceRefresh = false) => {
      setPlacesLoading(true);
      try {
        const res = await apiClient.fetchNearbyPlaces({
          latitude: selectedLocation.latitude,
          longitude: selectedLocation.longitude,
          radius: radiusMeters,
          categories: selectedCategories,
          mode: placeMode,
          limit: PAGE_SIZE,
          offset: placeOffset,
          refresh: forceRefresh,
        });
        setPlaces(res.places);
        setPlacesTotal(res.total_available ?? res.places.length);
        setPlacesProviders(res.providers_used);
        setPlacesMessage(res.message);
      } catch (err) {
        setPlacesMessage(
          err instanceof Error
            ? err.message
            : 'Unable to fetch nearby places from providers.'
        );
      } finally {
        setPlacesLoading(false);
      }
    },
    [
      selectedLocation.latitude,
      selectedLocation.longitude,
      radiusMeters,
      selectedCategories,
      placeMode,
      placeOffset,
    ]
  );

  const loadSimulationAndTransit = useCallback(
    async (forceRefresh = false) => {
      setSimLoading(true);
      setTransitLoading(true);
      try {
        const [netRes, posRes] = await Promise.allSettled([
          apiClient.fetchSimulationNetwork({
            latitude: selectedLocation.latitude,
            longitude: selectedLocation.longitude,
            radius: 900,
            country: selectedLocation.country,
            refresh: forceRefresh,
          }),
          apiClient.fetchVehiclePositions({ refresh: forceRefresh }),
        ]);
        if (netRes.status === 'fulfilled') setSimNetwork(netRes.value);
        if (posRes.status === 'fulfilled') setTransitData(posRes.value);
      } finally {
        setSimLoading(false);
        setTransitLoading(false);
      }
    },
    [selectedLocation.latitude, selectedLocation.longitude, selectedLocation.country]
  );

  // Fetch initial places & simulation network when center coordinates or filters change
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadNearbyPlaces(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadNearbyPlaces]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadSimulationAndTransit(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadSimulationAndTransit]);

  // Calculate routes
  const handleCalculateRoutes = useCallback(
    async (
      forceRefresh = false,
      overrideOrigin?: RoutePoint | null,
      overrideDest?: RoutePoint | null,
      overrideWaypoints?: RoutePoint[]
    ) => {
      const o = overrideOrigin ?? routeOrigin;
      const d = overrideDest ?? routeDestination;
      const wps = overrideWaypoints ?? routeWaypoints;
      if (!o || !d) return;

      setRoutesLoading(true);
      try {
        const fn = forceRefresh ? apiClient.refreshRoutes : apiClient.calculateRoutes;
        const res = await fn({
          origin: o,
          destination: d,
          waypoints: wps,
          travel_mode: travelMode,
          route_preference: 'both',
          avoid: avoidOptions,
          max_alternatives: 3,
          force_refresh: forceRefresh,
        });
        setRouteResponse(res);
        setSelectedRouteId(
          res.comparison?.recommended_route_id || res.routes[0]?.route_id || null
        );
        setAlongPlaces([]);
      } catch (err) {
        setSearchNotice(
          err instanceof Error ? err.message : 'Unable to calculate road routes.'
        );
      } finally {
        setRoutesLoading(false);
      }
    },
    [routeOrigin, routeDestination, routeWaypoints, travelMode, avoidOptions]
  );

  const handleSelectPlace = useCallback(async (place: PlaceSummary) => {
    setSelectedPlaceId(place.place_id);
    setFocusPlaceTrigger(place);
    setDetailLoading(true);
    try {
      const detail = await apiClient.fetchPlaceDetail(place.place_id, {
        name: place.name,
        latitude: place.latitude,
        longitude: place.longitude,
        category: place.category,
      });
      setPlaceDetail(detail);
    } catch {
      setPlaceDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleDirectionsToPlace = useCallback(
    (place: PlaceSummary) => {
      const originPt: RoutePoint = routeOrigin ?? {
        latitude: selectedLocation.latitude,
        longitude: selectedLocation.longitude,
        label: selectedLocation.name,
      };
      const destPt: RoutePoint = {
        latitude: place.latitude,
        longitude: place.longitude,
        label: place.name,
      };
      setRouteOrigin(originPt);
      setRouteDestination(destPt);
      setWorkspaceMode('navigate');
      void handleCalculateRoutes(false, originPt, destPt, routeWaypoints);
    },
    [routeOrigin, selectedLocation, routeWaypoints, handleCalculateRoutes]
  );

  const handleSearchAlongRoute = useCallback(async () => {
    const active =
      routeResponse?.routes.find((r) => r.route_id === selectedRouteId) ??
      routeResponse?.routes[0];
    if (!active) return;

    setAlongLoading(true);
    try {
      const res = await apiClient.searchPlacesAlongRoute({
        coordinates: active.geometry.coordinates,
        corridor_meters: alongCorridor,
        categories: alongCategory === 'all' ? [] : [alongCategory],
        mode: alongMode,
      });
      setAlongPlaces(res.places);
    } finally {
      setAlongLoading(false);
    }
  }, [routeResponse, selectedRouteId, alongCorridor, alongCategory, alongMode]);

  const handleInspectMapCoordinate = useCallback(
    async (
      coords: { latitude: number; longitude: number },
      featureMeta: SelectedMapFeatureMeta
    ) => {
      if (pickTarget === 'origin') {
        const pt: RoutePoint = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          label:
            featureMeta.label ||
            featureMeta.roadName ||
            `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`,
        };
        setRouteOrigin(pt);
        setPickTarget(null);
        if (routeDestination) {
          void handleCalculateRoutes(false, pt, routeDestination, routeWaypoints);
        }
        return;
      }

      if (pickTarget === 'destination') {
        const pt: RoutePoint = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          label:
            featureMeta.label ||
            featureMeta.roadName ||
            `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`,
        };
        setRouteDestination(pt);
        setPickTarget(null);
        if (routeOrigin) {
          void handleCalculateRoutes(false, routeOrigin, pt, routeWaypoints);
        }
        return;
      }

      await inspectMapPoint(coords, featureMeta);

      // Query road segment & nearby incident traffic intelligence when clicking roads
      const [segRes, incRes] = await Promise.allSettled([
        apiClient.fetchTrafficSegment({
          latitude: coords.latitude,
          longitude: coords.longitude,
          road_name: featureMeta.roadName || undefined,
        }),
        apiClient.fetchTrafficIncidents({
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),
      ]);
      if (segRes.status === 'fulfilled') setTrafficSegment(segRes.value);
      if (incRes.status === 'fulfilled') setTrafficIncidents(incRes.value);
    },
    [
      pickTarget,
      routeOrigin,
      routeDestination,
      routeWaypoints,
      handleCalculateRoutes,
      inspectMapPoint,
    ]
  );

  const handleDragEndpoint = useCallback(
    (role: 'origin' | 'destination', pt: RoutePoint) => {
      if (role === 'origin') {
        setRouteOrigin(pt);
        if (routeDestination) {
          void handleCalculateRoutes(false, pt, routeDestination, routeWaypoints);
        }
      } else {
        setRouteDestination(pt);
        if (routeOrigin) {
          void handleCalculateRoutes(false, routeOrigin, pt, routeWaypoints);
        }
      }
    },
    [routeOrigin, routeDestination, routeWaypoints, handleCalculateRoutes]
  );

  const handleExplorerSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = explorerQuery.trim();
    if (!q) return;

    // 1. Check in-app Easter Egg command triggers cleanly (strictly separate from OSM!)
    const matchedEgg = matchEasterEggByQuery(q);
    if (matchedEgg) {
      triggerEasterEgg(matchedEgg);
      setSearchNotice(`Unlocked CityShield Easter Egg: ${matchedEgg.title}`);
      if (matchedEgg.coordinates) {
        setFocusPlaceTrigger({
          place_id: matchedEgg.id,
          name: matchedEgg.title,
          category: 'tourism_culture',
          subcategory: 'Easter Egg',
          latitude: matchedEgg.coordinates.latitude,
          longitude: matchedEgg.coordinates.longitude,
          provider: 'CityShield Curated Easter Eggs',
          discovery_mode: 'hidden_gems',
        });
      }
      return;
    }

    // 2. Normal geocoding search
    setSearchNotice('Searching global map locations…');
    try {
      const res = await apiClient.geocodeLocations(q);
      if (res.results.length > 0) {
        const top = res.results[0];
        setSelectedLocation(top);
        setRouteOrigin({
          latitude: top.latitude,
          longitude: top.longitude,
          label: top.name,
        });
        setSearchNotice(`Centered explorer on ${formatLocationLabel(top)}.`);
      } else {
        setSearchNotice(`No city or place matched "${q}".`);
      }
    } catch {
      setSearchNotice('Unable to query location search right now.');
    }
  };

  const mergedMapPlaces = useMemo(() => {
    if (workspaceMode === 'navigate' && alongPlaces.length > 0) {
      return alongPlaces;
    }
    return places;
  }, [workspaceMode, alongPlaces, places]);

  const mapMarkers = useMemo(
    () => [
      {
        location: selectedLocation,
        subtitle: `City Explorer • ${formatLocationLabel(selectedLocation)}`,
      },
    ],
    [selectedLocation]
  );

  return (
    <div className="space-y-4">
      {/* Top Explorer Mode Bar + Unified Search + Collectibles Button */}
      <GlassPanel padding="sm" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="City Explorer modes">
          {(
            [
              { id: 'explore', label: 'Explore Places', icon: Compass },
              { id: 'navigate', label: 'Navigate & Routes', icon: Navigation },
              { id: 'live_city', label: 'Live City 3D Twin', icon: Radio },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={workspaceMode === id}
              onClick={() => setWorkspaceMode(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                workspaceMode === id
                  ? 'bg-[#183A34] text-[#C9EA58] shadow-xs'
                  : 'bg-[#FFFFFF] text-[#52645D] hover:bg-[#EAEFE9] hover:text-[#183A34]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void handleExplorerSearchSubmit(e)} className="flex min-w-[240px] flex-1 items-center gap-2 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8FA299]" />
            <input
              type="text"
              value={explorerQuery}
              onChange={(e) => setExplorerQuery(e.target.value)}
              placeholder='Explore any city or try a clue like "coffee trail"…'
              className="w-full rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] py-2 pl-8 pr-3 text-xs text-[#263531] outline-none focus:border-[#16806A]"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#183A34] px-3.5 py-2 text-xs font-semibold text-[#C9EA58] hover:opacity-95"
          >
            Go
          </button>
        </form>

        <button
          type="button"
          onClick={() => setEggDrawerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#183A34] hover:bg-[#EAEFE9]"
        >
          <Award className="h-3.5 w-3.5 text-[#16806A]" />
          <span>
            Discoveries {eggProgress.discoveredIds.length}/{CITYSHIELD_EASTER_EGGS.length}
          </span>
        </button>
      </GlassPanel>

      {searchNotice && (
        <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-4 py-2 text-xs text-[#263531]">
          {searchNotice}
        </div>
      )}

      {/* Main Split Workspace: Interactive Left Controls + Full 3D Three.js/MapLibre Viewport */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="order-2 space-y-4 lg:order-1 lg:col-span-4">
          {workspaceMode === 'explore' && (
            <PlacesDiscoveryPanel
              mode={placeMode}
              onChangeMode={(m) => {
                setPlaceOffset(0);
                setPlaceMode(m);
              }}
              radiusMeters={radiusMeters}
              onChangeRadius={(r) => {
                setPlaceOffset(0);
                setRadiusMeters(r);
              }}
              selectedCategories={selectedCategories}
              onToggleCategory={(cat) => {
                setPlaceOffset(0);
                setSelectedCategories((prev) =>
                  prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                );
              }}
              places={places}
              totalAvailable={placesTotal}
              offset={placeOffset}
              pageSize={PAGE_SIZE}
              onChangeOffset={setPlaceOffset}
              providersUsed={placesProviders}
              statusMessage={placesMessage}
              loading={placesLoading}
              onRefresh={() => void loadNearbyPlaces(true)}
              selectedPlaceId={selectedPlaceId}
              onSelectPlace={(pl) => void handleSelectPlace(pl)}
              placeDetail={placeDetail}
              loadingDetail={detailLoading}
              onDirectionsToPlace={handleDirectionsToPlace}
            />
          )}

          {workspaceMode === 'navigate' && (
            <RoutePlannerPanel
              origin={routeOrigin}
              destination={routeDestination}
              waypoints={routeWaypoints}
              onChangeOrigin={setRouteOrigin}
              onChangeDestination={setRouteDestination}
              onRemoveWaypoint={(idx) => {
                const next = routeWaypoints.filter((_, i) => i !== idx);
                setRouteWaypoints(next);
                if (routeOrigin && routeDestination) {
                  void handleCalculateRoutes(false, routeOrigin, routeDestination, next);
                }
              }}
              onAddWaypoint={(pt) => {
                const next = [...routeWaypoints, pt];
                setRouteWaypoints(next);
                if (routeOrigin && routeDestination) {
                  void handleCalculateRoutes(false, routeOrigin, routeDestination, next);
                }
              }}
              pickTarget={pickTarget}
              onSetPickTarget={setPickTarget}
              travelMode={travelMode}
              onChangeTravelMode={setTravelMode}
              avoidOptions={avoidOptions}
              onToggleAvoid={(opt) =>
                setAvoidOptions((prev) =>
                  prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]
                )
              }
              routeResponse={routeResponse}
              selectedRouteId={selectedRouteId}
              onSelectRoute={setSelectedRouteId}
              loadingRoutes={routesLoading}
              onCalculate={(force) => void handleCalculateRoutes(force)}
              alongRoutePlaces={alongPlaces}
              loadingAlongRoute={alongLoading}
              alongCorridorMeters={alongCorridor}
              onChangeCorridorMeters={setAlongCorridor}
              alongMode={alongMode}
              onChangeAlongMode={setAlongMode}
              alongCategory={alongCategory}
              onChangeAlongCategory={setAlongCategory}
              onSearchAlongRoute={() => void handleSearchAlongRoute()}
              onSelectPlace={(pl) => void handleSelectPlace(pl)}
              trafficSegment={trafficSegment}
              trafficIncidents={trafficIncidents}
            />
          )}

          {workspaceMode === 'live_city' && (
            <div className="space-y-4">
              <GlassPanel padding="md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#16806A]">
                      Live City Digital Twin
                    </p>
                    <h2 className="font-display text-base font-bold text-[#183A34]">
                      3D Vehicles, Drivers & Green Parks
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadSimulationAndTransit(true)}
                    disabled={simLoading || transitLoading}
                    className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2 text-[#183A34] hover:bg-[#EAEFE9] disabled:opacity-50"
                    title="Refresh road network & transit feeds"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${simLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>

                <div className="mt-3 rounded-xl border border-[#16806A]/30 bg-[#EBF5F0] p-3 text-xs leading-relaxed text-[#183A34]">
                  <strong>Transparent Digital Twin:</strong>{' '}
                  {simNetwork?.simulation_notice ||
                    'Visual traffic simulation — road conditions are live; individual cars are not GPS-tracked.'}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5">
                    <p className="text-[10px] text-[#52645D]">Mapped OSM Roads</p>
                    <p className="mt-0.5 flex items-center gap-1 font-bold text-[#183A34]">
                      <Car className="h-3.5 w-3.5 text-[#16806A]" />
                      {simNetwork?.road_count ?? 0} corridors
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#52645D]">
                      {(() => {
                        const side = inferDrivingSide(
                          simNetwork?.country ?? selectedLocation.country
                        );
                        return side === 'right'
                          ? 'Right-hand lane & one-way aware'
                          : side === 'left'
                            ? 'Left-hand lane & one-way aware'
                            : 'Centerline one-way aware';
                      })()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-2.5">
                    <p className="text-[10px] text-[#52645D]">Mapped Green Parks & Trees</p>
                    <p className="mt-0.5 flex items-center gap-1 font-bold text-[#183A34]">
                      <Trees className="h-3.5 w-3.5 text-[#16806A]" />
                      {simNetwork?.green_area_count ?? 0} parks
                      {(simNetwork?.individual_tree_count ?? 0) > 0
                        ? ` • ${simNetwork?.individual_tree_count} OSM trees`
                        : ''}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#52645D]">
                      InstancedMesh GLB canopies; {simNetwork?.water_area_count ?? 0} water exclusion zones
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <p className="text-[11px] font-semibold text-[#52645D]">
                    Simulated Vehicle Density
                  </p>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {(['low', 'balanced', 'rich'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setTrafficDensity(mode)}
                        className={`rounded-xl border py-1.5 text-[11px] font-semibold capitalize transition ${
                          trafficDensity === mode
                            ? 'border-[#183A34] bg-[#183A34] text-[#C9EA58]'
                            : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="mt-3 text-[11px] text-[#52645D]">
                  Zoom in close (street level) on any mapped road to inspect the Three.js
                  vehicles with seated 3D humanoid driver meshes! Look out for golden{' '}
                  <strong>Easter egg beacons & Dawn Kaapi Vans</strong>.
                </p>
              </GlassPanel>

              {/* GTFS-Realtime Public Transit Card */}
              <GlassPanel padding="md">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#16806A]">
                    <Bus className="h-3.5 w-3.5" />
                    Public Transit Telemetry
                  </p>
                  <StatusPill
                    tone={
                      transitData?.live_transit_available
                        ? 'emerald'
                        : transitData?.live_transit_stale
                          ? 'amber'
                          : 'mineral'
                    }
                  >
                    {transitData?.live_transit_available
                      ? `${transitData.transit_count} Live`
                      : transitData?.live_transit_stale
                        ? 'Stale Hidden'
                        : 'Unconfigured'}
                  </StatusPill>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#52645D]">
                  {transitData?.transit_message ||
                    'Optional GTFS-Realtime VehiclePositions feed is checked for timestamp freshness before displaying any buses.'}
                </p>
              </GlassPanel>

              {/* Secret Easter Egg Clue Card */}
              <GlassPanel padding="md" className="border-[#C9EA58]/60 bg-[#FAF9F5]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#183A34]">
                    <Sparkles className="h-3.5 w-3.5 text-[#16806A]" />
                    Easter Egg Hunt
                  </span>
                  <button
                    type="button"
                    onClick={() => setEggDrawerOpen(true)}
                    className="text-[11px] font-semibold text-[#16806A] underline"
                  >
                    View {eggProgress.discoveredIds.length}/{CITYSHIELD_EASTER_EGGS.length}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[#52645D]">
                  Try searching clues like <em>"coffee trail"</em>, <em>"midnight owl"</em>, or
                  clicking glowing ✦ compass beacons on the map.
                </p>
              </GlassPanel>
            </div>
          )}
        </div>

        {/* Interactive 3D Map Viewport */}
        <div className="order-1 lg:order-2 lg:col-span-8">
          <CityMap3D
            markers={mapMarkers}
            heightClass="h-[520px] lg:h-[760px]"
            zoom={15.2}
            inspectedPoint={activePoint}
            historyPoints={selectionHistory}
            onInspectCoordinate={handleInspectMapCoordinate}
            onSelectHistoryPoint={(id) => {
              void selectHistoryPoint(id);
            }}
            trafficConfigured={
              trafficHealth?.configured ||
              (trafficHealth?.status !== 'unconfigured' && Boolean(trafficSegment?.configured))
            }
            trafficHealthStatus={trafficHealth?.status}
            routes={routeResponse?.routes || []}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            routeOrigin={routeOrigin}
            routeDestination={routeDestination}
            routeWaypoints={routeWaypoints}
            onChangeRouteEndpoint={handleDragEndpoint}
            places={mergedMapPlaces}
            selectedPlaceId={selectedPlaceId}
            onSelectPlace={(pl) => void handleSelectPlace(pl)}
            focusPlaceTrigger={focusPlaceTrigger}
            simulationNetwork={simNetwork}
            liveTransitVehicles={transitData?.live_transit || []}
            easterEggPins={CITYSHIELD_EASTER_EGGS}
            discoveredEasterEggIds={eggProgress.discoveredIds}
            onDiscoverEasterEgg={triggerEasterEgg}
            showAnimatedVehiclesDefault={true}
            trafficDensity={trafficDensity}
            discoveryMode={placeMode}
            onChangeDiscoveryMode={(m) => {
              setPlaceOffset(0);
              setPlaceMode(m);
            }}
          />
        </div>
      </div>

      {/* Easter Egg Collectibles Modal & Toast */}
      <EasterEggToastModal
        activeUnlock={activeEggUnlock}
        onDismissUnlock={() => setActiveEggUnlock(null)}
        drawerOpen={eggDrawerOpen}
        onCloseDrawer={() => setEggDrawerOpen(false)}
        discoveredIds={eggProgress.discoveredIds}
        soundEnabled={eggProgress.soundEnabled}
        onToggleSound={() => {
          setEggProgress((prev) => {
            const next = {
              discoveredIds: prev.discoveredIds,
              soundEnabled: !prev.soundEnabled,
            };
            saveEasterEggProgress(next);
            return next;
          });
        }}
        onSelectEggFromDrawer={(egg) => {
          if (egg.coordinates) {
            setFocusPlaceTrigger({
              place_id: egg.id,
              name: egg.title,
              category: 'tourism_culture',
              subcategory: 'Easter Egg',
              latitude: egg.coordinates.latitude,
              longitude: egg.coordinates.longitude,
              provider: 'CityShield Curated Easter Eggs',
              discovery_mode: 'hidden_gems',
            });
          }
        }}
      />
    </div>
  );
}
