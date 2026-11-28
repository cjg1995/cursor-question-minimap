param(
    [string]$TargetDir = "",
    [string]$MainBundlePath = "",
    [switch]$SkipStop,
    [switch]$SkipAutoStart
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "maintenance-common.ps1")
if (!$SkipAutoStart) {
    & (Join-Path $PSScriptRoot "stop-maintenance.ps1") -Disable
}
$uninstallMutex = Enter-CursorPatchLock
try {

$TargetDir = Resolve-CursorWorkbenchDirCommon -RequestedTargetDir $TargetDir

$scriptName = "cursor-question-minimap.js"
$configScriptName = "cursor-question-minimap.config.js"
$targetScript = Join-Path $TargetDir $scriptName
$targetConfigScript = Join-Path $TargetDir $configScriptName
$workbenchHtml = Join-Path $TargetDir "workbench.html"
$mainBundlePath = if ($MainBundlePath) { $MainBundlePath } else { [System.IO.Path]::GetFullPath((Join-Path $TargetDir "..\..\..\workbench\workbench.desktop.main.js")) }
$bridgeMarker = "__cursorQuestionMinimapBridge"
$originalNeedle = 'revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},onFirstMessageRendered:'
$newOriginalNeedle = 'revealBubble:Bt=>{l({selectedBubbleId:Bt}),it(Bt)},onFirstMessageRendered:'
$latestOriginalNeedle = 'revealBubble:Pt=>{l({selectedBubbleId:Pt}),Ve(Pt)},onFirstMessageRendered:'
$currentOriginalNeedle = 'revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},onFirstMessageRendered:'
$updatedOriginalNeedle = 'revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},onFirstMessageRendered:'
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
$bridgePairs = @(
    @{ Bridge = $react324BundleBridgeNeedle; Original = $react324OriginalBridgeNeedle },
    @{ Bridge = $reactBundleBridgeNeedle; Original = $reactOriginalBridgeNeedle },
    @{ Bridge = $previousReact324BundleBridgeNeedle; Original = $react324OriginalBridgeNeedle },
    @{ Bridge = $previousReactBundleBridgeNeedle; Original = $reactOriginalBridgeNeedle },
    @{ Bridge = $updatedBundleBridgeNeedle; Original = $updatedOriginalNeedle },
    @{ Bridge = $previousUpdatedBundleBridgeNeedle; Original = $updatedOriginalNeedle },
    @{ Bridge = $currentBundleBridgeNeedle; Original = $currentOriginalNeedle },
    @{ Bridge = $latestBridgeNeedle; Original = $latestOriginalNeedle },
    @{ Bridge = $newBridgeNeedle; Original = $newOriginalNeedle },
    @{ Bridge = $bridgeNeedle; Original = $originalNeedle },
    @{ Bridge = $previousLatestBridgeNeedle; Original = $latestOriginalNeedle },
    @{ Bridge = $previousNewBridgeNeedle; Original = $newOriginalNeedle },
    @{ Bridge = $previousBridgeNeedle; Original = $originalNeedle }
)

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

function Unregister-HelperAutoStart {
    $runKeyPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    $runValueName = "CursorQuestionMinimapHelper"
    $watchdogTaskName = "Cursor Question Minimap Helper Watchdog"
    if (Get-ItemProperty -Path $runKeyPath -Name $runValueName -ErrorAction SilentlyContinue) {
        Remove-ItemProperty -Path $runKeyPath -Name $runValueName -Force
        Write-Host "Removed helper auto-start registration"
    }
    if (Get-ScheduledTask -TaskName $watchdogTaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $watchdogTaskName -Confirm:$false -ErrorAction Stop
        Write-Host "Removed 5-minute helper watchdog"
    }
}

if (!(Test-Path $workbenchHtml)) {
    throw "Cannot find Cursor workbench.html at: $workbenchHtml"
}

if (!$SkipAutoStart) {
    Unregister-HelperAutoStart
}

$html = Read-Utf8 -Path $workbenchHtml
$pattern = "`r?`n?<!-- Cursor Question Minimap PoC -->`r?`n<script src=`"./cursor-question-minimap\.config\.js`"></script>`r?`n<script src=`"./cursor-question-minimap\.js`" type=`"module`"></script>"
$updated = [regex]::Replace($html, $pattern, "")

if ($updated -ne $html) {
    Write-Utf8NoBom -Path $workbenchHtml -Value $updated
    Write-Host "Removed minimap injection from workbench.html"
} else {
    Write-Host "No minimap injection found in workbench.html"
}

if (Test-Path $targetScript) {
    Remove-Item -LiteralPath $targetScript -Force
    Write-Host "Removed $targetScript"
}

if (Test-Path $targetConfigScript) {
    Remove-Item -LiteralPath $targetConfigScript -Force
    Write-Host "Removed $targetConfigScript"
}

if (!$SkipStop) {
    & (Join-Path $PSScriptRoot "stop-helper.ps1")
}

if (Test-Path $mainBundlePath) {
    $mainBundle = Read-Utf8 -Path $mainBundlePath
    $removableBridgeNeedle = $null
    $replacementNeedle = $originalNeedle
    foreach ($pair in $bridgePairs) {
        if ($mainBundle.Contains($pair.Bridge)) {
            $removableBridgeNeedle = $pair.Bridge
            $replacementNeedle = $pair.Original
            break
        }
    }
    if (!$removableBridgeNeedle) {
        foreach ($candidate in $legacyBridgeNeedles) {
            if ($mainBundle.Contains($candidate)) {
                $removableBridgeNeedle = $candidate
                $replacementNeedle = $originalNeedle
                break
            }
        }
    }

    if ($removableBridgeNeedle) {
        $mainBundle = $mainBundle.Replace($removableBridgeNeedle, $replacementNeedle)
        Write-Utf8NoBom -Path $mainBundlePath -Value $mainBundle
        Write-Host "Removed minimap bridge from workbench.desktop.main.js"
    } elseif ($mainBundle.Contains($bridgeMarker)) {
        Write-Host "Found minimap bridge marker, but exact bridge text did not match; restore a backup manually if needed."
    } else {
        Write-Host "No minimap bridge found in workbench.desktop.main.js"
    }
}

Write-Host "Restart Cursor to unload the PoC."
} finally { Exit-CursorPatchLock -PatchMutex $uninstallMutex }
