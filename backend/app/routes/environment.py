from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.schemas.environment import LocationCandidate
from app.services.geocoding_service import DEFAULT_BENGALURU_LOCATION
from app.utils.errors import AppValidationError

environment_bp = Blueprint("environment", __name__)


@environment_bp.get("/api/environment")
def get_environment():
    """Retrieve a validated environmental snapshot for coordinates (defaults to Bengaluru)."""
    raw_lat = request.args.get("latitude")
    raw_lon = request.args.get("longitude")
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}

    if raw_lat is None and raw_lon is None:
        location = DEFAULT_BENGALURU_LOCATION
    elif raw_lat is None or raw_lon is None:
        raise AppValidationError(
            "Both 'latitude' and 'longitude' query parameters must be provided together."
        )
    else:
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

        name = request.args.get("name", "Selected Location").strip() or "Selected Location"
        admin1 = request.args.get("admin1", "").strip() or None
        country = request.args.get("country", "").strip() or "Unknown"
        timezone = request.args.get("timezone", "").strip() or None
        location = LocationCandidate(
            name=name,
            admin1=admin1,
            country=country,
            latitude=lat,
            longitude=lon,
            timezone=timezone,
        )

    container = current_app.extensions["cityshield"]
    env_service = container["environment_service"]
    repo = container["repository"]

    snapshot = env_service.get_snapshot(location=location, force_refresh=force_refresh)
    repo.save_snapshot_metadata(snapshot)
    return jsonify(snapshot.model_dump())


@environment_bp.get("/api/environment/point")
def get_environment_point():
    """Retrieve validated coordinate-specific weather & CAMS AQ estimates."""
    raw_lat = request.args.get("latitude")
    raw_lon = request.args.get("longitude")
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}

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

    raw_label = request.args.get("label", "").strip()
    feature_type = request.args.get("feature_type", "").strip() or None
    road_name = request.args.get("road_name", "").strip() or None
    country = request.args.get("country", "").strip() or "Selected Coordinate"
    admin1 = request.args.get("admin1", "").strip() or None

    resolved_label = raw_label or f"Coordinate {lat:.4f}, {lon:.4f}"
    location = LocationCandidate(
        name=resolved_label,
        admin1=admin1,
        country=country,
        latitude=lat,
        longitude=lon,
        timezone=request.args.get("timezone", "").strip() or None,
    )

    container = current_app.extensions["cityshield"]
    env_service = container["environment_service"]
    repo = container["repository"]

    snapshot = env_service.get_snapshot(location=location, force_refresh=force_refresh)
    repo.save_snapshot_metadata(snapshot)

    payload = snapshot.model_dump()
    payload["selected_coordinates"] = {
        "latitude": lat,
        "longitude": lon,
        "label": resolved_label,
        "feature_type": feature_type,
        "road_name": road_name,
    }
    payload["coordinate_notice"] = (
        "Coordinate values represent Open-Meteo meteorological assimilation and "
        "Copernicus CAMS atmospheric model grid estimates at or nearest these coordinates — "
        "not direct physical ground sensor measurements."
    )
    return jsonify(payload)
