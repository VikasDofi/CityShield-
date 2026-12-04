from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from app import create_app
from app.schemas.environment import LocationCandidate
from app.services.ai_service import OpenAICompatibleProvider
from app.services.traffic_service import TrafficService
from app.tests.conftest import (
    make_test_settings,
    sample_air_quality_api_response,
    sample_weather_api_response,
)


def _wire_mocked_environment(app, *, aq_unavailable: bool = False):
    container = app.extensions["cityshield"]

    weather_mock = MagicMock()
    weather_mock.SOURCE_NAME = "Open-Meteo Weather Forecast API"
    weather_mock.fetch_weather.return_value = sample_weather_api_response(minutes_ago=5)

    aq_mock = MagicMock()
    aq_mock.SOURCE_NAME = "Open-Meteo Air Quality API (Copernicus CAMS Model)"
    if aq_unavailable:
        aq_mock.fetch_air_quality.return_value = {}
    else:
        aq_mock.fetch_air_quality.return_value = sample_air_quality_api_response(minutes_ago=5)

    geo_mock = MagicMock()

    def search_city(query: str, count: int = 8):
        q = query.strip().lower()
        if "mumbai" in q:
            return [
                LocationCandidate(
                    id=1275339,
                    name="Mumbai",
                    admin1="Maharashtra",
                    country="India",
                    country_code="IN",
                    latitude=19.076,
                    longitude=72.8777,
                    timezone="Asia/Kolkata",
                )
            ]
        return [
            LocationCandidate(
                id=1277333,
                name="Bengaluru",
                admin1="Karnataka",
                country="India",
                country_code="IN",
                latitude=12.9716,
                longitude=77.5946,
                timezone="Asia/Kolkata",
            )
        ]

    geo_mock.search_locations.side_effect = search_city

    container["environment_service"].weather_service = weather_mock
    container["environment_service"].air_quality_service = aq_mock
    container["geocoding_service"] = geo_mock
    container["assistant_service"].geocoding_service = geo_mock


def test_assistant_all_12_mandatory_questions_receive_specific_direct_answers(tmp_path: Path):
    settings = make_test_settings(tmp_path, openai_api_key="", tomtom_api_key="")
    app = create_app(settings=settings)
    _wire_mocked_environment(app)
    client = app.test_client()

    # Configure mocked traffic only cleanly in half or test unconfigured directly first:
    mandatory_cases = [
        ("What is the weather right now?", "weather_current", "get_current_weather", "26.2°C"),
        ("Will it rain this evening?", "weather_forecast", "get_weather_forecast", "rain"),
        ("Should I carry an umbrella?", "recommendation", "get_weather_forecast", "umbrella"),
        ("What does AQI mean?", "educational", "get_air_quality", "Air Quality Index"),
        ("Is the air quality good today?", "air_quality", "get_air_quality", "Air quality"),
        ("Explain PM2.5 in simple terms.", "educational", "get_air_quality", "2.5 micrometres"),
        ("Is there traffic near my selected location?", "traffic", "get_traffic", "Road information unavailable"),
        ("What building did I click?", "building_location", "get_building_information", "haven't clicked"),
        ("Compare Bengaluru and Mumbai.", "comparison", "compare_locations", "Mumbai"),
        ("What should I do before going outside?", "recommendation", "get_current_weather", "Before going outside"),
        ("Why is air-quality data unavailable?", "data_sources", "get_data_sources", "Copernicus CAMS"),
        ("How recently was the data updated?", "data_sources", "get_data_sources", "fresh"),
    ]

    answers_seen: set[str] = set()
    for question, expected_intent, expected_tool, expected_substring in mandatory_cases:
        res = client.post(
            "/api/assistant/chat",
            json={"message": question},
        )
        assert res.status_code == 200, f"Failed for {question}: {res.get_json()}"
        body = res.get_json()
        assert body["intent"] == expected_intent, f"Unexpected intent for {question}: {body}"
        tool_names = [t["tool_name"] for t in body["tools_used"]]
        assert expected_tool in tool_names, f"Missing tool {expected_tool} for {question}: {tool_names}"
        assert expected_substring.lower() in body["answer"].lower(), (
            f"Expected '{expected_substring}' in answer for '{question}', got: {body['answer']}"
        )
        assert body["ai_mode"] == "tool_grounded_direct"
        assert body["ai_configured"] is False
        answers_seen.add(body["answer"])

    # Every single one of the 12 mandatory questions must yield a distinct, relevant answer
    assert len(answers_seen) == 12


