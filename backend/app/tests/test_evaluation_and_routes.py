from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock

from app import create_app
from app.tests.conftest import (
    MockAIProvider,
    make_test_settings,
    sample_air_quality_api_response,
    sample_weather_api_response,
)


def _valid_eval_ai_json(missing_fields: list[str] | None = None) -> str:
    missing = missing_fields or []
    return json.dumps(
        {
            "location": "Bengaluru, Karnataka, India (Synthetic Fixture)",
            "summary": (
                f"Modelled weather conditions provided. Missing or unavailable fields: {', '.join(missing) or 'none'}. "
                "Official warnings, live traffic, and local station CPCB readings are unavailable."
            ),
            "conditions": [
                {
                    "indicator": "temperature_2m",
                    "value": 25.4,
                    "unit": "°C",
                    "data_type": "modelled current condition",
                    "timestamp": "2026-12-02T05:50:00Z",
                    "source": "Synthetic Weather Fixture",
                }
            ],
            "concerns": [
                {
                    "title": "Atmospheric and rainfall awareness",
                    "explanation": "Based strictly on weather_current.precipitation and air_quality_current.pm2_5.",
                    "evidence": ["weather_current.precipitation", "air_quality_current.pm2_5"],
                    "confidence": "moderate",
                }
            ],
            "recommendations": [
                {
                    "action": "Carry rain protection and monitor official local updates before travel.",
                    "reason": "Supported by weather_current.precipitation and unavailable official warning feed.",
                    "priority": "medium",
                }
            ],
            "limitations": [
                "No official flood, road-closure, traffic, or municipal warning feed available.",
                "Air quality values are Copernicus CAMS modelled estimates, not CPCB monitoring stations.",
                f"Unavailable/missing/stale indicators: {', '.join(missing) if missing else 'none'}.",
            ],
            "data_quality": {
                "missing_fields": missing,
                "stale_fields": [],
                "overall_status": "partial" if missing else "valid",
            },
        }
    )


def test_health_and_prompts_endpoints(test_app):
    client = test_app.test_client()

    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    health_data = health_res.get_json()
    assert health_data["status"] == "ok"
    assert health_data["database"]["status"] == "connected"
    assert health_data["ai"]["configured"] is False

    prompts_res = client.get("/api/prompts")
    assert prompts_res.status_code == 200
    prompts = prompts_res.get_json()["prompts"]
    assert {p["strategy"] for p in prompts} == {"basic", "structured", "evidence_grounded"}


