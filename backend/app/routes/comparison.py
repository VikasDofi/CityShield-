from __future__ import annotations

import json
import uuid

from flask import Blueprint, current_app, jsonify, request

from app.schemas.analysis import ComparisonRequest, ComparisonResponse
from app.schemas.environment import EnvironmentalSnapshot
from app.services.ai_service import AIProviderError
from app.utils.errors import AppValidationError
from app.utils.time_utils import utc_now_iso

comparison_bp = Blueprint("comparison", __name__)


def _build_comparison_notes(
    snapshots: list[EnvironmentalSnapshot],
    window_hours: int,
) -> list[str]:
    notes: list[str] = [
        "Comparison uses consistent metric units (°C, mm, km/h, µg/m³) across the requested forecast window.",
        "No overall safety ranking is generated because multiple hazards and missing-data patterns cannot be collapsed into one valid safety score.",
    ]

    temps = [
        (s.display_location, s.weather_current["temperature_2m"].value)
        for s in snapshots
        if s.weather_current.get("temperature_2m")
        and isinstance(s.weather_current["temperature_2m"].value, (int, float))
    ]
    if len(temps) >= 2:
        warmest = max(temps, key=lambda x: float(x[1]))
        coolest = min(temps, key=lambda x: float(x[1]))
        notes.append(
            f"Current modelled temperature ranges from {coolest[1]} °C ({coolest[0]}) to {warmest[1]} °C ({warmest[0]})."
        )

    pm25s = [
        (s.display_location, s.air_quality_current["pm2_5"].value)
        for s in snapshots
        if s.air_quality_current.get("pm2_5")
        and isinstance(s.air_quality_current["pm2_5"].value, (int, float))
    ]
    if len(pm25s) >= 2:
        lowest = min(pm25s, key=lambda x: float(x[1]))
        highest = max(pm25s, key=lambda x: float(x[1]))
        notes.append(
            f"Modelled CAMS PM2.5 ranges from {lowest[1]} µg/m³ ({lowest[0]}) to {highest[1]} µg/m³ ({highest[0]}). Values represent modelled grids, not local station sensors."
        )

    for s in snapshots:
        if s.data_quality.missing_fields:
            notes.append(
                f"{s.display_location} has {len(s.data_quality.missing_fields)} unavailable indicator(s): {', '.join(s.data_quality.missing_fields[:4])}."
            )
        rain_probs = [
            pt.precipitation_probability
            for pt in s.hourly_forecast[:window_hours]
            if pt.precipitation_probability is not None
        ]
        if rain_probs and max(rain_probs) >= 60:
            notes.append(
                f"{s.display_location} shows a peak {window_hours}h forecast precipitation probability of {max(rain_probs)}%."
            )
    return notes


@comparison_bp.post("/api/compare")
def compare_locations():
    """Retrieve and compare validated snapshots for 2 or 3 locations."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Request body must be a JSON object.")

    req = ComparisonRequest.model_validate(payload)
    container = current_app.extensions["cityshield"]
    env_service = container["environment_service"]
    repo = container["repository"]
    ai_provider = container["ai_provider"]
    rate_limiter = container["rate_limiter"]

    snapshots: list[EnvironmentalSnapshot] = []
    for loc in req.locations:
        snap = env_service.get_snapshot(location=loc)
        repo.save_snapshot_metadata(snap)
        snapshots.append(snap)

    notes = _build_comparison_notes(snapshots, req.forecast_window_hours)
    ai_comparison: dict | None = None

    if req.include_ai:
        if not ai_provider.is_configured:
            ai_comparison = {
                "ai_executed": False,
                "status": "provider_unconfigured",
                "message": "AI provider is not configured (OPENAI_API_KEY missing). Deterministic comparative notes are shown instead.",
            }
        else:
            rate_limiter.check(request.remote_addr or "local")
            compact_summary = [
                {
                    "location": s.display_location,
                    "retrieved_at": s.retrieved_at,
                    "data_quality": s.data_quality.model_dump(),
                    "weather_current": {
                        k: {"value": v.value, "unit": v.unit, "status": v.status}
                        for k, v in s.weather_current.items()
                    },
                    "air_quality_current": {
                        k: {"value": v.value, "unit": v.unit, "status": v.status}
                        for k, v in s.air_quality_current.items()
                    },
                }
                for s in snapshots
            ]
            system_msg = (
                "You are CityShield AI. Compare environmental conditions across the supplied locations strictly using "
                "the supplied values. Do not create an overall safety score or rank which city is 'safest'. "
                "Distinguish modelled current data from forecasts and note any missing fields."
            )
            user_msg = (
                f"Activity context: {req.activity}\nForecast window: {req.forecast_window_hours}h\n"
                f"Locations:\n{json.dumps(compact_summary, indent=2)}"
            )
            try:
                res = ai_provider.generate(system_msg, user_msg, expect_json=False)
                ai_comparison = {
                    "ai_executed": True,
                    "status": "completed",
                    "model": res.model,
                    "explanation": res.content,
                }
            except AIProviderError as exc:
                ai_comparison = {
                    "ai_executed": False,
                    "status": "ai_error",
                    "message": exc.message,
                }

    resp = ComparisonResponse(
        comparison_id=f"cmp_{uuid.uuid4().hex[:12]}",
        generated_at=utc_now_iso(),
        activity=req.activity,
        forecast_window_hours=req.forecast_window_hours,
        snapshots=snapshots,
        comparison_notes=notes,
        ai_comparison=ai_comparison,
    )
    return jsonify(resp.model_dump())
