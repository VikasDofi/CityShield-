from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.schemas.auth import LoginRequest, RegisterRequest
from app.services.auth_service import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME
from app.utils.errors import AppValidationError

auth_bp = Blueprint("auth", __name__)


def _set_session_cookies(response, settings, session_info: dict):
    response.set_cookie(
        SESSION_COOKIE_NAME,
        session_info["session_id"],
        max_age=session_info["max_age"],
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE_NAME,
        session_info["csrf_token"],
        max_age=session_info["max_age"],
        httponly=False,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    return response


@auth_bp.get("/api/auth/csrf")
def get_csrf_token():
    """Issue or return a double-submit CSRF token for browser state-changing requests."""
    container = current_app.extensions["cityshield"]
    settings = container["settings"]
    auth_service = container["auth_service"]

    existing = request.cookies.get(CSRF_COOKIE_NAME)
    token = existing or auth_service.generate_csrf_token()
    resp = jsonify({"csrf_token": token})
    if not existing:
        resp.set_cookie(
            CSRF_COOKIE_NAME,
            token,
            httponly=False,
            secure=settings.session_cookie_secure,
            samesite=settings.session_cookie_samesite,
            path="/",
        )
    return resp


@auth_bp.post("/api/auth/register")
def register_user():
    """Register a new account in SQLite and establish an HttpOnly session."""
    container = current_app.extensions["cityshield"]
    settings = container["settings"]
    auth_service = container["auth_service"]
    rate_limiter = container["auth_rate_limiter"]

    rate_limiter.check(request.remote_addr or "local")
    auth_service.verify_csrf(
        request.cookies.get(CSRF_COOKIE_NAME),
        request.headers.get("X-CSRF-Token"),
    )

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Registration body must be a JSON object.")

    req = RegisterRequest.model_validate(payload)
    user, session_info = auth_service.register(req)

    resp = jsonify(
        {
            "authenticated": True,
            "user": user.model_dump(),
            "csrf_token": session_info["csrf_token"],
            "email_verification_available": False,
            "notice": "Account created. Email verification delivery is not configured on this server; account is active locally.",
        }
    )
    resp.status_code = 201
    return _set_session_cookies(resp, settings, session_info)


@auth_bp.post("/api/auth/login")
def login_user():
    """Authenticate an existing account and set an HttpOnly session cookie."""
    container = current_app.extensions["cityshield"]
    settings = container["settings"]
    auth_service = container["auth_service"]
    rate_limiter = container["auth_rate_limiter"]

    rate_limiter.check(request.remote_addr or "local")
    auth_service.verify_csrf(
        request.cookies.get(CSRF_COOKIE_NAME),
        request.headers.get("X-CSRF-Token"),
    )

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise AppValidationError("Login body must be a JSON object.")

    req = LoginRequest.model_validate(payload)
    user, session_info = auth_service.login(req)

    resp = jsonify(
        {
            "authenticated": True,
            "user": user.model_dump(),
            "csrf_token": session_info["csrf_token"],
        }
    )
    return _set_session_cookies(resp, settings, session_info)


@auth_bp.post("/api/auth/logout")
def logout_user():
    """Invalidate the current session in SQLite and clear the session cookie."""
    container = current_app.extensions["cityshield"]
    settings = container["settings"]
    auth_service = container["auth_service"]

    auth_service.verify_csrf(
        request.cookies.get(CSRF_COOKIE_NAME),
        request.headers.get("X-CSRF-Token"),
    )

    session_id = request.cookies.get(SESSION_COOKIE_NAME)
    auth_service.logout(session_id)

    new_csrf = auth_service.generate_csrf_token()
    resp = jsonify({"authenticated": False, "csrf_token": new_csrf})
    resp.delete_cookie(SESSION_COOKIE_NAME, path="/")
    resp.set_cookie(
        CSRF_COOKIE_NAME,
        new_csrf,
        httponly=False,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    return resp


@auth_bp.get("/api/auth/me")
def get_current_session():
    """Return the currently authenticated user's profile from the HttpOnly session cookie."""
    container = current_app.extensions["cityshield"]
    settings = container["settings"]
    auth_service = container["auth_service"]

    session_id = request.cookies.get(SESSION_COOKIE_NAME)
    user, session_csrf = auth_service.get_current_user(session_id)

    resp = jsonify(
        {
            "authenticated": True,
            "user": user.model_dump(),
            "csrf_token": session_csrf,
        }
    )
    resp.set_cookie(
        CSRF_COOKIE_NAME,
        session_csrf,
        httponly=False,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    return resp
