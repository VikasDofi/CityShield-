from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.utils.errors import AppValidationError

vehicles_bp = Blueprint("vehicles", __name__)


def _parse_bbox(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw or not raw.strip():
        return None
    parts = [p.strip() for p in raw.split(",")]
    if len(parts) != 4:
        raise AppValidationError(
            "Query parameter 'bbox' must be min_lon,min_lat,max_lon,max_lat."
        )
    try:
        vals = tuple(float(p) for p in parts)
    except ValueError as exc:
        raise AppValidationError("All bbox coordinates must be numeric.") from exc
    min_lon, min_lat, max_lon, max_lat = vals
    if min_lon > max_lon or min_lat > max_lat:
        raise AppValidationError("Invalid bbox ordering (min must be <= max).")
    return min_lon, min_lat, max_lon, max_lat


@vehicles_bp.get("/api/vehicles/health")
def get_vehicles_health():
    """Return GTFS-Realtime live transit configuration & feed freshness health."""
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    gtfs_service = current_app.extensions["cityshield"]["gtfs_realtime_service"]
    report = gtfs_service.get_health(force_refresh=force_refresh)
    return jsonify(report.model_dump())


@vehicles_bp.get("/api/vehicles/positions")
def get_vehicle_positions():
    """Return verified live GTFS-Realtime public transit positions (never fabricating GPS tracks)."""
    bbox = _parse_bbox(request.args.get("bbox"))
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    gtfs_service = current_app.extensions["cityshield"]["gtfs_realtime_service"]
    positions = gtfs_service.get_positions(bbox=bbox, force_refresh=force_refresh)
    return jsonify(positions.model_dump())


@vehicles_bp.get("/api/vehicles/simulation-network")
def get_simulation_network():
    """Return mapped OSM roads and green polygons for digital-twin 3D vehicles & vegetation."""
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
    country = request.args.get("country", "").strip() or None
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}

    sim_service = current_app.extensions["cityshield"]["vehicle_simulation_service"]
    network = sim_service.get_simulation_network(
        latitude=lat,
        longitude=lon,
        radius_meters=radius,
        country=country,
        force_refresh=force_refresh,
    )
    return jsonify(network.model_dump())
