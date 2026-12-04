# CityShield AI — System Architecture

## 1. Overview

CityShield AI is a full-stack environmental risk intelligence and prompt-engineering research platform structured with clean frontend/backend separation:

- **Frontend (`frontend/`)**: React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, React Router, Recharts, Leaflet / React Leaflet, Lucide icons, and official ReactBits motion components (`AnimatedContent`, `BlurText`, `CountUp`, `FadeContent`, `GlareHover`, `Magnet`).
- **Backend (`backend/`)**: Python 3.12, Flask, Pydantic v2, Requests, official OpenAI Python SDK (`openai`), SQLite persistence, and a pytest test suite.

## 2. Core Data Pipeline (Observe → Validate → Analyse → Recommend)

1. **Location Resolution (`GeocodingService`)**: Resolves search queries against Open-Meteo Geocoding API (`https://geocoding-api.open-meteo.com/v1/search`) into validated `LocationCandidate` descriptors. Bengaluru (`12.9716, 77.5946`, `Asia/Kolkata`) serves as the default city.
2. **Upstream Retrieval (`WeatherService`, `AirQualityService`)**: Retrieves current and 48-hour forecast series from Open-Meteo Forecast API and Copernicus CAMS Air Quality API with configurable request timeouts, bounded exponential-backoff retries, and a thread-safe TTL cache (`EnvironmentService`). Failed live refreshes preserve the last valid cached response instead of overwriting it.
3. **Validation & Freshness (`ValidationService`, `FreshnessService`)**:
   - Rejects `null`, `bool`, `NaN`, `Inf`, and physically impossible numbers (e.g., negative PM2.5 or humidity > 100%).
   - Never substitutes `0` for missing indicators.
   - Reads returned API units dynamically and flags unit mismatches.
   - Assesses timestamp age against `STALE_DATA_THRESHOLD_MINUTES` (default 90 minutes).
   - Evaluates documented deterministic threshold rules (rainfall rate, apparent heat, Beaufort wind, EEA AQI, WHO 2021 PM2.5 reference).
4. **Prompt Engineering & Structured Validation (`PromptService`, `AIProvider`)**:
   - Renders Strategy A (`basic`), Strategy B (`structured`), or Strategy C (`evidence_grounded`) over the validated snapshot.
   - Executes configurable server-side AI (`OpenAICompatibleProvider`) only when credentials exist; otherwise returns `provider_unconfigured` with a non-AI deterministic fallback.
   - Validates structured JSON against `StructuredAnalysisOutput` (Pydantic), performs at most one bounded repair retry if malformed, and runs programmatic `audit_evidence`.
5. **SQLite Persistence (`CityShieldRepository`)**: Stores prompt versions, synthetic evaluation cases, evaluation runs, case-level audit results, human review annotations, and non-sensitive execution/snapshot metadata. Precise user coordinates and personal activity histories are never persisted.

## 3. Directory Structure

```text
cityshield-ai/
├── frontend/
│   ├── public/
│   └── src/
│       ├── app/
│       ├── components/
│       │   ├── animations/
│       │   ├── charts/
│       │   ├── common/
│       │   ├── dashboard/
│       │   ├── forms/
│       │   ├── layout/
│       │   └── maps/
│       ├── features/
│       │   ├── analyst/
│       │   ├── comparison/
│       │   ├── dashboard/
│       │   ├── evaluation/
│       │   ├── landing/
│       │   ├── methodology/
│       │   └── prompt-lab/
│       ├── services/
│       ├── styles/
│       ├── test/
│       ├── types/
│       └── utils/
├── backend/
│   ├── app/
│   │   ├── database/
│   │   ├── prompts/
│   │   ├── routes/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── tests/
│   │   └── utils/
│   └── run.py
└── docs/
```
