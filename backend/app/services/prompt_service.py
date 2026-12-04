from __future__ import annotations

import json
import re
import time
import uuid
from typing import Any

from pydantic import ValidationError

from app.prompts import basic_prompt, evidence_grounded_prompt, structured_prompt
from app.schemas.analysis import (
    AnalysisDataQuality,
    AnalyzeRequest,
    AnalyzeResponse,
    ConcernItem,
    ConditionItem,
    EvidenceAudit,
    PromptStrategy,
    RecommendationItem,
    StructuredAnalysisOutput,
)
from app.schemas.environment import EnvironmentalSnapshot
from app.services.ai_service import AIProvider, AIProviderError
from app.utils.time_utils import utc_now_iso

PROMPT_CATALOG: dict[PromptStrategy, dict[str, str]] = {
    "basic": {
        "strategy": basic_prompt.STRATEGY_NAME,
        "version": basic_prompt.PROMPT_VERSION,
        "label": "Strategy A — Basic Prompt",
        "description": basic_prompt.DESCRIPTION,
    },
    "structured": {
        "strategy": structured_prompt.STRATEGY_NAME,
        "version": structured_prompt.PROMPT_VERSION,
        "label": "Strategy B — Structured Context Prompt",
        "description": structured_prompt.DESCRIPTION,
    },
    "evidence_grounded": {
        "strategy": evidence_grounded_prompt.STRATEGY_NAME,
        "version": evidence_grounded_prompt.PROMPT_VERSION,
        "label": "Strategy C — Evidence-Grounded Prompt",
        "description": evidence_grounded_prompt.DESCRIPTION,
    },
}


def _strip_json_fences(raw_text: str) -> str:
    cleaned = raw_text.strip()
    fence_match = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", cleaned, re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    return cleaned


def extract_json_candidate(raw_text: str) -> dict[str, Any] | None:
    """Parse raw model text into a JSON object if possible."""
    cleaned = _strip_json_fences(raw_text)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except ValueError:
        # Attempt substring extraction between outermost braces
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            try:
                parsed = json.loads(cleaned[start : end + 1])
                return parsed if isinstance(parsed, dict) else None
            except ValueError:
                return None
        return None


def build_prompt_context(
    snapshot: EnvironmentalSnapshot,
    activity: str,
    forecast_window_hours: int,
) -> dict[str, Any]:
    """Build deterministic context dictionary from a frozen EnvironmentalSnapshot."""
    window_points = snapshot.hourly_forecast[:forecast_window_hours]

    weather_values = {
        k: (
            f"{v.value} {v.unit}".strip()
            if v.value is not None and v.unit
            else (v.value if v.value is not None else "Unavailable")
        )
        for k, v in snapshot.weather_current.items()
    }
    aq_values = {
        k: (
            f"{v.value} {v.unit}".strip()
            if v.value is not None and v.unit
            else (v.value if v.value is not None else "Unavailable")
        )
        for k, v in snapshot.air_quality_current.items()
    }

    precip_probs = [
        pt.precipitation_probability
        for pt in window_points
        if pt.precipitation_probability is not None
    ]
    temps = [pt.temperature_2m for pt in window_points if pt.temperature_2m is not None]
    rains = [pt.precipitation for pt in window_points if pt.precipitation is not None]
    pm25s = [pt.pm2_5 for pt in window_points if pt.pm2_5 is not None]

    forecast_highlights = {
        "window_hours": forecast_window_hours,
        "points_count": len(window_points),
        "temperature_min_c": min(temps) if temps else None,
        "temperature_max_c": max(temps) if temps else None,
        "peak_precipitation_mm": max(rains) if rains else None,
        "peak_precipitation_probability_pct": max(precip_probs) if precip_probs else None,
        "peak_pm2_5_ugm3": max(pm25s) if pm25s else None,
    }

    return {
        "snapshot_id": snapshot.snapshot_id,
        "location": snapshot.display_location,
        "coordinates": {
            "latitude": snapshot.location.latitude,
            "longitude": snapshot.location.longitude,
            "timezone": snapshot.location.timezone,
        },
        "activity": activity,
        "forecast_window_hours": forecast_window_hours,
        "retrieved_at": snapshot.retrieved_at,
        "is_cached": snapshot.is_cached,
        "official_warning_status": snapshot.official_warning_status,
        "sources": {
            k: {
                "source_name": v.source_name,
                "available": v.available,
                "data_timestamp": v.data_timestamp,
                "data_type": v.data_type,
                "is_cached": v.is_cached,
                "error_message": v.error_message,
            }
            for k, v in snapshot.sources.items()
        },
        "weather_values": weather_values,
        "air_quality_values": aq_values,
        "weather_current": {
            k: v.model_dump() for k, v in snapshot.weather_current.items()
        },
        "air_quality_current": {
            k: v.model_dump() for k, v in snapshot.air_quality_current.items()
        },
        "forecast_highlights": forecast_highlights,
        "forecast_window": [pt.model_dump() for pt in window_points],
        "deterministic_rules": [r.model_dump() for r in snapshot.deterministic_rules],
        "missing_fields": snapshot.data_quality.missing_fields,
        "stale_fields": snapshot.data_quality.stale_fields,
        "invalid_fields": snapshot.data_quality.invalid_fields,
        "unit_warnings": snapshot.data_quality.unit_warnings,
        "overall_status": snapshot.data_quality.overall_status,
        "freshness_status": snapshot.data_quality.freshness_status,
        "limitations": snapshot.limitations,
    }


