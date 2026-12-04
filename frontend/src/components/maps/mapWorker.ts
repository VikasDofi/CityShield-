import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

let workerConfigured = false;

/**
 * Configures MapLibre GL JS to load its Web Worker via Vite's explicit ?worker&url asset
 * instead of relative node_modules/.vite/deps paths that fail under Vite pre-bundling.
 */
export function ensureMapLibreWorker(): void {
  if (workerConfigured) return;
  if (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof maplibregl.setWorkerUrl === 'function'
  ) {
    maplibregl.setWorkerUrl(workerUrl);
    workerConfigured = true;
  }
}
