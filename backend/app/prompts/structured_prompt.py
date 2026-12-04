from __future__ import annotations

import json
from typing import Any

PROMPT_VERSION = "structured-v1.1.0"
STRATEGY_NAME = "structured"
DESCRIPTION = (
    "Organises location, activity, forecast window, indicators, units, timestamps, "
    "missing fields, and data sources, requesting a structured JSON response without "
    "strict evidence-grounding rules or abstention guardrails."
)


def render_structured_prompt(
    context: dict[str, Any],
    question: str | None = None,
) -> tuple[str, str]:
    """Render Strategy B (Structured Context Prompt) system and user prompts."""
    system_prompt = (
        "You are CityShield AI, an urban environmental analyst. "
        "Use the organised environmental context to provide a contextual explanation and practical recommendations. "
        "Return valid JSON matching the requested schema."
    )

    structured_context = {
        "location": context.get("location"),
        "user_activity": context.get("activity"),
        "forecast_period_hours": context.get("forecast_window_hours"),
        "retrieved_at": context.get("retrieved_at"),
        "data_sources": context.get("sources"),
        "weather_current": context.get("weather_current"),
        "air_quality_current": context.get("air_quality_current"),
        "hourly_forecast_summary": context.get("forecast_highlights"),
        "missing_fields": context.get("missing_fields"),
        "stale_fields": context.get("stale_fields"),
        "data_quality_status": context.get("overall_status"),
    }

    schema_hint = {
        "location": "string",
        "summary": "string",
        "conditions": [
            {
                "indicator": "string",
                "value": "number | string | null",
                "unit": "string | null",
                "data_type": "observation | modelled current condition | forecast | unavailable",
                "timestamp": "string | null",
                "source": "string",
            }
        ],
        "concerns": [
            {
                "title": "string",
                "explanation": "string",
                "evidence": ["string"],
                "confidence": "string",
            }
        ],
        "recommendations": [
            {
                "action": "string",
                "reason": "string",
                "priority": "low | medium | high",
            }
        ],
        "limitations": ["string"],
        "data_quality": {
            "missing_fields": ["string"],
            "stale_fields": ["string"],
            "overall_status": "valid | partial | unavailable",
        },
    }

    task_line = (
        f"User question: {question}\nGenerate a contextual structured JSON answer."
        if question
        else "Generate a contextual environmental explanation and practical recommendations as JSON."
    )

    user_prompt = (
        f"{task_line}\n\n"
        "Organised Environmental Context:\n"
        f"{json.dumps(structured_context, indent=2, ensure_ascii=False)}\n\n"
        "Expected JSON Schema:\n"
        f"{json.dumps(schema_hint, indent=2)}"
    )
    return system_prompt, user_prompt
