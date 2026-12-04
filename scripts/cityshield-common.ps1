# Shared helpers for CityShield AI Windows PowerShell startup, recovery, and watchdog scripts.
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

function Get-CityShieldServerConfig {
    param(
        [Parameter(Mandatory = $true)]
        [string]$RootDir
    )

    $backendDir = Join-Path $RootDir "backend"
    $frontendDir = Join-Path $RootDir "frontend"
    $envPath = Join-Path $backendDir ".env"
    $envExample = Join-Path $backendDir ".env.example"
    $viteConfigPath = Join-Path $frontendDir "vite.config.ts"

    # Defaults matching backend/app/config.py and frontend/vite.config.ts
    $backendHost = "127.0.0.1"
    $backendPort = 5000
    $frontendPort = 5174

    $envToRead = if (Test-Path $envPath) { $envPath } elseif (Test-Path $envExample) { $envExample } else { $null }
    if ($envToRead) {
        foreach ($line in Get-Content -Path $envToRead -ErrorAction SilentlyContinue) {
            $trimmed = $line.Trim()
            if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
            if ($trimmed -match "^HOST\s*=\s*(.+)$") {
                $val = $Matches[1].Trim().Trim('"').Trim("'")
                if ($val) { $backendHost = $val }
            }
            elseif ($trimmed -match "^PORT\s*=\s*(\d+)$") {
                $backendPort = [int]$Matches[1]
            }
        }
    }

    # Connect-back host: if Flask is configured to bind 0.0.0.0, probe on 127.0.0.1 locally
    $probeHost = if ($backendHost -eq "0.0.0.0" -or $backendHost -eq "::") { "127.0.0.1" } else { $backendHost }

    if (Test-Path $viteConfigPath) {
        $viteRaw = Get-Content -Path $viteConfigPath -Raw -ErrorAction SilentlyContinue
        if ($viteRaw -match "port:\s*(\d+)") {
            $frontendPort = [int]$Matches[1]
        }
    }

    $logDir = Join-Path $backendDir "logs"
    if (-not (Test-Path $logDir)) {
        New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    }

    return @{
        RootDir          = $RootDir
        BackendDir       = $backendDir
        FrontendDir      = $frontendDir
        VenvDir          = Join-Path $backendDir ".venv"
        VenvPython       = Join-Path $backendDir ".venv\Scripts\python.exe"
        RunFile          = Join-Path $backendDir "run.py"
        RequirementsFile = Join-Path $backendDir "requirements.txt"
        EnvFile          = $envPath
        EnvExample       = $envExample
        FrontendPkg      = Join-Path $frontendDir "package.json"
        ViteConfig       = $viteConfigPath
        NodeModules      = Join-Path $frontendDir "node_modules"
        LogDir           = $logDir
        RecoveryLog      = Join-Path $logDir "recovery.log"
        WatchdogLog      = Join-Path $logDir "watchdog.log"
        StartupLog       = Join-Path $logDir "startup.log"
        BackendLog       = Join-Path $logDir "cityshield-backend.log"
        BackendHost      = $backendHost
        ProbeHost        = $probeHost
        BackendPort      = $backendPort
        FrontendPort     = $frontendPort
        BackendUrl       = "http://$($probeHost):$backendPort"
        HealthQuickUrl   = "http://$($probeHost):$backendPort/api/health?quick=true"
        HealthFullUrl    = "http://$($probeHost):$backendPort/api/health"
        FrontendUrl      = "http://localhost:$frontendPort"
        FrontendLocalUrl = "http://127.0.0.1:$frontendPort"
        ProxyHealthUrl   = "http://127.0.0.1:$frontendPort/api/health?quick=true"
    }
}

function Write-CityShieldLog {
    param(
        [Parameter(Mandatory = $true)]
        [string]$LogFile,
        [Parameter(Mandatory = $true)]
        [string]$Message,
        [ValidateSet("INFO", "WARN", "ERROR")]
        [string]$Level = "INFO"
    )

    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    $safeMsg = $Message -replace "(OPENAI_API_KEY=|TOMTOM_API_KEY=|FLASK_SECRET_KEY=|sk-)[^\s]+", "[REDACTED]"
    $line = "$ts [$Level] $safeMsg"
    try {
        $parent = Split-Path -Parent $LogFile
        if ($parent -and -not (Test-Path $parent)) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }
        Add-Content -Path $LogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue
    }
    catch {
        # Ignore secondary logging I/O error
    }
}

