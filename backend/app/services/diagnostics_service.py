from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Any

import requests

from app.config import Settings
from app.database.repository import CityShieldRepository
from app.services.ai_service import AIProvider
from app.services.traffic_service import TrafficService
from app.utils.time_utils import to_iso_utc, utc_now, utc_now_iso


class DiagnosticsService:
    """Runs bounded, cached diagnostics across Flask, SQLite, Open-Meteo, TomTom Traffic, and AI config."""

    def __init__(
        self,
        settings: Settings,
        repository: CityShieldRepository,
        ai_provider: AIProvider,
        traffic_service: TrafficService | None = None,
        session: requests.Session | None = None,
    ) -> None:
        self.settings = settings
        self.repository = repository
        self.ai_provider = ai_provider
        self.traffic_service = traffic_service
        self.session = session
        self._lock = threading.Lock()
        self._cached_report: dict[str, Any] | None = None
        self._cache_expires_at: datetime | None = None

    def _probe_http(self, url: str, params: dict[str, Any]) -> dict[str, Any]:
        client = self.session or requests
        started = time.perf_counter()
        try:
            resp = client.get(url, params=params, timeout=2.5)
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            ok = resp.status_code == 200
            return {
                "status": "available" if ok else "unavailable",
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "error": None if ok else f"Upstream returned HTTP {resp.status_code}",
            }
        except requests.Timeout:
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            return {
                "status": "unavailable",
                "http_status": None,
                "latency_ms": latency_ms,
                "error": "Timed out after 2.5s",
            }
        except requests.RequestException as exc:
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            return {
                "status": "unavailable",
                "http_status": None,
                "latency_ms": latency_ms,
                "error": f"Connection error ({type(exc).__name__})",
            }

    def get_diagnostics(
        self,
        force_refresh: bool = False,
        last_successful_retrieval: str | None = None,
    ) -> dict[str, Any]:
        """Return cached or freshly probed diagnostics without leaking secrets."""
        now = utc_now()
        with self._lock:
            if (
                not force_refresh
                and self._cached_report is not None
                and self._cache_expires_at is not None
                and now < self._cache_expires_at
            ):
                report = dict(self._cached_report)
                report["cached"] = True
                if last_successful_retrieval:
                    report["last_successful_retrieval"] = last_successful_retrieval
                return report

        db_start = time.perf_counter()
        db_ok = self.repository.check_health()
        db_latency = round((time.perf_counter() - db_start) * 1000, 1)

        latest_snap_ts = last_successful_retrieval or self.repository.get_latest_snapshot_timestamp()

        with ThreadPoolExecutor(max_workers=2) as pool:
            w_future = pool.submit(
                self._probe_http,
                self.settings.weather_api_url,
                {
                    "latitude": 12.9716,
                    "longitude": 77.5946,
                    "current": "temperature_2m",
                },
            )
            aq_future = pool.submit(
                self._probe_http,
                self.settings.air_quality_api_url,
                {
                    "latitude": 12.9716,
                    "longitude": 77.5946,
                    "current": "pm2_5",
                },
            )
            weather_probe = w_future.result()
            aq_probe = aq_future.result()

        report: dict[str, Any] = {
            "service": "CityShield AI API",
            "status": "ok" if db_ok else "degraded",
            "checked_at": utc_now_iso(),
            "cached": False,
            "cache_expires_at": to_iso_utc(
                now + timedelta(seconds=self.settings.diagnostics_cache_ttl_seconds)
            ),
            "last_successful_retrieval": latest_snap_ts,
            "backend": {
                "status": "reachable",
                "host": self.settings.host,
                "port": self.settings.port,
                "environment": self.settings.flask_env,
            },
            "database": {
                "status": "connected" if db_ok else "unavailable",
                "engine": "sqlite",
                "latency_ms": db_latency,
            },
            "weather_api": {
                "endpoint": self.settings.weather_api_url,
                **weather_probe,
            },
            "air_quality_api": {
                "endpoint": self.settings.air_quality_api_url,
                **aq_probe,
            },
            "ai_provider": {
                "status": "configured" if self.ai_provider.is_configured else "unconfigured",
                "provider": self.ai_provider.provider_name,
                "model": (
                    self.settings.openai_model
                    if self.ai_provider.is_configured
                    else None
                ),
            },
            "traffic_api": (
                self.traffic_service.check_health(force_refresh=force_refresh).model_dump()
                if self.traffic_service is not None
                else {
                    "configured": False,
                    "status": "unconfigured",
                    "provider": TrafficService.PROVIDER_NAME,
                    "message": "Traffic provider configuration required.",
                }
            ),
        }

        with self._lock:
            self._cached_report = dict(report)
            self._cache_expires_at = now + timedelta(
                seconds=self.settings.diagnostics_cache_ttl_seconds
            )
        return report
