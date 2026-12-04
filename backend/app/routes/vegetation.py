from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.utils.errors import AppValidationError

vegetation_bp = Blueprint("vegetation", __name__)


@vegetation_bp.get("/api/vegetation/health")
def get_vegetation_health():
    """Return 3D vegetation availability & optional Maptoolkit integration status."""
    veg_service = current_app.extensions["cityshield"]["vegetation_service"]
    return jsonify(veg_service.get_health().model_dump())


@vegetation_bp.get("/api/vegetation/nearby")
def get_vegetation_nearby():
    """Retrieve mapped green polygons, water exclusions, and individual OSM tree points."""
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

    veg_service = current_app.extensions["cityshield"]["vegetation_service"]
    response = veg_service.get_vegetation_nearby(
        latitude=lat,
        longitude=lon,
        radius_meters=radius,
        force_refresh=force_refresh,
    )
    return jsonify(response.model_dump())
