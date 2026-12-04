from __future__ import annotations

import math
from typing import Any

from app.schemas.environment import (
    DataQualitySummary,
    DeterministicRuleAssessment,
    HourlyForecastPoint,
    MetricField,
)
from app.services.freshness_service import FreshnessService
from app.utils.time_utils import to_iso_utc, parse_timestamp

WMO_WEATHER_CODES: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}

NUMERIC_BOUNDS: dict[str, tuple[float, float]] = {
    "temperature_2m": (-90.0, 65.0),
    "apparent_temperature": (-95.0, 75.0),
    "relative_humidity_2m": (0.0, 100.0),
    "precipitation": (0.0, 500.0),
    "precipitation_probability": (0.0, 100.0),
    "wind_speed_10m": (0.0, 400.0),
    "wind_direction_10m": (0.0, 360.0),
    "cloud_cover": (0.0, 100.0),
    "weather_code": (0.0, 99.0),
    "pm2_5": (0.0, 5000.0),
    "pm10": (0.0, 10000.0),
    "carbon_monoxide": (0.0, 100000.0),
    "nitrogen_dioxide": (0.0, 5000.0),
    "sulphur_dioxide": (0.0, 5000.0),
    "ozone": (0.0, 5000.0),
    "european_aqi": (0.0, 1000.0),
    "us_aqi": (0.0, 1000.0),
}

WEATHER_LABELS: dict[str, str] = {
    "temperature_2m": "Air Temperature",
    "relative_humidity_2m": "Relative Humidity",
    "apparent_temperature": "Apparent Temperature",
    "precipitation": "Precipitation",
    "wind_speed_10m": "Wind Speed (10m)",
    "wind_direction_10m": "Wind Direction (10m)",
    "cloud_cover": "Cloud Cover",
    "weather_code": "WMO Weather Code",
}

AIR_QUALITY_LABELS: dict[str, str] = {
    "pm2_5": "PM2.5 Fine Particulate Matter",
    "pm10": "PM10 Coarse Particulate Matter",
    "carbon_monoxide": "Carbon Monoxide (CO)",
    "nitrogen_dioxide": "Nitrogen Dioxide (NO2)",
    "sulphur_dioxide": "Sulphur Dioxide (SO2)",
    "ozone": "Ozone (O3)",
    "european_aqi": "European AQI (EEA Scale)",
    "us_aqi": "US AQI (EPA Scale)",
}

EXPECTED_UNIT_ALIASES: dict[str, set[str]] = {
    "temperature_2m": {"°C", "C"},
    "apparent_temperature": {"°C", "C"},
    "relative_humidity_2m": {"%"},
    "precipitation": {"mm"},
    "wind_speed_10m": {"km/h", "kmh"},
    "wind_direction_10m": {"°", "deg"},
    "cloud_cover": {"%"},
    "weather_code": {"wmo code"},
    "pm2_5": {"μg/m³", "µg/m³", "ug/m3"},
    "pm10": {"μg/m³", "µg/m³", "ug/m3"},
    "carbon_monoxide": {"μg/m³", "µg/m³", "ug/m3"},
    "nitrogen_dioxide": {"μg/m³", "µg/m³", "ug/m3"},
    "sulphur_dioxide": {"μg/m³", "µg/m³", "ug/m3"},
    "ozone": {"μg/m³", "µg/m³", "ug/m3"},
    "european_aqi": {"EAQI", ""},
    "us_aqi": {"USAQI", ""},
}


def validate_numeric(key: str, raw_value: Any) -> tuple[float | int | None, str]:
    """Validate a raw environmental indicator without substituting zero for missing data."""
    if raw_value is None:
        return None, "missing"
    if isinstance(raw_value, bool):
        return None, "invalid"
    try:
        numeric = float(raw_value)
    except (TypeError, ValueError):
        return None, "invalid"
    if math.isnan(numeric) or math.isinf(numeric):
        return None, "invalid"

    bounds = NUMERIC_BOUNDS.get(key)
    if bounds is not None:
        low, high = bounds
        if numeric < low or numeric > high:
            return None, "invalid"

    if key == "weather_code":
        return int(round(numeric)), "valid"
    return round(numeric, 2), "valid"


def _check_unit(key: str, unit: str | None, unit_warnings: list[str]) -> str | None:
    if unit is None:
        return None
    normalized = str(unit).strip()
    allowed = EXPECTED_UNIT_ALIASES.get(key)
    if allowed and normalized not in allowed:
        unit_warnings.append(
            f"Unexpected unit '{normalized}' for {key}; expected one of {sorted(u for u in allowed if u)}."
        )
    return normalized


