from __future__ import annotations

import threading
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.vehicles import SimulationNetworkResponse
from app.services.road_network_service import RoadNetworkService, parse_road_elements
from app.services.traffic_service import TrafficService
from app.services.vegetation_service import parse_vegetation_elements
from app.utils.overpass_client import lat_lon_bbox, query_overpass_elements
from app.utils.time_utils import utc_now, utc_now_iso


class VehicleSimulationService:
    """
    Combines real mapped OpenStreetMap roads (scaled with verified TomTom speeds
    where configured), mapped green park/forest polygons, water exclusion areas,
    and individual mapped OSM `natural=tree` coordinates into a single cached network
    payload (`GET /api/vehicles/simulation-network`).
    """

    def __init__(
        self,
        settings: Settings,
        traffic_service: TrafficService | None = None,
        road_network_service: RoadNetworkService | None = None,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.traffic_service = traffic_service
        self.road_network_service = road_network_service or RoadNetworkService(
            settings=settings, traffic_service=traffic_service
        )
        self.session = session
        self._lock = threading.Lock()
        self._cache: dict[tuple[float, float, int], tuple[SimulationNetworkResponse, datetime]] = {}

    def get_simulation_network(
        self,
        latitude: float,
        longitude: float,
        radius_meters: int = 900,
        country: str | None = None,
        force_refresh: bool = False,
    ) -> SimulationNetworkResponse:
        radius = max(300, min(1800, int(radius_meters)))
        cache_key = (round(latitude, 3), round(longitude, 3), radius)
        now = utc_now()

        with self._lock:
            cached = self._cache.get(cache_key)
            if not force_refresh and cached is not None:
                resp, expires_at = cached
                if now < expires_at:
                    out = deepcopy(resp)
                    if country:
                        out.country = country
                    out.is_cached = True
                    return out

        s, w, n, e = lat_lon_bbox(latitude, longitude, radius)
        ts, tw, tn, te = lat_lon_bbox(latitude, longitude, min(350, radius))
        overpass_ql = (
            f"[timeout:10][out:json][bbox:{s},{w},{n},{e}];\n"
            'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential)$"];\n'
            "out tags geom 60;\n"
            "(\n"
            '  way["leisure"~"^(park|garden|nature_reserve|recreation_ground)$"];\n'
            '  way["landuse"~"^(grass|forest|meadow|reservoir)$"];\n'
            '  way["natural"~"^(wood|grassland|water)$"];\n'
            ");\n"
            "out tags geom 35;\n"
            f'node["natural"="tree"]({ts},{tw},{tn},{te});\n'
            "out 50;"
        )

        # Evaluate traffic speed scaling cleanly (live vs unavailable disclosure)
        if self.session is not None and self.traffic_service and self.traffic_service.is_configured:
            # Ensure unit tests injecting self.session on traffic_service work identically
            global_speed_factor, live_speed_available, center_closed = (
                self.road_network_service.sample_traffic_flow_state(latitude, longitude)
            )
        else:
            global_speed_factor, live_speed_available, center_closed = (
                self.road_network_service.sample_traffic_flow_state(latitude, longitude)
            )

        notice = (
            "Vehicle movement is visually simulated using current road traffic conditions."
            if live_speed_available
            else "Vehicle movement is simulated. Live road-speed data is currently unavailable."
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
            return SimulationNetworkResponse(
                available=False,
                latitude=latitude,
                longitude=longitude,
                radius_meters=radius,
                country=country,
                live_speed_available=live_speed_available,
                simulation_notice=notice,
                retrieved_at=utc_now_iso(),
            )

        roads = parse_road_elements(elements, global_speed_factor, center_closed)
        greens, trees, waters = parse_vegetation_elements(elements)

        result = SimulationNetworkResponse(
            available=True,
            latitude=latitude,
            longitude=longitude,
            radius_meters=radius,
            country=country,
            live_speed_available=live_speed_available,
            road_count=len(roads),
            green_area_count=len(greens),
            individual_tree_count=len(trees),
            water_area_count=len(waters),
            roads=roads,
            green_areas=greens,
            individual_trees=trees,
            water_areas=waters,
            simulation_notice=notice,
            retrieved_at=utc_now_iso(),
        )
        with self._lock:
            self._cache[cache_key] = (
                deepcopy(result),
                now + timedelta(minutes=10),
            )
        return result
