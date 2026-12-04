from __future__ import annotations

from typing import Any

import requests

from app.config import Settings
from app.services.http_client import fetch_json_with_retries

CURRENT_AIR_QUALITY_VARIABLES = [
    "pm2_5",
    "pm10",
    "carbon_monoxide",
    "nitrogen_dioxide",
    "sulphur_dioxide",
    "ozone",
    "european_aqi",
    "us_aqi",
]

HOURLY_AIR_QUALITY_VARIABLES = [
    "pm2_5",
    "pm10",
    "european_aqi",
    "us_aqi",
]


class AirQualityService:
    """Client for Open-Meteo Air Quality API (Copernicus CAMS modelled output)."""

    SOURCE_NAME = "Open-Meteo Air Quality API (Copernicus CAMS Model)"

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session

    def fetch_air_quality(self, latitude: float, longitude: float) -> dict[str, Any]:
        """Retrieve modelled current and hourly air quality data for coordinates."""
        return fetch_json_with_retries(
            url=self.settings.air_quality_api_url,
            params={
                "latitude": round(latitude, 4),
                "longitude": round(longitude, 4),
                "current": ",".join(CURRENT_AIR_QUALITY_VARIABLES),
                "hourly": ",".join(HOURLY_AIR_QUALITY_VARIABLES),
                "timezone": "auto",
                "forecast_days": 2,
            },
            source_name=self.SOURCE_NAME,
            timeout_seconds=self.settings.request_timeout_seconds,
            max_retries=self.settings.request_max_retries,
            session=self.session,
        )