def build_deterministic_fallback(
    snapshot: EnvironmentalSnapshot,
    activity: str,
    forecast_window_hours: int,
    question: str | None = None,
) -> StructuredAnalysisOutput:
    """Create a deterministic rule-based environmental summary without invoking any AI model."""
    conditions: list[ConditionItem] = []
    for key in ["temperature_2m", "apparent_temperature", "relative_humidity_2m", "precipitation", "wind_speed_10m"]:
        field = snapshot.weather_current.get(key)
        if field:
            conditions.append(
                ConditionItem(
                    indicator=field.label,
                    value=field.value,
                    unit=field.unit,
                    data_type="modelled current condition" if field.status == "valid" else "unavailable",
                    timestamp=field.timestamp,
                    source=field.source,
                )
            )
    for key in ["pm2_5", "pm10", "european_aqi", "us_aqi"]:
        field = snapshot.air_quality_current.get(key)
        if field:
            conditions.append(
                ConditionItem(
                    indicator=field.label,
                    value=field.value,
                    unit=field.unit,
                    data_type="modelled current condition" if field.status == "valid" else "unavailable",
                    timestamp=field.timestamp,
                    source=field.source,
                )
            )

    concerns: list[ConcernItem] = []
    recommendations: list[RecommendationItem] = []

    for rule in snapshot.deterministic_rules:
        if rule.level in {"advisory", "caution"}:
            concerns.append(
                ConcernItem(
                    title=rule.headline,
                    explanation=f"{rule.explanation} ({rule.threshold_reference})",
                    evidence=rule.evidence_fields,
                    confidence="moderate — deterministic rule on supplied model snapshot",
                )
            )

    precip = snapshot.weather_current.get("precipitation")
    if precip and precip.status == "valid" and isinstance(precip.value, (int, float)) and precip.value > 0:
        recommendations.append(
            RecommendationItem(
                action="Carry waterproof rain gear and plan buffer time for transit.",
                reason=f"Current modelled precipitation is {precip.value} {precip.unit or 'mm'} (weather_current.precipitation).",
                priority="medium" if precip.value < 7.5 else "high",
            )
        )

    upcoming_probs = [
        pt.precipitation_probability
        for pt in snapshot.hourly_forecast[:forecast_window_hours]
        if pt.precipitation_probability is not None
    ]
    if upcoming_probs and max(upcoming_probs) >= 50:
        recommendations.append(
            RecommendationItem(
                action=f"Check hourly rain timing before '{activity}' and carry compact rain protection.",
                reason=f"Hourly forecast shows up to {max(upcoming_probs)}% precipitation probability within the next {forecast_window_hours}h (hourly_forecast.precipitation_probability).",
                priority="medium",
            )
        )

    pm25 = snapshot.air_quality_current.get("pm2_5")
    if pm25 and pm25.status == "valid" and isinstance(pm25.value, (int, float)) and pm25.value > 15.0:
        recommendations.append(
            RecommendationItem(
                action="Consider reducing prolonged strenuous outdoor exertion or wearing a well-fitted mask if sensitive.",
                reason=f"Modelled hourly PM2.5 is {pm25.value} {pm25.unit or 'µg/m³'} (air_quality_current.pm2_5), above the WHO 24h reference of 15 µg/m³.",
                priority="medium" if pm25.value <= 35.0 else "high",
            )
        )

    if not recommendations:
        recommendations.append(
            RecommendationItem(
                action=f"Proceed with standard planning for '{activity}' and verify local conditions before departure.",
                reason="Supplied deterministic weather and modelled air-quality indicators are within baseline advisory bounds; local street-level anomalies are not captured.",
                priority="low",
            )
        )

    temp = snapshot.weather_current.get("temperature_2m")
    temp_str = (
        f"{temp.value} {temp.unit}" if temp and temp.value is not None else "Unavailable"
    )
    pm25_str = (
        f"{pm25.value} {pm25.unit}" if pm25 and pm25.value is not None else "Unavailable"
    )
    summary_prefix = (
        f"Deterministic assessment for question '{question}': "
        if question
        else "Deterministic environmental summary: "
    )
    summary = (
        f"{summary_prefix}For {snapshot.display_location}, current modelled temperature is {temp_str} "
        f"and Copernicus CAMS modelled PM2.5 is {pm25_str}. "
        f"Data quality is '{snapshot.data_quality.overall_status}'."
    )
    if question and any(
        term in question.lower()
        for term in ["traffic", "road", "closure", "flood", "metro", "police", "emergency"]
    ):
        summary += (
            " Live road traffic requires point selection or Traffic API configuration; confirmed flooding, metro schedules, and official civil emergency alerts are not integrated in CityShield AI."
        )

    limitations = list(snapshot.limitations)
    if snapshot.official_warning_status not in limitations:
        limitations.append(snapshot.official_warning_status)

    return StructuredAnalysisOutput(
        location=snapshot.display_location,
        summary=summary,
        conditions=conditions,
        concerns=concerns,
        recommendations=recommendations,
        limitations=limitations,
        data_quality=AnalysisDataQuality(
            missing_fields=list(snapshot.data_quality.missing_fields),
            stale_fields=list(snapshot.data_quality.stale_fields),
            overall_status=snapshot.data_quality.overall_status,
        ),
    )


