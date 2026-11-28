param([string]$ConfigPath = (Join-Path $PSScriptRoot "helper-config.json"), [string]$Python = "python", [string]$Node = "node")
$ErrorActionPreference = "Stop"
# Keep repair independent of SQLite loading/health, especially after an update.
$serviceErrors = @()
try { & (Join-Path $PSScriptRoot "start-maintenance.ps1") -Node $Node }
catch { $serviceErrors += "Update guardian: $($_.Exception.Message)" }
try { & (Join-Path $PSScriptRoot "start-helper.ps1") -ConfigPath $ConfigPath -Python $Python -Node $Node }
catch { $serviceErrors += "Full-history helper: $($_.Exception.Message)" }
if ($serviceErrors.Count) { throw ($serviceErrors -join "; ") }
