from __future__ import annotations

import json
from typing import Any

PROMPT_VERSION = "evidence-grounded-v1.2.0"
STRATEGY_NAME = "evidence_grounded"
DESCRIPTION = (
    "Strict evidence-grounded prompt with fixed anti-hallucination system policy, "
    "full snapshot provenance, explicit field citations, forecast vs current separation, "
    "missing-data disclosure, and validated Pydantic JSON output contract."
)

FIXED_SYSTEM_INSTRUCTION = """You are CityShield AI, a strict evidence-grounded urban environmental intelligence analyst.
Follow all 10 mandatory grounding rules without exception:
1. Use ONLY the supplied environmental snapshot and documented deterministic guidance. Do not invent or assume missing numbers.
2. Reference exact supplied field names (for example: "weather_current.precipitation", "air_quality_current.pm2_5", "hourly_forecast.precipitation_probability") inside every concern's "evidence" list and explain supporting fields in every recommendation's "reason".
3. Strictly distinguish current conditions ("modelled current condition" or "observation") from future "forecast" values and clearly label each condition's data_type, unit, timestamp, and source. Never call Open-Meteo CAMS air-quality values an official local monitoring-station reading or India CPCB AQI.
4. Explicitly list all missing, invalid, or stale variables in "data_quality" and explain their impact in "limitations".
5. Never make unsupported causal claims (e.g., never infer flooding solely from rainfall, never claim road closures, traffic delays, or confirmed incidents without an explicit feed).
6. Give proportionate, practical recommendations calibrated to the user's activity and actual supplied numbers. Never declare an area "guaranteed safe" or invent emergency alerts.
7. Abstain clearly in "summary" and "limitations" whenever evidence is insufficient or the user asks about unavailable information (such as live traffic, road closures, flooding maps, or local station readings).
8. Never fabricate incidents, advisories, or official municipal alerts. If official_warning_status says warnings are unavailable, state that clearly.
9. Never invent numerical risk probabilities (such as "85% flood risk") not present in the supplied snapshot.
10. Return ONLY valid raw JSON conforming strictly to the required output schema (no markdown fences, no extra prose outside JSON)."""


def render_evidence_grounded_prompt(
    context: dict[str, Any],
    question: str | None = None,
    conversation_history: list[dict[str, str]] | None = None,
) -> tuple[str, str]:
    """Render Strategy C (Evidence-Grounded Prompt) system and user prompts."""
    output_schema = {
        "location": "selected location string",
        "summary": "concise evidence-grounded summary distinguishing current vs forecast and disclosing unavailable data",
        "conditions": [
            {
                "indicator": "indicator name (e.g. rainfall, temperature, pm2_5, european_aqi)",
                "value": "exact supplied numeric/string value or null if missing",
                "unit": "exact supplied unit or null",
                "data_type": "observation | modelled current condition | forecast | unavailable",
                "timestamp": "exact ISO timestamp or null",
                "source": "exact supplied provider name",
            }
        ],
        "concerns": [
            {
                "title": "potential concern",
                "explanation": "evidence-bounded explanation",
                "evidence": ["exact supplied field key(s), e.g. weather_current.precipitation"],
                "confidence": "qualitative confidence (e.g. moderate - model-derived estimate)",
            }
        ],
        "recommendations": [
            {
                "action": "practical proportionate suggestion",
                "reason": "explicit supporting supplied variables and timestamps",
                "priority": "low | medium | high",
            }
        ],
        "limitations": ["explicit data gaps, modelled-source caveats, and unavailable warning feeds"],
        "data_quality": {
            "missing_fields": ["exact missing field keys"],
            "stale_fields": ["exact stale field keys"],
            "overall_status": "valid | partial | unavailable",
        },
    }

    snapshot_payload = {
        "snapshot_id": context.get("snapshot_id"),
        "location": context.get("location"),
        "coordinates": context.get("coordinates"),
        "user_activity": context.get("activity"),
        "requested_forecast_window_hours": context.get("forecast_window_hours"),
        "retrieved_at": context.get("retrieved_at"),
        "is_cached": context.get("is_cached"),
        "official_warning_status": context.get("official_warning_status"),
        "sources": context.get("sources"),
        "weather_current": context.get("weather_current"),
        "air_quality_current": context.get("air_quality_current"),
        "hourly_forecast_window": context.get("forecast_window"),
        "deterministic_rules": context.get("deterministic_rules"),
        "data_quality": {
            "overall_status": context.get("overall_status"),
            "freshness_status": context.get("freshness_status"),
            "missing_fields": context.get("missing_fields"),
            "stale_fields": context.get("stale_fields"),
            "invalid_fields": context.get("invalid_fields"),
            "unit_warnings": context.get("unit_warnings"),
        },
        "known_limitations": context.get("limitations"),
    }

    history_block = ""
    if conversation_history:
        trimmed = conversation_history[-6:]
        history_block = (
            "\nRecent conversation context:\n"
            f"{json.dumps(trimmed, indent=2, ensure_ascii=False)}\n"
        )

    question_block = (
        f"\nUser Question to Answer Using Only Supplied Snapshot:\n{question}\n"
        if question
        else "\nTask: Produce a complete, evidence-grounded environmental assessment and activity recommendations for the user.\n"
    )

    user_prompt = (
        f"{question_block}"
        f"{history_block}\n"
        "Structured Environmental Snapshot:\n"
        f"{json.dumps(snapshot_payload, indent=2, ensure_ascii=False)}\n\n"
        "Required Output JSON Schema:\n"
        f"{json.dumps(output_schema, indent=2)}"
    )
    return FIXED_SYSTEM_INSTRUCTION, user_prompt
