from __future__ import annotations

from typing import Any

from flask import Flask, jsonify
from pydantic import ValidationError as PydanticValidationError


class CityShieldError(Exception):
    """Base application exception mapped to structured JSON API error responses."""

    def __init__(
        self,
        message: str,
        status_code: int = 500,
        error_code: str = "internal_error",
        details: Any | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class AppValidationError(CityShieldError):
    """Raised when request parameters or payloads fail validation."""

    def __init__(self, message: str, details: Any | None = None) -> None:
        super().__init__(
            message=message,
            status_code=400,
            error_code="validation_error",
            details=details,
        )


class ExternalAPIError(CityShieldError):
    """Raised when an upstream external service fails or times out."""

    def __init__(
        self,
        message: str,
        status_code: int = 502,
        error_code: str = "external_api_error",
        details: Any | None = None,
    ) -> None:
        super().__init__(
            message=message,
            status_code=status_code,
            error_code=error_code,
            details=details,
        )


class NotFoundError(CityShieldError):
    """Raised when a requested record or resource cannot be found."""

    def __init__(self, message: str, details: Any | None = None) -> None:
        super().__init__(
            message=message,
            status_code=404,
            error_code="not_found",
            details=details,
        )


class AuthenticationError(CityShieldError):
    """Raised when authentication is required or credentials are invalid."""

    def __init__(self, message: str, error_code: str = "authentication_failed") -> None:
        super().__init__(
            message=message,
            status_code=401,
            error_code=error_code,
        )


class ForbiddenError(CityShieldError):
    """Raised when a CSRF token or permission check fails."""

    def __init__(self, message: str, error_code: str = "forbidden") -> None:
        super().__init__(
            message=message,
            status_code=403,
            error_code=error_code,
        )


class ConflictError(CityShieldError):
    """Raised when attempting to register a duplicate unique resource."""

    def __init__(self, message: str, error_code: str = "conflict") -> None:
        super().__init__(
            message=message,
            status_code=409,
            error_code=error_code,
        )


class RateLimitError(CityShieldError):
    """Raised when the caller exceeds configured request rate limits."""

    def __init__(self, message: str, retry_after_seconds: int) -> None:
        super().__init__(
            message=message,
            status_code=429,
            error_code="rate_limit_exceeded",
            details={"retry_after_seconds": retry_after_seconds},
        )


def register_error_handlers(app: Flask) -> None:
    """Attach safe JSON error handlers that never expose secrets or tracebacks."""

    @app.errorhandler(CityShieldError)
    def handle_cityshield_error(exc: CityShieldError):
        payload: dict[str, Any] = {
            "error": {
                "code": exc.error_code,
                "message": exc.message,
            }
        }
        if exc.details is not None:
            payload["error"]["details"] = exc.details
        response = jsonify(payload)
        response.status_code = exc.status_code
        if (
            exc.status_code == 429
            and isinstance(exc.details, dict)
            and "retry_after_seconds" in exc.details
        ):
            response.headers["Retry-After"] = str(exc.details["retry_after_seconds"])
        return response

    @app.errorhandler(PydanticValidationError)
    def handle_pydantic_error(exc: PydanticValidationError):
        return (
            jsonify(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Request payload failed schema validation.",
                        "details": [
                            {
                                "field": ".".join(str(part) for part in err["loc"]),
                                "message": err["msg"],
                            }
                            for err in exc.errors()
                        ],
                    }
                }
            ),
            400,
        )

    @app.errorhandler(404)
    def handle_not_found(_err):
        return (
            jsonify(
                {
                    "error": {
                        "code": "not_found",
                        "message": "The requested API endpoint does not exist.",
                    }
                }
            ),
            404,
        )

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        return (
            jsonify(
                {
                    "error": {
                        "code": "method_not_allowed",
                        "message": "HTTP method not allowed for this endpoint.",
                    }
                }
            ),
            405,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(exc: Exception):
        app.logger.exception("Unhandled server error: %s", type(exc).__name__)
        return (
            jsonify(
                {
                    "error": {
                        "code": "internal_server_error",
                        "message": "An unexpected internal error occurred.",
                    }
                }
            ),
            500,
        )
