from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def utc_now() -> datetime:
    """Return current timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    """Return current UTC timestamp formatted as ISO-8601 with Z suffix."""
    return utc_now().replace(microsecond=0).isoformat().replace("+00:00", "Z")


def to_iso_utc(dt: datetime | None) -> str | None:
    """Convert a datetime to a normalized UTC ISO-8601 string."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return (
        dt.astimezone(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def parse_timestamp(
    value: str | None,
    timezone_name: str | None = None,
    utc_offset_seconds: int | None = None,
) -> datetime | None:
    """Parse an ISO timestamp string into a UTC-aware datetime."""
    if not value or not isinstance(value, str):
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(cleaned)
    except ValueError:
        return None

    if parsed.tzinfo is None:
        tzinfo = None
        if timezone_name:
            try:
                tzinfo = ZoneInfo(timezone_name)
            except (ZoneInfoNotFoundError, ValueError):
                tzinfo = None
        if tzinfo is None and utc_offset_seconds is not None:
            tzinfo = timezone(timedelta(seconds=utc_offset_seconds))
        if tzinfo is None:
            tzinfo = timezone.utc
        parsed = parsed.replace(tzinfo=tzinfo)

    return parsed.astimezone(timezone.utc)


def age_minutes(timestamp_iso: str | None, now: datetime | None = None) -> float | None:
    """Calculate age in minutes from a timestamp ISO string to now."""
    parsed = parse_timestamp(timestamp_iso)
    if parsed is None:
        return None
    reference = now or utc_now()
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=timezone.utc)
    delta = reference.astimezone(timezone.utc) - parsed
    return round(delta.total_seconds() / 60.0, 2)
