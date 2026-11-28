$ErrorActionPreference = "Stop"

$sourceRoot = Split-Path -Parent $PSScriptRoot
$root = Join-Path ([System.IO.Path]::GetTempPath()) ("cqmn-workbench-" + [guid]::NewGuid().ToString("N"))
$target = Join-Path $root "out\vs\code\electron-sandbox\workbench"
$mainDir = Join-Path $root "out\vs\workbench"
New-Item -ItemType Directory -Force -Path $target | Out-Null
New-Item -ItemType Directory -Force -Path $mainDir | Out-Null
$oldHtml = @"
<html><body>Workbench</body>
<!-- Cursor Question Minimap PoC -->
<script src="./cursor-question-minimap.js" type="module"></script>
</html>
"@
Set-Content -LiteralPath (Join-Path $target "workbench.html") -Value $oldHtml -Encoding UTF8
$mainJs = 'prefix revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},onFirstMessageRendered:()=>{suffix}'
Set-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Value $mainJs -Encoding UTF8

try {
    $repo = Join-Path $root "source"
    [void][IO.Directory]::CreateDirectory($repo)
    foreach ($file in @("install.ps1", "uninstall.ps1", "cursor-question-minimap.js", "maintenance-common.ps1", "bridge-cursor-3.22.ps1")) {
        Copy-Item -LiteralPath (Join-Path $sourceRoot $file) -Destination $repo
    }
    . (Join-Path $repo "bridge-cursor-3.22.ps1")
    $fixturePath = Join-Path $mainDir "workbench.desktop.main.js"
    $originalHash = (Get-FileHash -LiteralPath $fixturePath).Hash
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ($LASTEXITCODE) { throw "install.ps1 failed with exit code $LASTEXITCODE" }

    $html = Get-Content -LiteralPath (Join-Path $target "workbench.html") -Raw
    if ($html -notmatch "cursor-question-minimap\.config\.js") {
        throw "config script was not injected"
    }
    if ($html -notmatch "cursor-question-minimap\.js") {
        throw "minimap script was not injected"
    }
    if ($html.IndexOf("cursor-question-minimap.config.js") -gt $html.IndexOf("cursor-question-minimap.js")) {
        throw "config script must be loaded before minimap script"
    }
    foreach ($name in @("cursor-question-minimap.js", "cursor-question-minimap.config.js")) {
        if (!(Test-Path (Join-Path $target $name))) {
            throw "$name was not copied to the target workbench"
        }
    }
    $savedArchives = @(Get-ChildItem -LiteralPath (Join-Path $repo "backups") -Filter "workbench.desktop.main.js.*.bak.gz")
    if ($savedArchives.Count -ne 1) { throw "Expected one compressed bundle backup" }
    $sha = [Security.Cryptography.SHA256]::Create()
    $compressed = [IO.File]::OpenRead($savedArchives[0].FullName)
    try {
        $reader = [IO.Compression.GzipStream]::new($compressed, [IO.Compression.CompressionMode]::Decompress)
        try { $restoredHash = [BitConverter]::ToString($sha.ComputeHash($reader)).Replace("-", "") }
        finally { $reader.Dispose() }
    } finally { $compressed.Dispose(); $sha.Dispose() }
    if ($restoredHash -ne $originalHash) { throw "Backup failed to restore original bytes including BOM" }
    $rendererStamp = (Get-Item (Join-Path $target "cursor-question-minimap.js")).LastWriteTimeUtc
    $configStamp = (Get-Item (Join-Path $target "cursor-question-minimap.config.js")).LastWriteTimeUtc
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ((Get-Item (Join-Path $target "cursor-question-minimap.js")).LastWriteTimeUtc -ne $rendererStamp -or
        (Get-Item (Join-Path $target "cursor-question-minimap.config.js")).LastWriteTimeUtc -ne $configStamp) {
        throw "A healthy install changed renderer or config timestamps"
    }
    $patchedMain = Get-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Raw
    if ($patchedMain -notmatch "__cursorQuestionMinimapBridge") {
        throw "minimap bridge was not injected into workbench.desktop.main.js"
    }
    if ($patchedMain -notmatch "getTopVisibleHumanBubbleId") {
        throw "minimap bridge did not expose top-visible navigation"
    }
    if ($patchedMain -notmatch "getActiveHumanBubbleId") {
        throw "minimap bridge did not expose exact active-question navigation"
    }
    if ($patchedMain -notmatch "revealBubble") {
        throw "minimap bridge did not expose revealBubble navigation"
    }
    if ($patchedMain -notmatch "loadConversationFromBubble") {
        throw "minimap bridge did not request Cursor to load unloaded bubbles"
    }

    $activeBridgeFragment = 'getActiveHumanBubbleId:jt=>{const fn=ge();if(!fn)return;let Bn,Pn=-1/0;for(const En of fn.anchors)En.visualOffset<=jt&&En.visualOffset>Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},'
    $previousMain = $patchedMain.Replace($activeBridgeFragment, "")
    if ($previousMain -eq $patchedMain) {
        throw "smoke fixture could not construct the previous bridge version"
    }
    Set-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Value $previousMain -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ($LASTEXITCODE) { throw "bridge upgrade install failed with exit code $LASTEXITCODE" }
    $upgradedMain = Get-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Raw
    if ($upgradedMain -notmatch "getActiveHumanBubbleId") {
        throw "existing minimap bridge was not upgraded to exact active-question navigation"
    }

    & (Join-Path $repo "uninstall.ps1") -TargetDir $target -SkipStop -SkipAutoStart
    if ($LASTEXITCODE) { throw "uninstall.ps1 failed with exit code $LASTEXITCODE" }

    $htmlAfter = Get-Content -LiteralPath (Join-Path $target "workbench.html") -Raw
    if ($htmlAfter -match "cursor-question-minimap") {
        throw "uninstall left minimap script references in workbench.html"
    }
    foreach ($name in @("cursor-question-minimap.js", "cursor-question-minimap.config.js")) {
        if (Test-Path (Join-Path $target $name)) {
            throw "$name was not removed from the target workbench"
        }
    }
    $unpatchedMain = Get-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Raw
    if ($unpatchedMain -match "__cursorQuestionMinimapBridge") {
        throw "uninstall left minimap bridge in workbench.desktop.main.js"
    }

    $unicodeSentinel = "const unicode=/[" + [char]0xFF0C + [char]0x3002 + "]/;"
    $currentMainJs = $unicodeSentinel + 'const fixture={revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},onFirstMessageRendered:()=>{}};'
    Set-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Value $currentMainJs -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ($LASTEXITCODE) { throw "current Cursor bundle install failed with exit code $LASTEXITCODE" }
    $currentPatchedMain = [System.IO.File]::ReadAllText((Join-Path $mainDir "workbench.desktop.main.js"), [System.Text.Encoding]::UTF8)
    if ($currentPatchedMain -notmatch "getActiveHumanBubbleId" -or $currentPatchedMain -notmatch 'const Bo=_t\(\)') {
        throw "current Cursor bundle did not expose native virtual-anchor navigation"
    }
    if (!$currentPatchedMain.Contains($unicodeSentinel)) {
        throw "current Cursor bundle UTF-8 content changed during install"
    }
    & node --check (Join-Path $mainDir "workbench.desktop.main.js")
    if ($LASTEXITCODE) { throw "current Cursor bundle is not valid JavaScript after install" }
    & (Join-Path $repo "uninstall.ps1") -TargetDir $target -SkipStop -SkipAutoStart
    if ($LASTEXITCODE) { throw "current Cursor bundle uninstall failed with exit code $LASTEXITCODE" }
    $currentUnpatchedMain = [System.IO.File]::ReadAllText((Join-Path $mainDir "workbench.desktop.main.js"), [System.Text.Encoding]::UTF8)
    if ($currentUnpatchedMain -match "__cursorQuestionMinimapBridge" -or $currentUnpatchedMain -notmatch [regex]::Escape('revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},onFirstMessageRendered:')) {
        throw "current Cursor bundle was not restored after uninstall"
    }
    if (!$currentUnpatchedMain.Contains($unicodeSentinel)) {
        throw "current Cursor bundle UTF-8 content changed during uninstall"
    }
    & node --check (Join-Path $mainDir "workbench.desktop.main.js")
    if ($LASTEXITCODE) { throw "current Cursor bundle is not valid JavaScript after uninstall" }

    $updatedMainJs = $unicodeSentinel + 'const fixture={revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},onFirstMessageRendered:()=>{}};'
    Set-Content -LiteralPath (Join-Path $mainDir "workbench.desktop.main.js") -Value $updatedMainJs -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ($LASTEXITCODE) { throw "updated Cursor bundle install failed with exit code $LASTEXITCODE" }
    $updatedPatchedMain = [System.IO.File]::ReadAllText((Join-Path $mainDir "workbench.desktop.main.js"), [System.Text.Encoding]::UTF8)
    if ($updatedPatchedMain -notmatch "getActiveHumanBubbleId" -or $updatedPatchedMain -notmatch 'const eo=st\(\)' -or $updatedPatchedMain -notmatch "scrollBubbleToStart" -or $updatedPatchedMain -notmatch 'Rk\(\)\.get') {
        throw "updated Cursor bundle did not expose native transcript-anchor navigation"
    }
    if (!$updatedPatchedMain.Contains($unicodeSentinel)) {
        throw "updated Cursor bundle UTF-8 content changed during install"
    }
    & node --check (Join-Path $mainDir "workbench.desktop.main.js")
    if ($LASTEXITCODE) { throw "updated Cursor bundle is not valid JavaScript after install" }
    & (Join-Path $repo "uninstall.ps1") -TargetDir $target -SkipStop -SkipAutoStart
    if ($LASTEXITCODE) { throw "updated Cursor bundle uninstall failed with exit code $LASTEXITCODE" }
    $updatedUnpatchedMain = [System.IO.File]::ReadAllText((Join-Path $mainDir "workbench.desktop.main.js"), [System.Text.Encoding]::UTF8)
    if ($updatedUnpatchedMain -match "__cursorQuestionMinimapBridge" -or $updatedUnpatchedMain -notmatch [regex]::Escape('revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},onFirstMessageRendered:')) {
        throw "updated Cursor bundle was not restored after uninstall"
    }
    & node --check (Join-Path $mainDir "workbench.desktop.main.js")
    if ($LASTEXITCODE) { throw "updated Cursor bundle is not valid JavaScript after uninstall" }

    $reactMainJs = $unicodeSentinel + 'const fixture={revealBubble:ii=>{y({selectedBubbleId:ii}),je(ii)},onFirstMessageRendered:()=>{}};'
    $fixturePath = Join-Path $mainDir "workbench.desktop.main.js"
    Set-Content -LiteralPath $fixturePath -Value $reactMainJs -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    $reactPatched = [System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8)
    & node --check $fixturePath
    if ($LASTEXITCODE) { throw "React bridge JavaScript syntax failed" }
    & node (Join-Path $PSScriptRoot "bridge-react-contract.js") $fixturePath
    if ($LASTEXITCODE) { throw "React bridge behavior failed" }
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ([System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8) -cne $reactPatched) {
        throw "React bridge installation is not idempotent"
    }
    Set-Content -LiteralPath $fixturePath -Value $reactPatched.Replace($reactBundleBridgeNeedle, $previousReactBundleBridgeNeedle).TrimEnd() -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ([System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8) -cne $reactPatched) {
        throw "Existing React bridge was not upgraded to a pane-scoped registry"
    }
    & (Join-Path $repo "uninstall.ps1") -TargetDir $target -SkipStop -SkipAutoStart
    if ([System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8).Trim() -cne $reactMainJs) {
        throw "React bridge uninstall did not restore the original bundle"
    }

    $react324MainJs = $unicodeSentinel + 'const fixture={revealBubble:Gn=>{y({selectedBubbleId:Gn}),et(Gn)},onFirstMessageRendered:()=>{}};'
    Set-Content -LiteralPath $fixturePath -Value $react324MainJs -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    $react324Patched = [System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8)
    & node --check $fixturePath
    if ($LASTEXITCODE) { throw "Cursor 3.24 bridge JavaScript syntax failed" }
    & node (Join-Path $PSScriptRoot "bridge-react-contract.js") $fixturePath '3.24'
    if ($LASTEXITCODE) { throw "Cursor 3.24 bridge behavior failed" }
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ([System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8) -cne $react324Patched) {
        throw "Cursor 3.24 bridge installation is not idempotent"
    }
    Set-Content -LiteralPath $fixturePath -Value $react324Patched.Replace($react324BundleBridgeNeedle, $previousReact324BundleBridgeNeedle).TrimEnd() -Encoding UTF8
    & (Join-Path $repo "install.ps1") -TargetDir $target -SkipStart -SkipAutoStart
    if ([System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8) -cne $react324Patched) {
        throw "Existing Cursor 3.24 bridge was not upgraded to a pane-scoped registry"
    }
    & (Join-Path $repo "uninstall.ps1") -TargetDir $target -SkipStop -SkipAutoStart
    if ([System.IO.File]::ReadAllText($fixturePath, [System.Text.Encoding]::UTF8).Trim() -cne $react324MainJs) {
        throw "Cursor 3.24 bridge uninstall did not restore the original bundle"
    }

    Write-Host "PASS install smoke test"
} finally {
    $resolvedRoot = [System.IO.Path]::GetFullPath($root)
    $tempPrefix = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\cqmn-workbench-'
    if (!$resolvedRoot.StartsWith($tempPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to remove a fixture outside the expected temporary directory"
    }
    Remove-Item -LiteralPath $resolvedRoot -Recurse -Force -ErrorAction SilentlyContinue
}
