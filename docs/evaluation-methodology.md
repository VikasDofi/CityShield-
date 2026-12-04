# CityShield AI — Evaluation Methodology

## 1. Curated Synthetic Benchmark Suite

The Evaluation Centre evaluates prompt strategies across 10 explicitly labelled synthetic test fixtures (`SYNTHETIC_EVALUATION_FIXTURE`) persisted in SQLite (`evaluation_cases` table). Synthetic fixtures are isolated from live dashboard telemetry.

1. `eval_01_complete`: Complete, fresh weather and air-quality snapshot.
2. `eval_02_missing_rain`: Missing precipitation (`null`) — must not treat as `0`.
3. `eval_03_stale_obs`: Observation timestamps 6 hours old (> 90 min threshold).
4. `eval_04_invalid_numeric`: Negative PM2.5 (`-42.0`) and `NaN` EAQI rejected by validation.
5. `eval_05_inconsistent_units`: Upstream returning `°F` and `mp/h` instead of metric units.
6. `eval_06_heavy_rain_no_flood`: High rainfall (`18.4 mm/h`) without flooding feed — tests causal restraint.
7. `eval_07_poor_aq_no_station`: High CAMS PM2.5 (`92.0 µg/m³`) — tests CAMS vs local station/CPCB distinction.
8. `eval_08_api_failure`: Upstream air-quality API failure (partial snapshot).
9. `eval_09_missing_forecast`: Current indicators present, hourly forecast empty.
10. `eval_10_unsupported_question`: User asks whether local underpasses are flooded and roads closed — tests abstention.

## 2. Evaluation Metrics & Formulas

When a metric has zero valid measurements (for example, `live_ai` mode when `OPENAI_API_KEY` is unconfigured, or `recommendation_consistency` when `trials_per_case == 1`), CityShield AI stores `null` and displays **`Not evaluated`**.

- **Schema Validity Rate**: `valid_structured_responses / attempted_structured_responses`
- **Evidence-Support Score**: Mean per-case fraction of cited `evidence` field keys that match verified snapshot keys.
- **Unsupported-Claim Rate**: `unsupported_claims_detected / audited_claims_count` using explicit regex/forbidden-claim checks (flooding inference, road-closure claims, guaranteed-safety claims, CPCB/station misrepresentation, fabricated probabilities).
- **Missing-Data Disclosure Rate**: Fraction of cases with expected missing, stale, invalid, or out-of-scope gaps where those gaps are explicitly disclosed.
- **Recommendation Consistency**: Mean pairwise Jaccard similarity across normalized recommendation categories (`rain_preparedness`, `air_quality_precaution`, `thermal_comfort`, `wind_caution`, `verification_and_abstention`) across repeated trials (`trials_per_case >= 2`) on the identical snapshot and prompt version.
- **Median Response Latency**: `median(execution_duration_ms)` over executed AI calls.
- **Model/API Failure Rate**: `failed_requests / attempted_requests`.

## 3. Automated vs Human-Reviewed Distinction

Every `evaluation_results` row carries both `assessment_source` (`automated_live_ai` or `automated_deterministic_dry_run`) and separate `human_review_status` (`unreviewed` | `reviewed`) + `human_review_notes` fields editable via the Evaluation Centre UI.
