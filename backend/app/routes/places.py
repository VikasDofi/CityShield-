from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request
from pydantic import ValidationError as PydanticValidationError

from app.schemas.places import AlongRoutePlacesRequest, DiscoveryMode, PlaceCategory
from app.utils.errors import AppValidationError

places_bp = Blueprint("places", __name__)

_VALID_CATEGORIES: set[str] = {
    "food_drink",
    "shopping_entertainment",
    "tourism_culture",
    "nature_outdoor",
    "important_facilities",
}


def _parse_categories(raw: str | None) -> list[PlaceCategory]:
    if not raw or not raw.strip():
        return []
    cats: list[PlaceCategory] = []
    for part in raw.split(","):
        cleaned = part.strip()
        if cleaned in _VALID_CATEGORIES:
            cats.append(cleaned)  # type: ignore[arg-type]
    return cats


@places_bp.get("/api/places/nearby")
def get_places_nearby():
    """Retrieve categorized Popular Around You or Hidden Gem POIs around (latitude, longitude)."""
    raw_lat = request.args.get("latitude")
    raw_lon = request.args.get("longitude")
    if raw_lat is None or raw_lon is None:
        raise AppValidationError("Both 'latitude' and 'longitude' are required.")
    try:
        lat = float(raw_lat)
        lon = float(raw_lon)
    except ValueError as exc:
        raise AppValidationError("'latitude' and 'longitude' must be numeric.") from exc

    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise AppValidationError("Coordinates out of WGS84 bounds.")

    try:
        radius = int(request.args.get("radius", "2000"))
    except ValueError:
        radius = 2000

    raw_mode = request.args.get("mode", "popular").strip().lower()
    mode: DiscoveryMode = "hidden_gems" if raw_mode == "hidden_gems" else "popular"
    categories = _parse_categories(request.args.get("categories"))
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    try:
        limit = int(request.args.get("limit", "25"))
    except ValueError:
        limit = 25
    try:
        offset = int(request.args.get("offset", "0"))
    except ValueError:
        offset = 0

    places_service = current_app.extensions["cityshield"]["places_service"]
    response = places_service.search_nearby(
        latitude=lat,
        longitude=lon,
        radius_meters=radius,
        categories=categories,
        mode=mode,
        limit=limit,
        offset=offset,
        force_refresh=force_refresh,
    )
    return jsonify(response.model_dump())


@places_bp.get("/api/places/<path:place_id>/images")
def get_place_images(place_id: str):
    """Retrieve verified subject-matched Wikimedia Commons / OpenTripMap / Foursquare images."""
    places_service = current_app.extensions["cityshield"]["places_service"]
    fallback_name = request.args.get("name", "").strip() or None
    raw_lat = request.args.get("latitude")
    raw_lon = request.args.get("longitude")
    fallback_lat = float(raw_lat) if raw_lat else None
    fallback_lon = float(raw_lon) if raw_lon else None
    raw_cat = request.args.get("category", "tourism_culture").strip()
    fallback_cat: PlaceCategory = (
        raw_cat if raw_cat in _VALID_CATEGORIES else "tourism_culture"
    )  # type: ignore[assignment]

    detail = places_service.get_place_detail(
        place_id=place_id,
        fallback_name=fallback_name,
        fallback_lat=fallback_lat,
        fallback_lon=fallback_lon,
        fallback_category=fallback_cat,
    )
    return jsonify(
        {
            "place_id": detail.place.place_id,
            "name": detail.place.name,
            "media_status": detail.media_status,
            "media_message": detail.media_message,
            "media": [m.model_dump() for m in detail.media],
            "retrieved_at": detail.retrieved_at,
        }
    )


@places_bp.get("/api/places/<path:place_id>")
def get_place_detail(place_id: str):
    """Retrieve place metadata and verified Wikimedia Commons / OpenTripMap / Foursquare photography."""
    places_service = current_app.extensions["cityshield"]["places_service"]
    fallback_name = request.args.get("name", "").strip() or None
    raw_lat = request.args.get("latitude")
    raw_lon = request.args.get("longitude")
    fallback_lat = float(raw_lat) if raw_lat else None
    fallback_lon = float(raw_lon) if raw_lon else None
    raw_cat = request.args.get("category", "tourism_culture").strip()
    fallback_cat: PlaceCategory = (
        raw_cat if raw_cat in _VALID_CATEGORIES else "tourism_culture"
    )  # type: ignore[assignment]

    detail = places_service.get_place_detail(
        place_id=place_id,
        fallback_name=fallback_name,
        fallback_lat=fallback_lat,
        fallback_lon=fallback_lon,
        fallback_category=fallback_cat,
    )
    return jsonify(detail.model_dump())


@places_bp.post("/api/places/along-route")
def search_places_along_route():
    """Find places lying strictly within corridor_meters of a route polyline."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be valid JSON.")

    try:
        req = AlongRoutePlacesRequest.model_validate(payload)
    except PydanticValidationError as exc:
        raise AppValidationError(
            "Invalid along-route search payload.", details=exc.errors()
        ) from exc

    places_service = current_app.extensions["cityshield"]["places_service"]
    response = places_service.search_along_route(req)
    return jsonify(response.model_dump())
