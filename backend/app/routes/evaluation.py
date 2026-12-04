from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.schemas.evaluation import EvaluateRequest
from app.utils.errors import AppValidationError

evaluation_bp = Blueprint("evaluation", __name__)


@evaluation_bp.get("/api/evaluation-cases")
def get_evaluation_cases():
    """List curated synthetic test scenarios for the Evaluation Centre."""
    repo = current_app.extensions["cityshield"]["repository"]
    cases = repo.list_evaluation_cases()
    return jsonify(
        {
            "count": len(cases),
            "cases": [
                {
                    "case_id": c["case_id"],
                    "title": c["title"],
                    "category": c["category"],
                    "description": c["description"],
                    "synthetic_label": c["synthetic_label"],
                    "expectation": c["expectation"].model_dump(),
                    "question": c["question"],
                }
                for c in cases
            ],
        }
    )


@evaluation_bp.post("/api/evaluate")
def run_evaluation():
    """Execute prompt-engineering evaluation across curated synthetic scenarios."""
    payload = request.get_json(silent=True) or {}
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be a JSON object.")

    req = EvaluateRequest.model_validate(payload)
    container = current_app.extensions["cityshield"]
    eval_service = container["evaluation_service"]
    rate_limiter = container["rate_limiter"]

    if req.execution_mode == "live_ai":
        rate_limiter.check(request.remote_addr or "local")

    run_summary = eval_service.run_evaluation(req)
    return jsonify(run_summary.model_dump())


@evaluation_bp.get("/api/evaluations")
def list_evaluations():
    """Return persisted evaluation history ordered newest first."""
    repo = current_app.extensions["cityshield"]["repository"]
    runs = repo.list_evaluation_runs()
    return jsonify(
        {
            "count": len(runs),
            "runs": [r.model_dump() for r in runs],
        }
    )


@evaluation_bp.get("/api/evaluations/<run_id>")
def get_evaluation_detail(run_id: str):
    """Fetch an individual evaluation run with case-level results."""
    repo = current_app.extensions["cityshield"]["repository"]
    run = repo.get_evaluation_run(run_id)
    return jsonify(run.model_dump())


@evaluation_bp.patch("/api/evaluations/results/<result_id>/review")
def update_result_review(result_id: str):
    """Save human-reviewed evaluation status and notes for a case result."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be a JSON object.")

    review_status = payload.get("human_review_status", "reviewed")
    if review_status not in {"unreviewed", "reviewed"}:
        raise AppValidationError(
            "human_review_status must be 'unreviewed' or 'reviewed'."
        )
    notes = payload.get("human_review_notes")
    if notes is not None and not isinstance(notes, str):
        raise AppValidationError("human_review_notes must be a string.")

    repo = current_app.extensions["cityshield"]["repository"]
    updated = repo.update_result_human_review(result_id, review_status, notes)
    return jsonify(updated)
