from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

from app import create_app
from app.services.traffic_service import TrafficService
from app.tests.conftest import (
    make_test_settings,
    sample_air_quality_api_response,
    sample_weather_api_response,
)
from app.utils.logging import redact_secrets


def test_environment_point_endpoint_returns_coordinate_specific_snapshot(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    container = app.extensions["cityshield"]

    weather_mock = MagicMock()
    weather_mock.SOURCE_NAME = "Open-Meteo Weather Forecast API"
    weather_mock.fetch_weather.return_value = sample_weather_api_response(minutes_ago=4)
    aq_mock = MagicMock()
    aq_mock.SOURCE_NAME = "Open-Meteo Air Quality API (Copernicus CAMS Model)"
    aq_mock.fetch_air_quality.return_value = sample_air_quality_api_response(minutes_ago=4)

    container["environment_service"].weather_service = weather_mock
    container["environment_service"].air_quality_service = aq_mock

    client = app.test_client()

    # Missing coordinates returns validation error
    bad_res = client.get("/api/environment/point?latitude=12.9716")
    assert bad_res.status_code == 400

    res = client.get(
        "/api/environment/point?latitude=12.9765&longitude=77.5993&label=Cubbon%20Park&feature_type=park"
    )
    assert res.status_code == 200
    data = res.get_json()
    assert data["selected_coordinates"]["latitude"] == 12.9765
    assert data["selected_coordinates"]["longitude"] == 77.5993
    assert data["selected_coordinates"]["label"] == "Cubbon Park"
    assert data["selected_coordinates"]["feature_type"] == "park"
    assert "not direct physical ground sensor measurements" in data["coordinate_notice"]
    assert data["weather_current"]["temperature_2m"]["value"] == 26.2


def test_traffic_endpoints_unconfigured_report_required_without_fake_data(tmp_path: Path):
    settings = make_test_settings(tmp_path, tomtom_api_key="")
    app = create_app(settings=settings)
    client = app.test_client()

    h_res = client.get("/api/traffic/health")
    assert h_res.status_code == 200
    assert h_res.get_json()["configured"] is False
    assert h_res.get_json()["status"] == "unconfigured"

    seg_res = client.get("/api/traffic/segment?latitude=12.9716&longitude=77.5946")
    assert seg_res.status_code == 200
    seg_data = seg_res.get_json()
    assert seg_data["configured"] is False
    assert seg_data["status"] == "provider_unconfigured"
    assert seg_data["current_speed_kmh"] is None
    assert seg_data["relative_speed"] is None
    assert "configuration required" in seg_data["message"].lower()

    inc_res = client.get("/api/traffic/incidents?latitude=12.9716&longitude=77.5946")
    assert inc_res.status_code == 200
    assert inc_res.get_json()["incidents"] == []
    assert inc_res.get_json()["status"] == "provider_unconfigured"

    tile_res = client.get("/api/traffic/flow/tiles/14/11723/7596")
    assert tile_res.status_code == 503


def test_traffic_endpoints_with_mocked_tomtom_orbis_contracts(tmp_path: Path):
    settings = make_test_settings(tmp_path, tomtom_api_key="tomtom-secret-demo-key")
    mock_session = MagicMock()

    seg_resp = MagicMock()
    seg_resp.status_code = 200
    seg_resp.json.return_value = {
        "flowSegmentData": {
            "frc": "FRC2",
            "currentSpeed": 24,
            "freeFlowSpeed": 48,
            "currentTravelTime": 120,
            "freeFlowTravelTime": 60,
            "confidence": 0.87,
            "roadClosure": False,
        }
    }

    inc_resp = MagicMock()
    inc_resp.status_code = 200
    inc_resp.json.return_value = {
        "incidents": [
            {
                "id": "inc_blr_01",
                "geometry": {"type": "Point", "coordinates": [77.595, 12.972]},
                "properties": {
                    "magnitudeOfDelay": 2,
                    "from": "Kasturba Road",
                    "to": "MG Road",
                    "events": [{"description": "Slow traffic due to lane closure", "code": 101}],
                    "roadNumbers": ["NH44"],
                },
            }
        ]
    }

    tile_resp = MagicMock()
    tile_resp.status_code = 200
    tile_resp.headers = {"Content-Type": "application/vnd.mapbox-vector-tile"}
    tile_resp.content = b"\x1a\x02ok"

    def dispatch(url, params=None, timeout=None):
        assert params.get("key") == "tomtom-secret-demo-key"
        if "flowSegmentData" in url:
            return seg_resp
        if "incidentDetails" in url:
            return inc_resp
        return tile_resp

    mock_session.get.side_effect = dispatch

    app = create_app(settings=settings)
    app.extensions["cityshield"]["traffic_service"] = TrafficService(
        settings=settings, session=mock_session
    )
    client = app.test_client()

    seg_res = client.get(
        "/api/traffic/segment?latitude=12.9716&longitude=77.5946&road_name=Kasturba%20Road"
    )
    assert seg_res.status_code == 200
    seg = seg_res.get_json()
    assert seg["matched_road"] is True
    assert seg["current_speed_kmh"] == 24.0
    assert seg["free_flow_speed_kmh"] == 48.0
    assert seg["relative_speed"] == 0.5
    assert "CityShield-derived interpretation" in seg["condition_basis"]
    assert "tomtom-secret-demo-key" not in str(seg)

    inc_res = client.get("/api/traffic/incidents?latitude=12.9716&longitude=77.5946")
    assert inc_res.status_code == 200
    inc = inc_res.get_json()
    assert inc["count"] == 1
    assert inc["incidents"][0]["delay_magnitude"] == "moderate"
    assert "Kasturba Road" == inc["incidents"][0]["from_location"]

    tile_res = client.get("/api/traffic/flow/tiles/14/11723/7596")
    assert tile_res.status_code == 200
    assert tile_res.data == b"\x1a\x02ok"

    # Secret redaction must scrub key=... URL params
    assert (
        "[REDACTED]"
        in redact_secrets(
            "https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile/14/1/2?apiVersion=2&key=tomtom-secret-demo-key"
        )
    )
