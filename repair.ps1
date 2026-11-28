param(
    [string]$TargetDir = "",
    [string]$MainBundlePath = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "maintenance-common.ps1")
$logPath = Join-Path $env:TEMP "cursor-question-minimap-repair.log"
$transcriptStarted = $false
$exitCode = 0

function Write-Step {
    param([string]$Message)
    Write-Host "`n==> $Message" -ForegroundColor Cyan
}

try {
    try {
        Start-Transcript -Path $logPath -Force | Out-Null
        $transcriptStarted = $true
    } catch {
        $transcriptStarted = $false
    }

    $installScript = Join-Path $PSScriptRoot "install.ps1"
    $stopScript = Join-Path $PSScriptRoot "stop-helper.ps1"
    $sourceScript = Join-Path $PSScriptRoot "cursor-question-minimap.js"
    $nodeHelperScript = Join-Path $PSScriptRoot "cursor-question-minimap-helper.js"
    $guardianScript = Join-Path $PSScriptRoot "cursor-question-minimap-maintenance.js"
    $configPath = Join-Path $PSScriptRoot "helper-config.json"

    foreach ($requiredPath in @($installScript, $stopScript, $sourceScript, $nodeHelperScript, $guardianScript)) {
        if (!(Test-Path -LiteralPath $requiredPath)) {
            throw "Missing repair dependency: $requiredPath"
        }
    }

    Write-Step "Locate Cursor"
    $resolvedTargetDir = Resolve-CursorWorkbenchDirCommon -RequestedTargetDir $TargetDir
    $resolvedMainBundlePath = if ($MainBundlePath) {
        [System.IO.Path]::GetFullPath($MainBundlePath)
    } else {
        [System.IO.Path]::GetFullPath((Join-Path $resolvedTargetDir "..\..\..\workbench\workbench.desktop.main.js"))
    }
    Write-Host "Cursor workbench: $resolvedTargetDir"

    Write-Step "Restart the full-history helper"
    & $stopScript

    Write-Step "Reinstall the minimap renderer and Cursor bridge"
    & $installScript -TargetDir $resolvedTargetDir -MainBundlePath $resolvedMainBundlePath

    Write-Step "Verify installed files"
    $installedScript = Join-Path $resolvedTargetDir "cursor-question-minimap.js"
    $workbenchHtml = Join-Path $resolvedTargetDir "workbench.html"
    if (!(Test-Path -LiteralPath $installedScript)) {
        throw "The minimap renderer was not copied into Cursor."
    }
    if ((Get-FileHash -LiteralPath $sourceScript -Algorithm SHA256).Hash -ne
        (Get-FileHash -LiteralPath $installedScript -Algorithm SHA256).Hash) {
        throw "The installed renderer differs from the repair source."
    }

    $html = [System.IO.File]::ReadAllText($workbenchHtml, [System.Text.Encoding]::UTF8)
    if ($html -notmatch "cursor-question-minimap\.config\.js" -or
        $html -notmatch "cursor-question-minimap\.js") {
        throw "workbench.html does not contain the complete minimap injection."
    }

    if (!(Test-Path -LiteralPath $resolvedMainBundlePath)) {
        throw "Cannot find the Cursor main bundle to verify the bridge."
    }
    $mainBundle = [System.IO.File]::ReadAllText($resolvedMainBundlePath, [System.Text.Encoding]::UTF8)
    if (!$mainBundle.Contains("__cursorQuestionMinimapBridge")) {
        throw "The bridge was not injected. This Cursor version may need a compatibility update."
    }

    Write-Step "Verify the helper and auto-start"
    if (!(Test-Path -LiteralPath $configPath)) {
        throw "The helper configuration is missing."
    }
    $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    $health = Invoke-RestMethod -Uri "http://$($config.host):$($config.port)/health" -Headers @{
        "X-Cursor-Question-Minimap-Token" = $config.token
    } -Method Get -TimeoutSec 5
    if ($health.status -ne "ok") {
        throw "The helper health check failed."
    }

    $runValue = (Get-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" `
        -Name "CursorQuestionMinimapHelper" -ErrorAction SilentlyContinue).CursorQuestionMinimapHelper
    if (!$runValue -or $runValue.IndexOf("start-services.ps1", [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
        throw "Windows sign-in auto-start is not registered correctly."
    }

    $watchdogTask = Get-ScheduledTask -TaskName "Cursor Question Minimap Helper Watchdog" -ErrorAction SilentlyContinue
    if (!$watchdogTask -or $watchdogTask.State -eq "Disabled") {
        throw "The 5-minute helper watchdog is not registered correctly."
    }

    $guardianStatus = Get-Content -LiteralPath (Join-Path $PSScriptRoot ".cursor-question-minimap-maintenance-status.json") -Raw | ConvertFrom-Json
    if (!$guardianStatus.running -or !$guardianStatus.enabled -or
        !(Get-Process -Id $guardianStatus.pid -ErrorAction SilentlyContinue)) {
        throw "The automatic update repair guardian is not running."
    }

    $versionMatch = [regex]::Match(
        [System.IO.File]::ReadAllText($installedScript, [System.Text.Encoding]::UTF8),
        'const VERSION = "([^"]+)"'
    )
    $version = if ($versionMatch.Success) { $versionMatch.Groups[1].Value } else { "unknown" }

    Write-Host "`nRepair succeeded: Cursor minimap $version, helper healthy, automatic update repair enabled, sign-in auto-start and watchdog healthy." -ForegroundColor Green
    Write-Host "If the current window has not recovered, press Ctrl+Shift+P and run Developer: Reload Window." -ForegroundColor Yellow
    Write-Host "Repair log: $logPath"
} catch {
    $exitCode = 1
    Write-Host "`nRepair failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Repair log: $logPath" -ForegroundColor Yellow
} finally {
    if ($transcriptStarted) {
        try {
            Stop-Transcript | Out-Null
        } catch {
        }
    }
}

exit $exitCode
