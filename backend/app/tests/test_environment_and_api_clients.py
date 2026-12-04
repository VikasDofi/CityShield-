from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

import pytest
import requests

from app.services.air_quality_service import AirQualityService
from app.services.environment_service import EnvironmentService
from app.services.freshness_service import FreshnessService
from app.services.geocoding_service import DEFAULT_BENGALURU_LOCATION, GeocodingService
from app.services.http_client import fetch_json_with_retries
from app.services.validation_service import ValidationService
from app.services.weather_service import WeatherService
from app.tests.conftest import (
    make_test_settings,
    sample_air_quality_api_response,
    sample_weather_api_response,
)
from app.utils.errors import AppValidationError, ExternalAPIError


def test_geocoding_parses_results_and_validates_query(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    mock_session = MagicMock(spec=requests.Session)
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "results": [
            {
                "id": 1277333,
                "name": "Bengaluru",
                "admin1": "Karnataka",
                "country": "India",
                "country_code": "IN",
                "latitude": 12.97194,
                "longitude": 77.59369,
                "timezone": "Asia/Kolkata",
                "elevation": 920.0,
                "population": 5104047,
            }
        ]
    }
    mock_session.get.return_value = mock_resp

    geo = GeocodingService(settings=settings, session=mock_session)
    results = geo.search_locations("Bengaluru")
    assert len(results) == 1
    assert results[0].name == "Bengaluru"
    assert results[0].admin1 == "Karnataka"
    assert results[0].country == "India"

    with pytest.raises(AppValidationError):
        geo.search_locations("A")


def test_http_retries_on_timeout_then_succeeds(monkeypatch):
    monkeypatch.setattr("app.services.http_client.time.sleep", lambda _s: None)
    mock_session = MagicMock(spec=requests.Session)
    ok_resp = MagicMock()
    ok_resp.status_code = 200
    ok_resp.json.return_value = {"ok": True}

    mock_session.get.side_effect = [requests.Timeout("timed out"), ok_resp]
    data = fetch_json_with_retries(
        "https://example.test/api",
        params={},
        source_name="Test API",
        timeout_seconds=1.0,
        max_retries=1,
        session=mock_session,
    )
    assert data == {"ok": True}
    assert mock_session.get.call_count == 2


def test_http_raises_external_api_error_after_exhausting_timeouts(monkeypatch):
    monkeypatch.setattr("app.services.http_client.time.sleep", lambda _s: None)
    mock_session = MagicMock(spec=requests.Session)
    mock_session.get.side_effect = requests.Timeout("timed out")

    with pytest.raises(ExternalAPIError) as exc_info:
        fetch_json_with_retries(
            "https://example.test/api",
            params={},
            source_name="Test API",
            timeout_seconds=1.0,
            max_retries=1,
            session=mock_session,
        )
    assert exc_info.value.status_code == 504


def test_environment_service_preserves_cache_when_refresh_fails(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    weather_svc = MagicMock(spec=WeatherService)
    weather_svc.SOURCE_NAME = "Open-Meteo Weather Forecast API"
    weather_svc.fetch_weather.return_value = sample_weather_api_response(minutes_ago=5)

    aq_svc = MagicMock(spec=AirQualityService)
    aq_svc.SOURCE_NAME = "Open-Meteo Air Quality API (Copernicus CAMS Model)"
    aq_svc.fetch_air_quality.return_value = sample_air_quality_api_response(minutes_ago=5)

    validation = ValidationService(FreshnessService(stale_threshold_minutes=90))
    env_service = EnvironmentService(settings, weather_svc, aq_svc, validation)

    first = env_service.get_snapshot(DEFAULT_BENGALURU_LOCATION, force_refresh=False)
    assert first.is_cached is False
    assert first.stale_fallback_used is False
    assert first.weather_current["temperature_2m"].value == 26.2

    # Second call within TTL uses cache
    cached = env_service.get_snapshot(DEFAULT_BENGALURU_LOCATION, force_refresh=False)
    assert cached.is_cached is True
    assert cached.snapshot_id == first.snapshot_id

    # Force refresh fails for both sources -> previously cached snapshot must NOT be overwritten
    weather_svc.fetch_weather.side_effect = ExternalAPIError("Weather timeout", status_code=504)
    aq_svc.fetch_air_quality.side_effect = ExternalAPIError("AQ timeout", status_code=504)

    fallback = env_service.get_snapshot(DEFAULT_BENGALURU_LOCATION, force_refresh=True)
    assert fallback.snapshot_id == first.snapshot_id
    assert fallback.is_cached is True
    assert fallback.stale_fallback_used is True
    assert fallback.sources["weather"].available is False
    assert "cached response" in (fallback.sources["weather"].error_message or "").lower()


def test_environment_service_handles_partial_air_quality_failure(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    weather_svc = MagicMock(spec=WeatherService)
    weather_svc.SOURCE_NAME = "Open-Meteo Weather Forecast API"
    weather_svc.fetch_weather.return_value = sample_weather_api_response(minutes_ago=5)

    aq_svc = MagicMock(spec=AirQualityService)
    aq_svc.SOURCE_NAME = "Open-Meteo Air Quality API (Copernicus CAMS Model)"
    aq_svc.fetch_air_quality.side_effect = ExternalAPIError("AQ 503", status_code=503)

    validation = ValidationService(FreshnessService(stale_threshold_minutes=90))
    env_service = EnvironmentService(settings, weather_svc, aq_svc, validation)

    snap = env_service.get_snapshot(DEFAULT_BENGALURU_LOCATION)
    assert snap.sources["weather"].available is True
    assert snap.sources["air_quality"].available is False
    assert snap.air_quality_current["pm2_5"].value is None
    assert snap.air_quality_current["pm2_5"].status == "missing"
    assert snap.data_quality.overall_status == "partial"
