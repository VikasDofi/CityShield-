$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $RootDir "scripts\cityshield-common.ps1")

$Config = Get-CityShieldServerConfig -RootDir $RootDir
$LogFile = $Config.StartupLog

Write-Host "=== CityShield AI Unified Launcher ===" -ForegroundColor Cyan

# 1. Verify tools and project directories
if (-not (Get-Command python -ErrorAction SilentlyContinue) -and -not (Test-Path $Config.VenvPython)) {
    Write-Error "Python is not installed or not in PATH."
    exit 1
}
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js / npm is not installed or not in PATH."
    exit 1
}
if (-not (Test-Path $Config.RequirementsFile) -or -not (Test-Path $Config.FrontendPkg)) {
    Write-Error "Expected backend/requirements.txt or frontend/package.json was not found."
    exit 1
}

Write-CityShieldLog -LogFile $LogFile -Message "start-cityshield.ps1 invoked (Backend=$($Config.BackendUrl), Frontend=$($Config.FrontendUrl))"

# 2. Ensure Backend is running and healthy first
$backendProbe = Test-CityShieldHttpEndpoint -Url $Config.HealthQuickUrl -TimeoutSec 3
if ($backendProbe.Reachable -and $backendProbe.Json -and $backendProbe.Json.service -like "*CityShield*") {
    Write-Host "Backend already healthy at $($Config.HealthFullUrl) — skipping duplicate launch." -ForegroundColor Green
}
else {
    $portClear = Clear-StaleCityShieldBackendPort -Config $Config -LogFile $LogFile
    if (-not $portClear) {
        exit 1
    }

    Ensure-CityShieldBackendReady -Config $Config -LogFile $LogFile

    Write-Host "Launching Flask Backend window ($($Config.BackendUrl))..." -ForegroundColor Green
    $backendScript = Join-Path $RootDir "start-backend.ps1"
    $backendArgs = "-NoExit -NoProfile -ExecutionPolicy Bypass -File `"$backendScript`""
    Start-Process -FilePath "powershell.exe" -ArgumentList $backendArgs -WorkingDirectory $RootDir | Out-Null

    Write-Host "Waiting for Flask /api/health readiness..." -ForegroundColor Gray
    $ready = Wait-ForHttpHealth -Url $Config.HealthQuickUrl -MaxAttempts 30 -DelayMs 1000
    if (-not $ready) {
        Write-Host "ERROR: Flask backend failed to respond on $($Config.HealthQuickUrl)." -ForegroundColor Red
        if (Test-Path $Config.BackendLog) {
            Write-Host "--- Recent Backend Log ---" -ForegroundColor Yellow
            Get-Content -Path $Config.BackendLog -Tail 20 | ForEach-Object { Write-Host "  $_" -ForegroundColor Gray }
        }
        Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "start-cityshield failed waiting for Flask health."
        exit 1
    }
}

# 3. Ensure Frontend is running on strictPort 5174
$frontendProbe = Test-CityShieldHttpEndpoint -Url $Config.FrontendLocalUrl -TimeoutSec 2
if ($frontendProbe.Reachable) {
    Write-Host "Frontend already running at $($Config.FrontendUrl) — skipping duplicate launch." -ForegroundColor Green
}
else {
    $frontOccupants = Get-CityShieldPortOccupants -Port $Config.FrontendPort -Config $Config
    if ($frontOccupants -and $frontOccupants.Count -gt 0) {
        foreach ($occ in $frontOccupants) {
            if (-not $occ.IsCityShieldFrontend) {
                Write-Host "Port $($Config.FrontendPort) is occupied by another app (PID $($occ.Pid): $($occ.ProcessName)). Close it before launching." -ForegroundColor Red
                Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Port $($Config.FrontendPort) occupied by PID=$($occ.Pid) $($occ.ProcessName)"
                exit 1
            }
        }
    }

    Write-Host "Launching Vite Frontend window ($($Config.FrontendUrl))..." -ForegroundColor Green
    $frontendScript = Join-Path $RootDir "start-frontend.ps1"
    $frontendArgs = "-NoExit -NoProfile -ExecutionPolicy Bypass -File `"$frontendScript`""
    Start-Process -FilePath "powershell.exe" -ArgumentList $frontendArgs -WorkingDirectory $RootDir | Out-Null

    Write-Host "Waiting for Vite frontend and /api proxy readiness..." -ForegroundColor Gray
    $frontReady = Wait-ForHttpHealth -Url $Config.FrontendLocalUrl -MaxAttempts 30 -DelayMs 1000
    if (-not $frontReady) {
        Write-Host "ERROR: Frontend did not respond on $($Config.FrontendLocalUrl)." -ForegroundColor Red
        Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "start-cityshield failed waiting for Vite frontend."
        exit 1
    }
}

# 4. Final full health check + Vite proxy verification
$proxyCheck = Wait-ForHttpHealth -Url $Config.ProxyHealthUrl -MaxAttempts 10 -DelayMs 500
$fullHealth = Test-CityShieldHttpEndpoint -Url $Config.HealthFullUrl -TimeoutSec 6

Write-Host ""
Write-Host "=== CityShield AI Ready ===" -ForegroundColor Cyan
Write-Host "  Frontend URL         : $($Config.FrontendUrl)" -ForegroundColor White
Write-Host "  Backend Health URL   : $($Config.HealthFullUrl)" -ForegroundColor White
Write-Host "  Vite API Proxy Check : $(if ($proxyCheck -and $proxyCheck.Reachable) { 'OK (HTTP 200)' } else { 'UNREACHABLE' })" -ForegroundColor $(if ($proxyCheck -and $proxyCheck.Reachable) { 'Green' } else { 'Yellow' })

if ($fullHealth.Json) {
    Write-Host "  Backend Status       : $($fullHealth.Json.status) (SQLite: $($fullHealth.Json.database.status))" -ForegroundColor White
    Write-Host "  Weather API          : $($fullHealth.Json.services.weather) | Air Quality API: $($fullHealth.Json.services.air_quality)" -ForegroundColor White
    Write-Host "  AI Provider          : $($fullHealth.Json.services.ai_provider) | Traffic Provider: $($fullHealth.Json.services.traffic)" -ForegroundColor White
    if ($fullHealth.Json.services.ai_provider -eq "unconfigured") {
        Write-Host "  Notice               : OPENAI_API_KEY is unset (CityShield uses tool-grounded direct answers; configure backend\.env for OpenAI Responses API)." -ForegroundColor Yellow
    }
    if ($fullHealth.Json.services.traffic -eq "unconfigured") {
        Write-Host "  Notice               : TOMTOM_API_KEY is unset (road speeds show 'Road information unavailable')." -ForegroundColor Yellow
    }
}

Write-CityShieldLog -LogFile $LogFile -Message "CityShield startup verification succeeded cleanly."
