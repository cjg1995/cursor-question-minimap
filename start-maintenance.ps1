param([string]$Node = "node")
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "maintenance-common.ps1")
if (!(Test-Path -LiteralPath $cursorMaintenanceConfigPath)) { return }
$settings = Get-Content -LiteralPath $cursorMaintenanceConfigPath -Raw | ConvertFrom-Json
if (!$settings.enabled) { return }

$guardianScript = Join-Path $PSScriptRoot "cursor-question-minimap-maintenance.js"
$guardianPidPath = Join-Path $PSScriptRoot ".cursor-question-minimap-maintenance.pid"
$guardianStatusPath = Join-Path $PSScriptRoot ".cursor-question-minimap-maintenance-status.json"
$patchMutex = Enter-CursorPatchLock
try {
    $guardianProcess = Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
        $_.Name -ieq "node.exe" -and $_.CommandLine -and
        $_.CommandLine.IndexOf($guardianScript, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
    } | Select-Object -First 1
    if ($guardianProcess) {
        Write-Host "Update guardian already running with pid $($guardianProcess.ProcessId)"
        return
    }
    $nodeExe = (Get-Command $Node -ErrorAction Stop).Source
    $guardian = Start-Process -FilePath $nodeExe -ArgumentList @('"' + $guardianScript + '"', "--config", '"' + $cursorMaintenanceConfigPath + '"') `
        -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $PSScriptRoot "cursor-question-minimap-maintenance.out.log") `
        -RedirectStandardError (Join-Path $PSScriptRoot "cursor-question-minimap-maintenance.err.log")
    [System.IO.File]::WriteAllText($guardianPidPath, [string]$guardian.Id, [System.Text.Encoding]::ASCII)
    $deadline = (Get-Date).AddSeconds(5)
    do {
        Start-Sleep -Milliseconds 100
        if (Test-Path -LiteralPath $guardianStatusPath) {
            try {
                $status = Get-Content -LiteralPath $guardianStatusPath -Raw | ConvertFrom-Json
                if ($status.running -and $status.pid -eq $guardian.Id) {
                    Write-Host "Started update guardian with pid $($guardian.Id)"
                    return
                }
            } catch { }
        }
        $guardian.Refresh()
        if ($guardian.HasExited) { break }
    } while ((Get-Date) -lt $deadline)
    throw "The update guardian did not become ready; check cursor-question-minimap-maintenance.err.log."
} finally { Exit-CursorPatchLock -PatchMutex $patchMutex }
