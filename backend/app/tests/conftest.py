from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from app import create_app
from app.config import Settings
from app.services.ai_service import AIProvider, AIProviderError, AIProviderResult
from app.utils.time_utils import to_iso_utc, utc_now


class MockAIProvider(AIProvider):
    """Deterministic mock AI provider for isolated unit and integration testing."""

    def __init__(
        self,
        responses: list[str] | None = None,
        raise_error: AIProviderError | None = None,
        configured: bool = True,
    ) -> None:
        self.provider_name = "mock-openai"
        self.model_name = "mock-gpt-4o-mini"
        self._responses = list(responses or [])
        self._raise_error = raise_error
        self._configured = configured
        self.calls: list[dict[str, Any]] = []

    @property
    def is_configured(self) -> bool:
        return self._configured

    def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
        temperature: float = 0.2,
    ) -> AIProviderResult:
        self.calls.append(
            {
                "system_prompt": system_prompt,
                "user_prompt": user_prompt,
                "expect_json": expect_json,
                "temperature": temperature,
            }
        )
        if self._raise_error is not None:
            raise self._raise_error
        content = self._responses.pop(0) if self._responses else "{}"
        return AIProviderResult(
            content=content,
            model=self.model_name,
            provider=self.provider_name,
        )


def make_test_settings(tmp_path: Path, **overrides: Any) -> Settings:
    defaults: dict[str, Any] = {
        "flask_env": "testing",
        "flask_debug": False,
        "host": "127.0.0.1",
        "port": 5000,
        "cors_origin": "http://localhost:5174,http://127.0.0.1:5174",
        "database_path": tmp_path / "test_cityshield.db",
        "secret_key": "test-secret-key-for-pytest-only",
        "session_cookie_httponly": True,
        "session_cookie_samesite": "Lax",
        "session_cookie_secure": False,
        "session_lifetime_days": 7,
        "request_timeout_seconds": 2.0,
        "request_max_retries": 1,
        "environment_cache_ttl_seconds": 300,
        "stale_data_threshold_minutes": 90,
        "diagnostics_cache_ttl_seconds": 60,
        "ai_rate_limit_max_requests": 50,
        "ai_rate_limit_window_seconds": 60,
        "auth_rate_limit_max_requests": 20,
        "auth_rate_limit_window_seconds": 60,
        "ai_provider": "openai",
        "openai_api_key": "",
        "openai_model": "gpt-4o-mini",
        "openai_base_url": None,
        "ai_timeout_seconds": 5.0,
    }
    defaults.update(overrides)
    return Settings(**defaults)


def sample_weather_api_response(minutes_ago: int = 10) -> dict[str, Any]:
    ts = (
        to_iso_utc(utc_now() - timedelta(minutes=minutes_ago)) or "2026-12-02T05:50:00Z"
    ).replace("Z", "")
    ts2 = (
        to_iso_utc(utc_now() + timedelta(hours=1)) or "2026-12-02T07:00:00Z"
    ).replace("Z", "")
    return {
        "latitude": 12.9716,
        "longitude": 77.5946,
        "timezone": "UTC",
        "utc_offset_seconds": 0,
        "current_units": {
            "temperature_2m": "°C",
            "relative_humidity_2m": "%",
            "apparent_temperature": "°C",
            "precipitation": "mm",
            "weather_code": "wmo code",
            "cloud_cover": "%",
            "wind_speed_10m": "km/h",
            "wind_direction_10m": "°",
        },
        "current": {
            "time": ts,
            "temperature_2m": 26.2,
            "relative_humidity_2m": 64,
            "apparent_temperature": 27.4,
            "precipitation": 1.2,
            "weather_code": 61,
            "cloud_cover": 80,
            "wind_speed_10m": 15.0,
            "wind_direction_10m": 230,
        },
        "hourly_units": {
            "temperature_2m": "°C",
            "apparent_temperature": "°C",
            "relative_humidity_2m": "%",
            "precipitation": "mm",
            "precipitation_probability": "%",
            "wind_speed_10m": "km/h",
            "weather_code": "wmo code",
        },
        "hourly": {
            "time": [ts, ts2],
            "temperature_2m": [26.2, 27.1],
            "apparent_temperature": [27.4, 28.0],
            "relative_humidity_2m": [64, 60],
            "precipitation": [1.2, 3.0],
            "precipitation_probability": [45, 70],
            "wind_speed_10m": [15.0, 18.0],
            "weather_code": [61, 63],
        },
    }


def sample_air_quality_api_response(minutes_ago: int = 10) -> dict[str, Any]:
    ts = (
        to_iso_utc(utc_now() - timedelta(minutes=minutes_ago)) or "2026-12-02T05:50:00Z"
    ).replace("Z", "")
    ts2 = (
        to_iso_utc(utc_now() + timedelta(hours=1)) or "2026-12-02T07:00:00Z"
    ).replace("Z", "")
    return {
        "latitude": 12.9716,
        "longitude": 77.5946,
        "timezone": "UTC",
        "utc_offset_seconds": 0,
        "current_units": {
            "pm2_5": "µg/m³",
            "pm10": "µg/m³",
            "carbon_monoxide": "µg/m³",
            "nitrogen_dioxide": "µg/m³",
            "sulphur_dioxide": "µg/m³",
            "ozone": "µg/m³",
            "european_aqi": "EAQI",
            "us_aqi": "USAQI",
        },
        "current": {
            "time": ts,
            "pm2_5": 22.4,
            "pm10": 41.0,
            "carbon_monoxide": 340.0,
            "nitrogen_dioxide": 26.0,
            "sulphur_dioxide": 7.1,
            "ozone": 62.0,
            "european_aqi": 38,
            "us_aqi": 72,
        },
        "hourly_units": {
            "pm2_5": "µg/m³",
            "pm10": "µg/m³",
            "european_aqi": "EAQI",
            "us_aqi": "USAQI",
        },
        "hourly": {
            "time": [ts, ts2],
            "pm2_5": [22.4, 24.0],
            "pm10": [41.0, 44.0],
            "european_aqi": [38, 42],
            "us_aqi": [72, 76],
        },
    }


@pytest.fixture
def test_app(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    app.config["TESTING"] = True
    return app
