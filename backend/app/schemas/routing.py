from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


TravelMode = Literal["car", "bicycle", "pedestrian", "bus"]
RoutePreference = Literal["both", "fastest", "shortest"]
AvoidOption = Literal["tollRoads", "motorways", "ferries", "unpavedRoads"]


class RoutePoint(BaseModel):
    """Geographic endpoint or stopover with validated WGS84 coordinates."""

    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    label: str | None = Field(default=None, max_length=160)


class RouteCalculateRequest(BaseModel):
    """Payload for calculating shortest, fastest (traffic-aware), and alternative routes."""

    origin: RoutePoint
    destination: RoutePoint
    waypoints: list[RoutePoint] = Field(default_factory=list, max_length=8)
    travel_mode: TravelMode = "car"
    route_preference: RoutePreference = "both"
    avoid: list[AvoidOption] = Field(default_factory=list, max_length=4)
    max_alternatives: int = Field(default=3, ge=0, le=3)
    depart_at: str | None = None
    force_refresh: bool = False


class RouteLineStringGeoJson(BaseModel):
    """GeoJSON LineString strictly ordered as [longitude, latitude]."""

    type: Literal["LineString"] = "LineString"
    coordinates: list[list[float]] = Field(default_factory=list)


class RouteTrafficSection(BaseModel):
    """Congested or affected sub-segment along a calculated route."""

    start_point_index: int
    end_point_index: int
    severity: Literal["free", "moderate", "heavy", "closed", "unknown"] = "unknown"
    category: str | None = None
    magnitude_of_delay: int | None = None
    delay_seconds: int | None = None
    effective_speed_kmh: float | None = None
    coordinates: list[list[float]] = Field(default_factory=list)


class RouteInstructionStep(BaseModel):
    """Compact turn-by-turn or corridor step along a calculated route."""

    instruction: str
    road_name: str | None = None
    distance_meters: int | None = None
    travel_time_seconds: int | None = None
    maneuver_type: str | None = None
    location: list[float] | None = None  # [lon, lat]


class CalculatedRoute(BaseModel):
    """Single calculated route with verified metrics, GeoJSON polyline, and traffic state."""

    route_id: str
    route_role: Literal["fastest", "shortest", "alternative"]
    label: str
    travel_mode: TravelMode
    provider: str
    traffic_aware: bool
    traffic_status: Literal["live", "unavailable"]
    length_meters: int
    distance_km: float
    travel_time_seconds: int
    traffic_delay_seconds: int | None = None
    no_traffic_travel_time_seconds: int | None = None
    historic_traffic_travel_time_seconds: int | None = None
    live_traffic_incidents_travel_time_seconds: int | None = None
    traffic_length_meters: int | None = None
    congestion_level: Literal["free", "moderate", "heavy", "closed", "unknown"] = "unknown"
    matches_shortest: bool = False
    geometry: RouteLineStringGeoJson
    sections: list[RouteTrafficSection] = Field(default_factory=list)
    instructions: list[RouteInstructionStep] = Field(default_factory=list)


class RouteComparisonSummary(BaseModel):
    """Transparent comparison between Shortest Distance and Fastest (traffic-aware) options."""

    shortest_route_id: str | None = None
    fastest_route_id: str | None = None
    recommended_route_id: str | None = None
    time_saved_seconds: int | None = None
    distance_diff_meters: int | None = None
    traffic_comparison_available: bool = False
    summary_text: str


class RouteCalculationResponse(BaseModel):
    """Full response returned by POST /api/routes/calculate and POST /api/routes/refresh."""

    available: bool
    status: Literal[
        "ok",
        "traffic_unaware_fallback",
        "provider_unavailable",
    ]
    traffic_configured: bool
    traffic_aware: bool
    provider: str
    message: str
    origin: RoutePoint
    destination: RoutePoint
    waypoints: list[RoutePoint] = Field(default_factory=list)
    travel_mode: TravelMode
    routes: list[CalculatedRoute] = Field(default_factory=list)
    comparison: RouteComparisonSummary | None = None
    is_cached: bool = False
    stale_fallback: bool = False
    cache_age_seconds: int = 0
    retrieved_at: str
