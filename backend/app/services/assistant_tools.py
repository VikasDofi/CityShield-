from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.config import Settings
from app.schemas.assistant import (
    AssistantEvidenceItem,
    AssistantToolTrace,
    SelectedPointContext,
)
from app.schemas.environment import EnvironmentalSnapshot, LocationCandidate
from app.services.environment_service import EnvironmentService
from app.services.geocoding_service import (
    DEFAULT_BENGALURU_LOCATION,
    GeocodingService,
)
from app.services.traffic_service import TrafficService
from app.utils.errors import ExternalAPIError
from app.utils.time_utils import utc_now_iso


def classify_us_aqi_label(us_aqi: float | int | None) -> str | None:
    """Map US EPA AQI numeric index into a plain citizen category."""
    if us_aqi is None:
        return None
    val = float(us_aqi)
    if val <= 50:
        return "Good"
    if val <= 100:
        return "Moderate"
    if val <= 150:
        return "Unhealthy for sensitive groups"
    if val <= 200:
        return "Unhealthy"
    if val <= 300:
        return "Very unhealthy"
    return "Hazardous"


def classify_eu_aqi_label(eu_aqi: float | int | None) -> str | None:
    """Map European Environment Agency AQI into a plain citizen category."""
    if eu_aqi is None:
        return None
    val = float(eu_aqi)
    if val <= 20:
        return "Good"
    if val <= 40:
        return "Fair"
    if val <= 60:
        return "Moderate"
    if val <= 80:
        return "Poor"
    if val <= 100:
        return "Very poor"
    return "Extremely poor"


def format_local_hour(iso_time: str, tz_name: str | None) -> tuple[datetime, str]:
    """Parse an ISO timestamp string and format it into local hour label safely."""
    parsed = datetime.fromisoformat(iso_time.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    if tz_name:
        try:
            local_dt = parsed.astimezone(ZoneInfo(tz_name))
            return local_dt, local_dt.strftime("%I:%M %p").lstrip("0")
        except ZoneInfoNotFoundError:
            pass
    local_dt = parsed.astimezone(timezone.utc)
    return local_dt, local_dt.strftime("%H:%M UTC")


OPENAI_ASSISTANT_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "get_selected_location",
        "description": (
            "Return the currently selected city or map coordinate and any clicked "
            "3D building/road inspector details."
        ),
        "parameters": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "get_current_weather",
        "description": (
            "Retrieve live current modelled weather (temperature, feels-like temperature, "
            "moisture/humidity, rainfall, wind, cloud cover, sky condition) for a city or coordinate."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "location_name": {
                    "type": "string",
                    "description": "Optional city or place name such as 'Bengaluru' or 'Mumbai'.",
                },
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
            },
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "get_weather_forecast",
        "description": (
            "Retrieve upcoming hourly weather and rain outlook for a city or coordinate, "
            "optionally filtered to a time window like 'evening', 'tonight', 'morning', or 'next_24h'."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "location_name": {"type": "string"},
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
                "time_window": {
                    "type": "string",
                    "enum": ["evening", "tonight", "next_6h", "next_12h", "next_24h"],
                },
            },
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "get_air_quality",
        "description": (
            "Retrieve Copernicus CAMS modelled air quality category, US AQI, European AQI, "
            "PM2.5, PM10, nitrogen dioxide, and ozone for a city or coordinate."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "location_name": {"type": "string"},
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
            },
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "get_traffic",
        "description": (
            "Retrieve road traffic flow status, current vs typical speed, and nearby confirmed "
            "traffic incidents around a coordinate or road name using TomTom Orbis Traffic when configured."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
                "road_name": {"type": "string"},
            },
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "get_building_information",
        "description": (
            "Retrieve metadata about the building, road, or landmark the user clicked "
            "on the 3D map, including OSM building name/height/levels when mapped or an honest "
            "notice when unmapped."
        ),
        "parameters": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "compare_locations",
        "description": (
            "Compare live weather, rain risk, and air quality between 2 or 3 named cities or locations."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "locations": {
                    "type": "array",
                    "items": {"type": "string"},
                    "minItems": 2,
                    "maxItems": 3,
                }
            },
            "required": ["locations"],
            "additionalProperties": False,
        },
        "strict": False,
    },
    {
        "type": "function",
        "name": "get_data_sources",
        "description": (
            "Inspect upstream data source freshness, update timestamps, modelled vs sensor scope, "
            "missing/unavailable field reasons, and non-integrated feeds."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "location_name": {"type": "string"},
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
            },
            "additionalProperties": False,
        },
        "strict": False,
    },
]


