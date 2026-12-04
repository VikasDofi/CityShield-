from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parent.parent


def _load_env_file() -> None:
    env_path = BACKEND_ROOT / ".env"
    if env_path.exists():
        load_dotenv(env_path, override=False)


def _resolve_secret_key(db_path: Path) -> str:
    env_key = (
        os.getenv("FLASK_SECRET_KEY", "").strip()
        or os.getenv("Flask_SECRET_KEY", "").strip()
    )
    if env_key:
        return env_key
    secret_file = db_path.parent / ".flask_secret"
    secret_file.parent.mkdir(parents=True, exist_ok=True)
    if secret_file.exists():
        stored = secret_file.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    generated = secrets.token_urlsafe(48)
    secret_file.write_text(generated, encoding="utf-8")
    return generated


@dataclass(frozen=True)
class Settings:
    """Application settings loaded from environment variables."""

    flask_env: str
    flask_debug: bool
    host: str
    port: int
    cors_origin: str
    database_path: Path
    secret_key: str
    session_cookie_httponly: bool
    session_cookie_samesite: str
    session_cookie_secure: bool
    session_lifetime_days: int
    request_timeout_seconds: float
    request_max_retries: int
    environment_cache_ttl_seconds: int
    stale_data_threshold_minutes: int
    diagnostics_cache_ttl_seconds: int
    ai_rate_limit_max_requests: int
    ai_rate_limit_window_seconds: int
    auth_rate_limit_max_requests: int
    auth_rate_limit_window_seconds: int
    ai_provider: str
    openai_api_key: str
    openai_model: str
    openai_base_url: str | None
    ai_timeout_seconds: float
    tomtom_api_key: str = ""
    tomtom_base_url: str = "https://api.tomtom.com"
    traffic_cache_ttl_seconds: int = 60
    traffic_tile_cache_ttl_seconds: int = 60
    routing_cache_ttl_seconds: int = 120
    places_cache_ttl_seconds: int = 300
    overpass_api_url: str = "https://overpass-api.de/api/interpreter"
    osrm_base_url: str = "https://router.project-osrm.org"
    wikimedia_commons_api_url: str = "https://commons.wikimedia.org/w/api.php"
    opentripmap_api_key: str = ""
    fsq_api_key: str = ""
    geoapify_api_key: str = ""
    maptoolkit_api_key: str = ""
    gtfs_rt_vehicle_positions_url: str = ""
    gtfs_rt_provider_name: str = "GTFS-Realtime Feed"
    gtfs_rt_stale_seconds: int = 180
    geocoding_api_url: str = "https://geocoding-api.open-meteo.com/v1/search"
    weather_api_url: str = "https://api.open-meteo.com/v1/forecast"
    air_quality_api_url: str = "https://air-quality-api.open-meteo.com/v1/air-quality"

    @property
    def ai_configured(self) -> bool:
        return bool(self.openai_api_key and self.openai_api_key.strip())

    @property
    def traffic_configured(self) -> bool:
        return bool(self.tomtom_api_key and self.tomtom_api_key.strip())

    @property
    def opentripmap_configured(self) -> bool:
        return bool(self.opentripmap_api_key and self.opentripmap_api_key.strip())

    @property
    def foursquare_configured(self) -> bool:
        return bool(self.fsq_api_key and self.fsq_api_key.strip())

    @property
    def maptoolkit_configured(self) -> bool:
        return bool(self.maptoolkit_api_key and self.maptoolkit_api_key.strip())

    @property
    def gtfs_configured(self) -> bool:
        return bool(
            self.gtfs_rt_vehicle_positions_url
            and self.gtfs_rt_vehicle_positions_url.strip()
        )


