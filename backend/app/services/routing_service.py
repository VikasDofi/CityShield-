from __future__ import annotations

import math
import threading
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.routing import (
    CalculatedRoute,
    RouteCalculateRequest,
    RouteCalculationResponse,
    RouteComparisonSummary,
    RouteInstructionStep,
    RouteLineStringGeoJson,
    RoutePoint,
    RouteTrafficSection,
)
from app.utils.errors import AppValidationError
from app.utils.time_utils import utc_now, utc_now_iso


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


def _normalize_tomtom_section_severity(
    category: str | None,
    magnitude: int | None,
) -> str:
    cat = (category or "").upper()
    if "CLOSURE" in cat:
        return "closed"
    if magnitude is not None:
        if magnitude >= 3:
            return "heavy"
        if magnitude >= 1:
            return "moderate"
    if "JAM" in cat or "HEAVY" in cat:
        return "heavy"
    if "QUEUING" in cat or "SLOW" in cat or "ROAD_WORK" in cat:
        return "moderate"
    return "unknown"


class RoutingService:
    """
    Intelligent multi-provider road routing service.

    - Primary live traffic-aware engine: TomTom Routing API v1 (fastest + shortest + up to 3 alternatives
      with live traffic delays and congested road sections) when TOMTOM_API_KEY is configured.
    - Explicit traffic-unaware road-network fallback: OpenStreetMap OSRM (`router.project-osrm.org`), clearly
      labelled `traffic_aware=False` so unavailable live traffic is never disguised as zero delay.
    - Cached stale fallback preserves original timestamps and never invents straight-line road geometry.
    """

    TOMTOM_PROVIDER_NAME = "TomTom Routing API v1 (Live Traffic)"
    OSRM_PROVIDER_NAME = "OpenStreetMap OSRM (Traffic-Unaware Fallback)"

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session
        self._lock = threading.Lock()
        self._cache: dict[tuple[Any, ...], tuple[RouteCalculationResponse, datetime]] = {}

    @property
    def is_traffic_configured(self) -> bool:
        return self.settings.traffic_configured

    def _build_cache_key(self, req: RouteCalculateRequest) -> tuple[Any, ...]:
        wp_key = tuple((round(w.latitude, 5), round(w.longitude, 5)) for w in req.waypoints)
        avoid_key = tuple(sorted(req.avoid))
        return (
            round(req.origin.latitude, 5),
            round(req.origin.longitude, 5),
            round(req.destination.latitude, 5),
            round(req.destination.longitude, 5),
            wp_key,
            req.travel_mode,
            req.route_preference,
            avoid_key,
            req.max_alternatives,
        )

    def _validate_points(self, req: RouteCalculateRequest) -> list[RoutePoint]:
        points = [req.origin, *req.waypoints, req.destination]
        if (
            _haversine_meters(
                req.origin.latitude,
                req.origin.longitude,
                req.destination.latitude,
                req.destination.longitude,
            )
            < 15.0
            and not req.waypoints
        ):
            raise AppValidationError(
                "Origin and destination are practically identical. Choose two distinct locations."
            )
        return points

    def calculate_routes(self, req: RouteCalculateRequest) -> RouteCalculationResponse:
        """Compute shortest, fastest (traffic-aware when available), and alternative road routes."""
        points = self._validate_points(req)
        cache_key = self._build_cache_key(req)
        now = utc_now()

        with self._lock:
            cached_entry = self._cache.get(cache_key)

        if not req.force_refresh and cached_entry is not None:
            cached_resp, expires_at = cached_entry
            if now < expires_at:
                returned = deepcopy(cached_resp)
                returned.is_cached = True
                cached_at = expires_at - timedelta(
                    seconds=self.settings.routing_cache_ttl_seconds
                )
                returned.cache_age_seconds = max(0, int((now - cached_at).total_seconds()))
                return returned

        result: RouteCalculationResponse | None = None
        tomtom_error: str | None = None

        if self.is_traffic_configured:
            try:
                result = self._calculate_via_tomtom(req, points)
            except Exception as exc:  # noqa: BLE001 - fall through gracefully to OSRM/cache
                tomtom_error = f"{type(exc).__name__}: {exc}"

        if result is None:
            osrm_result = self._calculate_via_osrm(req, points, tomtom_error=tomtom_error)
            if osrm_result.available:
                result = osrm_result
            elif cached_entry is not None:
                stale_resp, _ = cached_entry
                returned = deepcopy(stale_resp)
                returned.is_cached = True
                returned.stale_fallback = True
                returned.message = (
                    f"{osrm_result.message} Showing last cached route snapshot from {returned.retrieved_at}."
                )
                return returned
            else:
                return osrm_result

        with self._lock:
            self._cache[cache_key] = (
                deepcopy(result),
                now + timedelta(seconds=self.settings.routing_cache_ttl_seconds),
            )
        return result

    def _calculate_via_tomtom(
        self,
        req: RouteCalculateRequest,
        points: list[RoutePoint],
    ) -> RouteCalculationResponse:
        client = self.session or requests
        locations_str = ":".join(
            f"{p.latitude:.6f},{p.longitude:.6f}" for p in points
        )
        base_url = f"{self.settings.tomtom_base_url}/routing/1/calculateRoute/{locations_str}/json"

        common_params: dict[str, Any] = {
            "key": self.settings.tomtom_api_key,
            "travelMode": req.travel_mode,
            "traffic": "true",
            "computeTravelTimeFor": "all",
            "sectionType": "traffic",
            "instructionsType": "text",
            "language": "en-US",
        }
        if req.avoid:
            common_params["avoid"] = req.avoid
        if req.depart_at:
            common_params["departAt"] = req.depart_at

        parsed_routes: list[CalculatedRoute] = []

        if req.route_preference in {"both", "fastest"}:
            fast_params = {
                **common_params,
                "routeType": "fastest",
                "maxAlternatives": min(3, req.max_alternatives),
            }
            resp = client.get(
                base_url,
                params=fast_params,
                timeout=self.settings.request_timeout_seconds,
            )
            if resp.status_code != 200:
                raise RuntimeError(f"TomTom fastest returned HTTP {resp.status_code}")
            payload = resp.json()
            for idx, rt in enumerate(payload.get("routes") or []):
                role = "fastest" if idx == 0 else "alternative"
                label = "Fastest (Live Traffic)" if idx == 0 else f"Alternative {idx}"
                parsed = self._parse_tomtom_route(
                    rt=rt,
                    route_id=f"{role}-{idx}",
                    role=role,
                    label=label,
                    travel_mode=req.travel_mode,
                )
                if parsed:
                    parsed_routes.append(parsed)

        if req.route_preference in {"both", "shortest"}:
            short_params = {
                **common_params,
                "routeType": "shortest",
                "maxAlternatives": 0,
            }
            resp_short = client.get(
                base_url,
                params=short_params,
                timeout=self.settings.request_timeout_seconds,
            )
            if resp_short.status_code == 200:
                short_routes = resp_short.json().get("routes") or []
                if short_routes:
                    parsed_short = self._parse_tomtom_route(
                        rt=short_routes[0],
                        route_id="shortest-0",
                        role="shortest",
                        label="Shortest Distance",
                        travel_mode=req.travel_mode,
                    )
                    if parsed_short:
                        # Detect if TomTom fastest and shortest follow essentially the identical road alignment
                        if parsed_routes and self._routes_nearly_identical(
                            parsed_routes[0], parsed_short
                        ):
                            parsed_routes[0].matches_shortest = True
                            if req.route_preference == "shortest":
                                parsed_routes.append(parsed_short)
                        else:
                            parsed_routes.append(parsed_short)
            elif not parsed_routes:
                raise RuntimeError(
                    f"TomTom shortest returned HTTP {resp_short.status_code}"
                )

        if not parsed_routes:
            raise RuntimeError("TomTom Routing returned zero navigable road routes.")

        comparison = self._build_comparison(parsed_routes, traffic_aware=True)
        return RouteCalculationResponse(
            available=True,
            status="ok",
            traffic_configured=True,
            traffic_aware=True,
            provider=self.TOMTOM_PROVIDER_NAME,
            message=(
                comparison.summary_text
                if comparison
                else "Calculated traffic-aware routes via TomTom Routing API."
            ),
            origin=req.origin,
            destination=req.destination,
            waypoints=req.waypoints,
            travel_mode=req.travel_mode,
            routes=parsed_routes,
            comparison=comparison,
            retrieved_at=utc_now_iso(),
        )

    def _parse_tomtom_route(
        self,
        rt: dict[str, Any],
        route_id: str,
        role: str,
        label: str,
        travel_mode: str,
    ) -> CalculatedRoute | None:
        summary = rt.get("summary") or {}
        legs = rt.get("legs") or []
        coords: list[list[float]] = []
        for leg in legs:
            for pt in leg.get("points") or []:
                lat = pt.get("latitude")
                lon = pt.get("longitude")
                if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
                    coords.append([round(float(lon), 6), round(float(lat), 6)])

        if len(coords) < 2:
            return None

        length_m = int(summary.get("lengthInMeters") or 0)
        travel_s = int(summary.get("travelTimeInSeconds") or 0)
        delay_s = summary.get("trafficDelayInSeconds")
        no_traffic_s = summary.get("noTrafficTravelTimeInSeconds")
        historic_s = summary.get("historicTrafficTravelTimeInSeconds")
        incidents_s = summary.get("liveTrafficIncidentsTravelTimeInSeconds")
        traffic_len_m = summary.get("trafficLengthInMeters")

        sections: list[RouteTrafficSection] = []
        has_closure = False
        worst_severity = "free"
        for sec in rt.get("sections") or []:
            if sec.get("sectionType") != "TRAFFIC":
                continue
            start_idx = int(sec.get("startPointIndex") or 0)
            end_idx = int(sec.get("endPointIndex") or 0)
            cat = sec.get("simpleCategory")
            mag = sec.get("magnitudeOfDelay")
            severity = _normalize_tomtom_section_severity(cat, mag)
            if severity == "closed":
                has_closure = True
                worst_severity = "closed"
            elif severity == "heavy" and worst_severity not in {"closed"}:
                worst_severity = "heavy"
            elif severity == "moderate" and worst_severity not in {"closed", "heavy"}:
                worst_severity = "moderate"

            sliced = (
                coords[max(0, start_idx) : min(len(coords), end_idx + 1)]
                if len(coords) > end_idx >= start_idx >= 0
                else []
            )
            sections.append(
                RouteTrafficSection(
                    start_point_index=start_idx,
                    end_point_index=end_idx,
                    severity=severity,  # type: ignore[arg-type]
                    category=cat,
                    magnitude_of_delay=int(mag) if isinstance(mag, (int, float)) else None,
                    delay_seconds=(
                        int(sec["delayInSeconds"])
                        if isinstance(sec.get("delayInSeconds"), (int, float))
                        else None
                    ),
                    effective_speed_kmh=(
                        float(sec["effectiveSpeedInKmh"])
                        if isinstance(sec.get("effectiveSpeedInKmh"), (int, float))
                        else None
                    ),
                    coordinates=sliced,
                )
            )

        congestion = worst_severity
        if not has_closure and isinstance(delay_s, (int, float)) and travel_s > 0:
            delay_ratio = float(delay_s) / float(travel_s)
            if delay_ratio >= 0.25 or delay_s >= 600:
                congestion = "heavy"
            elif delay_ratio >= 0.08 or delay_s >= 120:
                if congestion == "free":
                    congestion = "moderate"

        instructions: list[RouteInstructionStep] = []
        guidance = (rt.get("guidance") or {}).get("instructions") or []
        for instr in guidance[:25]:
            msg = instr.get("message")
            if not msg:
                continue
            pt = instr.get("point") or {}
            loc = (
                [round(float(pt["longitude"]), 6), round(float(pt["latitude"]), 6)]
                if isinstance(pt.get("latitude"), (int, float))
                and isinstance(pt.get("longitude"), (int, float))
                else None
            )
            instructions.append(
                RouteInstructionStep(
                    instruction=str(msg),
                    road_name=instr.get("street"),
                    distance_meters=(
                        int(instr["routeOffsetInMeters"])
                        if isinstance(instr.get("routeOffsetInMeters"), (int, float))
                        else None
                    ),
                    travel_time_seconds=(
                        int(instr["travelTimeInSeconds"])
                        if isinstance(instr.get("travelTimeInSeconds"), (int, float))
                        else None
                    ),
                    maneuver_type=instr.get("maneuver"),
                    location=loc,
                )
            )

        return CalculatedRoute(
            route_id=route_id,
            route_role=role,  # type: ignore[arg-type]
            label=label,
            travel_mode=travel_mode,  # type: ignore[arg-type]
            provider=self.TOMTOM_PROVIDER_NAME,
            traffic_aware=True,
            traffic_status="live",
            length_meters=length_m,
            distance_km=round(length_m / 1000.0, 2),
            travel_time_seconds=travel_s,
            traffic_delay_seconds=int(delay_s) if isinstance(delay_s, (int, float)) else None,
            no_traffic_travel_time_seconds=(
                int(no_traffic_s) if isinstance(no_traffic_s, (int, float)) else None
            ),
            historic_traffic_travel_time_seconds=(
                int(historic_s) if isinstance(historic_s, (int, float)) else None
            ),
            live_traffic_incidents_travel_time_seconds=(
                int(incidents_s) if isinstance(incidents_s, (int, float)) else None
            ),
            traffic_length_meters=(
                int(traffic_len_m) if isinstance(traffic_len_m, (int, float)) else None
            ),
            congestion_level=congestion,  # type: ignore[arg-type]
            geometry=RouteLineStringGeoJson(coordinates=coords),
            sections=sections,
            instructions=instructions,
        )

    def _calculate_via_osrm(
        self,
        req: RouteCalculateRequest,
        points: list[RoutePoint],
        tomtom_error: str | None = None,
    ) -> RouteCalculationResponse:
        client = self.session or requests
        profile_map = {
            "car": "driving",
            "bus": "driving",
            "bicycle": "bike",
            "pedestrian": "foot",
        }
        profile = profile_map.get(req.travel_mode, "driving")
        coord_path = ";".join(f"{p.longitude:.6f},{p.latitude:.6f}" for p in points)
        url = f"{self.settings.osrm_base_url}/route/v1/{profile}/{coord_path}"

        try:
            resp = client.get(
                url,
                params={
                    "overview": "full",
                    "geometries": "geojson",
                    "alternatives": "true",
                    "steps": "true",
                },
                timeout=self.settings.request_timeout_seconds,
            )
            resp.raise_for_status()
            payload = resp.json()
        except (requests.RequestException, ValueError) as exc:
            reason = (
                f"Live routing failed ({tomtom_error}); fallback OSRM unavailable ({type(exc).__name__})."
                if tomtom_error
                else f"Road routing service is currently unavailable ({type(exc).__name__})."
            )
            return RouteCalculationResponse(
                available=False,
                status="provider_unavailable",
                traffic_configured=self.is_traffic_configured,
                traffic_aware=False,
                provider=self.OSRM_PROVIDER_NAME,
                message=reason,
                origin=req.origin,
                destination=req.destination,
                waypoints=req.waypoints,
                travel_mode=req.travel_mode,
                routes=[],
                comparison=None,
                retrieved_at=utc_now_iso(),
            )

        osrm_routes = payload.get("routes") or []
        if payload.get("code") != "Ok" or not osrm_routes:
            return RouteCalculationResponse(
                available=False,
                status="provider_unavailable",
                traffic_configured=self.is_traffic_configured,
                traffic_aware=False,
                provider=self.OSRM_PROVIDER_NAME,
                message="No navigable road route could be found between the selected points.",
                origin=req.origin,
                destination=req.destination,
                waypoints=req.waypoints,
                travel_mode=req.travel_mode,
                routes=[],
                comparison=None,
                retrieved_at=utc_now_iso(),
            )

        # Identify quickest duration and shortest distance from returned OSRM geometry
        shortest_idx = min(
            range(len(osrm_routes)),
            key=lambda i: float(osrm_routes[i].get("distance") or 1e12),
        )
        fastest_idx = min(
            range(len(osrm_routes)),
            key=lambda i: float(osrm_routes[i].get("duration") or 1e12),
        )

        parsed_routes: list[CalculatedRoute] = []
        for idx, rt in enumerate(osrm_routes[:4]):
            geom = rt.get("geometry") or {}
            coords = [
                [round(float(c[0]), 6), round(float(c[1]), 6)]
                for c in (geom.get("coordinates") or [])
                if isinstance(c, (list, tuple)) and len(c) >= 2
            ]
            if len(coords) < 2:
                continue

            length_m = int(round(float(rt.get("distance") or 0)))
            travel_s = int(round(float(rt.get("duration") or 0)))

            if idx == fastest_idx and idx == shortest_idx:
                role = "fastest"
                label = "Quickest & Shortest Road Route (Traffic-Unaware)"
                matches_shortest = True
            elif idx == shortest_idx:
                role = "shortest"
                label = "Shortest Road Distance (Traffic-Unaware)"
                matches_shortest = True
            elif idx == fastest_idx:
                role = "fastest"
                label = "Quickest Base Speed (Traffic-Unaware)"
                matches_shortest = False
            else:
                role = "alternative"
                label = f"Alternative {idx} (Traffic-Unaware)"
                matches_shortest = False

            instructions: list[RouteInstructionStep] = []
            for leg in rt.get("legs") or []:
                for step in (leg.get("steps") or [])[:25]:
                    maneuver = step.get("maneuver") or {}
                    loc = maneuver.get("location")
                    name = step.get("name") or ""
                    m_type = maneuver.get("type") or "continue"
                    modifier = maneuver.get("modifier") or ""
                    text = f"{m_type.replace('_', ' ').title()} {modifier}".strip()
                    if name:
                        text = f"{text} onto {name}"
                    instructions.append(
                        RouteInstructionStep(
                            instruction=text,
                            road_name=name or None,
                            distance_meters=int(round(float(step.get("distance") or 0))),
                            travel_time_seconds=int(round(float(step.get("duration") or 0))),
                            maneuver_type=m_type,
                            location=(
                                [round(float(loc[0]), 6), round(float(loc[1]), 6)]
                                if isinstance(loc, list) and len(loc) >= 2
                                else None
                            ),
                        )
                    )

            parsed_routes.append(
                CalculatedRoute(
                    route_id=f"osrm-{role}-{idx}",
                    route_role=role,  # type: ignore[arg-type]
                    label=label,
                    travel_mode=req.travel_mode,
                    provider=self.OSRM_PROVIDER_NAME,
                    traffic_aware=False,
                    traffic_status="unavailable",
                    length_meters=length_m,
                    distance_km=round(length_m / 1000.0, 2),
                    travel_time_seconds=travel_s,
                    traffic_delay_seconds=None,
                    no_traffic_travel_time_seconds=travel_s,
                    congestion_level="unknown",
                    matches_shortest=matches_shortest,
                    geometry=RouteLineStringGeoJson(coordinates=coords),
                    sections=[],
                    instructions=instructions,
                )
            )

        comparison = self._build_comparison(parsed_routes, traffic_aware=False)
        notice = (
            f"Live traffic routing temporarily unavailable ({tomtom_error}). Showing OpenStreetMap OSRM base road routes without live traffic delays."
            if tomtom_error
            else "TOMTOM_API_KEY is not configured. Showing OpenStreetMap OSRM base road routes (live traffic delays are unavailable)."
        )
        return RouteCalculationResponse(
            available=True,
            status="traffic_unaware_fallback",
            traffic_configured=self.is_traffic_configured,
            traffic_aware=False,
            provider=self.OSRM_PROVIDER_NAME,
            message=notice,
            origin=req.origin,
            destination=req.destination,
            waypoints=req.waypoints,
            travel_mode=req.travel_mode,
            routes=parsed_routes,
            comparison=comparison,
            retrieved_at=utc_now_iso(),
        )

    @staticmethod
    def _routes_nearly_identical(a: CalculatedRoute, b: CalculatedRoute) -> bool:
        return (
            abs(a.length_meters - b.length_meters) <= 60
            and abs(a.travel_time_seconds - b.travel_time_seconds) <= 25
        )

    @staticmethod
    def _build_comparison(
        routes: list[CalculatedRoute],
        traffic_aware: bool,
    ) -> RouteComparisonSummary | None:
        if not routes:
            return None
        shortest = next((r for r in routes if r.route_role == "shortest"), None)
        fastest = next((r for r in routes if r.route_role == "fastest"), None)

        if shortest is None:
            shortest = min(routes, key=lambda r: r.length_meters)
        if fastest is None:
            fastest = min(routes, key=lambda r: r.travel_time_seconds)

        time_saved = shortest.travel_time_seconds - fastest.travel_time_seconds
        dist_diff = fastest.length_meters - shortest.length_meters

        if not traffic_aware:
            if fastest.route_id == shortest.route_id or fastest.matches_shortest:
                text = (
                    f"Single optimal base road alignment ({fastest.distance_km:.2f} km, "
                    f"~{max(1, round(fastest.travel_time_seconds / 60))} min without live traffic)."
                )
            else:
                text = (
                    f"Quickest base road path is {abs(round(time_saved / 60))} min faster "
                    f"({dist_diff:+} m vs shortest), without live traffic data."
                )
        else:
            if fastest.route_id == shortest.route_id or fastest.matches_shortest:
                delay_min = round((fastest.traffic_delay_seconds or 0) / 60)
                text = (
                    f"Fastest route matches shortest path ({fastest.distance_km:.2f} km, "
                    f"{max(1, round(fastest.travel_time_seconds / 60))} min with live traffic; "
                    f"{delay_min} min current delay)."
                )
            elif time_saved > 0:
                text = (
                    f"Recommended fastest route saves ~{max(1, round(time_saved / 60))} min "
                    f"with live traffic ({dist_diff / 1000.0:+.2f} km vs shortest distance)."
                )
            else:
                text = (
                    f"Shortest route is {shortest.distance_km:.2f} km "
                    f"({max(1, round(shortest.travel_time_seconds / 60))} min live ETA)."
                )

        return RouteComparisonSummary(
            shortest_route_id=shortest.route_id,
            fastest_route_id=fastest.route_id,
            recommended_route_id=fastest.route_id,
            time_saved_seconds=time_saved,
            distance_diff_meters=dist_diff,
            traffic_comparison_available=traffic_aware,
            summary_text=text,
        )
