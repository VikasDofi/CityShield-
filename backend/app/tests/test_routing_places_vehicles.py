from __future__ import annotations

import time
from typing import Any

import requests

from app import create_app
from app.tests.conftest import make_test_settings


class _FakeResponse:
    def __init__(
        self,
        status_code: int = 200,
        json_data: Any = None,
        content: bytes = b"",
        headers: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self._json_data = json_data
        self.content = content
        self.headers = headers or {"Content-Type": "application/json"}

    def json(self) -> Any:
        if isinstance(self._json_data, Exception):
            raise self._json_data
        return self._json_data

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}")


class _MockSession:
    def __init__(self, handler) -> None:
        self.handler = handler
        self.calls: list[tuple[str, str, dict[str, Any]]] = []

    def get(self, url: str, **kwargs: Any) -> _FakeResponse:
        self.calls.append(("GET", url, kwargs))
        return self.handler("GET", url, kwargs)

    def post(self, url: str, **kwargs: Any) -> _FakeResponse:
        self.calls.append(("POST", url, kwargs))
        return self.handler("POST", url, kwargs)


def test_routing_tomtom_shortest_fastest_and_coordinate_order(tmp_path) -> None:
    cfg = make_test_settings(tmp_path, tomtom_api_key="test-tomtom-key")
    app = create_app(settings=cfg)

    def handler(_method: str, url: str, kwargs: dict[str, Any]) -> _FakeResponse:
        params = kwargs.get("params") or {}
        if "calculateRoute" in url:
            if params.get("routeType") == "fastest":
                return _FakeResponse(
                    200,
                    {
                        "routes": [
                            {
                                "summary": {
                                    "lengthInMeters": 6200,
                                    "travelTimeInSeconds": 900,
                                    "trafficDelayInSeconds": 180,
                                    "noTrafficTravelTimeInSeconds": 720,
                                },
                                "legs": [
                                    {
                                        "points": [
                                            {"latitude": 12.9716, "longitude": 77.5946},
                                            {"latitude": 12.9784, "longitude": 77.6408},
                                        ]
                                    }
                                ],
                                "sections": [
                                    {
                                        "sectionType": "TRAFFIC",
                                        "startPointIndex": 0,
                                        "endPointIndex": 1,
                                        "simpleCategory": "QUEUING",
                                        "magnitudeOfDelay": 2,
                                        "delayInSeconds": 180,
                                        "effectiveSpeedInKmh": 26.0,
                                    }
                                ],
                            },
                            {
                                "summary": {
                                    "lengthInMeters": 6800,
                                    "travelTimeInSeconds": 1050,
                                    "trafficDelayInSeconds": 90,
                                    "noTrafficTravelTimeInSeconds": 960,
                                },
                                "legs": [
                                    {
                                        "points": [
                                            {"latitude": 12.9716, "longitude": 77.5946},
                                            {"latitude": 12.9850, "longitude": 77.6200},
                                            {"latitude": 12.9784, "longitude": 77.6408},
                                        ]
                                    }
                                ],
                            },
                        ]
                    },
                )
            return _FakeResponse(
                200,
                {
                    "routes": [
                        {
                            "summary": {
                                "lengthInMeters": 5100,
                                "travelTimeInSeconds": 1320,
                                "trafficDelayInSeconds": 600,
                                "noTrafficTravelTimeInSeconds": 720,
                            },
                            "legs": [
                                {
                                    "points": [
                                        {"latitude": 12.9716, "longitude": 77.5946},
                                        {"latitude": 12.9740, "longitude": 77.6150},
                                        {"latitude": 12.9784, "longitude": 77.6408},
                                    ]
                                }
                            ],
                        }
                    ]
                },
            )
        return _FakeResponse(404, {})

    app.extensions["cityshield"]["routing_service"].session = _MockSession(handler)
    client = app.test_client()

    resp = client.post(
        "/api/routes/calculate",
        json={
            "origin": {"latitude": 12.9716, "longitude": 77.5946, "label": "Cubbon Park"},
            "destination": {"latitude": 12.9784, "longitude": 77.6408, "label": "Indiranagar"},
            "travel_mode": "car",
            "route_preference": "both",
            "max_alternatives": 2,
        },
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["available"] is True
    assert data["traffic_aware"] is True
    assert len(data["routes"]) == 3
    fastest = next(r for r in data["routes"] if r["route_role"] == "fastest")
    shortest = next(r for r in data["routes"] if r["route_role"] == "shortest")

    # Verify GeoJSON strictly uses [longitude, latitude]
    assert fastest["geometry"]["type"] == "LineString"
    assert fastest["geometry"]["coordinates"][0] == [77.5946, 12.9716]
    assert fastest["geometry"]["coordinates"][1] == [77.6408, 12.9784]
    assert shortest["length_meters"] == 5100
    assert data["comparison"]["time_saved_seconds"] == 420
    assert data["comparison"]["distance_diff_meters"] == 1100
    assert data["comparison"]["traffic_comparison_available"] is True


def test_routing_osrm_fallback_and_unavailability_honesty(tmp_path) -> None:
    cfg = make_test_settings(tmp_path, tomtom_api_key="")
    app = create_app(settings=cfg)

    def osrm_ok(_method: str, url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        if "route/v1/" in url:
            return _FakeResponse(
                200,
                {
                    "code": "Ok",
                    "routes": [
                        {
                            "distance": 5420.0,
                            "duration": 780.0,
                            "geometry": {
                                "type": "LineString",
                                "coordinates": [
                                    [77.5946, 12.9716],
                                    [77.6100, 12.9750],
                                    [77.6408, 12.9784],
                                ],
                            },
                            "legs": [],
                        }
                    ],
                },
            )
        return _FakeResponse(404, {})

    app.extensions["cityshield"]["routing_service"].session = _MockSession(osrm_ok)
    client = app.test_client()

    resp = client.post(
        "/api/routes/calculate",
        json={
            "origin": {"latitude": 12.9716, "longitude": 77.5946},
            "destination": {"latitude": 12.9784, "longitude": 77.6408},
        },
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["available"] is True
    assert data["status"] == "traffic_unaware_fallback"
    assert data["traffic_aware"] is False
    assert data["routes"][0]["traffic_delay_seconds"] is None

    # Now simulate upstream total failure -> must fail cleanly without fake straight-line route
    def upstream_fail(_method: str, _url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        raise requests.ConnectionError("Offline")

    app.extensions["cityshield"]["routing_service"].session = _MockSession(upstream_fail)
    resp_uncached_fail = client.post(
        "/api/routes/calculate",
        json={
            "origin": {"latitude": 13.01, "longitude": 77.55},
            "destination": {"latitude": 13.08, "longitude": 77.62},
        },
    )
    assert resp_uncached_fail.status_code == 200
    fail_data = resp_uncached_fail.get_json()
    assert fail_data["available"] is False
    assert fail_data["routes"] == []


def test_places_popular_vs_hidden_gems_and_media_attribution(tmp_path) -> None:
    cfg = make_test_settings(tmp_path)
    app = create_app(settings=cfg)

    def handler(method: str, url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        if "overpass" in url:
            return _FakeResponse(
                200,
                {
                    "elements": [
                        {
                            "type": "node",
                            "id": 101,
                            "lat": 12.9720,
                            "lon": 77.5950,
                            "tags": {
                                "name": "Starbucks Coffee",
                                "amenity": "cafe",
                            },
                        },
                        {
                            "type": "node",
                            "id": 102,
                            "lat": 12.9730,
                            "lon": 77.5960,
                            "tags": {
                                "name": "Atta Galatta Indie Bookshop & Tea",
                                "shop": "books",
                                "opening_hours": "10:00-20:00",
                            },
                        },
                        {
                            "type": "way",
                            "id": 201,
                            "center": {"lat": 12.9763, "lon": 77.5929},
                            "tags": {
                                "name": "Cubbon Park",
                                "leisure": "park",
                                "wikipedia": "en:Cubbon Park",
                            },
                        },
                        {
                            "type": "node",
                            "id": 103,
                            "lat": 12.9740,
                            "lon": 77.5970,
                            "tags": {
                                "name": "Corner Filter Kaapi Hut",
                                "amenity": "cafe",
                            },
                        },
                    ]
                },
            )
        if "wikipedia.org/w/api.php" in url:
            return _FakeResponse(
                200,
                {
                    "query": {
                        "pages": {
                            "1": {
                                "title": "Cubbon Park",
                                "extract": "Historic landmark green lung in central Bengaluru.",
                                "thumbnail": {
                                    "source": "https://upload.wikimedia.org/wikipedia/commons/cubbon.jpg"
                                },
                            }
                        }
                    }
                },
            )
        if "commons.wikimedia.org/w/api.php" in url:
            return _FakeResponse(200, {"query": {"pages": {}}})
        return _FakeResponse(404, {})

    session = _MockSession(handler)
    app.extensions["cityshield"]["places_service"].session = session
    app.extensions["cityshield"]["place_media_service"].session = session
    client = app.test_client()

    # Popular mode returns all matching places including prominent parks and chains
    pop_resp = client.get(
        "/api/places/nearby?latitude=12.9716&longitude=77.5946&radius=2000&mode=popular"
    )
    assert pop_resp.status_code == 200
    pop_names = {p["name"] for p in pop_resp.get_json()["places"]}
    assert "Cubbon Park" in pop_names
    assert "Starbucks Coffee" in pop_names

    # Hidden Gems filters out commercial chain "Starbucks Coffee" cleanly
    gem_resp = client.get(
        "/api/places/nearby?latitude=12.9716&longitude=77.5946&radius=2000&mode=hidden_gems"
    )
    assert gem_resp.status_code == 200
    gem_names = {p["name"] for p in gem_resp.get_json()["places"]}
    assert "Starbucks Coffee" not in gem_names
    assert "Corner Filter Kaapi Hut" in gem_names
    assert "Atta Galatta Indie Bookshop & Tea" in gem_names

    # Cubbon Park should resolve authentic Wikimedia image + description
    cubbon_detail = client.get("/api/places/osm:way:201").get_json()
    assert cubbon_detail["media_status"] == "available"
    assert len(cubbon_detail["media"]) == 1
    assert cubbon_detail["media"][0]["source_name"] == "Wikipedia / Wikimedia Commons"

    # Unmatched place strictly says "Photo not available." without fake images
    hut_detail = client.get("/api/places/osm:node:103").get_json()
    assert hut_detail["media_status"] == "unavailable"
    assert hut_detail["media"] == []
    assert hut_detail["media_message"] == "Photo not available."

    # Along-route search filters out points > corridor_meters
    along = client.post(
        "/api/places/along-route",
        json={
            "coordinates": [[77.5920, 12.9720], [77.5960, 12.9720]],
            "corridor_meters": 150,
            "mode": "hidden_gems",
        },
    ).get_json()
    along_names = {p["name"] for p in along["places"]}
    assert "Atta Galatta Indie Bookshop & Tea" in along_names
    assert "Corner Filter Kaapi Hut" not in along_names


def test_gtfs_realtime_freshness_and_simulation_network(tmp_path) -> None:
    cfg = make_test_settings(
        tmp_path,
        gtfs_rt_vehicle_positions_url="https://transit.example.org/vehicle_positions.json",
        gtfs_rt_stale_seconds=180,
    )
    app = create_app(settings=cfg)
    now_epoch = int(time.time())

    # 1. Live fresh GTFS-Realtime feed
    def live_handler(_method: str, url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        if "vehicle_positions.json" in url:
            return _FakeResponse(
                200,
                {
                    "header": {"timestamp": str(now_epoch - 15)},
                    "entity": [
                        {
                            "id": "KA01F100",
                            "vehicle": {
                                "vehicle": {"id": "KA01F100", "label": "500D"},
                                "trip": {"routeId": "500D", "tripId": "TRIP-1"},
                                "position": {
                                    "latitude": 12.9725,
                                    "longitude": 77.5955,
                                    "bearing": 90.0,
                                    "speed": 8.0,
                                },
                                "timestamp": str(now_epoch - 12),
                            },
                        }
                    ],
                },
            )
        if "overpass" in url:
            return _FakeResponse(
                200,
                {
                    "elements": [
                        {
                            "type": "way",
                            "id": 5001,
                            "tags": {"highway": "primary", "name": "MG Road", "oneway": "yes", "lanes": "3"},
                            "geometry": [
                                {"lat": 12.975, "lon": 77.598},
                                {"lat": 12.975, "lon": 77.605},
                            ],
                        },
                        {
                            "type": "way",
                            "id": 6001,
                            "tags": {"leisure": "park", "name": "Freedom Park"},
                            "geometry": [
                                {"lat": 12.976, "lon": 77.589},
                                {"lat": 12.978, "lon": 77.589},
                                {"lat": 12.978, "lon": 77.591},
                            ],
                        },
                    ]
                },
            )
        return _FakeResponse(404, {})

    app.extensions["cityshield"]["gtfs_realtime_service"].session = _MockSession(live_handler)
    app.extensions["cityshield"]["vehicle_simulation_service"].session = _MockSession(live_handler)
    client = app.test_client()

    health = client.get("/api/vehicles/health?refresh=true").get_json()
    assert health["live"] is True
    assert health["stale"] is False

    positions = client.get("/api/vehicles/positions").get_json()
    assert positions["live_transit_available"] is True
    assert positions["transit_count"] == 1
    assert positions["live_transit"][0]["vehicle_id"] == "KA01F100"
    assert positions["live_transit"][0]["speed_kmh"] == 28.8
    assert "Vehicle movement is simulated" in positions["simulation_notice"]

    # 2. Stale GTFS-Realtime feed (> 180s) -> must NOT display stale buses as live
    def stale_handler(_method: str, url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        return _FakeResponse(
            200,
            {
                "header": {"timestamp": str(now_epoch - 900)},
                "entity": [
                    {
                        "id": "OLD-BUS",
                        "vehicle": {
                            "position": {"latitude": 12.97, "longitude": 77.59}
                        },
                    }
                ],
            },
        )

    app.extensions["cityshield"]["gtfs_realtime_service"].session = _MockSession(stale_handler)
    stale_pos = client.get("/api/vehicles/positions?refresh=true").get_json()
    assert stale_pos["live_transit_available"] is False
    assert stale_pos["live_transit_stale"] is True
    assert stale_pos["transit_count"] == 0
    assert stale_pos["live_transit"] == []

    # 3. Digital Twin Simulation road & green network
    net = client.get(
        "/api/vehicles/simulation-network?latitude=12.9716&longitude=77.5946&country=India"
    ).get_json()
    assert net["available"] is True
    assert net["country"] == "India"
    assert net["road_count"] == 1
    assert net["roads"][0]["oneway"] is True
    assert net["green_area_count"] == 1
    assert net["green_areas"][0]["coordinates"][0] == net["green_areas"][0]["coordinates"][-1]


def test_raster_traffic_flow_tile_endpoint(tmp_path) -> None:
    cfg = make_test_settings(tmp_path, tomtom_api_key="test-tomtom-key")
    app = create_app(settings=cfg)

    def tile_handler(_method: str, _url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        return _FakeResponse(200, content=b"\x89PNG\r\n", headers={"Content-Type": "image/png"})

    app.extensions["cityshield"]["traffic_service"].session = _MockSession(tile_handler)
    client = app.test_client()
    res = client.get("/api/traffic/flow/raster/14/11723/7601")
    assert res.status_code == 200
    assert res.mimetype == "image/png"


def test_gtfs_protobuf_vegetation_roads_and_place_images(tmp_path) -> None:
    from google.transit import gtfs_realtime_pb2

    cfg = make_test_settings(
        tmp_path,
        gtfs_rt_vehicle_positions_url="https://transit.example.org/vehicle_positions.pb",
    )
    app = create_app(settings=cfg)
    now_epoch = int(time.time())

    feed = gtfs_realtime_pb2.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    feed.header.timestamp = now_epoch - 10
    ent = feed.entity.add()
    ent.id = "KA01F777"
    ent.vehicle.vehicle.id = "KA01F777"
    ent.vehicle.trip.route_id = "335E"
    ent.vehicle.position.latitude = 12.9752
    ent.vehicle.position.longitude = 77.6012
    ent.vehicle.position.speed = 10.0
    ent.vehicle.timestamp = now_epoch - 8
    pb_bytes = feed.SerializeToString()

    def handler(_method: str, url: str, _kwargs: dict[str, Any]) -> _FakeResponse:
        if "vehicle_positions.pb" in url:
            return _FakeResponse(
                200,
                content=pb_bytes,
                headers={"Content-Type": "application/x-protobuf"},
            )
        if "overpass" in url:
            return _FakeResponse(
                200,
                {
                    "elements": [
                        {
                            "type": "node",
                            "id": 9101,
                            "lat": 12.976,
                            "lon": 77.593,
                            "tags": {"natural": "tree", "height": "14m", "species": "Ficus benghalensis"},
                        },
                        {
                            "type": "way",
                            "id": 9201,
                            "tags": {"natural": "water", "name": "Cubbon Pond"},
                            "geometry": [
                                {"lat": 12.974, "lon": 77.591},
                                {"lat": 12.9745, "lon": 77.5915},
                                {"lat": 12.975, "lon": 77.591},
                            ],
                        },
                        {
                            "type": "way",
                            "id": 9301,
                            "tags": {"leisure": "park", "name": "Cubbon Park"},
                            "geometry": [
                                {"lat": 12.972, "lon": 77.59},
                                {"lat": 12.978, "lon": 77.59},
                                {"lat": 12.978, "lon": 77.595},
                            ],
                        },
                        {
                            "type": "way",
                            "id": 9401,
                            "tags": {"highway": "secondary", "name": "Kasturba Rd"},
                            "geometry": [
                                {"lat": 12.971, "lon": 77.594},
                                {"lat": 12.977, "lon": 77.595},
                            ],
                        },
                    ]
                },
            )
        if "commons.wikimedia.org/w/api.php" in url:
            return _FakeResponse(200, {"query": {"pages": {}}})
        return _FakeResponse(404, {})

    session = _MockSession(handler)
    app.extensions["cityshield"]["gtfs_realtime_service"].session = session
    app.extensions["cityshield"]["vegetation_service"].session = session
    app.extensions["cityshield"]["road_network_service"].session = session
    app.extensions["cityshield"]["place_media_service"].session = session
    client = app.test_client()

    pb_pos = client.get("/api/vehicles/positions?refresh=true").get_json()
    assert pb_pos["live_transit_available"] is True
    assert pb_pos["live_transit"][0]["vehicle_id"] == "KA01F777"
    assert pb_pos["live_transit"][0]["route_id"] == "335E"
    assert pb_pos["live_transit"][0]["speed_kmh"] == 36.0

    veg_health = client.get("/api/vegetation/health").get_json()
    assert veg_health["available"] is True
    assert veg_health["maptoolkit_configured"] is False

    veg = client.get(
        "/api/vegetation/nearby?latitude=12.9716&longitude=77.5946"
    ).get_json()
    assert veg["available"] is True
    assert veg["individual_tree_count"] == 1
    assert veg["individual_trees"][0]["height_m"] == 14.0
    assert veg["water_area_count"] == 1
    assert veg["green_area_count"] == 1

    roads = client.get("/api/roads/nearby?latitude=12.9716&longitude=77.5946").get_json()
    assert roads["available"] is True
    assert roads["road_count"] == 1
    assert roads["live_speed_available"] is False
    assert "Vehicle movement is simulated" in roads["traffic_notice"]

    imgs = client.get(
        "/api/places/osm:node:999/images?name=UnknownSpot&latitude=12.97&longitude=77.59"
    ).get_json()
    assert imgs["media_status"] == "unavailable"
    assert imgs["media_message"] == "Photo not available."
    assert imgs["media"] == []
