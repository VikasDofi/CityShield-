# CityShield AI

**Real-Time Urban Environmental Risk Intelligence and Decision Support System Using Prompt Engineering.**

CityShield AI retrieves live weather, hourly forecasts, and model-derived air-quality data for urban locations (defaulting to **Bengaluru, Karnataka, India**), validates completeness, units, and freshness without inventing missing values, and pairs deterministic rules with three versioned prompt-engineering strategies (`basic`, `structured`, and `evidence_grounded`).

---

## Project Structure

```text
cityshield-ai/
├── backend/                  # Python Flask API, Open-Meteo clients, AI provider, SQLite, pytest
│   ├── app/
│   │   ├── database/         # SQLite schema, connection helper, repository, init_db
│   │   ├── prompts/          # Versioned Strategy A, B, and C templates
│   │   ├── routes/           # Health, locations, environment, analysis, comparison, prompts, evaluation
│   │   ├── schemas/          # Pydantic v2 input/output contracts
│   │   ├── services/         # Geocoding, weather, AQ, validation, freshness, AI, prompt, evaluation
│   │   ├── tests/            # Pytest unit & integration tests
│   │   └── utils/            # Error handling, secret-redacting logging, UTC time utils, rate limiter
│   ├── .env.example
│   ├── requirements.txt
│   └── run.py
├── frontend/                 # React 19 + TypeScript (strict) + Vite + Tailwind CSS + ReactBits
│   ├── public/
│   └── src/
│       ├── app/              # AppContext provider
│       ├── assets/           # Living City Mark brand vector SVGs
│       ├── components/       # Animations (ReactBits), brand, charts (Recharts), maps (MapLibre 3D), layout
│       ├── features/         # Landing, Dashboard, Comparison, Analyst, Prompt Lab, Evaluation, Methodology
│       ├── hooks/            # React context hooks
│       ├── services/         # Typed API client
│       ├── styles/           # Porcelain x Evergreen x Jade editorial tokens
│       ├── test/             # Vitest + Testing Library suite
│       └── utils/            # Formatters and AQI descriptors
├── docs/
│   ├── architecture.md
│   ├── api-reference.md
│   ├── data-sources.md
│   ├── evaluation-methodology.md
│   └── limitations.md
└── README.md
```

---

## Core Capabilities

- **Live Environmental Dashboard (`/dashboard`)**: Asymmetric **Verdant Atelier** (`#F4F1E9` Warm Porcelain, `#183A34` Deep Evergreen, `#C9EA58` Citron accents) observatory featuring live Open-Meteo weather, Copernicus CAMS modelled air quality, interactive Recharts hourly forecasts, MapLibre GL JS 3D city geography with **Click-to-Inspect AREA INTELLIGENCE**, TomTom Orbis vector traffic flow/incident layers, session selection history, and an expandable provenance drawer.
- **Location Comparison (`/compare`)**: Side-by-side comparison of 2 or 3 cities or map-clicked coordinates across consistent metric units, forecast horizons, and matched traffic segments without fabricating artificial safety rankings.
- **AI Environmental Analyst (`/analyst`)**: Conversational Q&A grounded strictly in active environmental telemetry with explicit abstention on unsupported traffic/flooding queries.
- **Prompt Engineering Laboratory (`/prompt-lab`)**: Side-by-side comparison of Strategy A (`basic`), Strategy B (`structured`), and Strategy C (`evidence_grounded`) on an identical frozen snapshot (`snapshot_id`), with prompt previews, JSON inspection, and schema audit.
- **Evaluation Centre (`/evaluation`)**: Curated 10-scenario synthetic benchmark measuring schema validity, evidence support, unsupported-claim rate, missing-data disclosure, cross-trial consistency, median latency, and failure rate, persisted in SQLite with human-review annotations.
- **About & Methodology (`/about`)**: Transparent documentation of sources, thresholds, and limitations.

---

## Startup Sequence

### Quick Launch (Windows PowerShell)

Launch both Flask (`http://127.0.0.1:5000`) and Vite (`http://localhost:5174`) in separate PowerShell windows with automatic dependency, `.env`, and port-conflict checks:

```powershell
.\start-cityshield.ps1
```

Or start each side individually:

```powershell
.\start-backend.ps1
.\start-frontend.ps1
```

### 1. Manual Backend Setup (`http://127.0.0.1:5000`)

From the project root (`CitySheild/`):

```powershell
# 1. Create and activate Python virtual environment
python -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1

# 2. Install backend dependencies
pip install -r backend\requirements.txt

# 3. Configure environment variables
Copy-Item backend\.env.example backend\.env
# Edit backend\.env and optionally set OPENAI_API_KEY and OPENAI_MODEL

# 4. Initialize SQLite database (tables, prompt versions, 10 synthetic evaluation cases)
cd backend
python -m app.database.init_db

# 5. Start the Flask backend server
python run.py
```

Run backend automated tests:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 2. Frontend Setup (`http://localhost:5174`)

You can start the frontend directly from the **project root** (`CitySheild/`):

```powershell
# Install frontend dependencies (if not already installed)
npm --prefix frontend install

# Start Vite dev server at http://localhost:5174 (strictPort)
npm start
```

Or run commands inside `frontend/`:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Run frontend checks, tests, and production build:

```powershell
cd frontend
npm run lint
npm test
npm run build
```

---

## AI & Traffic Provider Configuration

CityShield AI never exposes API keys in frontend `VITE_` variables. Configure external provider credentials exclusively in `backend/.env`:

- `AI_PROVIDER=openai`
- `OPENAI_API_KEY=<your-server-side-key>`
- `OPENAI_MODEL=gpt-4o-mini` (or compatible model)
- `OPENAI_BASE_URL=` (optional custom OpenAI-compatible endpoint)
- `TOMTOM_API_KEY=<your-tomtom-orbis-api-key>` (optional server-side TomTom Orbis Traffic key)

If `OPENAI_API_KEY` or `TOMTOM_API_KEY` is omitted, CityShield AI transparently reports configuration requirements while keeping live Open-Meteo environmental retrieval, validation, 3D click-to-inspect weather/AQ lookup, and deterministic rule analysis fully operational.

---

## Documentation

- [System Architecture](docs/architecture.md)
- [Backend API Reference](docs/api-reference.md)
- [Data Sources & Thresholds](docs/data-sources.md)
- [Evaluation Methodology](docs/evaluation-methodology.md)
- [Known Limitations](docs/limitations.md)
