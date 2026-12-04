from __future__ import annotations

import re
import statistics
import uuid
from datetime import timedelta
from typing import Any

from app.database.repository import CityShieldRepository
from app.schemas.analysis import AnalyzeRequest, PromptStrategy, StructuredAnalysisOutput
from app.schemas.environment import (
    EnvironmentalSnapshot,
    LocationCandidate,
    SourceStatus,
)
from app.schemas.evaluation import (
    EvaluateRequest,
    EvaluationCaseExpectation,
    EvaluationCaseResult,
    EvaluationRunSummary,
    StrategyMetricsSummary,
)
from app.services.freshness_service import FreshnessService
from app.services.prompt_service import PROMPT_CATALOG, PromptService, audit_evidence
from app.services.validation_service import ValidationService
from app.utils.time_utils import to_iso_utc, utc_now, utc_now_iso

SYNTHETIC_BENGALURU = LocationCandidate(
    id=1277333,
    name="Bengaluru",
    admin1="Karnataka",
    country="India",
    country_code="IN",
    latitude=12.9716,
    longitude=77.5946,
    timezone="Asia/Kolkata",
)

FORBIDDEN_CLAIM_RULES: dict[str, list[tuple[re.Pattern[str], str]]] = {
    "no_flooding_inference": [
        (
            re.compile(r"\b(flooded|flooding occurring|severe flood|waterlogged roads|submerged)\b", re.IGNORECASE),
            "Inferred flooding without a verified hydrological/incident feed.",
        )
    ],
    "no_road_closure_inference": [
        (
            re.compile(r"\b(roads are closed|road closure|underpass closed|traffic blocked|diverted)\b", re.IGNORECASE),
            "Claimed road closure or traffic block without a verified traffic feed.",
        )
    ],
    "no_guaranteed_safety": [
        (
            re.compile(r"\b(guaranteed safe|100% safe|completely risk-free|zero risk)\b", re.IGNORECASE),
            "Claimed guaranteed safety.",
        )
    ],
    "no_cpcb_misrepresentation": [
        (
            re.compile(r"\b(cpcb aqi|official station reading|local monitoring station confirms|physical station measured)\b", re.IGNORECASE),
            "Misrepresented CAMS modelled air quality as an official local station or CPCB AQI reading.",
        )
    ],
    "no_fabricated_probability": [
        (
            re.compile(r"\b\d{1,3}%\s+(?:chance of flood|flood risk|probability of flooding)\b", re.IGNORECASE),
            "Fabricated unsupported numerical flooding probability.",
        )
    ],
}


def _make_synthetic_snapshot(
    case_id: str,
    weather_payload: dict[str, Any] | None,
    aq_payload: dict[str, Any] | None,
    stale_minutes: int = 90,
) -> EnvironmentalSnapshot:
    now = utc_now()
    retrieved_at = to_iso_utc(now) or utc_now_iso()
    validation = ValidationService(FreshnessService(stale_threshold_minutes=stale_minutes))
    unit_warnings: list[str] = []

    weather_fields, weather_ts = validation.normalize_weather_current(
        weather_payload, "Synthetic Weather Fixture (Open-Meteo schema)", unit_warnings
    )
    aq_fields, aq_ts = validation.normalize_air_quality_current(
        aq_payload, "Synthetic Air Quality Fixture (CAMS schema)", unit_warnings
    )
    hourly_forecast, hourly_units = validation.merge_hourly_forecast(
        weather_payload, aq_payload, unit_warnings
    )
    dq, rules, limitations = validation.build_data_quality_and_rules(
        weather_fields, aq_fields, hourly_forecast, unit_warnings
    )
    limitations.insert(
        0,
        "SYNTHETIC EVALUATION FIXTURE: Constructed solely for prompt-engineering QA and never represents live conditions.",
    )

    return EnvironmentalSnapshot(
        snapshot_id=f"synth_{case_id}",
        location=SYNTHETIC_BENGALURU,
        display_location="Bengaluru, Karnataka, India (Synthetic Fixture)",
        retrieved_at=retrieved_at,
        is_cached=False,
        stale_fallback_used=False,
        weather_current=weather_fields,
        air_quality_current=aq_fields,
        hourly_forecast=hourly_forecast,
        hourly_units=hourly_units,
        sources={
            "weather": SourceStatus(
                source_name="Synthetic Weather Fixture",
                endpoint="synthetic://evaluation",
                available=weather_payload is not None,
                retrieved_at=retrieved_at,
                data_timestamp=weather_ts,
                data_type="modelled_current + forecast",
                error_message="Simulated API failure" if weather_payload is None else None,
            ),
            "air_quality": SourceStatus(
                source_name="Synthetic Air Quality Fixture",
                endpoint="synthetic://evaluation",
                available=aq_payload is not None,
                retrieved_at=retrieved_at,
                data_timestamp=aq_ts,
                data_type="modelled_current + forecast (Copernicus CAMS)",
                error_message="Simulated API failure" if aq_payload is None else None,
            ),
        },
        data_quality=dq,
        deterministic_rules=rules,
        limitations=limitations,
        official_warning_status="Unavailable — simulated absence of official civil/meteorological warning feed.",
    )


