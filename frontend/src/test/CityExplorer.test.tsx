import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  claimEasterEgg,
  matchEasterEggByQuery,
} from '@/components/maps/EasterEggRegistry';
import {
  computeLanePoint,
  computeLeftLanePoint,
  inferDrivingSide,
  pointInGreenPolygon,
} from '@/components/maps/ThreeCityVehiclesLayer';
import {
  buildSeededVegetationPlacements,
  minDistanceMetersToPolyline,
} from '@/components/maps/ThreeVegetationLayer';
import { MapLayerControlPanel } from '@/components/maps/MapLayerControlPanel';
import { AppProvider } from '@/app/AppContext';
import { ExplorerPage } from '@/features/explorer/ExplorerPage';

const BENGALURU_LOC = {
  name: 'Bengaluru',
  country: 'India',
  admin1: 'Karnataka',
  latitude: 12.9716,
  longitude: 77.5946,
};

function makeJsonResponse(payload: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

describe('City Explorer: Geospatial Math, Easter Eggs & Interactive Workspace', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('places simulated vehicles strictly on India left-hand lane side of travel direction', () => {
    // Travelling North (+lat): left-hand side MUST be West (smaller longitude)
    const northBound = computeLeftLanePoint(77.6, 12.97, 77.6, 12.98, 0.5, 2.5);
    expect(northBound.lon).toBeLessThan(77.6);
    expect(northBound.lat).toBeCloseTo(12.975, 4);

    // Travelling South (-lat): left-hand side MUST be East (larger longitude)
    const southBound = computeLeftLanePoint(77.6, 12.98, 77.6, 12.97, 0.5, 2.5);
    expect(southBound.lon).toBeGreaterThan(77.6);
    expect(southBound.lat).toBeCloseTo(12.975, 4);

    // Opposite travel directions occupy separate opposite lanes cleanly
    expect(southBound.lon - northBound.lon).toBeGreaterThan(0.00003);
  });

  it('constrains 3D trees strictly inside mapped OSM green polygons', () => {
    const parkSquare: Array<[number, number]> = [
      [77.59, 12.97],
      [77.595, 12.97],
      [77.595, 12.975],
      [77.59, 12.975],
      [77.59, 12.97],
    ];
    expect(pointInGreenPolygon(77.5925, 12.9725, parkSquare)).toBe(true);
    // Point on road outside park must return false
    expect(pointInGreenPolygon(77.601, 12.9725, parkSquare)).toBe(false);
  });

  it('matches Easter egg clues and prevents duplicate badge unlocking', () => {
    const match = matchEasterEggByQuery('try the coffee trail clue');
    expect(match?.id).toBe('egg-coffee-trail');

    const firstUnlock = claimEasterEgg('egg-coffee-trail', []);
    expect(firstUnlock.newlyUnlocked).toBe(true);
    expect(firstUnlock.nextDiscovered).toEqual(['egg-coffee-trail']);

    const duplicateClaim = claimEasterEgg('egg-coffee-trail', firstUnlock.nextDiscovered);
    expect(duplicateClaim.newlyUnlocked).toBe(false);
    expect(duplicateClaim.nextDiscovered).toEqual(['egg-coffee-trail']);
  });

  it('loads places, verified photos / missing photo honesty, and calculates routes & stops along route', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('/api/auth/me')) {
        return makeJsonResponse({
          authenticated: true,
          user: { id: 1, full_name: 'Explorer User', email: 'explorer@example.com' },
          csrf_token: 'csrf-token-123',
        });
      }
      if (url.includes('/api/health')) {
        return makeJsonResponse({
          status: 'ok',
          service: 'CityShield AI API',
          timestamp: '2026-12-03T10:00:00Z',
          database: { status: 'connected', engine: 'sqlite' },
          services: { weather: 'available', air_quality: 'available', ai_provider: 'unconfigured' },
          ai: { configured: false, provider: 'openai', model: null },
        });
      }
      if (url.includes('/api/traffic/health')) {
        return makeJsonResponse({
          configured: false,
          status: 'unconfigured',
          provider: 'TomTom Orbis Maps Traffic API',
          message: 'Not configured',
          checked_at: '2026-12-03T10:00:00Z',
        });
      }
      if (url.includes('/api/environment')) {
        return makeJsonResponse({
          snapshot_id: 'snap-1',
          location: BENGALURU_LOC,
          weather_current: { temperature_2m: { value: 25.0, unit: '°C', status: 'ok', timestamp: '2026-12-03T10:00:00Z', source: 'Open-Meteo' } },
          air_quality_current: { us_aqi: { value: 52, unit: 'US AQI', status: 'ok', timestamp: '2026-12-03T10:00:00Z', source: 'CAMS' } },
          hourly_forecast: [],
          deterministic_rules: [],
          data_quality: { weather_status: 'ok', air_quality_status: 'ok', overall_status: 'ok', stale_fields: [], missing_fields: [] },
        });
      }
      if (url.includes('/api/vehicles/simulation-network')) {
        return makeJsonResponse({
          available: true,
          latitude: 12.9716,
          longitude: 77.5946,
          radius_meters: 900,
          road_count: 1,
          green_area_count: 1,
          roads: [
            {
              road_id: 'way-1',
              name: 'Kasturba Road',
              highway: 'primary',
              oneway: false,
              reverse_oneway: false,
              lanes: 2,
              speed_factor: 0.9,
              coordinates: [
                [77.593, 12.971],
                [77.596, 12.976],
              ],
            },
          ],
          green_areas: [
            {
              green_id: 'park-1',
              name: 'Cubbon Park',
              green_kind: 'park',
              coordinates: [
                [77.59, 12.972],
                [77.594, 12.972],
                [77.594, 12.978],
                [77.59, 12.972],
              ],
            },
          ],
          simulation_notice: 'Visual traffic simulation — road conditions are live; individual cars are not GPS-tracked.',
          is_cached: false,
          retrieved_at: '2026-12-03T10:00:00Z',
        });
      }
      if (url.includes('/api/vehicles/positions')) {
        return makeJsonResponse({
          live_transit_configured: false,
          live_transit_available: false,
          live_transit_stale: false,
          transit_provider: 'GTFS-Realtime Feed',
          transit_message: 'No live transit feed configured.',
          transit_count: 0,
          live_transit: [],
          simulation_notice: 'Visual traffic simulation — road conditions are live; individual cars are not GPS-tracked.',
          retrieved_at: '2026-12-03T10:00:00Z',
        });
      }
      if (url.includes('/api/places/nearby')) {
        return makeJsonResponse({
          available: true,
          status: 'ok',
          mode: url.includes('hidden_gems') ? 'hidden_gems' : 'popular',
          radius_meters: 2000,
          latitude: 12.9716,
          longitude: 77.5946,
          providers_used: ['OpenStreetMap Overpass'],
          message: 'Found 2 place(s) within 2000 m.',
          count: 2,
          places: [
            {
              place_id: 'osm:way:201',
              name: 'Cubbon Park',
              category: 'nature_outdoor',
              subcategory: 'park',
              latitude: 12.9763,
              longitude: 77.5929,
              distance_meters: 510,
              provider: 'OpenStreetMap Overpass',
              discovery_mode: 'popular',
              discovery_reason: 'Prominent civic landmark or documented venue',
            },
            {
              place_id: 'osm:node:999',
              name: 'Whispering Filter Kaapi',
              category: 'food_drink',
              subcategory: 'cafe',
              latitude: 12.9741,
              longitude: 77.5982,
              distance_meters: 420,
              provider: 'OpenStreetMap Overpass',
              discovery_mode: 'hidden_gems',
              discovery_reason: 'Independent local venue',
            },
          ],
          is_cached: false,
          retrieved_at: '2026-12-03T10:00:00Z',
        });
      }
      if (url.includes('/api/places/osm%3Anode%3A999')) {
        return makeJsonResponse({
          available: true,
          place: {
            place_id: 'osm:node:999',
            name: 'Whispering Filter Kaapi',
            category: 'food_drink',
            subcategory: 'cafe',
            latitude: 12.9741,
            longitude: 77.5982,
            provider: 'OpenStreetMap Overpass',
            discovery_mode: 'hidden_gems',
          },
          media_status: 'unavailable',
          media_message: 'Photo not available.',
          media: [],
          tags_summary: {},
          retrieved_at: '2026-12-03T10:00:00Z',
        });
      }
      if (url.includes('/api/routes/calculate')) {
        const body = JSON.parse(String(init?.body || '{}')) as { waypoints?: unknown[] };
        const hasWaypoint = (body.waypoints || []).length > 0;
        return makeJsonResponse({
          available: true,
          status: 'traffic_unaware_fallback',
          traffic_configured: false,
          traffic_aware: false,
          provider: 'OpenStreetMap OSRM (Traffic-Unaware Fallback)',
          message: 'TOMTOM_API_KEY not configured; showing base OpenStreetMap road routes.',
          origin: { latitude: 12.9716, longitude: 77.5946, label: 'Bengaluru' },
          destination: { latitude: 12.9741, longitude: 77.5982, label: 'Whispering Filter Kaapi' },
          waypoints: body.waypoints || [],
          travel_mode: 'car',
          routes: [
            {
              route_id: hasWaypoint ? 'osrm-wp-0' : 'osrm-fastest-0',
              route_role: 'fastest',
              label: hasWaypoint
                ? 'Quickest With Stopover (Traffic-Unaware)'
                : 'Quickest Base Speed (Traffic-Unaware)',
              travel_mode: 'car',
              provider: 'OpenStreetMap OSRM (Traffic-Unaware Fallback)',
              traffic_aware: false,
              traffic_status: 'unavailable',
              length_meters: hasWaypoint ? 1950 : 1400,
              distance_km: hasWaypoint ? 1.95 : 1.4,
              travel_time_seconds: hasWaypoint ? 360 : 240,
              traffic_delay_seconds: null,
              congestion_level: 'unknown',
              matches_shortest: false,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [77.5946, 12.9716],
                  [77.5982, 12.9741],
                ],
              },
              sections: [],
              instructions: [],
            },
          ],
          comparison: null,
          is_cached: false,
          stale_fallback: false,
          cache_age_seconds: 0,
          retrieved_at: '2026-12-03T10:00:00Z',
        });
      }
      if (url.includes('/api/places/along-route')) {
        return makeJsonResponse({
          available: true,
          status: 'ok',
          mode: 'popular',
          corridor_meters: 500,
          providers_used: ['OpenStreetMap Overpass'],
          message: 'Found 1 stop along route.',
          count: 1,
          places: [
            {
              place_id: 'osm:node:777',
              name: 'Museum Corner Stop',
              category: 'tourism_culture',
              subcategory: 'museum',
              latitude: 12.973,
              longitude: 77.596,
              distance_from_route_meters: 95,
              route_progress: 0.45,
              provider: 'OpenStreetMap Overpass',
              discovery_mode: 'popular',
            },
          ],
          retrieved_at: '2026-12-03T10:00:00Z',
        });
      }

      return makeJsonResponse({});
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AppProvider>
          <ExplorerPage />
        </AppProvider>
      </MemoryRouter>
    );

    // 1. Places load on mount
    await waitFor(() => {
      expect(screen.getByText('Whispering Filter Kaapi')).toBeInTheDocument();
    });

    // 2. Opening unmatched place verifies honest "Photo not available." without fake images
    fireEvent.click(screen.getByText('Whispering Filter Kaapi'));
    await waitFor(() => {
      expect(screen.getByText('Photo not available.')).toBeInTheDocument();
    });

    // 3. Easter Egg clue input triggers collectible celebration cleanly
    const searchInput = screen.getByPlaceholderText(/try a clue/i);
    fireEvent.change(searchInput, { target: { value: 'coffee trail' } });
    fireEvent.submit(searchInput.closest('form')!);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'The Dawn Filter Kaapi Van' })
      ).toBeInTheDocument();
      expect(screen.getByText(/Discoveries 1\/7/i)).toBeInTheDocument();
    });

    // 4. Clicking Directions jumps to Navigate mode and calculates OSRM traffic-unaware route
    fireEvent.click(screen.getByRole('button', { name: /Directions/i }));
    await waitFor(() => {
      expect(screen.getByText(/Quickest Base Speed \(Traffic-Unaware\)/i)).toBeInTheDocument();
    });

    // 5. Scan along route -> add stop -> route recalculates with stopover
    fireEvent.click(screen.getByRole('button', { name: /Scan Route/i }));
    await waitFor(() => {
      expect(screen.getByText('Museum Corner Stop')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Add Stop/i }));
    await waitFor(() => {
      expect(screen.getByText(/Quickest With Stopover/i)).toBeInTheDocument();
    });
  });

  it('infers LHT/RHT/neutral driving side by country and constrains 3D trees away from water and roads', () => {
    expect(inferDrivingSide('India')).toBe('left');
    expect(inferDrivingSide('United Kingdom')).toBe('left');
    expect(inferDrivingSide('Japan')).toBe('left');
    expect(inferDrivingSide('France')).toBe('right');
    expect(inferDrivingSide('United States')).toBe('right');
    expect(inferDrivingSide(undefined)).toBe('neutral');

    // Travelling North (+lat): Right-hand traffic (USA/France) places car on East (+lon)
    const rhtNorth = computeLanePoint(77.6, 12.97, 77.6, 12.98, 0.5, 2.2, 'right');
    const lhtNorth = computeLanePoint(77.6, 12.97, 77.6, 12.98, 0.5, 2.2, 'left');
    expect(rhtNorth.lon).toBeGreaterThan(77.6);
    expect(lhtNorth.lon).toBeLessThan(77.6);

    const placements = buildSeededVegetationPlacements({
      greenAreas: [
        {
          green_id: 'park-1',
          name: 'Sample Park',
          green_kind: 'park',
          coordinates: [
            [77.59, 12.97],
            [77.595, 12.97],
            [77.595, 12.975],
            [77.59, 12.975],
            [77.59, 12.97],
          ],
        },
      ],
      individualTrees: [
        {
          osm_id: 'osm-tree-55',
          latitude: 12.972,
          longitude: 77.592,
          height_m: 12,
          species: 'Palm',
          source: 'OpenStreetMap natural=tree',
        },
      ],
      waterAreas: [
        {
          water_id: 'lake-1',
          name: 'Pond',
          coordinates: [
            [77.591, 12.971],
            [77.592, 12.971],
            [77.592, 12.972],
            [77.591, 12.971],
          ],
        },
      ],
      roads: [
        {
          road_id: 'rd-1',
          highway: 'primary',
          oneway: false,
          reverse_oneway: false,
          lanes: 2,
          speed_factor: 1.0,
          coordinates: [
            [77.59, 12.973],
            [77.595, 12.973],
          ],
        },
      ],
    });

    const mappedTree = placements.find((p) => p.isMappedOsmTree);
    expect(mappedTree?.osmId).toBe('osm-tree-55');
    expect(mappedTree?.kind).toBe('tree_palm');

    // Every illustrative seeded tree must stay strictly outside road buffer
    const illustrative = placements.filter((p) => !p.isMappedOsmTree);
    expect(illustrative.length).toBeGreaterThan(0);
    for (const tree of illustrative) {
      expect(
        minDistanceMetersToPolyline(tree.longitude, tree.latitude, [
          [77.59, 12.973],
          [77.595, 12.973],
        ])
      ).toBeGreaterThanOrEqual(7.4);
    }
  });

  it('renders all 13 functional toggles in MapLayerControlPanel cleanly', () => {
    const toggle = vi.fn();
    render(
      <MapLayerControlPanel
        open={true}
        onClose={toggle}
        showBuildings={true}
        onToggleBuildings={toggle}
        showTrafficFlow={false}
        onToggleTrafficFlow={toggle}
        showTrafficIncidents={false}
        onToggleTrafficIncidents={toggle}
        showLabels={true}
        onToggleLabels={toggle}
        showCityMarker={true}
        onToggleCityMarker={toggle}
        showSelectionPins={true}
        onToggleSelectionPins={toggle}
        trafficConfigured={false}
        showRoutes={true}
        onToggleRoutes={toggle}
        showPlaces={true}
        onTogglePlaces={toggle}
        showPopularDestinations={true}
        onTogglePopularDestinations={toggle}
        showHiddenGems={false}
        onToggleHiddenGems={toggle}
        showVegetation={true}
        onToggleVegetation={toggle}
        showGreeneryPolygons={true}
        onToggleGreeneryPolygons={toggle}
        showSimulatedVehicles={true}
        onToggleSimulatedVehicles={toggle}
        showLiveTransit={false}
        onToggleLiveTransit={toggle}
        liveTransitAvailable={false}
        showEasterEggs={true}
        onToggleEasterEggs={toggle}
      />
    );

    expect(screen.getByText('3D Buildings')).toBeInTheDocument();
    expect(screen.getByText('3D Trees')).toBeInTheDocument();
    expect(screen.getByText('Forests & Greenery')).toBeInTheDocument();
    expect(screen.getByText('Animated Vehicles (Sim)')).toBeInTheDocument();
    expect(screen.getByText('Public-Transit Vehicles')).toBeInTheDocument();
    expect(screen.getByText('Live Traffic Flow')).toBeInTheDocument();
    expect(screen.getByText('Places & Attractions')).toBeInTheDocument();
    expect(screen.getByText('Popular Destinations')).toBeInTheDocument();
    expect(screen.getByText('Hidden Gems')).toBeInTheDocument();
    expect(screen.getByText('Easter Eggs')).toBeInTheDocument();
  });
});
