from __future__ import annotations

from flask import Blueprint, Response, current_app, jsonify, request

from app.utils.errors import AppValidationError

traffic_bp = Blueprint("traffic", __name__)


def _parse_lat_lon() -> tuple[float, float]:
    raw_lat = request.args.get("latitude")
    raw_lon = request.args.get("longitude")
    if raw_lat is None or raw_lon is None:
        raise AppValidationError(
            "Both 'latitude' and 'longitude' query parameters are required."
        )
    try:
        lat = float(raw_lat)
        lon = float(raw_lon)
    except ValueError as exc:
        raise AppValidationError(
            "'latitude' and 'longitude' must be valid numeric coordinates."
        ) from exc

    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise AppValidationError(
            "Coordinates out of bounds (latitude [-90, 90], longitude [-180, 180])."
        )
    return lat, lon


@traffic_bp.get("/api/traffic/health")
def get_traffic_health():
    """Return server-side TomTom Orbis Traffic API configuration & readiness."""
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    traffic_service = current_app.extensions["cityshield"]["traffic_service"]
    report = traffic_service.check_health(force_refresh=force_refresh)
    return jsonify(report.model_dump())


@traffic_bp.get("/api/traffic/segment")
def get_traffic_segment():
    """Retrieve live traffic flow speed/closure near coordinates."""
    lat, lon = _parse_lat_lon()
    raw_zoom = request.args.get("zoom", "15")
    try:
        zoom = int(raw_zoom)
    except ValueError as exc:
        raise AppValidationError("'zoom' must be an integer.") from exc

    road_name = request.args.get("road_name")
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    traffic_service = current_app.extensions["cityshield"]["traffic_service"]
    segment = traffic_service.get_segment(
        latitude=lat,
        longitude=lon,
        zoom=zoom,
        road_name=road_name,
        force_refresh=force_refresh,
    )
    return jsonify(segment.model_dump())


@traffic_bp.get("/api/traffic/incidents")
def get_traffic_incidents():
    """Retrieve confirmed TomTom Orbis incidents around selected coordinates."""
    lat, lon = _parse_lat_lon()
    raw_radius = request.args.get("radius_deg", "0.015")
    try:
        radius_deg = float(raw_radius)
    except ValueError as exc:
        raise AppValidationError("'radius_deg' must be numeric.") from exc

    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    traffic_service = current_app.extensions["cityshield"]["traffic_service"]
    incidents = traffic_service.get_incidents(
        latitude=lat,
        longitude=lon,
        radius_deg=radius_deg,
        force_refresh=force_refresh,
    )
    return jsonify(incidents.model_dump())


@traffic_bp.get("/api/traffic/flow/tiles/<int:z>/<int:x>/<int:y>")
def get_traffic_flow_tile(z: int, x: int, y: int):
    """Proxy TomTom Orbis vector flow tiles without exposing server API keys."""
    traffic_service = current_app.extensions["cityshield"]["traffic_service"]
    body, content_type = traffic_service.get_vector_tile("flow", z, x, y)
    if not body:
        return Response(status=204)
    return Response(
        body,
        status=200,
        mimetype=content_type,
        headers={"Cache-Control": "public, max-age=60"},
    )


@traffic_bp.get("/api/traffic/incidents/tiles/<int:z>/<int:x>/<int:y>")
def get_traffic_incident_tile(z: int, x: int, y: int):
    """Proxy TomTom Orbis vector incident tiles without exposing server API keys."""
    traffic_service = current_app.extensions["cityshield"]["traffic_service"]
    body, content_type = traffic_service.get_vector_tile("incidents", z, x, y)
    if not body:
        return Response(status=204)
    return Response(
        body,
        status=200,
        mimetype=content_type,
        headers={"Cache-Control": "public, max-age=60"},
    )


@traffic_bp.get("/api/traffic/flow/raster/<int:z>/<int:x>/<int:y>")
def get_traffic_flow_raster_tile(z: int, x: int, y: int):
    """Proxy TomTom Traffic Map Flow PNG raster tiles as fallback or light overlay."""
    traffic_service = current_app.extensions["cityshield"]["traffic_service"]
    body, content_type = traffic_service.get_raster_flow_tile(z, x, y)
    if not body:
        return Response(status=204)
    return Response(
        body,
        status=200,
        mimetype=content_type,
        headers={"Cache-Control": "public, max-age=60"},
    )
