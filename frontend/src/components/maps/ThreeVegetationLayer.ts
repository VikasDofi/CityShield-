import * as maplibregl from 'maplibre-gl';
import * as THREE from 'three';
import { assetModelCatalog, type MeshPartTemplate } from '@/components/maps/AssetModelCatalog';
import type {
  MappedGreenPolygon,
  MappedTreePoint,
  MappedWaterPolygon,
  SimulationRoadLine,
} from '@/types/environment';

export type VegetationAssetKind =
  | 'tree_small'
  | 'tree_medium'
  | 'tree_large'
  | 'tree_palm'
  | 'bush'
  | 'shrub_cluster'
  | 'forest_canopy'
  | 'grass_patch';

const VEGETATION_MODEL_FILES: Record<VegetationAssetKind, string> = {
  tree_small: 'tree_small.glb',
  tree_medium: 'tree_medium.glb',
  tree_large: 'tree_large.glb',
  tree_palm: 'tree_palm.glb',
  bush: 'bush.glb',
  shrub_cluster: 'shrub_cluster.glb',
  forest_canopy: 'forest_canopy.glb',
  grass_patch: 'grass_patch.glb',
};

export interface PlacedVegetationInstance {
  kind: VegetationAssetKind;
  longitude: number;
  latitude: number;
  scale: number;
  rotationZ: number;
  isMappedOsmTree: boolean;
  osmId?: string;
}

/** Deterministic seeded PRNG (`mulberry32`) for reproducible non-grid botanical clusters. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Ray-casting point-in-polygon check for geo coordinates `[lon, lat]`. */
export function pointInGeoPolygon(
  lon: number,
  lat: number,
  ring: Array<[number, number]>
): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Minimum planar distance in meters from `(lon, lat)` to a polyline of `[lon, lat]`. */
export function minDistanceMetersToPolyline(
  lon: number,
  lat: number,
  coords: Array<[number, number]>
): number {
  if (coords.length < 2) return Infinity;
  const mPerLat = 111_132.0;
  const mPerLon = 111_320.0 * Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const px = lon * mPerLon;
  const py = lat * mPerLat;
  let best = Infinity;

  for (let i = 0; i < coords.length - 1; i++) {
    const ax = coords[i][0] * mPerLon;
    const ay = coords[i][1] * mPerLat;
    const bx = coords[i + 1][0] * mPerLon;
    const by = coords[i + 1][1] * mPerLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq <= 1e-6
        ? 0
        : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < best) best = d;
  }
  return best;
}

/**
 * Generates reproducible seeded botanical instances from:
 * 1) Real mapped OSM individual tree coordinates (`natural=tree`)
 * 2) Illustrative multi-species natural clusters strictly inside mapped green polygons,
 *    collision-checked against roads, water polygons, and optional building rings.
 */
export function buildSeededVegetationPlacements(params: {
  greenAreas: MappedGreenPolygon[];
  individualTrees?: MappedTreePoint[];
  waterAreas?: MappedWaterPolygon[];
  roads?: SimulationRoadLine[];
  buildingPolygons?: Array<Array<[number, number]>>;
  maxIllustrativeCount?: number;
}): PlacedVegetationInstance[] {
  const {
    greenAreas,
    individualTrees = [],
    waterAreas = [],
    roads = [],
    buildingPolygons = [],
    maxIllustrativeCount = 190,
  } = params;

  const placements: PlacedVegetationInstance[] = [];

  // 1. Real surveyed / mapped individual OSM trees retain exact coordinates & source ID
  for (const t of individualTrees) {
    const speciesLower = (t.species || '').toLowerCase();
    const isPalm = speciesLower.includes('palm') || speciesLower.includes('cocos');
    const kind: VegetationAssetKind = isPalm
      ? 'tree_palm'
      : typeof t.height_m === 'number' && t.height_m >= 10
        ? 'tree_large'
        : typeof t.height_m === 'number' && t.height_m <= 4
          ? 'tree_small'
          : 'tree_medium';
    const scale =
      typeof t.height_m === 'number' && t.height_m > 0
        ? Math.max(0.55, Math.min(2.2, t.height_m / 6.5))
        : 1.0;

    placements.push({
      kind,
      longitude: t.longitude,
      latitude: t.latitude,
      scale,
      rotationZ: (hashString(t.osm_id) % 360) * (Math.PI / 180),
      isMappedOsmTree: true,
      osmId: t.osm_id,
    });
  }

  // 2. Illustrative seeded non-grid organic clusters inside mapped parks/woods
  let illustrativeCount = 0;
  for (const poly of greenAreas) {
    if (illustrativeCount >= maxIllustrativeCount) break;
    const ring = poly.coordinates;
    if (ring.length < 3) continue;

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of ring) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    const spanMeters =
      Math.hypot(
        (maxLon - minLon) * 111_320 * Math.cos((minLat * Math.PI) / 180),
        (maxLat - minLat) * 111_132
      ) || 50;
    const targetCandidates = Math.min(26, Math.max(6, Math.round(spanMeters / 16)));
    const rng = mulberry32(hashString(poly.green_id));
    const isForest =
      poly.green_kind === 'forest' || poly.green_kind === 'wood';
    const isTropical = Math.abs(minLat) <= 34;

    const pool: VegetationAssetKind[] = isForest
      ? ['forest_canopy', 'tree_large', 'tree_medium', 'shrub_cluster', 'bush']
      : isTropical
        ? ['tree_medium', 'tree_large', 'tree_small', 'tree_palm', 'bush', 'shrub_cluster', 'grass_patch']
        : ['tree_medium', 'tree_large', 'tree_small', 'bush', 'shrub_cluster', 'grass_patch'];

    for (let attempt = 0; attempt < targetCandidates * 3 && illustrativeCount < maxIllustrativeCount; attempt++) {
      // Cluster jitter around seeded anchor points inside bbox
      const lon = minLon + rng() * (maxLon - minLon);
      const lat = minLat + rng() * (maxLat - minLat);

      if (!pointInGeoPolygon(lon, lat, ring)) continue;
      if (waterAreas.some((w) => pointInGeoPolygon(lon, lat, w.coordinates))) continue;
      if (buildingPolygons.some((b) => pointInGeoPolygon(lon, lat, b))) continue;
      if (roads.some((r) => minDistanceMetersToPolyline(lon, lat, r.coordinates) < 7.5)) {
        continue;
      }

      const kind = pool[Math.floor(rng() * pool.length)];
      placements.push({
        kind,
        longitude: lon,
        latitude: lat,
        scale: 0.72 + rng() * 0.75,
        rotationZ: rng() * Math.PI * 2,
        isMappedOsmTree: false,
      });
      illustrativeCount++;
    }
  }

  return placements;
}

