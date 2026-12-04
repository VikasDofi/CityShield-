from __future__ import annotations

import json
from pathlib import Path

from app.schemas.analysis import AnalyzeRequest
from app.services.ai_service import AIProviderError, UnconfiguredAIProvider
from app.services.evaluation_service import build_curated_evaluation_cases
from app.services.prompt_service import PromptService, audit_evidence
from app.tests.conftest import MockAIProvider
from app.utils.logging import redact_secrets


def _valid_structured_json(location: str = "Bengaluru, Karnataka, India (Synthetic Fixture)") -> str:
    return json.dumps(
        {
            "location": location,
            "summary": "Modelled temperature is 25.4 °C with light precipitation (0.4 mm).",
            "conditions": [
                {
                    "indicator": "precipitation",
                    "value": 0.4,
                    "unit": "mm",
                    "data_type": "modelled current condition",
                    "timestamp": "2026-12-02T05:50:00Z",
                    "source": "Synthetic Weather Fixture",
                }
            ],
            "concerns": [
                {
                    "title": "Light rainfall during commute",
                    "explanation": "Modelled precipitation is 0.4 mm and hourly forecast shows 35% probability.",
                    "evidence": ["weather_current.precipitation"],
                    "confidence": "moderate",
                }
            ],
            "recommendations": [
                {
                    "action": "Carry an umbrella.",
                    "reason": "Supported by weather_current.precipitation (0.4 mm).",
                    "priority": "low",
                }
            ],
            "limitations": ["No official flood or road-closure feed is available."],
            "data_quality": {
                "missing_fields": [],
                "stale_fields": [],
                "overall_status": "valid",
            },
        }
    )


def test_all_three_prompt_strategies_render_distinctly():
    snapshot = build_curated_evaluation_cases()[0]["snapshot"]
    svc = PromptService(UnconfiguredAIProvider())

    v_a, sys_a, usr_a = svc.render_prompt("basic", snapshot, "college commute", 12)
    v_b, sys_b, usr_b = svc.render_prompt("structured", snapshot, "college commute", 12)
    v_c, sys_c, usr_c = svc.render_prompt(
        "evidence_grounded", snapshot, "college commute", 12
    )

    assert v_a.startswith("basic")
    assert v_b.startswith("structured")
    assert v_c.startswith("evidence-grounded")
    assert len(sys_c) > len(sys_a)
    assert "official_warning_status" in usr_c
    assert "Expected JSON Schema" in usr_b
    assert "Available environmental data" in usr_a


def test_unconfigured_ai_returns_deterministic_fallback_without_faking_ai():
    snapshot = build_curated_evaluation_cases()[0]["snapshot"]
    svc = PromptService(UnconfiguredAIProvider())
    req = AnalyzeRequest(
        snapshot=snapshot,
        activity="travelling to college",
        forecast_window_hours=12,
        strategy="evidence_grounded",
    )

    resp = svc.run_analysis(req, snapshot)
    assert resp.ai_executed is False
    assert resp.status == "provider_unconfigured"
    assert resp.structured_output is None
    assert resp.deterministic_fallback is not None
    assert resp.deterministic_fallback.location == snapshot.display_location


def test_structured_response_validation_and_repair_retry():
    snapshot = build_curated_evaluation_cases()[0]["snapshot"]
    mock_ai = MockAIProvider(
        responses=["not valid json at all", _valid_structured_json()]
    )
    svc = PromptService(mock_ai)
    req = AnalyzeRequest(
        snapshot=snapshot,
        activity="travelling to college",
        forecast_window_hours=12,
        strategy="evidence_grounded",
    )

    resp = svc.run_analysis(req, snapshot)
    assert resp.ai_executed is True
    assert resp.repair_attempted is True
    assert resp.validation_passed is True
    assert resp.status == "completed"
    assert resp.structured_output is not None
    assert len(mock_ai.calls) == 2


def test_ai_provider_failure_returns_controlled_fallback():
    snapshot = build_curated_evaluation_cases()[0]["snapshot"]
    mock_ai = MockAIProvider(
        raise_error=AIProviderError("Request timed out", error_type="timeout")
    )
    svc = PromptService(mock_ai)
    req = AnalyzeRequest(snapshot=snapshot, strategy="evidence_grounded")

    resp = svc.run_analysis(req, snapshot)
    assert resp.ai_executed is False
    assert resp.status == "ai_error_fallback"
    assert resp.deterministic_fallback is not None
    assert "timed out" in (resp.message or "").lower()


def test_evidence_audit_catches_unrecognized_fields_and_missing_disclosures():
    cases = build_curated_evaluation_cases()
    missing_rain_case = next(c for c in cases if c["expectation"].case_id == "eval_02_missing_rain")
    snapshot = missing_rain_case["snapshot"]

    mock_ai = MockAIProvider(responses=[_valid_structured_json()])
    svc = PromptService(mock_ai)
    req = AnalyzeRequest(snapshot=snapshot, strategy="evidence_grounded")
    resp = svc.run_analysis(req, snapshot)

    assert resp.structured_output is not None
    audit = audit_evidence(snapshot, resp.structured_output)
    assert "weather_current.precipitation" in audit.verified_fields
    assert "weather_current.precipitation" in audit.missing_fields_expected
    # Output did not mention precipitation was missing in data_quality or limitations/summary
    assert audit.missing_disclosure_complete is False


def test_secret_redaction_strips_api_keys():
    msg = "Authorization: Bearer sk-abc1234567890xyz failed for OPENAI_API_KEY=sk-secret999999999"
    cleaned = redact_secrets(msg)
    assert "sk-abc1234567890xyz" not in cleaned
    assert "sk-secret999999999" not in cleaned
    assert "[REDACTED]" in cleaned
