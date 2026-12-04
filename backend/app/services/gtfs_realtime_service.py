from __future__ import annotations

import threading
import time
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.vehicles import (
    LiveTransitVehicle,
    TransitHealthResponse,
    VehiclePositionsResponse,
)
from app.utils.time_utils import utc_now, utc_now_iso


class GtfsRealtimeService:
    """
    Adapter for optional live GTFS-Realtime VehiclePositions feeds (JSON GTFS-RT).
    Validates feed reachability, coordinate bounds, and timestamp freshness so
    stale or offline transit feeds are never displayed as live vehicles.
    """

    SIMULATION_NOTICE = (
        "Vehicle movement is simulated. Live road-speed data is currently unavailable."
    )

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session
        self._lock = threading.Lock()
        self._feed_cache: tuple[
            list[LiveTransitVehicle],
            TransitHealthResponse,
            datetime,
        ] | None = None

    @property
    def is_configured(self) -> bool:
        return self.settings.gtfs_configured

    def get_health(self, force_refresh: bool = False) -> TransitHealthResponse:
        _, health = self._fetch_or_cache(force_refresh=force_refresh)
        return health

    def get_positions(
        self,
        bbox: tuple[float, float, float, float] | None = None,
        force_refresh: bool = False,
        limit: int = 120,
    ) -> VehiclePositionsResponse:
        vehicles, health = self._fetch_or_cache(force_refresh=force_refresh)

        if not health.live:
            filtered: list[LiveTransitVehicle] = []
        elif bbox is not None:
            min_lon, min_lat, max_lon, max_lat = bbox
            filtered = [
                v
                for v in vehicles
                if min_lat <= v.latitude <= max_lat and min_lon <= v.longitude <= max_lon
            ][:limit]
        else:
            filtered = vehicles[:limit]

        return VehiclePositionsResponse(
            live_transit_configured=health.configured,
            live_transit_available=health.live,
            live_transit_stale=health.stale,
            transit_provider=health.provider,
            transit_message=health.message,
            transit_age_seconds=health.age_seconds,
            transit_count=len(filtered),
            live_transit=filtered,
            simulation_notice=self.SIMULATION_NOTICE,
            retrieved_at=utc_now_iso(),
        )

    def _fetch_or_cache(
        self,
        force_refresh: bool = False,
    ) -> tuple[list[LiveTransitVehicle], TransitHealthResponse]:
        if not self.is_configured:
            return [], TransitHealthResponse(
                configured=False,
                available=False,
                live=False,
                stale=False,
                status="provider_unconfigured",
                provider=self.settings.gtfs_rt_provider_name,
                message="No GTFS-Realtime transit feed configured (set GTFS_RT_VEHICLE_POSITIONS_URL).",
                checked_at=utc_now_iso(),
            )

        now = utc_now()
        with self._lock:
            if not force_refresh and self._feed_cache is not None:
                cached_vehicles, cached_health, expires_at = self._feed_cache
                if now < expires_at:
                    return deepcopy(cached_vehicles), deepcopy(cached_health)

        client = self.session or requests
        try:
            resp = client.get(
                self.settings.gtfs_rt_vehicle_positions_url,
                headers={"User-Agent": "CityShieldAI/2.0 (transit telemetry)"},
                timeout=min(8.0, self.settings.request_timeout_seconds),
            )
            resp.raise_for_status()
        except requests.RequestException as exc:
            health = TransitHealthResponse(
                configured=True,
                available=False,
                live=False,
                stale=False,
                status="provider_unavailable",
                provider=self.settings.gtfs_rt_provider_name,
                message=f"Live transit feed unreachable ({type(exc).__name__}).",
                checked_at=utc_now_iso(),
            )
            return [], health

        content_type = (resp.headers.get("Content-Type") or "").lower()
        is_protobuf = (
            "protobuf" in content_type
            or "octet-stream" in content_type
            or self.settings.gtfs_rt_vehicle_positions_url.lower().endswith(".pb")
        )

        if is_protobuf:
            vehicles, health = self._parse_protobuf_feed(resp.content)
        else:
            try:
                payload: dict[str, Any] = resp.json()
                vehicles, health = self._parse_json_feed(payload)
            except ValueError:
                # Some servers serve protobuf under generic binary content-type
                vehicles, health = self._parse_protobuf_feed(resp.content)

        if not health.available:
            return [], health

        with self._lock:
            self._feed_cache = (
                deepcopy(vehicles),
                deepcopy(health),
                now + timedelta(seconds=20),
            )
        return vehicles, health

    def _parse_protobuf_feed(
        self,
        raw_bytes: bytes,
    ) -> tuple[list[LiveTransitVehicle], TransitHealthResponse]:
        """Decode binary GTFS-Realtime protobuf VehiclePositions payload via google.transit."""
        try:
            from google.transit import gtfs_realtime_pb2
        except ImportError:
            return [], TransitHealthResponse(
                configured=True,
                available=False,
                live=False,
                stale=False,
                status="provider_unavailable",
                provider=self.settings.gtfs_rt_provider_name,
                message="gtfs-realtime-bindings is required for binary .pb GTFS-RT decoding.",
                checked_at=utc_now_iso(),
            )

        feed = gtfs_realtime_pb2.FeedMessage()
        try:
            feed.ParseFromString(raw_bytes)
        except Exception as exc:  # noqa: BLE001
            return [], TransitHealthResponse(
                configured=True,
                available=False,
                live=False,
                stale=False,
                status="provider_unavailable",
                provider=self.settings.gtfs_rt_provider_name,
                message=f"Invalid GTFS-Realtime protobuf payload ({type(exc).__name__}).",
                checked_at=utc_now_iso(),
            )

        now_epoch = int(time.time())
        feed_ts = int(feed.header.timestamp) if feed.header.timestamp else None
        age_seconds = max(0, now_epoch - feed_ts) if feed_ts is not None else None
        total_entities = len(feed.entity)

        if feed_ts is None or (
            age_seconds is not None and age_seconds > self.settings.gtfs_rt_stale_seconds
        ):
            return [], TransitHealthResponse(
                configured=True,
                available=True,
                live=False,
                stale=True,
                status="stale_feed",
                provider=self.settings.gtfs_rt_provider_name,
                message=(
                    f"Transit feed timestamp is stale ({age_seconds}s old; max {self.settings.gtfs_rt_stale_seconds}s). "
                    "Stale vehicles hidden."
                ),
                feed_timestamp=feed_ts,
                age_seconds=age_seconds,
                total_entities=total_entities,
                checked_at=utc_now_iso(),
            )

        parsed: list[LiveTransitVehicle] = []
        for entity in feed.entity:
            if not entity.HasField("vehicle") or not entity.vehicle.HasField("position"):
                continue
            pos = entity.vehicle.position
            lat = float(pos.latitude)
            lon = float(pos.longitude)
            if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0) or (lat == 0.0 and lon == 0.0):
                continue

            v_ts = int(entity.vehicle.timestamp) if entity.vehicle.timestamp else None
            v_age = max(0, now_epoch - v_ts) if v_ts is not None else None
            if v_age is not None and v_age > self.settings.gtfs_rt_stale_seconds * 2:
                continue

            vid = str(entity.vehicle.vehicle.id or entity.id or f"bus-{len(parsed) + 1}")
            v_label = entity.vehicle.vehicle.label or None
            route_id = entity.vehicle.trip.route_id or None
            trip_id = entity.vehicle.trip.trip_id or None
            bearing = float(pos.bearing) if pos.HasField("bearing") else None
            speed_kmh = round(float(pos.speed) * 3.6, 1) if pos.HasField("speed") else None

            parsed.append(
                LiveTransitVehicle(
                    entity_id=str(entity.id or vid),
                    vehicle_id=vid,
                    vehicle_label=v_label,
                    route_id=route_id,
                    trip_id=trip_id,
                    latitude=round(lat, 6),
                    longitude=round(lon, 6),
                    bearing=bearing,
                    speed_kmh=speed_kmh,
                    timestamp=v_ts,
                    age_seconds=v_age,
                )
            )

        is_live = len(parsed) > 0
        return parsed, TransitHealthResponse(
            configured=True,
            available=True,
            live=is_live,
            stale=not is_live,
            status="live" if is_live else "stale_feed",
            provider=self.settings.gtfs_rt_provider_name,
            message=(
                f"{len(parsed)} verified live public transit vehicle(s) decoded via protobuf ({age_seconds}s ago)."
                if is_live
                else "GTFS-Realtime protobuf returned no fresh vehicle coordinates."
            ),
            feed_timestamp=feed_ts,
            age_seconds=age_seconds,
            total_entities=total_entities,
            checked_at=utc_now_iso(),
        )

    def _parse_json_feed(
        self,
        payload: dict[str, Any],
    ) -> tuple[list[LiveTransitVehicle], TransitHealthResponse]:
        header = payload.get("header") or {}
        entities = payload.get("entity") or []
        now_epoch = int(time.time())

        raw_ts = header.get("timestamp")
        feed_ts: int | None = None
        if raw_ts is not None:
            try:
                feed_ts = int(float(raw_ts))
            except (TypeError, ValueError):
                feed_ts = None

        age_seconds = max(0, now_epoch - feed_ts) if feed_ts is not None else None
        if feed_ts is None or (age_seconds is not None and age_seconds > self.settings.gtfs_rt_stale_seconds):
            return [], TransitHealthResponse(
                configured=True,
                available=True,
                live=False,
                stale=True,
                status="stale_feed",
                provider=self.settings.gtfs_rt_provider_name,
                message=(
                    f"Transit feed timestamp is stale ({age_seconds}s old; max {self.settings.gtfs_rt_stale_seconds}s). "
                    "Stale vehicles hidden."
                ),
                feed_timestamp=feed_ts,
                age_seconds=age_seconds,
                total_entities=len(entities) if isinstance(entities, list) else 0,
                checked_at=utc_now_iso(),
            )

        parsed: list[LiveTransitVehicle] = []
        if not isinstance(entities, list):
            entities = []

        for item in entities:
            veh = item.get("vehicle") or {}
            pos = veh.get("position") or {}
            lat = pos.get("latitude")
            lon = pos.get("longitude")
            if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
                continue
            if not (-90.0 <= float(lat) <= 90.0) or not (-180.0 <= float(lon) <= 180.0):
                continue

            v_desc = veh.get("vehicle") or {}
            trip = veh.get("trip") or {}
            v_ts_raw = veh.get("timestamp")
            v_ts: int | None = None
            v_age: int | None = None
            if v_ts_raw is not None:
                try:
                    v_ts = int(float(v_ts_raw))
                    v_age = max(0, now_epoch - v_ts)
                except (TypeError, ValueError):
                    v_ts = None

            # Drop individual vehicles whose telemetry is older than 2x freshness window
            if v_age is not None and v_age > self.settings.gtfs_rt_stale_seconds * 2:
                continue

            raw_speed = pos.get("speed")
            speed_kmh = (
                round(float(raw_speed) * 3.6, 1)
                if isinstance(raw_speed, (int, float))
                else None
            )
            bearing = (
                float(pos["bearing"])
                if isinstance(pos.get("bearing"), (int, float))
                else None
            )
            vid = str(v_desc.get("id") or item.get("id") or f"bus-{len(parsed) + 1}")
            parsed.append(
                LiveTransitVehicle(
                    entity_id=str(item.get("id") or vid),
                    vehicle_id=vid,
                    vehicle_label=v_desc.get("label"),
                    route_id=trip.get("routeId") or trip.get("route_id"),
                    trip_id=trip.get("tripId") or trip.get("trip_id"),
                    latitude=round(float(lat), 6),
                    longitude=round(float(lon), 6),
                    bearing=bearing,
                    speed_kmh=speed_kmh,
                    timestamp=v_ts,
                    age_seconds=v_age,
                )
            )

        is_live = len(parsed) > 0
        status = "live" if is_live else "stale_feed"
        message = (
            f"{len(parsed)} verified live public transit vehicle(s) reported ({age_seconds}s ago)."
            if is_live
            else "GTFS-Realtime feed returned no fresh vehicle coordinates."
        )
        return parsed, TransitHealthResponse(
            configured=True,
            available=True,
            live=is_live,
            stale=not is_live,
            status=status,  # type: ignore[arg-type]
            provider=self.settings.gtfs_rt_provider_name,
            message=message,
            feed_timestamp=feed_ts,
            age_seconds=age_seconds,
            total_entities=len(entities),
            checked_at=utc_now_iso(),
        )
