param(
    [string]$PidPath = (Join-Path $PSScriptRoot ".cursor-question-minimap-helper.pid")
)

$ErrorActionPreference = "Stop"
$helperScripts = @(
    (Join-Path $PSScriptRoot "cursor-question-minimap-helper.js"),
    (Join-Path $PSScriptRoot "cursor_question_minimap_helper.py")
)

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

function Find-OwnedHelperProcesses {
    try {
        return @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
            $processRecord = $_
            if (!$processRecord.CommandLine) {
                return $false
            }
            return $helperScripts | Where-Object {
                $processRecord.CommandLine.IndexOf($_, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
            }
        } | ForEach-Object {
            Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
        } | Where-Object { $_ })
    } catch {
        return @()
    }
}

$stopped = New-Object System.Collections.Generic.HashSet[int]
if (Test-Path $PidPath) {
    try {
        $pidText = Get-Content -LiteralPath $PidPath -Raw
        $pidValue = [int]$pidText
        $process = Get-OwnedHelperProcess -ProcessId $pidValue
        if ($process) {
            Stop-Process -Id $pidValue -Force
            $null = $process.WaitForExit(3000)
            [void]$stopped.Add($pidValue)
            Write-Host "Stopped helper pid $pidValue"
        } else {
            Write-Host "Helper pid $pidValue is stale or belongs to another process"
        }
    } catch {
        Write-Host "Ignoring unreadable helper pid file"
    }
}

foreach ($orphan in (Find-OwnedHelperProcesses)) {
    if ($stopped.Add($orphan.Id)) {
        Stop-Process -Id $orphan.Id -Force -ErrorAction SilentlyContinue
        $null = $orphan.WaitForExit(3000)
        Write-Host "Stopped helper pid $($orphan.Id)"
    }
}

if ($stopped.Count -eq 0 -and !(Test-Path $PidPath)) {
    Write-Host "No running helper process found"
}
Remove-Item -LiteralPath $PidPath -Force -ErrorAction SilentlyContinue
