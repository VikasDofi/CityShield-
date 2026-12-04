from __future__ import annotations

import threading
import uuid
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

from app.config import Settings
from app.schemas.environment import (
    EnvironmentalSnapshot,
    LocationCandidate,
    SourceStatus,
)
from app.services.air_quality_service import AirQualityService
from app.services.geocoding_service import DEFAULT_BENGALURU_LOCATION
from app.services.validation_service import ValidationService
from app.services.weather_service import WeatherService
from app.utils.errors import ExternalAPIError
from app.utils.time_utils import to_iso_utc, utc_now, utc_now_iso


class EnvironmentService:
    """Orchestrates weather & air-quality retrieval, validation, caching, and fallback."""

    def __init__(
        self,
        settings: Settings,
        weather_service: WeatherService,
        air_quality_service: AirQualityService,
        validation_service: ValidationService,
    ) -> None:
        self.settings = settings
        self.weather_service = weather_service
        self.air_quality_service = air_quality_service
        self.validation_service = validation_service
        self._cache: dict[tuple[float, float], tuple[EnvironmentalSnapshot, datetime]] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _cache_key(latitude: float, longitude: float) -> tuple[float, float]:
        return (round(latitude, 3), round(longitude, 3))

    def get_snapshot(
        self,
        location: LocationCandidate | None = None,
        force_refresh: bool = False,
    ) -> EnvironmentalSnapshot:
        """Retrieve a validated environmental snapshot with TTL caching and safe refresh fallback."""
        target = location or DEFAULT_BENGALURU_LOCATION
        key = self._cache_key(target.latitude, target.longitude)
        now = utc_now()

        with self._lock:
            cached_entry = self._cache.get(key)

        if not force_refresh and cached_entry is not None:
            cached_snapshot, expires_at = cached_entry
            if now < expires_at:
                returned = deepcopy(cached_snapshot)
                returned.is_cached = True
                cache_age = max(
                    0,
                    int((now - (expires_at - timedelta(seconds=self.settings.environment_cache_ttl_seconds))).total_seconds()),
                )
                for src in returned.sources.values():
                    src.is_cached = True
                    src.cache_age_seconds = cache_age
                return returned

        # Attempt live retrieval for weather & air quality independently
        weather_payload: dict[str, Any] | None = None
        aq_payload: dict[str, Any] | None = None
        weather_error: str | None = None
        aq_error: str | None = None
        retrieved_at = utc_now_iso()

        try:
            weather_payload = self.weather_service.fetch_weather(
                target.latitude, target.longitude
            )
        except ExternalAPIError as exc:
            weather_error = exc.message

        try:
            aq_payload = self.air_quality_service.fetch_air_quality(
                target.latitude, target.longitude
            )
        except ExternalAPIError as exc:
            aq_error = exc.message

        # Never silently overwrite previously successful response if both upstream sources fail
        if weather_payload is None and aq_payload is None:
            if cached_entry is not None:
                stale_snapshot, _ = cached_entry
                fallback = deepcopy(stale_snapshot)
                fallback.is_cached = True
                fallback.stale_fallback_used = True
                if "weather" in fallback.sources:
                    fallback.sources["weather"].available = False
                    fallback.sources["weather"].is_cached = True
                    fallback.sources["weather"].error_message = (
                        f"Live refresh failed ({weather_error}); displaying cached response from {fallback.retrieved_at}."
                    )
                if "air_quality" in fallback.sources:
                    fallback.sources["air_quality"].available = False
                    fallback.sources["air_quality"].is_cached = True
                    fallback.sources["air_quality"].error_message = (
                        f"Live refresh failed ({aq_error}); displaying cached response from {fallback.retrieved_at}."
                    )
                fallback.data_quality.notes.append(
                    f"Live refresh failed; returning previously cached snapshot from {fallback.retrieved_at}."
                )
                return fallback

            raise ExternalAPIError(
                "Both weather and air-quality services failed to respond and no cached snapshot is available.",
                status_code=502,
                details={
                    "weather_error": weather_error,
                    "air_quality_error": aq_error,
                },
            )

        unit_warnings: list[str] = []
        weather_fields, weather_ts = self.validation_service.normalize_weather_current(
            weather_payload,
            self.weather_service.SOURCE_NAME,
            unit_warnings,
        )
        aq_fields, aq_ts = self.validation_service.normalize_air_quality_current(
            aq_payload,
            self.air_quality_service.SOURCE_NAME,
            unit_warnings,
        )
        hourly_forecast, hourly_units = self.validation_service.merge_hourly_forecast(
            weather_payload, aq_payload, unit_warnings
        )
        data_quality, rules, limitations = (
            self.validation_service.build_data_quality_and_rules(
                weather_fields, aq_fields, hourly_forecast, unit_warnings
            )
        )

        # Update location timezone if upstream reported one and candidate lacked it
        resolved_location = target.model_copy()
        if not resolved_location.timezone:
            resolved_location.timezone = (
                (weather_payload or {}).get("timezone")
                or (aq_payload or {}).get("timezone")
            )

        if weather_error:
            limitations.append(f"Weather API error during retrieval: {weather_error}")
        if aq_error:
            limitations.append(f"Air Quality API error during retrieval: {aq_error}")

        expires_at = now + timedelta(
            seconds=self.settings.environment_cache_ttl_seconds
        )
        snapshot = EnvironmentalSnapshot(
            snapshot_id=f"snap_{uuid.uuid4().hex[:12]}",
            location=resolved_location,
            display_location=resolved_location.display_name,
            retrieved_at=retrieved_at,
            is_cached=False,
            cache_expires_at=to_iso_utc(expires_at),
            stale_fallback_used=False,
            weather_current=weather_fields,
            air_quality_current=aq_fields,
            hourly_forecast=hourly_forecast,
            hourly_units=hourly_units,
            sources={
                "weather": SourceStatus(
                    source_name=self.weather_service.SOURCE_NAME,
                    endpoint=self.settings.weather_api_url,
                    available=weather_payload is not None,
                    retrieved_at=retrieved_at,
                    data_timestamp=weather_ts,
                    is_cached=False,
                    cache_age_seconds=0,
                    data_type="modelled_current + forecast",
                    error_message=weather_error,
                ),
                "air_quality": SourceStatus(
                    source_name=self.air_quality_service.SOURCE_NAME,
                    endpoint=self.settings.air_quality_api_url,
                    available=aq_payload is not None,
                    retrieved_at=retrieved_at,
                    data_timestamp=aq_ts,
                    is_cached=False,
                    cache_age_seconds=0,
                    data_type="modelled_current + forecast (Copernicus CAMS)",
                    error_message=aq_error,
                ),
            },
            data_quality=data_quality,
            deterministic_rules=rules,
            limitations=limitations,
            official_warning_status=(
                "Unavailable — no official municipal disaster, traffic, flood, or national meteorological warning feed is connected."
            ),
        )

        with self._lock:
            self._cache[key] = (deepcopy(snapshot), expires_at)

        return snapshot

    def clear_cache(self) -> None:
        """Clear in-memory environmental cache."""
        with self._lock:
            self._cache.clear()

    def get_last_successful_timestamp(self) -> str | None:
        """Return the most recent retrieval timestamp stored in the cache."""
        with self._lock:
            if not self._cache:
                return None
            timestamps = [snap.retrieved_at for snap, _ in self._cache.values()]
            return max(timestamps) if timestamps else None
