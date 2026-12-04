from __future__ import annotations

import math
import re
import threading
from copy import deepcopy
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.schemas.places import PlaceMediaItem, PlaceSummary
from app.utils.time_utils import utc_now

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_NON_WORD_RE = re.compile(r"[^a-z0-9\s]+")
_SKIP_EXT_RE = re.compile(r"\.(svg|pdf|djvu|webm|ogv|ogg|tiff?)$", re.IGNORECASE)
_STOPWORDS = {
    "the",
    "and",
    "for",
    "of",
    "in",
    "at",
    "road",
    "street",
    "main",
    "cross",
    "bengaluru",
    "bangalore",
    "india",
    "cafe",
    "coffee",
    "restaurant",
    "shop",
    "store",
    "park",
    "temple",
    "hospital",
    "hotel",
}


def _strip_html(raw: Any) -> str | None:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = _HTML_TAG_RE.sub("", raw).strip()
    return cleaned or None


def _tokens(text: str) -> set[str]:
    cleaned = _NON_WORD_RE.sub(" ", text.lower())
    return {t for t in cleaned.split() if len(t) >= 3 and t not in _STOPWORDS}


class PlaceMediaService:
    """
    Fetches strictly authentic, subject-matched real photographs for places using:
    1. OpenTripMap place details (if configured and otm_xid present)
    2. Foursquare venue photos (if configured and fsq_id present)
    3. Wikimedia Commons exact `wikimedia_commons` / `wikipedia` tags or strict
       coordinate geosearch (`generator=geosearch`) verified against place title/distance.

    Never fabricates stock photography or unrelated generic thumbnails.
    """

    def __init__(
        self,
        settings: Settings,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.session = session
        self._lock = threading.Lock()
        self._cache: dict[str, tuple[list[PlaceMediaItem], str | None, datetime]] = {}

    def resolve_media(self, place: PlaceSummary) -> tuple[list[PlaceMediaItem], str | None]:
        """Return `(media_items, optional_enriched_description)` for a verified POI."""
        now = utc_now()
        with self._lock:
            cached = self._cache.get(place.place_id)
            if cached is not None:
                items, desc, expires_at = cached
                if now < expires_at:
                    return deepcopy(items), desc

        media: list[PlaceMediaItem] = []
        enriched_desc: str | None = None

        # 1. OpenTripMap detail photo & Wikipedia summary
        if self.settings.opentripmap_configured and place.otm_xid:
            otm_media, otm_desc = self._fetch_opentripmap_media(place.otm_xid)
            media.extend(otm_media)
            if otm_desc:
                enriched_desc = otm_desc

        # 2. Foursquare photo
        if self.settings.foursquare_configured and place.fsq_id:
            fsq_media = self._fetch_foursquare_media(place.fsq_id, place.name)
            media.extend(fsq_media)

        # 3. Direct Wikimedia Commons tag (`File:...`) or Wikipedia page image
        if place.wikimedia_commons and place.wikimedia_commons.lower().startswith("file:"):
            media.extend(
                self._fetch_commons_by_titles(
                    [place.wikimedia_commons],
                    confidence="exact_tag",
                )
            )
        if not media and place.wikipedia:
            wiki_media, wiki_desc = self._fetch_wikipedia_page_image(place.wikipedia)
            media.extend(wiki_media)
            if wiki_desc and not enriched_desc:
                enriched_desc = wiki_desc

        # 4. Wikimedia Commons strict coordinate geosearch
        if not media:
            media.extend(self._fetch_commons_geosearch(place))

        # Deduplicate URLs preserving order
        seen_urls: set[str] = set()
        deduped: list[PlaceMediaItem] = []
        for item in media:
            if item.url not in seen_urls:
                seen_urls.add(item.url)
                deduped.append(item)

        result = deduped[:4]
        with self._lock:
            self._cache[place.place_id] = (
                deepcopy(result),
                enriched_desc,
                now + timedelta(seconds=self.settings.places_cache_ttl_seconds),
            )
        return result, enriched_desc

    def _fetch_opentripmap_media(
        self,
        xid: str,
    ) -> tuple[list[PlaceMediaItem], str | None]:
        client = self.session or requests
        try:
            resp = client.get(
                f"https://api.opentripmap.com/0.1/en/places/xid/{xid}",
                params={"apikey": self.settings.opentripmap_api_key},
                timeout=min(6.0, self.settings.request_timeout_seconds),
            )
            if resp.status_code != 200:
                return [], None
            data = resp.json()
        except (requests.RequestException, ValueError):
            return [], None

        desc = (data.get("wikipedia_extracts") or {}).get("text")
        preview = (data.get("preview") or {}).get("source")
        if not preview:
            return [], desc
        return (
            [
                PlaceMediaItem(
                    url=preview,
                    thumb_url=preview,
                    title=data.get("name") or "Place Photo",
                    source_name="OpenTripMap / Wikipedia",
                    author=None,
                    license="Wikimedia / Creative Commons",
                    attribution_text="Image provided via OpenTripMap / Wikimedia",
                    match_confidence="provider_verified",
                )
            ],
            desc,
        )

    def _fetch_foursquare_media(self, fsq_id: str, name: str) -> list[PlaceMediaItem]:
        client = self.session or requests
        try:
            resp = client.get(
                f"https://api.foursquare.com/v3/places/{fsq_id}/photos",
                params={"limit": 3, "classifications": "indoor,outdoor"},
                headers={
                    "Authorization": self.settings.fsq_api_key,
                    "Accept": "application/json",
                },
                timeout=min(6.0, self.settings.request_timeout_seconds),
            )
            if resp.status_code != 200:
                return []
            photos = resp.json()
        except (requests.RequestException, ValueError):
            return []

        items: list[PlaceMediaItem] = []
        if not isinstance(photos, list):
            return items
        for photo in photos[:3]:
            prefix = photo.get("prefix")
            suffix = photo.get("suffix")
            if prefix and suffix:
                items.append(
                    PlaceMediaItem(
                        url=f"{prefix}900x600{suffix}",
                        thumb_url=f"{prefix}360x240{suffix}",
                        title=name,
                        source_name="Foursquare Places",
                        author=None,
                        license="Foursquare Contributor Photo",
                        attribution_text="Photo verified via Foursquare Places API",
                        match_confidence="provider_verified",
                    )
                )
        return items

    def _fetch_wikipedia_page_image(
        self,
        wikipedia_tag: str,
    ) -> tuple[list[PlaceMediaItem], str | None]:
        # OSM wikipedia tags use formats like "en:Lalbagh Botanical Garden"
        lang = "en"
        title = wikipedia_tag.strip()
        if ":" in title:
            prefix, rest = title.split(":", 1)
            if len(prefix) <= 5 and rest.strip():
                lang = prefix.strip()
                title = rest.strip()

        client = self.session or requests
        try:
            resp = client.get(
                f"https://{lang}.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "titles": title,
                    "prop": "pageimages|extracts",
                    "exintro": "1",
                    "explaintext": "1",
                    "pithumbsize": "960",
                    "format": "json",
                },
                headers={"User-Agent": "CityShieldAI/2.0 (environmental intelligence)"},
                timeout=min(6.0, self.settings.request_timeout_seconds),
            )
            if resp.status_code != 200:
                return [], None
            pages = (resp.json().get("query") or {}).get("pages") or {}
        except (requests.RequestException, ValueError):
            return [], None

        items: list[PlaceMediaItem] = []
        extract: str | None = None
        for page in pages.values():
            if page.get("extract"):
                extract = str(page["extract"])[:450]
            thumb = (page.get("thumbnail") or {}).get("source")
            if thumb and not _SKIP_EXT_RE.search(thumb):
                items.append(
                    PlaceMediaItem(
                        url=thumb,
                        thumb_url=thumb,
                        title=page.get("title") or title,
                        source_name="Wikipedia / Wikimedia Commons",
                        author=None,
                        license="Wikimedia Commons License",
                        attribution_text=f"Image associated with Wikipedia article '{page.get('title') or title}'",
                        match_confidence="exact_tag",
                    )
                )
        return items, extract

    def _fetch_commons_by_titles(
        self,
        titles: list[str],
        confidence: str,
    ) -> list[PlaceMediaItem]:
        client = self.session or requests
        try:
            resp = client.get(
                self.settings.wikimedia_commons_api_url,
                params={
                    "action": "query",
                    "titles": "|".join(titles[:4]),
                    "prop": "imageinfo",
                    "iiprop": "url|extmetadata",
                    "iiurlwidth": "960",
                    "format": "json",
                },
                headers={"User-Agent": "CityShieldAI/2.0 (environmental intelligence)"},
                timeout=min(6.0, self.settings.request_timeout_seconds),
            )
            if resp.status_code != 200:
                return []
            pages = (resp.json().get("query") or {}).get("pages") or {}
        except (requests.RequestException, ValueError):
            return []
        return self._parse_commons_pages(pages, place_name="", strict_name_match=False, confidence=confidence)

    def _fetch_commons_geosearch(self, place: PlaceSummary) -> list[PlaceMediaItem]:
        client = self.session or requests
        try:
            resp = client.get(
                self.settings.wikimedia_commons_api_url,
                params={
                    "action": "query",
                    "generator": "geosearch",
                    "ggscoord": f"{place.latitude:.6f}|{place.longitude:.6f}",
                    "ggsradius": "250",
                    "ggsnamespace": "6",
                    "ggslimit": "12",
                    "prop": "imageinfo|coordinates",
                    "iiprop": "url|extmetadata",
                    "iiurlwidth": "960",
                    "format": "json",
                },
                headers={"User-Agent": "CityShieldAI/2.0 (environmental intelligence)"},
                timeout=min(6.0, self.settings.request_timeout_seconds),
            )
            if resp.status_code != 200:
                return []
            pages = (resp.json().get("query") or {}).get("pages") or {}
        except (requests.RequestException, ValueError):
            return []

        return self._parse_commons_pages(
            pages,
            place_name=place.name,
            strict_name_match=True,
            confidence="geosearch_matched",
            place_lat=place.latitude,
            place_lon=place.longitude,
        )

    def _parse_commons_pages(
        self,
        pages: dict[str, Any],
        place_name: str,
        strict_name_match: bool,
        confidence: str,
        place_lat: float | None = None,
        place_lon: float | None = None,
    ) -> list[PlaceMediaItem]:
        name_tokens = _tokens(place_name)
        items: list[PlaceMediaItem] = []

        for page in pages.values():
            title = str(page.get("title") or "")
            if _SKIP_EXT_RE.search(title):
                continue
            infos = page.get("imageinfo") or []
            if not infos:
                continue
            info = infos[0]
            url = info.get("thumburl") or info.get("url")
            if not url or _SKIP_EXT_RE.search(str(url)):
                continue

            ext = info.get("extmetadata") or {}
            artist = _strip_html((ext.get("Artist") or {}).get("value"))
            lic = _strip_html((ext.get("LicenseShortName") or {}).get("value"))
            desc = _strip_html((ext.get("ImageDescription") or {}).get("value")) or ""

            if strict_name_match:
                haystack_tokens = _tokens(f"{title} {desc}")
                overlap = name_tokens.intersection(haystack_tokens)
                # Require meaningful token overlap OR very close (<55m) geocoordinate on distinctive titles
                dist_ok = False
                coords = (page.get("coordinates") or [])
                if coords and place_lat is not None and place_lon is not None:
                    c0 = coords[0]
                    c_lat = c0.get("lat")
                    c_lon = c0.get("lon")
                    if isinstance(c_lat, (int, float)) and isinstance(c_lon, (int, float)):
                        d_lat = (c_lat - place_lat) * 111_000.0
                        d_lon = (c_lon - place_lon) * 111_000.0 * math.cos(math.radians(place_lat))
                        dist_ok = math.hypot(d_lat, d_lon) <= 55.0
                if not overlap and not dist_ok:
                    continue

            clean_title = title.removeprefix("File:").rsplit(".", 1)[0].replace("_", " ")
            attr_parts = ["Wikimedia Commons"]
            if artist:
                attr_parts.append(f"Photo by {artist}")
            if lic:
                attr_parts.append(f"License: {lic}")

            items.append(
                PlaceMediaItem(
                    url=str(url),
                    thumb_url=str(info.get("thumburl") or url),
                    title=clean_title[:120],
                    source_name="Wikimedia Commons",
                    author=artist,
                    license=lic,
                    attribution_text=" • ".join(attr_parts),
                    match_confidence=confidence,  # type: ignore[arg-type]
                )
            )
        return items