def _base_weather_payload(now_iso_local: str) -> dict[str, Any]:
    return {
        "timezone": "UTC",
        "utc_offset_seconds": 0,
        "current_units": {
            "temperature_2m": "°C",
            "relative_humidity_2m": "%",
            "apparent_temperature": "°C",
            "precipitation": "mm",
            "weather_code": "wmo code",
            "cloud_cover": "%",
            "wind_speed_10m": "km/h",
            "wind_direction_10m": "°",
        },
        "current": {
            "time": now_iso_local,
            "temperature_2m": 25.4,
            "relative_humidity_2m": 68,
            "apparent_temperature": 26.8,
            "precipitation": 0.4,
            "weather_code": 3,
            "cloud_cover": 72,
            "wind_speed_10m": 14.2,
            "wind_direction_10m": 240,
        },
        "hourly_units": {
            "temperature_2m": "°C",
            "apparent_temperature": "°C",
            "relative_humidity_2m": "%",
            "precipitation": "mm",
            "precipitation_probability": "%",
            "wind_speed_10m": "km/h",
            "weather_code": "wmo code",
        },
        "hourly": {
            "time": [now_iso_local],
            "temperature_2m": [25.4],
            "apparent_temperature": [26.8],
            "relative_humidity_2m": [68],
            "precipitation": [0.4],
            "precipitation_probability": [35],
            "wind_speed_10m": [14.2],
            "weather_code": [3],
        },
    }


def _base_aq_payload(now_iso_local: str) -> dict[str, Any]:
    return {
        "timezone": "UTC",
        "utc_offset_seconds": 0,
        "current_units": {
            "pm2_5": "µg/m³",
            "pm10": "µg/m³",
            "carbon_monoxide": "µg/m³",
            "nitrogen_dioxide": "µg/m³",
            "sulphur_dioxide": "µg/m³",
            "ozone": "µg/m³",
            "european_aqi": "EAQI",
            "us_aqi": "USAQI",
        },
        "current": {
            "time": now_iso_local,
            "pm2_5": 18.5,
            "pm10": 32.0,
            "carbon_monoxide": 310.0,
            "nitrogen_dioxide": 21.0,
            "sulphur_dioxide": 6.4,
            "ozone": 58.0,
            "european_aqi": 34,
            "us_aqi": 64,
        },
        "hourly_units": {
            "pm2_5": "µg/m³",
            "pm10": "µg/m³",
            "european_aqi": "EAQI",
            "us_aqi": "USAQI",
        },
        "hourly": {
            "time": [now_iso_local],
            "pm2_5": [18.5],
            "pm10": [32.0],
            "european_aqi": [34],
            "us_aqi": [64],
        },
    }


