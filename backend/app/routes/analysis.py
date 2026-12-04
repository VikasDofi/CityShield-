from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.schemas.analysis import AnalyzeRequest
from app.services.geocoding_service import DEFAULT_BENGALURU_LOCATION
from app.utils.errors import AppValidationError

analysis_bp = Blueprint("analysis", __name__)


@analysis_bp.post("/api/analyze")
def analyze_environment():
    """Run deterministic or AI-powered environmental analysis using selected prompt strategy."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be a JSON object.")

    req = AnalyzeRequest.model_validate(payload)

    container = current_app.extensions["cityshield"]
    rate_limiter = container["rate_limiter"]
    env_service = container["environment_service"]
    prompt_service = container["prompt_service"]
    repo = container["repository"]

    client_key = request.remote_addr or "local"
    rate_limiter.check(client_key)

    if req.snapshot is not None:
        snapshot = req.snapshot
    else:
        location = req.location or DEFAULT_BENGALURU_LOCATION
        snapshot = env_service.get_snapshot(location=location)
        repo.save_snapshot_metadata(snapshot)

    response = prompt_service.run_analysis(req, snapshot)
    repo.save_analysis_metadata(response)
    return jsonify(response.model_dump())
