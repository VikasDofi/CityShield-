from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.environment import LocationCandidate

AssistantIntent = Literal[
    "weather_current",
    "weather_forecast",
    "air_quality",
    "traffic",
    "building_location",
    "comparison",
    "recommendation",
    "educational",
    "data_sources",
    "app_help",
    "unsupported",
    "clarification",
]


class SelectedPointContext(BaseModel):
    """Clicked map location / 3D building / road inspector metadata."""

    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    label: str | None = None
    feature_type: str | None = None
    building_name: str | None = None
    building_type: str | None = None
    road_name: str | None = None
    road_class: str | None = None
    height_m: float | None = None
    levels: int | None = None
    part_type: str | None = None
    osm_id: str | None = None


class AssistantMessageTurn(BaseModel):
    """Single message inside conversation history."""

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2500)
    intent: AssistantIntent | None = None
    location_name: str | None = None


class AssistantSessionContext(BaseModel):
    """Short conversational state passed across turns for follow-up understanding."""

    last_intent: AssistantIntent | None = None
    last_location_name: str | None = None
    last_latitude: float | None = None
    last_longitude: float | None = None
    last_compared_locations: list[str] = Field(default_factory=list)
    previous_response_id: str | None = None


class AssistantChatRequest(BaseModel):
    """Request payload for CityShield Assistant conversational endpoint."""

    message: str = Field(min_length=1, max_length=1000)
    selected_location: LocationCandidate | None = None
    selected_point: SelectedPointContext | None = None
    conversation_history: list[AssistantMessageTurn] = Field(
        default_factory=list, max_length=16
    )
    session_context: AssistantSessionContext | None = None
    force_refresh: bool = False


class AssistantToolTrace(BaseModel):
    """Server-side tool invocation summary for transparency."""

    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    status: Literal["ok", "partial", "unavailable", "unconfigured"]
    summary: str
    source: str | None = None
    timestamp: str | None = None


class AssistantEvidenceItem(BaseModel):
    """Plain-language provenance bullet for 'Where did this information come from?'."""

    label: str
    value: str
    source: str
    data_type: str
    timestamp: str | None = None


class AssistantChatResponse(BaseModel):
    """Structured plain-language response returned by POST /api/assistant/chat."""

    intent: AssistantIntent
    answer: str
    why_it_matters: str | None = None
    recommended_actions: list[str] = Field(default_factory=list)
    limitations_notice: str | None = None
    follow_up_suggestions: list[str] = Field(default_factory=list)
    tools_used: list[AssistantToolTrace] = Field(default_factory=list)
    evidence: list[AssistantEvidenceItem] = Field(default_factory=list)
    resolved_location: str
    session_context: AssistantSessionContext
    ai_mode: Literal["openai_responses", "tool_grounded_direct"]
    ai_configured: bool
    ai_model: str | None = None
    ai_error: str | None = None
    generated_at: str
