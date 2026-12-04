import * as maplibregl from 'maplibre-gl';
import * as THREE from 'three';
import { assetModelCatalog } from '@/components/maps/AssetModelCatalog';
import { pointInGeoPolygon } from '@/components/maps/ThreeVegetationLayer';
import type { SimulationRoadLine } from '@/types/environment';

export type SimVehicleKind =
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'van'
  | 'bus'
  | 'two_wheeler'
  | 'scooter'
  | 'delivery'
  | 'emergency';

export type TrafficDensityMode = 'low' | 'balanced' | 'rich';
export type DrivingSide = 'left' | 'right' | 'neutral';

export interface SimulatedVehicleInfo {
  id: string;
  kind: SimVehicleKind;
  roadName: string;
  speedKmh: number;
  drivingSide: DrivingSide;
  isSpecialEasterEgg?: boolean;
  easterEggId?: string;
}

interface ProjectedRoadPoint {
  lon: number;
  lat: number;
  mercX: number;
  mercY: number;
  cumMeters: number;
}

interface CompiledRoadPath {
  road: SimulationRoadLine;
  points: ProjectedRoadPoint[];
  totalMeters: number;
}

interface SimVehicleAgent {
  id: string;
  kind: SimVehicleKind;
  roadIndex: number;
  reverseDirection: boolean;
  distanceMeters: number;
  baseSpeedMps: number;
  currentSpeedMps: number;
  laneOffsetMeters: number;
  isEasterEgg: boolean;
  easterEggId?: string;
  mesh: THREE.Group;
  driverNode: THREE.Object3D;
  cabinNode: THREE.Object3D;
}

const LEFT_HAND_COUNTRIES = new Set([
  'india',
  'united kingdom',
  'uk',
  'great britain',
  'australia',
  'japan',
  'singapore',
  'new zealand',
  'ireland',
  'malaysia',
  'thailand',
  'indonesia',
  'south africa',
  'sri lanka',
  'kenya',
  'hong kong',
]);

const RIGHT_HAND_COUNTRIES = new Set([
  'united states',
  'united states of america',
  'usa',
  'us',
  'france',
  'germany',
  'italy',
  'spain',
  'canada',
  'china',
  'brazil',
  'netherlands',
  'united arab emirates',
  'uae',
  'switzerland',
  'portugal',
  'belgium',
  'sweden',
  'norway',
  'poland',
  'mexico',
  'south korea',
  'republic of korea',
]);

const VEHICLE_MODEL_FILES: Record<SimVehicleKind, string> = {
  hatchback: 'vehicle_hatchback.glb',
  sedan: 'vehicle_sedan.glb',
  suv: 'vehicle_suv.glb',
  van: 'vehicle_van.glb',
  bus: 'vehicle_bus.glb',
  two_wheeler: 'vehicle_motorcycle.glb',
  scooter: 'vehicle_scooter.glb',
  delivery: 'vehicle_delivery.glb',
  emergency: 'vehicle_emergency.glb',
};

const VEHICLE_COLORS = [
  '#F5F7F4',
  '#183A34',
  '#16806A',
  '#3A5A53',
  '#C97A40',
  '#4B6E8C',
  '#8C4A3B',
  '#D69A32',
];

const VEHICLE_KINDS: SimVehicleKind[] = [
  'hatchback',
  'sedan',
  'two_wheeler',
  'suv',
  'scooter',
  'delivery',
  'van',
  'bus',
  'emergency',
];

export { pointInGeoPolygon as pointInGreenPolygon };

/**
 * Determine road driving side from country name cleanly.
 * Returns `'neutral'` when country cannot be reliably identified.
 */
export function inferDrivingSide(country?: string | null): DrivingSide {
  if (!country || !country.trim()) return 'neutral';
  const norm = country.trim().toLowerCase();
  if (LEFT_HAND_COUNTRIES.has(norm)) return 'left';
  if (RIGHT_HAND_COUNTRIES.has(norm)) return 'right';
  return 'neutral';
}