def get_settings() -> Settings:
    """Load settings from the current process environment."""
    _load_env_file()
    flask_env = os.getenv("FLASK_ENV", "development").strip()
    raw_db_path = os.getenv("DATABASE_PATH", "data/cityshield.db").strip()
    db_path = Path(raw_db_path)
    if not db_path.is_absolute():
        db_path = BACKEND_ROOT / db_path

    base_url = os.getenv("OPENAI_BASE_URL", "").strip() or None
    secure_env = os.getenv("SESSION_COOKIE_SECURE", "").strip().lower()
    session_cookie_secure = (
        secure_env in {"1", "true", "yes"}
        if secure_env
        else flask_env == "production"
    )

    return Settings(
        flask_env=flask_env,
        flask_debug=os.getenv("FLASK_DEBUG", "0").strip() in {"1", "true", "True"},
        host=os.getenv("HOST", "127.0.0.1").strip(),
        port=int(os.getenv("PORT", "5000")),
        cors_origin=os.getenv(
            "CORS_ORIGIN", "http://localhost:5174,http://127.0.0.1:5174"
        ).strip(),
        database_path=db_path,
        secret_key=_resolve_secret_key(db_path),
        session_cookie_httponly=True,
        session_cookie_samesite=os.getenv("SESSION_COOKIE_SAMESITE", "Lax").strip(),
        session_cookie_secure=session_cookie_secure,
        session_lifetime_days=int(os.getenv("SESSION_LIFETIME_DAYS", "7")),
        request_timeout_seconds=float(os.getenv("REQUEST_TIMEOUT_SECONDS", "8")),
        request_max_retries=int(os.getenv("REQUEST_MAX_RETRIES", "2")),
        environment_cache_ttl_seconds=int(
            os.getenv("ENVIRONMENT_CACHE_TTL_SECONDS", "300")
        ),
        stale_data_threshold_minutes=int(
            os.getenv("STALE_DATA_THRESHOLD_MINUTES", "90")
        ),
        diagnostics_cache_ttl_seconds=int(
            os.getenv("DIAGNOSTICS_CACHE_TTL_SECONDS", "60")
        ),
        ai_rate_limit_max_requests=int(
            os.getenv("AI_RATE_LIMIT_MAX_REQUESTS", "30")
        ),
        ai_rate_limit_window_seconds=int(
            os.getenv("AI_RATE_LIMIT_WINDOW_SECONDS", "60")
        ),
        auth_rate_limit_max_requests=int(
            os.getenv("AUTH_RATE_LIMIT_MAX_REQUESTS", "15")
        ),
        auth_rate_limit_window_seconds=int(
            os.getenv("AUTH_RATE_LIMIT_WINDOW_SECONDS", "60")
        ),
        ai_provider=os.getenv("AI_PROVIDER", "openai").strip().lower(),
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        openai_model=os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip(),
        openai_base_url=base_url,
        ai_timeout_seconds=float(os.getenv("AI_TIMEOUT_SECONDS", "25")),
        tomtom_api_key=os.getenv("TOMTOM_API_KEY", "").strip(),
        tomtom_base_url=os.getenv("TOMTOM_BASE_URL", "https://api.tomtom.com")
        .strip()
        .rstrip("/"),
        traffic_cache_ttl_seconds=int(
            os.getenv("TRAFFIC_CACHE_TTL_SECONDS", "60")
        ),
        traffic_tile_cache_ttl_seconds=int(
            os.getenv("TRAFFIC_TILE_CACHE_TTL_SECONDS", "60")
        ),
        routing_cache_ttl_seconds=int(
            os.getenv("ROUTING_CACHE_TTL_SECONDS", "120")
        ),
        places_cache_ttl_seconds=int(
            os.getenv("PLACES_CACHE_TTL_SECONDS", "300")
        ),
        overpass_api_url=os.getenv(
            "OVERPASS_API_URL", "https://overpass-api.de/api/interpreter"
        ).strip(),
        osrm_base_url=os.getenv(
            "OSRM_BASE_URL", "https://router.project-osrm.org"
        )
        .strip()
        .rstrip("/"),
        wikimedia_commons_api_url=os.getenv(
            "WIKIMEDIA_COMMONS_API_URL", "https://commons.wikimedia.org/w/api.php"
        ).strip(),
        opentripmap_api_key=os.getenv("OPENTRIPMAP_API_KEY", "").strip(),
        fsq_api_key=os.getenv("FSQ_API_KEY", "").strip(),
        geoapify_api_key=os.getenv("GEOAPIFY_API_KEY", "").strip(),
        maptoolkit_api_key=os.getenv("MAPTOOLKIT_API_KEY", "").strip(),
        gtfs_rt_vehicle_positions_url=os.getenv(
            "GTFS_RT_VEHICLE_POSITIONS_URL", ""
        ).strip(),
        gtfs_rt_provider_name=os.getenv(
            "GTFS_RT_PROVIDER_NAME", "GTFS-Realtime Feed"
        ).strip()
        or "GTFS-Realtime Feed",
        gtfs_rt_stale_seconds=int(os.getenv("GTFS_RT_STALE_SECONDS", "180")),
    )