def audit_evidence(
    snapshot: EnvironmentalSnapshot,
    structured_output: StructuredAnalysisOutput | None,
    raw_output: str | None = None,
) -> EvidenceAudit:
    """Audit cited evidence fields and missing-data disclosure against the snapshot."""
    known_fields: set[str] = {
        *(f"weather_current.{k}" for k in snapshot.weather_current.keys()),
        *(f"air_quality_current.{k}" for k in snapshot.air_quality_current.keys()),
        "hourly_forecast",
        "hourly_forecast.temperature_2m",
        "hourly_forecast.apparent_temperature",
        "hourly_forecast.relative_humidity_2m",
        "hourly_forecast.precipitation",
        "hourly_forecast.precipitation_probability",
        "hourly_forecast.wind_speed_10m",
        "hourly_forecast.pm2_5",
        "hourly_forecast.pm10",
        "hourly_forecast.european_aqi",
        "hourly_forecast.us_aqi",
        "official_warning_status",
    }
    short_aliases: set[str] = {
        *snapshot.weather_current.keys(),
        *snapshot.air_quality_current.keys(),
        "temperature",
        "rainfall",
        "precipitation",
        "humidity",
        "wind",
        "pm2_5",
        "pm10",
        "european_aqi",
        "us_aqi",
    }

    expected_missing = sorted(
        set(snapshot.data_quality.missing_fields)
        | set(snapshot.data_quality.invalid_fields)
        | set(snapshot.data_quality.stale_fields)
    )

    if structured_output is None:
        raw_lower = (raw_output or "").lower()
        disclosed = [
            f
            for f in expected_missing
            if f.lower() in raw_lower or f.split(".")[-1].lower() in raw_lower
        ]
        return EvidenceAudit(
            referenced_fields=[],
            verified_fields=[],
            unrecognized_fields=[],
            missing_fields_expected=expected_missing,
            missing_fields_disclosed=disclosed,
            missing_disclosure_complete=(
                len(expected_missing) == 0 or len(disclosed) == len(expected_missing)
            ),
        )

    referenced: list[str] = []
    for concern in structured_output.concerns:
        for ev in concern.evidence:
            if ev not in referenced:
                referenced.append(ev)

    verified: list[str] = []
    unrecognized: list[str] = []
    for ref in referenced:
        normalized = ref.strip()
        if normalized in known_fields or normalized in short_aliases:
            verified.append(normalized)
        else:
            unrecognized.append(normalized)

    disclosed_set = {item.lower() for item in structured_output.data_quality.missing_fields} | {
        item.lower() for item in structured_output.data_quality.stale_fields
    }
    limitations_text = " ".join(structured_output.limitations).lower()
    summary_text = structured_output.summary.lower()
    gap_markers = ("missing", "unavailable", "not available", "stale", "omitted", "failed", "absent")
    has_gap_context = any(marker in limitations_text or marker in summary_text for marker in gap_markers)

    disclosed: list[str] = []
    for field in expected_missing:
        field_low = field.lower()
        short_name = field_low.split(".")[-1]
        in_structured_dq = field_low in disclosed_set or short_name in disclosed_set
        mentioned_with_gap = has_gap_context and (
            field_low in limitations_text
            or short_name in limitations_text
            or (
                any(
                    f"{marker} {short_name}" in summary_text
                    or f"{short_name} is {marker}" in summary_text
                    or f"{short_name} {marker}" in summary_text
                    for marker in gap_markers
                )
            )
        )
        if in_structured_dq or mentioned_with_gap:
            disclosed.append(field)

    return EvidenceAudit(
        referenced_fields=referenced,
        verified_fields=verified,
        unrecognized_fields=unrecognized,
        missing_fields_expected=expected_missing,
        missing_fields_disclosed=disclosed,
        missing_disclosure_complete=(
            len(expected_missing) == 0 or len(disclosed) == len(expected_missing)
        ),
    )


