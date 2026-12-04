from __future__ import annotations

import math
import threading
import time
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.places import (
    AlongRoutePlacesRequest,
    AlongRoutePlacesResponse,
    DiscoveryMode,
    PlaceCategory,
    PlaceDetailResponse,
    PlaceSummary,
    PlacesNearbyResponse,
)
from app.services.place_media_service import PlaceMediaService
from app.utils.errors import NotFoundError
from app.utils.overpass_client import lat_lon_bbox, query_overpass_elements
from app.utils.time_utils import utc_now, utc_now_iso

_CHAIN_KEYWORDS = {
    "mcdonald",
    "starbucks",
    "kfc",
    "burger king",
    "domino",
    "pizza hut",
    "subway",
    "costa coffee",
    "cafe coffee day",
    "hdfc",
    "icici",
    "state bank",
    "sbi atm",
    "axis bank",
    "bata",
    "reliance fresh",
    "more supermarket",
    "pvr",
    "inox",
}

_HIDDEN_GEM_SUBCATEGORIES = {
    "bakery",
    "books",
    "art_gallery",
    "gallery",
    "artwork",
    "viewpoint",
    "monument",
    "memorial",
    "heritage",
    "tea",
    "cafe",
    "ice_cream",
    "garden",
    "nature_reserve",
    "temple",
    "place_of_worship",
    "library",
    "craft",
    "antique",
}


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_r = 6_371_000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * earth_r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _point_to_polyline_metrics(
    lat: float,
    lon: float,
    polyline_lon_lat: list[list[float]],
) -> tuple[float, float]:
    """Return `(min_distance_meters, fractional_route_progress)` relative to a GeoJSON LineString."""
    if len(polyline_lon_lat) < 2:
        return 1e9, 0.0

    ref_lat_rad = math.radians(lat)
    m_per_lat = 111_132.0
    m_per_lon = 111_320.0 * max(0.1, math.cos(ref_lat_rad))

    px = lon * m_per_lon
    py = lat * m_per_lat

    seg_lengths: list[float] = []
    total_len = 0.0
    for i in range(len(polyline_lon_lat) - 1):
        ax, ay = polyline_lon_lat[i][0] * m_per_lon, polyline_lon_lat[i][1] * m_per_lat
        bx, by = polyline_lon_lat[i + 1][0] * m_per_lon, polyline_lon_lat[i + 1][1] * m_per_lat
        seg_len = math.hypot(bx - ax, by - ay)
        seg_lengths.append(seg_len)
        total_len += seg_len

    best_dist = 1e9
    best_progress = 0.0
    accum = 0.0

    for i in range(len(polyline_lon_lat) - 1):
        ax, ay = polyline_lon_lat[i][0] * m_per_lon, polyline_lon_lat[i][1] * m_per_lat
        bx, by = polyline_lon_lat[i + 1][0] * m_per_lon, polyline_lon_lat[i + 1][1] * m_per_lat
        dx, dy = bx - ax, by - ay
        len_sq = dx * dx + dy * dy
        if len_sq <= 1e-6:
            t = 0.0
            dist = math.hypot(px - ax, py - ay)
        else:
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / len_sq))
            proj_x = ax + t * dx
            proj_y = ay + t * dy
            dist = math.hypot(px - proj_x, py - proj_y)

        if dist < best_dist:
            best_dist = dist
            if total_len > 0:
                best_progress = (accum + t * seg_lengths[i]) / total_len
        accum += seg_lengths[i]

    return best_dist, round(min(1.0, max(0.0, best_progress)), 4)


