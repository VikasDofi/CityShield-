from __future__ import annotations

from datetime import datetime, timedelta

from app.schemas.environment import MetricField
from app.utils.time_utils import age_minutes, parse_timestamp, utc_now


class FreshnessService:
    """Assesses timestamp validity and staleness for environmental fields."""

    def __init__(self, stale_threshold_minutes: int = 90) -> None:
        self.stale_threshold_minutes = stale_threshold_minutes

    def evaluate_fields(
        self,
        fields: dict[str, MetricField],
        now: datetime | None = None,
    ) -> tuple[list[str], str]:
        """Mark stale fields in-place and return (stale_field_keys, freshness_status)."""
        reference = now or utc_now()
        stale_fields: list[str] = []
        valid_timestamps = 0

        for key, field in fields.items():
            if field.status in {"missing", "invalid"} or field.value is None:
                continue
            parsed = parse_timestamp(field.timestamp)
            if parsed is None:
                continue
            valid_timestamps += 1
            # Flag timestamps older than threshold or unreasonably far in the future (>30 min)
            age_mins = age_minutes(field.timestamp, now=reference)
            if age_mins is None:
                continue
            if age_mins > self.stale_threshold_minutes or parsed > reference + timedelta(minutes=30):
                field.status = "stale"
                stale_fields.append(key)

        if stale_fields:
            return stale_fields, "stale"
        if valid_timestamps > 0:
            return [], "fresh"
        return [], "unknown"