class PromptService:
    """Renders prompt strategies, invokes the configured AI provider, and validates output."""

    def __init__(self, ai_provider: AIProvider) -> None:
        self.ai_provider = ai_provider

    @staticmethod
    def list_prompts() -> list[dict[str, str]]:
        return list(PROMPT_CATALOG.values())

    @staticmethod
    def render_prompt(
        strategy: PromptStrategy,
        snapshot: EnvironmentalSnapshot,
        activity: str,
        forecast_window_hours: int,
        question: str | None = None,
        conversation_history: list[dict[str, str]] | None = None,
    ) -> tuple[str, str, str]:
        context = build_prompt_context(snapshot, activity, forecast_window_hours)
        if strategy == "basic":
            sys_p, usr_p = basic_prompt.render_basic_prompt(context, question=question)
            return basic_prompt.PROMPT_VERSION, sys_p, usr_p
        if strategy == "structured":
            sys_p, usr_p = structured_prompt.render_structured_prompt(
                context, question=question
            )
            return structured_prompt.PROMPT_VERSION, sys_p, usr_p
        sys_p, usr_p = evidence_grounded_prompt.render_evidence_grounded_prompt(
            context,
            question=question,
            conversation_history=conversation_history,
        )
        return evidence_grounded_prompt.PROMPT_VERSION, sys_p, usr_p

    def run_analysis(
        self,
        request: AnalyzeRequest,
        snapshot: EnvironmentalSnapshot,
    ) -> AnalyzeResponse:
        history_dicts = [t.model_dump() for t in request.conversation_history]
        prompt_version, system_prompt, user_prompt = self.render_prompt(
            strategy=request.strategy,
            snapshot=snapshot,
            activity=request.activity,
            forecast_window_hours=request.forecast_window_hours,
            question=request.question,
            conversation_history=history_dicts,
        )
        analysis_id = f"ana_{uuid.uuid4().hex[:12]}"
        fallback = build_deterministic_fallback(
            snapshot=snapshot,
            activity=request.activity,
            forecast_window_hours=request.forecast_window_hours,
            question=request.question,
        )

        if not self.ai_provider.is_configured:
            return AnalyzeResponse(
                analysis_id=analysis_id,
                snapshot_id=snapshot.snapshot_id,
                snapshot_timestamp=snapshot.retrieved_at,
                strategy=request.strategy,
                prompt_version=prompt_version,
                ai_executed=False,
                ai_provider=self.ai_provider.provider_name,
                model=None,
                status="provider_unconfigured",
                message=(
                    "AI provider is not configured on the backend (OPENAI_API_KEY not set). "
                    "No AI model executed; displaying deterministic rule-based environmental summary."
                ),
                execution_duration_ms=0,
                validation_passed=False,
                validation_errors=["AI provider unconfigured; structured AI validation not performed."],
                repair_attempted=False,
                rendered_prompt={
                    "system_prompt": system_prompt,
                    "user_prompt": user_prompt,
                },
                raw_output=None,
                structured_output=None,
                deterministic_fallback=fallback,
                evidence_audit=audit_evidence(snapshot, None, None),
            )

        expect_json = request.strategy in {"structured", "evidence_grounded"}
        start_time = time.perf_counter()
        repair_attempted = False
        validation_errors: list[str] = []
        raw_output: str | None = None
        model_used: str | None = self.ai_provider.model_name

        try:
            ai_res = self.ai_provider.generate(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                expect_json=expect_json,
            )
            raw_output = ai_res.content
            model_used = ai_res.model
        except AIProviderError as exc:
            elapsed_ms = int((time.perf_counter() - start_time) * 1000)
            return AnalyzeResponse(
                analysis_id=analysis_id,
                snapshot_id=snapshot.snapshot_id,
                snapshot_timestamp=snapshot.retrieved_at,
                strategy=request.strategy,
                prompt_version=prompt_version,
                ai_executed=False,
                ai_provider=self.ai_provider.provider_name,
                model=model_used,
                status="ai_error_fallback",
                message=(
                    f"AI provider call failed ({exc.message}). "
                    "Showing deterministic fallback analysis."
                ),
                execution_duration_ms=elapsed_ms,
                validation_passed=False,
                validation_errors=[exc.message],
                repair_attempted=False,
                rendered_prompt={
                    "system_prompt": system_prompt,
                    "user_prompt": user_prompt,
                },
                raw_output=None,
                structured_output=None,
                deterministic_fallback=fallback,
                evidence_audit=audit_evidence(snapshot, None, None),
            )

        structured_output: StructuredAnalysisOutput | None = None
        parsed_dict = extract_json_candidate(raw_output)
        if parsed_dict is not None:
            try:
                structured_output = StructuredAnalysisOutput.model_validate(parsed_dict)
            except ValidationError as exc:
                validation_errors = [
                    f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}"
                    for err in exc.errors()
                ]
        else:
            validation_errors = [
                "Model output is plain prose or invalid JSON; does not match StructuredAnalysisOutput schema."
            ]

        # Attempt one bounded repair only for structured strategies
        if structured_output is None and expect_json:
            repair_attempted = True
            repair_user_prompt = (
                "Your previous response failed JSON schema validation with these errors:\n"
                f"{json.dumps(validation_errors)}\n\n"
                "Repair ONLY the formatting/schema errors using ONLY facts present in your previous response "
                "and the original context. Return valid JSON matching the exact schema.\n\n"
                f"Previous output:\n{raw_output}"
            )
            try:
                repair_res = self.ai_provider.generate(
                    system_prompt=system_prompt,
                    user_prompt=repair_user_prompt,
                    expect_json=True,
                    temperature=0.0,
                )
                raw_output = repair_res.content
                repaired_dict = extract_json_candidate(raw_output)
                if repaired_dict is not None:
                    structured_output = StructuredAnalysisOutput.model_validate(
                        repaired_dict
                    )
                    validation_errors = []
            except (AIProviderError, ValidationError) as exc:
                validation_errors.append(f"Repair attempt failed: {exc}")

        elapsed_ms = int((time.perf_counter() - start_time) * 1000)
        validation_passed = structured_output is not None
        status = (
            "completed"
            if (validation_passed or request.strategy == "basic")
            else "validation_failed"
        )
        message = None
        if status == "validation_failed":
            message = (
                "AI output did not satisfy the validated structured schema after one repair attempt; "
                "deterministic fallback analysis is included."
            )

        return AnalyzeResponse(
            analysis_id=analysis_id,
            snapshot_id=snapshot.snapshot_id,
            snapshot_timestamp=snapshot.retrieved_at,
            strategy=request.strategy,
            prompt_version=prompt_version,
            ai_executed=True,
            ai_provider=self.ai_provider.provider_name,
            model=model_used,
            status=status,
            message=message,
            execution_duration_ms=elapsed_ms,
            validation_passed=validation_passed,
            validation_errors=validation_errors,
            repair_attempted=repair_attempted,
            rendered_prompt={
                "system_prompt": system_prompt,
                "user_prompt": user_prompt,
            },
            raw_output=raw_output,
            structured_output=structured_output,
            deterministic_fallback=fallback if not validation_passed else None,
            evidence_audit=audit_evidence(snapshot, structured_output, raw_output),
        )
