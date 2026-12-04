import {
  AlertTriangle,
  Building2,
  Bus,
  Car,
  Compass,
  Gem,
  Leaf,
  MapPin,
  Navigation,
  Route,
  Sparkles,
  Tag,
  Trees,
  X,
} from 'lucide-react';
import { GlassPanel } from '@/components/common/GlassPanel';

interface MapLayerControlPanelProps {
  open: boolean;
  onClose: () => void;
  showBuildings: boolean;
  onToggleBuildings: () => void;
  showTrafficFlow: boolean;
  onToggleTrafficFlow: () => void;
  showTrafficIncidents: boolean;
  onToggleTrafficIncidents: () => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  showCityMarker: boolean;
  onToggleCityMarker: () => void;
  showSelectionPins: boolean;
  onToggleSelectionPins: () => void;
  trafficConfigured: boolean;
  showRoutes?: boolean;
  onToggleRoutes?: () => void;
  showPlaces?: boolean;
  onTogglePlaces?: () => void;
  showPopularDestinations?: boolean;
  onTogglePopularDestinations?: () => void;
  showHiddenGems?: boolean;
  onToggleHiddenGems?: () => void;
  showVegetation?: boolean;
  onToggleVegetation?: () => void;
  showGreeneryPolygons?: boolean;
  onToggleGreeneryPolygons?: () => void;
  showSimulatedVehicles?: boolean;
  onToggleSimulatedVehicles?: () => void;
  showLiveTransit?: boolean;
  onToggleLiveTransit?: () => void;
  liveTransitAvailable?: boolean;
  showEasterEggs?: boolean;
  onToggleEasterEggs?: () => void;
}

/**
 * Interactive 13-layer controller covering 3D Buildings, 3D Trees, Forests & Greenery,
 * Simulated 3D Vehicles & Seated Drivers, Live Public Transit, Live Traffic Flow & Incidents,
 * Places & Attractions, Popular vs Hidden Gems modes, Routes, Labels, and Easter Eggs.
 */