class ValidationService:
    """Validates, normalizes, and evaluates environmental API payloads."""

    def __init__(self, freshness_service: FreshnessService) -> None:
        self.freshness_service = freshness_service

    def normalize_weather_current(
        self,
        raw_payload: dict[str, Any] | None,
        source_name: str,
        unit_warnings: list[str],
    ) -> tuple[dict[str, MetricField], str | None]:
        """Parse and validate current weather payload into MetricField map."""
        if not raw_payload or not isinstance(raw_payload.get("current"), dict):
            fields = {
                key: MetricField(
                    key=key,
                    label=label,
                    value=None,
                    unit=None,
                    data_type="unavailable",
                    timestamp=None,
                    source=source_name,
                    status="missing",
                    note="Weather API current section unavailable.",
                )
                for key, label in WEATHER_LABELS.items()
            }
            fields["weather_description"] = MetricField(
                key="weather_description",
                label="Weather Condition",
                value=None,
                unit=None,
                data_type="unavailable",
                timestamp=None,
                source=source_name,
                status="missing",
                note="WMO weather code unavailable.",
            )
            return fields, None

        current = raw_payload["current"]
        units = raw_payload.get("current_units") or {}
        tz_name = raw_payload.get("timezone")
        utc_offset = raw_payload.get("utc_offset_seconds")
        parsed_time = parse_timestamp(current.get("time"), tz_name, utc_offset)
        iso_time = to_iso_utc(parsed_time)

        fields: dict[str, MetricField] = {}
        for key, label in WEATHER_LABELS.items():
            val, status = validate_numeric(key, current.get(key))
            unit = _check_unit(key, units.get(key), unit_warnings)
            fields[key] = MetricField(
                key=key,
                label=label,
                value=val,
                unit=unit,
                data_type="modelled_current" if status == "valid" else "unavailable",
                timestamp=iso_time,
                source=source_name,
                status=status,  # type: ignore[arg-type]
                note=(
                    "Open-Meteo NWP current conditions output (15-min model assimilation, not a direct municipal gauge)."
                    if status == "valid"
                    else None
                ),
            )

        code_field = fields["weather_code"]
        if code_field.status == "valid" and isinstance(code_field.value, int):
            desc = WMO_WEATHER_CODES.get(
                code_field.value, f"WMO weather code {code_field.value}"
            )
            fields["weather_description"] = MetricField(
                key="weather_description",
                label="Weather Condition",
                value=desc,
                unit="WMO description",
                data_type="derived",
                timestamp=iso_time,
                source=source_name,
                status="valid",
                note="Mapped from WMO weather interpretation code.",
            )
        else:
            fields["weather_description"] = MetricField(
                key="weather_description",
                label="Weather Condition",
                value=None,
                unit=None,
                data_type="unavailable",
                timestamp=iso_time,
                source=source_name,
                status=code_field.status,
                note="Weather code missing or invalid.",
            )

        return fields, iso_time

    def normalize_air_quality_current(
        self,
        raw_payload: dict[str, Any] | None,
        source_name: str,
        unit_warnings: list[str],
    ) -> tuple[dict[str, MetricField], str | None]:
        """Parse and validate current air-quality payload into MetricField map."""
        if not raw_payload or not isinstance(raw_payload.get("current"), dict):
            fields = {
                key: MetricField(
                    key=key,
                    label=label,
                    value=None,
                    unit=None,
                    data_type="unavailable",
                    timestamp=None,
                    source=source_name,
                    status="missing",
                    note="Air quality API data unavailable.",
                )
                for key, label in AIR_QUALITY_LABELS.items()
            }
            return fields, None

        current = raw_payload["current"]
        units = raw_payload.get("current_units") or {}
        tz_name = raw_payload.get("timezone")
        utc_offset = raw_payload.get("utc_offset_seconds")
        parsed_time = parse_timestamp(current.get("time"), tz_name, utc_offset)
        iso_time = to_iso_utc(parsed_time)

        fields: dict[str, MetricField] = {}
        for key, label in AIR_QUALITY_LABELS.items():
            val, status = validate_numeric(key, current.get(key))
            raw_unit = units.get(key)
            if raw_unit is None and key == "european_aqi":
                raw_unit = "EAQI"
            elif raw_unit is None and key == "us_aqi":
                raw_unit = "USAQI"
            unit = _check_unit(key, raw_unit, unit_warnings)
            fields[key] = MetricField(
                key=key,
                label=label,
                value=val,
                unit=unit,
                data_type="modelled_current" if status == "valid" else "unavailable",
                timestamp=iso_time,
                source=source_name,
                status=status,  # type: ignore[arg-type]
                note=(
                    "Model-derived Copernicus CAMS atmospheric grid estimate; not an official local monitoring-station reading or India CPCB AQI."
                    if status == "valid"
                    else None
                ),
            )

        return fields, iso_time

    def merge_hourly_forecast(
        self,
        weather_payload: dict[str, Any] | None,
        aq_payload: dict[str, Any] | None,
        unit_warnings: list[str],
    ) -> tuple[list[HourlyForecastPoint], dict[str, str]]:
        """Align hourly weather and air-quality forecast arrays by normalized UTC timestamp."""
        hourly_units: dict[str, str] = {}
        merged: dict[str, dict[str, Any]] = {}

        if weather_payload and isinstance(weather_payload.get("hourly"), dict):
            w_hourly = weather_payload["hourly"]
            w_units = weather_payload.get("hourly_units") or {}
            tz_name = weather_payload.get("timezone")
            utc_offset = weather_payload.get("utc_offset_seconds")
            for k, u in w_units.items():
                if k != "time" and u is not None:
                    hourly_units[k] = _check_unit(k, u, unit_warnings) or str(u)

            times = w_hourly.get("time") or []
            for idx, raw_t in enumerate(times):
                iso_t = to_iso_utc(parse_timestamp(raw_t, tz_name, utc_offset))
                if not iso_t:
                    continue
                bucket = merged.setdefault(iso_t, {"time": iso_t})
                for var in [
                    "temperature_2m",
                    "apparent_temperature",
                    "relative_humidity_2m",
                    "precipitation",
                    "precipitation_probability",
                    "wind_speed_10m",
                    "weather_code",
                ]:
                    series = w_hourly.get(var)
                    if isinstance(series, list) and idx < len(series):
                        val, status = validate_numeric(var, series[idx])
                        bucket[var] = val if status == "valid" else None

        if aq_payload and isinstance(aq_payload.get("hourly"), dict):
            aq_hourly = aq_payload["hourly"]
            aq_units = aq_payload.get("hourly_units") or {}
            tz_name = aq_payload.get("timezone")
            utc_offset = aq_payload.get("utc_offset_seconds")
            for k, u in aq_units.items():
                if k != "time" and u is not None:
                    hourly_units[k] = _check_unit(k, u, unit_warnings) or str(u)

            times = aq_hourly.get("time") or []
            for idx, raw_t in enumerate(times):
                iso_t = to_iso_utc(parse_timestamp(raw_t, tz_name, utc_offset))
                if not iso_t:
                    continue
                bucket = merged.setdefault(iso_t, {"time": iso_t})
                for var in ["pm2_5", "pm10", "european_aqi", "us_aqi"]:
                    series = aq_hourly.get(var)
                    if isinstance(series, list) and idx < len(series):
                        val, status = validate_numeric(var, series[idx])
                        bucket[var] = val if status == "valid" else None

        sorted_points = [
            HourlyForecastPoint(**merged[t]) for t in sorted(merged.keys())
        ]
        return sorted_points, hourly_units

    def build_data_quality_and_rules(
        self,
        weather_fields: dict[str, MetricField],
        aq_fields: dict[str, MetricField],
        hourly_forecast: list[HourlyForecastPoint],
        unit_warnings: list[str],
    ) -> tuple[DataQualitySummary, list[DeterministicRuleAssessment], list[str]]:
        """Run freshness, completeness, and deterministic threshold rules."""
        combined_fields: dict[str, MetricField] = {
            **{f"weather_current.{k}": v for k, v in weather_fields.items()},
            **{f"air_quality_current.{k}": v for k, v in aq_fields.items()},
        }
        stale_fields, freshness_status = self.freshness_service.evaluate_fields(
            combined_fields
        )

        missing_fields = [
            key for key, field in combined_fields.items() if field.status == "missing"
        ]
        invalid_fields = [
            key for key, field in combined_fields.items() if field.status == "invalid"
        ]
        if not hourly_forecast:
            missing_fields.append("hourly_forecast")

        available_count = sum(
            1 for field in combined_fields.values() if field.status in {"valid", "stale"}
        )
        if available_count == 0:
            overall_status = "unavailable"
        elif missing_fields or invalid_fields or stale_fields or unit_warnings:
            overall_status = "partial"
        else:
            overall_status = "valid"

        notes: list[str] = []
        if missing_fields:
            notes.append(f"{len(missing_fields)} indicator(s) unavailable or missing.")
        if stale_fields:
            notes.append(f"{len(stale_fields)} indicator(s) exceeded freshness threshold.")
        if invalid_fields:
            notes.append(
                f"{len(invalid_fields)} indicator(s) failed numeric bounds validation and were suppressed."
            )
        if unit_warnings:
            notes.extend(unit_warnings)

        dq = DataQualitySummary(
            overall_status=overall_status,  # type: ignore[arg-type]
            missing_fields=missing_fields,
            stale_fields=stale_fields,
            invalid_fields=invalid_fields,
            unit_warnings=unit_warnings,
            freshness_status=freshness_status,  # type: ignore[arg-type]
            notes=notes,
        )

        rules = self._evaluate_deterministic_rules(weather_fields, aq_fields, hourly_forecast)
        limitations = [
            "Open-Meteo weather current values represent gridded numerical weather model nowcasts/assimilation, not direct physical station gauges.",
            "Open-Meteo air-quality values are Copernicus CAMS model estimates (~10-40 km grid), not official local CPCB or municipal monitoring-station readings.",
            "European AQI (EEA) and US AQI (EPA) use different scales and breakpoints; neither represents India's official CPCB National Air Quality Index.",
            "No official municipal flood or civil emergency warning feed is integrated; live road traffic flow and incidents require server-side TomTom Orbis configuration.",
        ]
        if missing_fields:
            limitations.append(
                f"Unavailable fields ({', '.join(missing_fields)}) are omitted rather than estimated as zero."
            )

        return dq, rules, limitations

    @staticmethod
    def _evaluate_deterministic_rules(
        weather_fields: dict[str, MetricField],
        aq_fields: dict[str, MetricField],
        hourly_forecast: list[HourlyForecastPoint],
    ) -> list[DeterministicRuleAssessment]:
        rules: list[DeterministicRuleAssessment] = []

        # 1. Precipitation rule (WMO / IMD hourly rainfall rate categories)
        precip = weather_fields.get("precipitation")
        if precip and precip.status == "valid" and isinstance(precip.value, (int, float)):
            val = float(precip.value)
            if val >= 7.5:
                level, label = "caution", "Heavy hourly rainfall rate"
            elif val >= 2.5:
                level, label = "advisory", "Moderate hourly rainfall rate"
            elif val > 0:
                level, label = "info", "Light rainfall detected"
            else:
                level, label = "info", "No active precipitation reported"
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="precip_rate",
                    indicator="precipitation",
                    level=level,  # type: ignore[arg-type]
                    headline=f"{label} ({val} {precip.unit or 'mm'})",
                    explanation=(
                        "Classified purely by hourly rainfall rate; high rainfall does not confirm urban flooding or road closures without a verified incident feed."
                    ),
                    evidence_fields=["weather_current.precipitation"],
                    threshold_reference="Light: >0-2.5 mm/h; Moderate: 2.5-7.5 mm/h; Heavy: >=7.5 mm/h",
                    source_guidance="WMO / IMD hourly rainfall intensity guidance",
                )
            )
        else:
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="precip_rate",
                    indicator="precipitation",
                    level="unavailable",
                    headline="Precipitation status unavailable",
                    explanation="Current precipitation reading is missing or invalid; rain conditions cannot be verified.",
                    evidence_fields=["weather_current.precipitation"],
                    threshold_reference="N/A",
                    source_guidance="Validation fallback",
                )
            )

        # 2. Apparent temperature thermal comfort rule
        app_temp = weather_fields.get("apparent_temperature")
        if app_temp and app_temp.status == "valid" and isinstance(app_temp.value, (int, float)):
            val = float(app_temp.value)
            if val >= 40.0:
                level, label = "caution", "High apparent heat exposure"
            elif val >= 32.0:
                level, label = "advisory", "Warm apparent temperature"
            else:
                level, label = "info", "Moderate or cool apparent temperature"
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="apparent_heat",
                    indicator="apparent_temperature",
                    level=level,  # type: ignore[arg-type]
                    headline=f"{label} ({val} {app_temp.unit or '°C'})",
                    explanation="Apparent temperature reflects combined temperature, humidity, and wind cooling/warming.",
                    evidence_fields=["weather_current.apparent_temperature"],
                    threshold_reference="Advisory >= 32 °C; Caution >= 40 °C",
                    source_guidance="General thermal comfort heat-index bands",
                )
            )

        # 3. Wind speed rule (Beaufort scale)
        wind = weather_fields.get("wind_speed_10m")
        if wind and wind.status == "valid" and isinstance(wind.value, (int, float)):
            val = float(wind.value)
            if val >= 50.0:
                level, label = "caution", "Strong winds (Beaufort 7+)"
            elif val >= 30.0:
                level, label = "advisory", "Fresh to strong breeze (Beaufort 5-6)"
            else:
                level, label = "info", "Light to moderate wind speed"
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="wind_beaufort",
                    indicator="wind_speed_10m",
                    level=level,  # type: ignore[arg-type]
                    headline=f"{label} ({val} {wind.unit or 'km/h'})",
                    explanation="10-meter wind speed assessed against standard Beaufort wind bands.",
                    evidence_fields=["weather_current.wind_speed_10m"],
                    threshold_reference="Advisory >= 30 km/h (Beaufort 5); Caution >= 50 km/h (Beaufort 7)",
                    source_guidance="WMO Beaufort wind scale",
                )
            )

        # 4. European AQI (EEA) rule
        eaqi = aq_fields.get("european_aqi")
        if eaqi and eaqi.status == "valid" and isinstance(eaqi.value, (int, float)):
            val = float(eaqi.value)
            if val > 80:
                level, band = "caution", "Very Poor / Extremely Poor"
            elif val > 60:
                level, band = "caution", "Poor"
            elif val > 40:
                level, band = "advisory", "Moderate"
            elif val > 20:
                level, band = "info", "Fair"
            else:
                level, band = "info", "Good"
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="european_aqi_band",
                    indicator="european_aqi",
                    level=level,  # type: ignore[arg-type]
                    headline=f"Modelled European AQI: {band} ({val} EAQI)",
                    explanation="Modelled CAMS index classified using European Environment Agency (EEA) bands; not an official local station or CPCB AQI.",
                    evidence_fields=["air_quality_current.european_aqi"],
                    threshold_reference="0-20 Good; 20-40 Fair; 40-60 Moderate; 60-80 Poor; >80 Very/Extremely Poor",
                    source_guidance="European Environment Agency (EEA) AQI bands",
                )
            )

        # 5. PM2.5 WHO 2021 reference
        pm25 = aq_fields.get("pm2_5")
        if pm25 and pm25.status == "valid" and isinstance(pm25.value, (int, float)):
            val = float(pm25.value)
            if val > 35.0:
                level, label = "caution", "Elevated modelled PM2.5"
            elif val > 15.0:
                level, label = "advisory", "Above WHO 24-hour PM2.5 guideline (15 µg/m³)"
            else:
                level, label = "info", "Within WHO 24-hour PM2.5 reference (<= 15 µg/m³)"
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="pm25_who_ref",
                    indicator="pm2_5",
                    level=level,  # type: ignore[arg-type]
                    headline=f"{label} ({val} {pm25.unit or 'µg/m³'})",
                    explanation="Hourly CAMS model concentration compared indicatively against WHO 2021 24-hour mean guideline (15 µg/m³); hourly values fluctuate more than 24h station means.",
                    evidence_fields=["air_quality_current.pm2_5"],
                    threshold_reference="WHO 2021 AQG 24h mean: 15 µg/m³",
                    source_guidance="WHO Global Air Quality Guidelines (2021)",
                )
            )
        else:
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="pm25_who_ref",
                    indicator="pm2_5",
                    level="unavailable",
                    headline="Modelled PM2.5 unavailable",
                    explanation="PM2.5 estimate is missing or invalid in the current air-quality snapshot.",
                    evidence_fields=["air_quality_current.pm2_5"],
                    threshold_reference="WHO 2021 AQG 24h mean: 15 µg/m³",
                    source_guidance="Validation fallback",
                )
            )

        # 6. Upcoming 12h rain probability forecast peak
        upcoming_probs = [
            pt.precipitation_probability
            for pt in hourly_forecast[:12]
            if pt.precipitation_probability is not None
        ]
        if upcoming_probs:
            peak_prob = max(upcoming_probs)
            level = "advisory" if peak_prob >= 60 else "info"
            rules.append(
                DeterministicRuleAssessment(
                    rule_id="forecast_rain_prob_12h",
                    indicator="precipitation_probability",
                    level=level,  # type: ignore[arg-type]
                    headline=f"Peak 12-hour forecast precipitation probability: {peak_prob}%",
                    explanation="Forecast likelihood of measurable precipitation over the next 12 forecast hours.",
                    evidence_fields=["hourly_forecast.precipitation_probability"],
                    threshold_reference="Advisory >= 60% peak forecast probability",
                    source_guidance="Open-Meteo hourly precipitation probability forecast",
                )
            )

        return rules
