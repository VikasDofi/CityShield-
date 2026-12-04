from __future__ import annotations

from flask import Flask, request
from flask_cors import CORS

from app.config import Settings, get_settings
from app.database.repository import CityShieldRepository
from app.routes.analysis import analysis_bp
from app.routes.assistant import assistant_bp
from app.routes.auth import auth_bp
from app.routes.comparison import comparison_bp
from app.routes.environment import environment_bp
from app.routes.evaluation import evaluation_bp
from app.routes.health import health_bp
from app.routes.locations import locations_bp
from app.routes.places import places_bp
from app.routes.prompts import prompts_bp
from app.routes.roads import road_network_bp
from app.routes.routing import routing_bp
from app.routes.traffic import traffic_bp
from app.routes.vegetation import vegetation_bp
from app.routes.vehicles import vehicles_bp
from app.services.ai_service import AIProvider, create_ai_provider
from app.services.air_quality_service import AirQualityService
from app.services.assistant_service import AssistantService
from app.services.auth_service import (
    CSRF_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    AuthService,
)
from app.services.diagnostics_service import DiagnosticsService
from app.services.environment_service import EnvironmentService
from app.services.evaluation_service import EvaluationService
from app.services.freshness_service import FreshnessService
from app.services.geocoding_service import GeocodingService
from app.services.gtfs_realtime_service import GtfsRealtimeService
from app.services.place_media_service import PlaceMediaService
from app.services.places_service import PlacesService
from app.services.prompt_service import PromptService
from app.services.road_network_service import RoadNetworkService
from app.services.routing_service import RoutingService
from app.services.traffic_service import TrafficService
from app.services.validation_service import ValidationService
from app.services.vegetation_service import VegetationService
from app.services.vehicle_simulation_service import VehicleSimulationService
from app.services.weather_service import WeatherService
from app.utils.errors import register_error_handlers
from app.utils.logging import configure_logging
from app.utils.rate_limiter import SlidingWindowRateLimiter


def create_app(
    settings: Settings | None = None,
    ai_provider_override: AIProvider | None = None,
) -> Flask:
    """Create and configure the CityShield AI Flask application."""
    cfg = settings or get_settings()
    app = Flask(__name__)
    app.config["SECRET_KEY"] = cfg.secret_key
    app.config["SESSION_COOKIE_HTTPONLY"] = cfg.session_cookie_httponly
    app.config["SESSION_COOKIE_SAMESITE"] = cfg.session_cookie_samesite
    app.config["SESSION_COOKIE_SECURE"] = cfg.session_cookie_secure
    test_log_dir = (
        cfg.database_path.parent / "logs" if cfg.flask_env == "testing" else None
    )
    logger = configure_logging(log_dir=test_log_dir, extra_logger=app.logger)

    # Restricted CORS for explicit trusted frontend origins (never wildcard '*' with credentials)
    allowed_origins = [
        o.strip() for o in cfg.cors_origin.split(",") if o.strip() and o.strip() != "*"
    ]
    CORS(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        supports_credentials=True,
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )

    from app.database.init_db import init_database

    init_database(cfg.database_path)
    logger.info("SQLite database ready (%s)", cfg.database_path.name)
    repository = CityShieldRepository(cfg.database_path)

    freshness_service = FreshnessService(
        stale_threshold_minutes=cfg.stale_data_threshold_minutes
    )
    validation_service = ValidationService(freshness_service=freshness_service)
    geocoding_service = GeocodingService(settings=cfg)
    weather_service = WeatherService(settings=cfg)
    air_quality_service = AirQualityService(settings=cfg)
    environment_service = EnvironmentService(
        settings=cfg,
        weather_service=weather_service,
        air_quality_service=air_quality_service,
        validation_service=validation_service,
    )
    ai_provider = ai_provider_override or create_ai_provider(cfg)
    prompt_service = PromptService(ai_provider=ai_provider)
    evaluation_service = EvaluationService(
        repository=repository, prompt_service=prompt_service
    )
    auth_service = AuthService(settings=cfg, repository=repository)
    traffic_service = TrafficService(settings=cfg)
    routing_service = RoutingService(settings=cfg)
    place_media_service = PlaceMediaService(settings=cfg)
    places_service = PlacesService(
        settings=cfg, media_service=place_media_service
    )
    gtfs_realtime_service = GtfsRealtimeService(settings=cfg)
    road_network_service = RoadNetworkService(
        settings=cfg, traffic_service=traffic_service
    )
    vegetation_service = VegetationService(settings=cfg)
    vehicle_simulation_service = VehicleSimulationService(
        settings=cfg,
        traffic_service=traffic_service,
        road_network_service=road_network_service,
    )
    assistant_service = AssistantService(
        settings=cfg,
        environment_service=environment_service,
        geocoding_service=geocoding_service,
        traffic_service=traffic_service,
        ai_provider=ai_provider,
    )
    diagnostics_service = DiagnosticsService(
        settings=cfg,
        repository=repository,
        ai_provider=ai_provider,
        traffic_service=traffic_service,
    )
    rate_limiter = SlidingWindowRateLimiter(
        max_requests=cfg.ai_rate_limit_max_requests,
        window_seconds=cfg.ai_rate_limit_window_seconds,
    )
    auth_rate_limiter = SlidingWindowRateLimiter(
        max_requests=cfg.auth_rate_limit_max_requests,
        window_seconds=cfg.auth_rate_limit_window_seconds,
    )

    app.extensions["cityshield"] = {
        "settings": cfg,
        "repository": repository,
        "geocoding_service": geocoding_service,
        "weather_service": weather_service,
        "air_quality_service": air_quality_service,
        "freshness_service": freshness_service,
        "validation_service": validation_service,
        "environment_service": environment_service,
        "ai_provider": ai_provider,
        "prompt_service": prompt_service,
        "evaluation_service": evaluation_service,
        "auth_service": auth_service,
        "traffic_service": traffic_service,
        "routing_service": routing_service,
        "place_media_service": place_media_service,
        "places_service": places_service,
        "gtfs_realtime_service": gtfs_realtime_service,
        "road_network_service": road_network_service,
        "vegetation_service": vegetation_service,
        "vehicle_simulation_service": vehicle_simulation_service,
        "assistant_service": assistant_service,
        "diagnostics_service": diagnostics_service,
        "rate_limiter": rate_limiter,
        "auth_rate_limiter": auth_rate_limiter,
    }

    @app.before_request
    def enforce_csrf_on_authenticated_mutations():
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.path.startswith("/api/"):
            if request.cookies.get(SESSION_COOKIE_NAME) and not request.path.startswith("/api/auth/"):
                auth_service.verify_csrf(
                    request.cookies.get(CSRF_COOKIE_NAME),
                    request.headers.get("X-CSRF-Token"),
                )

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(locations_bp)
    app.register_blueprint(environment_bp)
    app.register_blueprint(analysis_bp)
    app.register_blueprint(assistant_bp)
    app.register_blueprint(comparison_bp)
    app.register_blueprint(prompts_bp)
    app.register_blueprint(evaluation_bp)
    app.register_blueprint(traffic_bp)
    app.register_blueprint(routing_bp)
    app.register_blueprint(places_bp)
    app.register_blueprint(vehicles_bp)
    app.register_blueprint(vegetation_bp)
    app.register_blueprint(road_network_bp)

    register_error_handlers(app)
    return app
