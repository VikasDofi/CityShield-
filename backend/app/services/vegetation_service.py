from __future__ import annotations

import threading
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.vehicles import (
    MappedGreenPolygon,
    MappedTreePoint,
    MappedWaterPolygon,
    VegetationHealthResponse,
    VegetationNearbyResponse,
)
from app.utils.overpass_client import lat_lon_bbox, query_overpass_elements
from app.utils.time_utils import utc_now, utc_now_iso


def _parse_float_meters(raw: Any) -> float | None:
    if raw is None:
        return None
    text = str(raw).strip().lower().replace("m", "").strip()
    try:
        val = float(text)
        return round(val, 2) if 0.5 <= val <= 90.0 else None
    except ValueError:
        return None


def parse_vegetation_elements(
    elements: list[dict[str, Any]],
) -> tuple[list[MappedGreenPolygon], list[MappedTreePoint], list[MappedWaterPolygon]]:
    greens: list[MappedGreenPolygon] = []
    trees: list[MappedTreePoint] = []
    waters: list[MappedWaterPolygon] = []

    for elem in elements:
        tags: dict[str, Any] = elem.get("tags") or {}
        etype = elem.get("type")

        if etype == "node" and tags.get("natural") == "tree":
            lat = elem.get("lat")
            lon = elem.get("lon")
            if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
                trees.append(
                    MappedTreePoint(
                        osm_id=f"osm-tree-{elem.get('id')}",
                        latitude=round(float(lat), 6),
                        longitude=round(float(lon), 6),
                        height_m=_parse_float_meters(tags.get("height")),
                        species=tags.get("species") or tags.get("genus") or tags.get("taxon"),
                        leaf_type=tags.get("leaf_type"),
                    )
                )
            continue

        geom = elem.get("geometry") or []
        if len(geom) < 3:
            continue
        coords = [
            [round(float(pt["lon"]), 6), round(float(pt["lat"]), 6)]
            for pt in geom
            if isinstance(pt.get("lat"), (int, float))
            and isinstance(pt.get("lon"), (int, float))
        ]
        if len(coords) < 3:
            continue
        if coords[0] != coords[-1]:
            coords.append(coords[0])

        if tags.get("natural") == "water" or tags.get("landuse") == "reservoir" or tags.get("water"):
            waters.append(
                MappedWaterPolygon(
                    water_id=f"osm-water-{elem.get('id')}",
                    name=tags.get("name"),
                    coordinates=coords,
                )
            )
            continue

        green_kind = tags.get("leisure") or tags.get("landuse") or tags.get("natural")
        if green_kind and not tags.get("highway"):
            greens.append(
                MappedGreenPolygon(
                    green_id=f"osm-green-{elem.get('id')}",
                    name=tags.get("name"),
                    green_kind=str(green_kind),
                    coordinates=coords,
                )
            )

    return greens[:35], trees[:120], waters[:20]


class VegetationService:
    """
    Provides real OpenStreetMap mapped green polygons, water exclusion zones, and
    individual mapped `natural=tree` points (`GET /api/vegetation/nearby` & `/health`).
    """

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session
        self._lock = threading.Lock()
        self._cache: dict[
            tuple[float, float, int], tuple[VegetationNearbyResponse, datetime]
        ] = {}

    def get_health(self) -> VegetationHealthResponse:
        msg = (
            "Three.js InstancedMesh 3D vegetation active with OpenStreetMap parks, forests, and mapped trees."
            if not self.settings.maptoolkit_configured
            else "Three.js InstancedMesh active alongside configured MAPTOOLKIT_API_KEY."
        )
        return VegetationHealthResponse(
            available=True,
            provider="OpenStreetMap Overpass + Locally Bundled CC0 GLB Models",
            maptoolkit_configured=self.settings.maptoolkit_configured,
            rendering_engine="Three.js InstancedMesh (GLB Botanical Assets)",
            message=msg,
            checked_at=utc_now_iso(),
        )

    def get_vegetation_nearby(
        self,
        latitude: float,
        longitude: float,
        radius_meters: int = 900,
        force_refresh: bool = False,
    ) -> VegetationNearbyResponse:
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

        s, w, n, e = lat_lon_bbox(latitude, longitude, radius)
        ts, tw, tn, te = lat_lon_bbox(latitude, longitude, min(350, radius))
        overpass_ql = (
            f"[timeout:10][out:json][bbox:{s},{w},{n},{e}];\n"
            "(\n"
            '  way["leisure"~"^(park|garden|nature_reserve|recreation_ground)$"];\n'
            '  way["landuse"~"^(grass|forest|meadow|reservoir)$"];\n'
            '  way["natural"~"^(wood|grassland|water)$"];\n'
            ");\n"
            "out tags geom 40;\n"
            f'node["natural"="tree"]({ts},{tw},{tn},{te});\n'
            "out 60;"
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
            return VegetationNearbyResponse(
                available=False,
                latitude=latitude,
                longitude=longitude,
                radius_meters=radius,
                retrieved_at=utc_now_iso(),
            )

        greens, trees, waters = parse_vegetation_elements(elements)
        result = VegetationNearbyResponse(
            available=True,
            latitude=latitude,
            longitude=longitude,
            radius_meters=radius,
            green_area_count=len(greens),
            individual_tree_count=len(trees),
            water_area_count=len(waters),
            green_areas=greens,
            individual_trees=trees,
            water_areas=waters,
            retrieved_at=utc_now_iso(),
        )
        with self._lock:
            self._cache[cache_key] = (
                deepcopy(result),
                now + timedelta(minutes=10),
            )
        return result
