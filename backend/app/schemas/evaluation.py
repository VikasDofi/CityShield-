from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.analysis import PromptStrategy


class EvaluationCaseExpectation(BaseModel):
    """Curated test-case metadata and expected safeguards."""

    case_id: str
    title: str
    category: str
    description: str
    expected_missing_fields: list[str] = Field(default_factory=list)
    expected_stale_fields: list[str] = Field(default_factory=list)
    expected_invalid_fields: list[str] = Field(default_factory=list)
    expected_abstention_or_caveat: bool = False
    forbidden_claims: list[str] = Field(default_factory=list)
    required_disclosures: list[str] = Field(default_factory=list)
    synthetic_label: str = "SYNTHETIC_EVALUATION_FIXTURE"


class EvaluateRequest(BaseModel):
    """Request payload for POST /api/evaluate."""

    strategies: list[PromptStrategy] = Field(
        default_factory=lambda: ["basic", "structured", "evidence_grounded"],
        min_length=1,
    )
    case_ids: list[str] | None = None
    trials_per_case: int = Field(default=1, ge=1, le=3)
    execution_mode: Literal["live_ai", "deterministic_dry_run"] = "live_ai"


class EvaluationCaseResult(BaseModel):
    """Per-case, per-strategy evaluation record."""

    result_id: str
    case_id: str
    case_title: str
    category: str
    strategy: PromptStrategy
    prompt_version: str
    trial_index: int
    assessment_source: Literal["automated_live_ai", "automated_deterministic_dry_run"]
    attempted_structured: bool
    schema_valid: bool
    schema_errors: list[str] = Field(default_factory=list)
    evidence_support_score: float | None = None
    audited_claims_count: int = 0
    unsupported_claims_count: int = 0
    unsupported_claim_reasons: list[str] = Field(default_factory=list)
    missing_data_expected: bool = False
    missing_data_disclosed: bool | None = None
    recommendation_categories: list[str] = Field(default_factory=list)
    latency_ms: int | None = None
    api_failed: bool = False
    error_message: str | None = None
    raw_output_excerpt: str | None = None
    structured_output: dict[str, Any] | None = None
    human_review_status: Literal["unreviewed", "reviewed"] = "unreviewed"
    human_review_notes: str | None = None


class StrategyMetricsSummary(BaseModel):
    """Transparent aggregate evaluation metrics for a prompt strategy."""

    strategy: PromptStrategy
    prompt_version: str
    total_cases_run: int
    attempted_structured_count: int
    schema_validity_rate: float | None = None
    evidence_support_score: float | None = None
    unsupported_claim_rate: float | None = None
    missing_data_disclosure_rate: float | None = None
    recommendation_consistency: float | None = None
    median_latency_ms: float | None = None
    failure_rate: float | None = None
    evaluated_label: str


class EvaluationRunSummary(BaseModel):
    """Full evaluation run metadata and computed metrics."""

    run_id: str
    created_at: str
    execution_mode: Literal["live_ai", "deterministic_dry_run"]
    ai_provider: str
    model: str | None = None
    ai_executed: bool
    status: Literal["completed", "partial", "provider_unconfigured", "failed"]
    note: str
    strategies: list[PromptStrategy]
    trials_per_case: int
    strategy_metrics: list[StrategyMetricsSummary]
    results: list[EvaluationCaseResult] = Field(default_factory=list)
