import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { Crosshair, Globe, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';
import { StatusPill } from '@/components/common/StatusBadge';
import { MapControls } from '@/components/maps/MapControls';
import { MapLayerControlPanel } from '@/components/maps/MapLayerControlPanel';
import { ensureMapLibreWorker } from '@/components/maps/mapWorker';
import type { EasterEggItem } from '@/components/maps/EasterEggRegistry';
import {
  ThreeCityVehiclesLayer,
  type TrafficDensityMode,
} from '@/components/maps/ThreeCityVehiclesLayer';
import { ThreeVegetationLayer } from '@/components/maps/ThreeVegetationLayer';
import type {
  AreaSelectionRecord,
  CalculatedRoute,
  DiscoveryMode,
  LiveTransitVehicle,
  LocationCandidate,
  PlaceSummary,
  RoutePoint,
  SelectedMapFeatureMeta,
  SimulationNetworkResponse,
} from '@/types/environment';
import { formatLocationLabel } from '@/utils/formatters';

export interface MapMarkerItem {
  location: LocationCandidate;
  subtitle?: string;
}

export interface CityMap3DProps {
  markers: MapMarkerItem[];
  heightClass?: string;
  zoom?: number;
  styleUrl?: string;
  vectorSourceUrl?: string;
  onSelectMarker?: (location: LocationCandidate) => void;
  onInspectCoordinate?: (
    coords: { latitude: number; longitude: number },
    featureMeta: SelectedMapFeatureMeta
  ) => void;
  inspectedPoint?: AreaSelectionRecord | null;
  historyPoints?: AreaSelectionRecord[];
  trafficConfigured?: boolean;
  trafficHealthStatus?: 'available' | 'unavailable' | 'unconfigured';
  onSelectHistoryPoint?: (id: string) => void;
  // City Explorer extensions (all optional for full backward compatibility)
  routes?: CalculatedRoute[];
  selectedRouteId?: string | null;
  onSelectRoute?: (routeId: string) => void;
  routeOrigin?: RoutePoint | null;
  routeDestination?: RoutePoint | null;
  routeWaypoints?: RoutePoint[];
  onChangeRouteEndpoint?: (role: 'origin' | 'destination', point: RoutePoint) => void;
  places?: PlaceSummary[];
  selectedPlaceId?: string | null;
  onSelectPlace?: (place: PlaceSummary) => void;
  focusPlaceTrigger?: PlaceSummary | null;
  simulationNetwork?: SimulationNetworkResponse | null;
  liveTransitVehicles?: LiveTransitVehicle[];
  easterEggPins?: EasterEggItem[];
  discoveredEasterEggIds?: string[];
  onDiscoverEasterEgg?: (egg: EasterEggItem) => void;
  showAnimatedVehiclesDefault?: boolean;
  trafficDensity?: TrafficDensityMode;
  discoveryMode?: DiscoveryMode;
  onChangeDiscoveryMode?: (mode: DiscoveryMode) => void;
}

type MapDiagnosticStatus =
  | 'initialising'
  | 'loading_basemap'
  | 'loading_buildings'
  | 'buildings_available'
  | 'buildings_unavailable'
  | 'basemap_unavailable'
  | 'webgl_unavailable';

const STATUS_LABELS: Record<MapDiagnosticStatus, string> = {
  initialising: 'Initialising map',
  loading_basemap: 'Loading basemap',
  loading_buildings: 'Loading building geometry',
  buildings_available: '3D buildings available',
  buildings_unavailable: '3D building data unavailable',
  basemap_unavailable: 'Basemap unavailable',
  webgl_unavailable: 'WebGL unavailable',
};

const POSITRON_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const BRIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';

const DEFAULT_STYLE_URL =
  import.meta.env.VITE_MAPLIBRE_STYLE_URL || POSITRON_STYLE_URL;

const DEFAULT_VECTOR_SOURCE_URL =
  import.meta.env.VITE_MAPLIBRE_VECTOR_URL ||
  'https://tiles.openfreemap.org/planet';

const EXTRUSION_LAYER_ID = 'cityshield-3d-buildings';
const FALLBACK_BUILDING_HEIGHT_METERS = 6;
const SELECTED_HIGHLIGHT_SOURCE_ID = 'cityshield-selected-highlight';
const SELECTED_HIGHLIGHT_FILL_ID = 'cityshield-selected-highlight-fill';
const SELECTED_HIGHLIGHT_LINE_ID = 'cityshield-selected-highlight-line';
const TRAFFIC_FLOW_SOURCE_ID = 'cityshield-tomtom-flow';
const TRAFFIC_FLOW_LAYER_ID = 'cityshield-tomtom-flow-line';
const TRAFFIC_INCIDENTS_SOURCE_ID = 'cityshield-tomtom-incidents';
const TRAFFIC_INCIDENTS_LINE_ID = 'cityshield-tomtom-incident-flow';
const TRAFFIC_INCIDENTS_POINT_ID = 'cityshield-tomtom-incident-points';
const ROUTES_SOURCE_ID = 'cityshield-explorer-routes';
const ROUTES_ALT_LAYER_ID = 'cityshield-explorer-routes-alt';
const ROUTES_CASING_LAYER_ID = 'cityshield-explorer-routes-casing';
const ROUTES_ACTIVE_LAYER_ID = 'cityshield-explorer-routes-active';
const ROUTES_SECTIONS_SOURCE_ID = 'cityshield-explorer-route-sections';
const ROUTES_SECTIONS_LAYER_ID = 'cityshield-explorer-route-sections-line';
const GREEN_POLYGONS_SOURCE_ID = 'cityshield-mapped-green-areas';
const GREEN_POLYGONS_FILL_ID = 'cityshield-mapped-green-areas-fill';
const PLACES_SOURCE_ID = 'cityshield-explorer-places';
const PLACES_CLUSTER_CIRCLES_ID = 'cityshield-places-cluster-circles';
const PLACES_CLUSTER_COUNT_ID = 'cityshield-places-cluster-count';
const PLACES_POINT_CIRCLES_ID = 'cityshield-places-points';
const PLACES_POINT_GLYPHS_ID = 'cityshield-places-glyphs';

type GeoJsonData = Parameters<maplibregl.GeoJSONSource['setData']>[0];

interface ClassifiedFeatureResult {
  meta: SelectedMapFeatureMeta;
  highlightGeoJson: GeoJsonData;
}

function emptyFeatureCollection(): GeoJsonData {
  return { type: 'FeatureCollection', features: [] };
}

function classifyRenderedFeatures(
  features: maplibregl.MapGeoJSONFeature[]
): ClassifiedFeatureResult {
  const getLabel = (props: Record<string, unknown> | undefined): string | null => {
    if (!props) return null;
    for (const key of ['name:en', 'name_en', 'name', 'ref', 'road_name']) {
      const val = props[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
    return null;
  };

  for (const feat of features) {
    const layerId = feat.layer?.id ?? '';
    const sourceLayer = feat.sourceLayer ?? '';
    const props = feat.properties as Record<string, unknown> | undefined;

    if (
      layerId === EXTRUSION_LAYER_ID ||
      layerId === 'building' ||
      sourceLayer === 'building'
    ) {
      const hRaw = props?.render_height ?? props?.height;
      const minHRaw = props?.render_min_height ?? props?.min_height;
      return {
        meta: {
          featureKind: 'building',
          label: getLabel(props),
          roadName: null,
          roadCategory: null,
          buildingHeightM: typeof hRaw === 'number' ? Number(hRaw.toFixed(1)) : null,
          buildingMinHeightM:
            typeof minHRaw === 'number' ? Number(minHRaw.toFixed(1)) : null,
          sourceLayer: sourceLayer || 'building',
        },
        highlightGeoJson: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { kind: 'building' },
              geometry: feat.geometry,
            },
          ],
        },
      };
    }

    if (
      sourceLayer === 'transportation' ||
      sourceLayer === 'Traffic flow' ||
      /road|street|highway|bridge|path|motorway|trunk|primary|secondary|tertiary/i.test(
        layerId
      )
    ) {
      const roadLabel = getLabel(props);
      const roadCat =
        (typeof props?.road_category === 'string' && props.road_category) ||
        (typeof props?.class === 'string' && props.class) ||
        (typeof props?.subclass === 'string' && props.subclass) ||
        null;
      return {
        meta: {
          featureKind: 'road',
          label: roadLabel,
          roadName: roadLabel,
          roadCategory: roadCat,
          buildingHeightM: null,
          buildingMinHeightM: null,
          sourceLayer: sourceLayer || layerId || 'transportation',
        },
        highlightGeoJson: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { kind: 'road' },
              geometry: feat.geometry,
            },
          ],
        },
      };
    }

    if (
      sourceLayer === 'park' ||
      sourceLayer === 'landcover' ||
      sourceLayer === 'landuse' ||
      /park|grass|wood|forest|garden/i.test(layerId)
    ) {
      return {
        meta: {
          featureKind: 'park',
          label: getLabel(props),
          roadName: null,
          roadCategory: null,
          buildingHeightM: null,
          buildingMinHeightM: null,
          sourceLayer: sourceLayer || layerId || 'park',
        },
        highlightGeoJson: emptyFeatureCollection(),
      };
    }

    if (sourceLayer === 'water' || sourceLayer === 'waterway' || /water/i.test(layerId)) {
      return {
        meta: {
          featureKind: 'water',
          label: getLabel(props),
          roadName: null,
          roadCategory: null,
          buildingHeightM: null,
          buildingMinHeightM: null,
          sourceLayer: sourceLayer || layerId || 'water',
        },
        highlightGeoJson: emptyFeatureCollection(),
      };
    }

    if (sourceLayer === 'place' || sourceLayer === 'transportation_name') {
      const lbl = getLabel(props);
      if (lbl) {
        return {
          meta: {
            featureKind: sourceLayer === 'transportation_name' ? 'road' : 'place',
            label: lbl,
            roadName: sourceLayer === 'transportation_name' ? lbl : null,
            roadCategory: null,
            buildingHeightM: null,
            buildingMinHeightM: null,
            sourceLayer,
          },
          highlightGeoJson: emptyFeatureCollection(),
        };
      }
    }
  }

  return {
    meta: {
      featureKind: 'open_area',
      label: null,
      roadName: null,
      roadCategory: null,
      buildingHeightM: null,
      buildingMinHeightM: null,
      sourceLayer: null,
    },
    highlightGeoJson: emptyFeatureCollection(),
  };
}

function supportsWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function applyArchitecturalStyleAndBuildings(
  map: maplibregl.Map,
  vectorSourceUrl: string,
  show3D: boolean,
  showLabels: boolean
): { sourceId: string; extrusionLayerReady: boolean } {
  const style = map.getStyle();
  const layers = style?.layers ?? [];

  // Tune Positron / OpenFreeMap basemap cleanly to Verdant Atelier Porcelain x Evergreen x Jade
  if (map.getLayer('background')) {
    map.setPaintProperty('background', 'background-color', '#FAF9F5');
  }
  for (const parkLayer of [
    'park',
    'landcover_wood',
    'landcover-grass',
    'landcover-grass-park',
  ]) {
    if (map.getLayer(parkLayer)) {
      map.setPaintProperty(parkLayer, 'fill-color', '#DDE8DE');
    }
  }
  for (const waterLayer of ['water', 'water-intermittent']) {
    if (map.getLayer(waterLayer)) {
      map.setPaintProperty(waterLayer, 'fill-color', '#D5E3DF');
    }
  }
  if (map.getLayer('building')) {
    map.setPaintProperty('building', 'fill-color', '#E7EDE6');
    if (map.getLayer('building')?.type === 'fill') {
      map.setPaintProperty('building', 'fill-outline-color', '#D2DDD4');
    }
  }
  if (map.getLayer('building-top')) {
    map.setLayoutProperty(
      'building-top',
      'visibility',
      show3D ? 'none' : 'visible'
    );
  }
  // If fallback Liberty style is active, hide its default building-3d layer to avoid duplicate extrusions
  if (map.getLayer('building-3d')) {
    map.setLayoutProperty('building-3d', 'visibility', 'none');
  }

  for (const layer of layers) {
    if (layer.type === 'symbol') {
      map.setLayoutProperty(
        layer.id,
        'visibility',
        showLabels ? 'visible' : 'none'
      );
    }
  }

  // Reuse style's registered OpenMapTiles source or attach OpenFreeMap planet fallback
  const sourceId = map.getSource('openmaptiles')
    ? 'openmaptiles'
    : 'openfreemap';

  if (sourceId === 'openfreemap' && !map.getSource('openfreemap')) {
    map.addSource('openfreemap', {
      type: 'vector',
      url: vectorSourceUrl,
    });
  }

  const firstSymbolId = layers.find(
    (l) => l.type === 'symbol' && l.layout && 'text-field' in l.layout
  )?.id;

  if (!map.getLayer(EXTRUSION_LAYER_ID)) {
    map.addLayer(
      {
        id: EXTRUSION_LAYER_ID,
        type: 'fill-extrusion',
        source: sourceId,
        'source-layer': 'building',
        minzoom: 14,
        filter: ['!=', ['get', 'hide_3d'], true],
        layout: {
          visibility: show3D ? 'visible' : 'none',
        },
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'render_height'], FALLBACK_BUILDING_HEIGHT_METERS],
            0,
            '#E8EEE8',
            20,
            '#DCE5DF',
            60,
            '#CAD9D1',
          ],
          'fill-extrusion-height': [
            'interpolate',
            ['linear'],
            ['zoom'],
            14,
            0,
            14.8,
            ['coalesce', ['get', 'render_height'], FALLBACK_BUILDING_HEIGHT_METERS],
          ],
          'fill-extrusion-base': [
            'coalesce',
            ['get', 'render_min_height'],
            0,
          ],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      firstSymbolId
    );
  } else {
    map.setLayoutProperty(
      EXTRUSION_LAYER_ID,
      'visibility',
      show3D ? 'visible' : 'none'
    );
  }

  if (!map.getSource(SELECTED_HIGHLIGHT_SOURCE_ID)) {
    map.addSource(SELECTED_HIGHLIGHT_SOURCE_ID, {
      type: 'geojson',
      data: emptyFeatureCollection(),
    });
  }
  if (!map.getLayer(SELECTED_HIGHLIGHT_FILL_ID)) {
    map.addLayer({
      id: SELECTED_HIGHLIGHT_FILL_ID,
      type: 'fill',
      source: SELECTED_HIGHLIGHT_SOURCE_ID,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'fill-color': '#C9EA58',
        'fill-opacity': 0.34,
      },
    });
  }
  if (!map.getLayer(SELECTED_HIGHLIGHT_LINE_ID)) {
    map.addLayer({
      id: SELECTED_HIGHLIGHT_LINE_ID,
      type: 'line',
      source: SELECTED_HIGHLIGHT_SOURCE_ID,
      paint: {
        'line-color': '#183A34',
        'line-width': 3.5,
      },
    });
  }

  return {
    sourceId,
    extrusionLayerReady: Boolean(map.getLayer(EXTRUSION_LAYER_ID)),
  };
}

/**
 * Interactive WebGL 3D City Map powered by MapLibre GL JS and OpenFreeMap vector tiles.
 * Configures the Vite Web Worker upfront, manages fallback providers cleanly,
 * and surfaces real basemap/building diagnostics without fabricated geometry.
 */
