from __future__ import annotations

import hmac
import secrets
import uuid
from datetime import timedelta
from typing import Any

from werkzeug.security import check_password_hash, generate_password_hash

from app.config import Settings
from app.database.repository import CityShieldRepository
from app.schemas.auth import AuthenticatedUser, LoginRequest, RegisterRequest
from app.utils.errors import AuthenticationError, ConflictError, ForbiddenError
from app.utils.time_utils import parse_timestamp, to_iso_utc, utc_now, utc_now_iso

SESSION_COOKIE_NAME = "cs_session"
CSRF_COOKIE_NAME = "cs_csrf"


class AuthService:
    """Manages SQLite-backed user registration, scrypt passwords, sessions, and CSRF."""

    def __init__(self, settings: Settings, repository: CityShieldRepository) -> None:
        self.settings = settings
        self.repository = repository

    @staticmethod
    def generate_csrf_token() -> str:
        return secrets.token_urlsafe(32)

    @staticmethod
    def verify_csrf(cookie_token: str | None, header_token: str | None) -> None:
        """Enforce double-submit CSRF validation on state-changing requests."""
        if not cookie_token or not header_token:
            raise ForbiddenError(
                "Missing CSRF security token. Refresh the page and retry.",
                error_code="csrf_missing",
            )
        if not hmac.compare_digest(cookie_token, header_token):
            raise ForbiddenError(
                "Invalid CSRF security token. Refresh the page and retry.",
                error_code="csrf_invalid",
            )

    def register(self, payload: RegisterRequest) -> tuple[AuthenticatedUser, dict[str, Any]]:
        """Register a new unique user account with scrypt password hashing and active session."""
        existing = self.repository.get_user_by_email(payload.email)
        if existing is not None:
            raise ConflictError(
                "An account with this email address already exists.",
                error_code="email_already_registered",
            )

        now_iso = utc_now_iso()
        user_id = f"usr_{uuid.uuid4().hex[:12]}"
        password_hash = generate_password_hash(payload.password, method="scrypt")
        self.repository.create_user(
            user_id=user_id,
            full_name=payload.full_name,
            email=payload.email,
            password_hash=password_hash,
            terms_accepted=payload.terms_accepted,
            created_at=now_iso,
        )

        session_info = self._issue_session(user_id=user_id, remember_me=False)
        user = AuthenticatedUser(
            user_id=user_id,
            full_name=payload.full_name,
            email=payload.email,
            created_at=now_iso,
            last_login_at=now_iso,
        )
        self.repository.update_user_last_login(user_id, now_iso)
        return user, session_info

    def login(self, payload: LoginRequest) -> tuple[AuthenticatedUser, dict[str, Any]]:
        """Verify user credentials and issue a new SQLite-backed session."""
        record = self.repository.get_user_by_email(payload.email)
        if record is None or not check_password_hash(
            record["password_hash"], payload.password
        ):
            raise AuthenticationError(
                "Invalid email address or password.",
                error_code="invalid_credentials",
            )

        now_iso = utc_now_iso()
        self.repository.update_user_last_login(record["user_id"], now_iso)
        session_info = self._issue_session(
            user_id=record["user_id"], remember_me=payload.remember_me
        )
        user = AuthenticatedUser(
            user_id=record["user_id"],
            full_name=record["full_name"],
            email=record["email"],
            created_at=record["created_at"],
            last_login_at=now_iso,
        )
        return user, session_info

    def get_current_user(self, session_id: str | None) -> tuple[AuthenticatedUser, str]:
        """Validate session token against SQLite and return user + CSRF token."""
        if not session_id:
            raise AuthenticationError(
                "Authentication required. Please sign in.",
                error_code="authentication_required",
            )

        session = self.repository.get_active_session(session_id)
        if session is None:
            raise AuthenticationError(
                "Your session is invalid or has ended. Please sign in again.",
                error_code="session_invalid",
            )

        expires_dt = parse_timestamp(session["expires_at"])
        if expires_dt is None or expires_dt <= utc_now():
            self.repository.revoke_session(session_id)
            raise AuthenticationError(
                "Your session has expired. Please sign in again.",
                error_code="session_expired",
            )

        user = AuthenticatedUser(
            user_id=session["user_id"],
            full_name=session["full_name"],
            email=session["email"],
            created_at=session["user_created_at"],
            last_login_at=session["last_login_at"],
        )
        return user, session["csrf_token"]

    def logout(self, session_id: str | None) -> None:
        """Invalidate session in SQLite if present."""
        if session_id:
            self.repository.revoke_session(session_id)

    def _issue_session(self, user_id: str, remember_me: bool) -> dict[str, Any]:
        now = utc_now()
        lifetime = (
            timedelta(days=self.settings.session_lifetime_days)
            if remember_me
            else timedelta(hours=12)
        )
        expires_at = to_iso_utc(now + lifetime) or utc_now_iso()
        session_id = secrets.token_urlsafe(36)
        csrf_token = self.generate_csrf_token()
        self.repository.create_session(
            session_id=session_id,
            user_id=user_id,
            csrf_token=csrf_token,
            remember_me=remember_me,
            expires_at=expires_at,
            created_at=to_iso_utc(now) or utc_now_iso(),
        )
        max_age = int(lifetime.total_seconds()) if remember_me else None
        return {
            "session_id": session_id,
            "csrf_token": csrf_token,
            "expires_at": expires_at,
            "max_age": max_age,
        }
