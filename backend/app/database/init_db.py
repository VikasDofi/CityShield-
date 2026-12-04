from __future__ import annotations

import json
from pathlib import Path

from app.database.connection import get_connection
from app.database.models import SCHEMA_STATEMENTS
from app.services.evaluation_service import build_curated_evaluation_cases
from app.services.prompt_service import PROMPT_CATALOG
from app.utils.time_utils import utc_now_iso


def init_database(db_path: Path) -> None:
    """Create SQLite schema tables and seed reference prompt templates & evaluation cases."""
    now = utc_now_iso()
    cases = build_curated_evaluation_cases()

    with get_connection(db_path) as conn:
        for stmt in SCHEMA_STATEMENTS:
            conn.execute(stmt)

        for strategy, meta in PROMPT_CATALOG.items():
            conn.execute(
                """
                INSERT OR REPLACE INTO prompt_templates (
                    strategy, label, description, active_version, updated_at
                ) VALUES (?, ?, ?, ?, ?)
                """,
                (
                    strategy,
                    meta["label"],
                    meta["description"],
                    meta["version"],
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO prompt_versions (
                    strategy, version, system_instruction_summary, created_at
                ) VALUES (?, ?, ?, ?)
                """,
                (
                    strategy,
                    meta["version"],
                    meta["description"],
                    now,
                ),
            )

        for item in cases:
            exp = item["expectation"]
            snap = item["snapshot"]
            conn.execute(
                """
                INSERT OR REPLACE INTO evaluation_cases (
                    case_id, title, category, description, synthetic_label,
                    expectation_json, snapshot_json, question, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    exp.case_id,
                    exp.title,
                    exp.category,
                    exp.description,
                    exp.synthetic_label,
                    exp.model_dump_json(),
                    snap.model_dump_json(),
                    item["question"],
                    now,
                ),
            )


if __name__ == "__main__":
    from app.config import get_settings

    settings = get_settings()
    init_database(settings.database_path)
    print(json.dumps({"initialized": True, "database_path": str(settings.database_path)}))
