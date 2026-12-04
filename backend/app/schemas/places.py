from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


PlaceCategory = Literal[
    "food_drink",
    "shopping_entertainment",
    "tourism_culture",
    "nature_outdoor",
    "important_facilities",
]
DiscoveryMode = Literal["popular", "hidden_gems"]


class PlaceMediaItem(BaseModel):
    """Authentic, source-verified photo attached to a real POI with attribution."""

    url: str
    thumb_url: str
    title: str
    source_name: str
    author: str | None = None
    license: str | None = None
    attribution_text: str
    match_confidence: Literal["exact_tag", "geosearch_matched", "provider_verified"] = (
        "geosearch_matched"
    )


class PlaceSummary(BaseModel):
    """Real-world POI discovered from OpenStreetMap, TomTom, OpenTripMap, or Foursquare."""

    place_id: str
    name: str
    category: PlaceCategory
    subcategory: str
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    distance_meters: int | None = None
    distance_from_route_meters: int | None = None
    route_progress: float | None = None
    address: str | None = None
    opening_hours: str | None = None
    phone: str | None = None
    website: str | None = None
    cuisine: str | None = None
    description: str | None = None
    provider: str
    discovery_mode: DiscoveryMode = "popular"
    discovery_reason: str | None = None
    wikimedia_commons: str | None = None
    wikipedia: str | None = None
    wikidata: str | None = None
    otm_xid: str | None = None
    fsq_id: str | None = None
    thumbnail_url: str | None = None


class PlacesNearbyResponse(BaseModel):
    """Response for GET /api/places/nearby."""

    available: bool
    status: Literal["ok", "partial", "provider_unavailable"]
    mode: DiscoveryMode
    radius_meters: int
    latitude: float
    longitude: float
    providers_used: list[str] = Field(default_factory=list)
    message: str
    count: int = 0
    total_available: int = 0
    offset: int = 0
    places: list[PlaceSummary] = Field(default_factory=list)
    is_cached: bool = False
    retrieved_at: str


class PlaceDetailResponse(BaseModel):
    """Rich details & verified photographic media for GET /api/places/<place_id>."""

    available: bool
    place: PlaceSummary
    media_status: Literal["available", "unavailable"]
    media_message: str
    media: list[PlaceMediaItem] = Field(default_factory=list)
    tags_summary: dict[str, str] = Field(default_factory=dict)
    retrieved_at: str


class AlongRoutePlacesRequest(BaseModel):
    """Spatial corridor search along a GeoJSON LineString ([longitude, latitude])."""

    coordinates: list[list[float]] = Field(min_length=2, max_length=2000)
    corridor_meters: int = Field(default=400, ge=100, le=2000)
    categories: list[PlaceCategory] = Field(default_factory=list)
    mode: DiscoveryMode = "popular"
    limit: int = Field(default=35, ge=1, le=80)


class AlongRoutePlacesResponse(BaseModel):
    """Response for POST /api/places/along-route."""

    available: bool
    status: Literal["ok", "partial", "provider_unavailable"]
    mode: DiscoveryMode
    corridor_meters: int
    providers_used: list[str] = Field(default_factory=list)
    message: str
    count: int = 0
    places: list[PlaceSummary] = Field(default_factory=list)
    retrieved_at: str
