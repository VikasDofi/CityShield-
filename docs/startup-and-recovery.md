# CityShield AI — Startup & Recovery Guide

## 1. Discovered Architecture & Ports
- **Backend Entry Point**: `backend/run.py` (`Flask` app factory `create_app()`).
- **Virtual Environment**: `backend/.venv/Scripts/python.exe`.
- **Backend Bind Address & Port**: `http://127.0.0.1:5000` (configured via `backend/.env` `HOST` and `PORT`).
- **Health Endpoints**:
  - `GET /api/health`: Full health check including SQLite database + Weather/Air-Quality/Traffic/AI readiness (public, always returns HTTP `200` when Flask core is running).
  - `GET /api/health?quick=true`: Fast process + database readiness check used by startup & recovery polling.
- **Vite Frontend & Proxy**: `frontend/vite.config.ts` serves `http://localhost:5174` (`strictPort: true`) and proxies `/api/*` directly to `http://127.0.0.1:5000`.
- **Logs Directory**: `backend/logs/` (`cityshield-backend.log`, `startup.log`, `recovery.log`, `watchdog.log`).

## 2. Primary Commands (Project Root)
- **Start everything in one command**:
  ```powershell
  .\start-cityshield.ps1
  # or: npm run start:cityshield
  ```
- **Recover / repair the Flask backend safely anytime**:
  ```powershell
  .\repair-backend.ps1
  # or: npm run repair:backend
  ```
- **Start individual services**:
  - Backend only: `.\start-backend.ps1` or `npm run start:backend`
  - Frontend only: `.\start-frontend.ps1` or `npm run start:frontend`
- **Optional automatic recovery watchdog** (stop anytime with `Ctrl+C`):
  ```powershell
  .\watch-backend.ps1
  # or: npm run watch:backend
  ```
