param(
    [string]$ConfigPath = (Join-Path $PSScriptRoot "helper-config.json"),
    [string]$Python = "python",
    [string]$Node = "node"
)

$ErrorActionPreference = "Stop"

$nodeHelper = Join-Path $PSScriptRoot "cursor-question-minimap-helper.js"
$pythonHelper = Join-Path $PSScriptRoot "cursor_question_minimap_helper.py"
$helperScripts = @($nodeHelper, $pythonHelper)
$pidPath = Join-Path $PSScriptRoot ".cursor-question-minimap-helper.pid"
$stdoutLogPath = Join-Path $PSScriptRoot "cursor-question-minimap-helper.out.log"
$stderrLogPath = Join-Path $PSScriptRoot "cursor-question-minimap-helper.err.log"

function Get-OwnedHelperProcess {
    param([int]$ProcessId)

    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if (!$process) {
        return $null
    }

    try {
        $commandLine = (Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop).CommandLine
        if ($commandLine -and ($helperScripts | Where-Object {
                $commandLine.IndexOf($_, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
            })) {
            return $process
        }
    } catch {
        return $null
    }
    return $null
}

function Find-OwnedHelperProcess {
    try {
        $match = Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
            $processRecord = $_
            if (!$processRecord.CommandLine) {
                return $false
            }
            return $helperScripts | Where-Object {
                $processRecord.CommandLine.IndexOf($_, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
            }
        } | Select-Object -First 1
        if ($match) {
            return Get-Process -Id $match.ProcessId -ErrorAction SilentlyContinue
        }
    } catch {
        return $null
    }
    return $null
}

function Test-NodeBuiltinSqlite {
    param([string]$NodeExecutable)
    try {
        $null = & $NodeExecutable --disable-warning=ExperimentalWarning -e "require('node:sqlite')" 2>$null
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    }
}

function Resolve-HelperRuntime {
    if ((Test-Path -LiteralPath $nodeHelper)) {
        $nodeCommand = Get-Command $Node -ErrorAction SilentlyContinue
        if ($nodeCommand -and (Test-NodeBuiltinSqlite -NodeExecutable $nodeCommand.Source)) {
            return [pscustomobject]@{
                Executable = $nodeCommand.Source
                Arguments = ('--disable-warning=ExperimentalWarning "' + $nodeHelper + '" --config "' + $ConfigPath + '"')
                Name = "Node (node:sqlite)"
            }
        }
    }

    if ((Test-Path -LiteralPath $pythonHelper)) {
        $pythonCommand = Get-Command $Python -ErrorAction SilentlyContinue
        if ($pythonCommand) {
            return [pscustomobject]@{
                Executable = $pythonCommand.Source
                Arguments = ('-u "' + $pythonHelper + '" --config "' + $ConfigPath + '"')
                Name = "Python (sqlite3)"
            }
        }
    }

    throw "No usable Node (with node:sqlite) or Python runtime was found for the helper."
}

if (!(Test-Path -LiteralPath $ConfigPath)) {
    throw "Missing helper config: $ConfigPath"
}

$config = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
$healthUrl = "http://$($config.host):$($config.port)/health"
$supportedDrivers = @("node:sqlite", "python:sqlite3")

function Test-HelperHealth {
    try {
        $response = Invoke-RestMethod -Uri $healthUrl -Headers @{
            "X-Cursor-Question-Minimap-Token" = $config.token
        } -Method Get -TimeoutSec 2
        # Reject legacy helpers that loaded Cursor's bundled vscode-sqlite3.node
        # so the watchdog automatically replaces them and releases the DLL lock.
        return $response.status -eq "ok" -and ($supportedDrivers -contains $response.driver)
    } catch {
        return $false
    }
}

$existing = $null
if (Test-Path $pidPath) {
    try {
        $existingPid = [int](Get-Content -LiteralPath $pidPath -Raw)
        $existing = Get-OwnedHelperProcess -ProcessId $existingPid
    } catch {
        $existing = $null
    }
}
if (!$existing) {
    $existing = Find-OwnedHelperProcess
}

if (Test-HelperHealth) {
    if (!$existing) {
        $existing = Find-OwnedHelperProcess
        if ($existing) {
            Set-Content -LiteralPath $pidPath -Value $existing.Id -Encoding ASCII
        }
    }
    $runningPid = if ($existing) { $existing.Id } else { "unknown" }
    Write-Host "Helper already running with pid $runningPid"
    return
}

if ($existing) {
    Stop-Process -Id $existing.Id -Force
    $existing.WaitForExit(3000)
}
Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue

$runtime = Resolve-HelperRuntime
$process = Start-Process -FilePath $runtime.Executable -ArgumentList $runtime.Arguments -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdoutLogPath -RedirectStandardError $stderrLogPath
Set-Content -LiteralPath $pidPath -Value $process.Id -Encoding ASCII

$deadline = (Get-Date).AddSeconds(5)
do {
    Start-Sleep -Milliseconds 100
    if (Test-HelperHealth) {
        Write-Host "Started $($runtime.Name) helper with pid $($process.Id)"
        return
    }
    $process.Refresh()
    if ($process.HasExited) {
        break
    }
} while ((Get-Date) -lt $deadline)

Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
$errorTail = if (Test-Path $stderrLogPath) {
    (Get-Content -LiteralPath $stderrLogPath -Tail 8) -join " "
} else {
    "no stderr log"
}
throw "Helper failed to become healthy: $errorTail"