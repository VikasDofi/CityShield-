from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.schemas.analysis import AnalyzeRequest
from app.services.geocoding_service import DEFAULT_BENGALURU_LOCATION
from app.utils.errors import AppValidationError

prompts_bp = Blueprint("prompts", __name__)


@prompts_bp.get("/api/prompts")
def list_prompts():
    """Return available prompt strategies, active versions, and persisted history."""
    container = current_app.extensions["cityshield"]
    repo = container["repository"]
    templates = repo.list_prompt_templates()
    return jsonify({"prompts": templates})


@prompts_bp.post("/api/prompts/preview")
def preview_prompt():
    """Render exact system and user prompts for a frozen snapshot without calling an AI model."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be a JSON object.")

    req = AnalyzeRequest.model_validate(payload)
    container = current_app.extensions["cityshield"]
    env_service = container["environment_service"]
    prompt_service = container["prompt_service"]

    snapshot = req.snapshot or env_service.get_snapshot(
        location=req.location or DEFAULT_BENGALURU_LOCATION
    )
    version, sys_p, usr_p = prompt_service.render_prompt(
        strategy=req.strategy,
        snapshot=snapshot,
        activity=req.activity,
        forecast_window_hours=req.forecast_window_hours,
        question=req.question,
        conversation_history=[t.model_dump() for t in req.conversation_history],
    )
    return jsonify(
        {
            "strategy": req.strategy,
            "prompt_version": version,
            "snapshot_id": snapshot.snapshot_id,
            "snapshot_timestamp": snapshot.retrieved_at,
            "system_prompt": sys_p,
            "user_prompt": usr_p,
        }
    )
