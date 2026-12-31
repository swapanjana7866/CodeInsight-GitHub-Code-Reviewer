$ErrorActionPreference = 'Stop'

function Test-Health($Url, $Accept) {
    try {
        $response = Invoke-WebRequest $Url -UseBasicParsing -TimeoutSec 2
        return ($response.StatusCode -eq 200 -and (& $Accept $response.Content))
    } catch {
        return $false
    }
}

function Start-ServiceIfNeeded($Name, $Port, $Url, $Folder, $Executable, $Arguments, $Accept, [switch]$CodeInsightBackend) {
    if (Test-Health $Url $Accept) {
        Write-Host "$Name is already healthy."
        return
    }
    if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $Port) {
        if ($CodeInsightBackend) {
            Push-Location (Join-Path $PSScriptRoot $Folder)
            try {
                & $Executable server.js --check-existing
                if ($LASTEXITCODE -ne 0) { throw "Cannot start CodeInsight on port $Port. See the listener diagnostic above." }
                return
            } finally {
                Pop-Location
            }
        }
        throw "$Name health check failed and port $Port is occupied. Inspect the existing service terminal or run netstat -ano. No process was stopped."
    }
    if (-not (Get-Command -Name $Executable -ErrorAction SilentlyContinue)) {
        throw "$Name cannot start because $Executable was not found. Install its runtime and check the setup commands in README.md."
    }
    $process = Start-Process -PassThru -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory (Join-Path $PSScriptRoot $Folder) -WindowStyle Hidden
    $deadline = (Get-Date).AddSeconds(45)
    do {
        if (Test-Health $Url $Accept) {
            Write-Host "$Name is ready at $Url"
            return
        }
        if ($process.HasExited -and (-not $CodeInsightBackend -or $process.ExitCode -ne 0)) {
            throw "$Name exited with code $($process.ExitCode). Start it manually from $Folder to inspect its startup output."
        }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)
    throw "$Name did not become healthy at $Url. Start it manually from $Folder to see the startup error, and check its dependencies and local configuration."
}

$python = Join-Path $PSScriptRoot 'analysis-service\.venv\Scripts\python.exe'
Start-ServiceIfNeeded 'Python analysis' 5001 'http://127.0.0.1:5001/health' 'analysis-service' $python 'app.py' {
    param($body)
    $data = $body | ConvertFrom-Json
    $data.service -eq 'analysis' -and $data.status -eq 'ok' -and $null -ne $data.authenticated
}
Start-ServiceIfNeeded 'Express backend' 5000 'http://localhost:5000/api/health' 'backend' 'node.exe' 'server.js' {
    param($body)
    $data = ($body | ConvertFrom-Json).data
    $data.backend -eq 'running' -and $data.mongodb -eq 'connected' -and $data.python -eq 'connected' -and
        $data.service -eq 'codeinsight-backend'
} -CodeInsightBackend
Start-ServiceIfNeeded 'Vite frontend' 5173 'http://localhost:5173' 'frontend' 'npm.cmd' 'run dev -- --host localhost --strictPort --port 5173' { param($body) $body.Contains('/@vite/client') }
