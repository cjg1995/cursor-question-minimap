param([switch]$Disable)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "maintenance-common.ps1")
if ($Disable) { Set-CursorMaintenanceEnabled -Enabled $false }
$guardianScript = Join-Path $PSScriptRoot "cursor-question-minimap-maintenance.js"
$guardianProcesses = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
    $_.Name -ieq "node.exe" -and $_.CommandLine -and
    $_.CommandLine.IndexOf($guardianScript, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
})
foreach ($guardianProcess in $guardianProcesses) {
    $runningGuardian = Get-Process -Id $guardianProcess.ProcessId -ErrorAction SilentlyContinue
    if ($Disable -and $runningGuardian) {
        # Let an in-flight child installer finish and let the guardian publish
        # its disabled state, rather than breaking the installer's output pipe.
        $null = $runningGuardian.WaitForExit(10000)
    }
    if (Get-Process -Id $guardianProcess.ProcessId -ErrorAction SilentlyContinue) {
        Stop-Process -Id $guardianProcess.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Stopped update guardian pid $($guardianProcess.ProcessId)"
}
Remove-Item -LiteralPath (Join-Path $PSScriptRoot ".cursor-question-minimap-maintenance.pid") -Force -ErrorAction SilentlyContinue
