from __future__ import annotations

from typing import Any

import requests

from app.config import Settings
from app.services.http_client import fetch_json_with_retries

CURRENT_WEATHER_VARIABLES = [
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "precipitation",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
    "wind_direction_10m",
]

HOURLY_WEATHER_VARIABLES = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "precipitation",
    "precipitation_probability",
    "wind_speed_10m",
    "weather_code",
]


class WeatherService:
    """Client for Open-Meteo Weather Forecast API."""

    SOURCE_NAME = "Open-Meteo Weather Forecast API"

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session

    def fetch_weather(self, latitude: float, longitude: float) -> dict[str, Any]:
        """Retrieve current and hourly forecast weather data for coordinates."""
        return fetch_json_with_retries(
            url=self.settings.weather_api_url,
            params={
                "latitude": round(latitude, 4),
                "longitude": round(longitude, 4),
                "current": ",".join(CURRENT_WEATHER_VARIABLES),
                "hourly": ",".join(HOURLY_WEATHER_VARIABLES),
                "timezone": "auto",
                "forecast_days": 2,
                "temperature_unit": "celsius",
                "wind_speed_unit": "kmh",
                "precipitation_unit": "mm",
            },
            source_name=self.SOURCE_NAME,
            timeout_seconds=self.settings.request_timeout_seconds,
            max_retries=self.settings.request_max_retries,
            session=self.session,
        )
