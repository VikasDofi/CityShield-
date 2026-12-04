from __future__ import annotations

import math
import threading
import time
import uuid
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.traffic import (
    TrafficCoordinates,
    TrafficHealthResponse,
    TrafficIncidentItem,
    TrafficIncidentsResponse,
    TrafficSegmentResponse,
)
from app.utils.errors import AppValidationError, ExternalAPIError
from app.utils.time_utils import utc_now, utc_now_iso

MAGNITUDE_LABELS: dict[int, str] = {
    0: "unknown",
    1: "minor",
    2: "moderate",
    3: "major",
    4: "indefinite",
}


class TrafficService:
    """
    Server-side adapter for TomTom Orbis Maps Traffic API v2 & Flow Segment Data.
    Never exposes TOMTOM_API_KEY in responses or logs, and never fabricates traffic states.
    """

    PROVIDER_NAME = "TomTom Orbis Maps Traffic API"

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session
        self._lock = threading.Lock()
        self._segment_cache: dict[
            tuple[float, float], tuple[TrafficSegmentResponse, datetime]
        ] = {}
        self._incidents_cache: dict[
            tuple[float, float], tuple[TrafficIncidentsResponse, datetime]
        ] = {}
        self._tile_cache: dict[
            tuple[str, int, int, int], tuple[bytes, str, datetime]
        ] = {}
        self._health_cache: tuple[TrafficHealthResponse, datetime] | None = None

    @property
    def is_configured(self) -> bool:
        return self.settings.traffic_configured

    @staticmethod
    def to_simple_condition_label(
        condition_label: str | None,
        status: str | None = None,
    ) -> str:
        """Map technical traffic flow status to plain citizen-first wording."""
        if condition_label == "Road Closure Confirmed":
            return "Road closed"
        if condition_label == "Severe Slowdown":
            return "Heavy traffic"
        if condition_label == "Slower Traffic":
            return "Slowing down"
        if condition_label == "Flowing Traffic":
            return "Moving well"
        if status in {"provider_unconfigured", "provider_unavailable", "no_road_segment"}:
            return "Road information unavailable"
        return "Road information unavailable"

    @staticmethod
    def _derive_condition(
        relative_speed: float | None,
        road_closure: bool | None,
    ) -> tuple[str, str | None]:
        """
        Compute CityShield-derived human-readable interpretation strictly from measured speed ratio.
        Never claims an official TomTom severity score when data is absent.
        """
        if road_closure is True:
            return (
                "Road Closure Confirmed",
                "CityShield-derived label from TomTom roadClosure=true",
            )
        if relative_speed is None:
            return ("Unknown", None)
        if relative_speed < 0.45:
            return (
                "Severe Slowdown",
                "CityShield-derived interpretation of TomTom relative_speed < 0.45",
            )
        if relative_speed < 0.75:
            return (
                "Slower Traffic",
                "CityShield-derived interpretation of TomTom relative_speed 0.45–0.74",
            )
        return (
            "Flowing Traffic",
            "CityShield-derived interpretation of TomTom relative_speed >= 0.75",
        )

    @staticmethod
    def _parse_incidents_payload(payload: dict[str, Any]) -> list[TrafficIncidentItem]:
        raw_incidents = payload.get("incidents") or []
        items: list[TrafficIncidentItem] = []

        for idx, inc in enumerate(raw_incidents):
            if not isinstance(inc, dict):
                continue
            props = inc.get("properties") if isinstance(inc.get("properties"), dict) else {}
            events = props.get("events") if isinstance(props.get("events"), list) else []
            first_event = events[0] if events and isinstance(events[0], dict) else {}

            raw_mag = props.get("magnitudeOfDelay")
            delay_code: int | None = None
            if isinstance(raw_mag, int):
                delay_code = raw_mag
                delay_label = MAGNITUDE_LABELS.get(raw_mag, "unknown")
            elif isinstance(raw_mag, str):
                delay_label = raw_mag.lower()
            else:
                delay_label = "unknown"

            descriptions = [
                str(ev.get("description")).strip()
                for ev in events
                if isinstance(ev, dict) and ev.get("description")
            ]
            description = (
                "; ".join(descriptions)
                if descriptions
                else str(first_event.get("description") or "Confirmed traffic incident")
            )

            geom = inc.get("geometry") if isinstance(inc.get("geometry"), dict) else {}
            geom_type = geom.get("type")
            coords_raw = geom.get("coordinates")
            parsed_coords: list[list[float]] = []
            if isinstance(coords_raw, list):
                if geom_type == "Point" and len(coords_raw) >= 2:
                    parsed_coords = [[float(coords_raw[0]), float(coords_raw[1])]]
                elif geom_type in {"LineString", "MultiPoint"}:
                    parsed_coords = [
                        [float(c[0]), float(c[1])]
                        for c in coords_raw
                        if isinstance(c, list) and len(c) >= 2
                    ][:50]

            raw_roads = props.get("roadNumbers")
            road_numbers = (
                [str(r) for r in raw_roads if r]
                if isinstance(raw_roads, list)
                else []
            )

            items.append(
                TrafficIncidentItem(
                    incident_id=str(
                        inc.get("id") or props.get("id") or f"inc_{idx}_{uuid.uuid4().hex[:6]}"
                    ),
                    delay_magnitude=delay_label,
                    delay_code=delay_code,
                    description=description,
                    road_numbers=road_numbers,
                    from_location=props.get("from"),
                    to_location=props.get("to"),
                    start_time=props.get("startTime"),
                    end_time=props.get("endTime"),
                    coordinates=parsed_coords,
                    geometry_type=geom_type,
                )
            )
        return items

    def check_health(self, force_refresh: bool = False) -> TrafficHealthResponse:
        """Check whether TomTom Orbis Traffic API is configured and reachable."""
        now = utc_now()
        if not self.is_configured:
            return TrafficHealthResponse(
                configured=False,
                status="unconfigured",
                provider=self.PROVIDER_NAME,
                message="Traffic provider configuration required.",
                checked_at=utc_now_iso(),
            )

        with self._lock:
            if not force_refresh and self._health_cache is not None:
                report, expires_at = self._health_cache
                if now < expires_at:
                    return report.model_copy()

        client = self.session or requests
        probe_url = (
            f"{self.settings.tomtom_base_url}/maps/orbis/traffic/flow/vector/tile/14/11723/7596"
        )
        started = time.perf_counter()
        try:
            resp = client.get(
                probe_url,
                params={"apiVersion": 2, "key": self.settings.tomtom_api_key},
                timeout=4.0,
            )
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            ok = resp.status_code == 200
            report = TrafficHealthResponse(
                configured=True,
                status="available" if ok else "unavailable",
                provider=self.PROVIDER_NAME,
                message=(
                    "TomTom Orbis Maps Traffic API is reachable."
                    if ok
                    else f"TomTom probe returned HTTP {resp.status_code}."
                ),
                latency_ms=latency_ms,
                http_status=resp.status_code,
                checked_at=utc_now_iso(),
            )
        except requests.RequestException as exc:
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            report = TrafficHealthResponse(
                configured=True,
                status="unavailable",
                provider=self.PROVIDER_NAME,
                message=f"TomTom connectivity failed ({type(exc).__name__}).",
                latency_ms=latency_ms,
                http_status=None,
                checked_at=utc_now_iso(),
            )

        with self._lock:
            self._health_cache = (
                report.model_copy(),
                now + timedelta(seconds=self.settings.diagnostics_cache_ttl_seconds),
            )
        return report

    def get_segment(
        self,
        latitude: float,
        longitude: float,
        zoom: int = 15,
        road_name: str | None = None,
        force_refresh: bool = False,
    ) -> TrafficSegmentResponse:
        """Query TomTom flow segment speed/closure data near the clicked coordinates."""
        coords = TrafficCoordinates(latitude=latitude, longitude=longitude)
        cleaned_road = road_name.strip() if road_name and road_name.strip() else None

        if not self.is_configured:
            return TrafficSegmentResponse(
                configured=False,
                available=False,
                matched_road=False,
                status="provider_unconfigured",
                message="Traffic provider configuration required.",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                nearest_road_name=cleaned_road,
                condition_label="Provider Unconfigured",
                condition_basis=None,
                retrieved_at=utc_now_iso(),
            )

        key = (round(latitude, 4), round(longitude, 4))
        now = utc_now()
        with self._lock:
            cached_entry = self._segment_cache.get(key)

        if not force_refresh and cached_entry is not None:
            cached_resp, expires_at = cached_entry
            if now < expires_at:
                returned = deepcopy(cached_resp)
                returned.is_cached = True
                returned.cache_age_seconds = max(
                    0,
                    int(
                        (
                            now
                            - (
                                expires_at
                                - timedelta(seconds=self.settings.traffic_cache_ttl_seconds)
                            )
                        ).total_seconds()
                    ),
                )
                if cleaned_road and not returned.nearest_road_name:
                    returned.nearest_road_name = cleaned_road
                return returned

        client = self.session or requests
        url = (
            f"{self.settings.tomtom_base_url}/traffic/services/4/flowSegmentData/absolute/"
            f"{max(0, min(22, int(zoom)))}/json"
        )
        try:
            resp = client.get(
                url,
                params={
                    "key": self.settings.tomtom_api_key,
                    "point": f"{round(latitude, 6)},{round(longitude, 6)}",
                    "unit": "KMPH",
                },
                timeout=self.settings.request_timeout_seconds,
            )
        except requests.RequestException as exc:
            return TrafficSegmentResponse(
                configured=True,
                available=False,
                matched_road=False,
                status="provider_unavailable",
                message=f"Traffic request failed ({type(exc).__name__}).",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                nearest_road_name=cleaned_road,
                condition_label="Unavailable",
                retrieved_at=utc_now_iso(),
            )

        retrieved_at = utc_now_iso()
        if resp.status_code in {400, 404}:
            no_match = TrafficSegmentResponse(
                configured=True,
                available=True,
                matched_road=False,
                status="no_road_segment",
                message="No supported road traffic segment found at this location.",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                nearest_road_name=cleaned_road,
                condition_label="No Road Segment",
                retrieved_at=retrieved_at,
            )
            with self._lock:
                self._segment_cache[key] = (
                    deepcopy(no_match),
                    now + timedelta(seconds=self.settings.traffic_cache_ttl_seconds),
                )
            return no_match

        if resp.status_code != 200:
            return TrafficSegmentResponse(
                configured=True,
                available=False,
                matched_road=False,
                status="provider_unavailable",
                message=f"Traffic provider returned HTTP {resp.status_code}.",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                nearest_road_name=cleaned_road,
                condition_label="Unavailable",
                retrieved_at=retrieved_at,
            )

        try:
            payload = resp.json()
        except ValueError:
            payload = {}

        seg = payload.get("flowSegmentData") if isinstance(payload, dict) else None
        if not isinstance(seg, dict):
            return TrafficSegmentResponse(
                configured=True,
                available=True,
                matched_road=False,
                status="no_road_segment",
                message="No supported road traffic segment found at this location.",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                nearest_road_name=cleaned_road,
                condition_label="No Road Segment",
                retrieved_at=retrieved_at,
            )

        cur_speed = seg.get("currentSpeed")
        free_speed = seg.get("freeFlowSpeed")
        current_speed_kmh = (
            float(cur_speed) if isinstance(cur_speed, (int, float)) else None
        )
        free_flow_speed_kmh = (
            float(free_speed) if isinstance(free_speed, (int, float)) else None
        )
        relative_speed: float | None = None
        if (
            current_speed_kmh is not None
            and free_flow_speed_kmh is not None
            and free_flow_speed_kmh > 0
        ):
            relative_speed = round(
                min(max(current_speed_kmh / free_flow_speed_kmh, 0.0), 1.0), 3
            )

        road_closure = (
            bool(seg.get("roadClosure"))
            if seg.get("roadClosure") is not None
            else None
        )
        condition_label, condition_basis = self._derive_condition(
            relative_speed, road_closure
        )

        result = TrafficSegmentResponse(
            configured=True,
            available=True,
            matched_road=True,
            status="ok",
            message="Live road traffic segment retrieved.",
            provider=self.PROVIDER_NAME,
            coordinates=coords,
            nearest_road_name=cleaned_road,
            road_category=seg.get("frc"),
            current_speed_kmh=current_speed_kmh,
            free_flow_speed_kmh=free_flow_speed_kmh,
            relative_speed=relative_speed,
            current_travel_time_s=(
                int(seg["currentTravelTime"])
                if isinstance(seg.get("currentTravelTime"), (int, float))
                else None
            ),
            free_flow_travel_time_s=(
                int(seg["freeFlowTravelTime"])
                if isinstance(seg.get("freeFlowTravelTime"), (int, float))
                else None
            ),
            confidence=(
                round(float(seg["confidence"]), 3)
                if isinstance(seg.get("confidence"), (int, float))
                else None
            ),
            road_closure=road_closure,
            condition_label=condition_label,
            simple_condition_label=self.to_simple_condition_label(
                condition_label, status="ok"
            ),
            condition_basis=condition_basis,
            retrieved_at=retrieved_at,
        )

        with self._lock:
            self._segment_cache[key] = (
                deepcopy(result),
                now + timedelta(seconds=self.settings.traffic_cache_ttl_seconds),
            )
        return result

    def get_incidents(
        self,
        latitude: float,
        longitude: float,
        radius_deg: float = 0.015,
        force_refresh: bool = False,
    ) -> TrafficIncidentsResponse:
        """Query TomTom Orbis Traffic Incident Details v2 inside bounding box around point."""
        coords = TrafficCoordinates(latitude=latitude, longitude=longitude)

        if not self.is_configured:
            return TrafficIncidentsResponse(
                configured=False,
                available=False,
                status="provider_unconfigured",
                message="Traffic provider configuration required.",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                retrieved_at=utc_now_iso(),
            )

        key = (round(latitude, 3), round(longitude, 3))
        now = utc_now()
        with self._lock:
            cached_entry = self._incidents_cache.get(key)

        if not force_refresh and cached_entry is not None:
            cached_resp, expires_at = cached_entry
            if now < expires_at:
                returned = deepcopy(cached_resp)
                returned.is_cached = True
                returned.cache_age_seconds = max(
                    0,
                    int(
                        (
                            now
                            - (
                                expires_at
                                - timedelta(seconds=self.settings.traffic_cache_ttl_seconds)
                            )
                        ).total_seconds()
                    ),
                )
                return returned

        clamped_radius = min(max(radius_deg, 0.002), 0.1)
        lon_scale = max(math.cos(math.radians(latitude)), 0.2)
        d_lon = clamped_radius / lon_scale
        min_lon = max(-180.0, round(longitude - d_lon, 5))
        max_lon = min(180.0, round(longitude + d_lon, 5))
        min_lat = max(-85.0, round(latitude - clamped_radius, 5))
        max_lat = min(85.0, round(latitude + clamped_radius, 5))
        bbox = f"{min_lon},{min_lat},{max_lon},{max_lat}"

        client = self.session or requests
        url = f"{self.settings.tomtom_base_url}/maps/orbis/traffic/incidentDetails"
        try:
            resp = client.get(
                url,
                params={
                    "apiVersion": 2,
                    "bbox": bbox,
                    "timeValidity": "present",
                    "key": self.settings.tomtom_api_key,
                },
                timeout=self.settings.request_timeout_seconds,
            )
        except requests.RequestException as exc:
            return TrafficIncidentsResponse(
                configured=True,
                available=False,
                status="provider_unavailable",
                message=f"Incident feed request failed ({type(exc).__name__}).",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                retrieved_at=utc_now_iso(),
            )

        if resp.status_code != 200:
            return TrafficIncidentsResponse(
                configured=True,
                available=False,
                status="provider_unavailable",
                message=f"Incident feed returned HTTP {resp.status_code}.",
                provider=self.PROVIDER_NAME,
                coordinates=coords,
                retrieved_at=utc_now_iso(),
            )

        try:
            payload = resp.json()
        except ValueError:
            payload = {}

        incidents = (
            self._parse_incidents_payload(payload) if isinstance(payload, dict) else []
        )
        result = TrafficIncidentsResponse(
            configured=True,
            available=True,
            status="ok",
            message=(
                f"{len(incidents)} confirmed incident(s) returned nearby."
                if incidents
                else "No active incidents reported in bounding box."
            ),
            provider=self.PROVIDER_NAME,
            coordinates=coords,
            count=len(incidents),
            incidents=incidents,
            retrieved_at=utc_now_iso(),
        )
        with self._lock:
            self._incidents_cache[key] = (
                deepcopy(result),
                now + timedelta(seconds=self.settings.traffic_cache_ttl_seconds),
            )
        return result

    def get_vector_tile(
        self,
        tile_kind: str,
        z: int,
        x: int,
        y: int,
    ) -> tuple[bytes, str]:
        """Proxy TomTom Orbis vector flow/incident .pbf tiles without exposing TOMTOM_API_KEY."""
        if not self.is_configured:
            raise ExternalAPIError(
                "Traffic provider configuration required.",
                status_code=503,
                details={"code": "traffic_provider_unconfigured"},
            )

        if z < 0 or z > 22:
            raise AppValidationError("Tile zoom 'z' must be between 0 and 22.")
        max_coord = (1 << z) - 1
        if x < 0 or x > max_coord or y < 0 or y > max_coord:
            raise AppValidationError("Tile coordinates (x, y) out of range for zoom.")

        cache_key = (tile_kind, z, x, y)
        now = utc_now()
        with self._lock:
            cached = self._tile_cache.get(cache_key)
            if cached is not None:
                data, ctype, expires_at = cached
                if now < expires_at:
                    return data, ctype

        subpath = (
            "flow/vector/tile" if tile_kind == "flow" else "incidents/vector/tile"
        )
        url = (
            f"{self.settings.tomtom_base_url}/maps/orbis/traffic/{subpath}/{z}/{x}/{y}"
        )
        client = self.session or requests
        try:
            resp = client.get(
                url,
                params={"apiVersion": 2, "key": self.settings.tomtom_api_key},
                timeout=self.settings.request_timeout_seconds,
            )
        except requests.Timeout as exc:
            raise ExternalAPIError(
                "TomTom vector tile request timed out.",
                status_code=504,
            ) from exc
        except requests.RequestException as exc:
            raise ExternalAPIError(
                f"TomTom vector tile failure ({type(exc).__name__}).",
                status_code=502,
            ) from exc

        if resp.status_code == 204:
            content_type = "application/vnd.mapbox-vector-tile"
            body = b""
        elif resp.status_code == 200:
            content_type = resp.headers.get(
                "Content-Type", "application/vnd.mapbox-vector-tile"
            )
            body = resp.content
        else:
            raise ExternalAPIError(
                f"TomTom vector tile upstream returned HTTP {resp.status_code}.",
                status_code=502,
            )

        with self._lock:
            self._tile_cache[cache_key] = (
                body,
                content_type,
                now + timedelta(seconds=self.settings.traffic_tile_cache_ttl_seconds),
            )
        return body, content_type

    def get_raster_flow_tile(self, z: int, x: int, y: int) -> tuple[bytes, str]:
        """Proxy TomTom Traffic Map Flow Raster tiles (PNG) without exposing TOMTOM_API_KEY."""
        if not self.is_configured:
            raise ExternalAPIError(
                "Traffic provider configuration required.",
                status_code=503,
                details={"code": "traffic_provider_unconfigured"},
            )

        if z < 0 or z > 22:
            raise AppValidationError("Tile zoom 'z' must be between 0 and 22.")
        max_coord = (1 << z) - 1
        if x < 0 or x > max_coord or y < 0 or y > max_coord:
            raise AppValidationError("Tile coordinates (x, y) out of range for zoom.")

        cache_key = ("flow-raster", z, x, y)
        now = utc_now()
        with self._lock:
            cached = self._tile_cache.get(cache_key)
            if cached is not None:
                data, ctype, expires_at = cached
                if now < expires_at:
                    return data, ctype

        url = (
            f"{self.settings.tomtom_base_url}/traffic/map/4/tile/flow/relative/"
            f"{z}/{x}/{y}.png"
        )
        client = self.session or requests
        try:
            resp = client.get(
                url,
                params={"key": self.settings.tomtom_api_key, "tileSize": 256},
                timeout=self.settings.request_timeout_seconds,
            )
        except requests.Timeout as exc:
            raise ExternalAPIError(
                "TomTom raster tile request timed out.",
                status_code=504,
            ) from exc
        except requests.RequestException as exc:
            raise ExternalAPIError(
                f"TomTom raster tile failure ({type(exc).__name__}).",
                status_code=502,
            ) from exc

        if resp.status_code == 204:
            content_type = "image/png"
            body = b""
        elif resp.status_code == 200:
            content_type = resp.headers.get("Content-Type", "image/png")
            body = resp.content
        else:
            raise ExternalAPIError(
                f"TomTom raster tile upstream returned HTTP {resp.status_code}.",
                status_code=502,
            )

        with self._lock:
            self._tile_cache[cache_key] = (
                body,
                content_type,
                now + timedelta(seconds=self.settings.traffic_tile_cache_ttl_seconds),
            )
        return body, content_type