function Test-CityShieldHttpEndpoint {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Url,
        [int]$TimeoutSec = 4
    )

    try {
        $resp = Invoke-WebRequest -Uri $Url -Method Get -TimeoutSec $TimeoutSec -UseBasicParsing -ErrorAction Stop
        $parsed = $null
        if ($resp.Content) {
            try {
                $parsed = $resp.Content | ConvertFrom-Json -ErrorAction Stop
            }
            catch {
                $parsed = $null
            }
        }
        return @{
            Reachable  = ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300)
            StatusCode = [int]$resp.StatusCode
            Json       = $parsed
            RawContent = $resp.Content
            Error      = $null
        }
    }
    catch {
        $statusCode = $null
        $msg = $_.Exception.Message
        if ($_.Exception.Response) {
            try {
                $statusCode = [int]$_.Exception.Response.StatusCode
            }
            catch {
                $statusCode = $null
            }
        }
        return @{
            Reachable  = $false
            StatusCode = $statusCode
            Json       = $null
            RawContent = $null
            Error      = $msg
        }
    }
}

function Get-CityShieldPortOccupants {
    param(
        [Parameter(Mandatory = $true)]
        [int]$Port,
        [Parameter(Mandatory = $true)]
        [hashtable]$Config
    )

    $pids = @()
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conns) {
            $pids = @($conns | Select-Object -ExpandProperty OwningProcess -Unique)
        }
    }
    catch {
        $pids = @()
    }

    if (-not $pids -or $pids.Count -eq 0) {
        $netstatLines = netstat -ano | Select-String -Pattern ":$Port\s+.*LISTENING\s+(\d+)"
        foreach ($m in $netstatLines) {
            if ($m.Line -match "LISTENING\s+(\d+)\s*$") {
                $pids += [int]$Matches[1]
            }
        }
        $pids = @($pids | Select-Object -Unique)
    }

    $results = @()
    $backendDirLower = $Config.BackendDir.ToLowerInvariant()
    $frontendDirLower = $Config.FrontendDir.ToLowerInvariant()

    foreach ($procId in $pids) {
        if ($procId -le 0) { continue }
        $procObj = Get-Process -Id $procId -ErrorAction SilentlyContinue
        $cimProc = Get-CimInstance Win32_Process -Filter "ProcessId = $procId" -ErrorAction SilentlyContinue
        $name = if ($procObj) { $procObj.ProcessName } elseif ($cimProc) { $cimProc.Name } else { "Unknown" }
        $exePath = if ($cimProc -and $cimProc.ExecutablePath) { $cimProc.ExecutablePath } else { "" }
        $cmdLine = if ($cimProc -and $cimProc.CommandLine) { $cimProc.CommandLine } else { "" }

        $nameLower = $name.ToLowerInvariant()
        $exeLower = $exePath.ToLowerInvariant()
        $cmdLower = $cmdLine.ToLowerInvariant()

        $isPython = ($nameLower -like "python*") -or ($exeLower -like "*\python*.exe")
        $isVenvPython = ($exeLower -like "$backendDirLower*")
        $isCityShieldBackend = $isPython -and (
            $isVenvPython -or
            ($cmdLower -like "*run.py*" -and ($cmdLower -like "*citysheild*" -or $cmdLower -like "*backend*" -or $isVenvPython)) -or
            ($cmdLower -like "*flask*" -and $cmdLower -like "*citysheild*")
        )

        $isNode = ($nameLower -like "node*") -or ($exeLower -like "*\node.exe")
        $isCityShieldFrontend = $isNode -and (
            $cmdLower -like "*vite*" -and ($cmdLower -like "*$($Config.FrontendPort)*" -or $cmdLower -like "*$frontendDirLower*")
        )

        $results += [pscustomobject]@{
            Pid                  = $procId
            ProcessName          = $name
            ExecutablePath       = $exePath
            CommandLine          = $cmdLine
            IsCityShieldBackend  = $isCityShieldBackend
            IsCityShieldFrontend = $isCityShieldFrontend
        }
    }

    return ,$results
}

