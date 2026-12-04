from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class LiveTransitVehicle(BaseModel):
    """Single real-time public transit vehicle decoded from a verified GTFS-Realtime feed."""

    entity_id: str
    vehicle_id: str
    vehicle_label: str | None = None
    route_id: str | None = None
    trip_id: str | None = None
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    bearing: float | None = None
    speed_kmh: float | None = None
    timestamp: int | None = None
    age_seconds: int | None = None


class TransitHealthResponse(BaseModel):
    """Availability & freshness diagnostics for optional live GTFS-Realtime vehicle feed."""

    configured: bool
    available: bool
    live: bool
    stale: bool = False
    status: Literal[
        "live",
        "stale_feed",
        "provider_unconfigured",
        "provider_unavailable",
    ]
    provider: str
    message: str
    feed_timestamp: int | None = None
    age_seconds: int | None = None
    total_entities: int = 0
    checked_at: str


class VehiclePositionsResponse(BaseModel):
    """Combined response returned by GET /api/vehicles/positions."""

    live_transit_configured: bool
    live_transit_available: bool
    live_transit_stale: bool = False
    transit_provider: str
    transit_message: str
    transit_age_seconds: int | None = None
    transit_count: int = 0
    live_transit: list[LiveTransitVehicle] = Field(default_factory=list)
    simulation_notice: str = (
        "Vehicle movement is simulated. Live road-speed data is currently unavailable."
    )
    retrieved_at: str


class SimulationRoadLine(BaseModel):
    """Mapped OSM road centerline used strictly for road-following vehicles."""

    road_id: str
    name: str | None = None
    highway: str
    oneway: bool = False
    reverse_oneway: bool = False
    lanes: int = 2
    speed_factor: float = Field(default=1.0, ge=0.05, le=1.2)
    road_closure: bool = False
    coordinates: list[list[float]] = Field(default_factory=list)


class MappedGreenPolygon(BaseModel):
    """Mapped OSM park, garden, meadow, or wood polygon for vegetation rendering."""

    green_id: str
    name: str | None = None
    green_kind: str
    coordinates: list[list[float]] = Field(default_factory=list)


class MappedTreePoint(BaseModel):
    """Surveyed/mapped OSM individual tree point preserving real OSM tags without fabrication."""

    osm_id: str
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    height_m: float | None = None
    species: str | None = None
    leaf_type: str | None = None
    source: str = "OpenStreetMap natural=tree"


class MappedWaterPolygon(BaseModel):
    """Mapped OSM water body polygon used strictly to exclude trees from water."""

    water_id: str
    name: str | None = None
    coordinates: list[list[float]] = Field(default_factory=list)


class VegetationHealthResponse(BaseModel):
    """Availability report for CityShield 3D Vegetation & optional Maptoolkit integration."""

    available: bool
    provider: str
    maptoolkit_configured: bool = False
    rendering_engine: str = "Three.js InstancedMesh (Locally Bundled CC0 GLB Models)"
    message: str
    checked_at: str


class VegetationNearbyResponse(BaseModel):
    """Response for GET /api/vegetation/nearby."""

    available: bool
    latitude: float
    longitude: float
    radius_meters: int
    green_area_count: int = 0
    individual_tree_count: int = 0
    water_area_count: int = 0
    green_areas: list[MappedGreenPolygon] = Field(default_factory=list)
    individual_trees: list[MappedTreePoint] = Field(default_factory=list)
    water_areas: list[MappedWaterPolygon] = Field(default_factory=list)
    is_cached: bool = False
    retrieved_at: str


class RoadsNearbyResponse(BaseModel):
    """Response for GET /api/roads/nearby."""

    available: bool
    latitude: float
    longitude: float
    radius_meters: int
    road_count: int = 0
    live_speed_available: bool = False
    traffic_notice: str
    roads: list[SimulationRoadLine] = Field(default_factory=list)
    is_cached: bool = False
    retrieved_at: str


class SimulationNetworkResponse(BaseModel):
    """Response for GET /api/vehicles/simulation-network."""

    available: bool
    latitude: float
    longitude: float
    radius_meters: int
    country: str | None = None
    live_speed_available: bool = False
    road_count: int = 0
    green_area_count: int = 0
    individual_tree_count: int = 0
    water_area_count: int = 0
    roads: list[SimulationRoadLine] = Field(default_factory=list)
    green_areas: list[MappedGreenPolygon] = Field(default_factory=list)
    individual_trees: list[MappedTreePoint] = Field(default_factory=list)
    water_areas: list[MappedWaterPolygon] = Field(default_factory=list)
    simulation_notice: str = (
        "Vehicle movement is simulated. Live road-speed data is currently unavailable."
    )
    is_cached: bool = False
    retrieved_at: str
