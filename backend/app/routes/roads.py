from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.utils.errors import AppValidationError

road_network_bp = Blueprint("road_network", __name__)


@road_network_bp.get("/api/roads/nearby")
def get_roads_nearby():
    """Retrieve mapped OpenStreetMap road centerlines with optional live traffic flow scaling."""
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
        radius = int(request.args.get("radius", "900"))
    except ValueError:
        radius = 900
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}

    road_service = current_app.extensions["cityshield"]["road_network_service"]
    response = road_service.get_roads_nearby(
        latitude=lat,
        longitude=lon,
        radius_meters=radius,
        force_refresh=force_refresh,
    )
    return jsonify(response.model_dump())
