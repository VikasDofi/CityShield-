from __future__ import annotations

from typing import Any, Literal, Union

from pydantic import BaseModel, Field

from app.schemas.environment import EnvironmentalSnapshot, LocationCandidate


PromptStrategy = Literal["basic", "structured", "evidence_grounded"]


class ConditionItem(BaseModel):
    """Condition entry inside validated structured AI output."""

    indicator: str
    value: Union[float, int, str, None] = None
    unit: str | None = None
    data_type: Literal[
        "observation",
        "modelled current condition",
        "forecast",
        "unavailable",
    ]
    timestamp: str | None = None
    source: str


class ConcernItem(BaseModel):
    """Identified environmental concern backed by supplied evidence fields."""

    title: str
    explanation: str
    evidence: list[str] = Field(default_factory=list)
    confidence: str


class RecommendationItem(BaseModel):
    """Actionable, proportionate recommendation tied to supporting evidence."""

    action: str
    reason: str
    priority: Literal["low", "medium", "high"]


class AnalysisDataQuality(BaseModel):
    """Data-quality report echoed inside structured AI output."""

    missing_fields: list[str] = Field(default_factory=list)
    stale_fields: list[str] = Field(default_factory=list)
    overall_status: Literal["valid", "partial", "unavailable"]


class StructuredAnalysisOutput(BaseModel):
    """Validated structured AI response schema matching Section 15."""

    location: str
    summary: str
    conditions: list[ConditionItem] = Field(default_factory=list)
    concerns: list[ConcernItem] = Field(default_factory=list)
    recommendations: list[RecommendationItem] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    data_quality: AnalysisDataQuality


class ChatTurn(BaseModel):
    """Previous conversation turn supplied to AI Environmental Analyst."""

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class AnalyzeRequest(BaseModel):
    """Request payload for POST /api/analyze."""

    location: LocationCandidate | None = None
    snapshot: EnvironmentalSnapshot | None = None
    activity: str = Field(default="general urban commute", min_length=1, max_length=200)
    forecast_window_hours: int = Field(default=12, ge=3, le=48)
    strategy: PromptStrategy = "evidence_grounded"
    question: str | None = Field(default=None, max_length=1000)
    conversation_history: list[ChatTurn] = Field(default_factory=list, max_length=12)


class EvidenceAudit(BaseModel):
    """Programmatic audit of evidence references and missing-data disclosure."""

    referenced_fields: list[str] = Field(default_factory=list)
    verified_fields: list[str] = Field(default_factory=list)
    unrecognized_fields: list[str] = Field(default_factory=list)
    missing_fields_expected: list[str] = Field(default_factory=list)
    missing_fields_disclosed: list[str] = Field(default_factory=list)
    missing_disclosure_complete: bool = True


class AnalyzeResponse(BaseModel):
    """Response payload for POST /api/analyze."""

    analysis_id: str
    snapshot_id: str
    snapshot_timestamp: str
    strategy: PromptStrategy
    prompt_version: str
    ai_executed: bool
    ai_provider: str
    model: str | None = None
    status: Literal[
        "completed",
        "provider_unconfigured",
        "ai_error_fallback",
        "validation_failed",
    ]
    message: str | None = None
    execution_duration_ms: int
    validation_passed: bool
    validation_errors: list[str] = Field(default_factory=list)
    repair_attempted: bool = False
    rendered_prompt: dict[str, str]
    raw_output: str | None = None
    structured_output: StructuredAnalysisOutput | None = None
    deterministic_fallback: StructuredAnalysisOutput | None = None
    evidence_audit: EvidenceAudit


class ComparisonRequest(BaseModel):
    """Request payload for POST /api/compare."""

    locations: list[LocationCandidate] = Field(min_length=2, max_length=3)
    activity: str = Field(default="outdoor commute", min_length=1, max_length=200)
    forecast_window_hours: int = Field(default=12, ge=3, le=48)
    include_ai: bool = False
    strategy: PromptStrategy = "evidence_grounded"


class ComparisonResponse(BaseModel):
    """Response payload for POST /api/compare."""

    comparison_id: str
    generated_at: str
    activity: str
    forecast_window_hours: int
    snapshots: list[EnvironmentalSnapshot]
    comparison_notes: list[str] = Field(default_factory=list)
    ai_comparison: dict[str, Any] | None = None
