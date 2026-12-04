param(
    [switch]$Background
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $RootDir "scripts\cityshield-common.ps1")

$Config = Get-CityShieldServerConfig -RootDir $RootDir
$LogFile = $Config.RecoveryLog

Write-Host "=== CityShield AI Backend Recovery ===" -ForegroundColor Cyan
Write-CityShieldLog -LogFile $LogFile -Message "Recovery requested (Background=$($Background.IsPresent)) against $($Config.HealthFullUrl)"

# 1. Check whether Flask is already healthy cleanly
$healthNow = Test-CityShieldHttpEndpoint -Url $Config.HealthQuickUrl -TimeoutSec 3
if ($healthNow.Reachable -and $healthNow.Json -and $healthNow.Json.service -like "*CityShield*") {
    $pidInfo = if ($healthNow.Json.backend -and $healthNow.Json.backend.pid) { " (PID $($healthNow.Json.backend.pid))" } else { "" }
    Write-Host "Flask backend is ALREADY healthy at $($Config.HealthFullUrl)$pidInfo." -ForegroundColor Green
    Write-CityShieldLog -LogFile $LogFile -Message "Health check succeeded immediately$pidInfo; no restart performed."

    # Verify Vite proxy if frontend is running
    $frontUp = Test-CityShieldHttpEndpoint -Url $Config.FrontendLocalUrl -TimeoutSec 2
    if ($frontUp.Reachable) {
        $proxyProbe = Test-CityShieldHttpEndpoint -Url $Config.ProxyHealthUrl -TimeoutSec 3
        if ($proxyProbe.Reachable) {
            Write-Host "Frontend proxy check ($($Config.ProxyHealthUrl)): OK (HTTP $($proxyProbe.StatusCode))." -ForegroundColor Green
        }
        else {
            Write-Host "WARNING: Direct Flask is healthy, but Vite proxy ($($Config.ProxyHealthUrl)) returned HTTP $($proxyProbe.StatusCode)." -ForegroundColor Yellow
            Write-CityShieldLog -LogFile $LogFile -Level "WARN" -Message "Direct Flask OK, Vite proxy failed: HTTP $($proxyProbe.StatusCode) $($proxyProbe.Error)"
        }
    }
    exit 0
}

Write-Host "Flask backend did not respond at $($Config.HealthQuickUrl). Checking port $($Config.BackendPort)..." -ForegroundColor Yellow
Write-CityShieldLog -LogFile $LogFile -Level "WARN" -Message "Flask unreachable at $($Config.HealthQuickUrl). Inspecting port $($Config.BackendPort)."

# 2. Safely inspect port 5000 occupant (kill ONLY if stale CityShield backend; never touch unrelated apps)
$portClear = Clear-StaleCityShieldBackendPort -Config $Config -LogFile $LogFile
if (-not $portClear) {
    exit 1
}

# 3. Verify Python venv, dependencies, and non-destructive SQLite init
try {
    Ensure-CityShieldBackendReady -Config $Config -LogFile $LogFile
}
catch {
    Write-Host "Backend recovery preflight failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Preflight failure: $($_.Exception.Message)"
    exit 1
}

# 4. Launch Flask cleanly without creating duplicate processes
Write-Host "Launching Flask backend ($($Config.BackendUrl))..." -ForegroundColor Green
Write-CityShieldLog -LogFile $LogFile -Message "Starting Flask backend (Background=$($Background.IsPresent))."

if ($Background) {
    $pyArgs = "`"$($Config.RunFile)`""
    Start-Process -FilePath $Config.VenvPython -ArgumentList $pyArgs -WorkingDirectory $Config.BackendDir -WindowStyle Hidden | Out-Null
}
else {
    $backendScript = Join-Path $RootDir "start-backend.ps1"
    $psArgs = "-NoExit -NoProfile -ExecutionPolicy Bypass -File `"$backendScript`""
    Start-Process -FilePath "powershell.exe" -ArgumentList $psArgs -WorkingDirectory $RootDir | Out-Null
}

# 5. Wait for /api/health readiness with retries
Write-Host "Waiting for $($Config.HealthQuickUrl) to respond HTTP 200..." -ForegroundColor Gray
$recovered = Wait-ForHttpHealth -Url $Config.HealthQuickUrl -MaxAttempts 25 -DelayMs 1000
if (-not $recovered) {
    Write-Host ""
    Write-Host "FAILED: Flask backend did not become healthy within 25 seconds." -ForegroundColor Red
    Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Flask failed readiness check within timeout."
    if (Test-Path $Config.BackendLog) {
        Write-Host "--- Recent backend log lines ($($Config.BackendLog)) ---" -ForegroundColor Yellow
        Get-Content -Path $Config.BackendLog -Tail 25 | ForEach-Object { Write-Host "  $_" -ForegroundColor Gray }
    }
    exit 1
}

# 6. Full health report (separates Flask/DB readiness from optional AI/Traffic providers)
$fullHealth = Test-CityShieldHttpEndpoint -Url $Config.HealthFullUrl -TimeoutSec 6
Write-Host ""
Write-Host "RECOVERY SUCCEEDED: Flask backend is healthy (HTTP 200)." -ForegroundColor Green
Write-Host "  Backend URL : $($Config.BackendUrl)" -ForegroundColor White
Write-Host "  Health URL  : $($Config.HealthFullUrl)" -ForegroundColor White
if ($fullHealth.Json) {
    $dbState = $fullHealth.Json.database.status
    $weatherState = $fullHealth.Json.services.weather
    $aqState = $fullHealth.Json.services.air_quality
    $aiState = $fullHealth.Json.services.ai_provider
    $trafficState = $fullHealth.Json.services.traffic
    Write-Host "  Database    : $dbState" -ForegroundColor White
    Write-Host "  Weather API : $weatherState | Air Quality API: $aqState" -ForegroundColor White
    Write-Host "  AI Provider : $aiState | Traffic Provider: $trafficState" -ForegroundColor White
    Write-CityShieldLog -LogFile $LogFile -Message "Recovery succeeded: status=$($fullHealth.Json.status) db=$dbState weather=$weatherState aq=$aqState ai=$aiState traffic=$trafficState"
}

$frontUpAfter = Test-CityShieldHttpEndpoint -Url $Config.FrontendLocalUrl -TimeoutSec 2
if ($frontUpAfter.Reachable) {
    $proxyAfter = Test-CityShieldHttpEndpoint -Url $Config.ProxyHealthUrl -TimeoutSec 4
    if ($proxyAfter.Reachable) {
        Write-Host "  Frontend Proxy ($($Config.ProxyHealthUrl)): RECOVERED (HTTP $($proxyAfter.StatusCode))" -ForegroundColor Green
        Write-CityShieldLog -LogFile $LogFile -Message "Verified Vite proxy recovery HTTP $($proxyAfter.StatusCode)"
    }
    else {
        Write-Host "  WARNING: Vite proxy ($($Config.ProxyHealthUrl)) returned HTTP $($proxyAfter.StatusCode)." -ForegroundColor Yellow
        Write-CityShieldLog -LogFile $LogFile -Level "WARN" -Message "Vite proxy check returned HTTP $($proxyAfter.StatusCode)"
    }
}

exit 0