function buildFallbackVegetationParts(kind: VegetationAssetKind): MeshPartTemplate[] {
  const barkMat = new THREE.MeshStandardMaterial({ color: '#6E5544', roughness: 0.9 });
  const leafHex =
    kind === 'grass_patch'
      ? '#5FA360'
      : kind === 'tree_medium' || kind === 'forest_canopy'
        ? '#1F6D56'
        : '#2D8A6B';
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.84 });

  if (kind === 'bush' || kind === 'shrub_cluster' || kind === 'grass_patch') {
    const g = new THREE.DodecahedronGeometry(kind === 'grass_patch' ? 1.2 : 0.95, 0);
    g.translate(0, 0, kind === 'grass_patch' ? 0.25 : 0.65);
    return [{ geometry: g, material: leafMat }];
  }

  const h = kind === 'tree_large' || kind === 'forest_canopy' ? 4.0 : kind === 'tree_palm' ? 5.0 : 2.6;
  const trunk = new THREE.CylinderGeometry(0.28, 0.44, h, 6);
  trunk.rotateX(Math.PI / 2);
  trunk.translate(0, 0, h * 0.5);

  const crown = new THREE.DodecahedronGeometry(
    kind === 'forest_canopy' ? 4.2 : kind === 'tree_large' ? 3.4 : 2.3,
    0
  );
  crown.translate(0, 0, h + 1.5);
  return [
    { geometry: trunk, material: barkMat },
    { geometry: crown, material: leafMat },
  ];
}

/**
 * Dedicated MapLibre CustomLayerInterface rendering 3D Nature & Vegetation via
 * Three.js InstancedMesh backed by locally bundled CC0 .glb botanical assets.
 */
export class ThreeVegetationLayer implements maplibregl.CustomLayerInterface {
  readonly id = 'cityshield-threejs-vegetation';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map: maplibregl.Map | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private canopyGroup = new THREE.Group();
  private detailGroup = new THREE.Group();

  private anchorMerc = maplibregl.MercatorCoordinate.fromLngLat([77.5946, 12.9716], 0);
  private metersPerMerc = 1;

  private showTrees = true;
  private placements: PlacedVegetationInstance[] = [];
  private disposableParts: MeshPartTemplate[] = [];
  private fallbackPartsCache = new Map<VegetationAssetKind, MeshPartTemplate[]>();

  private contextLostHandler: ((e: Event) => void) | null = null;
  private contextRestoredHandler: (() => void) | null = null;

  constructor(options?: { showTrees?: boolean }) {
    this.showTrees = options?.showTrees ?? true;
    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    const sun = new THREE.DirectionalLight(0xfff9eb, 1.05);
    sun.position.set(0.5, -0.4, 1.3);
    this.scene.add(ambient, sun, this.canopyGroup, this.detailGroup);

    assetModelCatalog.preloadList(Object.values(VEGETATION_MODEL_FILES), () => {
      if (this.map) {
        this.rebuildInstancedMeshes();
      }
    });
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext): void {
    this.map = map;
    const canvas = map.getCanvas();
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
    this.renderer.autoClear = false;

    this.contextLostHandler = (e: Event) => {
      e.preventDefault?.();
    };
    this.contextRestoredHandler = () => {
      this.rebuildInstancedMeshes();
    };
    canvas.addEventListener('webglcontextlost', this.contextLostHandler);
    canvas.addEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.rebuildInstancedMeshes();
  }

