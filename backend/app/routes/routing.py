from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request
from pydantic import ValidationError as PydanticValidationError

from app.schemas.routing import RouteCalculateRequest
from app.utils.errors import AppValidationError

routing_bp = Blueprint("routing", __name__)


@routing_bp.post("/api/routes/calculate")
def calculate_routes():
    """Calculate shortest, fastest (traffic-aware when configured), and alternative routes."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be valid JSON.")

    try:
        req = RouteCalculateRequest.model_validate(payload)
    except PydanticValidationError as exc:
        raise AppValidationError("Invalid route request.", details=exc.errors()) from exc

    routing_service = current_app.extensions["cityshield"]["routing_service"]
    response = routing_service.calculate_routes(req)
    return jsonify(response.model_dump())


@routing_bp.post("/api/routes/refresh")
def refresh_routes():
    """Force-refresh route calculations and live traffic delays for the specified points."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be valid JSON.")

    payload_copy = {**payload, "force_refresh": True}
    try:
        req = RouteCalculateRequest.model_validate(payload_copy)
    except PydanticValidationError as exc:
        raise AppValidationError("Invalid route refresh request.", details=exc.errors()) from exc

    routing_service = current_app.extensions["cityshield"]["routing_service"]
    response = routing_service.calculate_routes(req)
    return jsonify(response.model_dump())