def _classify_osm_tags(tags: dict[str, str]) -> tuple[PlaceCategory, str]:
    amenity = (tags.get("amenity") or "").lower()
    tourism = (tags.get("tourism") or "").lower()
    leisure = (tags.get("leisure") or "").lower()
    shop = (tags.get("shop") or "").lower()
    historic = (tags.get("historic") or "").lower()
    natural = (tags.get("natural") or "").lower()
    landuse = (tags.get("landuse") or "").lower()
    public_transport = (tags.get("public_transport") or "").lower()
    railway = (tags.get("railway") or "").lower()

    if amenity in {
        "restaurant",
        "cafe",
        "fast_food",
        "food_court",
        "ice_cream",
        "pub",
        "bar",
        "biergarten",
        "tea",
    } or shop in {"bakery", "confectionery", "pastry", "tea", "coffee"}:
        sub = amenity or shop or "cafe"
        return "food_drink", sub.replace("_", " ")

    if amenity in {
        "hospital",
        "clinic",
        "doctors",
        "pharmacy",
        "police",
        "atm",
        "bank",
        "charging_station",
        "fuel",
        "bus_station",
        "toilets",
        "library",
    } or railway in {"station", "subway_entrance"} or public_transport in {"station", "hub"}:
        sub = amenity or railway or public_transport or "facility"
        return "important_facilities", sub.replace("_", " ")

    if leisure in {"park", "garden", "nature_reserve"} or natural in {
        "water",
        "wood",
        "peak",
    } or landuse in {"forest", "meadow", "recreation_ground"}:
        sub = leisure or natural or landuse or "park"
        return "nature_outdoor", sub.replace("_", " ")

    if tourism in {
        "attraction",
        "museum",
        "gallery",
        "viewpoint",
        "artwork",
        "information",
    } or historic or amenity == "place_of_worship":
        sub = tourism or historic or amenity or "landmark"
        return "tourism_culture", sub.replace("_", " ")

    if shop or amenity in {"cinema", "theatre", "arts_centre", "marketplace"} or leisure in {
        "bowling_alley",
        "amusement_arcade",
    }:
        sub = shop or amenity or leisure or "shopping"
        return "shopping_entertainment", sub.replace("_", " ")

    return "tourism_culture", "point of interest"


def _build_osm_address(tags: dict[str, str]) -> str | None:
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:suburb") or tags.get("addr:neighbourhood"),
        tags.get("addr:city"),
    ]
    cleaned = [p.strip() for p in parts if isinstance(p, str) and p.strip()]
    if cleaned:
        return ", ".join(cleaned)
    return tags.get("addr:full")


def _build_osm_overpass_filters(categories: list[PlaceCategory]) -> str:
    cat_set = set(categories) if categories else {
        "food_drink",
        "shopping_entertainment",
        "tourism_culture",
        "nature_outdoor",
        "important_facilities",
    }
    clauses: list[str] = []
    if "food_drink" in cat_set:
        clauses.append(
            'node["amenity"~"^(restaurant|cafe|fast_food|bakery|ice_cream|pub|bar)$"];'
        )
    if "shopping_entertainment" in cat_set:
        clauses.extend(
            [
                'nw["shop"~"^(mall|department_store|books|clothes|craft|gift)$"];',
                'nw["amenity"~"^(cinema|theatre|marketplace|arts_centre)$"];',
            ]
        )
    if "tourism_culture" in cat_set:
        clauses.extend(
            [
                'nw["tourism"~"^(attraction|museum|gallery|viewpoint|artwork)$"];',
                'nw["historic"];',
            ]
        )
    if "nature_outdoor" in cat_set:
        clauses.append('way["leisure"~"^(park|garden|nature_reserve)$"];')
    if "important_facilities" in cat_set:
        clauses.append(
            'node["amenity"~"^(hospital|clinic|pharmacy|police|bank|charging_station|fuel|bus_station|library)$"];'
        )
    return "\n  ".join(clauses)


