param(
    [string]$TargetDir = "",
    [string]$MainBundlePath = "",
    [switch]$SkipStart,
    [switch]$SkipAutoStart
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "maintenance-common.ps1")
$installMutex = Enter-CursorPatchLock
try {

$TargetDir = Resolve-CursorWorkbenchDirCommon -RequestedTargetDir $TargetDir

$scriptName = "cursor-question-minimap.js"
$configScriptName = "cursor-question-minimap.config.js"
$sourceScript = Join-Path $PSScriptRoot $scriptName
$targetScript = Join-Path $TargetDir $scriptName
$targetConfigScript = Join-Path $TargetDir $configScriptName
$workbenchHtml = Join-Path $TargetDir "workbench.html"
$mainBundlePath = if ($MainBundlePath) { $MainBundlePath } else { [System.IO.Path]::GetFullPath((Join-Path $TargetDir "..\..\..\workbench\workbench.desktop.main.js")) }
$backupDir = Join-Path $PSScriptRoot "backups"
$helperConfigPath = Join-Path $PSScriptRoot "helper-config.json"
$cursorDbPath = Join-Path $env:APPDATA "Cursor\User\globalStorage\state.vscdb"
$bridgeMarker = "__cursorQuestionMinimapBridge"
$originalBridgeNeedle = 'revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},onFirstMessageRendered:'
$newOriginalBridgeNeedle = 'revealBubble:Bt=>{l({selectedBubbleId:Bt}),it(Bt)},onFirstMessageRendered:'
$latestOriginalBridgeNeedle = 'revealBubble:Pt=>{l({selectedBubbleId:Pt}),Ve(Pt)},onFirstMessageRendered:'
$currentOriginalBridgeNeedle = 'revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},onFirstMessageRendered:'
$updatedOriginalBridgeNeedle = 'revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},onFirstMessageRendered:'
$legacyBridgeNeedles = @(
    'revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},questionMinimapBridge:(()=>{try{const Yt=o(),Zt=Yt?.fullConversationHeadersOnly??[],Qt=Yt?.conversationMap??{},_n=Zt.filter(wn=>wn.type===gl.HUMAN&&wn.grouping?.isSimulatedMsg!==!0).map((wn,jt)=>{const fn=Qt[wn.bubbleId],Bn=(fn?.text??wn.text??"").trim();return{bubbleId:wn.bubbleId,index:jt,text:Bn}}).filter(wn=>wn.bubbleId&&wn.text),wn={composerId:Yt?.composerId??"",selectedBubbleId:Yt?.selectedBubbleId??"",messages:_n,revealBubble:jt=>{a({selectedBubbleId:jt}),Oe(jt)},getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},isWithinBottomThreshold:jt=>{const{scrollTop:fn}=pe.getCurrentScrollPosition(),{height:Bn,scrollHeight:Pn}=pe.getScrollDimensions();return Pn<=Bn?!0:fn>=Pn-Bn-jt}};window.__cursorQuestionMinimapBridge=wn;window.__cursorQuestionMinimapReceiveConversation?.(wn)}catch{};return void 0})(),onFirstMessageRendered:'
)
$bridgeNeedle = 'revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},questionMinimapBridge:(()=>{try{const Yt=o(),Zt=Yt?.fullConversationHeadersOnly??[],Qt=Yt?.conversationMap??{},_n=Zt.filter(wn=>wn.type===gl.HUMAN&&wn.grouping?.isSimulatedMsg!==!0).map((wn,jt)=>{const fn=Qt[wn.bubbleId],Bn=(fn?.text??wn.text??"").trim();return{bubbleId:wn.bubbleId,index:jt,text:Bn}}).filter(wn=>wn.bubbleId&&wn.text),wn={composerId:Yt?.composerId??"",selectedBubbleId:Yt?.selectedBubbleId??"",messages:_n,revealBubble:jt=>{const fn=()=>{a({selectedBubbleId:jt}),Oe(jt)};try{const Bn=e.composerDataService.loadConversationFromBubble(s(),jt);Bn?.then?Bn.then(fn,fn):fn()}catch{fn()}},getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},isWithinBottomThreshold:jt=>{const{scrollTop:fn}=pe.getCurrentScrollPosition(),{height:Bn,scrollHeight:Pn}=pe.getScrollDimensions();return Pn<=Bn?!0:fn>=Pn-Bn-jt}};window.__cursorQuestionMinimapBridge=wn;window.__cursorQuestionMinimapReceiveConversation?.(wn)}catch{};return void 0})(),onFirstMessageRendered:'
$newBridgeNeedle = 'revealBubble:Bt=>{l({selectedBubbleId:Bt}),it(Bt)},questionMinimapBridge:(()=>{try{const Bt=a(),Ut=Bt?.fullConversationHeadersOnly??[],An=Bt?.conversationMap??{},Wn=Ut.filter(yn=>yn.type===fo.HUMAN&&yn.grouping?.isSimulatedMsg!==!0).map((yn,vi)=>{const $n=An[yn.bubbleId],_i=($n?.text??yn.text??"").trim();return{bubbleId:yn.bubbleId,index:vi,text:_i}}).filter(yn=>yn.bubbleId&&yn.text),yn={composerId:Bt?.composerId??"",selectedBubbleId:Bt?.selectedBubbleId??"",messages:Wn,revealBubble:vi=>{const $n=()=>{l({selectedBubbleId:vi}),it(vi)};try{const _i=e.composerDataService.loadConversationFromBubble(o(),vi);_i?.then?_i.then($n,$n):$n()}catch{$n()}},getTopVisibleHumanBubbleId:()=>{const vi=Te();if(!vi)return;let $n,_i=1/0;for(const $i of vi.anchors)$i.visualOffset>=0&&$i.visualOffset<_i&&(_i=$i.visualOffset,$n=$i.bubbleId);return $n},isWithinBottomThreshold:vi=>{const{scrollTop:$n}=ve.getCurrentScrollPosition(),{height:_i,scrollHeight:$i}=ve.getScrollDimensions();return $i<=_i?!0:$n>=$i-_i-vi}};window.__cursorQuestionMinimapBridge=yn;window.__cursorQuestionMinimapReceiveConversation?.(yn)}catch{};return void 0})(),onFirstMessageRendered:'
$latestBridgeNeedle = 'revealBubble:Pt=>{l({selectedBubbleId:Pt}),Ve(Pt)},questionMinimapBridge:(()=>{try{const Pt=a(),nn=Pt?.fullConversationHeadersOnly??[],qn=Pt?.conversationMap??{},ri=nn.filter(mn=>mn.type===Vs.HUMAN&&mn.grouping?.isSimulatedMsg!==!0).map((mn,Pn)=>{const Sn=qn[mn.bubbleId],ai=(Sn?.text??mn.text??"").trim();return{bubbleId:mn.bubbleId,index:Pn,text:ai}}).filter(mn=>mn.bubbleId&&mn.text),mn={composerId:Pt?.composerId??"",selectedBubbleId:Pt?.selectedBubbleId??"",messages:ri,revealBubble:Pn=>{const Sn=()=>{l({selectedBubbleId:Pn}),Ve(Pn)};try{const ai=e.composerDataService.loadConversationFromBubble(o(),Pn);ai?.then?ai.then(Sn,Sn):Sn()}catch{Sn()}},getTopVisibleHumanBubbleId:()=>{const Pn=ke();if(!Pn)return;let Sn,ai=1/0;for(const bi of Pn.anchors)bi.visualOffset>=0&&bi.visualOffset<ai&&(ai=bi.visualOffset,Sn=bi.bubbleId);return Sn},isWithinBottomThreshold:Pn=>{const{scrollTop:Sn}=pe.getCurrentScrollPosition(),{height:ai,scrollHeight:bi}=pe.getScrollDimensions();return bi<=ai?!0:Sn>=bi-ai-Pn}};window.__cursorQuestionMinimapBridge=mn;window.__cursorQuestionMinimapReceiveConversation?.(mn)}catch{};return void 0})(),onFirstMessageRendered:'
$previousBridgeNeedle = $bridgeNeedle
$previousNewBridgeNeedle = $newBridgeNeedle
$previousLatestBridgeNeedle = $latestBridgeNeedle
$bridgeNeedle = $previousBridgeNeedle.Replace('getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn}', 'getActiveHumanBubbleId:jt=>{const fn=ge();if(!fn)return;let Bn,Pn=-1/0;for(const En of fn.anchors)En.visualOffset<=jt&&En.visualOffset>Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn}')
$newBridgeNeedle = $previousNewBridgeNeedle.Replace('getTopVisibleHumanBubbleId:()=>{const vi=Te();if(!vi)return;let $n,_i=1/0;for(const $i of vi.anchors)$i.visualOffset>=0&&$i.visualOffset<_i&&(_i=$i.visualOffset,$n=$i.bubbleId);return $n}', 'getActiveHumanBubbleId:vi=>{const $n=Te();if(!$n)return;let _i,$i=-1/0;for(const Ji of $n.anchors)Ji.visualOffset<=vi&&Ji.visualOffset>$i&&($i=Ji.visualOffset,_i=Ji.bubbleId);return _i},getTopVisibleHumanBubbleId:()=>{const vi=Te();if(!vi)return;let $n,_i=1/0;for(const $i of vi.anchors)$i.visualOffset>=0&&$i.visualOffset<_i&&(_i=$i.visualOffset,$n=$i.bubbleId);return $n}')
$latestBridgeNeedle = $previousLatestBridgeNeedle.Replace('getTopVisibleHumanBubbleId:()=>{const Pn=ke();if(!Pn)return;let Sn,ai=1/0;for(const bi of Pn.anchors)bi.visualOffset>=0&&bi.visualOffset<ai&&(ai=bi.visualOffset,Sn=bi.bubbleId);return Sn}', 'getActiveHumanBubbleId:Pn=>{const Sn=ke();if(!Sn)return;let ai,bi=-1/0;for(const _i of Sn.anchors)_i.visualOffset<=Pn&&_i.visualOffset>bi&&(bi=_i.visualOffset,ai=_i.bubbleId);return ai},getTopVisibleHumanBubbleId:()=>{const Pn=ke();if(!Pn)return;let Sn,ai=1/0;for(const bi of Pn.anchors)bi.visualOffset>=0&&bi.visualOffset<ai&&(ai=bi.visualOffset,Sn=bi.bubbleId);return Sn}')
$currentBundleBridgeNeedle = 'revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},questionMinimapBridge:(()=>{try{const On=y(),Rn=On?.fullConversationHeadersOnly??P()??[],Gi=On?.conversationMap??{},$r=Rn.filter(Wr=>Wr.type===Us.HUMAN&&Wr.grouping?.isSimulatedMsg!==!0).map((Wr,xs)=>{const Bo=Gi[Wr.bubbleId],Mc=(Bo?.text??Wr.text??"").trim();return{bubbleId:Wr.bubbleId,index:xs,text:Mc}}).filter(Wr=>Wr.bubbleId&&Wr.text),Wr={composerId:On?.composerId??"",selectedBubbleId:On?.selectedBubbleId??"",messages:$r,revealBubble:xs=>{const Bo=()=>{w({selectedBubbleId:xs}),Ce(xs)};try{const Mc=e.composerDataService.loadConversationFromBubble(_(),xs);Mc?.then?Mc.then(Bo,Bo):Bo()}catch{Bo()}},getActiveHumanBubbleId:xs=>{const Bo=_t();if(!Bo)return;let Mc,Ko=-1/0;for(const Yc of Bo.anchors)Yc.visualOffset<=xs&&Yc.visualOffset>Ko&&(Ko=Yc.visualOffset,Mc=Yc.bubbleId);return Mc},getTopVisibleHumanBubbleId:()=>{const xs=_t();if(!xs)return;let Bo,Mc=1/0;for(const Ko of xs.anchors)Ko.visualOffset>=0&&Ko.visualOffset<Mc&&(Mc=Ko.visualOffset,Bo=Ko.bubbleId);return Bo},isWithinBottomThreshold:xs=>{const Bo=le();return Bo?Bo.scrollHeight<=Bo.clientHeight||Bo.scrollTop>=Bo.scrollHeight-Bo.clientHeight-xs:!0}};window.__cursorQuestionMinimapBridge=Wr;window.__cursorQuestionMinimapReceiveConversation?.(Wr)}catch{};return void 0})(),onFirstMessageRendered:'
$updatedBundleBridgeNeedle = 'revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},questionMinimapBridge:(()=>{try{const Hn=y(),gi=Hn?.fullConversationHeadersOnly??N()??[],Zi=Hn?.conversationMap??{},Vr=gi.filter(Xs=>Xs.type===zs.HUMAN&&Xs.grouping?.isSimulatedMsg!==!0).map((Xs,ys)=>{const eo=Zi[Xs.bubbleId],Qo=(eo?.text??Xs.text??"").trim();return{bubbleId:Xs.bubbleId,index:ys,text:Qo}}).filter(Xs=>Xs.bubbleId&&Xs.text),Xs={composerId:Hn?.composerId??"",selectedBubbleId:Hn?.selectedBubbleId??"",messages:Vr,revealBubble:ys=>{const eo=()=>{w({selectedBubbleId:ys}),Ae(ys)};try{const Qo=e.composerDataService.loadConversationFromBubble(b(),ys);Qo?.then?Qo.then(eo,eo):eo()}catch{eo()}},getActiveHumanBubbleId:ys=>{const eo=st();if(!eo)return;let Qo,mo=-1/0;for(const kl of eo.anchors)kl.visualOffset<=ys&&kl.visualOffset>mo&&(mo=kl.visualOffset,Qo=kl.bubbleId);return Qo},getTopVisibleHumanBubbleId:()=>{const ys=st();if(!ys)return;let eo,Qo=1/0;for(const mo of ys.anchors)mo.visualOffset>=0&&mo.visualOffset<Qo&&(Qo=mo.visualOffset,eo=mo.bubbleId);return eo},isWithinBottomThreshold:ys=>{const eo=le();return eo?eo.scrollHeight<=eo.clientHeight||eo.scrollTop>=eo.scrollHeight-eo.clientHeight-ys:!0}};window.__cursorQuestionMinimapBridge=Xs;window.__cursorQuestionMinimapReceiveConversation?.(Xs)}catch{};return void 0})(),onFirstMessageRendered:'
$previousUpdatedBundleBridgeNeedle = $updatedBundleBridgeNeedle
$updatedBundleBridgeNeedle = $previousUpdatedBundleBridgeNeedle.Replace(
    'revealBubble:ys=>{const eo=()=>{w({selectedBubbleId:ys}),Ae(ys)};try{const Qo=e.composerDataService.loadConversationFromBubble(b(),ys);Qo?.then?Qo.then(eo,eo):eo()}catch{eo()}},getActiveHumanBubbleId:',
    'revealBubble:ys=>{const eo=()=>{w({selectedBubbleId:ys}),Ae(ys)};try{const Qo=e.composerDataService.loadConversationFromBubble(b(),ys);return Qo?.then?Qo.then(eo,eo):eo()}catch{return eo()}},scrollBubbleToStart:ys=>{const eo=Rk().get(ys);return eo===void 0?!1:(oe.scroll.to({target:{rowIndex:eo},align:"start",source:"user"}),!0)},getActiveHumanBubbleId:'
)
. (Join-Path $PSScriptRoot "bridge-cursor-3.22.ps1")
$currentBridgeNeedles = @($react324BundleBridgeNeedle, $reactBundleBridgeNeedle, $updatedBundleBridgeNeedle, $currentBundleBridgeNeedle, $bridgeNeedle, $newBridgeNeedle, $latestBridgeNeedle)
$bridgeUpgradePairs = @(
    @{ Previous = $previousReact324BundleBridgeNeedle; Current = $react324BundleBridgeNeedle },
    @{ Previous = $previousReactBundleBridgeNeedle; Current = $reactBundleBridgeNeedle },
    @{ Previous = $previousUpdatedBundleBridgeNeedle; Current = $updatedBundleBridgeNeedle },
    @{ Previous = $previousLatestBridgeNeedle; Current = $latestBridgeNeedle },
    @{ Previous = $previousNewBridgeNeedle; Current = $newBridgeNeedle },
    @{ Previous = $previousBridgeNeedle; Current = $bridgeNeedle }
)

function Get-BridgePatch {
    param([string]$Bundle)

    $patches = @(
        @{ Original = $react324OriginalBridgeNeedle; Bridge = $react324BundleBridgeNeedle },
        @{ Original = $reactOriginalBridgeNeedle; Bridge = $reactBundleBridgeNeedle },
        @{ Original = $updatedOriginalBridgeNeedle; Bridge = $updatedBundleBridgeNeedle },
        @{ Original = $currentOriginalBridgeNeedle; Bridge = $currentBundleBridgeNeedle },
        @{ Original = $latestOriginalBridgeNeedle; Bridge = $latestBridgeNeedle },
        @{ Original = $newOriginalBridgeNeedle; Bridge = $newBridgeNeedle },
        @{ Original = $originalBridgeNeedle; Bridge = $bridgeNeedle }
    )

    foreach ($patch in $patches) {
        if ($Bundle.Contains($patch.Original)) {
            return $patch
        }
    }

    return $null
}

function Write-Utf8NoBom {
    param(
        [string]$Path,
        [string]$Value
    )

    $encoding = New-Object System.Text.UTF8Encoding -ArgumentList $false
    [System.IO.File]::WriteAllText($Path, $Value, $encoding)
}

function Read-Utf8 {
    param([string]$Path)

    $encoding = New-Object System.Text.UTF8Encoding -ArgumentList $false, $true
    return [System.IO.File]::ReadAllText($Path, $encoding)
}

function Get-OrCreateHelperConfig {
    if (Test-Path $helperConfigPath) {
        return Get-Content -LiteralPath $helperConfigPath -Raw | ConvertFrom-Json
    }

    $config = [ordered]@{
        host = "127.0.0.1"
        port = 38457
        token = ([guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N"))
        cursorGlobalStorageDb = $cursorDbPath
    }
    $json = $config | ConvertTo-Json -Depth 4
    Write-Utf8NoBom -Path $helperConfigPath -Value $json
    return $json | ConvertFrom-Json
}

function Register-HelperAutoStart {
    param([string]$ConfigPath)

    $runKeyPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    $runValueName = "CursorQuestionMinimapHelper"
    $powershellExe = (Get-Command powershell.exe -ErrorAction Stop).Source
    $startHelperPath = Join-Path $PSScriptRoot "start-services.ps1"
    $command = '"' + $powershellExe + '" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' +
        $startHelperPath + '" -ConfigPath "' + $ConfigPath + '"'

    New-Item -Path $runKeyPath -Force | Out-Null
    New-ItemProperty -Path $runKeyPath -Name $runValueName -Value $command -PropertyType String -Force | Out-Null
    Write-Host "Registered helper and update guardian auto-start for Windows sign-in"
}

function Register-HelperWatchdog {
    $watchdogTaskName = "Cursor Question Minimap Helper Watchdog"
    $wscriptExe = Join-Path $env:SystemRoot "System32\wscript.exe"
    $hiddenLauncherPath = Join-Path $PSScriptRoot "start-helper-hidden.vbs"
    if (!(Test-Path -LiteralPath $hiddenLauncherPath)) {
        throw "Missing hidden helper launcher: $hiddenLauncherPath"
    }
    $arguments = '//B //Nologo "' + $hiddenLauncherPath + '"'
    $action = New-ScheduledTaskAction -Execute $wscriptExe -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
        -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)

    Register-ScheduledTask -TaskName $watchdogTaskName -Action $action -Trigger $trigger -Settings $settings `
        -Description "Keeps the Cursor minimap helper and automatic update repair guardian running." -Force | Out-Null
    Write-Host "Registered 5-minute helper and update guardian watchdog"
}

$block = @"

<!-- Cursor Question Minimap PoC -->
<script src="./cursor-question-minimap.config.js"></script>
<script src="./cursor-question-minimap.js" type="module"></script>
"@


if (!(Test-Path $sourceScript)) {
    throw "Missing source script: $sourceScript"
}

if (!(Test-Path $workbenchHtml)) {
    throw "Cannot find Cursor workbench.html at: $workbenchHtml"
}

if (!(Test-Path -LiteralPath $targetScript) -or
    !(Test-CursorFilesEqual -Left $sourceScript -Right $targetScript)) {
    Copy-Item -LiteralPath $sourceScript -Destination $targetScript -Force
}

$helperConfig = Get-OrCreateHelperConfig
if (!$SkipAutoStart) {
    Set-CursorMaintenanceEnabled -Enabled $true -TargetDir $TargetDir
    Register-HelperAutoStart -ConfigPath $helperConfigPath
    Register-HelperWatchdog
}
$baseUrl = "http://$($helperConfig.host):$($helperConfig.port)"
$diagnosticsOption = if ($helperConfig.layoutDiagnostics -is [bool] -and $helperConfig.layoutDiagnostics) { ", layoutDiagnostics: true" } else { "" }
$configJs = @"
window.__cursorQuestionMinimapHelper = {
  baseUrl: "$baseUrl",
  token: "$($helperConfig.token)"$diagnosticsOption
};
"@
if (!(Test-Path -LiteralPath $targetConfigScript) -or (Read-Utf8 -Path $targetConfigScript) -cne $configJs) {
    Write-Utf8NoBom -Path $targetConfigScript -Value $configJs
}

$html = Read-Utf8 -Path $workbenchHtml
$originalHtml = $html
$oldBlockPattern = "`r?`n?<!-- Cursor Question Minimap PoC -->`r?`n<script src=`"./cursor-question-minimap\.js`" type=`"module`"></script>"
$html = [regex]::Replace($html, $oldBlockPattern, "")

if ($html -notmatch [regex]::Escape($configScriptName) -or $html -notmatch [regex]::Escape($scriptName)) {
    if ($html -notmatch "</html>") {
        throw "Cannot find </html> injection point in $workbenchHtml"
    }
    $backupHtml = Save-CursorPatchBackup -Path $workbenchHtml -Directory $backupDir
    $html = $html -replace "</html>", "$block`r`n</html>"
    Write-CursorPatchIfUnchanged -Path $workbenchHtml -Expected $originalHtml -Value $html
    Write-Host "Injected minimap scripts into workbench.html"
    Write-Host "Backup written to $backupHtml"
} else {
    Write-Host "workbench.html already references $scriptName"
}

if (Test-Path $mainBundlePath) {
    $mainBundle = Read-Utf8 -Path $mainBundlePath
    $replacement = $null
    $action = "Injected"
    if ($mainBundle.Contains($bridgeMarker)) {
        $alreadyCurrent = $false
        foreach ($candidate in $currentBridgeNeedles) {
            if ($mainBundle.Contains($candidate)) { $alreadyCurrent = $true; break }
        }
        if ($alreadyCurrent) {
            Write-Host "workbench.desktop.main.js already contains the current minimap bridge"
        } else {
            $action = "Updated"
            foreach ($pair in $bridgeUpgradePairs) {
                if ($mainBundle.Contains($pair.Previous)) {
                    $replacement = @{ Original = $pair.Previous; Bridge = $pair.Current }
                    break
                }
            }
            if (!$replacement) {
                foreach ($candidate in $legacyBridgeNeedles) {
                    if ($mainBundle.Contains($candidate)) {
                        $replacement = @{ Original = $candidate; Bridge = $bridgeNeedle }
                        break
                    }
                }
            }
            if (!$replacement) { Write-Host "workbench.desktop.main.js contains an unknown minimap bridge" }
        }
    } else {
        $replacement = Get-BridgePatch -Bundle $mainBundle
        if (!$replacement) { Write-Host "Could not find minimap bridge injection point in workbench.desktop.main.js; continuing without bridge" }
    }
    if ($replacement) {
        $backupMain = Save-CursorPatchBackup -Path $mainBundlePath -Directory $backupDir
        $patched = $mainBundle.Replace($replacement.Original, $replacement.Bridge)
        Write-CursorPatchIfUnchanged -Path $mainBundlePath -Expected $mainBundle -Value $patched
        Write-Host "$action minimap bridge in workbench.desktop.main.js"
        Write-Host "Backup written to $backupMain"
    }
} else {
    Write-Host "No workbench.desktop.main.js found at $mainBundlePath; continuing without bridge"
}

if (!$SkipStart) {
    & (Join-Path $PSScriptRoot "start-services.ps1") -ConfigPath $helperConfigPath
}

Write-Host "Minimap renderer and helper configuration are current in $TargetDir"
Write-Host "Restart Cursor to load the PoC."
} finally { Exit-CursorPatchLock -PatchMutex $installMutex }
