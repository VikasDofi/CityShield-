import {
  Box,
  Compass,
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';

interface MapControlsProps {
  is3D: boolean;
  showBuildings: boolean;
  showLabels: boolean;
  layerPanelOpen?: boolean;
  onToggleLayerPanel?: () => void;
  isFullscreen: boolean;
  bearing: number;
  pitch: number;
  onToggle3D: () => void;
  onToggleBuildings: () => void;
  onToggleLabels: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetNorth: () => void;
  onResetCamera: () => void;
  onFocusSelected: () => void;
  onToggleFullscreen: () => void;
  disabled?: boolean;
}

/**
 * Keyboard-accessible architectural controls for the MapLibre 3D city view
 * in the Verdant Atelier palette.
 */
export function MapControls({
  is3D,
  showBuildings,
  showLabels,
  layerPanelOpen = false,
  onToggleLayerPanel,
  isFullscreen,
  bearing,
  pitch,
  onToggle3D,
  onToggleBuildings,
  onToggleLabels,
  onZoomIn,
  onZoomOut,
  onResetNorth,
  onResetCamera,
  onFocusSelected,
  onToggleFullscreen,
  disabled = false,
}: MapControlsProps) {
  return (
    <div className="flex flex-col items-end gap-2">
      {/* Camera Mode & Quick Layer Selector Pill */}
      <GlassPanel padding="sm" className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggle3D}
          disabled={disabled}
          aria-pressed={is3D}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
            is3D
              ? 'bg-[#183A34] text-[#C9EA58]'
              : 'bg-[#FFFFFF] text-[#263531] hover:bg-[#EAEFE9]'
          }`}
          title="Switch between 3D pitched perspective and 2D plan view"
        >
          <Box className="h-3.5 w-3.5" />
          <span>{is3D ? '3D View' : '2D Plan'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleBuildings}
          disabled={disabled || !is3D}
          aria-pressed={showBuildings}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition disabled:opacity-45 ${
            showBuildings && is3D
              ? 'border-[#16806A]/40 bg-[#EAEFE9] text-[#183A34]'
              : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D]'
          }`}
          title="Show or hide 3D building geometry"
        >
          <Layers className="h-3 w-3" />
          <span className="hidden sm:inline">Buildings</span>
        </button>

        <button
          type="button"
          onClick={onToggleLabels}
          disabled={disabled}
          aria-pressed={showLabels}
          className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition disabled:opacity-45 ${
            showLabels
              ? 'border-[#16806A]/40 bg-[#EAEFE9] text-[#183A34]'
              : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#52645D]'
          }`}
          title="Toggle street and place labels"
        >
          Labels
        </button>

        {onToggleLayerPanel && (
          <button
            type="button"
            onClick={onToggleLayerPanel}
            disabled={disabled}
            aria-pressed={layerPanelOpen}
            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-45 ${
              layerPanelOpen
                ? 'border-[#183A34] bg-[#C9EA58] text-[#183A34]'
                : 'border-[#DFE8DF] bg-[#FFFFFF] text-[#263531] hover:bg-[#EAEFE9]'
            }`}
            title="Toggle interactive map overlay and traffic controls"
          >
            Layers & Traffic
          </button>
        )}
      </GlassPanel>

      {/* Zoom, Compass, Location Focus, Reset & Fullscreen Stack */}
      <GlassPanel
        padding="none"
        className="flex flex-col divide-y divide-[#DFE8DF] overflow-hidden rounded-xl"
      >
        <button
          type="button"
          onClick={onZoomIn}
          disabled={disabled}
          aria-label="Zoom in map"
          title="Zoom in"
          className="flex h-8 w-8 items-center justify-center bg-[#FAF9F5]/95 text-[#263531] transition hover:bg-[#EAEFE9] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          disabled={disabled}
          aria-label="Zoom out map"
          title="Zoom out"
          className="flex h-8 w-8 items-center justify-center bg-[#FAF9F5]/95 text-[#263531] transition hover:bg-[#EAEFE9] disabled:opacity-50"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onResetNorth}
          disabled={disabled}
          aria-label="Align compass north"
          title={`Bearing ${Math.round(bearing)}°, Pitch ${Math.round(pitch)}° — Align North`}
          className="flex h-8 w-8 items-center justify-center bg-[#FAF9F5]/95 text-[#16806A] transition hover:bg-[#EAEFE9] disabled:opacity-50"
        >
          <Compass
            className="h-3.5 w-3.5 transition-transform duration-200"
            style={{ transform: `rotate(${-bearing}deg)` }}
          />
        </button>
        <button
          type="button"
          onClick={onFocusSelected}
          disabled={disabled}
          aria-label="Return to selected location"
          title="Return to selected city"
          className="flex h-8 w-8 items-center justify-center bg-[#FAF9F5]/95 text-[#263531] transition hover:bg-[#EAEFE9] disabled:opacity-50"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onResetCamera}
          disabled={disabled}
          aria-label="Reset 3D camera"
          title="Reset camera angle"
          className="flex h-8 w-8 items-center justify-center bg-[#FAF9F5]/95 text-[#263531] transition hover:bg-[#EAEFE9] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen map' : 'Fullscreen map'}
          title={isFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen'}
          className="flex h-8 w-8 items-center justify-center bg-[#FAF9F5]/95 text-[#263531] transition hover:bg-[#EAEFE9]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </GlassPanel>
    </div>
  );
}
