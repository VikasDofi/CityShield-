$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $RootDir "scripts\cityshield-common.ps1")

$Config = Get-CityShieldServerConfig -RootDir $RootDir
$LogFile = $Config.StartupLog

Write-Host "=== CityShield AI Backend Startup ===" -ForegroundColor Cyan
Write-Host "Target: $($Config.BackendUrl) (DB initialized non-destructively)" -ForegroundColor Gray

# Check if Flask backend is already healthy before attempting anything
$existing = Test-CityShieldHttpEndpoint -Url $Config.HealthQuickUrl -TimeoutSec 3
if ($existing.Reachable -and $existing.Json -and $existing.Json.service -like "*CityShield*") {
    Write-Host "CityShield Flask backend is ALREADY running and healthy at $($Config.HealthFullUrl)." -ForegroundColor Green
    Write-CityShieldLog -LogFile $LogFile -Message "start-backend skipped launch; Flask already healthy at $($Config.BackendUrl)"
    exit 0
}

# Handle port occupation safely without killing unrelated processes
$portClear = Clear-StaleCityShieldBackendPort -Config $Config -LogFile $LogFile
if (-not $portClear) {
    exit 1
}

try {
    Ensure-CityShieldBackendReady -Config $Config -LogFile $LogFile
}
catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Backend preflight failed: $($_.Exception.Message)"
    exit 1
}

Write-Host "Starting Flask API at $($Config.BackendUrl) ..." -ForegroundColor Green
Write-Host "Logs: $($Config.BackendLog)" -ForegroundColor DarkGray
Write-CityShieldLog -LogFile $LogFile -Message "Launching Flask backend process via $($Config.RunFile) on $($Config.BackendUrl)"

Push-Location $Config.BackendDir
try {
    & $Config.VenvPython $Config.RunFile
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Flask backend exited unexpectedly with code $exitCode"
        exit $exitCode
    }
    Write-CityShieldLog -LogFile $LogFile -Message "Flask backend exited cleanly (code 0)."
}
finally {
    Pop-Location
}