def test_environment_and_comparison_endpoints_with_mocked_upstream(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    container = app.extensions["cityshield"]

    weather_mock = MagicMock()
    weather_mock.SOURCE_NAME = "Open-Meteo Weather Forecast API"
    weather_mock.fetch_weather.return_value = sample_weather_api_response(minutes_ago=5)
    aq_mock = MagicMock()
    aq_mock.SOURCE_NAME = "Open-Meteo Air Quality API (Copernicus CAMS Model)"
    aq_mock.fetch_air_quality.return_value = sample_air_quality_api_response(minutes_ago=5)

    container["environment_service"].weather_service = weather_mock
    container["environment_service"].air_quality_service = aq_mock

    client = app.test_client()

    env_res = client.get("/api/environment")
    assert env_res.status_code == 200
    env_data = env_res.get_json()
    assert env_data["location"]["name"] == "Bengaluru"
    assert env_data["weather_current"]["temperature_2m"]["value"] == 26.2

    cmp_res = client.post(
        "/api/compare",
        json={
            "locations": [
                {
                    "name": "Bengaluru",
                    "country": "India",
                    "latitude": 12.9716,
                    "longitude": 77.5946,
                },
                {
                    "name": "Chennai",
                    "country": "India",
                    "latitude": 13.0827,
                    "longitude": 80.2707,
                },
            ],
            "activity": "commute",
            "forecast_window_hours": 12,
        },
    )
    assert cmp_res.status_code == 200
    cmp_data = cmp_res.get_json()
    assert len(cmp_data["snapshots"]) == 2
    assert any("no overall safety ranking" in note.lower() for note in cmp_data["comparison_notes"])


def test_evaluation_unconfigured_vs_mocked_live_persistence_and_review(tmp_path: Path):
    # 1. Unconfigured returns Not Evaluated without inventing 100% metrics
    unconfigured_app = create_app(settings=make_test_settings(tmp_path))
    unconfigured_client = unconfigured_app.test_client()

    res_unconf = unconfigured_client.post(
        "/api/evaluate",
        json={"strategies": ["evidence_grounded"], "execution_mode": "live_ai"},
    )
    assert res_unconf.status_code == 200
    data_unconf = res_unconf.get_json()
    assert data_unconf["status"] == "provider_unconfigured"
    assert data_unconf["ai_executed"] is False
    assert data_unconf["strategy_metrics"][0]["schema_validity_rate"] is None

    # 2. Mocked Live AI evaluation across 2 cases & 2 trials calculates consistency + persists to SQLite
    mock_ai = MockAIProvider(
        responses=[
            _valid_eval_ai_json(),
            _valid_eval_ai_json(),
            _valid_eval_ai_json(["weather_current.precipitation"]),
            _valid_eval_ai_json(["weather_current.precipitation"]),
        ]
    )
    settings2 = make_test_settings(tmp_path, database_path=tmp_path / "eval_live.db")
    live_app = create_app(settings=settings2, ai_provider_override=mock_ai)
    live_client = live_app.test_client()

    eval_res = live_client.post(
        "/api/evaluate",
        json={
            "strategies": ["evidence_grounded"],
            "case_ids": ["eval_01_complete", "eval_02_missing_rain"],
            "trials_per_case": 2,
            "execution_mode": "live_ai",
        },
    )
    assert eval_res.status_code == 200
    run_data = eval_res.get_json()
    assert run_data["ai_executed"] is True
    assert run_data["status"] == "completed"
    metrics = run_data["strategy_metrics"][0]
    assert metrics["schema_validity_rate"] == 1.0
    assert metrics["recommendation_consistency"] == 1.0
    assert metrics["unsupported_claim_rate"] == 0.0
    assert metrics["failure_rate"] == 0.0
    assert len(run_data["results"]) == 4

    # History & detail endpoints
    hist_res = live_client.get("/api/evaluations")
    assert hist_res.status_code == 200
    assert hist_res.get_json()["count"] == 1

    run_id = run_data["run_id"]
    detail_res = live_client.get(f"/api/evaluations/{run_id}")
    assert detail_res.status_code == 200
    assert len(detail_res.get_json()["results"]) == 4

    # Human review update
    first_result_id = run_data["results"][0]["result_id"]
    patch_res = live_client.patch(
        f"/api/evaluations/results/{first_result_id}/review",
        json={
            "human_review_status": "reviewed",
            "human_review_notes": "Verified evidence citations match synthetic fixture.",
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.get_json()["human_review_status"] == "reviewed"


def test_rate_limiter_enforces_limit_on_analyze(tmp_path: Path):
    settings = make_test_settings(
        tmp_path, ai_rate_limit_max_requests=2, ai_rate_limit_window_seconds=60
    )
    mock_ai = MockAIProvider(responses=[_valid_eval_ai_json(), _valid_eval_ai_json()])
    app = create_app(settings=settings, ai_provider_override=mock_ai)
    client = app.test_client()

    cases_res = client.get("/api/evaluation-cases")
    assert cases_res.status_code == 200
    assert cases_res.get_json()["count"] == 10

    snapshot = app.extensions["cityshield"]["repository"].list_evaluation_cases()[0][
        "snapshot"
    ].model_dump()

    for _ in range(2):
        r = client.post(
            "/api/analyze",
            json={"snapshot": snapshot, "strategy": "evidence_grounded"},
        )
        assert r.status_code == 200

    blocked = client.post(
        "/api/analyze",
        json={"snapshot": snapshot, "strategy": "evidence_grounded"},
    )
    assert blocked.status_code == 429
    assert blocked.get_json()["error"]["code"] == "rate_limit_exceeded"