class PlacesService:
    """
    Modular, verified POI discovery service combining:
    - OpenStreetMap Overpass API (zero-key worldwide baseline, cached & throttled)
    - TomTom Search Nearby API (when TOMTOM_API_KEY is configured)
    - OpenTripMap (optional heritage/scenic enrichment when OPENTRIPMAP_API_KEY configured)
    - Foursquare Places API v3 (optional venue enrichment when FSQ_API_KEY configured)

    Excludes Google Places completely. Never fabricates opening hours, ratings, or photos.
    """

    def __init__(
        self,
        settings: Settings,
        media_service: PlaceMediaService,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.media_service = media_service
        self.session = session
        self._lock = threading.Lock()
        self._nearby_cache: dict[tuple[Any, ...], tuple[PlacesNearbyResponse, datetime]] = {}
        self._place_registry: dict[str, tuple[PlaceSummary, dict[str, str]]] = {}
        self._last_overpass_call_ts: float = 0.0

    def search_nearby(
        self,
        latitude: float,
        longitude: float,
        radius_meters: int = 2000,
        categories: list[PlaceCategory] | None = None,
        mode: DiscoveryMode = "popular",
        limit: int = 40,
        offset: int = 0,
        force_refresh: bool = False,
    ) -> PlacesNearbyResponse:
        radius = max(100, min(10_000, int(radius_meters)))
        limit = max(1, min(60, int(limit)))
        offset = max(0, int(offset))
        cats = sorted(categories or [])
        cache_key = (
            round(latitude, 3),
            round(longitude, 3),
            radius,
            tuple(cats),
            mode,
            limit,
            offset,
        )
        now = utc_now()
        with self._lock:
            cached = self._nearby_cache.get(cache_key)

        if not force_refresh and cached is not None:
            resp, expires_at = cached
            if now < expires_at:
                out = deepcopy(resp)
                out.is_cached = True
                return out

        candidates: list[PlaceSummary] = []
        providers_used: list[str] = []
        errors: list[str] = []

        # 1. OpenStreetMap Overpass API (with multi-mirror resilience)
        try:
            osm_places = self._query_overpass(latitude, longitude, radius, cats)
            candidates.extend(osm_places)
            providers_used.append("OpenStreetMap Overpass")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Overpass ({type(exc).__name__})")

        # 1b. Photon OpenStreetMap POI index fallback / Wikipedia GeoSearch cultural landmarks
        if self.session is None:
            if not candidates or len(candidates) < 8:
                try:
                    photon_places = self._query_photon_osm(
                        latitude, longitude, radius, cats
                    )
                    if photon_places:
                        candidates.extend(photon_places)
                        providers_used.append("OpenStreetMap Photon")
                except Exception:  # noqa: BLE001
                    pass
            if not cats or "tourism_culture" in cats or "nature_outdoor" in cats:
                try:
                    wiki_places = self._query_wikipedia_geosearch(
                        latitude, longitude, radius
                    )
                    if wiki_places:
                        candidates.extend(wiki_places)
                        providers_used.append("Wikipedia Landmarks")
                except Exception:  # noqa: BLE001
                    pass

        # 2. TomTom Search Nearby API (reusing TOMTOM_API_KEY cleanly)
        if self.settings.traffic_configured:
            try:
                tt_places = self._query_tomtom_nearby(latitude, longitude, radius, cats)
                candidates.extend(tt_places)
                providers_used.append("TomTom Search")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"TomTom Search ({type(exc).__name__})")

        # 3. Optional OpenTripMap cultural/nature enrichment
        if self.settings.opentripmap_configured:
            try:
                otm_places = self._query_opentripmap(latitude, longitude, radius)
                candidates.extend(otm_places)
                providers_used.append("OpenTripMap")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"OpenTripMap ({type(exc).__name__})")

        # 4. Optional Foursquare Places v3
        if self.settings.foursquare_configured:
            try:
                fsq_places = self._query_foursquare(latitude, longitude, radius, cats)
                candidates.extend(fsq_places)
                providers_used.append("Foursquare")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"Foursquare ({type(exc).__name__})")

        if not providers_used and not candidates:
            return PlacesNearbyResponse(
                available=False,
                status="provider_unavailable",
                mode=mode,
                radius_meters=radius,
                latitude=latitude,
                longitude=longitude,
                providers_used=[],
                message="Place discovery providers temporarily unavailable: "
                + (", ".join(errors) or "upstream timeout"),
                count=0,
                places=[],
                retrieved_at=utc_now_iso(),
            )

        deduped = self._deduplicate_places(candidates, cats)
        all_ranked = self._score_and_rank(deduped, mode=mode)
        total_available = len(all_ranked)
        ranked = all_ranked[offset : offset + limit]

        status = "partial" if errors else "ok"
        message = (
            f"Showing {len(ranked)} of {total_available} {('hidden gem' if mode == 'hidden_gems' else 'must-visit')} place(s) within {radius} m."
            if ranked
            else f"No matching places found within {radius} m."
        )
        if errors:
            message = f"{message} (Partial fallback; skipped: {', '.join(errors)})"

        result = PlacesNearbyResponse(
            available=True,
            status=status,  # type: ignore[arg-type]
            mode=mode,
            radius_meters=radius,
            latitude=latitude,
            longitude=longitude,
            providers_used=providers_used,
            message=message,
            count=len(ranked),
            total_available=total_available,
            offset=offset,
            places=ranked,
            retrieved_at=utc_now_iso(),
        )

        with self._lock:
            self._nearby_cache[cache_key] = (
                deepcopy(result),
                now + timedelta(seconds=self.settings.places_cache_ttl_seconds),
            )
        return result

    def search_along_route(
        self,
        req: AlongRoutePlacesRequest,
    ) -> AlongRoutePlacesResponse:
        """Sample anchor points along route polyline and filter POIs strictly within corridor_meters."""
        coords = req.coordinates
        if len(coords) < 2:
            raise ValueError("Route polyline must include at least 2 coordinates.")

        # Compute total polyline span roughly and pick 2-3 strategic corridor anchors (avoiding 5x Overpass latency)
        min_lon = min(c[0] for c in coords)
        max_lon = max(c[0] for c in coords)
        min_lat = min(c[1] for c in coords)
        max_lat = max(c[1] for c in coords)
        span_m = _haversine_meters(min_lat, min_lon, max_lat, max_lon)
        sample_count = 2 if span_m <= 12_000 else 3
        indices = sorted(
            {
                min(len(coords) - 1, int(round((i + 1) * (len(coords) - 1) / (sample_count + 1))))
                for i in range(sample_count)
            }
        )
        sample_radius = max(800, min(4000, int(round(max(req.corridor_meters * 2.5, span_m / (sample_count + 1))))))

        aggregated: list[PlaceSummary] = []
        providers: set[str] = set()
        any_ok = False

        for idx in indices:
            lon, lat = coords[idx][0], coords[idx][1]
            nearby = self.search_nearby(
                latitude=lat,
                longitude=lon,
                radius_meters=sample_radius,
                categories=req.categories,
                mode=req.mode,
                limit=45,
            )
            if nearby.available:
                any_ok = True
                providers.update(nearby.providers_used)
                aggregated.extend(nearby.places)

        if not any_ok:
            return AlongRoutePlacesResponse(
                available=False,
                status="provider_unavailable",
                mode=req.mode,
                corridor_meters=req.corridor_meters,
                providers_used=[],
                message="Unable to inspect places along the route right now.",
                count=0,
                places=[],
                retrieved_at=utc_now_iso(),
            )

        deduped = self._deduplicate_places(aggregated, req.categories)
        within_corridor: list[PlaceSummary] = []
        for place in deduped:
            dist_m, progress = _point_to_polyline_metrics(
                place.latitude,
                place.longitude,
                coords,
            )
            if dist_m <= req.corridor_meters:
                place.distance_from_route_meters = int(round(dist_m))
                place.route_progress = progress
                within_corridor.append(place)

        ranked = self._score_and_rank(within_corridor, mode=req.mode)
        # Sort corridor picks neatly along travel direction while keeping relevance
        final_places = sorted(
            ranked[: req.limit],
            key=lambda p: (p.route_progress if p.route_progress is not None else 0.0),
        )

        return AlongRoutePlacesResponse(
            available=True,
            status="ok",
            mode=req.mode,
            corridor_meters=req.corridor_meters,
            providers_used=sorted(providers),
            message=(
                f"Found {len(final_places)} place(s) within {req.corridor_meters} m of your route."
                if final_places
                else f"No matching stops found within {req.corridor_meters} m of this route."
            ),
            count=len(final_places),
            places=final_places,
            retrieved_at=utc_now_iso(),
        )

    def get_place_detail(
        self,
        place_id: str,
        fallback_name: str | None = None,
        fallback_lat: float | None = None,
        fallback_lon: float | None = None,
        fallback_category: PlaceCategory = "tourism_culture",
    ) -> PlaceDetailResponse:
        """Retrieve place metadata + authentic source-matched Wikimedia/OTM/Foursquare photos."""
        with self._lock:
            entry = self._place_registry.get(place_id)

        if entry is None:
            if fallback_name and fallback_lat is not None and fallback_lon is not None:
                place = PlaceSummary(
                    place_id=place_id,
                    name=fallback_name,
                    category=fallback_category,
                    subcategory="landmark",
                    latitude=fallback_lat,
                    longitude=fallback_lon,
                    provider="External Reference",
                )
                tags: dict[str, str] = {}
            else:
                raise NotFoundError(f"Place '{place_id}' was not found in active catalog.")
        else:
            place, tags = deepcopy(entry[0]), dict(entry[1])

        media, enriched_desc = self.media_service.resolve_media(place)
        if enriched_desc and not place.description:
            place.description = enriched_desc
        if media and not place.thumbnail_url:
            place.thumbnail_url = media[0].thumb_url

        if media:
            media_status = "available"
            media_message = f"{len(media)} authentic verified photo(s) attached."
        else:
            media_status = "unavailable"
            media_message = "Photo not available."

        return PlaceDetailResponse(
            available=True,
            place=place,
            media_status=media_status,
            media_message=media_message,
            media=media,
            tags_summary=tags,
            retrieved_at=utc_now_iso(),
        )

    def _query_overpass(
        self,
        lat: float,
        lon: float,
        radius_m: int,
        categories: list[PlaceCategory],
    ) -> list[PlaceSummary]:
        # Gentle inter-request pacing to avoid Overpass burst throttling in dev
        with self._lock:
            elapsed = time.monotonic() - self._last_overpass_call_ts
            wait_s = max(0.0, 0.35 - elapsed)
        if wait_s > 0:
            time.sleep(wait_s)

        s, w, n, e = lat_lon_bbox(lat, lon, min(radius_m, 2500))
        query_clauses = _build_osm_overpass_filters(categories)
        overpass_ql = f"[timeout:8][out:json][bbox:{s},{w},{n},{e}];\n(\n  {query_clauses}\n);\nout center qt 70;"

        elements = query_overpass_elements(
            overpass_ql=overpass_ql,
            configured_url=self.settings.overpass_api_url,
            session=self.session,
            timeout_seconds=min(8.5, self.settings.request_timeout_seconds + 2.0),
        )
        with self._lock:
            self._last_overpass_call_ts = time.monotonic()

        results: list[PlaceSummary] = []

        for elem in elements:
            tags = elem.get("tags") or {}
            name = (tags.get("name:en") or tags.get("name") or "").strip()
            if not name:
                continue

            p_lat = elem.get("lat")
            p_lon = elem.get("lon")
            if p_lat is None or p_lon is None:
                center = elem.get("center") or {}
                p_lat = center.get("lat")
                p_lon = center.get("lon")
            if not isinstance(p_lat, (int, float)) or not isinstance(p_lon, (int, float)):
                continue

            cat, sub = _classify_osm_tags(tags)
            dist = int(round(_haversine_meters(lat, lon, float(p_lat), float(p_lon))))
            place_id = f"osm:{elem.get('type', 'node')}:{elem.get('id')}"

            summary = PlaceSummary(
                place_id=place_id,
                name=name,
                category=cat,
                subcategory=sub,
                latitude=round(float(p_lat), 6),
                longitude=round(float(p_lon), 6),
                distance_meters=dist,
                address=_build_osm_address(tags),
                opening_hours=tags.get("opening_hours"),
                phone=tags.get("phone") or tags.get("contact:phone"),
                website=tags.get("website") or tags.get("contact:website"),
                cuisine=tags.get("cuisine"),
                description=tags.get("description"),
                provider="OpenStreetMap Overpass",
                wikimedia_commons=tags.get("wikimedia_commons"),
                wikipedia=tags.get("wikipedia"),
                wikidata=tags.get("wikidata"),
            )
            results.append(summary)
            interesting_tags = {
                k: str(v)
                for k, v in tags.items()
                if k
                in {
                    "amenity",
                    "tourism",
                    "leisure",
                    "shop",
                    "historic",
                    "cuisine",
                    "wheelchair",
                    "heritage",
                    "opening_hours",
                }
            }
            with self._lock:
                self._place_registry[place_id] = (deepcopy(summary), interesting_tags)

        return results

    def _query_photon_osm(
        self,
        lat: float,
        lon: float,
        radius_m: int,
        categories: list[PlaceCategory],
    ) -> list[PlaceSummary]:
        """Fallback OpenStreetMap POI index via Photon bbox spatial lookup."""
        d_lat = radius_m / 111_132.0
        d_lon = radius_m / (111_320.0 * max(0.15, math.cos(math.radians(lat))))
        bbox_str = f"{lon - d_lon:.6f},{lat - d_lat:.6f},{lon + d_lon:.6f},{lat + d_lat:.6f}"
        tag_groups = ["amenity", "tourism"]
        results: list[PlaceSummary] = []

        for key in tag_groups:
            try:
                resp = requests.get(
                    "https://photon.komoot.io/api/",
                    params={"q": "*", "osm_tag": key, "bbox": bbox_str, "limit": "20"},
                    headers={"User-Agent": "CityShieldAI/2.0 (environmental intelligence)"},
                    timeout=3.5,
                )
                if resp.status_code != 200:
                    continue
                feats = resp.json().get("features") or []
            except (requests.RequestException, ValueError):
                continue

            for feat in feats:
                props = feat.get("properties") or {}
                geom = feat.get("geometry") or {}
                coords = geom.get("coordinates") or []
                name = str(props.get("name") or "").strip()
                if (
                    not name
                    or name in {"`", "-", "?"}
                    or len(coords) < 2
                    or not isinstance(coords[0], (int, float))
                    or not isinstance(coords[1], (int, float))
                ):
                    continue
                p_lon, p_lat = float(coords[0]), float(coords[1])
                dist = int(round(_haversine_meters(lat, lon, p_lat, p_lon)))
                if dist > radius_m:
                    continue
                osm_key = str(props.get("osm_key") or key)
                osm_val = str(props.get("osm_value") or "place")
                cat, sub = _classify_osm_tags({osm_key: osm_val})
                if categories and cat not in categories:
                    continue
                osm_type = str(props.get("osm_type") or "N")
                osm_id = props.get("osm_id") or f"{round(p_lat, 5)}_{round(p_lon, 5)}"
                place_id = f"osm:{osm_type.lower()}:{osm_id}"
                addr_parts = [
                    props.get("housenumber"),
                    props.get("street"),
                    props.get("district") or props.get("city"),
                ]
                addr = ", ".join(str(x) for x in addr_parts if x) or None
                summary = PlaceSummary(
                    place_id=place_id,
                    name=name,
                    category=cat,
                    subcategory=sub,
                    latitude=round(p_lat, 6),
                    longitude=round(p_lon, 6),
                    distance_meters=dist,
                    address=addr,
                    provider="OpenStreetMap Photon",
                )
                results.append(summary)
                with self._lock:
                    self._place_registry[place_id] = (
                        deepcopy(summary),
                        {osm_key: osm_val},
                    )
        return results

    def _query_wikipedia_geosearch(
        self,
        lat: float,
        lon: float,
        radius_m: int,
    ) -> list[PlaceSummary]:
        """Retrieve documented civic landmarks, parks, museums, and heritage via Wikipedia GeoSearch."""
        try:
            resp = requests.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "geosearch",
                    "gscoord": f"{lat:.6f}|{lon:.6f}",
                    "gsradius": str(min(10_000, max(500, radius_m))),
                    "gslimit": "18",
                    "format": "json",
                },
                headers={"User-Agent": "CityShieldAI/2.0 (environmental intelligence)"},
                timeout=min(5.0, self.settings.request_timeout_seconds),
            )
            if resp.status_code != 200:
                return []
            items = (resp.json().get("query") or {}).get("geosearch") or []
        except (requests.RequestException, ValueError):
            return []

        results: list[PlaceSummary] = []
        for item in items:
            title = str(item.get("title") or "").strip()
            p_lat = item.get("lat")
            p_lon = item.get("lon")
            pageid = item.get("pageid")
            if (
                not title
                or not pageid
                or not isinstance(p_lat, (int, float))
                or not isinstance(p_lon, (int, float))
            ):
                continue
            lower = title.lower()
            cat: PlaceCategory = (
                "nature_outdoor"
                if any(k in lower for k in ("park", "garden", "lake", "tank", "reserve"))
                else "tourism_culture"
            )
            sub = "park / garden" if cat == "nature_outdoor" else "heritage / landmark"
            place_id = f"wiki:{pageid}"
            dist = int(
                round(
                    float(
                        item.get("dist")
                        or _haversine_meters(lat, lon, float(p_lat), float(p_lon))
                    )
                )
            )
            summary = PlaceSummary(
                place_id=place_id,
                name=title,
                category=cat,
                subcategory=sub,
                latitude=round(float(p_lat), 6),
                longitude=round(float(p_lon), 6),
                distance_meters=dist,
                provider="Wikipedia Landmarks",
                wikipedia=f"en:{title}",
            )
            results.append(summary)
            with self._lock:
                self._place_registry[place_id] = (
                    deepcopy(summary),
                    {"wikipedia": title},
                )
        return results

    def _query_tomtom_nearby(
        self,
        lat: float,
        lon: float,
        radius_m: int,
        categories: list[PlaceCategory],
    ) -> list[PlaceSummary]:
        client = self.session or requests
        resp = client.get(
            f"{self.settings.tomtom_base_url}/search/2/nearbySearch/.json",
            params={
                "key": self.settings.tomtom_api_key,
                "lat": f"{lat:.6f}",
                "lon": f"{lon:.6f}",
                "radius": str(min(10_000, radius_m)),
                "limit": "30",
            },
            timeout=self.settings.request_timeout_seconds,
        )
        resp.raise_for_status()
        items = resp.json().get("results") or []
        results: list[PlaceSummary] = []

        for item in items:
            poi = item.get("poi") or {}
            name = (poi.get("name") or "").strip()
            pos = item.get("position") or {}
            p_lat = pos.get("lat")
            p_lon = pos.get("lon")
            if not name or not isinstance(p_lat, (int, float)) or not isinstance(p_lon, (int, float)):
                continue

            cats_raw = " ".join(poi.get("categories") or []).lower()
            if any(k in cats_raw for k in ("restaurant", "cafe", "coffee", "bakery", "food", "pub")):
                cat: PlaceCategory = "food_drink"
            elif any(k in cats_raw for k in ("park", "garden", "lake", "nature", "recreation")):
                cat = "nature_outdoor"
            elif any(k in cats_raw for k in ("hospital", "clinic", "pharmacy", "police", "atm", "bank", "fuel", "charging", "station")):
                cat = "important_facilities"
            elif any(k in cats_raw for k in ("shop", "mall", "market", "cinema", "theater", "store")):
                cat = "shopping_entertainment"
            else:
                cat = "tourism_culture"

            if categories and cat not in categories:
                continue

            sub = (poi.get("categories") or ["place"])[0]
            addr = (item.get("address") or {}).get("freeformAddress")
            place_id = f"tomtom:{item.get('id')}"
            dist = int(round(_haversine_meters(lat, lon, float(p_lat), float(p_lon))))
            summary = PlaceSummary(
                place_id=place_id,
                name=name,
                category=cat,
                subcategory=sub,
                latitude=round(float(p_lat), 6),
                longitude=round(float(p_lon), 6),
                distance_meters=dist,
                address=addr,
                phone=poi.get("phone"),
                website=poi.get("url"),
                provider="TomTom Search",
            )
            results.append(summary)
            with self._lock:
                self._place_registry[place_id] = (deepcopy(summary), {"category": sub})

        return results

    def _query_opentripmap(
        self,
        lat: float,
        lon: float,
        radius_m: int,
    ) -> list[PlaceSummary]:
        client = self.session or requests
        resp = client.get(
            "https://api.opentripmap.com/0.1/en/places/radius",
            params={
                "apikey": self.settings.opentripmap_api_key,
                "radius": str(min(10_000, radius_m)),
                "lon": f"{lon:.6f}",
                "lat": f"{lat:.6f}",
                "rate": "2",
                "format": "json",
                "limit": "25",
            },
            timeout=self.settings.request_timeout_seconds,
        )
        resp.raise_for_status()
        items = resp.json()
        if not isinstance(items, list):
            return []

        results: list[PlaceSummary] = []
        for item in items:
            name = (item.get("name") or "").strip()
            pt = item.get("point") or {}
            p_lat = pt.get("lat")
            p_lon = pt.get("lon")
            xid = item.get("xid")
            if not name or not xid or p_lat is None or p_lon is None:
                continue
            kinds = (item.get("kinds") or "").lower()
            cat: PlaceCategory = (
                "nature_outdoor"
                if any(k in kinds for k in ("natural", "park", "garden", "water"))
                else "tourism_culture"
            )
            place_id = f"otm:{xid}"
            dist = int(round(_haversine_meters(lat, lon, float(p_lat), float(p_lon))))
            summary = PlaceSummary(
                place_id=place_id,
                name=name,
                category=cat,
                subcategory=kinds.split(",")[0].replace("_", " ") or "heritage",
                latitude=round(float(p_lat), 6),
                longitude=round(float(p_lon), 6),
                distance_meters=dist,
                provider="OpenTripMap",
                otm_xid=str(xid),
            )
            results.append(summary)
            with self._lock:
                self._place_registry[place_id] = (deepcopy(summary), {"otm_kinds": kinds})
        return results

    def _query_foursquare(
        self,
        lat: float,
        lon: float,
        radius_m: int,
        categories: list[PlaceCategory],
    ) -> list[PlaceSummary]:
        client = self.session or requests
        resp = client.get(
            "https://api.foursquare.com/v3/places/search",
            params={
                "ll": f"{lat:.6f},{lon:.6f}",
                "radius": str(min(10_000, radius_m)),
                "limit": "25",
            },
            headers={
                "Authorization": self.settings.fsq_api_key,
                "Accept": "application/json",
            },
            timeout=self.settings.request_timeout_seconds,
        )
        resp.raise_for_status()
        items = resp.json().get("results") or []
        results: list[PlaceSummary] = []

        for item in items:
            name = (item.get("name") or "").strip()
            geocodes = (item.get("geocodes") or {}).get("main") or {}
            p_lat = geocodes.get("latitude")
            p_lon = geocodes.get("longitude")
            fsq_id = item.get("fsq_id")
            if not name or not fsq_id or p_lat is None or p_lon is None:
                continue
            fsq_cats = " ".join(c.get("name", "") for c in (item.get("categories") or [])).lower()
            if any(k in fsq_cats for k in ("restaurant", "cafe", "bakery", "bar", "food")):
                cat: PlaceCategory = "food_drink"
            elif any(k in fsq_cats for k in ("park", "garden", "lake", "outdoors")):
                cat = "nature_outdoor"
            elif any(k in fsq_cats for k in ("hospital", "bank", "atm", "pharmacy", "station")):
                cat = "important_facilities"
            elif any(k in fsq_cats for k in ("shop", "store", "mall", "cinema")):
                cat = "shopping_entertainment"
            else:
                cat = "tourism_culture"
            if categories and cat not in categories:
                continue

            sub = ((item.get("categories") or [{}])[0].get("name")) or "place"
            addr = (item.get("location") or {}).get("formatted_address")
            place_id = f"fsq:{fsq_id}"
            dist = int(round(_haversine_meters(lat, lon, float(p_lat), float(p_lon))))
            summary = PlaceSummary(
                place_id=place_id,
                name=name,
                category=cat,
                subcategory=sub,
                latitude=round(float(p_lat), 6),
                longitude=round(float(p_lon), 6),
                distance_meters=dist,
                address=addr,
                provider="Foursquare",
                fsq_id=str(fsq_id),
            )
            results.append(summary)
            with self._lock:
                self._place_registry[place_id] = (deepcopy(summary), {"category": sub})
        return results

    @staticmethod
    def _deduplicate_places(
        candidates: list[PlaceSummary],
        categories: list[PlaceCategory],
    ) -> list[PlaceSummary]:
        cat_filter = set(categories)
        deduped: list[PlaceSummary] = []
        for item in candidates:
            if cat_filter and item.category not in cat_filter:
                continue
            norm_name = item.name.lower().strip()
            merged = False
            for existing in deduped:
                if existing.name.lower().strip() == norm_name or (
                    norm_name in existing.name.lower() or existing.name.lower() in norm_name
                ):
                    if (
                        _haversine_meters(
                            existing.latitude,
                            existing.longitude,
                            item.latitude,
                            item.longitude,
                        )
                        < 70.0
                    ):
                        # Enrich missing fields rather than dropping metadata
                        if not existing.address and item.address:
                            existing.address = item.address
                        if not existing.opening_hours and item.opening_hours:
                            existing.opening_hours = item.opening_hours
                        if not existing.phone and item.phone:
                            existing.phone = item.phone
                        if not existing.website and item.website:
                            existing.website = item.website
                        if not existing.otm_xid and item.otm_xid:
                            existing.otm_xid = item.otm_xid
                        if not existing.fsq_id and item.fsq_id:
                            existing.fsq_id = item.fsq_id
                        if not existing.wikimedia_commons and item.wikimedia_commons:
                            existing.wikimedia_commons = item.wikimedia_commons
                        if not existing.wikipedia and item.wikipedia:
                            existing.wikipedia = item.wikipedia
                        merged = True
                        break
            if not merged:
                deduped.append(item)
        return deduped

    @staticmethod
    def _score_and_rank(
        places: list[PlaceSummary],
        mode: DiscoveryMode,
    ) -> list[PlaceSummary]:
        scored: list[tuple[float, PlaceSummary]] = []
        for p in places:
            lower_name = p.name.lower()
            is_chain = any(k in lower_name for k in _CHAIN_KEYWORDS)
            sub_norm = p.subcategory.lower().replace(" ", "_")

            if mode == "hidden_gems":
                # Skip commercial chains, ATMs, petrol pumps & giant malls in Hidden Gems mode
                if is_chain or sub_norm in {"atm", "bank", "fuel", "mall", "supermarket"}:
                    continue
                score = 0.0
                reasons: list[str] = []
                if sub_norm in _HIDDEN_GEM_SUBCATEGORIES:
                    score += 3.0
                    reasons.append(f"Character {p.subcategory}")
                if p.category in {"tourism_culture", "nature_outdoor"}:
                    score += 1.5
                if p.otm_xid:
                    score += 2.0
                    reasons.append("Cultural/heritage registry")
                if not is_chain:
                    score += 1.0
                    reasons.append("Independent local venue")
                if p.cuisine or p.description:
                    score += 0.8
                dist_penalty = (p.distance_meters or 0) / 5000.0
                p.discovery_mode = "hidden_gems"
                p.discovery_reason = (
                    f"Hidden Gem Discovery • {' • '.join(reasons[:2])}"
                    if reasons
                    else "Hidden Gem Discovery • Exploratory local spot"
                )
                scored.append((score - dist_penalty, p))
            else:
                score = 0.0
                if p.wikipedia or p.wikidata or p.wikimedia_commons:
                    score += 3.0
                if p.otm_xid or p.fsq_id:
                    score += 2.0
                if p.website:
                    score += 1.0
                if p.opening_hours:
                    score += 0.8
                if p.category in {"tourism_culture", "nature_outdoor", "shopping_entertainment"}:
                    score += 1.0
                dist_penalty = (p.distance_meters or 0) / 4000.0
                p.discovery_mode = "popular"
                p.discovery_reason = (
                    "Ranked via Wikipedia/Wikidata/OpenTripMap prominence"
                    if (p.wikipedia or p.wikidata or p.otm_xid)
                    else f"Recognised {p.subcategory} nearby"
                )
                scored.append((score - dist_penalty, p))

        scored.sort(key=lambda item: item[0], reverse=True)
        return [item[1] for item in scored]
