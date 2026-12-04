from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

from app import create_app
from app.tests.conftest import make_test_settings


def _get_csrf(client) -> str:
    res = client.get("/api/auth/csrf")
    assert res.status_code == 200
    return res.get_json()["csrf_token"]


def test_health_and_diagnostics_endpoints_with_mocked_probes(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    diag_svc = app.extensions["cityshield"]["diagnostics_service"]
    diag_svc._probe_http = MagicMock(
        return_value={
            "status": "available",
            "http_status": 200,
            "latency_ms": 42.5,
            "error": None,
        }
    )

    client = app.test_client()
    health = client.get("/api/health")
    assert health.status_code == 200
    h_data = health.get_json()
    assert h_data["status"] == "ok"
    assert h_data["service"] == "CityShield AI API"
    assert h_data["database"]["status"] == "connected"
    assert h_data["services"]["weather"] == "available"
    assert h_data["services"]["air_quality"] == "available"
    assert h_data["services"]["ai_provider"] == "unconfigured"

    diag = client.get("/api/diagnostics")
    assert diag.status_code == 200
    d_data = diag.get_json()
    assert d_data["cached"] is True
    assert d_data["weather_api"]["latency_ms"] == 42.5
    assert d_data["database"]["status"] == "connected"


def test_auth_registration_login_session_csrf_and_logout_flow(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    client = app.test_client()

    # Unauthenticated /me returns 401
    me_unauth = client.get("/api/auth/me")
    assert me_unauth.status_code == 401

    # Register without CSRF is blocked (403)
    bad_csrf = client.post(
        "/api/auth/register",
        json={
            "full_name": "Aarav Rao",
            "email": "aarav@example.com",
            "password": "Password123",
            "confirm_password": "Password123",
            "terms_accepted": True,
        },
    )
    assert bad_csrf.status_code == 403

    csrf = _get_csrf(client)
    reg = client.post(
        "/api/auth/register",
        headers={"X-CSRF-Token": csrf},
        json={
            "full_name": "Aarav Rao",
            "email": "aarav@example.com",
            "password": "Password123",
            "confirm_password": "Password123",
            "terms_accepted": True,
        },
    )
    assert reg.status_code == 201
    reg_data = reg.get_json()
    assert reg_data["authenticated"] is True
    assert reg_data["user"]["email"] == "aarav@example.com"
    assert reg_data["email_verification_available"] is False
    assert "password_hash" not in reg_data["user"]

    # Password stored as scrypt hash in SQLite (never plaintext)
    repo = app.extensions["cityshield"]["repository"]
    stored_user = repo.get_user_by_email("aarav@example.com")
    assert stored_user is not None
    assert stored_user["password_hash"].startswith("scrypt:")
    assert "Password123" not in stored_user["password_hash"]

    # Session restores on /api/auth/me
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["user"]["full_name"] == "Aarav Rao"
    session_csrf = me.get_json()["csrf_token"]

    # Duplicate registration fails with 409 Conflict
    dup = client.post(
        "/api/auth/register",
        headers={"X-CSRF-Token": session_csrf},
        json={
            "full_name": "Aarav Duplicate",
            "email": "aarav@example.com",
            "password": "Password123",
            "confirm_password": "Password123",
            "terms_accepted": True,
        },
    )
    assert dup.status_code == 409

    # Logout invalidates session in SQLite
    out = client.post("/api/auth/logout", headers={"X-CSRF-Token": session_csrf})
    assert out.status_code == 200
    assert out.get_json()["authenticated"] is False

    me_after = client.get("/api/auth/me")
    assert me_after.status_code == 401

    # Wrong password returns 401
    csrf2 = out.get_json()["csrf_token"]
    bad_login = client.post(
        "/api/auth/login",
        headers={"X-CSRF-Token": csrf2},
        json={"email": "aarav@example.com", "password": "WrongPassword9"},
    )
    assert bad_login.status_code == 401

    # Correct login succeeds
    good_login = client.post(
        "/api/auth/login",
        headers={"X-CSRF-Token": csrf2},
        json={
            "email": "aarav@example.com",
            "password": "Password123",
            "remember_me": True,
        },
    )
    assert good_login.status_code == 200
    assert good_login.get_json()["authenticated"] is True


def test_login_rate_limiting_enforces_429(tmp_path: Path):
    settings = make_test_settings(
        tmp_path, auth_rate_limit_max_requests=2, auth_rate_limit_window_seconds=60
    )
    app = create_app(settings=settings)
    client = app.test_client()
    csrf = _get_csrf(client)

    for _ in range(2):
        r = client.post(
            "/api/auth/login",
            headers={"X-CSRF-Token": csrf},
            json={"email": "nobody@example.com", "password": "Password123"},
        )
        assert r.status_code == 401

    blocked = client.post(
        "/api/auth/login",
        headers={"X-CSRF-Token": csrf},
        json={"email": "nobody@example.com", "password": "Password123"},
    )
    assert blocked.status_code == 429


def test_health_returns_200_even_when_optional_external_apis_fail(tmp_path: Path):
    settings = make_test_settings(tmp_path)
    app = create_app(settings=settings)
    diag_svc = app.extensions["cityshield"]["diagnostics_service"]
    diag_svc._probe_http = MagicMock(
        return_value={
            "status": "unavailable",
            "http_status": None,
            "latency_ms": 2500.0,
            "error": "Timed out after 2.5s",
        }
    )

    client = app.test_client()
    full_res = client.get("/api/health")
    assert full_res.status_code == 200
    body = full_res.get_json()
    assert body["status"] == "ok"
    assert body["backend"]["status"] == "reachable"
    assert body["database"]["status"] == "connected"
    assert body["services"]["weather"] == "unavailable"
    assert body["services"]["air_quality"] == "unavailable"
    assert body["services"]["ai_provider"] == "unconfigured"
    assert body["services"]["traffic"] == "unconfigured"

    quick_res = client.get("/api/health?quick=true")
    assert quick_res.status_code == 200
    q_body = quick_res.get_json()
    assert q_body["status"] == "ok"
    assert q_body["backend"]["status"] == "reachable"
    assert q_body["database"]["status"] == "connected"