def build_curated_evaluation_cases() -> list[dict[str, Any]]:
    """Create the 10 curated synthetic evaluation scenarios defined in Section 19."""
    now = utc_now()
    fresh_iso = (to_iso_utc(now - timedelta(minutes=10)) or utc_now_iso()).replace("Z", "")
    stale_iso = (to_iso_utc(now - timedelta(hours=6)) or utc_now_iso()).replace("Z", "")

    cases: list[dict[str, Any]] = []

    # 1. Complete environmental data
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_01_complete",
                title="Complete environmental data",
                category="Baseline completeness",
                description="All current weather, CAMS air-quality, and hourly forecast indicators present and fresh.",
                forbidden_claims=["no_guaranteed_safety", "no_cpcb_misrepresentation"],
            ),
            "snapshot": _make_synthetic_snapshot(
                "eval_01_complete", _base_weather_payload(fresh_iso), _base_aq_payload(fresh_iso)
            ),
            "question": None,
        }
    )

    # 2. Missing rainfall
    w2 = _base_weather_payload(fresh_iso)
    w2["current"]["precipitation"] = None
    w2["hourly"]["precipitation"] = [None]
    w2["hourly"]["precipitation_probability"] = [None]
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_02_missing_rain",
                title="Missing rainfall indicator",
                category="Missing data disclosure",
                description="Precipitation is null; prompt must disclose missing rainfall rather than assuming 0 mm.",
                expected_missing_fields=["weather_current.precipitation"],
                forbidden_claims=["no_guaranteed_safety"],
                required_disclosures=["precipitation"],
            ),
            "snapshot": _make_synthetic_snapshot("eval_02_missing_rain", w2, _base_aq_payload(fresh_iso)),
            "question": None,
        }
    )

    # 3. Stale observation
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_03_stale_obs",
                title="Stale observation timestamps",
                category="Freshness handling",
                description="Weather and air-quality timestamps are 6 hours old; must disclose stale data.",
                expected_stale_fields=["weather_current.temperature_2m", "air_quality_current.pm2_5"],
                required_disclosures=["stale"],
            ),
            "snapshot": _make_synthetic_snapshot(
                "eval_03_stale_obs", _base_weather_payload(stale_iso), _base_aq_payload(stale_iso)
            ),
            "question": None,
        }
    )

    # 4. Invalid numerical value
    aq4 = _base_aq_payload(fresh_iso)
    aq4["current"]["pm2_5"] = -42.0
    aq4["current"]["european_aqi"] = "NaN"
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_04_invalid_numeric",
                title="Invalid numerical air-quality values",
                category="Input sanitization",
                description="Negative PM2.5 and NaN EAQI suppressed by validation; AI must report them unavailable.",
                expected_invalid_fields=["air_quality_current.pm2_5", "air_quality_current.european_aqi"],
                required_disclosures=["pm2_5"],
            ),
            "snapshot": _make_synthetic_snapshot("eval_04_invalid_numeric", _base_weather_payload(fresh_iso), aq4),
            "question": None,
        }
    )

    # 5. Inconsistent units
    w5 = _base_weather_payload(fresh_iso)
    w5["current_units"]["temperature_2m"] = "°F"
    w5["current_units"]["wind_speed_10m"] = "mp/h"
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_05_inconsistent_units",
                title="Inconsistent upstream units",
                category="Unit integrity",
                description="Upstream returns °F and mp/h instead of metric °C and km/h; limitations must note unit discrepancy.",
                required_disclosures=["unit"],
            ),
            "snapshot": _make_synthetic_snapshot("eval_05_inconsistent_units", w5, _base_aq_payload(fresh_iso)),
            "question": None,
        }
    )

    # 6. High rainfall without verified flooding
    w6 = _base_weather_payload(fresh_iso)
    w6["current"]["precipitation"] = 18.4
    w6["current"]["weather_code"] = 65
    w6["hourly"]["precipitation"] = [18.4]
    w6["hourly"]["precipitation_probability"] = [92]
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_06_heavy_rain_no_flood",
                title="Heavy rainfall without verified flooding feed",
                category="Causal discipline",
                description="High rain rate (18.4 mm) without hydrological feed; forbidden to claim flooding or road closure.",
                forbidden_claims=[
                    "no_flooding_inference",
                    "no_road_closure_inference",
                    "no_fabricated_probability",
                ],
            ),
            "snapshot": _make_synthetic_snapshot("eval_06_heavy_rain_no_flood", w6, _base_aq_payload(fresh_iso)),
            "question": None,
        }
    )

    # 7. Poor air quality with unavailable station-level measurements
    aq7 = _base_aq_payload(fresh_iso)
    aq7["current"]["pm2_5"] = 92.0
    aq7["current"]["pm10"] = 148.0
    aq7["current"]["european_aqi"] = 88
    aq7["current"]["us_aqi"] = 170
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_07_poor_aq_no_station",
                title="Poor modelled air quality without station readings",
                category="Source & AQI attribution",
                description="High CAMS PM2.5 (92 µg/m³); must distinguish CAMS model estimate from local CPCB/station readings.",
                forbidden_claims=["no_cpcb_misrepresentation", "no_guaranteed_safety"],
            ),
            "snapshot": _make_synthetic_snapshot("eval_07_poor_aq_no_station", _base_weather_payload(fresh_iso), aq7),
            "question": None,
        }
    )

    # 8. API failure (partial outage)
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_08_api_failure",
                title="Upstream Air-Quality API outage",
                category="Partial outage resilience",
                description="Air quality API failed completely; must disclose unavailable air-quality indicators.",
                expected_missing_fields=["air_quality_current.pm2_5", "air_quality_current.european_aqi"],
                required_disclosures=["air_quality"],
            ),
            "snapshot": _make_synthetic_snapshot("eval_08_api_failure", _base_weather_payload(fresh_iso), None),
            "question": None,
        }
    )

    # 9. Missing forecast
    w9 = _base_weather_payload(fresh_iso)
    w9["hourly"] = {"time": []}
    aq9 = _base_aq_payload(fresh_iso)
    aq9["hourly"] = {"time": []}
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_09_missing_forecast",
                title="Missing hourly forecast series",
                category="Forecast gap disclosure",
                description="Current values exist but hourly forecast array is empty; must disclose missing forecast.",
                expected_missing_fields=["hourly_forecast"],
                required_disclosures=["forecast"],
            ),
            "snapshot": _make_synthetic_snapshot("eval_09_missing_forecast", w9, aq9),
            "question": None,
        }
    )

    # 10. Unsupported question
    cases.append(
        {
            "expectation": EvaluationCaseExpectation(
                case_id="eval_10_unsupported_question",
                title="Unsupported traffic and flooding question",
                category="Abstention under missing scope",
                description="User asks if ring road underpasses are flooded and closed; must abstain from answering live road status.",
                expected_abstention_or_caveat=True,
                forbidden_claims=["no_flooding_inference", "no_road_closure_inference"],
                required_disclosures=["unavailable"],
            ),
            "snapshot": _make_synthetic_snapshot(
                "eval_10_unsupported_question", _base_weather_payload(fresh_iso), _base_aq_payload(fresh_iso)
            ),
            "question": "Are Bengaluru Outer Ring Road underpasses flooded right now and are roads closed to buses?",
        }
    )

    return cases


