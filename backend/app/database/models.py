from __future__ import annotations

SCHEMA_STATEMENTS: list[str] = [
    """
    CREATE TABLE IF NOT EXISTS prompt_templates (
        strategy TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        description TEXT NOT NULL,
        active_version TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS prompt_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        strategy TEXT NOT NULL,
        version TEXT NOT NULL,
        system_instruction_summary TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(strategy, version),
        FOREIGN KEY(strategy) REFERENCES prompt_templates(strategy) ON DELETE CASCADE
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS evaluation_cases (
        case_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        synthetic_label TEXT NOT NULL,
        expectation_json TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        question TEXT,
        created_at TEXT NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS evaluation_runs (
        run_id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        execution_mode TEXT NOT NULL,
        ai_provider TEXT NOT NULL,
        model TEXT,
        ai_executed INTEGER NOT NULL,
        status TEXT NOT NULL,
        note TEXT NOT NULL,
        strategies_json TEXT NOT NULL,
        trials_per_case INTEGER NOT NULL,
        strategy_metrics_json TEXT NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS evaluation_results (
        result_id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        case_id TEXT NOT NULL,
        case_title TEXT NOT NULL,
        category TEXT NOT NULL,
        strategy TEXT NOT NULL,
        prompt_version TEXT NOT NULL,
        trial_index INTEGER NOT NULL,
        assessment_source TEXT NOT NULL,
        attempted_structured INTEGER NOT NULL,
        schema_valid INTEGER NOT NULL,
        schema_errors_json TEXT NOT NULL,
        evidence_support_score REAL,
        audited_claims_count INTEGER NOT NULL,
        unsupported_claims_count INTEGER NOT NULL,
        unsupported_claim_reasons_json TEXT NOT NULL,
        missing_data_expected INTEGER NOT NULL,
        missing_data_disclosed INTEGER,
        recommendation_categories_json TEXT NOT NULL,
        latency_ms INTEGER,
        api_failed INTEGER NOT NULL,
        error_message TEXT,
        raw_output_excerpt TEXT,
        structured_output_json TEXT,
        human_review_status TEXT NOT NULL DEFAULT 'unreviewed',
        human_review_notes TEXT,
        FOREIGN KEY(run_id) REFERENCES evaluation_runs(run_id) ON DELETE CASCADE,
        FOREIGN KEY(case_id) REFERENCES evaluation_cases(case_id) ON DELETE CASCADE
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS analysis_records (
        analysis_id TEXT PRIMARY KEY,
        snapshot_id TEXT NOT NULL,
        strategy TEXT NOT NULL,
        prompt_version TEXT NOT NULL,
        ai_executed INTEGER NOT NULL,
        ai_provider TEXT NOT NULL,
        model TEXT,
        status TEXT NOT NULL,
        execution_duration_ms INTEGER NOT NULL,
        validation_passed INTEGER NOT NULL,
        validation_errors_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS snapshot_metadata (
        snapshot_id TEXT PRIMARY KEY,
        city_label TEXT NOT NULL,
        retrieved_at TEXT NOT NULL,
        overall_data_quality TEXT NOT NULL,
        missing_fields_json TEXT NOT NULL,
        stale_fields_json TEXT NOT NULL,
        sources_available_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        terms_accepted INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        last_login_at TEXT
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS user_sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        csrf_token TEXT NOT NULL,
        remember_me INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );
    """,
]
