param(
    [int]$IntervalSeconds = 15,
    [int]$FailureThreshold = 2,
    [int]$CooldownSeconds = 20
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $RootDir "scripts\cityshield-common.ps1")

$Config = Get-CityShieldServerConfig -RootDir $RootDir
$LogFile = $Config.WatchdogLog
$RepairScript = Join-Path $RootDir "repair-backend.ps1"

$boundedInterval = [Math]::Max(5, $IntervalSeconds)
$boundedThreshold = [Math]::Max(1, $FailureThreshold)
$boundedCooldown = [Math]::Max(5, $CooldownSeconds)

Write-Host "=== CityShield AI Optional Backend Watchdog ===" -ForegroundColor Cyan
Write-Host "Monitoring   : $($Config.HealthQuickUrl)" -ForegroundColor White
Write-Host "Check Interval: ${boundedInterval}s | Failure Threshold: $boundedThreshold | Log: $LogFile" -ForegroundColor Gray
Write-Host "Press Ctrl+C to stop the watchdog cleanly." -ForegroundColor Yellow

Write-CityShieldLog -LogFile $LogFile -Message "Watchdog started (interval=${boundedInterval}s, threshold=$boundedThreshold, target=$($Config.HealthQuickUrl))"

$consecutiveFailures = 0
$lastRecoveryAttempt = [datetime]::MinValue

try {
    while ($true) {
        $probe = Test-CityShieldHttpEndpoint -Url $Config.HealthQuickUrl -TimeoutSec 3
        if ($probe.Reachable) {
            if ($consecutiveFailures -gt 0) {
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Backend health restored." -ForegroundColor Green
                Write-CityShieldLog -LogFile $LogFile -Message "Backend health recovered cleanly."
            }
            $consecutiveFailures = 0
        }
        else {
            $consecutiveFailures += 1
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Health check missed ($consecutiveFailures/$boundedThreshold): $($probe.Error)" -ForegroundColor Yellow
            Write-CityShieldLog -LogFile $LogFile -Level "WARN" -Message "Health check missed ($consecutiveFailures/$boundedThreshold): $($probe.Error)"

            if ($consecutiveFailures -ge $boundedThreshold) {
                $sinceLast = ((Get-Date) - $lastRecoveryAttempt).TotalSeconds
                if ($sinceLast -ge $boundedCooldown) {
                    $lastRecoveryAttempt = Get-Date
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Triggering controlled backend recovery..." -ForegroundColor Cyan
                    Write-CityShieldLog -LogFile $LogFile -Level "WARN" -Message "Attempting controlled recovery via repair-backend.ps1 -Background"

                    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $RepairScript -Background
                    if ($LASTEXITCODE -eq 0) {
                        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Watchdog recovery SUCCEEDED." -ForegroundColor Green
                        Write-CityShieldLog -LogFile $LogFile -Message "Watchdog recovery succeeded."
                        $consecutiveFailures = 0
                    }
                    else {
                        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Watchdog recovery failed (exit $LASTEXITCODE). Check $($Config.RecoveryLog)." -ForegroundColor Red
                        Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Watchdog recovery attempt failed with exit code $LASTEXITCODE"
                    }
                }
            }
        }

        Start-Sleep -Seconds $boundedInterval
    }
}
finally {
    Write-CityShieldLog -LogFile $LogFile -Message "Watchdog stopped cleanly."
}