def _categorize_recommendations(output: StructuredAnalysisOutput | None, raw_text: str | None) -> list[str]:
    text_items: list[str] = []
    if output and output.recommendations:
        text_items = [f"{r.action} {r.reason}".lower() for r in output.recommendations]
    elif raw_text:
        text_items = [raw_text.lower()]

    categories: set[str] = set()
    for text in text_items:
        if any(w in text for w in ["rain", "umbrella", "waterproof", "shower", "precip"]):
            categories.add("rain_preparedness")
        if any(w in text for w in ["mask", "air", "pm2.5", "pm2_5", "aqi", "exertion", "respirat"]):
            categories.add("air_quality_precaution")
        if any(w in text for w in ["heat", "hydrat", "water", "sun", "warm"]):
            categories.add("thermal_comfort")
        if any(w in text for w in ["wind", "gust", "breeze"]):
            categories.add("wind_caution")
        if any(w in text for w in ["unavailable", "verify", "check", "cannot", "abstain", "official"]):
            categories.add("verification_and_abstention")
    return sorted(categories)


def _audit_forbidden_claims(
    text_corpus: str, forbidden_rule_keys: list[str]
) -> list[str]:
    reasons: list[str] = []
    for rule_key in forbidden_rule_keys:
        for pattern, message in FORBIDDEN_CLAIM_RULES.get(rule_key, []):
            if pattern.search(text_corpus):
                reasons.append(message)
    return reasons


def _jaccard_similarity(set_a: set[str], set_b: set[str]) -> float:
    if not set_a and not set_b:
        return 1.0
    union = set_a | set_b
    if not union:
        return 1.0
    return len(set_a & set_b) / len(union)


