from __future__ import annotations

import json
from typing import Any

PROMPT_VERSION = "basic-v1.0.0"
STRATEGY_NAME = "basic"
DESCRIPTION = (
    "Short baseline prompt that passes basic environmental indicators and asks for a "
    "concise summary, notable changes, and general recommendations without strict "
    "schema enforcement or evidence-field constraints."
)


def render_basic_prompt(
    context: dict[str, Any],
    question: str | None = None,
) -> tuple[str, str]:
    """Render Strategy A (Basic Prompt) system and user prompts."""
    system_prompt = (
        "You are CityShield AI, an urban environmental assistant. "
        "Provide a clear, practical response based on the supplied weather and air-quality data."
    )

    compact_data = {
        "location": context.get("location"),
        "activity": context.get("activity"),
        "forecast_window_hours": context.get("forecast_window_hours"),
        "current_weather": context.get("weather_values"),
        "current_air_quality": context.get("air_quality_values"),
        "forecast_highlights": context.get("forecast_highlights"),
    }

    task_line = (
        f"Answer the user's question: {question}"
        if question
        else "Summarise current environmental conditions, explain important changes in the forecast, and suggest general practical recommendations."
    )

    user_prompt = (
        f"{task_line}\n\n"
        "Available environmental data:\n"
        f"{json.dumps(compact_data, indent=2, ensure_ascii=False)}"
    )
    return system_prompt, user_prompt