function Ensure-CityShieldBackendReady {
    param(
        [Parameter(Mandatory = $true)]
        [hashtable]$Config,
        [Parameter(Mandatory = $true)]
        [string]$LogFile
    )

    if (-not (Test-Path $Config.BackendDir) -or -not (Test-Path $Config.RunFile) -or -not (Test-Path $Config.RequirementsFile)) {
        throw "Backend files missing under '$($Config.BackendDir)'. Expected run.py and requirements.txt."
    }

    if (-not (Test-Path $Config.VenvPython)) {
        if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
            throw "Python is not installed in PATH and virtual environment '$($Config.VenvPython)' does not exist."
        }
        Write-Host "Creating Python virtual environment at backend\.venv..." -ForegroundColor Yellow
        Write-CityShieldLog -LogFile $LogFile -Message "Creating missing virtual environment at $($Config.VenvDir)" -Level "WARN"
        & python -m venv $Config.VenvDir
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to create virtual environment under $($Config.VenvDir)."
        }
    }

    # Verify required Python packages silently before starting Flask
    & $Config.VenvPython -c "import flask, flask_cors, requests, pydantic, dotenv, openai" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Installing missing Python dependencies from backend\requirements.txt..." -ForegroundColor Yellow
        Write-CityShieldLog -LogFile $LogFile -Message "Installing missing dependencies from requirements.txt" -Level "WARN"
        & $Config.VenvPython -m pip install -r $Config.RequirementsFile
        if ($LASTEXITCODE -ne 0) {
            throw "pip install -r requirements.txt failed."
        }
    }

    if (-not (Test-Path $Config.EnvFile) -and (Test-Path $Config.EnvExample)) {
        Copy-Item $Config.EnvExample $Config.EnvFile
        Write-Host "Created backend\.env from backend\.env.example." -ForegroundColor Yellow
        Write-CityShieldLog -LogFile $LogFile -Message "Initialized missing backend/.env from .env.example" -Level "WARN"
    }

    Push-Location $Config.BackendDir
    try {
        & $Config.VenvPython -m app.database.init_db
        if ($LASTEXITCODE -ne 0) {
            throw "Database initialization (app.database.init_db) exited with code $LASTEXITCODE."
        }
        Write-CityShieldLog -LogFile $LogFile -Message "SQLite database initialization check completed safely."
    }
    finally {
        Pop-Location
    }
}

function Clear-StaleCityShieldBackendPort {
    param(
        [Parameter(Mandatory = $true)]
        [hashtable]$Config,
        [Parameter(Mandatory = $true)]
        [string]$LogFile
    )

    $occupants = Get-CityShieldPortOccupants -Port $Config.BackendPort -Config $Config
    if (-not $occupants -or $occupants.Count -eq 0) {
        return $true
    }

    foreach ($occ in $occupants) {
        if (-not $occ.IsCityShieldBackend) {
            Write-Host ""
            Write-Host "PORT CONFLICT on $($Config.ProbeHost):$($Config.BackendPort)" -ForegroundColor Red
            Write-Host "  Another application (NOT CityShield Flask) is occupying port $($Config.BackendPort):" -ForegroundColor Yellow
            Write-Host "  PID          : $($occ.Pid)" -ForegroundColor White
            Write-Host "  Process Name : $($occ.ProcessName)" -ForegroundColor White
            if ($occ.ExecutablePath) { Write-Host "  Executable   : $($occ.ExecutablePath)" -ForegroundColor White }
            if ($occ.CommandLine)    { Write-Host "  Command Line : $($occ.CommandLine)" -ForegroundColor White }
            Write-Host "  CityShield will NOT terminate this unrelated process. Close it or adjust PORT in backend\.env." -ForegroundColor Yellow
            Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Port $($Config.BackendPort) occupied by unrelated process PID=$($occ.Pid) Name=$($occ.ProcessName) Cmd=$($occ.CommandLine)"
            return $false
        }
    }

    foreach ($occ in $occupants) {
        if ($occ.IsCityShieldBackend) {
            Write-Host "Stopping stale unresponsive CityShield backend process (PID $($occ.Pid))..." -ForegroundColor Yellow
            Write-CityShieldLog -LogFile $LogFile -Level "WARN" -Message "Stopping stale CityShield backend PID=$($occ.Pid) occupying port $($Config.BackendPort)"
            try {
                Stop-Process -Id $occ.Pid -Force -ErrorAction Stop
            }
            catch {
                Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Failed to terminate stale PID=$($occ.Pid): $($_.Exception.Message)"
                return $false
            }
        }
    }

    # Wait briefly for Windows TCP socket release
    for ($i = 0; $i -lt 15; $i++) {
        $remaining = Get-CityShieldPortOccupants -Port $Config.BackendPort -Config $Config
        if (-not $remaining -or $remaining.Count -eq 0) {
            return $true
        }
        Start-Sleep -Milliseconds 350
    }

    Write-CityShieldLog -LogFile $LogFile -Level "ERROR" -Message "Port $($Config.BackendPort) remained busy after stale CityShield PID shutdown."
    return $false
}

function Wait-ForHttpHealth {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Url,
        [int]$MaxAttempts = 25,
        [int]$DelayMs = 1000
    )

    for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
        $probe = Test-CityShieldHttpEndpoint -Url $Url -TimeoutSec 3
        if ($probe.Reachable) {
            return $probe
        }
        Start-Sleep -Milliseconds $DelayMs
    }
    return $null
}
