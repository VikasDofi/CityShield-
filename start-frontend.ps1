$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $RootDir "scripts\cityshield-common.ps1")

$Config = Get-CityShieldServerConfig -RootDir $RootDir

Write-Host "=== CityShield AI Frontend Startup ===" -ForegroundColor Cyan

if (-not (Test-Path $Config.FrontendDir) -or -not (Test-Path $Config.FrontendPkg) -or -not (Test-Path $Config.ViteConfig)) {
    Write-Error "Frontend files missing under '$($Config.FrontendDir)'. Verify repository integrity."
    exit 1
}

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js or npm is not available in PATH. Install Node.js LTS and reopen your terminal."
    exit 1
}

$frontProbe = Test-CityShieldHttpEndpoint -Url $Config.FrontendLocalUrl -TimeoutSec 2
if ($frontProbe.Reachable) {
    Write-Host "Vite frontend is ALREADY running at $($Config.FrontendUrl)." -ForegroundColor Green
    exit 0
}

$occupants = Get-CityShieldPortOccupants -Port $Config.FrontendPort -Config $Config
if ($occupants -and $occupants.Count -gt 0) {
    Write-Host "Port $($Config.FrontendPort) is already occupied:" -ForegroundColor Red
    foreach ($occ in $occupants) {
        Write-Host "  PID=$($occ.Pid) Process=$($occ.ProcessName) Cmd=$($occ.CommandLine)" -ForegroundColor Yellow
    }
    Write-Error "Aborting frontend startup. CityShield AI uses strict port $($Config.FrontendPort)."
    exit 1
}

$EnvExample = Join-Path $Config.FrontendDir ".env.example"
$EnvFile = Join-Path $Config.FrontendDir ".env"
if (-not (Test-Path $EnvFile) -and (Test-Path $EnvExample)) {
    Copy-Item $EnvExample $EnvFile
    Write-Host "Created frontend\.env from frontend\.env.example." -ForegroundColor Yellow
}

if (-not (Test-Path $Config.NodeModules)) {
    Write-Host "Installing frontend dependencies..." -ForegroundColor Yellow
    npm --prefix $Config.FrontendDir install
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "Starting Vite dev server at $($Config.FrontendUrl) (strictPort -> API proxy $($Config.BackendUrl))..." -ForegroundColor Green
npm --prefix $Config.FrontendDir run dev -- --host 0.0.0.0 --port $Config.FrontendPort --strictPort