class AssistantToolbox:
    """Validated server-side tool execution bound to a single CityShield chat turn."""

    def __init__(
        self,
        *,
        settings: Settings,
        environment_service: EnvironmentService,
        geocoding_service: GeocodingService,
        traffic_service: TrafficService,
        selected_location: LocationCandidate | None = None,
        selected_point: SelectedPointContext | None = None,
        force_refresh: bool = False,
    ) -> None:
        self.settings = settings
        self.environment_service = environment_service
        self.geocoding_service = geocoding_service
        self.traffic_service = traffic_service
        self.selected_location = selected_location or DEFAULT_BENGALURU_LOCATION
        self.selected_point = selected_point
        self.force_refresh = force_refresh

        self._snapshot_cache: dict[tuple[float, float], EnvironmentalSnapshot] = {}
        self._location_cache: dict[str, LocationCandidate] = {}
        self.traces: list[AssistantToolTrace] = []
        self.evidence: list[AssistantEvidenceItem] = []

    def resolve_location(
        self,
        *,
        location_name: str | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
    ) -> LocationCandidate:
        """Resolve coordinates or named place safely without inventing fake places."""
        if latitude is not None and longitude is not None:
            return LocationCandidate(
                name=(
                    location_name
                    or (self.selected_point.label if self.selected_point else None)
                    or self.selected_location.name
                ),
                admin1=self.selected_location.admin1,
                country=self.selected_location.country or "Selected Coordinate",
                latitude=float(latitude),
                longitude=float(longitude),
                timezone=self.selected_location.timezone,
            )

        cleaned = (location_name or "").strip()
        if not cleaned or cleaned.lower() in {
            self.selected_location.name.lower(),
            self.selected_location.display_name.lower(),
            "here",
            "selected location",
            "current location",
            "my location",
        }:
            return self.selected_location

        key = cleaned.lower()
        if key in self._location_cache:
            return self._location_cache[key]

        matches = self.geocoding_service.search_locations(cleaned, count=3)
        if not matches:
            raise ExternalAPIError(
                f"Could not find a geocoded location matching '{cleaned}'.",
                status_code=404,
            )
        chosen = matches[0]
        self._location_cache[key] = chosen
        return chosen

    def get_snapshot_cached(self, loc: LocationCandidate) -> EnvironmentalSnapshot:
        """Reuse per-turn snapshot retrieval cleanly across multiple tool calls."""
        key = (round(loc.latitude, 3), round(loc.longitude, 3))
        if key not in self._snapshot_cache:
            self._snapshot_cache[key] = self.environment_service.get_snapshot(
                location=loc, force_refresh=self.force_refresh
            )
        return self._snapshot_cache[key]

    def _record_trace(
        self,
        tool_name: str,
        arguments: dict[str, Any],
        status: str,
        summary: str,
        source: str | None = None,
        timestamp: str | None = None,
    ) -> None:
        self.traces.append(
            AssistantToolTrace(
                tool_name=tool_name,
                arguments=arguments,
                status=status,  # type: ignore[arg-type]
                summary=summary,
                source=source,
                timestamp=timestamp,
            )
        )

    def _add_evidence(
        self,
        *,
        label: str,
        value: str,
        source: str,
        data_type: str,
        timestamp: str | None,
    ) -> None:
        item = AssistantEvidenceItem(
            label=label,
            value=value,
            source=source,
            data_type=data_type,
            timestamp=timestamp,
        )
        if item not in self.evidence:
            self.evidence.append(item)

    def execute(self, tool_name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        """Dispatch only the 8 approved CityShield tools cleanly."""
        args = arguments or {}
        handlers = {
            "get_selected_location": self.get_selected_location,
            "get_current_weather": self.get_current_weather,
            "get_weather_forecast": self.get_weather_forecast,
            "get_air_quality": self.get_air_quality,
            "get_traffic": self.get_traffic,
            "get_building_information": self.get_building_information,
            "compare_locations": self.compare_locations,
            "get_data_sources": self.get_data_sources,
        }
        handler = handlers.get(tool_name)
        if handler is None:
            return {
                "status": "unavailable",
                "summary": f"Tool '{tool_name}' is not permitted.",
            }
        try:
            return handler(**args)
        except Exception as exc:  # noqa: BLE001 - safe bounded tool error for LLM/service
            summary = f"{tool_name} failed: {exc}"
            self._record_trace(tool_name, args, "unavailable", summary)
            return {"status": "unavailable", "summary": summary}

    def get_selected_location(self) -> dict[str, Any]:
        point = self.selected_point
        result = {
            "status": "ok",
            "city_name": self.selected_location.display_name,
            "latitude": point.latitude if point else self.selected_location.latitude,
            "longitude": point.longitude if point else self.selected_location.longitude,
            "timezone": self.selected_location.timezone,
            "has_clicked_map_point": point is not None,
            "clicked_point": point.model_dump() if point else None,
        }
        place_desc = (
            point.label or f"{point.latitude:.4f}, {point.longitude:.4f}"
            if point
            else self.selected_location.display_name
        )
        self._record_trace(
            "get_selected_location",
            {},
            "ok",
            f"Active location is {place_desc}.",
            source="CityShield Active Workspace State",
            timestamp=utc_now_iso(),
        )
        return result

    def get_current_weather(
        self,
        location_name: str | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
    ) -> dict[str, Any]:
        loc = self.resolve_location(
            location_name=location_name, latitude=latitude, longitude=longitude
        )
        snap = self.get_snapshot_cached(loc)
        wc = snap.weather_current

        def _val(key: str) -> Any:
            field = wc.get(key)
            return field.value if field and field.status == "valid" else None

        temp = _val("temperature_2m")
        feels = _val("apparent_temperature")
        humidity = _val("relative_humidity_2m")
        rain = _val("precipitation")
        wind = _val("wind_speed_10m")
        clouds = _val("cloud_cover")
        condition = _val("weather_description")
        src = snap.sources.get("weather")
        status = "ok" if temp is not None else "unavailable"
        summary = (
            f"Estimated current weather in {snap.display_location}: {temp}°C"
            + (f" (feels like {feels}°C)" if feels is not None else "")
            + (f", {str(condition).lower()}" if condition else "")
            + (f", humidity {humidity}%" if humidity is not None else "")
            + (f", wind {wind} km/h" if wind is not None else "")
            + "."
            if temp is not None
            else f"Current weather data is unavailable for {snap.display_location}."
        )
        self._record_trace(
            "get_current_weather",
            {"location": snap.display_location},
            status,
            summary,
            source=src.source_name if src else "Open-Meteo Weather Forecast API",
            timestamp=src.data_timestamp if src else snap.retrieved_at,
        )
        if temp is not None:
            self._add_evidence(
                label=f"Weather in {snap.location.name}",
                value=f"{temp}°C (feels like {feels}°C), {condition or 'N/A'}, moisture {humidity}%, rainfall {rain} mm, wind {wind} km/h",
                source=src.source_name if src else "Open-Meteo Weather Forecast API",
                data_type="modelled current conditions",
                timestamp=src.data_timestamp if src else snap.retrieved_at,
            )
        return {
            "status": status,
            "location": snap.display_location,
            "timezone": loc.timezone,
            "temperature_c": temp,
            "feels_like_c": feels,
            "humidity_pct": humidity,
            "rainfall_mm": rain,
            "wind_speed_kmh": wind,
            "cloud_cover_pct": clouds,
            "condition": condition,
            "data_type": "estimated current conditions (weather model)",
            "source": src.source_name if src else "Open-Meteo Weather Forecast API",
            "data_timestamp": src.data_timestamp if src else snap.retrieved_at,
            "summary": summary,
        }

    def get_weather_forecast(
        self,
        location_name: str | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
        time_window: str = "next_12h",
    ) -> dict[str, Any]:
        loc = self.resolve_location(
            location_name=location_name, latitude=latitude, longitude=longitude
        )
        snap = self.get_snapshot_cached(loc)
        pts = snap.hourly_forecast or []

        selected_pts = pts[:12]
        window_desc = "next 12 hours"
        if pts and time_window in {"evening", "tonight"}:
            first_local, _ = format_local_hour(pts[0].time, loc.timezone)
            today_date = first_local.date()
            evening_pts = []
            for pt in pts[:24]:
                ldt, _ = format_local_hour(pt.time, loc.timezone)
                if ldt.date() == today_date and (
                    (time_window == "evening" and 17 <= ldt.hour <= 22)
                    or (time_window == "tonight" and 19 <= ldt.hour <= 23)
                ):
                    evening_pts.append(pt)
            if evening_pts:
                selected_pts = evening_pts
                window_desc = "this evening" if time_window == "evening" else "tonight"
            else:
                selected_pts = pts[:8]
                window_desc = "next 8 hours"
        elif time_window == "next_6h":
            selected_pts = pts[:6]
            window_desc = "next 6 hours"
        elif time_window == "next_24h":
            selected_pts = pts[:24]
            window_desc = "next 24 hours"

        if not selected_pts:
            summary = f"Hourly weather forecast is currently unavailable for {snap.display_location}."
            self._record_trace("get_weather_forecast", {"location": snap.display_location}, "unavailable", summary)
            return {"status": "unavailable", "location": snap.display_location, "summary": summary}

        formatted_hours: list[dict[str, Any]] = []
        temps = []
        rain_probs = []
        rains = []
        for pt in selected_pts:
            _, label = format_local_hour(pt.time, loc.timezone)
            if pt.temperature_2m is not None:
                temps.append(pt.temperature_2m)
            if pt.precipitation_probability is not None:
                rain_probs.append(pt.precipitation_probability)
            if pt.precipitation is not None:
                rains.append(pt.precipitation)
            formatted_hours.append(
                {
                    "local_time": label,
                    "iso_time": pt.time,
                    "temperature_c": pt.temperature_2m,
                    "precipitation_mm": pt.precipitation,
                    "rain_chance_pct": pt.precipitation_probability,
                }
            )

        max_prob = max(rain_probs) if rain_probs else None
        max_rain = max(rains) if rains else None
        min_temp = min(temps) if temps else None
        max_temp = max(temps) if temps else None
        src = snap.sources.get("weather")

        summary = (
            f"Forecast for {snap.display_location} ({window_desc}): "
            f"rain chance peaks around {max_prob if max_prob is not None else 'N/A'}%"
            + (f" with peak {max_rain} mm/h" if max_rain is not None else "")
            + (
                f", temperatures between {min_temp}°C and {max_temp}°C"
                if min_temp is not None and max_temp is not None
                else ""
            )
            + "."
        )
        self._record_trace(
            "get_weather_forecast",
            {"location": snap.display_location, "time_window": time_window},
            "ok",
            summary,
            source=src.source_name if src else "Open-Meteo Weather Forecast API",
            timestamp=src.data_timestamp if src else snap.retrieved_at,
        )
        self._add_evidence(
            label=f"Rain & temperature outlook ({window_desc})",
            value=f"Max rain chance {max_prob if max_prob is not None else 'N/A'}%, max rainfall {max_rain if max_rain is not None else 'N/A'} mm/h, temp {min_temp}-{max_temp}°C",
            source=src.source_name if src else "Open-Meteo Weather Forecast API",
            data_type="hourly forecast",
            timestamp=src.data_timestamp if src else snap.retrieved_at,
        )
        return {
            "status": "ok",
            "location": snap.display_location,
            "window_description": window_desc,
            "temperature_min_c": min_temp,
            "temperature_max_c": max_temp,
            "max_rain_chance_pct": max_prob,
            "max_rainfall_mm": max_rain,
            "hours": formatted_hours,
            "source": src.source_name if src else "Open-Meteo Weather Forecast API",
            "data_timestamp": src.data_timestamp if src else snap.retrieved_at,
            "summary": summary,
        }

    def get_air_quality(
        self,
        location_name: str | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
    ) -> dict[str, Any]:
        loc = self.resolve_location(
            location_name=location_name, latitude=latitude, longitude=longitude
        )
        snap = self.get_snapshot_cached(loc)
        aq = snap.air_quality_current
        src = snap.sources.get("air_quality")

        def _val(key: str) -> float | None:
            field = aq.get(key)
            if field and field.status == "valid" and isinstance(field.value, (int, float)):
                return float(field.value)
            return None

        us_aqi = _val("us_aqi")
        eu_aqi = _val("european_aqi")
        pm25 = _val("pm2_5")
        pm10 = _val("pm10")
        no2 = _val("nitrogen_dioxide")
        o3 = _val("ozone")

        if us_aqi is None and eu_aqi is None and pm25 is None:
            err = src.error_message if src and src.error_message else None
            summary = (
                f"Air-quality data for {snap.display_location} is currently unavailable"
                + (f" ({err})." if err else " from the Copernicus CAMS feed.")
            )
            self._record_trace(
                "get_air_quality",
                {"location": snap.display_location},
                "unavailable",
                summary,
                source=src.source_name if src else "Copernicus CAMS",
                timestamp=snap.retrieved_at,
            )
            return {
                "status": "unavailable",
                "location": snap.display_location,
                "error_reason": err or "Upstream CAMS air-quality fields were missing or unavailable.",
                "summary": summary,
            }

        category = classify_us_aqi_label(us_aqi) or classify_eu_aqi_label(eu_aqi) or "Moderate"
        summary = (
            f"Estimated air quality in {snap.display_location} is {category}"
            + (f" (US AQI {int(round(us_aqi))}" if us_aqi is not None else "")
            + (f", PM2.5 {pm25} µg/m³)" if pm25 is not None and us_aqi is not None else ")")
            + ". These values come from Copernicus CAMS atmospheric modelling rather than a street-corner physical station."
        )
        self._record_trace(
            "get_air_quality",
            {"location": snap.display_location},
            "ok",
            summary,
            source=src.source_name if src else "Copernicus CAMS",
            timestamp=src.data_timestamp if src else snap.retrieved_at,
        )
        self._add_evidence(
            label=f"Air quality in {snap.location.name}",
            value=(
                f"{category}"
                + (f" · US AQI {int(round(us_aqi))}" if us_aqi is not None else "")
                + (f" · EU AQI {int(round(eu_aqi))}" if eu_aqi is not None else "")
                + (f" · PM2.5 {pm25} µg/m³" if pm25 is not None else "")
            ),
            source=src.source_name if src else "Open-Meteo Air Quality API (Copernicus CAMS)",
            data_type="modelled atmospheric grid (~10-40 km)",
            timestamp=src.data_timestamp if src else snap.retrieved_at,
        )
        return {
            "status": "ok",
            "location": snap.display_location,
            "category": category,
            "us_aqi": us_aqi,
            "european_aqi": eu_aqi,
            "pm2_5_ugm3": pm25,
            "pm10_ugm3": pm10,
            "no2_ugm3": no2,
            "ozone_ugm3": o3,
            "is_modelled": True,
            "source": src.source_name if src else "Open-Meteo Air Quality API (Copernicus CAMS)",
            "data_timestamp": src.data_timestamp if src else snap.retrieved_at,
            "summary": summary,
        }

    def get_traffic(
        self,
        latitude: float | None = None,
        longitude: float | None = None,
        road_name: str | None = None,
        location_name: str | None = None,
    ) -> dict[str, Any]:
        if location_name and (latitude is None or longitude is None):
            loc = self.resolve_location(location_name=location_name)
            lat = loc.latitude
            lon = loc.longitude
            road = road_name
            place_label = loc.display_name
        else:
            lat = (
                float(latitude)
                if latitude is not None
                else (self.selected_point.latitude if self.selected_point else self.selected_location.latitude)
            )
            lon = (
                float(longitude)
                if longitude is not None
                else (self.selected_point.longitude if self.selected_point else self.selected_location.longitude)
            )
            road = road_name or (self.selected_point.road_name if self.selected_point else None)
            place_label = (
                (self.selected_point.label if self.selected_point else None)
                or self.selected_location.display_name
            )

        segment = self.traffic_service.get_segment(
            latitude=lat,
            longitude=lon,
            road_name=road,
            force_refresh=self.force_refresh,
        )
        incidents = self.traffic_service.get_incidents(
            latitude=lat,
            longitude=lon,
            force_refresh=self.force_refresh,
        )

        simple_status = segment.simple_condition_label
        if not segment.configured:
            summary = (
                f"Live road traffic near {place_label} cannot be retrieved because "
                "the TomTom Orbis Traffic API key is not configured on the backend."
            )
            trace_status = "unconfigured"
        elif not segment.available:
            summary = f"Live road traffic near {place_label} is temporarily unavailable ({segment.message})."
            trace_status = "unavailable"
        elif not segment.matched_road:
            summary = (
                f"No supported road traffic segment matched directly at {place_label} "
                f"({lat:.4f}, {lon:.4f}). Try clicking directly on a nearby road on the 3D map."
            )
            trace_status = "partial"
        else:
            summary = (
                f"Traffic near {segment.nearest_road_name or place_label}: {simple_status}"
                + (
                    f" ({round(segment.current_speed_kmh)} km/h vs {round(segment.free_flow_speed_kmh)} km/h typical)"
                    if segment.current_speed_kmh is not None and segment.free_flow_speed_kmh is not None
                    else ""
                )
                + (f"; {incidents.count} nearby reported incident(s)." if incidents.count > 0 else "; no nearby incidents reported.")
            )
            trace_status = "ok"

        self._record_trace(
            "get_traffic",
            {"latitude": lat, "longitude": lon, "road_name": road},
            trace_status,
            summary,
            source=segment.provider,
            timestamp=segment.retrieved_at,
        )
        self._add_evidence(
            label=f"Road traffic ({segment.nearest_road_name or place_label})",
            value=(
                f"{simple_status}"
                + (
                    f" ({round(segment.current_speed_kmh)} km/h current / {round(segment.free_flow_speed_kmh)} km/h typical)"
                    if segment.current_speed_kmh is not None and segment.free_flow_speed_kmh is not None
                    else f" — {segment.message}"
                )
            ),
            source=segment.provider,
            data_type="live road telemetry" if segment.configured else "provider not configured",
            timestamp=segment.retrieved_at,
        )
        return {
            "status": segment.status,
            "configured": segment.configured,
            "available": segment.available,
            "matched_road": segment.matched_road,
            "place_label": place_label,
            "road_name": segment.nearest_road_name,
            "simple_label": simple_status,
            "condition_label": segment.condition_label,
            "current_speed_kmh": segment.current_speed_kmh,
            "free_flow_speed_kmh": segment.free_flow_speed_kmh,
            "relative_speed": segment.relative_speed,
            "road_closure": segment.road_closure,
            "incidents_count": incidents.count,
            "incidents": [inc.model_dump() for inc in incidents.incidents[:4]],
            "message": segment.message,
            "source": segment.provider,
            "retrieved_at": segment.retrieved_at,
            "summary": summary,
        }

    def get_building_information(self) -> dict[str, Any]:
        pt = self.selected_point
        if pt is None:
            summary = (
                f"You haven't clicked a specific building or spot on the 3D map yet — "
                f"the dashboard is currently viewing {self.selected_location.display_name}. "
                "Click any building, road, or park on the 3D map first to inspect its details."
            )
            self._record_trace(
                "get_building_information",
                {},
                "partial",
                summary,
                source="CityShield 3D Map Inspector",
                timestamp=utc_now_iso(),
            )
            return {
                "status": "no_point_selected",
                "selected_city": self.selected_location.display_name,
                "summary": summary,
            }

        kind = pt.feature_type or "location"
        has_building_name = bool(pt.building_name and pt.building_name.strip())
        display = pt.building_name or pt.road_name or pt.label or f"Coordinate {pt.latitude:.4f}, {pt.longitude:.4f}"

        details: list[str] = []
        if has_building_name:
            details.append(f"named '{pt.building_name}'")
        elif kind == "building":
            details.append("mapped building without a recorded name in OpenStreetMap")
        if pt.building_type:
            details.append(f"type: {pt.building_type}")
        if pt.height_m is not None:
            details.append(f"height ~{round(pt.height_m, 1)} m")
        if pt.levels is not None:
            details.append(f"{pt.levels} storeys")
        if pt.road_name:
            details.append(f"along {pt.road_name}")

        detail_str = ", ".join(details) if details else "selected map coordinate"
        summary = (
            f"You clicked a {kind} ({display}) at {pt.latitude:.5f}, {pt.longitude:.5f} — {detail_str}."
        )
        self._record_trace(
            "get_building_information",
            {"latitude": pt.latitude, "longitude": pt.longitude},
            "ok",
            summary,
            source="OpenFreeMap Vector Tiles / OpenStreetMap",
            timestamp=utc_now_iso(),
        )
        self._add_evidence(
            label="Selected 3D map feature",
            value=summary,
            source="OpenFreeMap Vector Tiles / OpenStreetMap",
            data_type="vector map metadata",
            timestamp=utc_now_iso(),
        )
        return {
            "status": "ok",
            "feature_type": kind,
            "display_label": display,
            "building_name": pt.building_name,
            "building_name_available": has_building_name,
            "building_type": pt.building_type,
            "road_name": pt.road_name,
            "road_class": pt.road_class,
            "height_m": pt.height_m,
            "levels": pt.levels,
            "latitude": pt.latitude,
            "longitude": pt.longitude,
            "summary": summary,
        }

    def compare_locations(self, locations: list[str]) -> dict[str, Any]:
        cleaned = [loc.strip() for loc in locations if isinstance(loc, str) and loc.strip()][:3]
        if len(cleaned) < 2:
            return {
                "status": "unavailable",
                "summary": "At least two valid location names are needed for a comparison.",
            }

        rows: list[dict[str, Any]] = []
        for name in cleaned:
            loc = self.resolve_location(location_name=name)
            snap = self.get_snapshot_cached(loc)
            wc = snap.weather_current
            aq = snap.air_quality_current
            temp = wc["temperature_2m"].value if wc.get("temperature_2m") else None
            humidity = wc["relative_humidity_2m"].value if wc.get("relative_humidity_2m") else None
            rain = wc["precipitation"].value if wc.get("precipitation") else None
            us_aqi = aq["us_aqi"].value if aq.get("us_aqi") else None
            pm25 = aq["pm2_5"].value if aq.get("pm2_5") else None
            cat = classify_us_aqi_label(
                float(us_aqi) if isinstance(us_aqi, (int, float)) else None
            ) or classify_eu_aqi_label(
                float(aq["european_aqi"].value)
                if aq.get("european_aqi") and isinstance(aq["european_aqi"].value, (int, float))
                else None
            )
            rows.append(
                {
                    "location": snap.display_location,
                    "short_name": snap.location.name,
                    "temperature_c": temp,
                    "humidity_pct": humidity,
                    "rainfall_mm": rain,
                    "us_aqi": us_aqi,
                    "pm2_5_ugm3": pm25,
                    "air_quality_category": cat or "Unavailable",
                    "retrieved_at": snap.retrieved_at,
                }
            )
            self._add_evidence(
                label=f"{snap.location.name} snapshot",
                value=(
                    f"{temp}°C, humidity {humidity}%, air quality {cat or 'N/A'}"
                    + (f" (US AQI {int(round(float(us_aqi)))})" if isinstance(us_aqi, (int, float)) else "")
                ),
                source="Open-Meteo Weather + Copernicus CAMS",
                data_type="modelled comparison",
                timestamp=snap.retrieved_at,
            )

        summary_parts = [
            f"{r['short_name']}: {r['temperature_c']}°C, air quality {r['air_quality_category']}"
            + (f" (US AQI {int(round(float(r['us_aqi'])))})" if isinstance(r['us_aqi'], (int, float)) else "")
            for r in rows
        ]
        summary = "Live comparison — " + " | ".join(summary_parts) + "."
        self._record_trace(
            "compare_locations",
            {"locations": cleaned},
            "ok",
            summary,
            source="Open-Meteo Weather + Copernicus CAMS",
            timestamp=utc_now_iso(),
        )
        return {"status": "ok", "locations": rows, "summary": summary}

    def get_data_sources(
        self,
        location_name: str | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
    ) -> dict[str, Any]:
        loc = self.resolve_location(
            location_name=location_name, latitude=latitude, longitude=longitude
        )
        snap = self.get_snapshot_cached(loc)
        weather_src = snap.sources.get("weather")
        aq_src = snap.sources.get("air_quality")
        traffic_health = self.traffic_service.check_health(force_refresh=False)

        missing_clean = list(snap.data_quality.missing_fields)
        stale_clean = list(snap.data_quality.stale_fields)

        summary = (
            f"Weather & air quality for {snap.display_location} come from Open-Meteo and Copernicus CAMS "
            f"numerical/atmospheric models (not street-level sensors), retrieved at {snap.retrieved_at} "
            f"(freshness: {snap.data_quality.freshness_status})."
        )
        self._record_trace(
            "get_data_sources",
            {"location": snap.display_location},
            "ok",
            summary,
            source="CityShield Diagnostics & Provenance",
            timestamp=snap.retrieved_at,
        )
        self._add_evidence(
            label="Data freshness & quality",
            value=f"Status: {snap.data_quality.overall_status} ({snap.data_quality.freshness_status}); retrieved {snap.retrieved_at}",
            source="Open-Meteo + Copernicus CAMS",
            data_type="system provenance",
            timestamp=snap.retrieved_at,
        )
        return {
            "status": "ok",
            "location": snap.display_location,
            "retrieved_at": snap.retrieved_at,
            "is_cached": snap.is_cached,
            "freshness_status": snap.data_quality.freshness_status,
            "overall_quality": snap.data_quality.overall_status,
            "missing_fields": missing_clean,
            "stale_fields": stale_clean,
            "weather_source": weather_src.model_dump() if weather_src else None,
            "air_quality_source": aq_src.model_dump() if aq_src else None,
            "traffic_configured": traffic_health.configured,
            "traffic_status": traffic_health.status,
            "limitations": snap.limitations,
            "summary": summary,
        }