export function MapLayerControlPanel({
  open,
  onClose,
  showBuildings,
  onToggleBuildings,
  showTrafficFlow,
  onToggleTrafficFlow,
  showTrafficIncidents,
  onToggleTrafficIncidents,
  showLabels,
  onToggleLabels,
  showCityMarker,
  onToggleCityMarker,
  showSelectionPins,
  onToggleSelectionPins,
  trafficConfigured,
  showRoutes,
  onToggleRoutes,
  showPlaces,
  onTogglePlaces,
  showPopularDestinations,
  onTogglePopularDestinations,
  showHiddenGems,
  onToggleHiddenGems,
  showVegetation,
  onToggleVegetation,
  showGreeneryPolygons,
  onToggleGreeneryPolygons,
  showSimulatedVehicles,
  onToggleSimulatedVehicles,
  showLiveTransit,
  onToggleLiveTransit,
  liveTransitAvailable = false,
  showEasterEggs,
  onToggleEasterEggs,
}: MapLayerControlPanelProps) {
  if (!open) return null;

  return (
    <GlassPanel
      padding="md"
      className="max-h-[470px] w-72 overflow-y-auto border-[#DFE8DF] bg-[#FAF9F5]/96 shadow-[0_18px_36px_-18px_rgba(24,58,52,0.3)]"
    >
      <div className="flex items-center justify-between border-b border-[#DFE8DF] pb-2.5">
        <div>
          <p className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[#183A34]">
            Map Layers & 3D Twin
          </p>
          <p className="text-[11px] text-[#52645D]">
            Buildings, 3D nature, traffic & places
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close map layer panel"
          className="rounded-lg p-1 text-[#52645D] transition hover:bg-[#EAEFE9] hover:text-[#183A34]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-3 space-y-1.5 text-xs">
        <LayerToggleRow
          icon={<Building2 className="h-3.5 w-3.5" />}
          label="3D Buildings"
          checked={showBuildings}
          onChange={onToggleBuildings}
        />
        {onToggleVegetation && (
          <LayerToggleRow
            icon={<Trees className="h-3.5 w-3.5" />}
            label="3D Trees"
            checked={Boolean(showVegetation)}
            onChange={onToggleVegetation}
          />
        )}
        {onToggleGreeneryPolygons && (
          <LayerToggleRow
            icon={<Leaf className="h-3.5 w-3.5" />}
            label="Forests & Greenery"
            checked={Boolean(showGreeneryPolygons)}
            onChange={onToggleGreeneryPolygons}
          />
        )}
        {onToggleSimulatedVehicles && (
          <LayerToggleRow
            icon={<Car className="h-3.5 w-3.5" />}
            label="Animated Vehicles (Sim)"
            checked={Boolean(showSimulatedVehicles)}
            onChange={onToggleSimulatedVehicles}
          />
        )}
        {onToggleLiveTransit && (
          <LayerToggleRow
            icon={<Bus className="h-3.5 w-3.5" />}
            label="Public-Transit Vehicles"
            checked={Boolean(showLiveTransit && liveTransitAvailable)}
            disabled={!liveTransitAvailable}
            onChange={onToggleLiveTransit}
          />
        )}
        <LayerToggleRow
          icon={<Car className="h-3.5 w-3.5" />}
          label="Live Traffic Flow"
          checked={showTrafficFlow && trafficConfigured}
          disabled={!trafficConfigured}
          onChange={onToggleTrafficFlow}
        />
        <LayerToggleRow
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          label="Traffic Incidents"
          checked={showTrafficIncidents && trafficConfigured}
          disabled={!trafficConfigured}
          onChange={onToggleTrafficIncidents}
        />
        {onTogglePlaces && (
          <LayerToggleRow
            icon={<Compass className="h-3.5 w-3.5" />}
            label="Places & Attractions"
            checked={Boolean(showPlaces)}
            onChange={onTogglePlaces}
          />
        )}
        {onTogglePopularDestinations && (
          <LayerToggleRow
            icon={<Sparkles className="h-3.5 w-3.5" />}
            label="Popular Destinations"
            checked={Boolean(showPopularDestinations)}
            onChange={onTogglePopularDestinations}
          />
        )}
        {onToggleHiddenGems && (
          <LayerToggleRow
            icon={<Gem className="h-3.5 w-3.5" />}
            label="Hidden Gems"
            checked={Boolean(showHiddenGems)}
            onChange={onToggleHiddenGems}
          />
        )}
        {onToggleRoutes && (
          <LayerToggleRow
            icon={<Route className="h-3.5 w-3.5" />}
            label="Selected Routes"
            checked={Boolean(showRoutes)}
            onChange={onToggleRoutes}
          />
        )}
        <LayerToggleRow
          icon={<Tag className="h-3.5 w-3.5" />}
          label="Building & Road Labels"
          checked={showLabels}
          onChange={onToggleLabels}
        />
        {onToggleEasterEggs && (
          <LayerToggleRow
            icon={<Sparkles className="h-3.5 w-3.5" />}
            label="Easter Eggs"
            checked={Boolean(showEasterEggs)}
            onChange={onToggleEasterEggs}
          />
        )}
        <LayerToggleRow
          icon={<Navigation className="h-3.5 w-3.5" />}
          label="Selected City Marker"
          checked={showCityMarker}
          onChange={onToggleCityMarker}
        />
        <LayerToggleRow
          icon={<MapPin className="h-3.5 w-3.5" />}
          label="Area Selection Pins"
          checked={showSelectionPins}
          onChange={onToggleSelectionPins}
        />
      </div>

      <div className="mt-3 rounded-xl border border-[#DFE8DF] bg-[#F7F5EF] p-2.5">
        {trafficConfigured ? (
          <>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#52645D]">
              Live Traffic Scale (relative_speed)
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[10px] font-medium text-[#263531]">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#16806A]" />
                Free (&ge;0.75)
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#D69A32]" />
                Slow (0.45–0.74)
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#E27B5B]" />
                Heavy / Closed
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#8FA299]" />
                Unknown Speed
              </span>
            </div>
          </>
        ) : (
          <p className="text-[11px] leading-relaxed text-[#9B492E]">
            Live road-speed tiles require <code className="font-mono">TOMTOM_API_KEY</code> on
            the Flask backend; unmeasured roads remain neutral grey.
          </p>
        )}
        {!liveTransitAvailable && (
          <p className="mt-1.5 text-[10px] text-[#52645D]">
            Public-Transit toggle enables automatically when a fresh GTFS-RT feed is configured.
          </p>
        )}
      </div>
    </GlassPanel>
  );
}

function LayerToggleRow({
  icon,
  label,
  checked,
  disabled = false,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      disabled={disabled}
      aria-pressed={checked}
      className="flex w-full items-center justify-between rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-2.5 py-2 text-left transition hover:border-[#16806A]/40 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="flex items-center gap-2 font-medium text-[#263531]">
        <span className={checked ? 'text-[#16806A]' : 'text-[#8FA299]'}>
          {icon}
        </span>
        {label}
      </span>
      <span
        className={`flex h-4 w-7 items-center rounded-full p-0.5 transition ${
          checked ? 'justify-end bg-[#183A34]' : 'justify-start bg-[#DFE8DF]'
        }`}
      >
        <span
          className={`h-3 w-3 rounded-full ${
            checked ? 'bg-[#C9EA58]' : 'bg-[#FFFFFF]'
          }`}
        />
      </span>
    </button>
  );
}
