from __future__ import annotations

from typing import Any

import requests

from app.config import Settings
from app.schemas.environment import LocationCandidate
from app.services.http_client import fetch_json_with_retries
from app.utils.errors import AppValidationError


DEFAULT_BENGALURU_LOCATION = LocationCandidate(
    id=1277333,
    name="Bengaluru",
    admin1="Karnataka",
    country="India",
    country_code="IN",
    latitude=12.9716,
    longitude=77.5946,
    timezone="Asia/Kolkata",
    elevation=920.0,
)


class GeocodingService:
    """Client for Open-Meteo Geocoding API."""

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session

    def search_locations(self, query: str, count: int = 8) -> list[LocationCandidate]:
        """Search locations matching query using Open-Meteo Geocoding API."""
        cleaned = (query or "").strip()
        if len(cleaned) < 2:
            raise AppValidationError(
                "Location query must contain at least 2 characters.",
                details={"field": "q"},
            )
        bounded_count = max(1, min(int(count), 15))
        payload = fetch_json_with_retries(
            url=self.settings.geocoding_api_url,
            params={
                "name": cleaned,
                "count": bounded_count,
                "language": "en",
                "format": "json",
            },
            source_name="Open-Meteo Geocoding API",
            timeout_seconds=self.settings.request_timeout_seconds,
            max_retries=self.settings.request_max_retries,
            session=self.session,
        )

        raw_results = payload.get("results") or []
        candidates: list[LocationCandidate] = []
        for item in raw_results:
            if not isinstance(item, dict):
                continue
            lat = item.get("latitude")
            lon = item.get("longitude")
            name = item.get("name")
            if lat is None or lon is None or not name:
                continue
            candidates.append(
                LocationCandidate(
                    id=item.get("id"),
                    name=str(name),
                    admin1=item.get("admin1"),
                    country=str(item.get("country") or "Unknown"),
                    country_code=item.get("country_code"),
                    latitude=float(lat),
                    longitude=float(lon),
                    timezone=item.get("timezone"),
                    elevation=(
                        float(item["elevation"])
                        if item.get("elevation") is not None
                        else None
                    ),
                    population=(
                        int(item["population"])
                        if item.get("population") is not None
                        else None
                    ),
                )
            )
        return candidates

    @staticmethod
    def parse_raw_payload(raw_results: list[dict[str, Any]]) -> list[LocationCandidate]:
        """Helper to normalize raw geocoding dicts into LocationCandidate objects."""
        return [
            LocationCandidate(
                id=item.get("id"),
                name=str(item["name"]),
                admin1=item.get("admin1"),
                country=str(item.get("country") or "Unknown"),
                country_code=item.get("country_code"),
                latitude=float(item["latitude"]),
                longitude=float(item["longitude"]),
                timezone=item.get("timezone"),
                elevation=item.get("elevation"),
                population=item.get("population"),
            )
            for item in raw_results
            if item.get("name")
            and item.get("latitude") is not None
            and item.get("longitude") is not None
        ]
