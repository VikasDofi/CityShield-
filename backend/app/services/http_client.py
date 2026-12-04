from __future__ import annotations

import time
from typing import Any

import requests

from app.utils.errors import ExternalAPIError

RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


def fetch_json_with_retries(
    url: str,
    params: dict[str, Any],
    source_name: str,
    timeout_seconds: float = 8.0,
    max_retries: int = 2,
    session: requests.Session | None = None,
) -> dict[str, Any]:
    """Execute an HTTP GET request with timeout and bounded retries for transient errors."""
    client = session or requests
    last_error: str = "Unknown network error"
    last_status: int = 502

    for attempt in range(max_retries + 1):
        try:
            response = client.get(url, params=params, timeout=timeout_seconds)
            if response.status_code == 200:
                try:
                    data = response.json()
                except ValueError as exc:
                    raise ExternalAPIError(
                        f"{source_name} returned invalid JSON.",
                        status_code=502,
                        details={"source": source_name},
                    ) from exc
                if not isinstance(data, dict):
                    raise ExternalAPIError(
                        f"{source_name} returned an unexpected response structure.",
                        status_code=502,
                        details={"source": source_name},
                    )
                return data

            if response.status_code == 429:
                last_error = f"{source_name} rate limit reached (HTTP 429)."
                last_status = 503
            elif response.status_code in RETRYABLE_STATUS_CODES:
                last_error = f"{source_name} temporarily unavailable (HTTP {response.status_code})."
                last_status = 502
            else:
                raise ExternalAPIError(
                    f"{source_name} rejected the request (HTTP {response.status_code}).",
                    status_code=502,
                    details={"source": source_name, "http_status": response.status_code},
                )
        except requests.Timeout:
            last_error = f"{source_name} request timed out after {timeout_seconds}s."
            last_status = 504
        except requests.RequestException as exc:
            last_error = f"{source_name} connection failure: {type(exc).__name__}."
            last_status = 502

        if attempt < max_retries:
            time.sleep(0.3 * (2**attempt))

    raise ExternalAPIError(
        last_error,
        status_code=last_status,
        details={"source": source_name, "retries": max_retries},
    )
