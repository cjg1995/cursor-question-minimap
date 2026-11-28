# Shared lifecycle and lock for manual installation, automatic repair and uninstall.
$cursorMaintenanceConfigPath = Join-Path $PSScriptRoot ".cursor-question-minimap-maintenance.json"
$cursorWorkbenchRelPath = "resources\app\out\vs\code\electron-sandbox\workbench"

function Get-CursorInstallRoots {
    $roots = New-Object System.Collections.Generic.List[string]

    Get-Process -Name Cursor -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.Path) {
            $exeDir = Split-Path -Parent $_.Path
            if ($exeDir) { $roots.Add($exeDir) }
        }
    }

    foreach ($regPath in @(
        "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
        "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
        "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*"
    )) {
        Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue | Where-Object {
            ($_.DisplayName -and $_.DisplayName -match '^Cursor\b') -or
            ($_.Publisher -and $_.Publisher -match 'Anysphere')
        } | ForEach-Object {
            if ($_.InstallLocation) {
                $roots.Add($_.InstallLocation.TrimEnd('\', '/'))
            } elseif ($_.DisplayIcon) {
                $iconPath = ($_.DisplayIcon -split ',')[0].Trim('"')
                if ($iconPath) {
                    $iconDir = Split-Path -Parent $iconPath
                    if ($iconDir) { $roots.Add($iconDir) }
                }
            }
        }
    }

    if ($env:LOCALAPPDATA) {
        $roots.Add((Join-Path $env:LOCALAPPDATA "Programs\Cursor"))
    }
    if ($env:ProgramFiles) {
        $roots.Add((Join-Path $env:ProgramFiles "Cursor"))
    }

    $uniqueRoots = New-Object System.Collections.Generic.List[string]
    $seen = New-Object System.Collections.Generic.HashSet[string] ([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($root in $roots) {
        if (!$root) { continue }
        try { $full = [System.IO.Path]::GetFullPath($root).TrimEnd('\') } catch { continue }
        if ($seen.Add($full)) { $uniqueRoots.Add($full) }
    }
    return $uniqueRoots.ToArray()
}

function Get-CursorWorkbenchCandidates {
    $candidates = New-Object System.Collections.Generic.List[string]
    $seen = New-Object System.Collections.Generic.HashSet[string] ([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($root in (Get-CursorInstallRoots)) {
        foreach ($candidate in @(
            (Join-Path $root $cursorWorkbenchRelPath),
            (Join-Path (Join-Path $root "_") $cursorWorkbenchRelPath)
        )) {
            if ($seen.Add($candidate)) { $candidates.Add($candidate) }
        }
    }
    return $candidates.ToArray()
}

function Resolve-CursorWorkbenchDirCommon {
    param([string]$RequestedTargetDir)

    if ($RequestedTargetDir) {
        return [System.IO.Path]::GetFullPath($RequestedTargetDir)
    }

    $candidates = Get-CursorWorkbenchCandidates
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath (Join-Path $candidate "workbench.html")) {
            return [System.IO.Path]::GetFullPath($candidate)
        }
    }

    throw "Cannot locate the active Cursor workbench directory. Pass -TargetDir explicitly. Checked: $($candidates -join '; ')"
}

function Enter-CursorPatchLock {
    $digest = [System.Security.Cryptography.SHA256]::Create()
    try {
        $rootBytes = [System.Text.Encoding]::UTF8.GetBytes($PSScriptRoot.ToLowerInvariant())
        $lockId = ([System.BitConverter]::ToString($digest.ComputeHash($rootBytes))).Replace("-", "").Substring(0, 24)
    } finally { $digest.Dispose() }
    $patchMutex = New-Object System.Threading.Mutex -ArgumentList $false, "Local\CursorQuestionMinimapPatch-$lockId"
    try {
        try { $acquired = $patchMutex.WaitOne(30000) }
        catch [System.Threading.AbandonedMutexException] { $acquired = $true }
        if (!$acquired) { throw "Another Cursor minimap install/repair is still running; retry later." }
        return $patchMutex
    } catch { $patchMutex.Dispose(); throw }
}

function Exit-CursorPatchLock {
    param($PatchMutex)
    if ($PatchMutex) {
        try { $PatchMutex.ReleaseMutex() } finally { $PatchMutex.Dispose() }
    }
}

function Set-CursorMaintenanceEnabled {
    param([bool]$Enabled, [string]$TargetDir = "")
    $targets = @()
    if (Test-Path -LiteralPath $cursorMaintenanceConfigPath) {
        $previous = Get-Content -LiteralPath $cursorMaintenanceConfigPath -Raw | ConvertFrom-Json
        $targets = @($previous.targetDirs)
    }
    if ($TargetDir) {
        $targets = @([System.IO.Path]::GetFullPath($TargetDir)) + $targets
    }
    $targets += @(Get-CursorWorkbenchCandidates)
    $settings = [ordered]@{
        enabled = $Enabled
        targetDirs = @($targets | Where-Object { $_ } | Select-Object -Unique)
        pollIntervalMs = 1000
        settleMs = 2000
    }
    $settingsJson = $settings | ConvertTo-Json -Depth 4
    [System.IO.File]::WriteAllText($cursorMaintenanceConfigPath, $settingsJson, (New-Object System.Text.UTF8Encoding -ArgumentList $false))
}

function Open-CursorReadShared {
    param([string]$Path)
    return [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, ([System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete))
}

function Test-CursorFilesEqual {
    param([string]$Left, [string]$Right)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $leftStream = Open-CursorReadShared -Path $Left
    try {
        $rightStream = Open-CursorReadShared -Path $Right
        try {
            if ($leftStream.Length -ne $rightStream.Length) { return $false }
            return [BitConverter]::ToString($sha.ComputeHash($leftStream)) -eq [BitConverter]::ToString($sha.ComputeHash($rightStream))
        } finally { $rightStream.Dispose() }
    } finally { $leftStream.Dispose(); $sha.Dispose() }
}

function Save-CursorPatchBackup {
    param([string]$Path, [string]$Directory)

    # Use original bytes (including any BOM). Identical inputs share one gzip.
    [void][System.IO.Directory]::CreateDirectory($Directory)
    $inputFile = Open-CursorReadShared -Path $Path
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $temporary = $null
    try {
        $digest = [BitConverter]::ToString($sha.ComputeHash($inputFile)).Replace("-", "").ToLowerInvariant()
        $archive = Join-Path $Directory (([System.IO.Path]::GetFileName($Path)) + "." + $digest + ".bak.gz")
        if ([System.IO.File]::Exists($archive)) {
            $saved = Open-CursorReadShared -Path $archive
            try {
                $reader = [System.IO.Compression.GZipStream]::new($saved, [System.IO.Compression.CompressionMode]::Decompress)
                try { $savedDigest = [BitConverter]::ToString($sha.ComputeHash($reader)).Replace("-", "") }
                finally { $reader.Dispose() }
            } finally { $saved.Dispose() }
            if ($savedDigest -ne $digest) { throw "Invalid existing minimap backup: $archive" }
            return $archive
        }
        $inputFile.Position = 0
        $temporary = Join-Path $Directory ([guid]::NewGuid().ToString("N") + ".tmp")
        $outputFile = [System.IO.File]::Open($temporary, [System.IO.FileMode]::CreateNew)
        try {
            $gzip = [System.IO.Compression.GZipStream]::new($outputFile, [System.IO.Compression.CompressionLevel]::Optimal)
            try { $inputFile.CopyTo($gzip) } finally { $gzip.Dispose() }
        } finally { $outputFile.Dispose() }
        [System.IO.File]::Move($temporary, $archive)
        $temporary = $null
        return $archive
    } finally {
        $inputFile.Dispose()
        $sha.Dispose()
        if ($temporary -and [System.IO.File]::Exists($temporary)) { [System.IO.File]::Delete($temporary) }
    }
}

function Write-CursorPatchIfUnchanged {
    param([string]$Path, [string]$Expected, [string]$Value)
    # Refuse to overwrite a file the updater changed after our initial read.
    # FileShare.Read also excludes a concurrent updater write while we patch.
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::Read)
    try {
        $encoding = New-Object System.Text.UTF8Encoding -ArgumentList $false, $true
        $reader = New-Object System.IO.StreamReader -ArgumentList $stream, $encoding, $true, 4096, $true
        try { $current = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if ($current -cne $Expected) { throw "Cursor updated $Path during repair; retry after the update finishes." }
        $bytes = $encoding.GetBytes($Value)
        $stream.Position = 0
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.SetLength($bytes.Length)
        $stream.Flush()
    } finally { $stream.Dispose() }
}