  setShowTrees(show: boolean): void {
    this.showTrees = show;
    this.canopyGroup.visible = show;
    this.detailGroup.visible = show;
    this.map?.triggerRepaint();
  }

  setVegetationData(params: {
    centerLon: number;
    centerLat: number;
    greenAreas: MappedGreenPolygon[];
    individualTrees?: MappedTreePoint[];
    waterAreas?: MappedWaterPolygon[];
    roads?: SimulationRoadLine[];
  }): void {
    this.anchorMerc = maplibregl.MercatorCoordinate.fromLngLat(
      [params.centerLon, params.centerLat],
      0
    );
    this.metersPerMerc =
      1 / Math.max(1e-10, this.anchorMerc.meterInMercatorCoordinateUnits());

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    this.placements = buildSeededVegetationPlacements({
      greenAreas: params.greenAreas,
      individualTrees: params.individualTrees,
      waterAreas: params.waterAreas,
      roads: params.roads,
      maxIllustrativeCount: isMobile ? 95 : 210,
    });
    this.rebuildInstancedMeshes();
  }

  private clearInstancedGroups(): void {
    while (this.canopyGroup.children.length > 0) {
      const child = this.canopyGroup.children[0] as THREE.InstancedMesh;
      child.dispose?.();
      this.canopyGroup.remove(child);
    }
    while (this.detailGroup.children.length > 0) {
      const child = this.detailGroup.children[0] as THREE.InstancedMesh;
      child.dispose?.();
      this.detailGroup.remove(child);
    }
  }

  private rebuildInstancedMeshes(): void {
    this.clearInstancedGroups();
    if (this.placements.length === 0) {
      this.map?.triggerRepaint();
      return;
    }

    const grouped = new Map<VegetationAssetKind, PlacedVegetationInstance[]>();
    for (const item of this.placements) {
      const list = grouped.get(item.kind) ?? [];
      list.push(item);
      grouped.set(item.kind, list);
    }

    const dummy = new THREE.Object3D();

    for (const [kind, items] of grouped.entries()) {
      const modelFile = VEGETATION_MODEL_FILES[kind];
      let parts = assetModelCatalog.getInstancedParts(modelFile);
      if (!parts || parts.length === 0) {
        let fb = this.fallbackPartsCache.get(kind);
        if (!fb) {
          fb = buildFallbackVegetationParts(kind);
          this.fallbackPartsCache.set(kind, fb);
          this.disposableParts.push(...fb);
        }
        parts = fb;
      }

      const targetGroup =
        kind === 'forest_canopy' || kind === 'tree_large' || kind === 'tree_medium'
          ? this.canopyGroup
          : this.detailGroup;

      for (const part of parts) {
        const instanced = new THREE.InstancedMesh(
          part.geometry,
          part.material,
          items.length
        );
        items.forEach((p, idx) => {
          const merc = maplibregl.MercatorCoordinate.fromLngLat(
            [p.longitude, p.latitude],
            0
          );
          const localX = (merc.x - this.anchorMerc.x) * this.metersPerMerc;
          const localY = -(merc.y - this.anchorMerc.y) * this.metersPerMerc;
          dummy.position.set(localX, localY, 0);
          dummy.rotation.set(0, 0, p.rotationZ);
          dummy.scale.set(p.scale, p.scale, p.scale);
          dummy.updateMatrix();
          instanced.setMatrixAt(idx, dummy.matrix);
        });
        instanced.instanceMatrix.needsUpdate = true;
        targetGroup.add(instanced);
      }
    }

    this.map?.triggerRepaint();
  }

  render(
    _gl: WebGL2RenderingContext,
    options: maplibregl.CustomRenderMethodInput
  ): void {
    if (!this.renderer || !this.map || !this.showTrees) return;

    const zoom = this.map.getZoom();
    // Zoom-based LOD: polygon fill at wide zoom; grouped canopy >= 12.6; close shrubs/grass >= 14.3
    const showCanopy = zoom >= 12.6 && this.canopyGroup.children.length > 0;
    const showDetail = zoom >= 14.3 && this.detailGroup.children.length > 0;

    this.canopyGroup.visible = showCanopy;
    this.detailGroup.visible = showDetail;
    if (!showCanopy && !showDetail) return;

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
  }

  onRemove(): void {
    const canvas = this.map?.getCanvas();
    if (canvas && this.contextLostHandler) {
      canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
    }
    if (canvas && this.contextRestoredHandler) {
      canvas.removeEventListener('webglcontextrestored', this.contextRestoredHandler);
    }
    this.clearInstancedGroups();
    for (const p of this.disposableParts) {
      p.geometry.dispose();
      p.material.dispose();
    }
    this.disposableParts = [];
    this.fallbackPartsCache.clear();
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }
}
