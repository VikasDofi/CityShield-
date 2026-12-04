from __future__ import annotations

import os

from flask import Blueprint, current_app, jsonify, request

from app.utils.time_utils import utc_now_iso

health_bp = Blueprint("health", __name__)


@health_bp.get("/api/health")
def get_health():
    """Return live backend, SQLite, external weather/AQ, traffic, and AI status publicly."""
    container = current_app.extensions["cityshield"]
    settings = container["settings"]
    repo = container["repository"]
    ai_provider = container["ai_provider"]
    diagnostics_service = container["diagnostics_service"]
    env_service = container["environment_service"]
    traffic_service = container.get("traffic_service")

    quick = request.args.get("quick", "false").lower() in {"1", "true", "yes"}
    db_ok = repo.check_health()
    last_retrieval = env_service.get_last_successful_timestamp()

    if quick:
        weather_status = "available"
        aq_status = "available"
        traffic_status = (
            "available"
            if (traffic_service and traffic_service.is_configured)
            else "unconfigured"
        )
    else:
        diag = diagnostics_service.get_diagnostics(
            force_refresh=False,
            last_successful_retrieval=last_retrieval,
        )
        weather_status = diag["weather_api"]["status"]
        aq_status = diag["air_quality_api"]["status"]
        traffic_status = diag.get("traffic_api", {}).get("status", "unconfigured")
        last_retrieval = diag.get("last_successful_retrieval", last_retrieval)

    ai_status = "configured" if ai_provider.is_configured else "unconfigured"
    traffic_configured = bool(traffic_service and traffic_service.is_configured)

    # Always return HTTP 200 when the Flask process is healthy even if external/AI providers are unavailable
    return (
        jsonify(
            {
                "status": "ok" if db_ok else "degraded",
                "service": "CityShield AI API",
                "timestamp": utc_now_iso(),
                "backend": {
                    "status": "reachable",
                    "host": settings.host,
                    "port": settings.port,
                    "pid": os.getpid(),
                },
                "database": {
                    "status": "connected" if db_ok else "unavailable",
                    "engine": "sqlite",
                },
                "services": {
                    "weather": weather_status,
                    "air_quality": aq_status,
                    "traffic": traffic_status,
                    "ai_provider": ai_status,
                },
                "ai": {
                    "configured": ai_provider.is_configured,
                    "provider": ai_provider.provider_name,
                    "model": settings.openai_model if ai_provider.is_configured else None,
                },
                "traffic": {
                    "configured": traffic_configured,
                    "status": traffic_status,
                },
                "last_successful_retrieval": last_retrieval,
                "external_services": {
                    "open_meteo_weather": settings.weather_api_url,
                    "open_meteo_air_quality": settings.air_quality_api_url,
                    "open_meteo_geocoding": settings.geocoding_api_url,
                },
            }
        ),
        200,
    )


@health_bp.get("/api/diagnostics")
def get_diagnostics():
    """Return cached or freshly probed diagnostics across backend, DB, and external APIs."""
    force_refresh = request.args.get("refresh", "false").lower() in {"1", "true", "yes"}
    container = current_app.extensions["cityshield"]
    diagnostics_service = container["diagnostics_service"]
    env_service = container["environment_service"]

    report = diagnostics_service.get_diagnostics(
        force_refresh=force_refresh,
        last_successful_retrieval=env_service.get_last_successful_timestamp(),
    )
    return jsonify(report)
