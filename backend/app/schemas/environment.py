from __future__ import annotations

from typing import Literal, Union

from pydantic import BaseModel, Field


class LocationCandidate(BaseModel):
    """Geocoded location descriptor returned by Open-Meteo or user selection."""

    id: int | None = None
    name: str
    admin1: str | None = None
    country: str
    country_code: str | None = None
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    timezone: str | None = None
    elevation: float | None = None
    population: int | None = None

    @property
    def display_name(self) -> str:
        parts = [self.name]
        if self.admin1 and self.admin1.lower() != self.name.lower():
            parts.append(self.admin1)
        if self.country:
            parts.append(self.country)
        return ", ".join(parts)


class MetricField(BaseModel):
    """Single validated environmental indicator with provenance and quality status."""

    key: str
    label: str
    value: Union[float, int, str, None] = None
    unit: str | None = None
    data_type: Literal[
        "observation",
        "modelled_current",
        "forecast",
        "derived",
        "unavailable",
    ]
    timestamp: str | None = None
    source: str
    status: Literal["valid", "missing", "stale", "invalid"]
    note: str | None = None


class HourlyForecastPoint(BaseModel):
    """Single aligned hourly forecast point combining weather and modelled air quality."""

    time: str
    temperature_2m: float | None = None
    apparent_temperature: float | None = None
    relative_humidity_2m: float | None = None
    precipitation: float | None = None
    precipitation_probability: float | None = None
    wind_speed_10m: float | None = None
    weather_code: int | None = None
    pm2_5: float | None = None
    pm10: float | None = None
    european_aqi: float | None = None
    us_aqi: float | None = None


class SourceStatus(BaseModel):
    """Provenance and availability status for an upstream data provider."""

    source_name: str
    endpoint: str
    available: bool
    retrieved_at: str
    data_timestamp: str | None = None
    is_cached: bool = False
    cache_age_seconds: int | None = None
    data_type: str
    error_message: str | None = None


class DataQualitySummary(BaseModel):
    """Deterministic assessment of snapshot completeness, validity, and freshness."""

    overall_status: Literal["valid", "partial", "unavailable"]
    missing_fields: list[str] = Field(default_factory=list)
    stale_fields: list[str] = Field(default_factory=list)
    invalid_fields: list[str] = Field(default_factory=list)
    unit_warnings: list[str] = Field(default_factory=list)
    freshness_status: Literal["fresh", "stale", "unknown"]
    notes: list[str] = Field(default_factory=list)


class DeterministicRuleAssessment(BaseModel):
    """Transparent deterministic threshold interpretation grounded in documented guidance."""

    rule_id: str
    indicator: str
    level: Literal["info", "advisory", "caution", "unavailable"]
    headline: str
    explanation: str
    evidence_fields: list[str] = Field(default_factory=list)
    threshold_reference: str
    source_guidance: str


class EnvironmentalSnapshot(BaseModel):
    """Validated, normalized environmental intelligence snapshot for a location."""

    snapshot_id: str
    location: LocationCandidate
    display_location: str
    retrieved_at: str
    is_cached: bool = False
    cache_expires_at: str | None = None
    stale_fallback_used: bool = False
    weather_current: dict[str, MetricField]
    air_quality_current: dict[str, MetricField]
    hourly_forecast: list[HourlyForecastPoint] = Field(default_factory=list)
    hourly_units: dict[str, str] = Field(default_factory=dict)
    sources: dict[str, SourceStatus]
    data_quality: DataQualitySummary
    deterministic_rules: list[DeterministicRuleAssessment] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    official_warning_status: str