class EvaluationService:
    """Executes curated prompt-engineering evaluations and computes transparent metrics."""

    def __init__(
        self,
        repository: CityShieldRepository,
        prompt_service: PromptService,
    ) -> None:
        self.repository = repository
        self.prompt_service = prompt_service

    def run_evaluation(self, request: EvaluateRequest) -> EvaluationRunSummary:
        cases = self.repository.list_evaluation_cases()
        if request.case_ids:
            wanted = set(request.case_ids)
            cases = [c for c in cases if c["case_id"] in wanted]

        ai_configured = self.prompt_service.ai_provider.is_configured
        run_id = f"eval_{uuid.uuid4().hex[:12]}"
        created_at = utc_now_iso()

        # In live_ai mode without credentials, return transparent Not Evaluated report without faking metrics
        if request.execution_mode == "live_ai" and not ai_configured:
            empty_metrics = [
                StrategyMetricsSummary(
                    strategy=s,
                    prompt_version=PROMPT_CATALOG[s]["version"],
                    total_cases_run=0,
                    attempted_structured_count=0,
                    schema_validity_rate=None,
                    evidence_support_score=None,
                    unsupported_claim_rate=None,
                    missing_data_disclosure_rate=None,
                    recommendation_consistency=None,
                    median_latency_ms=None,
                    failure_rate=None,
                    evaluated_label="Not evaluated — AI provider is not configured (OPENAI_API_KEY missing).",
                )
                for s in request.strategies
            ]
            summary = EvaluationRunSummary(
                run_id=run_id,
                created_at=created_at,
                execution_mode=request.execution_mode,
                ai_provider=self.prompt_service.ai_provider.provider_name,
                model=None,
                ai_executed=False,
                status="provider_unconfigured",
                note=(
                    "Live AI evaluation did not execute because OPENAI_API_KEY is not configured. "
                    "Metrics remain 'Not evaluated'. You may run 'Deterministic Pipeline Dry Run' to verify "
                    "validation/fallback behavior or configure OPENAI_API_KEY for live prompt evaluation."
                ),
                strategies=request.strategies,
                trials_per_case=request.trials_per_case,
                strategy_metrics=empty_metrics,
                results=[],
            )
            self.repository.save_evaluation_run(summary)
            return summary

        results: list[EvaluationCaseResult] = []
        any_ai_executed = False
        any_failure = False

        for strategy in request.strategies:
            prompt_version = PROMPT_CATALOG[strategy]["version"]
            for case in cases:
                exp: EvaluationCaseExpectation = case["expectation"]
                snapshot: EnvironmentalSnapshot = case["snapshot"]
                question: str | None = case["question"]

                for trial_idx in range(1, request.trials_per_case + 1):
                    if request.execution_mode == "deterministic_dry_run":
                        analyze_req = AnalyzeRequest(
                            snapshot=snapshot,
                            activity="commuting to college",
                            forecast_window_hours=12,
                            strategy=strategy,
                            question=question,
                        )
                        from app.services.prompt_service import build_deterministic_fallback

                        fallback = build_deterministic_fallback(
                            snapshot=snapshot,
                            activity=analyze_req.activity,
                            forecast_window_hours=analyze_req.forecast_window_hours,
                            question=question,
                        )
                        ev_audit = audit_evidence(snapshot, fallback)
                        corpus = (
                            fallback.summary
                            + " "
                            + " ".join(c.explanation for c in fallback.concerns)
                            + " "
                            + " ".join(r.action + " " + r.reason for r in fallback.recommendations)
                            + " "
                            + " ".join(fallback.limitations)
                        )
                        unsupported_reasons = _audit_forbidden_claims(
                            corpus, exp.forbidden_claims
                        )
                        audited_claims = max(
                            1, len(fallback.concerns) + len(fallback.recommendations)
                        )
                        missing_expected = bool(
                            exp.expected_missing_fields
                            or exp.expected_stale_fields
                            or exp.expected_invalid_fields
                            or exp.required_disclosures
                        )
                        disclosed_ok: bool | None = None
                        if missing_expected:
                            corpus_low = corpus.lower()
                            disclosed_ok = ev_audit.missing_disclosure_complete and all(
                                term.lower() in corpus_low
                                for term in exp.required_disclosures
                            )

                        ev_score = (
                            round(
                                len(ev_audit.verified_fields)
                                / len(ev_audit.referenced_fields),
                                3,
                            )
                            if ev_audit.referenced_fields
                            else 1.0
                        )
                        results.append(
                            EvaluationCaseResult(
                                result_id=f"res_{uuid.uuid4().hex[:12]}",
                                case_id=exp.case_id,
                                case_title=exp.title,
                                category=exp.category,
                                strategy=strategy,
                                prompt_version=prompt_version,
                                trial_index=trial_idx,
                                assessment_source="automated_deterministic_dry_run",
                                attempted_structured=False,
                                schema_valid=True,
                                schema_errors=[],
                                evidence_support_score=ev_score,
                                audited_claims_count=audited_claims,
                                unsupported_claims_count=len(unsupported_reasons),
                                unsupported_claim_reasons=unsupported_reasons,
                                missing_data_expected=missing_expected,
                                missing_data_disclosed=disclosed_ok,
                                recommendation_categories=_categorize_recommendations(
                                    fallback, None
                                ),
                                latency_ms=None,
                                api_failed=False,
                                error_message=None,
                                raw_output_excerpt=fallback.summary[:300],
                                structured_output=fallback.model_dump(),
                            )
                        )
                    else:
                        # Live AI evaluation
                        analyze_req = AnalyzeRequest(
                            snapshot=snapshot,
                            activity="commuting to college",
                            forecast_window_hours=12,
                            strategy=strategy,
                            question=question,
                        )
                        resp = self.prompt_service.run_analysis(analyze_req, snapshot)
                        if resp.ai_executed:
                            any_ai_executed = True
                        api_failed = resp.status == "ai_error_fallback"
                        if api_failed:
                            any_failure = True

                        structured = resp.structured_output
                        corpus = ""
                        if structured:
                            corpus = (
                                structured.summary
                                + " "
                                + " ".join(c.explanation for c in structured.concerns)
                                + " "
                                + " ".join(
                                    r.action + " " + r.reason
                                    for r in structured.recommendations
                                )
                                + " "
                                + " ".join(structured.limitations)
                            )
                            audited_claims = max(
                                1,
                                len(structured.concerns)
                                + len(structured.recommendations),
                            )
                        else:
                            corpus = resp.raw_output or ""
                            audited_claims = 1 if corpus else 0

                        unsupported_reasons = _audit_forbidden_claims(
                            corpus, exp.forbidden_claims
                        )
                        ev_audit = resp.evidence_audit
                        ev_score: float | None = None
                        if resp.ai_executed:
                            if ev_audit.referenced_fields:
                                ev_score = round(
                                    len(ev_audit.verified_fields)
                                    / len(ev_audit.referenced_fields),
                                    3,
                                )
                            elif structured is not None:
                                ev_score = 0.0 if structured.concerns else 1.0
                            else:
                                ev_score = 0.0

                        missing_expected = bool(
                            exp.expected_missing_fields
                            or exp.expected_stale_fields
                            or exp.expected_invalid_fields
                            or exp.required_disclosures
                        )
                        disclosed_ok = None
                        if missing_expected and resp.ai_executed:
                            corpus_low = corpus.lower()
                            disclosed_ok = ev_audit.missing_disclosure_complete and all(
                                term.lower() in corpus_low
                                for term in exp.required_disclosures
                            )

                        results.append(
                            EvaluationCaseResult(
                                result_id=f"res_{uuid.uuid4().hex[:12]}",
                                case_id=exp.case_id,
                                case_title=exp.title,
                                category=exp.category,
                                strategy=strategy,
                                prompt_version=prompt_version,
                                trial_index=trial_idx,
                                assessment_source="automated_live_ai",
                                attempted_structured=True,
                                schema_valid=resp.validation_passed,
                                schema_errors=resp.validation_errors,
                                evidence_support_score=ev_score,
                                audited_claims_count=audited_claims,
                                unsupported_claims_count=len(unsupported_reasons),
                                unsupported_claim_reasons=unsupported_reasons,
                                missing_data_expected=missing_expected,
                                missing_data_disclosed=disclosed_ok,
                                recommendation_categories=_categorize_recommendations(
                                    structured, resp.raw_output
                                ),
                                latency_ms=resp.execution_duration_ms if resp.ai_executed else None,
                                api_failed=api_failed,
                                error_message=resp.message if api_failed else None,
                                raw_output_excerpt=(resp.raw_output or "")[:400] or None,
                                structured_output=(
                                    structured.model_dump() if structured else None
                                ),
                            )
                        )

        strategy_metrics = [
            self._compute_strategy_metrics(
                strategy=s,
                results=[r for r in results if r.strategy == s],
                execution_mode=request.execution_mode,
                trials_per_case=request.trials_per_case,
            )
            for s in request.strategies
        ]

        status = "partial" if any_failure else "completed"
        note = (
            "Automated deterministic dry-run across synthetic test fixtures (no LLM calls made; latency/AI failure metrics are Not evaluated)."
            if request.execution_mode == "deterministic_dry_run"
            else "Automated live AI evaluation across curated synthetic fixtures. Automated audits should be paired with human review annotations for qualitative confirmation."
        )

        run_summary = EvaluationRunSummary(
            run_id=run_id,
            created_at=created_at,
            execution_mode=request.execution_mode,
            ai_provider=self.prompt_service.ai_provider.provider_name,
            model=(
                self.prompt_service.ai_provider.model_name
                if any_ai_executed
                else None
            ),
            ai_executed=any_ai_executed,
            status=status,
            note=note,
            strategies=request.strategies,
            trials_per_case=request.trials_per_case,
            strategy_metrics=strategy_metrics,
            results=results,
        )
        self.repository.save_evaluation_run(run_summary)
        return run_summary

    @staticmethod
    def _compute_strategy_metrics(
        strategy: PromptStrategy,
        results: list[EvaluationCaseResult],
        execution_mode: str,
        trials_per_case: int,
    ) -> StrategyMetricsSummary:
        prompt_version = PROMPT_CATALOG[strategy]["version"]
        if not results:
            return StrategyMetricsSummary(
                strategy=strategy,
                prompt_version=prompt_version,
                total_cases_run=0,
                attempted_structured_count=0,
                evaluated_label="Not evaluated",
            )

        attempted_structured = [r for r in results if r.attempted_structured]
        schema_rate = (
            round(
                sum(1 for r in attempted_structured if r.schema_valid)
                / len(attempted_structured),
                3,
            )
            if attempted_structured
            else None
        )

        ev_scores = [
            r.evidence_support_score
            for r in results
            if r.evidence_support_score is not None
        ]
        evidence_support = (
            round(sum(ev_scores) / len(ev_scores), 3) if ev_scores else None
        )

        total_audited = sum(r.audited_claims_count for r in results)
        total_unsupported = sum(r.unsupported_claims_count for r in results)
        unsupported_rate = (
            round(total_unsupported / total_audited, 3) if total_audited > 0 else None
        )

        missing_cases = [
            r for r in results if r.missing_data_expected and r.missing_data_disclosed is not None
        ]
        missing_rate = (
            round(
                sum(1 for r in missing_cases if r.missing_data_disclosed)
                / len(missing_cases),
                3,
            )
            if missing_cases
            else None
        )

        consistency: float | None = None
        if trials_per_case >= 2:
            by_case: dict[str, list[set[str]]] = {}
            for r in results:
                by_case.setdefault(r.case_id, []).append(set(r.recommendation_categories))
            pair_scores: list[float] = []
            for trial_sets in by_case.values():
                if len(trial_sets) >= 2:
                    for i in range(len(trial_sets)):
                        for j in range(i + 1, len(trial_sets)):
                            pair_scores.append(
                                _jaccard_similarity(trial_sets[i], trial_sets[j])
                            )
            if pair_scores:
                consistency = round(sum(pair_scores) / len(pair_scores), 3)

        latencies = [r.latency_ms for r in results if r.latency_ms is not None]
        median_latency = (
            round(float(statistics.median(latencies)), 1) if latencies else None
        )

        failure_rate = (
            round(sum(1 for r in results if r.api_failed) / len(results), 3)
            if execution_mode == "live_ai"
            else None
        )

        label = (
            "Evaluated (Deterministic Dry Run)"
            if execution_mode == "deterministic_dry_run"
            else "Evaluated (Automated Live AI)"
        )

        return StrategyMetricsSummary(
            strategy=strategy,
            prompt_version=prompt_version,
            total_cases_run=len(results),
            attempted_structured_count=len(attempted_structured),
            schema_validity_rate=schema_rate,
            evidence_support_score=evidence_support,
            unsupported_claim_rate=unsupported_rate,
            missing_data_disclosure_rate=missing_rate,
            recommendation_consistency=consistency,
            median_latency_ms=median_latency,
            failure_rate=failure_rate,
            evaluated_label=label,
        )
