from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class TrafficCoordinates(BaseModel):
    """Exact coordinates queried for traffic intelligence."""

    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)


class TrafficHealthResponse(BaseModel):
    """Server-side configuration & availability report for TomTom Orbis Traffic API."""

    configured: bool
    status: Literal["available", "unavailable", "unconfigured"]
    provider: str
    message: str
    latency_ms: float | None = None
    http_status: int | None = None
    checked_at: str


class TrafficSegmentResponse(BaseModel):
    """Selected coordinate road-segment traffic intelligence without fabricated values."""

    configured: bool
    available: bool
    matched_road: bool
    status: Literal[
        "ok",
        "no_road_segment",
        "provider_unconfigured",
        "provider_unavailable",
    ]
    message: str
    provider: str
    coordinates: TrafficCoordinates
    nearest_road_name: str | None = None
    road_category: str | None = None
    current_speed_kmh: float | None = None
    free_flow_speed_kmh: float | None = None
    relative_speed: float | None = None
    current_travel_time_s: int | None = None
    free_flow_travel_time_s: int | None = None
    confidence: float | None = None
    road_closure: bool | None = None
    condition_label: str
    simple_condition_label: str = "Road information unavailable"
    condition_basis: str | None = None
    is_cached: bool = False
    cache_age_seconds: int = 0
    retrieved_at: str


class TrafficIncidentItem(BaseModel):
    """Single traffic incident event from TomTom Orbis Incident Details v2."""

    incident_id: str
    delay_magnitude: str
    delay_code: int | None = None
    description: str
    road_numbers: list[str] = Field(default_factory=list)
    from_location: str | None = None
    to_location: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    coordinates: list[list[float]] = Field(default_factory=list)
    geometry_type: str | None = None


class TrafficIncidentsResponse(BaseModel):
    """Incident collection surrounding the inspected coordinate."""

    configured: bool
    available: bool
    status: Literal["ok", "provider_unconfigured", "provider_unavailable"]
    message: str
    provider: str
    coordinates: TrafficCoordinates
    count: int = 0
    incidents: list[TrafficIncidentItem] = Field(default_factory=list)
    is_cached: bool = False
    cache_age_seconds: int = 0
    retrieved_at: str
