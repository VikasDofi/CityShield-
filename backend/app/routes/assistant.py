from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request
from pydantic import ValidationError

from app.schemas.assistant import AssistantChatRequest
from app.utils.errors import AppValidationError

assistant_bp = Blueprint("assistant", __name__)


@assistant_bp.post("/api/assistant/chat")
def assistant_chat():
    """Handle conversational citizen environmental questions with server-side tools."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be a valid JSON object.")

    try:
        req = AssistantChatRequest.model_validate(payload)
    except ValidationError as exc:
        raise AppValidationError(
            "Invalid assistant chat payload.", details={"errors": exc.errors()}
        ) from exc

    container = current_app.extensions["cityshield"]
    assistant_service = container["assistant_service"]
    response = assistant_service.chat(req)
    return jsonify(response.model_dump())
