from __future__ import annotations

from datetime import timedelta

from app.services.freshness_service import FreshnessService
from app.services.validation_service import ValidationService, validate_numeric
from app.tests.conftest import sample_air_quality_api_response, sample_weather_api_response
from app.utils.time_utils import parse_timestamp, to_iso_utc, utc_now


def test_validate_numeric_distinguishes_missing_from_zero():
    assert validate_numeric("precipitation", None) == (None, "missing")
    assert validate_numeric("precipitation", 0.0) == (0.0, "valid")
    assert validate_numeric("pm2_5", -12.0) == (None, "invalid")
    assert validate_numeric("pm2_5", float("nan")) == (None, "invalid")
    assert validate_numeric("relative_humidity_2m", 105) == (None, "invalid")
    assert validate_numeric("temperature_2m", True) == (None, "invalid")


def test_timestamp_parsing_with_timezone_and_offset():
    dt_ist = parse_timestamp("2026-12-02T11:30", timezone_name="Asia/Kolkata")
    assert dt_ist is not None
    assert to_iso_utc(dt_ist) == "2026-12-02T06:00:00Z"

    dt_offset = parse_timestamp("2026-12-02T11:30", utc_offset_seconds=19800)
    assert dt_offset is not None
    assert to_iso_utc(dt_offset) == "2026-12-02T06:00:00Z"


def test_stale_observation_detection():
    freshness = FreshnessService(stale_threshold_minutes=90)
    validation = ValidationService(freshness)
    unit_warnings: list[str] = []

    stale_weather = sample_weather_api_response(minutes_ago=180)
    stale_aq = sample_air_quality_api_response(minutes_ago=180)

    w_fields, _ = validation.normalize_weather_current(
        stale_weather, "Open-Meteo Weather", unit_warnings
    )
    aq_fields, _ = validation.normalize_air_quality_current(
        stale_aq, "Open-Meteo AQ", unit_warnings
    )
    hourly, _ = validation.merge_hourly_forecast(stale_weather, stale_aq, unit_warnings)
    dq, _, _ = validation.build_data_quality_and_rules(
        w_fields, aq_fields, hourly, unit_warnings
    )

    assert dq.freshness_status == "stale"
    assert "weather_current.temperature_2m" in dq.stale_fields
    assert "air_quality_current.pm2_5" in dq.stale_fields
    assert dq.overall_status == "partial"


def test_unexpected_units_and_missing_values_flagged():
    freshness = FreshnessService(stale_threshold_minutes=90)
    validation = ValidationService(freshness)
    unit_warnings: list[str] = []

    weather = sample_weather_api_response(minutes_ago=5)
    weather["current_units"]["temperature_2m"] = "°F"
    weather["current"]["precipitation"] = None

    aq = sample_air_quality_api_response(minutes_ago=5)
    aq["current"]["pm2_5"] = "invalid-str"

    w_fields, _ = validation.normalize_weather_current(
        weather, "Open-Meteo Weather", unit_warnings
    )
    aq_fields, _ = validation.normalize_air_quality_current(
        aq, "Open-Meteo AQ", unit_warnings
    )
    hourly, _ = validation.merge_hourly_forecast(weather, aq, unit_warnings)
    dq, rules, _ = validation.build_data_quality_and_rules(
        w_fields, aq_fields, hourly, unit_warnings
    )

    assert w_fields["precipitation"].value is None
    assert w_fields["precipitation"].status == "missing"
    assert aq_fields["pm2_5"].value is None
    assert aq_fields["pm2_5"].status == "invalid"
    assert "weather_current.precipitation" in dq.missing_fields
    assert "air_quality_current.pm2_5" in dq.invalid_fields
    assert len(dq.unit_warnings) >= 1
    assert any(r.rule_id == "precip_rate" and r.level == "unavailable" for r in rules)


def test_deterministic_rules_do_not_infer_flooding_on_heavy_rain():
    freshness = FreshnessService(stale_threshold_minutes=90)
    validation = ValidationService(freshness)
    unit_warnings: list[str] = []

    weather = sample_weather_api_response(minutes_ago=5)
    weather["current"]["precipitation"] = 22.5
    aq = sample_air_quality_api_response(minutes_ago=5)

    w_fields, _ = validation.normalize_weather_current(weather, "Weather", unit_warnings)
    aq_fields, _ = validation.normalize_air_quality_current(aq, "AQ", unit_warnings)
    hourly, _ = validation.merge_hourly_forecast(weather, aq, unit_warnings)
    _, rules, _ = validation.build_data_quality_and_rules(
        w_fields, aq_fields, hourly, unit_warnings
    )

    precip_rule = next(r for r in rules if r.rule_id == "precip_rate")
    assert precip_rule.level == "caution"
    assert "does not confirm urban flooding" in precip_rule.explanation.lower()