/**
 * Compute lane-offset position along `[lon1, lat1] -> [lon2, lat2]`.
 * In East (+x), North (+y) tangent coordinates `(tx, ty)`:
 * - Left-hand normal (`drivingSide === 'left'`) = `(-ty, tx)`
 * - Right-hand normal (`drivingSide === 'right'`) = `(ty, -tx)`
 * - Unknown country (`drivingSide === 'neutral'`) = `0` offset along centerline
 */
export function computeLanePoint(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  fraction: number,
  laneMagnitudeMeters: number,
  drivingSide: DrivingSide = 'left'
): { lon: number; lat: number; bearingRad: number } {
  const t = Math.max(0, Math.min(1, fraction));
  const lat = lat1 + (lat2 - lat1) * t;
  const lon = lon1 + (lon2 - lon1) * t;

  const mPerLat = 111_132.0;
  const mPerLon = 111_320.0 * Math.max(0.15, Math.cos((lat * Math.PI) / 180));

  const dxMeters = (lon2 - lon1) * mPerLon;
  const dyMeters = (lat2 - lat1) * mPerLat;
  const segLen = Math.hypot(dxMeters, dyMeters);
  if (segLen < 1e-4) {
    return { lon, lat, bearingRad: 0 };
  }

  const tx = dxMeters / segLen;
  const ty = dyMeters / segLen;
  const signedOffset =
    drivingSide === 'left'
      ? Math.abs(laneMagnitudeMeters)
      : drivingSide === 'right'
        ? -Math.abs(laneMagnitudeMeters)
        : 0;

  const leftNx = -ty;
  const leftNy = tx;

  const shiftedLon = lon + (leftNx * signedOffset) / mPerLon;
  const shiftedLat = lat + (leftNy * signedOffset) / mPerLat;
  const bearingRad = Math.atan2(ty, tx);
  return { lon: shiftedLon, lat: shiftedLat, bearingRad };
}

/** Backward-compatible India left-lane helper exported for unit verification. */
export function computeLeftLanePoint(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  fraction: number,
  leftOffsetMeters: number
): { lon: number; lat: number; bearingRad: number } {
  return computeLanePoint(
    lon1,
    lat1,
    lon2,
    lat2,
    fraction,
    leftOffsetMeters,
    'left'
  );
}

