from __future__ import annotations

import threading
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.vehicles import RoadsNearbyResponse, SimulationRoadLine
from app.services.traffic_service import TrafficService
from app.utils.overpass_client import lat_lon_bbox, query_overpass_elements
from app.utils.time_utils import utc_now, utc_now_iso


def parse_road_elements(
    elements: list[dict[str, Any]],
    global_speed_factor: float,
    center_closed: bool = False,
) -> list[SimulationRoadLine]:
    roads: list[SimulationRoadLine] = []
    for elem in elements:
        geom = elem.get("geometry") or []
        if len(geom) < 2:
            continue
        coords = [
            [round(float(pt["lon"]), 6), round(float(pt["lat"]), 6)]
            for pt in geom
            if isinstance(pt.get("lat"), (int, float))
            and isinstance(pt.get("lon"), (int, float))
        ]
        if len(coords) < 2:
            continue

        tags: dict[str, Any] = elem.get("tags") or {}
        highway = tags.get("highway")
        if not highway:
            continue

        raw_oneway = str(tags.get("oneway") or "").lower()
        reverse_oneway = raw_oneway == "-1"
        is_oneway = raw_oneway in {"yes", "true", "1", "-1"}
        try:
            lanes = max(1, min(6, int(tags.get("lanes") or 2)))
        except (TypeError, ValueError):
            lanes = 2

        hw_factor = (
            global_speed_factor
            if highway in {"motorway", "trunk", "primary", "secondary"}
            else min(1.0, max(0.45, global_speed_factor + 0.25))
        )
        roads.append(
            SimulationRoadLine(
                road_id=f"osm-way-{elem.get('id')}",
                name=tags.get("name"),
                highway=str(highway),
                oneway=is_oneway,
                reverse_oneway=reverse_oneway,
                lanes=lanes,
                speed_factor=round(hw_factor, 2),
                road_closure=center_closed and highway in {"motorway", "trunk", "primary"},
                coordinates=coords,
            )
        )
    return roads[:85]


class RoadNetworkService:
    """
    Provides mapped OpenStreetMap road centerlines with one-way/lane metadata
    and verified TomTom live speed scaling when configured (`GET /api/roads/nearby`).
    """

    def __init__(
        self,
        settings: Settings,
        traffic_service: TrafficService | None = None,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.traffic_service = traffic_service
        self.session = session
        self._lock = threading.Lock()
        self._cache: dict[tuple[float, float, int], tuple[RoadsNearbyResponse, datetime]] = {}

    def sample_traffic_flow_state(
        self,
        latitude: float,
        longitude: float,
    ) -> tuple[float, bool, bool]:
        """Return `(speed_factor, live_speed_available, road_closure)` cleanly."""
        if not (self.traffic_service and self.traffic_service.is_configured):
            return 1.0, False, False
        try:
            seg = self.traffic_service.get_segment(latitude, longitude, zoom=15)
            if seg.available and seg.relative_speed is not None:
                return (
                    max(0.18, min(1.0, float(seg.relative_speed))),
                    True,
                    bool(seg.road_closure),
                )
        except Exception:  # noqa: BLE001
            pass
        return 1.0, False, False

    def get_roads_nearby(
        self,
        latitude: float,
        longitude: float,
        radius_meters: int = 900,
        force_refresh: bool = False,
    ) -> RoadsNearbyResponse:
        radius = max(300, min(1800, int(radius_meters)))
        cache_key = (round(latitude, 3), round(longitude, 3), radius)
        now = utc_now()

        with self._lock:
            cached = self._cache.get(cache_key)
            if not force_refresh and cached is not None:
                resp, expires_at = cached
                if now < expires_at:
                    out = deepcopy(resp)
                    out.is_cached = True
                    return out

        speed_factor, live_speed_available, road_closure = self.sample_traffic_flow_state(
            latitude, longitude
        )
        notice = (
            "Vehicle movement is visually simulated using current road traffic conditions."
            if live_speed_available
            else "Vehicle movement is simulated. Live road-speed data is currently unavailable."
        )

        s, w, n, e = lat_lon_bbox(latitude, longitude, radius)
        overpass_ql = (
            f"[timeout:10][out:json][bbox:{s},{w},{n},{e}];\n"
            "(\n"
            '  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential)$"];\n'
            ");\n"
            "out tags geom 75;"
        )

        try:
            elements = query_overpass_elements(
                overpass_ql=overpass_ql,
                configured_url=self.settings.overpass_api_url,
                session=self.session,
                timeout_seconds=max(12.0, self.settings.request_timeout_seconds + 4.0),
            )
        except (requests.RequestException, ValueError, RuntimeError):
            with self._lock:
                stale = self._cache.get(cache_key)
            if stale is not None:
                out = deepcopy(stale[0])
                out.is_cached = True
                return out
            return RoadsNearbyResponse(
                available=False,
                latitude=latitude,
                longitude=longitude,
                radius_meters=radius,
                live_speed_available=live_speed_available,
                traffic_notice=notice,
                retrieved_at=utc_now_iso(),
            )

        roads = parse_road_elements(elements, speed_factor, road_closure)
        result = RoadsNearbyResponse(
            available=True,
            latitude=latitude,
            longitude=longitude,
            radius_meters=radius,
            road_count=len(roads),
            live_speed_available=live_speed_available,
            traffic_notice=notice,
            roads=roads,
            retrieved_at=utc_now_iso(),
        )
        with self._lock:
            self._cache[cache_key] = (
                deepcopy(result),
                now + timedelta(minutes=10),
            )
        return result
