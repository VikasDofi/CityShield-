# CityShield AI — Backend API Reference

Base URL (development): `http://127.0.0.1:5000`

All errors follow a consistent JSON envelope without stack traces or secret leakage:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Human-readable description",
    "details": {}
  }
}
```

---

## 1. Health & Diagnostics
- **Endpoint**: `GET /api/health`
- **Response (`200 OK`)**:
```json
{
  "status": "ok",
  "service": "CityShield AI API",
  "timestamp": "2026-12-02T06:00:00Z",
  "database": { "status": "connected", "engine": "sqlite" },
  "services": {
    "weather": "available",
    "air_quality": "available",
    "ai_provider": "unconfigured"
  },
  "ai": { "configured": false, "provider": "openai", "model": null },
  "last_successful_retrieval": "2026-12-02T06:00:00Z",
  "external_services": {
    "open_meteo_weather": "https://api.open-meteo.com/v1/forecast",
    "open_meteo_air_quality": "https://air-quality-api.open-meteo.com/v1/air-quality",
    "open_meteo_geocoding": "https://geocoding-api.open-meteo.com/v1/search"
  }
}
```
- **Diagnostics Endpoint**: `GET /api/diagnostics` (supports `?refresh=true`, cached 60s TTL) returning SQLite latency, Open-Meteo Weather/AQ probe status & latency, AI config state, and last successful retrieval timestamp.

## 1b. Authentication & Session Endpoints
- **`GET /api/auth/csrf`**: Issues double-submit CSRF token (`cs_csrf` cookie + JSON `csrf_token`).
- **`POST /api/auth/register`**: Validates `full_name`, `email`, `password`, `confirm_password`, `terms_accepted`, hashes passwords via `scrypt`, enforces CSRF & rate limiting, sets `HttpOnly` `cs_session` cookie.
- **`POST /api/auth/login`**: Authenticates email + password against SQLite `users`, sets `HttpOnly` `cs_session` cookie (`remember_me` optional 7-day duration).
- **`POST /api/auth/logout`**: Requires CSRF token, revokes active session in SQLite `user_sessions`, clears `cs_session` cookie.
- **`GET /api/auth/me`**: Validates active `cs_session` cookie and returns `{ authenticated: true, user, csrf_token }` or `401`.

## 2. Geocoding Search
- **Endpoint**: `GET /api/geocode?q=Bengaluru&count=8`
- **Query Params**: `q` (min 2 chars), `count` (integer 1–15, default 8).
- **Response (`200 OK`)**: `{ "query": "Bengaluru", "count": 1, "results": [LocationCandidate] }`

## 3. Environmental Snapshot & Click-to-Inspect Coordinates
- **City Endpoint**: `GET /api/environment`
  - **Query Params**: `latitude`, `longitude`, `name`, `admin1`, `country`, `timezone`, `refresh` (`true`/`false`). Defaults to Bengaluru (`12.9716, 77.5946`).
  - **Response (`200 OK`)**: Validated `EnvironmentalSnapshot` containing `weather_current`, `air_quality_current`, `hourly_forecast`, `hourly_units`, `sources`, `data_quality`, `deterministic_rules`, `limitations`, and `official_warning_status`.
- **Clicked-Coordinate Endpoint**: `GET /api/environment/point`
  - **Query Params**: `latitude`, `longitude`, `label`, `feature_type` (`building` | `road` | `park` | `water` | `place` | `open_area`), `road_name`, `refresh` (`true`/`false`).
  - **Response (`200 OK`)**: Extends `EnvironmentalSnapshot` with `selected_coordinates` and `coordinate_notice`, scoped to Open-Meteo NWP / Copernicus CAMS grid estimates at the inspected coordinate.

## 3b. Live TomTom Orbis Traffic Proxy
All TomTom credentials (`TOMTOM_API_KEY`) stay exclusively on the Flask backend; unconfigured setups honestly return `"status": "provider_unconfigured"`.
- **`GET /api/traffic/health`**: Configuration, upstream check status, and latency report for TomTom Orbis Traffic.
- **`GET /api/traffic/segment?latitude=...&longitude=...&zoom=15&road_name=...&refresh=false`**: Road-segment speed (`current_speed_kmh`, `free_flow_speed_kmh`, raw `relative_speed` 0–1, `road_closure`, CityShield-derived `condition_label`, or explicit `no_road_segment` when unmatched).
- **`GET /api/traffic/incidents?latitude=...&longitude=...&radius_deg=0.015&refresh=false`**: TomTom Orbis v2 `incidentDetails` within bounding box around the inspected coordinate.
- **`GET /api/traffic/flow/tiles/<z>/<x>/<y>`**: Binary vector `.pbf` tile proxy for TomTom Orbis `flow/vector/tile` (`source-layer: "Traffic flow"`).
- **`GET /api/traffic/flow/raster/<z>/<x>/<y>`**: Raster flow PNG fallback/light overlay proxy for TomTom Traffic Map Flow Tiles.
- **`GET /api/traffic/incidents/tiles/<z>/<x>/<y>`**: Binary vector `.pbf` tile proxy for TomTom Orbis `incidents/vector/tile`.

## 3c. City Explorer: Routing, Place Discovery, Verified Photos & Vehicles
- **`POST /api/routes/calculate`** & **`POST /api/routes/refresh`**: Computes Shortest Distance and Fastest traffic-aware routes (up to 3 alternatives) using TomTom Routing API v1 (`traffic=true`, `computeTravelTimeFor=all`, `sectionType=traffic`) when `TOMTOM_API_KEY` is configured, falling back transparently to OpenStreetMap OSRM (`traffic_aware: false`) when unconfigured. All GeoJSON polylines are strictly `[longitude, latitude]`.
- **`GET /api/places/nearby?latitude=...&longitude=...&radius=2000&mode=popular|hidden_gems&categories=...`**: Combines cached OpenStreetMap Overpass POIs with optional TomTom Search, OpenTripMap, and Foursquare providers (excluding Google Places).
- **`GET /api/places/<place_id>`**: Returns verified venue metadata and subject-matched real photographs from OpenTripMap, Foursquare, or Wikimedia Commons (`author`, `license`, `attribution_text`), returning `"Photo not available."` when unmatched.
- **`GET /api/places/<place_id>/images`**: Dedicated photo/attribution endpoint returning verified images & licences for a POI without repeating full tag payloads.
- **`POST /api/places/along-route`**: Searches along a route `LineString` corridor (`corridor_meters` 100–2000m) ordered by route progression.
- **`GET /api/vehicles/health`** & **`GET /api/vehicles/positions`**: Checks optional `GTFS_RT_VEHICLE_POSITIONS_URL` (decoding both binary `.pb` protobuf via `gtfs-realtime-bindings` and JSON GTFS-RT) for live freshness against current UTC epoch (never labelling stale vehicles as live).
- **`GET /api/vegetation/health`** & **`GET /api/vegetation/nearby?latitude=...&longitude=...&radius=900`**: Returns Three.js/Maptoolkit vegetation status plus mapped OSM green polygons, water exclusion areas, and individual mapped `natural=tree` coordinates/tags.
- **`GET /api/roads/nearby?latitude=...&longitude=...&radius=900`**: Returns mapped OSM road centerlines (`highway`, `oneway`, `lanes`) scaled with verified TomTom road flow speeds and closure checks when configured.
- **`GET /api/vehicles/simulation-network?latitude=...&longitude=...&country=...`**: Combined cached payload delivering mapped roads, green polygons, individual `natural=tree` points, water polygons, and road traffic speed scaling disclosure.

## 4. AI Analysis & Analyst
- **Endpoint**: `POST /api/analyze`
- **Rate Limited**: Enforced per client IP via `AI_RATE_LIMIT_MAX_REQUESTS` / `AI_RATE_LIMIT_WINDOW_SECONDS`.
- **Request Body (`AnalyzeRequest`)**:
```json
{
  "location": { "name": "Bengaluru", "country": "India", "latitude": 12.9716, "longitude": 77.5946 },
  "snapshot": null,
  "activity": "travelling to college",
  "forecast_window_hours": 12,
  "strategy": "evidence_grounded",
  "question": null,
  "conversation_history": []
}
```
- **Response (`200 OK`)**: `AnalyzeResponse` with `ai_executed`, `status` (`completed` | `provider_unconfigured` | `ai_error_fallback` | `validation_failed`), `validation_passed`, `structured_output`, `deterministic_fallback`, `rendered_prompt`, and `evidence_audit`.

## 4b. CityShield Conversational Assistant
- **Endpoint**: `POST /api/assistant/chat`
- **Intent Categories**: `weather_current`, `weather_forecast`, `air_quality`, `traffic`, `building_location`, `comparison`, `recommendation`, `educational`, `data_sources`, `app_help`, `unsupported`, `clarification`.
- **Validated Server Tools**: `get_selected_location`, `get_current_weather`, `get_weather_forecast`, `get_air_quality`, `get_traffic`, `get_building_information`, `compare_locations`, `get_data_sources`.
- **Request Body (`AssistantChatRequest`)**: `message`, optional `selected_location`, optional `selected_point` (clicked 3D map building/road metadata), `conversation_history`, `session_context`, `force_refresh`.
- **Response (`200 OK`)**: Plain-language `answer`, `why_it_matters`, `recommended_actions`, `limitations_notice`, `follow_up_suggestions`, `tools_used`, `evidence`, `resolved_location`, `session_context`, and `ai_mode` (`openai_responses` when `OPENAI_API_KEY` is configured via Responses API tool calling, or `tool_grounded_direct`).

## 5. Location Comparison
- **Endpoint**: `POST /api/compare`
- **Request Body (`ComparisonRequest`)**: `locations` (2–3 `LocationCandidate` items), `activity`, `forecast_window_hours` (3–48), `include_ai` (boolean), `strategy`.
- **Response (`200 OK`)**: `ComparisonResponse` with aligned `snapshots`, `comparison_notes`, and optional `ai_comparison`.

## 6. Prompt Templates & Preview
- **`GET /api/prompts`**: Returns prompt strategies (`basic`, `structured`, `evidence_grounded`), active versions, and persisted version history.
- **`POST /api/prompts/preview`**: Accepts `AnalyzeRequest` and returns exact rendered `system_prompt` and `user_prompt` without calling an AI model.

## 7. Evaluation Centre
- **`GET /api/evaluation-cases`**: Lists the 10 curated synthetic evaluation scenarios (`SYNTHETIC_EVALUATION_FIXTURE`).
- **`POST /api/evaluate`**: Runs `EvaluateRequest` (`strategies`, `case_ids`, `trials_per_case` 1–3, `execution_mode`: `live_ai` | `deterministic_dry_run`).
- **`GET /api/evaluations`**: Lists persisted evaluation runs ordered newest first.
- **`GET /api/evaluations/<run_id>`**: Returns a full individual evaluation run including all case-level `results`.
- **`PATCH /api/evaluations/results/<result_id>/review`**: Persists `human_review_status` (`reviewed` | `unreviewed`) and `human_review_notes`.