export function CityMap3D({
  markers,
  heightClass = 'h-[430px] lg:h-[530px]',
  zoom,
  styleUrl = DEFAULT_STYLE_URL,
  vectorSourceUrl = DEFAULT_VECTOR_SOURCE_URL,
  onSelectMarker,
  onInspectCoordinate,
  inspectedPoint,
  historyPoints = [],
  trafficConfigured = false,
  trafficHealthStatus = 'unconfigured',
  onSelectHistoryPoint,
  routes = [],
  selectedRouteId = null,
  onSelectRoute,
  routeOrigin = null,
  routeDestination = null,
  routeWaypoints = [],
  onChangeRouteEndpoint,
  places = [],
  selectedPlaceId = null,
  onSelectPlace,
  focusPlaceTrigger = null,
  simulationNetwork = null,
  liveTransitVehicles = [],
  easterEggPins = [],
  discoveredEasterEggIds = [],
  onDiscoverEasterEgg,
  showAnimatedVehiclesDefault = false,
  trafficDensity = 'balanced',
  discoveryMode = 'popular',
  onChangeDiscoveryMode,
}: CityMap3DProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerObjsRef = useRef<maplibregl.Marker[]>([]);
  const selectionMarkerObjsRef = useRef<maplibregl.Marker[]>([]);
  const routeEndpointMarkersRef = useRef<maplibregl.Marker[]>([]);
  const selectedPlaceMarkerRef = useRef<maplibregl.Marker | null>(null);
  const transitMarkersRef = useRef<maplibregl.Marker[]>([]);
  const easterEggMarkersRef = useRef<maplibregl.Marker[]>([]);
  const threeVehiclesLayerRef = useRef<ThreeCityVehiclesLayer | null>(null);
  const threeVegLayerRef = useRef<ThreeVegetationLayer | null>(null);
  const placesByIdRef = useRef<Map<string, PlaceSummary>>(new Map());
  const lastFittedRouteKeyRef = useRef<string>('');
  const activeSourceIdRef = useRef<string>('openmaptiles');
  const onInspectRef = useRef(onInspectCoordinate);
  const onSelectHistoryRef = useRef(onSelectHistoryPoint);
  const onSelectRouteRef = useRef(onSelectRoute);
  const onSelectPlaceRef = useRef(onSelectPlace);
  const onDiscoverEasterEggRef = useRef(onDiscoverEasterEgg);
  const easterEggPinsRef = useRef(easterEggPins);
  const highlightGeoJsonRef = useRef<GeoJsonData>(emptyFeatureCollection());

  const styleCandidates = useMemo(
    () =>
      Array.from(
        new Set([styleUrl, LIBERTY_STYLE_URL, BRIGHT_STYLE_URL].filter(Boolean))
      ),
    [styleUrl]
  );

  const [webglReady] = useState<boolean>(() => supportsWebGL());
  const [styleIndex, setStyleIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [status, setStatus] = useState<MapDiagnosticStatus>(() =>
    supportsWebGL() ? 'initialising' : 'webgl_unavailable'
  );
  const [mapReady, setMapReady] = useState(false);
  const [buildingStats, setBuildingStats] = useState<{
    total: number;
    measuredHeights: number;
  }>({ total: 0, measuredHeights: 0 });
  const [styleErrorDetail, setStyleErrorDetail] = useState<string | null>(null);

  const [is3D, setIs3D] = useState(true);
  const [showBuildings, setShowBuildings] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showTrafficFlow, setShowTrafficFlow] = useState(true);
  const [showTrafficIncidents, setShowTrafficIncidents] = useState(true);
  const [showCityMarker, setShowCityMarker] = useState(true);
  const [showSelectionPins, setShowSelectionPins] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showPlaces, setShowPlaces] = useState(true);
  const [showVegetation, setShowVegetation] = useState(true);
  const [showGreeneryPolygons, setShowGreeneryPolygons] = useState(true);
  const [showSimulatedVehicles, setShowSimulatedVehicles] = useState(
    () => showAnimatedVehiclesDefault
  );
  const [showLiveTransit, setShowLiveTransit] = useState(true);
  const [showEasterEggs, setShowEasterEggs] = useState(true);
  const [clickedSimVehicle, setClickedSimVehicle] = useState<string | null>(null);
  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bearing, setBearing] = useState(-20);
  const [pitch, setPitch] = useState(52);

  const is3DRef = useRef(is3D);
  const showBuildingsRef = useRef(showBuildings);
  const showLabelsRef = useRef(showLabels);

  useEffect(() => {
    is3DRef.current = is3D;
    showBuildingsRef.current = showBuildings;
    showLabelsRef.current = showLabels;
    onInspectRef.current = onInspectCoordinate;
    onSelectHistoryRef.current = onSelectHistoryPoint;
    onSelectRouteRef.current = onSelectRoute;
    onSelectPlaceRef.current = onSelectPlace;
    onDiscoverEasterEggRef.current = onDiscoverEasterEgg;
    easterEggPinsRef.current = easterEggPins;
  }, [
    is3D,
    showBuildings,
    showLabels,
    onInspectCoordinate,
    onSelectHistoryPoint,
    onSelectRoute,
    onSelectPlace,
    onDiscoverEasterEgg,
    easterEggPins,
  ]);

  const primary = markers[0]?.location;
  const defaultZoom = useMemo(() => {
    if (zoom !== undefined) return zoom;
    return markers.length > 1 ? 4.4 : 15.5;
  }, [zoom, markers.length]);

  const cameraMoveDuration = useMemo(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return reduced ? 0 : 1200;
  }, []);

  // Track browser fullscreen transitions cleanly
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
      window.setTimeout(() => {
        mapRef.current?.resize();
      }, 60);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Initialize MapLibre once per style/retry attempt with StrictMode cleanup
  useEffect(() => {
    if (!webglReady || !containerRef.current || !primary) return;

    let cancelled = false;
    ensureMapLibreWorker();

    const activeStyleUrl = styleCandidates[styleIndex] ?? DEFAULT_STYLE_URL;
    const isMobile = window.innerWidth < 640;
    const initialPitch = markers.length > 1 ? 18 : isMobile ? 42 : 52;
    const initialBearing = markers.length > 1 ? 0 : -20;

    setStatus('loading_basemap');
    setStyleErrorDetail(null);
    setMapReady(false);

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: activeStyleUrl,
      center: [primary.longitude, primary.latitude],
      zoom: defaultZoom,
      pitch: initialPitch,
      bearing: initialBearing,
      maxPitch: 65,
      attributionControl: false,
      dragRotate: true,
      touchPitch: !isMobile,
      canvasContextAttributes: { antialias: true },
    });

    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: 'OpenFreeMap / © OpenStreetMap contributors',
      }),
      'bottom-right'
    );

    const handleMove = () => {
      if (cancelled) return;
      setBearing(map.getBearing());
      setPitch(map.getPitch());
    };

    const inspectRenderedBuildings = () => {
      if (cancelled || !map.isStyleLoaded()) return;
      const sourceId = activeSourceIdRef.current;
      if (!map.getSource(sourceId)) return;

      try {
        const layerList =
          map.getLayer(EXTRUSION_LAYER_ID) &&
          map.getLayoutProperty(EXTRUSION_LAYER_ID, 'visibility') !== 'none'
            ? [EXTRUSION_LAYER_ID]
            : map.getLayer('building')
              ? ['building']
              : undefined;

        const features = layerList
          ? map.queryRenderedFeatures(undefined, { layers: layerList })
          : map.querySourceFeatures(sourceId, { sourceLayer: 'building' });

        const total = features.length;
        const measuredHeights = features.filter(
          (f) =>
            typeof f.properties?.render_height === 'number' &&
            f.properties.render_height > 0
        ).length;

        setBuildingStats({ total, measuredHeights });
        if (map.getZoom() >= 14 && total === 0 && map.areTilesLoaded()) {
          setStatus('buildings_unavailable');
        } else if (total > 0) {
          setStatus('buildings_available');
        }
      } catch {
        // Querying before source tiles settle is harmless; idle will re-check
      }
    };

    map.on('style.load', () => {
      if (cancelled) return;
      setStatus('loading_buildings');
      try {
        const result = applyArchitecturalStyleAndBuildings(
          map,
          vectorSourceUrl,
          is3DRef.current && showBuildingsRef.current,
          showLabelsRef.current
        );
        activeSourceIdRef.current = result.sourceId;
        if (!result.extrusionLayerReady) {
          setStatus('buildings_unavailable');
        }
      } catch (err) {
        setStatus('buildings_unavailable');
        setStyleErrorDetail(
          err instanceof Error
            ? err.message
            : 'Failed to attach 3D building layer.'
        );
      }
      setStyleErrorDetail(null);
      setMapReady(true);
    });

    map.on('idle', inspectRenderedBuildings);

    map.on('error', (evt) => {
      if (cancelled) return;
      const errMessage =
        evt?.error instanceof Error ? evt.error.message : String(evt?.error ?? '');
      const lowerMsg = errMessage.toLowerCase();
      // Ignore benign aborted requests or optional traffic overlay tile unavailability
      if (
        lowerMsg.includes('abort') ||
        lowerMsg.includes('/api/traffic') ||
        lowerMsg.includes('tomtom')
      ) {
        return;
      }

      const workerFailed = lowerMsg.includes('worker');
      if (!map.isStyleLoaded() || workerFailed) {
        if (styleIndex + 1 < styleCandidates.length && !workerFailed) {
          setStyleIndex((prev) => prev + 1);
          return;
        }
        setStatus('basemap_unavailable');
        setStyleErrorDetail(
          workerFailed
            ? `Map worker failed to load (${errMessage}).`
            : `Failed to load vector basemap from ${activeStyleUrl}.`
        );
      }
    });

    map.on('rotate', handleMove);
    map.on('pitch', handleMove);

    map.on('mousemove', (evt) => {
      if (!onInspectRef.current) return;
      const canvas = map.getCanvas();
      const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
        [evt.point.x - 5, evt.point.y - 5],
        [evt.point.x + 5, evt.point.y + 5],
      ];
      const feats = map.queryRenderedFeatures(bbox);
      const interactiveHit = feats.some(
        (f) =>
          f.layer?.id === EXTRUSION_LAYER_ID ||
          f.sourceLayer === 'building' ||
          f.sourceLayer === 'transportation' ||
          f.sourceLayer === 'Traffic flow'
      );
      canvas.style.cursor = interactiveHit ? 'pointer' : 'crosshair';
    });

    map.on('click', (evt) => {
      const targetEl = evt.originalEvent?.target as HTMLElement | null;
      if (targetEl?.closest('.maplibregl-marker')) return;

      // 1. Check Three.js simulated vehicles / hidden collectible vehicle hits first
      const simHit = threeVehiclesLayerRef.current?.findVehicleNearCoordinate(
        evt.lngLat.lng,
        evt.lngLat.lat,
        30
      );
      if (simHit) {
        if (simHit.isSpecialEasterEgg && simHit.easterEggId) {
          const matchedEgg = easterEggPinsRef.current.find(
            (e) => e.id === simHit.easterEggId
          );
          if (matchedEgg && onDiscoverEasterEggRef.current) {
            onDiscoverEasterEggRef.current(matchedEgg);
            return;
          }
        }
        setClickedSimVehicle(
          `Simulated ${simHit.kind.replace('_', ' ')} (~${simHit.speedKmh} km/h, ${simHit.drivingSide} lane) on ${simHit.roadName}`
        );
      } else {
        setClickedSimVehicle(null);
      }

      // 2. Check clustered / unclustered place markers on the distinct place layer
      if (map.getLayer(PLACES_CLUSTER_CIRCLES_ID)) {
        const clusterFeats = map.queryRenderedFeatures(evt.point, {
          layers: [PLACES_CLUSTER_CIRCLES_ID],
        });
        const clusterId = clusterFeats[0]?.properties?.cluster_id;
        if (typeof clusterId === 'number') {
          const src = map.getSource(PLACES_SOURCE_ID) as
            | maplibregl.GeoJSONSource
            | undefined;
          const geom = clusterFeats[0]?.geometry as
            | { coordinates?: [number, number] }
            | undefined;
          if (src && geom?.coordinates) {
            void src
              .getClusterExpansionZoom(clusterId)
              .then((nextZoom) => {
                map.easeTo({
                  center: geom.coordinates as [number, number],
                  zoom: nextZoom,
                  duration: 450,
                });
              })
              .catch(() => {});
          }
          return;
        }
      }
      if (map.getLayer(PLACES_POINT_CIRCLES_ID)) {
        const placeFeats = map.queryRenderedFeatures(evt.point, {
          layers: [PLACES_POINT_CIRCLES_ID],
        });
        const pid = placeFeats[0]?.properties?.placeId;
        if (typeof pid === 'string') {
          const foundPlace = placesByIdRef.current.get(pid);
          if (foundPlace && onSelectPlaceRef.current) {
            onSelectPlaceRef.current(foundPlace);
            return;
          }
        }
      }

      // 3. Check rendered route lines for route switching
      if (map.getLayer(ROUTES_ALT_LAYER_ID)) {
        const routeFeats = map.queryRenderedFeatures(evt.point, {
          layers: [ROUTES_ALT_LAYER_ID],
        });
        const clickedRouteId = routeFeats[0]?.properties?.routeId;
        if (typeof clickedRouteId === 'string' && onSelectRouteRef.current) {
          onSelectRouteRef.current(clickedRouteId);
          return;
        }
      }

      if (!onInspectRef.current) return;

      const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
        [evt.point.x - 6, evt.point.y - 6],
        [evt.point.x + 6, evt.point.y + 6],
      ];
      const features = map.queryRenderedFeatures(bbox);
      const classified = classifyRenderedFeatures(features);
      highlightGeoJsonRef.current = classified.highlightGeoJson;

      const highlightSrc = map.getSource(SELECTED_HIGHLIGHT_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (highlightSrc) {
        highlightSrc.setData(classified.highlightGeoJson);
      }

      onInspectRef.current(
        {
          latitude: Number(evt.lngLat.lat.toFixed(6)),
          longitude: Number(evt.lngLat.lng.toFixed(6)),
        },
        classified.meta
      );
    });

    const resizeObserver = new ResizeObserver(() => {
      if (!cancelled) map.resize();
    });
    resizeObserver.observe(containerRef.current);

    mapRef.current = map;

    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      markerObjsRef.current.forEach((m) => m.remove());
      markerObjsRef.current = [];
      selectionMarkerObjsRef.current.forEach((m) => m.remove());
      selectionMarkerObjsRef.current = [];
      routeEndpointMarkersRef.current.forEach((m) => m.remove());
      routeEndpointMarkersRef.current = [];
      selectedPlaceMarkerRef.current?.remove();
      selectedPlaceMarkerRef.current = null;
      transitMarkersRef.current.forEach((m) => m.remove());
      transitMarkersRef.current = [];
      easterEggMarkersRef.current.forEach((m) => m.remove());
      easterEggMarkersRef.current = [];
      threeVehiclesLayerRef.current = null;
      threeVegLayerRef.current = null;
      map.off('idle', inspectRenderedBuildings);
      map.off('rotate', handleMove);
      map.off('pitch', handleMove);
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglReady, styleCandidates, styleIndex, retryNonce, vectorSourceUrl]);

  // Smooth flyTo / fitBounds transitions when selected coordinates or multi-city markers update
  useEffect(() => {
    const map = mapRef.current;
    if (!map || markers.length === 0) return;

    if (markers.length === 1 && primary) {
      map.flyTo({
        center: [primary.longitude, primary.latitude],
        zoom: zoom ?? 15.5,
        pitch: is3D ? 52 : 0,
        bearing: is3D ? -20 : 0,
        duration: cameraMoveDuration,
        essential: true,
      });
    } else if (markers.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      markers.forEach((m) =>
        bounds.extend([m.location.longitude, m.location.latitude])
      );
      map.fitBounds(bounds, {
        padding: { top: 72, bottom: 72, left: 60, right: 60 },
        maxZoom: 13.5,
        pitch: is3D ? 24 : 0,
        duration: cameraMoveDuration,
      });
    }
  }, [markers, primary, zoom, is3D, cameraMoveDuration]);

  // Update DOM location markers without destroying or recreating the MapLibre instance
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markerObjsRef.current.forEach((m) => m.remove());
    markerObjsRef.current = [];
    if (!showCityMarker) return;

    markers.forEach((item, idx) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', `Focus ${formatLocationLabel(item.location)}`);
      el.style.width = idx === 0 ? '22px' : '16px';
      el.style.height = idx === 0 ? '22px' : '16px';
      el.style.borderRadius = '9999px';
      el.style.cursor = 'pointer';
      el.style.background = idx === 0 ? '#16806A' : '#183A34';
      el.style.border = '3px solid #FAF9F5';
      el.style.boxShadow =
        idx === 0
          ? '0 0 0 5px rgba(201, 234, 88, 0.35), 0 6px 14px rgba(24, 58, 52, 0.3)'
          : '0 4px 10px rgba(24, 58, 52, 0.25)';

      const popupHtml = `
        <div style="font-family:Inter,system-ui,sans-serif;font-size:12px;color:#263531;">
          <p style="font-weight:700;margin:0;color:#183A34;">${escapeHtml(
            formatLocationLabel(item.location)
          )}</p>
          <p style="margin:3px 0 0;font-variant-numeric:tabular-nums;color:#52645D;">
            ${item.location.latitude.toFixed(4)}, ${item.location.longitude.toFixed(4)}
            ${
              typeof item.location.elevation === 'number'
                ? ` • ${Math.round(item.location.elevation)} m`
                : ''
            }
          </p>
          ${
            item.subtitle
              ? `<p style="margin:4px 0 0;font-size:11px;color:#16806A;font-weight:600;">${escapeHtml(
                  item.subtitle
                )}</p>`
              : ''
          }
        </div>
      `;

      const popup = new maplibregl.Popup({ offset: 16 }).setHTML(popupHtml);

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (onSelectMarker) onSelectMarker(item.location);
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([item.location.longitude, item.location.latitude])
        .setPopup(popup)
        .addTo(map);

      markerObjsRef.current.push(marker);
    });
  }, [markers, onSelectMarker, mapReady, showCityMarker]);

  // Render active coordinate inspection pin & session history pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    selectionMarkerObjsRef.current.forEach((m) => m.remove());
    selectionMarkerObjsRef.current = [];

    if (!inspectedPoint && map.isStyleLoaded()) {
      const highlightSrc = map.getSource(SELECTED_HIGHLIGHT_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      highlightSrc?.setData(emptyFeatureCollection());
    }

    if (!showSelectionPins) return;

    const historyToRender = historyPoints.filter(
      (item) => item.id !== inspectedPoint?.id
    );

    historyToRender.forEach((item) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', `Revisit inspected point ${item.label}`);
      el.style.width = '14px';
      el.style.height = '14px';
      el.style.borderRadius = '9999px';
      el.style.cursor = 'pointer';
      el.style.background = '#183A34';
      el.style.border = '2.5px solid #FAF9F5';
      el.style.boxShadow = '0 3px 8px rgba(24, 58, 52, 0.3)';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectHistoryRef.current?.(item.id);
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([item.longitude, item.latitude])
        .addTo(map);
      selectionMarkerObjsRef.current.push(marker);
    });

    if (inspectedPoint) {
      const el = document.createElement('div');
      el.setAttribute('aria-label', `Active inspected coordinate ${inspectedPoint.label}`);
      el.style.width = '24px';
      el.style.height = '24px';
      el.style.borderRadius = '9999px';
      el.style.background = '#C9EA58';
      el.style.border = '3.5px solid #183A34';
      el.style.boxShadow =
        '0 0 0 6px rgba(201, 234, 88, 0.42), 0 8px 18px rgba(24, 58, 52, 0.36)';

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([inspectedPoint.longitude, inspectedPoint.latitude])
        .addTo(map);
      selectionMarkerObjsRef.current.push(marker);
    }
  }, [inspectedPoint, historyPoints, showSelectionPins, mapReady]);

  // Manage TomTom Orbis vector flow & incident overlay tiles (strictly when backend key is configured)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded() || typeof window === 'undefined') return;

    const removeTrafficFlow = () => {
      if (map.getLayer(TRAFFIC_FLOW_LAYER_ID)) map.removeLayer(TRAFFIC_FLOW_LAYER_ID);
      if (map.getSource(TRAFFIC_FLOW_SOURCE_ID)) map.removeSource(TRAFFIC_FLOW_SOURCE_ID);
    };
    const removeTrafficIncidents = () => {
      if (map.getLayer(TRAFFIC_INCIDENTS_LINE_ID))
        map.removeLayer(TRAFFIC_INCIDENTS_LINE_ID);
      if (map.getLayer(TRAFFIC_INCIDENTS_POINT_ID))
        map.removeLayer(TRAFFIC_INCIDENTS_POINT_ID);
      if (map.getSource(TRAFFIC_INCIDENTS_SOURCE_ID))
        map.removeSource(TRAFFIC_INCIDENTS_SOURCE_ID);
    };

    if (!trafficConfigured) {
      removeTrafficFlow();
      removeTrafficIncidents();
      return;
    }

    const origin = window.location.origin;

    if (showTrafficFlow) {
      if (!map.getSource(TRAFFIC_FLOW_SOURCE_ID)) {
        map.addSource(TRAFFIC_FLOW_SOURCE_ID, {
          type: 'vector',
          tiles: [`${origin}/api/traffic/flow/tiles/{z}/{x}/{y}`],
          minzoom: 8,
          maxzoom: 19,
        });
      }
      if (!map.getLayer(TRAFFIC_FLOW_LAYER_ID)) {
        map.addLayer(
          {
            id: TRAFFIC_FLOW_LAYER_ID,
            type: 'line',
            source: TRAFFIC_FLOW_SOURCE_ID,
            'source-layer': 'Traffic flow',
            layout: {
              'line-cap': 'round',
              'line-join': 'round',
            },
            paint: {
              'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 5.5],
              'line-opacity': 0.85,
              'line-color': [
                'case',
                ['==', ['get', 'road_closure'], true],
                '#E27B5B',
                ['has', 'relative_speed'],
                [
                  'step',
                  ['to-number', ['get', 'relative_speed'], 0.5],
                  '#E27B5B',
                  0.45,
                  '#D69A32',
                  0.75,
                  '#16806A',
                ],
                '#8FA299',
              ],
            },
          },
          map.getLayer(EXTRUSION_LAYER_ID) ? EXTRUSION_LAYER_ID : undefined
        );
      }
    } else {
      removeTrafficFlow();
    }

    if (showTrafficIncidents) {
      if (!map.getSource(TRAFFIC_INCIDENTS_SOURCE_ID)) {
        map.addSource(TRAFFIC_INCIDENTS_SOURCE_ID, {
          type: 'vector',
          tiles: [`${origin}/api/traffic/incidents/tiles/{z}/{x}/{y}`],
          minzoom: 8,
          maxzoom: 19,
        });
      }
      if (!map.getLayer(TRAFFIC_INCIDENTS_LINE_ID)) {
        map.addLayer({
          id: TRAFFIC_INCIDENTS_LINE_ID,
          type: 'line',
          source: TRAFFIC_INCIDENTS_SOURCE_ID,
          'source-layer': 'Traffic incident flow',
          paint: {
            'line-color': '#E27B5B',
            'line-width': 4,
            'line-dasharray': [2, 1.5],
          },
        });
      }
      if (!map.getLayer(TRAFFIC_INCIDENTS_POINT_ID)) {
        map.addLayer({
          id: TRAFFIC_INCIDENTS_POINT_ID,
          type: 'circle',
          source: TRAFFIC_INCIDENTS_SOURCE_ID,
          'source-layer': 'Traffic incident points',
          paint: {
            'circle-radius': 6,
            'circle-color': '#E27B5B',
            'circle-stroke-width': 2,
            'circle-stroke-color': '#FAF9F5',
          },
        });
      }
    } else {
      removeTrafficIncidents();
    }
  }, [trafficConfigured, showTrafficFlow, showTrafficIncidents, mapReady]);

  // Toggle 3D/2D building visibility and street labels dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const showExtrusions = is3D && showBuildings;
    if (map.getLayer(EXTRUSION_LAYER_ID)) {
      map.setLayoutProperty(
        EXTRUSION_LAYER_ID,
        'visibility',
        showExtrusions ? 'visible' : 'none'
      );
    }
    if (map.getLayer('building-top')) {
      map.setLayoutProperty(
        'building-top',
        'visibility',
        showExtrusions ? 'none' : 'visible'
      );
    }
    for (const layer of map.getStyle()?.layers ?? []) {
      if (layer.type === 'symbol') {
        map.setLayoutProperty(
          layer.id,
          'visibility',
          showLabels ? 'visible' : 'none'
        );
      }
    }
  }, [is3D, showBuildings, showLabels, mapReady]);

  // Render GeoJSON routes (shortest, fastest, alternatives + traffic section highlights)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded() || !mapReady) return;

    const effectiveSelectedId =
      selectedRouteId || routes[0]?.route_id || null;

    const routeFeatures = showRoutes
      ? routes.map((rt) => ({
          type: 'Feature' as const,
          properties: {
            routeId: rt.route_id,
            role: rt.route_role,
            active: rt.route_id === effectiveSelectedId ? 1 : 0,
          },
          geometry: rt.geometry,
        }))
      : [];

    const activeRoute = routes.find((r) => r.route_id === effectiveSelectedId);
    const sectionFeatures =
      showRoutes && activeRoute
        ? activeRoute.sections
            .filter((s) => s.coordinates.length >= 2)
            .map((s) => ({
              type: 'Feature' as const,
              properties: { severity: s.severity },
              geometry: {
                type: 'LineString' as const,
                coordinates: s.coordinates,
              },
            }))
        : [];

    const ensureSource = (id: string, data: GeoJsonData) => {
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
      } else {
        map.addSource(id, { type: 'geojson', data });
      }
    };

    ensureSource(ROUTES_SOURCE_ID, {
      type: 'FeatureCollection',
      features: routeFeatures,
    } as GeoJsonData);
    ensureSource(ROUTES_SECTIONS_SOURCE_ID, {
      type: 'FeatureCollection',
      features: sectionFeatures,
    } as GeoJsonData);

    const beforeLayer = map.getLayer(EXTRUSION_LAYER_ID)
      ? EXTRUSION_LAYER_ID
      : undefined;

    if (!map.getLayer(ROUTES_ALT_LAYER_ID)) {
      map.addLayer(
        {
          id: ROUTES_ALT_LAYER_ID,
          type: 'line',
          source: ROUTES_SOURCE_ID,
          filter: ['==', ['get', 'active'], 0],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['==', ['get', 'role'], 'shortest'],
              '#6A7E77',
              '#8FA8A0',
            ],
            'line-width': 4.5,
            'line-dasharray': [1.5, 1.5],
            'line-opacity': 0.8,
          },
        },
        beforeLayer
      );
    }
    if (!map.getLayer(ROUTES_CASING_LAYER_ID)) {
      map.addLayer(
        {
          id: ROUTES_CASING_LAYER_ID,
          type: 'line',
          source: ROUTES_SOURCE_ID,
          filter: ['==', ['get', 'active'], 1],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#183A34',
            'line-width': 9,
            'line-opacity': 0.92,
          },
        },
        beforeLayer
      );
    }
    if (!map.getLayer(ROUTES_ACTIVE_LAYER_ID)) {
      map.addLayer(
        {
          id: ROUTES_ACTIVE_LAYER_ID,
          type: 'line',
          source: ROUTES_SOURCE_ID,
          filter: ['==', ['get', 'active'], 1],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#16806A',
            'line-width': 5.5,
            'line-opacity': 0.98,
          },
        },
        beforeLayer
      );
    }
    if (!map.getLayer(ROUTES_SECTIONS_LAYER_ID)) {
      map.addLayer(
        {
          id: ROUTES_SECTIONS_LAYER_ID,
          type: 'line',
          source: ROUTES_SECTIONS_SOURCE_ID,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-width': 6,
            'line-color': [
              'match',
              ['get', 'severity'],
              'closed',
              '#C0392B',
              'heavy',
              '#E27B5B',
              'moderate',
              '#D69A32',
              '#16806A',
            ],
            'line-opacity': 0.96,
          },
        },
        beforeLayer
      );
    }

    // Fit map cleanly to the newly calculated route bundle once per route signature
    if (showRoutes && activeRoute && activeRoute.geometry.coordinates.length >= 2) {
      const signature = routes.map((r) => `${r.route_id}:${r.length_meters}`).join('|');
      if (signature !== lastFittedRouteKeyRef.current) {
        lastFittedRouteKeyRef.current = signature;
        const bounds = new maplibregl.LngLatBounds();
        for (const rt of routes) {
          for (const [lon, lat] of rt.geometry.coordinates) {
            bounds.extend([lon, lat]);
          }
        }
        map.fitBounds(bounds, {
          padding: { top: 80, bottom: 80, left: 64, right: 64 },
          maxZoom: 15.2,
          pitch: is3DRef.current ? 40 : 0,
          duration: cameraMoveDuration,
        });
      }
    } else if (routes.length === 0) {
      lastFittedRouteKeyRef.current = '';
    }
  }, [routes, selectedRouteId, showRoutes, mapReady, cameraMoveDuration]);

  // Render draggable Origin / Destination / Waypoint route markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    routeEndpointMarkersRef.current.forEach((m) => m.remove());
    routeEndpointMarkersRef.current = [];

    if (!showRoutes) return;

    const specs: Array<{
      lat: number;
      lon: number;
      label: string;
      badge: string;
      bg: string;
      fg: string;
      role?: 'origin' | 'destination';
    }> = [];

    if (routeOrigin) {
      specs.push({
        lat: routeOrigin.latitude,
        lon: routeOrigin.longitude,
        label: routeOrigin.label || 'Origin',
        badge: 'A',
        bg: '#183A34',
        fg: '#C9EA58',
        role: 'origin',
      });
    }
    routeWaypoints.forEach((wp, idx) => {
      specs.push({
        lat: wp.latitude,
        lon: wp.longitude,
        label: wp.label || `Stop ${idx + 1}`,
        badge: String(idx + 1),
        bg: '#16806A',
        fg: '#FAF9F5',
      });
    });
    if (routeDestination) {
      specs.push({
        lat: routeDestination.latitude,
        lon: routeDestination.longitude,
        label: routeDestination.label || 'Destination',
        badge: 'B',
        bg: '#E27B5B',
        fg: '#FAF9F5',
        role: 'destination',
      });
    }

    specs.forEach((item) => {
      const el = document.createElement('div');
      el.textContent = item.badge;
      el.setAttribute('aria-label', item.label);
      el.style.width = '28px';
      el.style.height = '28px';
      el.style.borderRadius = '9999px';
      el.style.background = item.bg;
      el.style.color = item.fg;
      el.style.fontWeight = '800';
      el.style.fontSize = '11px';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.border = '2.5px solid #FAF9F5';
      el.style.boxShadow = '0 6px 14px rgba(24, 58, 52, 0.35)';
      el.style.cursor = item.role && onChangeRouteEndpoint ? 'grab' : 'pointer';

      const marker = new maplibregl.Marker({
        element: el,
        draggable: Boolean(item.role && onChangeRouteEndpoint),
      })
        .setLngLat([item.lon, item.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 14 }).setHTML(
            `<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>${escapeHtml(
              item.label
            )}</strong><div style="color:#52645D;">${item.lat.toFixed(
              5
            )}, ${item.lon.toFixed(5)}</div></div>`
          )
        )
        .addTo(map);

      if (item.role && onChangeRouteEndpoint) {
        const endpointRole = item.role;
        marker.on('dragend', () => {
          const ll = marker.getLngLat();
          onChangeRouteEndpoint(endpointRole, {
            latitude: Number(ll.lat.toFixed(6)),
            longitude: Number(ll.lng.toFixed(6)),
            label: `${ll.lat.toFixed(4)}, ${ll.lng.toFixed(4)}`,
          });
        });
      }
      routeEndpointMarkersRef.current.push(marker);
    });
  }, [routeOrigin, routeDestination, routeWaypoints, showRoutes, onChangeRouteEndpoint, mapReady]);

  // Render clustered GeoJSON Place Discovery markers + selected place highlight pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const mapById = new Map<string, PlaceSummary>();
    places.forEach((pl) => mapById.set(pl.place_id, pl));
    placesByIdRef.current = mapById;

    const glyphByCategory: Record<PlaceSummary['category'], string> = {
      food_drink: '☕',
      shopping_entertainment: '🛍',
      tourism_culture: '🏛',
      nature_outdoor: '🌳',
      important_facilities: '🏥',
    };

    if (mapReady && map.isStyleLoaded()) {
      const geojson = {
        type: 'FeatureCollection' as const,
        features:
          showPlaces && places.length > 0
            ? places.map((pl) => ({
                type: 'Feature' as const,
                properties: {
                  placeId: pl.place_id,
                  name: pl.name,
                  category: pl.category,
                  glyph: glyphByCategory[pl.category] || '★',
                },
                geometry: {
                  type: 'Point' as const,
                  coordinates: [pl.longitude, pl.latitude],
                },
              }))
            : [],
      };

      const existingSrc = map.getSource(PLACES_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (existingSrc) {
        existingSrc.setData(geojson as GeoJsonData);
      } else {
        map.addSource(PLACES_SOURCE_ID, {
          type: 'geojson',
          data: geojson as GeoJsonData,
          cluster: true,
          clusterMaxZoom: 13.8,
          clusterRadius: 42,
        });
      }

      if (!map.getLayer(PLACES_CLUSTER_CIRCLES_ID)) {
        map.addLayer({
          id: PLACES_CLUSTER_CIRCLES_ID,
          type: 'circle',
          source: PLACES_SOURCE_ID,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#183A34',
            'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 25, 24],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#C9EA58',
          },
        });
      }
      if (!map.getLayer(PLACES_CLUSTER_COUNT_ID)) {
        map.addLayer({
          id: PLACES_CLUSTER_COUNT_ID,
          type: 'symbol',
          source: PLACES_SOURCE_ID,
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-size': 11,
            'text-font': ['Noto Sans Bold'],
          },
          paint: {
            'text-color': '#FAF9F5',
          },
        });
      }
      if (!map.getLayer(PLACES_POINT_CIRCLES_ID)) {
        map.addLayer({
          id: PLACES_POINT_CIRCLES_ID,
          type: 'circle',
          source: PLACES_SOURCE_ID,
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 8, 16, 12],
            'circle-color': [
              'match',
              ['get', 'category'],
              'food_drink',
              '#D69A32',
              'shopping_entertainment',
              '#52645D',
              'tourism_culture',
              '#183A34',
              'nature_outdoor',
              '#16806A',
              'important_facilities',
              '#E27B5B',
              '#183A34',
            ],
            'circle-stroke-width': 2,
            'circle-stroke-color': '#FAF9F5',
          },
        });
      }
      if (!map.getLayer(PLACES_POINT_GLYPHS_ID)) {
        map.addLayer({
          id: PLACES_POINT_GLYPHS_ID,
          type: 'symbol',
          source: PLACES_SOURCE_ID,
          filter: ['!', ['has', 'point_count']],
          layout: {
            'text-field': ['get', 'glyph'],
            'text-size': 11,
            'text-allow-overlap': true,
          },
        });
      }
    }

    selectedPlaceMarkerRef.current?.remove();
    selectedPlaceMarkerRef.current = null;

    if (showPlaces && selectedPlaceId) {
      const selected = mapById.get(selectedPlaceId);
      if (selected) {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', selected.name);
        el.textContent = glyphByCategory[selected.category] || '★';
        el.style.width = '28px';
        el.style.height = '28px';
        el.style.borderRadius = '9999px';
        el.style.cursor = 'pointer';
        el.style.background = '#C9EA58';
        el.style.border = '3px solid #183A34';
        el.style.fontSize = '13px';
        el.style.boxShadow =
          '0 0 0 6px rgba(201, 234, 88, 0.45), 0 6px 14px rgba(24,58,52,0.34)';
        selectedPlaceMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat([selected.longitude, selected.latitude])
          .addTo(map);
      }
    }
  }, [places, selectedPlaceId, showPlaces, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPlaceTrigger) return;
    map.flyTo({
      center: [focusPlaceTrigger.longitude, focusPlaceTrigger.latitude],
      zoom: Math.max(map.getZoom(), 15.6),
      pitch: is3DRef.current ? 52 : 0,
      duration: cameraMoveDuration,
      essential: true,
    });
  }, [focusPlaceTrigger, cameraMoveDuration]);

  // Mount & synchronize Three.js 3D Vegetation (InstancedMesh GLB) + 3D Vehicles (GLB + seated drivers)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;

    // 1. Mapped Forests & Greenery translucent polygon carpet on MapLibre basemap
    const greenGeoJson = {
      type: 'FeatureCollection' as const,
      features:
        showGreeneryPolygons && simulationNetwork?.green_areas
          ? simulationNetwork.green_areas.map((g) => ({
              type: 'Feature' as const,
              properties: { name: g.name || g.green_kind },
              geometry: {
                type: 'Polygon' as const,
                coordinates: [g.coordinates],
              },
            }))
          : [],
    };
    const existingGreen = map.getSource(GREEN_POLYGONS_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    if (existingGreen) {
      existingGreen.setData(greenGeoJson as GeoJsonData);
    } else {
      map.addSource(GREEN_POLYGONS_SOURCE_ID, {
        type: 'geojson',
        data: greenGeoJson as GeoJsonData,
      });
    }
    if (!map.getLayer(GREEN_POLYGONS_FILL_ID)) {
      map.addLayer(
        {
          id: GREEN_POLYGONS_FILL_ID,
          type: 'fill',
          source: GREEN_POLYGONS_SOURCE_ID,
          paint: {
            'fill-color': '#16806A',
            'fill-opacity': 0.14,
          },
        },
        map.getLayer(EXTRUSION_LAYER_ID) ? EXTRUSION_LAYER_ID : undefined
      );
    }

    // 2. Mount or update dedicated ThreeVegetationLayer (InstancedMesh + water/road collision guards)
    if (!threeVegLayerRef.current && (simulationNetwork || showVegetation)) {
      const vegLayer = new ThreeVegetationLayer({ showTrees: showVegetation });
      threeVegLayerRef.current = vegLayer;
      if (!map.getLayer(vegLayer.id)) {
        map.addLayer(vegLayer);
      }
    }
    if (threeVegLayerRef.current) {
      threeVegLayerRef.current.setShowTrees(showVegetation);
      if (simulationNetwork) {
        threeVegLayerRef.current.setVegetationData({
          centerLon: simulationNetwork.longitude,
          centerLat: simulationNetwork.latitude,
          greenAreas: simulationNetwork.green_areas,
          individualTrees: simulationNetwork.individual_trees,
          waterAreas: simulationNetwork.water_areas,
          roads: simulationNetwork.roads,
        });
      }
    }

    // 3. Mount or update ThreeCityVehiclesLayer (road-following vehicles + seated drivers + country lane rules)
    if (!threeVehiclesLayerRef.current && (simulationNetwork || showSimulatedVehicles)) {
      const vehLayer = new ThreeCityVehiclesLayer({
        enabled: showSimulatedVehicles,
        densityMode: trafficDensity,
      });
      threeVehiclesLayerRef.current = vehLayer;
      if (!map.getLayer(vehLayer.id)) {
        map.addLayer(vehLayer);
      }
    }
    if (threeVehiclesLayerRef.current) {
      threeVehiclesLayerRef.current.setEnabled(showSimulatedVehicles);
      threeVehiclesLayerRef.current.setDensityMode(trafficDensity);
      if (simulationNetwork) {
        threeVehiclesLayerRef.current.setNetworkData(
          simulationNetwork.longitude,
          simulationNetwork.latitude,
          simulationNetwork.roads,
          simulationNetwork.country ?? primary?.country ?? null
        );
      }
    }
  }, [
    simulationNetwork,
    showSimulatedVehicles,
    showVegetation,
    showGreeneryPolygons,
    trafficDensity,
    primary?.country,
    mapReady,
  ]);

  // Render verified live public transit GTFS-Realtime buses & curated Easter eggs
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    transitMarkersRef.current.forEach((m) => m.remove());
    transitMarkersRef.current = [];
    if (showLiveTransit && liveTransitVehicles.length > 0) {
      liveTransitVehicles.forEach((bus) => {
        const el = document.createElement('div');
        el.textContent = bus.route_id ? bus.route_id.slice(0, 5) : 'BUS';
        el.style.padding = '2px 6px';
        el.style.borderRadius = '8px';
        el.style.background = '#183A34';
        el.style.color = '#C9EA58';
        el.style.fontSize = '10px';
        el.style.fontWeight = '700';
        el.style.border = '2px solid #FAF9F5';
        el.style.boxShadow = '0 4px 10px rgba(24,58,52,0.35)';
        const popupHtml = `
          <div style="font-family:Inter,sans-serif;font-size:12px;">
            <strong style="color:#183A34;">Live Transit ${escapeHtml(bus.vehicle_label || bus.vehicle_id)}</strong>
            <div style="color:#52645D;margin-top:2px;">
              ${bus.route_id ? `Route ${escapeHtml(bus.route_id)} • ` : ''}
              ${bus.speed_kmh !== null && bus.speed_kmh !== undefined ? `${bus.speed_kmh} km/h` : 'Live GPS'}
              ${bus.age_seconds !== null && bus.age_seconds !== undefined ? ` (${bus.age_seconds}s ago)` : ''}
            </div>
          </div>
        `;
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([bus.longitude, bus.latitude])
          .setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(popupHtml))
          .addTo(map);
        transitMarkersRef.current.push(marker);
      });
    }

    easterEggMarkersRef.current.forEach((m) => m.remove());
    easterEggMarkersRef.current = [];
    if (showEasterEggs && easterEggPins.length > 0) {
      easterEggPins.forEach((egg) => {
        if (!egg.coordinates || egg.triggerType === 'vehicle') return;
        const unlocked = discoveredEasterEggIds.includes(egg.id);
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', `Secret discovery ${egg.title}`);
        el.textContent = unlocked ? '★' : '✦';
        el.style.width = '22px';
        el.style.height = '22px';
        el.style.borderRadius = '9999px';
        el.style.background = unlocked ? '#183A34' : '#C9EA58';
        el.style.color = unlocked ? '#C9EA58' : '#183A34';
        el.style.fontSize = '11px';
        el.style.fontWeight = '800';
        el.style.border = '2px solid #FAF9F5';
        el.style.boxShadow = '0 0 0 4px rgba(201, 234, 88, 0.28)';
        el.style.cursor = 'pointer';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onDiscoverEasterEggRef.current?.(egg);
        });
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([egg.coordinates.longitude, egg.coordinates.latitude])
          .addTo(map);
        easterEggMarkersRef.current.push(marker);
      });
    }
  }, [
    liveTransitVehicles,
    showLiveTransit,
    easterEggPins,
    discoveredEasterEggIds,
    showEasterEggs,
    mapReady,
  ]);

  const handleToggle3D = useCallback(() => {
    setIs3D((prev) => {
      const next = !prev;
      const map = mapRef.current;
      if (map) {
        map.easeTo({
          pitch: next ? 52 : 0,
          bearing: next ? -20 : 0,
          duration: 500,
        });
      }
      return next;
    });
  }, []);

  const handleFlyToLocation = useCallback(
    (loc: LocationCandidate) => {
      const map = mapRef.current;
      if (map) {
        map.flyTo({
          center: [loc.longitude, loc.latitude],
          zoom: 15.5,
          pitch: is3D ? 52 : 0,
          bearing: is3D ? -20 : 0,
          duration: cameraMoveDuration,
          essential: true,
        });
      }
      if (onSelectMarker) onSelectMarker(loc);
    },
    [is3D, cameraMoveDuration, onSelectMarker]
  );

  const handleResetCamera = useCallback(() => {
    const map = mapRef.current;
    if (!map || !primary) return;
    setIs3D(true);
    setShowBuildings(true);
    map.flyTo({
      center: [primary.longitude, primary.latitude],
      zoom: defaultZoom,
      pitch: markers.length > 1 ? 22 : 52,
      bearing: markers.length > 1 ? 0 : -20,
      duration: cameraMoveDuration,
      essential: true,
    });
  }, [primary, defaultZoom, markers.length, cameraMoveDuration]);

  const handleToggleFullscreen = useCallback(() => {
    if (!wrapperRef.current) return;
    if (document.fullscreenElement === wrapperRef.current) {
      void document.exitFullscreen?.();
    } else {
      void wrapperRef.current.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const handleRetryMap = useCallback(() => {
    setStyleIndex(0);
    setRetryNonce((n) => n + 1);
  }, []);

  if (!primary) return null;

  // Non-3D fallback when WebGL is disabled or running in headless DOM tests
  if (!webglReady) {
    return (
      <div
        className={`relative flex min-h-[360px] flex-col justify-between overflow-hidden rounded-2xl border border-[#DEE5DE] bg-[#FCFCF9] p-5 ${heightClass}`}
        role="region"
        aria-label="Geographic coordinates view (WebGL unavailable fallback)"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'radial-gradient(circle at 2px 2px, #DCE5DF 1px, transparent 0)',
            backgroundSize: '20px 20px',
          }}
        />
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div>
            <StatusPill tone="mineral">
              <Globe className="h-3 w-3" />
              WebGL unavailable — 2D Coordinate View
            </StatusPill>
            <h3 className="mt-2 font-display text-base font-bold text-[#263531]">
              {formatLocationLabel(primary)}
            </h3>
            <p className="font-mono tabular-nums text-xs text-[#52645D]">
              Lat {primary.latitude.toFixed(4)}, Lon {primary.longitude.toFixed(4)}
              {typeof primary.elevation === 'number'
                ? ` • Elevation ${Math.round(primary.elevation)} m`
                : ''}
            </p>
          </div>
          {onInspectCoordinate && (
            <button
              type="button"
              onClick={() =>
                onInspectCoordinate(
                  { latitude: primary.latitude, longitude: primary.longitude },
                  {
                    featureKind: 'place',
                    label: primary.name,
                    roadName: null,
                    roadCategory: null,
                    buildingHeightM: null,
                    buildingMinHeightM: null,
                    sourceLayer: null,
                  }
                )
              }
              className="cs-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Inspect City Center
            </button>
          )}
        </div>

        <div className="relative z-10 my-4 grid gap-2.5 sm:grid-cols-2">
          {markers.map((m, idx) => (
            <div
              key={`${m.location.name}-${idx}`}
              className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3 text-xs"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[#16806A]">
                <MapPin className="h-3.5 w-3.5" />
                <span>{formatLocationLabel(m.location)}</span>
              </div>
              <p className="mt-1 font-mono tabular-nums text-[11px] text-[#52645D]">
                {m.location.latitude.toFixed(4)}, {m.location.longitude.toFixed(4)}
              </p>
              {m.subtitle && (
                <p className="mt-1 text-[11px] text-[#263531]">{m.subtitle}</p>
              )}
            </div>
          ))}
        </div>

        <p className="relative z-10 text-[11px] text-[#8FA299]">
          Interactive 3D extrusions require WebGL. Attribution: OpenFreeMap / © OpenStreetMap contributors.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`relative min-h-[400px] overflow-hidden rounded-2xl border border-[#DFE8DF] bg-[#F7F5EF] ${
        isFullscreen ? 'h-screen w-screen rounded-none' : heightClass
      }`}
      role="region"
      aria-label={`Interactive 3D map centered on ${formatLocationLabel(primary)}`}
    >
      <div ref={containerRef} className="h-full w-full min-h-[400px]" />

      {/* Top-Left Coordinate Header, Inspect Hint & Multi-City Switcher */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-10.5rem)] flex-col gap-2">
        <GlassPanel
          padding="sm"
          className="pointer-events-auto inline-flex items-center gap-2.5"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#183A34] text-[#C9EA58]">
            <Navigation className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate font-display text-xs font-bold text-[#263531]">
              {inspectedPoint
                ? `Inspecting: ${inspectedPoint.label}`
                : formatLocationLabel(primary)}
            </p>
            <p className="font-mono tabular-nums text-[10px] text-[#52645D]">
              {(inspectedPoint?.latitude ?? primary.latitude).toFixed(4)},{' '}
              {(inspectedPoint?.longitude ?? primary.longitude).toFixed(4)}
              {!inspectedPoint && typeof primary.elevation === 'number'
                ? ` • ${Math.round(primary.elevation)}m elev`
                : ''}
            </p>
          </div>
        </GlassPanel>

        {onInspectCoordinate && (
          <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-[#2D5A4E] bg-[#183A34] px-3 py-1.5 text-[10.5px] font-medium text-[#FAF9F5] shadow-[0_8px_18px_-6px_rgba(24,58,52,0.45)]">
            <Crosshair className="h-3 w-3 shrink-0 text-[#C9EA58]" />
            <span>Click any building, road, park, or coordinate to inspect</span>
          </div>
        )}

        {markers.length > 1 && (
          <GlassPanel padding="sm" className="pointer-events-auto flex flex-wrap gap-1">
            {markers.map((m, idx) => (
              <button
                key={`${m.location.name}-${idx}`}
                type="button"
                onClick={() => handleFlyToLocation(m.location)}
                className="rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2 py-1 text-[10px] font-semibold text-[#263531] transition hover:border-[#16806A] hover:text-[#16806A]"
              >
                Fly to {m.location.name}
              </button>
            ))}
          </GlassPanel>
        )}
      </div>

      {/* Top-Right Interactive 3D & Layer Controls */}
      <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-2">
        <MapControls
          is3D={is3D}
          showBuildings={showBuildings}
          showLabels={showLabels}
          layerPanelOpen={layerPanelOpen}
          onToggleLayerPanel={() => setLayerPanelOpen((v) => !v)}
          isFullscreen={isFullscreen}
          bearing={bearing}
          pitch={pitch}
          onToggle3D={handleToggle3D}
          onToggleBuildings={() => setShowBuildings((v) => !v)}
          onToggleLabels={() => setShowLabels((v) => !v)}
          onZoomIn={() => mapRef.current?.zoomIn({ duration: 250 })}
          onZoomOut={() => mapRef.current?.zoomOut({ duration: 250 })}
          onResetNorth={() => mapRef.current?.easeTo({ bearing: 0, duration: 400 })}
          onFocusSelected={() => handleFlyToLocation(primary)}
          onResetCamera={handleResetCamera}
          onToggleFullscreen={handleToggleFullscreen}
          disabled={status === 'basemap_unavailable'}
        />

        {layerPanelOpen && (
          <div className="absolute right-10 top-11 z-20">
            <MapLayerControlPanel
              open={layerPanelOpen}
              onClose={() => setLayerPanelOpen(false)}
              showBuildings={showBuildings}
              onToggleBuildings={() => setShowBuildings((v) => !v)}
              showTrafficFlow={showTrafficFlow}
              onToggleTrafficFlow={() => setShowTrafficFlow((v) => !v)}
              showTrafficIncidents={showTrafficIncidents}
              onToggleTrafficIncidents={() => setShowTrafficIncidents((v) => !v)}
              showLabels={showLabels}
              onToggleLabels={() => setShowLabels((v) => !v)}
              showCityMarker={showCityMarker}
              onToggleCityMarker={() => setShowCityMarker((v) => !v)}
              showSelectionPins={showSelectionPins}
              onToggleSelectionPins={() => setShowSelectionPins((v) => !v)}
              trafficConfigured={trafficConfigured && trafficHealthStatus !== 'unconfigured'}
              showRoutes={showRoutes}
              onToggleRoutes={() => setShowRoutes((v) => !v)}
              showPlaces={showPlaces}
              onTogglePlaces={() => setShowPlaces((v) => !v)}
              showPopularDestinations={discoveryMode === 'popular'}
              onTogglePopularDestinations={
                onChangeDiscoveryMode ? () => onChangeDiscoveryMode('popular') : undefined
              }
              showHiddenGems={discoveryMode === 'hidden_gems'}
              onToggleHiddenGems={
                onChangeDiscoveryMode ? () => onChangeDiscoveryMode('hidden_gems') : undefined
              }
              showVegetation={showVegetation}
              onToggleVegetation={() => setShowVegetation((v) => !v)}
              showGreeneryPolygons={showGreeneryPolygons}
              onToggleGreeneryPolygons={() => setShowGreeneryPolygons((v) => !v)}
              showSimulatedVehicles={showSimulatedVehicles}
              onToggleSimulatedVehicles={() => setShowSimulatedVehicles((v) => !v)}
              showLiveTransit={showLiveTransit}
              onToggleLiveTransit={() => setShowLiveTransit((v) => !v)}
              liveTransitAvailable={liveTransitVehicles.length > 0}
              showEasterEggs={showEasterEggs}
              onToggleEasterEggs={() => setShowEasterEggs((v) => !v)}
            />
          </div>
        )}
      </div>

      {clickedSimVehicle && (
        <div className="pointer-events-none absolute left-3 top-20 z-20 max-w-xs">
          <GlassPanel padding="sm" className="pointer-events-auto border-[#16806A]/30 text-[11px] text-[#263531]">
            <p className="font-semibold text-[#183A34]">{clickedSimVehicle}</p>
            <p className="mt-0.5 text-[10px] text-[#52645D]">
              {simulationNetwork?.live_speed_available
                ? 'Vehicle movement is visually simulated using current road traffic conditions.'
                : 'Vehicle movement is simulated. Live road-speed data is currently unavailable.'}
            </p>
          </GlassPanel>
        </div>
      )}

      {/* Basemap Failure Overlay (never misrepresents blank tiles as 3D) */}
      {status === 'basemap_unavailable' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#FAF9F5]/92 p-6 text-center backdrop-blur-xs">
          <div className="max-w-sm rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-5 shadow-md">
            <StatusPill tone="red">Basemap unavailable</StatusPill>
            <h4 className="mt-2 font-display text-sm font-bold text-[#263531]">
              Unable to render vector map tiles
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-[#52645D]">
              {styleErrorDetail ||
                'Vector tile style failed to initialize. Selected location coordinates remain active.'}
            </p>
            <button
              type="button"
              onClick={handleRetryMap}
              className="cs-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Basemap
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Left Accurate Geometry & Map Diagnostic Pill */}
      <div className="pointer-events-none absolute bottom-9 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center sm:bottom-3 sm:max-w-[440px]">
        <GlassPanel padding="sm" className="pointer-events-auto truncate text-[10px] text-[#52645D]">
          <span className="font-semibold text-[#263531]">
            {STATUS_LABELS[status]}
          </span>
          {status === 'buildings_available' && buildingStats.total > 0 && (
            <span className="ml-1.5 text-[#16806A]">
              • {buildingStats.measuredHeights} measured
              {buildingStats.measuredHeights < buildingStats.total
                ? ` (${buildingStats.total - buildingStats.measuredHeights} est.)`
                : ''}
            </span>
          )}
          {(status === 'loading_basemap' || status === 'loading_buildings') && (
            <span className="ml-1.5 text-[#52645D]">• Streaming vector tiles...</span>
          )}
          {!trafficConfigured && (
            <span className="ml-1.5 text-[#9B492E]">• Traffic key unset</span>
          )}
          {showSimulatedVehicles && simulationNetwork && (
            <span className="ml-1.5 text-[#52645D]">
              •{' '}
              {simulationNetwork.live_speed_available
                ? 'Vehicle movement visually simulated using current road traffic conditions'
                : 'Vehicle movement is simulated; live road-speed unavailable'}
            </span>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
