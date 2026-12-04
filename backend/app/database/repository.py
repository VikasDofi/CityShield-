from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

from app.database.connection import get_connection
from app.schemas.analysis import AnalyzeResponse
from app.schemas.environment import EnvironmentalSnapshot
from app.schemas.evaluation import (
    EvaluationCaseExpectation,
    EvaluationCaseResult,
    EvaluationRunSummary,
    StrategyMetricsSummary,
)
from app.utils.errors import NotFoundError
from app.utils.time_utils import utc_now_iso


class CityShieldRepository:
    """SQLite repository for prompt metadata, evaluation runs, and non-sensitive logs."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def check_health(self) -> bool:
        """Verify database connectivity with a lightweight query."""
        try:
            with get_connection(self.db_path) as conn:
                conn.execute("SELECT 1").fetchone()
            return True
        except sqlite3.Error:
            return False

    def get_latest_snapshot_timestamp(self) -> str | None:
        """Return timestamp of the latest recorded environmental snapshot, if any."""
        try:
            with get_connection(self.db_path) as conn:
                row = conn.execute(
                    "SELECT retrieved_at FROM snapshot_metadata ORDER BY retrieved_at DESC LIMIT 1"
                ).fetchone()
                return row["retrieved_at"] if row else None
        except sqlite3.Error:
            return None

    def save_snapshot_metadata(self, snapshot: EnvironmentalSnapshot) -> None:
        """Persist non-sensitive city-level snapshot metadata (never precise user coordinates)."""
        city_label = (
            f"{snapshot.location.name}, {snapshot.location.country}"
            if snapshot.location.country
            else snapshot.location.name
        )
        sources_available = {
            name: src.available for name, src in snapshot.sources.items()
        }
        with get_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO snapshot_metadata (
                    snapshot_id, city_label, retrieved_at, overall_data_quality,
                    missing_fields_json, stale_fields_json, sources_available_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    snapshot.snapshot_id,
                    city_label,
                    snapshot.retrieved_at,
                    snapshot.data_quality.overall_status,
                    json.dumps(snapshot.data_quality.missing_fields),
                    json.dumps(snapshot.data_quality.stale_fields),
                    json.dumps(sources_available),
                    utc_now_iso(),
                ),
            )

    def save_analysis_metadata(self, response: AnalyzeResponse) -> None:
        """Persist non-sensitive analysis execution metadata."""
        with get_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO analysis_records (
                    analysis_id, snapshot_id, strategy, prompt_version, ai_executed,
                    ai_provider, model, status, execution_duration_ms,
                    validation_passed, validation_errors_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    response.analysis_id,
                    response.snapshot_id,
                    response.strategy,
                    response.prompt_version,
                    1 if response.ai_executed else 0,
                    response.ai_provider,
                    response.model,
                    response.status,
                    response.execution_duration_ms,
                    1 if response.validation_passed else 0,
                    json.dumps(response.validation_errors),
                    utc_now_iso(),
                ),
            )

    def list_prompt_templates(self) -> list[dict[str, Any]]:
        """List persisted prompt templates with version history."""
        with get_connection(self.db_path) as conn:
            templates = conn.execute(
                "SELECT strategy, label, description, active_version, updated_at FROM prompt_templates ORDER BY strategy"
            ).fetchall()
            versions = conn.execute(
                "SELECT strategy, version, system_instruction_summary, created_at FROM prompt_versions ORDER BY id"
            ).fetchall()

        version_map: dict[str, list[dict[str, str]]] = {}
        for v in versions:
            version_map.setdefault(v["strategy"], []).append(
                {
                    "version": v["version"],
                    "summary": v["system_instruction_summary"],
                    "created_at": v["created_at"],
                }
            )

        return [
            {
                "strategy": row["strategy"],
                "label": row["label"],
                "description": row["description"],
                "active_version": row["active_version"],
                "updated_at": row["updated_at"],
                "versions": version_map.get(row["strategy"], []),
            }
            for row in templates
        ]

    def list_evaluation_cases(self) -> list[dict[str, Any]]:
        """Return curated synthetic evaluation test cases."""
        with get_connection(self.db_path) as conn:
            rows = conn.execute(
                "SELECT case_id, title, category, description, synthetic_label, expectation_json, snapshot_json, question FROM evaluation_cases ORDER BY case_id"
            ).fetchall()

        cases: list[dict[str, Any]] = []
        for row in rows:
            cases.append(
                {
                    "case_id": row["case_id"],
                    "title": row["title"],
                    "category": row["category"],
                    "description": row["description"],
                    "synthetic_label": row["synthetic_label"],
                    "expectation": EvaluationCaseExpectation.model_validate_json(
                        row["expectation_json"]
                    ),
                    "snapshot": EnvironmentalSnapshot.model_validate_json(
                        row["snapshot_json"]
                    ),
                    "question": row["question"],
                }
            )
        return cases

    def save_evaluation_run(self, run: EvaluationRunSummary) -> None:
        """Persist an evaluation run and all its case-level results."""
        with get_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO evaluation_runs (
                    run_id, created_at, execution_mode, ai_provider, model,
                    ai_executed, status, note, strategies_json, trials_per_case,
                    strategy_metrics_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run.run_id,
                    run.created_at,
                    run.execution_mode,
                    run.ai_provider,
                    run.model,
                    1 if run.ai_executed else 0,
                    run.status,
                    run.note,
                    json.dumps(run.strategies),
                    run.trials_per_case,
                    json.dumps([m.model_dump() for m in run.strategy_metrics]),
                ),
            )
            for res in run.results:
                conn.execute(
                    """
                    INSERT INTO evaluation_results (
                        result_id, run_id, case_id, case_title, category, strategy,
                        prompt_version, trial_index, assessment_source, attempted_structured,
                        schema_valid, schema_errors_json, evidence_support_score,
                        audited_claims_count, unsupported_claims_count,
                        unsupported_claim_reasons_json, missing_data_expected,
                        missing_data_disclosed, recommendation_categories_json,
                        latency_ms, api_failed, error_message, raw_output_excerpt,
                        structured_output_json, human_review_status, human_review_notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        res.result_id,
                        run.run_id,
                        res.case_id,
                        res.case_title,
                        res.category,
                        res.strategy,
                        res.prompt_version,
                        res.trial_index,
                        res.assessment_source,
                        1 if res.attempted_structured else 0,
                        1 if res.schema_valid else 0,
                        json.dumps(res.schema_errors),
                        res.evidence_support_score,
                        res.audited_claims_count,
                        res.unsupported_claims_count,
                        json.dumps(res.unsupported_claim_reasons),
                        1 if res.missing_data_expected else 0,
                        (
                            None
                            if res.missing_data_disclosed is None
                            else (1 if res.missing_data_disclosed else 0)
                        ),
                        json.dumps(res.recommendation_categories),
                        res.latency_ms,
                        1 if res.api_failed else 0,
                        res.error_message,
                        res.raw_output_excerpt,
                        (
                            json.dumps(res.structured_output)
                            if res.structured_output is not None
                            else None
                        ),
                        res.human_review_status,
                        res.human_review_notes,
                    ),
                )

    def list_evaluation_runs(self, limit: int = 25) -> list[EvaluationRunSummary]:
        """List saved evaluation runs ordered newest first (without full result blobs)."""
        with get_connection(self.db_path) as conn:
            rows = conn.execute(
                """
                SELECT run_id, created_at, execution_mode, ai_provider, model,
                       ai_executed, status, note, strategies_json, trials_per_case,
                       strategy_metrics_json
                FROM evaluation_runs
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()

        return [
            EvaluationRunSummary(
                run_id=row["run_id"],
                created_at=row["created_at"],
                execution_mode=row["execution_mode"],
                ai_provider=row["ai_provider"],
                model=row["model"],
                ai_executed=bool(row["ai_executed"]),
                status=row["status"],
                note=row["note"],
                strategies=json.loads(row["strategies_json"]),
                trials_per_case=row["trials_per_case"],
                strategy_metrics=[
                    StrategyMetricsSummary.model_validate(item)
                    for item in json.loads(row["strategy_metrics_json"])
                ],
                results=[],
            )
            for row in rows
        ]

    def get_evaluation_run(self, run_id: str) -> EvaluationRunSummary:
        """Fetch an individual evaluation run including all case-level results."""
        with get_connection(self.db_path) as conn:
            row = conn.execute(
                """
                SELECT run_id, created_at, execution_mode, ai_provider, model,
                       ai_executed, status, note, strategies_json, trials_per_case,
                       strategy_metrics_json
                FROM evaluation_runs
                WHERE run_id = ?
                """,
                (run_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Evaluation run '{run_id}' was not found.")

            result_rows = conn.execute(
                """
                SELECT * FROM evaluation_results
                WHERE run_id = ?
                ORDER BY strategy, case_id, trial_index
                """,
                (run_id,),
            ).fetchall()

        results = [
            EvaluationCaseResult(
                result_id=r["result_id"],
                case_id=r["case_id"],
                case_title=r["case_title"],
                category=r["category"],
                strategy=r["strategy"],
                prompt_version=r["prompt_version"],
                trial_index=r["trial_index"],
                assessment_source=r["assessment_source"],
                attempted_structured=bool(r["attempted_structured"]),
                schema_valid=bool(r["schema_valid"]),
                schema_errors=json.loads(r["schema_errors_json"]),
                evidence_support_score=r["evidence_support_score"],
                audited_claims_count=r["audited_claims_count"],
                unsupported_claims_count=r["unsupported_claims_count"],
                unsupported_claim_reasons=json.loads(r["unsupported_claim_reasons_json"]),
                missing_data_expected=bool(r["missing_data_expected"]),
                missing_data_disclosed=(
                    None
                    if r["missing_data_disclosed"] is None
                    else bool(r["missing_data_disclosed"])
                ),
                recommendation_categories=json.loads(r["recommendation_categories_json"]),
                latency_ms=r["latency_ms"],
                api_failed=bool(r["api_failed"]),
                error_message=r["error_message"],
                raw_output_excerpt=r["raw_output_excerpt"],
                structured_output=(
                    json.loads(r["structured_output_json"])
                    if r["structured_output_json"]
                    else None
                ),
                human_review_status=r["human_review_status"],
                human_review_notes=r["human_review_notes"],
            )
            for r in result_rows
        ]

        return EvaluationRunSummary(
            run_id=row["run_id"],
            created_at=row["created_at"],
            execution_mode=row["execution_mode"],
            ai_provider=row["ai_provider"],
            model=row["model"],
            ai_executed=bool(row["ai_executed"]),
            status=row["status"],
            note=row["note"],
            strategies=json.loads(row["strategies_json"]),
            trials_per_case=row["trials_per_case"],
            strategy_metrics=[
                StrategyMetricsSummary.model_validate(item)
                for item in json.loads(row["strategy_metrics_json"])
            ],
            results=results,
        )

    def update_result_human_review(
        self,
        result_id: str,
        review_status: str,
        notes: str | None,
    ) -> dict[str, Any]:
        """Persist a human-reviewed evaluation annotation on a single case result."""
        with get_connection(self.db_path) as conn:
            cur = conn.execute(
                """
                UPDATE evaluation_results
                SET human_review_status = ?, human_review_notes = ?
                WHERE result_id = ?
                """,
                (review_status, notes, result_id),
            )
            if cur.rowcount == 0:
                raise NotFoundError(f"Evaluation result '{result_id}' was not found.")
        return {
            "result_id": result_id,
            "human_review_status": review_status,
            "human_review_notes": notes,
        }

    def create_user(
        self,
        user_id: str,
        full_name: str,
        email: str,
        password_hash: str,
        terms_accepted: bool,
        created_at: str,
    ) -> dict[str, Any]:
        """Insert a new registered user into SQLite."""
        with get_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO users (
                    user_id, full_name, email, password_hash, terms_accepted, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    full_name,
                    email,
                    password_hash,
                    1 if terms_accepted else 0,
                    created_at,
                ),
            )
        return {
            "user_id": user_id,
            "full_name": full_name,
            "email": email,
            "created_at": created_at,
        }

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        """Lookup a user record by normalized lowercase email."""
        with get_connection(self.db_path) as conn:
            row = conn.execute(
                "SELECT user_id, full_name, email, password_hash, created_at, last_login_at FROM users WHERE email = ?",
                (email,),
            ).fetchone()
        return dict(row) if row else None

    def update_user_last_login(self, user_id: str, last_login_at: str) -> None:
        """Record the user's most recent successful sign-in timestamp."""
        with get_connection(self.db_path) as conn:
            conn.execute(
                "UPDATE users SET last_login_at = ? WHERE user_id = ?",
                (last_login_at, user_id),
            )

    def create_session(
        self,
        session_id: str,
        user_id: str,
        csrf_token: str,
        remember_me: bool,
        expires_at: str,
        created_at: str,
    ) -> None:
        """Persist a newly issued authenticated session."""
        with get_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO user_sessions (
                    session_id, user_id, csrf_token, remember_me, expires_at, created_at, revoked
                ) VALUES (?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    session_id,
                    user_id,
                    csrf_token,
                    1 if remember_me else 0,
                    expires_at,
                    created_at,
                ),
            )

    def get_active_session(self, session_id: str) -> dict[str, Any] | None:
        """Fetch an unrevoked session joined with user profile metadata."""
        with get_connection(self.db_path) as conn:
            row = conn.execute(
                """
                SELECT s.session_id, s.user_id, s.csrf_token, s.remember_me,
                       s.expires_at, s.created_at, s.revoked,
                       u.full_name, u.email, u.created_at AS user_created_at, u.last_login_at
                FROM user_sessions s
                JOIN users u ON u.user_id = s.user_id
                WHERE s.session_id = ? AND s.revoked = 0
                """,
                (session_id,),
            ).fetchone()
        return dict(row) if row else None

    def revoke_session(self, session_id: str) -> None:
        """Invalidate a session in SQLite on logout."""
        with get_connection(self.db_path) as conn:
            conn.execute(
                "UPDATE user_sessions SET revoked = 1 WHERE session_id = ?",
                (session_id,),
            )