function buildProceduralVehicleFallback(
  kind: SimVehicleKind,
  bodyColorHex: string,
  isEasterEgg: boolean,
  drivingSide: DrivingSide
): {
  root: THREE.Group;
  cabinGroup: THREE.Group;
  driverHead: THREE.Object3D;
  sharedGeos: THREE.BufferGeometry[];
  sharedMats: THREE.Material[];
} {
  const root = new THREE.Group();
  const sharedGeos: THREE.BufferGeometry[] = [];
  const sharedMats: THREE.Material[] = [];

  const track = <T extends THREE.BufferGeometry>(g: T) => {
    sharedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T) => {
    sharedMats.push(m);
    return m;
  };

  const dims: Record<
    SimVehicleKind,
    { len: number; wid: number; bodyH: number; cabH: number; cabLen: number; cabOffset: number }
  > = {
    hatchback: { len: 3.7, wid: 1.68, bodyH: 0.72, cabH: 0.62, cabLen: 2.0, cabOffset: -0.25 },
    sedan: { len: 4.35, wid: 1.74, bodyH: 0.7, cabH: 0.58, cabLen: 2.15, cabOffset: -0.2 },
    suv: { len: 4.55, wid: 1.88, bodyH: 0.85, cabH: 0.72, cabLen: 2.45, cabOffset: -0.25 },
    van: { len: 4.85, wid: 1.9, bodyH: 0.96, cabH: 0.92, cabLen: 3.3, cabOffset: -0.15 },
    bus: { len: 9.2, wid: 2.38, bodyH: 1.25, cabH: 1.45, cabLen: 8.6, cabOffset: 0.0 },
    two_wheeler: { len: 1.95, wid: 0.68, bodyH: 0.65, cabH: 0.3, cabLen: 0.85, cabOffset: 0.0 },
    scooter: { len: 1.78, wid: 0.64, bodyH: 0.6, cabH: 0.25, cabLen: 0.75, cabOffset: 0.0 },
    delivery: { len: 4.6, wid: 1.82, bodyH: 0.82, cabH: 1.05, cabLen: 1.65, cabOffset: 1.05 },
    emergency: { len: 4.95, wid: 1.96, bodyH: 0.92, cabH: 0.98, cabLen: 3.4, cabOffset: -0.2 },
  };
  const d = dims[kind];
  const isTwoWheel = kind === 'two_wheeler' || kind === 'scooter';

  const chassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isEasterEgg ? '#D69A32' : kind === 'emergency' ? '#FAF9F5' : bodyColorHex,
      roughness: 0.45,
      metalness: 0.25,
    })
  );
  const wheelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1F2B28', roughness: 0.85 })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#CBEAE2',
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    })
  );
  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2B3835', roughness: 0.8 })
  );
  const driverShirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isEasterEgg ? '#C9EA58' : '#2E6F62',
      roughness: 0.68,
    })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#C69774', roughness: 0.72 })
  );
  const headlightMat = trackMat(new THREE.MeshBasicMaterial({ color: '#FFF7CC' }));

  const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(d.len, d.wid, d.bodyH)), chassisMat);
  chassis.position.set(0, 0, d.bodyH * 0.5 + 0.24);
  root.add(chassis);

  const wheelR = kind === 'bus' ? 0.44 : isTwoWheel ? 0.28 : 0.32;
  const wheelGeo = track(new THREE.CylinderGeometry(wheelR, wheelR, 0.22, 10));
  const wpos: Array<[number, number]> = isTwoWheel
    ? [
        [d.len * 0.34, 0],
        [-d.len * 0.34, 0],
      ]
    : [
        [d.len * 0.31, d.wid * 0.48],
        [d.len * 0.31, -d.wid * 0.48],
        [-d.len * 0.31, d.wid * 0.48],
        [-d.len * 0.31, -d.wid * 0.48],
      ];
  for (const [wx, wy] of wpos) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wheelR);
    root.add(w);
  }

  const lightBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.12, d.wid * 0.65, 0.16)),
    headlightMat
  );
  lightBar.position.set(d.len * 0.5 + 0.02, 0, d.bodyH * 0.45 + 0.24);
  root.add(lightBar);

  if (kind === 'emergency') {
    const beacon = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.45, 1.05, 0.2)),
      trackMat(new THREE.MeshBasicMaterial({ color: '#E24C3B' }))
    );
    beacon.position.set(0.2, 0, d.bodyH + d.cabH + 0.36);
    root.add(beacon);
  }

  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'glass_windshield';

  if (!isTwoWheel) {
    const cab = new THREE.Mesh(
      track(new THREE.BoxGeometry(d.cabLen, d.wid * 0.88, d.cabH)),
      glassMat
    );
    cab.position.set(d.cabOffset, 0, d.bodyH + d.cabH * 0.48 + 0.24);
    cabinGroup.add(cab);

    const roof = new THREE.Mesh(
      track(new THREE.BoxGeometry(d.cabLen * 0.92, d.wid * 0.86, 0.08)),
      chassisMat
    );
    roof.position.set(d.cabOffset, 0, d.bodyH + d.cabH + 0.25);
    cabinGroup.add(roof);
  }

  if (kind === 'delivery') {
    const cargo = new THREE.Mesh(
      track(new THREE.BoxGeometry(2.35, d.wid * 0.94, 1.35)),
      trackMat(new THREE.MeshStandardMaterial({ color: '#FAF9F5', roughness: 0.6 }))
    );
    cargo.position.set(-0.95, 0, d.bodyH + 0.65 + 0.24);
    root.add(cargo);
  }

  // Right-hand drive for LHT countries (driver sits on -Y interior side), Left-hand drive for RHT (+Y)
  const driverSignY = drivingSide === 'right' ? +1 : -1;
  const driverX = kind === 'bus' ? d.len * 0.36 : d.cabOffset + (kind === 'delivery' ? 0.05 : 0.18);
  const driverY = isTwoWheel ? 0 : kind === 'bus' ? driverSignY * 0.55 : driverSignY * d.wid * 0.2;
  const seatZ = d.bodyH + (isTwoWheel ? 0.22 : 0.16);

  const driverGroup = new THREE.Group();
  driverGroup.name = 'humanoid_driver';
  driverGroup.position.set(driverX, driverY, seatZ);

  if (!isTwoWheel) {
    const dash = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.32, d.wid * 0.72, 0.22)),
      interiorMat
    );
    dash.position.set(0.45, -driverY * 0.6, 0.24);
    driverGroup.add(dash);

    const seatBack = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.12, 0.4, 0.5)),
      interiorMat
    );
    seatBack.position.set(-0.22, 0, 0.26);
    driverGroup.add(seatBack);
  }

  const torso = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.25, 0.35, 0.44)),
    driverShirtMat
  );
  torso.position.set(-0.04, 0, 0.28);
  torso.rotation.y = 0.12;
  driverGroup.add(torso);

  const driverHead = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.15, 10, 8)),
    isTwoWheel
      ? trackMat(new THREE.MeshStandardMaterial({ color: '#263531', roughness: 0.35 }))
      : skinMat
  );
  driverHead.position.set(0.02, 0, 0.63);
  driverGroup.add(driverHead);

  const armGeo = track(new THREE.BoxGeometry(0.36, 0.1, 0.1));
  const leftArm = new THREE.Mesh(armGeo, driverShirtMat);
  leftArm.position.set(0.16, 0.18, 0.4);
  leftArm.rotation.z = -0.18;
  driverGroup.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, driverShirtMat);
  rightArm.position.set(0.16, -0.18, 0.4);
  rightArm.rotation.z = 0.18;
  driverGroup.add(rightArm);

  const wheelCtrl = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.16, 0.03, 6, 12)),
    interiorMat
  );
  wheelCtrl.rotation.y = Math.PI / 2 - 0.35;
  wheelCtrl.position.set(0.32, 0, 0.4);
  driverGroup.add(wheelCtrl);

  cabinGroup.add(driverGroup);
  root.add(cabinGroup);

  return { root, cabinGroup, driverHead, sharedGeos, sharedMats };
}

