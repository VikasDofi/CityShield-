from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.utils.errors import AppValidationError

locations_bp = Blueprint("locations", __name__)


@locations_bp.get("/api/geocode")
def geocode_locations():
    """Search matching cities/locations via Open-Meteo Geocoding API."""
    query = request.args.get("q", "").strip()
    raw_count = request.args.get("count", "8")
    try:
        count = int(raw_count)
    except ValueError as exc:
        raise AppValidationError("Query parameter 'count' must be an integer.") from exc

    geocoding_service = current_app.extensions["cityshield"]["geocoding_service"]
    candidates = geocoding_service.search_locations(query=query, count=count)
    return jsonify(
        {
            "query": query,
            "count": len(candidates),
            "results": [c.model_dump() for c in candidates],
        }
    )