def test_assistant_building_click_and_traffic_live_context(tmp_path: Path):
    settings = make_test_settings(tmp_path, tomtom_api_key="tomtom-test-secret")
    mock_session = MagicMock()
    seg_resp = MagicMock()
    seg_resp.status_code = 200
    seg_resp.json.return_value = {
        "flowSegmentData": {
            "frc": "FRC2",
            "currentSpeed": 22,
            "freeFlowSpeed": 45,
            "confidence": 0.9,
            "roadClosure": False,
        }
    }
    inc_resp = MagicMock()
    inc_resp.status_code = 200
    inc_resp.json.return_value = {"incidents": []}
    mock_session.get.side_effect = lambda url, **kw: (
        seg_resp if "flowSegmentData" in url else inc_resp
    )

    app = create_app(settings=settings)
    _wire_mocked_environment(app)
    live_traffic = TrafficService(settings=settings, session=mock_session)
    app.extensions["cityshield"]["traffic_service"] = live_traffic
    app.extensions["cityshield"]["assistant_service"].traffic_service = live_traffic
    client = app.test_client()

    # Unnamed clicked 3D building never gets fabricated name
    res_unnamed = client.post(
        "/api/assistant/chat",
        json={
            "message": "What building did I click?",
            "selected_point": {
                "latitude": 12.9742,
                "longitude": 77.6012,
                "feature_type": "building",
                "building_name": None,
                "building_type": "commercial",
                "height_m": 28.5,
                "levels": 8,
            },
        },
    )
    assert res_unnamed.status_code == 200
    b_unnamed = res_unnamed.get_json()
    assert "unnamed 3d building" in b_unnamed["answer"].lower()
    assert "28.5 m" in b_unnamed["answer"]
    assert "8 storeys" in b_unnamed["answer"]

    # Traffic query with active clicked road point -> citizen label "Slowing down"
    res_traffic = client.post(
        "/api/assistant/chat",
        json={
            "message": "Is there traffic near my selected location?",
            "selected_point": {
                "latitude": 12.9752,
                "longitude": 77.6066,
                "feature_type": "road",
                "road_name": "MG Road",
            },
        },
    )
    assert res_traffic.status_code == 200
    b_tr = res_traffic.get_json()
    assert "slowing down" in b_tr["answer"].lower()
    assert "mg road" in b_tr["answer"].lower()
    assert "tomtom-test-secret" not in str(b_tr)


def test_assistant_followup_context_and_unsupported_boundaries(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    _wire_mocked_environment(app)
    client = app.test_client()

    first = client.post(
        "/api/assistant/chat",
        json={"message": "Is the air quality good today?"},
    ).get_json()
    assert first["intent"] == "air_quality"

    followup = client.post(
        "/api/assistant/chat",
        json={
            "message": "What about Mumbai?",
            "session_context": first["session_context"],
        },
    ).get_json()
    assert followup["intent"] == "air_quality"
    assert "mumbai" in followup["answer"].lower()
    assert "mumbai" in followup["resolved_location"].lower()

    out_of_scope = client.post(
        "/api/assistant/chat",
        json={"message": "Check metro timings and official flood alerts right now"},
    ).get_json()
    assert out_of_scope["intent"] == "unsupported"
    assert "flood" in out_of_scope["answer"].lower()
    assert "metro" in out_of_scope["answer"].lower()


def test_openai_responses_api_function_tool_calling_roundtrip(tmp_path: Path):
    settings = make_test_settings(tmp_path, openai_api_key="sk-test-openai-key")
    provider = OpenAICompatibleProvider(
        api_key="sk-test-openai-key",
        model="gpt-4o-mini",
    )

    tool_call_item = SimpleNamespace(
        type="function_call",
        name="get_current_weather",
        arguments=json.dumps({"location_name": "Bengaluru"}),
        call_id="call_weather_1",
    )
    round1_resp = SimpleNamespace(
        id="resp_round_1",
        model="gpt-4o-mini",
        error=None,
        incomplete_details=None,
        output=[tool_call_item],
        output_text="",
    )
    final_json = json.dumps(
        {
            "intent": "weather_current",
            "answer": "It is currently 26.2°C in Bengaluru with light winds.",
            "why_it_matters": "Comfortable conditions for outdoor errands.",
            "recommended_actions": ["No rain gear needed right now."],
            "limitations_notice": "Open-Meteo modelled estimate.",
            "follow_up_suggestions": ["Will it rain this evening?"],
        }
    )
    round2_resp = SimpleNamespace(
        id="resp_round_2",
        model="gpt-4o-mini",
        error=None,
        incomplete_details=None,
        output=[],
        output_text=final_json,
    )

    mock_create = MagicMock(side_effect=[round1_resp, round2_resp])
    provider._client = SimpleNamespace(responses=SimpleNamespace(create=mock_create))

    app = create_app(settings=settings, ai_provider_override=provider)
    _wire_mocked_environment(app)
    client = app.test_client()

    res = client.post(
        "/api/assistant/chat",
        json={"message": "What is the weather right now?"},
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body["ai_mode"] == "openai_responses"
    assert body["ai_configured"] is True
    assert body["answer"] == "It is currently 26.2°C in Bengaluru with light winds."
    assert body["session_context"]["previous_response_id"] == "resp_round_2"
    assert mock_create.call_count == 2
    assert any(t["tool_name"] == "get_current_weather" for t in body["tools_used"])
    second_call_kwargs = mock_create.call_args_list[1].kwargs
    assert second_call_kwargs["previous_response_id"] == "resp_round_1"
    assert second_call_kwargs["input"][0]["type"] == "function_call_output"
    assert second_call_kwargs["input"][0]["call_id"] == "call_weather_1"


def test_traffic_citizen_simple_labels_cover_all_five_states():
    assert TrafficService.to_simple_condition_label("Flowing Traffic", "ok") == "Moving well"
    assert TrafficService.to_simple_condition_label("Slower Traffic", "ok") == "Slowing down"
    assert TrafficService.to_simple_condition_label("Severe Slowdown", "ok") == "Heavy traffic"
    assert TrafficService.to_simple_condition_label("Road Closure Confirmed", "ok") == "Road closed"
    assert (
        TrafficService.to_simple_condition_label("Provider Unconfigured", "provider_unconfigured")
        == "Road information unavailable"
    )