/**
 * MapLibre GL JS CustomLayerInterface rendering realistic 3D GLTF/procedural
 * traffic vehicles with seated visible generic 3D humanoid drivers following
 * mapped OSM road centerlines with country-aware driving-side lane offsets.
 */
export class ThreeCityVehiclesLayer implements maplibregl.CustomLayerInterface {
  readonly id = 'cityshield-threejs-vehicles';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map: maplibregl.Map | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private vehicleWorldGroup = new THREE.Group();

  private compiledRoads: CompiledRoadPath[] = [];
  private vehicles: SimVehicleAgent[] = [];
  private drivingSide: DrivingSide = 'left';
  private pooledGeometries: THREE.BufferGeometry[] = [];
  private pooledMaterials: THREE.Material[] = [];

  private anchorMerc = maplibregl.MercatorCoordinate.fromLngLat([77.5946, 12.9716], 0);
  private metersPerMerc = 1;

  private enabled = true;
  private densityMode: TrafficDensityMode = 'balanced';
  private paused = false;
  private lastFrameMs = 0;

  private visibilityHandler: (() => void) | null = null;
  private contextLostHandler: ((e: Event) => void) | null = null;
  private contextRestoredHandler: (() => void) | null = null;

  constructor(options?: {
    enabled?: boolean;
    densityMode?: TrafficDensityMode;
  }) {
    this.enabled = options?.enabled ?? true;
    this.densityMode = options?.densityMode ?? 'balanced';

    const ambient = new THREE.AmbientLight(0xffffff, 1.45);
    const sun = new THREE.DirectionalLight(0xfff9eb, 1.15);
    sun.position.set(0.6, -0.5, 1.2);
    this.scene.add(ambient, sun, this.vehicleWorldGroup);

    assetModelCatalog.preloadList(Object.values(VEHICLE_MODEL_FILES), () => {
      if (this.map && this.compiledRoads.length > 0) {
        this.rebuildVehicles();
      }
    });
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext): void {
    this.map = map;
    const canvas = map.getCanvas();
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.lastFrameMs = performance.now();

    this.visibilityHandler = () => {
      this.paused = typeof document !== 'undefined' && document.hidden;
      this.lastFrameMs = performance.now();
    };
    this.contextLostHandler = (e: Event) => {
      e.preventDefault?.();
      this.paused = true;
    };
    this.contextRestoredHandler = () => {
      this.paused = false;
      this.lastFrameMs = performance.now();
      this.rebuildVehicles();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    canvas.addEventListener('webglcontextlost', this.contextLostHandler);
    canvas.addEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.rebuildVehicles();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.vehicleWorldGroup.visible = enabled;
    this.map?.triggerRepaint();
  }

  setDensityMode(mode: TrafficDensityMode): void {
    if (this.densityMode === mode) return;
    this.densityMode = mode;
    this.rebuildVehicles();
  }

  setNetworkData(
    centerLon: number,
    centerLat: number,
    roads: SimulationRoadLine[],
    country?: string | null
  ): void {
    this.anchorMerc = maplibregl.MercatorCoordinate.fromLngLat([centerLon, centerLat], 0);
    this.metersPerMerc = 1 / Math.max(1e-10, this.anchorMerc.meterInMercatorCoordinateUnits());
    this.drivingSide = inferDrivingSide(country);

    this.compiledRoads = [];
    for (const road of roads) {
      // Never route simulated vehicles through confirmed road closures
      if (road.road_closure) continue;

      const ptsSource =
        road.oneway && road.reverse_oneway
          ? [...road.coordinates].reverse()
          : road.coordinates;
      if (ptsSource.length < 2) continue;
      const pts: ProjectedRoadPoint[] = [];
      let accum = 0;
      for (let i = 0; i < ptsSource.length; i++) {
        const [lon, lat] = ptsSource[i];
        const merc = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
        if (i > 0) {
          const prev = pts[i - 1];
          const dxM = (merc.x - prev.mercX) * this.metersPerMerc;
          const dyM = -(merc.y - prev.mercY) * this.metersPerMerc;
          accum += Math.hypot(dxM, dyM);
        }
        pts.push({ lon, lat, mercX: merc.x, mercY: merc.y, cumMeters: accum });
      }
      if (accum >= 30) {
        this.compiledRoads.push({
          road,
          points: pts,
          totalMeters: accum,
        });
      }
    }

    this.rebuildVehicles();
  }

  findVehicleNearCoordinate(
    lon: number,
    lat: number,
    maxDistanceMeters = 28
  ): SimulatedVehicleInfo | null {
    if (!this.enabled || this.vehicles.length === 0) return null;
    const mPerLat = 111_132.0;
    const mPerLon = 111_320.0 * Math.cos((lat * Math.PI) / 180);

    let best: { dist: number; agent: SimVehicleAgent } | null = null;
    for (const agent of this.vehicles) {
      const path = this.compiledRoads[agent.roadIndex];
      if (!path) continue;
      const sample = this.sampleAgentPosition(agent, path);
      if (!sample) continue;
      const dMeters = Math.hypot((sample.lon - lon) * mPerLon, (sample.lat - lat) * mPerLat);
      if (dMeters <= maxDistanceMeters && (!best || dMeters < best.dist)) {
        best = { dist: dMeters, agent };
      }
    }
    if (!best) return null;
    const path = this.compiledRoads[best.agent.roadIndex];
    return {
      id: best.agent.id,
      kind: best.agent.kind,
      roadName: path?.road.name || 'Mapped City Road',
      speedKmh: Math.round(best.agent.currentSpeedMps * 3.6),
      drivingSide: this.drivingSide,
      isSpecialEasterEgg: best.agent.isEasterEgg,
      easterEggId: best.agent.easterEggId,
    };
  }

  private clearMeshes(): void {
    while (this.vehicleWorldGroup.children.length > 0) {
      this.vehicleWorldGroup.remove(this.vehicleWorldGroup.children[0]);
    }
    for (const g of this.pooledGeometries) g.dispose();
    for (const m of this.pooledMaterials) m.dispose();
    this.pooledGeometries = [];
    this.pooledMaterials = [];
    this.vehicles = [];
  }

  private rebuildVehicles(): void {
    this.clearMeshes();
    if (this.compiledRoads.length === 0) {
      this.map?.triggerRepaint();
      return;
    }

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const targetCount =
      this.densityMode === 'low'
        ? isMobile
          ? 12
          : 22
        : this.densityMode === 'rich'
          ? isMobile
            ? 24
            : 54
          : isMobile
            ? 18
            : 36;

    for (let i = 0; i < targetCount; i++) {
      const roadIdx = i % this.compiledRoads.length;
      const compiled = this.compiledRoads[roadIdx];
      const reverseDirection = !compiled.road.oneway && i % 2 === 1;
      const isEasterEggVan = i === 0;
      const isEasterEggOwl = i === Math.min(7, targetCount - 1) && targetCount > 4;
      const kind: SimVehicleKind = isEasterEggVan
        ? 'van'
        : isEasterEggOwl
          ? 'two_wheeler'
          : VEHICLE_KINDS[i % VEHICLE_KINDS.length];

      const glbTemplate = assetModelCatalog.getCachedGroupClone(VEHICLE_MODEL_FILES[kind]);
      let root: THREE.Group;
      let cabinNode: THREE.Object3D;
      let driverNode: THREE.Object3D;

      if (glbTemplate && !isEasterEggVan && !isEasterEggOwl) {
        root = glbTemplate;
        cabinNode =
          glbTemplate.getObjectByName('glass_windshield') ??
          glbTemplate.getObjectByName('humanoid_driver') ??
          glbTemplate;
        driverNode = glbTemplate.getObjectByName('humanoid_driver') ?? glbTemplate;
      } else {
        const built = buildProceduralVehicleFallback(
          kind,
          VEHICLE_COLORS[i % VEHICLE_COLORS.length],
          isEasterEggVan || isEasterEggOwl,
          this.drivingSide
        );
        this.pooledGeometries.push(...built.sharedGeos);
        this.pooledMaterials.push(...built.sharedMats);
        root = built.root;
        cabinNode = built.cabinGroup;
        driverNode = built.driverHead;
      }

      const baseKmh =
        compiled.road.highway === 'primary' || compiled.road.highway === 'trunk'
          ? 36
          : compiled.road.highway === 'secondary'
            ? 30
            : 22;
      const laneOffsetMeters = compiled.road.oneway
        ? i % 2 === 0
          ? 1.15
          : 0.2
        : 1.95;

      this.vehicleWorldGroup.add(root);
      this.vehicles.push({
        id: isEasterEggVan
          ? 'egg-coffee-trail'
          : isEasterEggOwl
            ? 'egg-night-owl'
            : `sim-veh-${i + 1}`,
        kind,
        roadIndex: roadIdx,
        reverseDirection,
        distanceMeters:
          ((i * 73) % Math.max(40, Math.floor(compiled.totalMeters))) + 1,
        baseSpeedMps: (baseKmh / 3.6) * compiled.road.speed_factor,
        currentSpeedMps: (baseKmh / 3.6) * compiled.road.speed_factor,
        laneOffsetMeters,
        isEasterEgg: isEasterEggVan || isEasterEggOwl,
        easterEggId: isEasterEggVan
          ? 'egg-coffee-trail'
          : isEasterEggOwl
            ? 'egg-night-owl'
            : undefined,
        mesh: root,
        driverNode,
        cabinNode,
      });
    }

    this.vehicleWorldGroup.visible = this.enabled;
    this.map?.triggerRepaint();
  }

  private sampleAgentPosition(
    agent: SimVehicleAgent,
    compiled: CompiledRoadPath
  ): { lon: number; lat: number; bearingRad: number } | null {
    const pts = compiled.points;
    if (pts.length < 2) return null;

    const targetDist = agent.reverseDirection
      ? Math.max(0, compiled.totalMeters - agent.distanceMeters)
      : agent.distanceMeters;

    let segIdx = 0;
    while (segIdx < pts.length - 2 && pts[segIdx + 1].cumMeters < targetDist) {
      segIdx++;
    }

    const a = pts[segIdx];
    const b = pts[segIdx + 1];
    const segMeters = Math.max(0.1, b.cumMeters - a.cumMeters);
    const fracForward = Math.max(0, Math.min(1, (targetDist - a.cumMeters) / segMeters));

    if (agent.reverseDirection) {
      return computeLanePoint(
        b.lon,
        b.lat,
        a.lon,
        a.lat,
        1 - fracForward,
        agent.laneOffsetMeters,
        this.drivingSide
      );
    }
    return computeLanePoint(
      a.lon,
      a.lat,
      b.lon,
      b.lat,
      fracForward,
      agent.laneOffsetMeters,
      this.drivingSide
    );
  }

  render(
    _gl: WebGL2RenderingContext,
    options: maplibregl.CustomRenderMethodInput
  ): void {
    if (!this.renderer || !this.map) return;

    const nowMs = performance.now();
    const dtSec = Math.min(0.08, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const zoom = this.map.getZoom();
    const showVehiclesNow = this.enabled && zoom >= 12.8 && this.compiledRoads.length > 0;
    const showDriverCabins = zoom >= 15.0;

    this.vehicleWorldGroup.visible = showVehiclesNow;
    if (!showVehiclesNow) return;

    if (!this.paused) {
      for (const agent of this.vehicles) {
        const compiled = this.compiledRoads[agent.roadIndex];
        if (!compiled) continue;

        let leadTooClose = false;
        for (const other of this.vehicles) {
          if (
            other === agent ||
            other.roadIndex !== agent.roadIndex ||
            other.reverseDirection !== agent.reverseDirection
          ) {
            continue;
          }
          const delta =
            (other.distanceMeters - agent.distanceMeters + compiled.totalMeters) %
            compiled.totalMeters;
          if (delta > 1 && delta < 11) {
            leadTooClose = true;
            break;
          }
        }

        const targetSpeed = leadTooClose ? agent.baseSpeedMps * 0.25 : agent.baseSpeedMps;
        agent.currentSpeedMps += (targetSpeed - agent.currentSpeedMps) * Math.min(1, dtSec * 4.0);
        agent.distanceMeters =
          (agent.distanceMeters + agent.currentSpeedMps * dtSec) % compiled.totalMeters;

        const pos = this.sampleAgentPosition(agent, compiled);
        if (!pos) continue;

        const merc = maplibregl.MercatorCoordinate.fromLngLat([pos.lon, pos.lat], 0);
        const localX = (merc.x - this.anchorMerc.x) * this.metersPerMerc;
        const localY = -(merc.y - this.anchorMerc.y) * this.metersPerMerc;

        agent.mesh.position.set(localX, localY, 0);
        agent.mesh.rotation.z = pos.bearingRad;
        agent.cabinNode.visible = showDriverCabins;
        if (showDriverCabins && agent.driverNode !== agent.mesh) {
          agent.driverNode.rotation.z = Math.sin(nowMs * 0.0018 + agent.roadIndex) * 0.12;
        }
      }
    }

    const mPerUnit = this.anchorMerc.meterInMercatorCoordinateUnits();
    const projMatrix = new THREE.Matrix4().fromArray(
      Array.from(options.modelViewProjectionMatrix)
    );
    const localToWorld = new THREE.Matrix4()
      .makeTranslation(this.anchorMerc.x, this.anchorMerc.y, 0)
      .scale(new THREE.Vector3(mPerUnit, -mPerUnit, mPerUnit));

    this.camera.projectionMatrix = projMatrix.multiply(localToWorld);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);

    if (!this.paused) {
      this.map.triggerRepaint();
    }
  }

  onRemove(): void {
    const canvas = this.map?.getCanvas();
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    if (canvas && this.contextLostHandler) {
      canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
    }
    if (canvas && this.contextRestoredHandler) {
      canvas.removeEventListener('webglcontextrestored', this.contextRestoredHandler);
    }
    this.clearMeshes();
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }
}
