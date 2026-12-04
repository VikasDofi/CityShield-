from __future__ import annotations

import threading
from typing import Any

import requests

DEFAULT_OVERPASS_MIRRORS: tuple[str, ...] = (
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass-api.de/api/interpreter",
)

_mirror_lock = threading.Lock()
_preferred_mirror: str | None = None
_request_slot_lock = threading.Lock()


def lat_lon_bbox(lat: float, lon: float, radius_meters: int) -> tuple[float, float, float, float]:
    """Return `(south, west, north, east)` WGS84 bounding box around `(lat, lon)`."""
    import math

    d_lat = radius_meters / 111_132.0
    d_lon = radius_meters / (111_320.0 * max(0.15, math.cos(math.radians(lat))))
    return (
        round(max(-90.0, lat - d_lat), 6),
        round(max(-180.0, lon - d_lon), 6),
        round(min(90.0, lat + d_lat), 6),
        round(min(180.0, lon + d_lon), 6),
    )


def query_overpass_elements(
    overpass_ql: str,
    configured_url: str,
    session: Any | None = None,
    timeout_seconds: float = 12.0,
) -> list[dict[str, Any]]:
    """
    Execute an Overpass QL query across configured & healthy fallback mirrors.
    Prioritizes responsive mirrors first when the default public server is overloaded
    and serializes requests gently to prevent concurrent-slot HTTP 429/504 rejections.
    """
    global _preferred_mirror  # noqa: PLW0603

    with _mirror_lock:
        ordered_urls: list[str] = []
        candidates: list[str | None] = [_preferred_mirror]
        # Only push custom non-default configured URL ahead of fast mirror
        if configured_url and configured_url != "https://overpass-api.de/api/interpreter":
            candidates.append(configured_url)
        candidates.extend(DEFAULT_OVERPASS_MIRRORS)
        if configured_url:
            candidates.append(configured_url)

        for candidate in candidates:
            if candidate and candidate not in ordered_urls:
                ordered_urls.append(candidate)

    client = session or requests
    last_exc: Exception | None = None

    with _request_slot_lock:
        for url in ordered_urls:
            try:
                resp = client.post(
                    url,
                    data={"data": overpass_ql},
                    headers={"User-Agent": "CityShieldAI/2.0 (environmental intelligence)"},
                    timeout=timeout_seconds,
                )
                if resp.status_code in {429, 500, 502, 503, 504}:
                    last_exc = requests.HTTPError(f"Overpass HTTP {resp.status_code}")
                    continue
                resp.raise_for_status()
                payload = resp.json()
                elements = payload.get("elements")
                if not isinstance(elements, list):
                    last_exc = ValueError("Invalid Overpass response payload.")
                    continue
                with _mirror_lock:
                    _preferred_mirror = url
                return elements
            except (requests.RequestException, ValueError) as exc:
                last_exc = exc
                if session is not None:
                    raise

    if last_exc is not None:
        raise last_exc
    raise RuntimeError("No Overpass endpoints configured.")
