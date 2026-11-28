#!/usr/bin/env node
"use strict";

// Cross-platform Cursor workbench patcher, backup manager, and bridge catalog.
// Shared by macOS shell scripts and the non-Windows update guardian; keeps the
// exact same backup format (.bak.gz) and bridge adapters as install.ps1.
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { execFileSync } = require("node:child_process");

const RENDERER_NAME = "cursor-question-minimap.js";
const CONFIG_SCRIPT_NAME = "cursor-question-minimap.config.js";
const BRIDGE_MARKER = "__cursorQuestionMinimapBridge";
const MAC_WORKBENCH_REL = path.join("Contents", "Resources", "app", "out", "vs", "code", "electron-sandbox", "workbench");
const WIN_WORKBENCH_REL = path.join("resources", "app", "out", "vs", "code", "electron-sandbox", "workbench");

function buildBridgeCatalog() {
  const originalNeedle = "revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},onFirstMessageRendered:";
  const newOriginalNeedle = "revealBubble:Bt=>{l({selectedBubbleId:Bt}),it(Bt)},onFirstMessageRendered:";
  const latestOriginalNeedle = "revealBubble:Pt=>{l({selectedBubbleId:Pt}),Ve(Pt)},onFirstMessageRendered:";
  const currentOriginalNeedle = "revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},onFirstMessageRendered:";
  const updatedOriginalNeedle = "revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},onFirstMessageRendered:";

  const legacyBridgeNeedles = [
    'revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},questionMinimapBridge:(()=>{try{const Yt=o(),Zt=Yt?.fullConversationHeadersOnly??[],Qt=Yt?.conversationMap??{},_n=Zt.filter(wn=>wn.type===gl.HUMAN&&wn.grouping?.isSimulatedMsg!==!0).map((wn,jt)=>{const fn=Qt[wn.bubbleId],Bn=(fn?.text??wn.text??"").trim();return{bubbleId:wn.bubbleId,index:jt,text:Bn}}).filter(wn=>wn.bubbleId&&wn.text),wn={composerId:Yt?.composerId??"",selectedBubbleId:Yt?.selectedBubbleId??"",messages:_n,revealBubble:jt=>{a({selectedBubbleId:jt}),Oe(jt)},getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},isWithinBottomThreshold:jt=>{const{scrollTop:fn}=pe.getCurrentScrollPosition(),{height:Bn,scrollHeight:Pn}=pe.getScrollDimensions();return Pn<=Bn?!0:fn>=Pn-Bn-jt}};window.__cursorQuestionMinimapBridge=wn;window.__cursorQuestionMinimapReceiveConversation?.(wn)}catch{};return void 0})(),onFirstMessageRendered:',
  ];

  const previousBridgeNeedle = 'revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},questionMinimapBridge:(()=>{try{const Yt=o(),Zt=Yt?.fullConversationHeadersOnly??[],Qt=Yt?.conversationMap??{},_n=Zt.filter(wn=>wn.type===gl.HUMAN&&wn.grouping?.isSimulatedMsg!==!0).map((wn,jt)=>{const fn=Qt[wn.bubbleId],Bn=(fn?.text??wn.text??"").trim();return{bubbleId:wn.bubbleId,index:jt,text:Bn}}).filter(wn=>wn.bubbleId&&wn.text),wn={composerId:Yt?.composerId??"",selectedBubbleId:Yt?.selectedBubbleId??"",messages:_n,revealBubble:jt=>{const fn=()=>{a({selectedBubbleId:jt}),Oe(jt)};try{const Bn=e.composerDataService.loadConversationFromBubble(s(),jt);Bn?.then?Bn.then(fn,fn):fn()}catch{fn()}},getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},isWithinBottomThreshold:jt=>{const{scrollTop:fn}=pe.getCurrentScrollPosition(),{height:Bn,scrollHeight:Pn}=pe.getScrollDimensions();return Pn<=Bn?!0:fn>=Pn-Bn-jt}};window.__cursorQuestionMinimapBridge=wn;window.__cursorQuestionMinimapReceiveConversation?.(wn)}catch{};return void 0})(),onFirstMessageRendered:';
  const previousNewBridgeNeedle = 'revealBubble:Bt=>{l({selectedBubbleId:Bt}),it(Bt)},questionMinimapBridge:(()=>{try{const Bt=a(),Ut=Bt?.fullConversationHeadersOnly??[],An=Bt?.conversationMap??{},Wn=Ut.filter(yn=>yn.type===fo.HUMAN&&yn.grouping?.isSimulatedMsg!==!0).map((yn,vi)=>{const $n=An[yn.bubbleId],_i=($n?.text??yn.text??"").trim();return{bubbleId:yn.bubbleId,index:vi,text:_i}}).filter(yn=>yn.bubbleId&&yn.text),yn={composerId:Bt?.composerId??"",selectedBubbleId:Bt?.selectedBubbleId??"",messages:Wn,revealBubble:vi=>{const $n=()=>{l({selectedBubbleId:vi}),it(vi)};try{const _i=e.composerDataService.loadConversationFromBubble(o(),vi);_i?.then?_i.then($n,$n):$n()}catch{$n()}},getTopVisibleHumanBubbleId:()=>{const vi=Te();if(!vi)return;let $n,_i=1/0;for(const $i of vi.anchors)$i.visualOffset>=0&&$i.visualOffset<_i&&(_i=$i.visualOffset,$n=$i.bubbleId);return $n},isWithinBottomThreshold:vi=>{const{scrollTop:$n}=ve.getCurrentScrollPosition(),{height:_i,scrollHeight:$i}=ve.getScrollDimensions();return $i<=_i?!0:$n>=$i-_i-vi}};window.__cursorQuestionMinimapBridge=yn;window.__cursorQuestionMinimapReceiveConversation?.(yn)}catch{};return void 0})(),onFirstMessageRendered:';
  const previousLatestBridgeNeedle = 'revealBubble:Pt=>{l({selectedBubbleId:Pt}),Ve(Pt)},questionMinimapBridge:(()=>{try{const Pt=a(),nn=Pt?.fullConversationHeadersOnly??[],qn=Pt?.conversationMap??{},ri=nn.filter(mn=>mn.type===Vs.HUMAN&&mn.grouping?.isSimulatedMsg!==!0).map((mn,Pn)=>{const Sn=qn[mn.bubbleId],ai=(Sn?.text??mn.text??"").trim();return{bubbleId:mn.bubbleId,index:Pn,text:ai}}).filter(mn=>mn.bubbleId&&mn.text),mn={composerId:Pt?.composerId??"",selectedBubbleId:Pt?.selectedBubbleId??"",messages:ri,revealBubble:Pn=>{const Sn=()=>{l({selectedBubbleId:Pn}),Ve(Pn)};try{const ai=e.composerDataService.loadConversationFromBubble(o(),Pn);ai?.then?ai.then(Sn,Sn):Sn()}catch{Sn()}},getTopVisibleHumanBubbleId:()=>{const Pn=ke();if(!Pn)return;let Sn,ai=1/0;for(const bi of Pn.anchors)bi.visualOffset>=0&&bi.visualOffset<ai&&(ai=bi.visualOffset,Sn=bi.bubbleId);return Sn},isWithinBottomThreshold:Pn=>{const{scrollTop:Sn}=pe.getCurrentScrollPosition(),{height:ai,scrollHeight:bi}=pe.getScrollDimensions();return bi<=ai?!0:Sn>=bi-ai-Pn}};window.__cursorQuestionMinimapBridge=mn;window.__cursorQuestionMinimapReceiveConversation?.(mn)}catch{};return void 0})(),onFirstMessageRendered:';

  const bridgeNeedle = previousBridgeNeedle.replace(
    "getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn}",
    "getActiveHumanBubbleId:jt=>{const fn=ge();if(!fn)return;let Bn,Pn=-1/0;for(const En of fn.anchors)En.visualOffset<=jt&&En.visualOffset>Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn},getTopVisibleHumanBubbleId:()=>{const jt=ge();if(!jt)return;const{height:fn}=pe.getScrollDimensions();let Bn,Pn=1/0;for(const En of jt.anchors)En.visualOffset>=0&&En.visualOffset<=fn&&En.visualOffset<Pn&&(Pn=En.visualOffset,Bn=En.bubbleId);return Bn}",
  );
  const newBridgeNeedle = previousNewBridgeNeedle.replace(
    "getTopVisibleHumanBubbleId:()=>{const vi=Te();if(!vi)return;let $n,_i=1/0;for(const $i of vi.anchors)$i.visualOffset>=0&&$i.visualOffset<_i&&(_i=$i.visualOffset,$n=$i.bubbleId);return $n}",
    "getActiveHumanBubbleId:vi=>{const $n=Te();if(!$n)return;let _i,$i=-1/0;for(const Ji of $n.anchors)Ji.visualOffset<=vi&&Ji.visualOffset>$i&&($i=Ji.visualOffset,_i=Ji.bubbleId);return _i},getTopVisibleHumanBubbleId:()=>{const vi=Te();if(!vi)return;let $n,_i=1/0;for(const $i of vi.anchors)$i.visualOffset>=0&&$i.visualOffset<_i&&(_i=$i.visualOffset,$n=$i.bubbleId);return $n}",
  );
  const latestBridgeNeedle = previousLatestBridgeNeedle.replace(
    "getTopVisibleHumanBubbleId:()=>{const Pn=ke();if(!Pn)return;let Sn,ai=1/0;for(const bi of Pn.anchors)bi.visualOffset>=0&&bi.visualOffset<ai&&(ai=bi.visualOffset,Sn=bi.bubbleId);return Sn}",
    "getActiveHumanBubbleId:Pn=>{const Sn=ke();if(!Sn)return;let ai,bi=-1/0;for(const _i of Sn.anchors)_i.visualOffset<=Pn&&_i.visualOffset>bi&&(bi=_i.visualOffset,ai=_i.bubbleId);return ai},getTopVisibleHumanBubbleId:()=>{const Pn=ke();if(!Pn)return;let Sn,ai=1/0;for(const bi of Pn.anchors)bi.visualOffset>=0&&bi.visualOffset<ai&&(ai=bi.visualOffset,Sn=bi.bubbleId);return Sn}",
  );

  const currentBundleBridgeNeedle = 'revealBubble:On=>{w({selectedBubbleId:On}),Ce(On)},questionMinimapBridge:(()=>{try{const On=y(),Rn=On?.fullConversationHeadersOnly??P()??[],Gi=On?.conversationMap??{},$r=Rn.filter(Wr=>Wr.type===Us.HUMAN&&Wr.grouping?.isSimulatedMsg!==!0).map((Wr,xs)=>{const Bo=Gi[Wr.bubbleId],Mc=(Bo?.text??Wr.text??"").trim();return{bubbleId:Wr.bubbleId,index:xs,text:Mc}}).filter(Wr=>Wr.bubbleId&&Wr.text),Wr={composerId:On?.composerId??"",selectedBubbleId:On?.selectedBubbleId??"",messages:$r,revealBubble:xs=>{const Bo=()=>{w({selectedBubbleId:xs}),Ce(xs)};try{const Mc=e.composerDataService.loadConversationFromBubble(_(),xs);Mc?.then?Mc.then(Bo,Bo):Bo()}catch{Bo()}},getActiveHumanBubbleId:xs=>{const Bo=_t();if(!Bo)return;let Mc,Ko=-1/0;for(const Yc of Bo.anchors)Yc.visualOffset<=xs&&Yc.visualOffset>Ko&&(Ko=Yc.visualOffset,Mc=Yc.bubbleId);return Mc},getTopVisibleHumanBubbleId:()=>{const xs=_t();if(!xs)return;let Bo,Mc=1/0;for(const Ko of xs.anchors)Ko.visualOffset>=0&&Ko.visualOffset<Mc&&(Mc=Ko.visualOffset,Bo=Ko.bubbleId);return Bo},isWithinBottomThreshold:xs=>{const Bo=le();return Bo?Bo.scrollHeight<=Bo.clientHeight||Bo.scrollTop>=Bo.scrollHeight-Bo.clientHeight-xs:!0}};window.__cursorQuestionMinimapBridge=Wr;window.__cursorQuestionMinimapReceiveConversation?.(Wr)}catch{};return void 0})(),onFirstMessageRendered:';
  const previousUpdatedBundleBridgeNeedle = 'revealBubble:Hn=>{w({selectedBubbleId:Hn}),Ae(Hn)},questionMinimapBridge:(()=>{try{const Hn=y(),gi=Hn?.fullConversationHeadersOnly??N()??[],Zi=Hn?.conversationMap??{},Vr=gi.filter(Xs=>Xs.type===zs.HUMAN&&Xs.grouping?.isSimulatedMsg!==!0).map((Xs,ys)=>{const eo=Zi[Xs.bubbleId],Qo=(eo?.text??Xs.text??"").trim();return{bubbleId:Xs.bubbleId,index:ys,text:Qo}}).filter(Xs=>Xs.bubbleId&&Xs.text),Xs={composerId:Hn?.composerId??"",selectedBubbleId:Hn?.selectedBubbleId??"",messages:Vr,revealBubble:ys=>{const eo=()=>{w({selectedBubbleId:ys}),Ae(ys)};try{const Qo=e.composerDataService.loadConversationFromBubble(b(),ys);Qo?.then?Qo.then(eo,eo):eo()}catch{eo()}},getActiveHumanBubbleId:ys=>{const eo=st();if(!eo)return;let Qo,mo=-1/0;for(const kl of eo.anchors)kl.visualOffset<=ys&&kl.visualOffset>mo&&(mo=kl.visualOffset,Qo=kl.bubbleId);return Qo},getTopVisibleHumanBubbleId:()=>{const ys=st();if(!ys)return;let eo,Qo=1/0;for(const mo of ys.anchors)mo.visualOffset>=0&&mo.visualOffset<Qo&&(Qo=mo.visualOffset,eo=mo.bubbleId);return eo},isWithinBottomThreshold:ys=>{const eo=le();return eo?eo.scrollHeight<=eo.clientHeight||eo.scrollTop>=eo.scrollHeight-eo.clientHeight-ys:!0}};window.__cursorQuestionMinimapBridge=Xs;window.__cursorQuestionMinimapReceiveConversation?.(Xs)}catch{};return void 0})(),onFirstMessageRendered:';
  const updatedBundleBridgeNeedle = previousUpdatedBundleBridgeNeedle.replace(
    "revealBubble:ys=>{const eo=()=>{w({selectedBubbleId:ys}),Ae(ys)};try{const Qo=e.composerDataService.loadConversationFromBubble(b(),ys);Qo?.then?Qo.then(eo,eo):eo()}catch{eo()}},getActiveHumanBubbleId:",
    'revealBubble:ys=>{const eo=()=>{w({selectedBubbleId:ys}),Ae(ys)};try{const Qo=e.composerDataService.loadConversationFromBubble(b(),ys);return Qo?.then?Qo.then(eo,eo):eo()}catch{return eo()}},scrollBubbleToStart:ys=>{const eo=Rk().get(ys);return eo===void 0?!1:(oe.scroll.to({target:{rowIndex:eo},align:"start",source:"user"}),!0)},getActiveHumanBubbleId:',
  );

  // React plane bridge adapters (Cursor 3.22.7 & 3.24.12/3.24.18), matching bridge-cursor-3.22.ps1.
  const reactOriginalBridgeNeedle = "revealBubble:ii=>{y({selectedBubbleId:ii}),je(ii)},onFirstMessageRendered:";
  const baseReactBody = [
    "questionMinimapBridge:(()=>{try{",
    "const cqHeaders=()=>D().filter(cqRow=>cqRow.type===kr.HUMAN&&cqRow.grouping?.isSimulatedMsg!==!0);",
    "const cqAnchors=()=>{",
    "const cqPlane=se(),cqScroll=Be();",
    "if(!cqPlane||!cqScroll)return [];",
    "const cqGeometry=new Map(cqPlane.getGeometryDebug().rows.map(cqRow=>[cqRow.rowId,cqRow.topPx]));",
    "const cqKeys=Qr();",
    "return cqHeaders().flatMap(cqRow=>{",
    "const cqTop=cqGeometry.get(cqKeys.get(cqRow.bubbleId));",
    "return Number.isFinite(cqTop)?[{bubbleId:cqRow.bubbleId,visualOffset:cqTop-cqScroll.scrollTop}]:[];",
    "});",
    "};",
    "const cqBridge={",
    'get composerId(){return b()?.composerId??""},',
    'get selectedBubbleId(){return b()?.selectedBubbleId??""},',
    'get messages(){const cqMap=b()?.conversationMap??{};return cqHeaders().map((cqRow,cqIndex)=>({bubbleId:cqRow.bubbleId,index:cqIndex,text:(cqMap[cqRow.bubbleId]?.text??cqRow.text??"").trim()})).filter(cqRow=>cqRow.bubbleId&&cqRow.text)},',
    "revealBubble:cqId=>{",
    "const cqReveal=()=>{y({selectedBubbleId:cqId}),je(cqId)};",
    "try{const cqLoad=n.ensureBubbleBodies(v(),[cqId]);return cqLoad?.then?cqLoad.then(cqReveal,cqReveal):cqReveal()}catch{return cqReveal()}",
    "},",
    "scrollBubbleToStart:cqId=>{",
    "const cqKey=Qr().get(cqId),cqPlane=se();",
    "if(cqKey===void 0||!cqPlane?.isRevealReady())return !1;",
    'cqPlane.scrollTo({kind:"row",rowKey:cqKey,edgeOffsetPx:0});return !0;',
    "},",
    "getActiveHumanBubbleId:cqOffset=>{let cqId,cqBest=-Infinity;for(const cqRow of cqAnchors())if(cqRow.visualOffset<=cqOffset&&cqRow.visualOffset>cqBest){cqBest=cqRow.visualOffset;cqId=cqRow.bubbleId}return cqId},",
    "getTopVisibleHumanBubbleId:()=>{let cqId,cqBest=Infinity;for(const cqRow of cqAnchors())if(cqRow.visualOffset>=0&&cqRow.visualOffset<cqBest){cqBest=cqRow.visualOffset;cqId=cqRow.bubbleId}return cqId},",
    "isWithinBottomThreshold:cqOffset=>{const cqScroll=Be();return cqScroll?cqScroll.scrollHeight<=cqScroll.clientHeight||cqScroll.scrollTop>=cqScroll.scrollHeight-cqScroll.clientHeight-cqOffset:!0}",
    "};",
    "window.__cursorQuestionMinimapBridge=cqBridge;window.__cursorQuestionMinimapReceiveConversation?.(cqBridge);",
    "}catch{};return void 0})(),",
  ].join("");

  const adapt324 = (body) => body
    .replaceAll("D()", "P()")
    .replaceAll("kr.HUMAN", "Tr.HUMAN")
    .replaceAll("se()", "ue()")
    .replaceAll("Be()", "Le()")
    .replaceAll("Qr()", "Vm()")
    .replaceAll("je(cqId)", "et(cqId)");

  const react324OriginalBridgeNeedle = "revealBubble:Gn=>{y({selectedBubbleId:Gn}),et(Gn)},onFirstMessageRendered:";
  const previousReactBundleBridgeNeedle = reactOriginalBridgeNeedle.replace("onFirstMessageRendered:", baseReactBody + "onFirstMessageRendered:");
  const previousReact324BundleBridgeNeedle = react324OriginalBridgeNeedle.replace("onFirstMessageRendered:", adapt324(baseReactBody) + "onFirstMessageRendered:");

  const paneScopedReactBody = baseReactBody
    .replace("get messages(){", "get bubbleIds(){return cqHeaders().map(cqRow=>cqRow.bubbleId)},getScrollElement:()=>Be(),get messages(){")
    .replace(
      "window.__cursorQuestionMinimapBridge=cqBridge;window.__cursorQuestionMinimapReceiveConversation?.(cqBridge);",
      "const cqRegistry=window.__cursorQuestionMinimapBridges??=new Set;cqRegistry.add(cqBridge);Tn(()=>{cqRegistry.delete(cqBridge);if(window.__cursorQuestionMinimapBridge===cqBridge)window.__cursorQuestionMinimapBridge=void 0;window.__cursorQuestionMinimapRefresh?.()});window.__cursorQuestionMinimapBridge=cqBridge;window.__cursorQuestionMinimapReceiveConversation?.(cqBridge);",
    );

  const reactBundleBridgeNeedle = reactOriginalBridgeNeedle.replace("onFirstMessageRendered:", paneScopedReactBody + "onFirstMessageRendered:");
  const react324BundleBridgeNeedle = react324OriginalBridgeNeedle.replace(
    "onFirstMessageRendered:",
    adapt324(paneScopedReactBody).replaceAll("Tn(", "An(") + "onFirstMessageRendered:",
  );

  return {
    currentBridgeNeedles: [
      react324BundleBridgeNeedle,
      reactBundleBridgeNeedle,
      updatedBundleBridgeNeedle,
      currentBundleBridgeNeedle,
      bridgeNeedle,
      newBridgeNeedle,
      latestBridgeNeedle,
    ],
    upgradePairs: [
      { previous: previousReact324BundleBridgeNeedle, current: react324BundleBridgeNeedle },
      { previous: previousReactBundleBridgeNeedle, current: reactBundleBridgeNeedle },
      { previous: previousUpdatedBundleBridgeNeedle, current: updatedBundleBridgeNeedle },
      { previous: previousLatestBridgeNeedle, current: latestBridgeNeedle },
      { previous: previousNewBridgeNeedle, current: newBridgeNeedle },
      { previous: previousBridgeNeedle, current: bridgeNeedle },
    ],
    legacyBridgeNeedles,
    bridgeNeedle,
    originalNeedle,
    installPatches: [
      { original: react324OriginalBridgeNeedle, bridge: react324BundleBridgeNeedle },
      { original: reactOriginalBridgeNeedle, bridge: reactBundleBridgeNeedle },
      { original: updatedOriginalNeedle, bridge: updatedBundleBridgeNeedle },
      { original: currentOriginalNeedle, bridge: currentBundleBridgeNeedle },
      { original: latestOriginalNeedle, bridge: latestBridgeNeedle },
      { original: newOriginalNeedle, bridge: newBridgeNeedle },
      { original: originalNeedle, bridge: bridgeNeedle },
    ],
    uninstallPairs: [
      { bridge: react324BundleBridgeNeedle, original: react324OriginalBridgeNeedle },
      { bridge: reactBundleBridgeNeedle, original: reactOriginalBridgeNeedle },
      { bridge: previousReact324BundleBridgeNeedle, original: react324OriginalBridgeNeedle },
      { bridge: previousReactBundleBridgeNeedle, original: reactOriginalBridgeNeedle },
      { bridge: updatedBundleBridgeNeedle, original: updatedOriginalNeedle },
      { bridge: previousUpdatedBundleBridgeNeedle, original: updatedOriginalNeedle },
      { bridge: currentBundleBridgeNeedle, original: currentOriginalNeedle },
      { bridge: latestBridgeNeedle, original: latestOriginalNeedle },
      { bridge: newBridgeNeedle, original: newOriginalNeedle },
      { bridge: bridgeNeedle, original: originalNeedle },
      { bridge: previousLatestBridgeNeedle, original: latestOriginalNeedle },
      { bridge: previousNewBridgeNeedle, original: newOriginalNeedle },
      { bridge: previousBridgeNeedle, original: originalNeedle },
    ],
  };
}

const CATALOG = buildBridgeCatalog();

function defaultCursorDbPath(platform = process.platform) {
  if (platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Cursor", "User", "globalStorage", "state.vscdb");
  }
  if (platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Cursor", "User", "globalStorage", "state.vscdb");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Cursor", "User", "globalStorage", "state.vscdb");
}

function getCursorWorkbenchCandidates(platform = process.platform) {
  const candidates = [];
  if (platform === "darwin") {
    try {
      const psOut = execFileSync("ps", ["-eo", "comm="], { encoding: "utf8", timeout: 3000 });
      for (const line of psOut.split(/\r?\n/)) {
        const match = /^(.+\/Cursor\.app)\/Contents\/MacOS\/Cursor$/i.exec(line.trim());
        if (match) candidates.push(path.join(match[1], MAC_WORKBENCH_REL));
      }
    } catch { }
    candidates.push(
      path.join("/Applications", "Cursor.app", MAC_WORKBENCH_REL),
      path.join(os.homedir(), "Applications", "Cursor.app", MAC_WORKBENCH_REL),
    );
  } else if (platform === "win32") {
    if (process.env.LOCALAPPDATA) {
      candidates.push(path.join(process.env.LOCALAPPDATA, "Programs", "Cursor", WIN_WORKBENCH_REL));
    }
    if (process.env.ProgramFiles) {
      candidates.push(path.join(process.env.ProgramFiles, "Cursor", WIN_WORKBENCH_REL));
    }
  } else {
    candidates.push(
      path.join("/usr", "share", "cursor", WIN_WORKBENCH_REL),
      path.join("/opt", "cursor", WIN_WORKBENCH_REL),
      path.join(os.homedir(), ".local", "share", "cursor", WIN_WORKBENCH_REL),
    );
  }
  return [...new Set(candidates.map((dir) => path.resolve(dir)))];
}

function resolveCursorWorkbenchDir(requestedTargetDir = "") {
  if (requestedTargetDir) {
    const resolved = path.resolve(requestedTargetDir);
    if (resolved.endsWith(".app")) {
      return path.join(resolved, MAC_WORKBENCH_REL);
    }
    return resolved;
  }
  const candidates = getCursorWorkbenchCandidates();
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "workbench.html"))) {
      return candidate;
    }
  }
  throw new Error("Cannot locate the active Cursor workbench directory. Pass --target explicitly. Checked: " + candidates.join("; "));
}

function sha256Buffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function filesEqual(left, right) {
  if (!fs.existsSync(left) || !fs.existsSync(right)) return false;
  const a = fs.readFileSync(left);
  const b = fs.readFileSync(right);
  return a.length === b.length && sha256Buffer(a) === sha256Buffer(b);
}

function savePatchBackup(filePath, backupDir) {
  fs.mkdirSync(backupDir, { recursive: true });
  const raw = fs.readFileSync(filePath);
  const digest = sha256Buffer(raw);
  const archive = path.join(backupDir, `${path.basename(filePath)}.${digest}.bak.gz`);
  if (fs.existsSync(archive)) {
    const savedDigest = sha256Buffer(zlib.gunzipSync(fs.readFileSync(archive)));
    if (savedDigest !== digest) throw new Error("Invalid existing minimap backup: " + archive);
    return archive;
  }
  const temporary = path.join(backupDir, `${crypto.randomBytes(12).toString("hex")}.tmp`);
  try {
    fs.writeFileSync(temporary, zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_COMPRESSION }));
    fs.renameSync(temporary, archive);
    return archive;
  } catch (error) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch { }
    throw error;
  }
}

function writePatchIfUnchanged(filePath, expected, value) {
  const current = fs.readFileSync(filePath, "utf8");
  if (current !== expected) {
    throw new Error(`Cursor updated ${filePath} during repair; retry after the update finishes.`);
  }
  const temporary = `${filePath}.cqmn-${process.pid}-${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temporary, value, "utf8");
    fs.renameSync(temporary, filePath);
  } catch (error) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch { }
    // Fallback to direct write if directory rename is restricted.
    if (error.code === "EACCES" || error.code === "EPERM") {
      if (fs.readFileSync(filePath, "utf8") !== expected) {
        throw new Error(`Cursor updated ${filePath} during repair; retry after the update finishes.`);
      }
      fs.writeFileSync(filePath, value, "utf8");
      return;
    }
    throw error;
  }
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function withPatchLock(sourceRoot, fn) {
  const lockId = sha256Buffer(Buffer.from(path.resolve(sourceRoot).toLowerCase(), "utf8")).slice(0, 24);
  const lockPath = path.join(os.tmpdir(), `cursor-question-minimap-patch-${lockId}.lock`);
  const deadline = Date.now() + 30000;
  let acquired = false;
  while (!acquired) {
    try {
      const fd = fs.openSync(lockPath, "wx");
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
      fs.closeSync(fd);
      acquired = true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let stale = false;
      try {
        const info = JSON.parse(fs.readFileSync(lockPath, "utf8"));
        if (!processAlive(Number(info.pid))) stale = true;
      } catch {
        const stat = fs.statSync(lockPath, { throwIfNoEntry: false });
        if (!stat || Date.now() - stat.mtimeMs > 120000) stale = true;
      }
      if (stale) {
        try { fs.unlinkSync(lockPath); } catch { }
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error("Another Cursor minimap install/repair is still running; retry later.");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try {
    return fn();
  } finally {
    try { fs.unlinkSync(lockPath); } catch { }
  }
}

function ensureHelperConfig(configPath, dbPath = defaultCursorDbPath()) {
  if (fs.existsSync(configPath)) {
    return JSON.parse(fs.readFileSync(configPath, "utf8").replace(/^\uFEFF/, ""));
  }
  const config = {
    host: "127.0.0.1",
    port: 38457,
    token: crypto.randomBytes(32).toString("hex"),
    cursorGlobalStorageDb: dbPath,
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 4), "utf8");
  return config;
}

function setMaintenanceEnabled(configPath, enabled, targetDir = "") {
  let previousTargets = [];
  if (fs.existsSync(configPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(configPath, "utf8").replace(/^\uFEFF/, ""));
      if (Array.isArray(prev.targetDirs)) previousTargets = prev.targetDirs;
    } catch { }
  }
  const combined = [];
  if (targetDir) combined.push(path.resolve(targetDir));
  combined.push(...previousTargets, ...getCursorWorkbenchCandidates());
  const unique = [...new Set(combined.filter(Boolean).map((d) => path.resolve(d)))];
  const settings = {
    enabled: Boolean(enabled),
    targetDirs: unique,
    pollIntervalMs: 1000,
    settleMs: 2000,
  };
  fs.writeFileSync(configPath, JSON.stringify(settings, null, 4), "utf8");
  return settings;
}

function installWorkbench({ sourceRoot, targetDir, mainBundlePath, helperConfigPath, backupDir, dbPath }) {
  const root = path.resolve(sourceRoot || __dirname);
  const target = resolveCursorWorkbenchDir(targetDir);
  const sourceScript = path.join(root, RENDERER_NAME);
  const targetScript = path.join(target, RENDERER_NAME);
  const targetConfigScript = path.join(target, CONFIG_SCRIPT_NAME);
  const workbenchHtml = path.join(target, "workbench.html");
  const bundlePath = mainBundlePath
    ? path.resolve(mainBundlePath)
    : path.resolve(target, "..", "..", "..", "workbench", "workbench.desktop.main.js");
  const cfgPath = helperConfigPath || path.join(root, "helper-config.json");
  const bkDir = backupDir || path.join(root, "backups");

  if (!fs.existsSync(sourceScript)) throw new Error("Missing source script: " + sourceScript);
  if (!fs.existsSync(workbenchHtml)) throw new Error("Cannot find Cursor workbench.html at: " + workbenchHtml);

  return withPatchLock(root, () => {
    if (!filesEqual(sourceScript, targetScript)) {
      fs.copyFileSync(sourceScript, targetScript);
    }

    const helperConfig = ensureHelperConfig(cfgPath, dbPath || defaultCursorDbPath());
    const baseUrl = `http://${helperConfig.host || "127.0.0.1"}:${helperConfig.port || 38457}`;
    const diagnosticsOption = helperConfig.layoutDiagnostics === true ? ", layoutDiagnostics: true" : "";
    const configJs = [
      "window.__cursorQuestionMinimapHelper = {",
      `  baseUrl: "${baseUrl}",`,
      `  token: "${helperConfig.token}"${diagnosticsOption}`,
      "};",
      "",
    ].join("\n");

    if (!fs.existsSync(targetConfigScript) || fs.readFileSync(targetConfigScript, "utf8") !== configJs) {
      fs.writeFileSync(targetConfigScript, configJs, "utf8");
    }

    const originalHtml = fs.readFileSync(workbenchHtml, "utf8");
    const eol = originalHtml.includes("\r\n") ? "\r\n" : "\n";
    let html = originalHtml.replace(/\r?\n?<!-- Cursor Question Minimap PoC -->\r?\n<script src="\.\/cursor-question-minimap\.js" type="module"><\/script>/g, "");
    const block = [
      "",
      "<!-- Cursor Question Minimap PoC -->",
      `<script src="./${CONFIG_SCRIPT_NAME}"></script>`,
      `<script src="./${RENDERER_NAME}" type="module"></script>`,
    ].join(eol);

    if (!html.includes(CONFIG_SCRIPT_NAME) || !html.includes(RENDERER_NAME)) {
      if (!html.includes("</html>")) throw new Error("Cannot find </html> injection point in " + workbenchHtml);
      const backupHtml = savePatchBackup(workbenchHtml, bkDir);
      html = html.replace("</html>", `${block}${eol}</html>`);
      writePatchIfUnchanged(workbenchHtml, originalHtml, html);
      console.log("Injected minimap scripts into workbench.html");
      console.log("Backup written to " + backupHtml);
    } else {
      console.log(`workbench.html already references ${RENDERER_NAME}`);
    }

    let bridgeStatus = "missing-bundle";
    if (fs.existsSync(bundlePath)) {
      const mainBundle = fs.readFileSync(bundlePath, "utf8");
      let replacement = null;
      let action = "Injected";
      if (mainBundle.includes(BRIDGE_MARKER)) {
        const alreadyCurrent = CATALOG.currentBridgeNeedles.some((needle) => mainBundle.includes(needle));
        if (alreadyCurrent) {
          bridgeStatus = "current";
          console.log("workbench.desktop.main.js already contains the current minimap bridge");
        } else {
          action = "Updated";
          for (const pair of CATALOG.upgradePairs) {
            if (mainBundle.includes(pair.previous)) {
              replacement = { original: pair.previous, bridge: pair.current };
              break;
            }
          }
          if (!replacement) {
            for (const legacy of CATALOG.legacyBridgeNeedles) {
              if (mainBundle.includes(legacy)) {
                replacement = { original: legacy, bridge: CATALOG.bridgeNeedle };
                break;
              }
            }
          }
          if (!replacement) {
            bridgeStatus = "unknown-existing";
            console.log("workbench.desktop.main.js contains an unknown minimap bridge");
          }
        }
      } else {
        for (const patch of CATALOG.installPatches) {
          if (mainBundle.includes(patch.original)) {
            replacement = patch;
            break;
          }
        }
        if (!replacement) {
          bridgeStatus = "unsupported-version";
          console.log("Could not find minimap bridge injection point in workbench.desktop.main.js; continuing without bridge");
        }
      }

      if (replacement) {
        const backupMain = savePatchBackup(bundlePath, bkDir);
        const patched = mainBundle.replace(replacement.original, replacement.bridge);
        writePatchIfUnchanged(bundlePath, mainBundle, patched);
        bridgeStatus = action.toLowerCase();
        console.log(`${action} minimap bridge in workbench.desktop.main.js`);
        console.log("Backup written to " + backupMain);
      }
    } else {
      console.log(`No workbench.desktop.main.js found at ${bundlePath}; continuing without bridge`);
    }

    console.log("Minimap renderer and helper configuration are current in " + target);
    return { target, bundlePath, bridgeStatus };
  });
}

function uninstallWorkbench({ sourceRoot, targetDir, mainBundlePath }) {
  const root = path.resolve(sourceRoot || __dirname);
  const target = resolveCursorWorkbenchDir(targetDir);
  const targetScript = path.join(target, RENDERER_NAME);
  const targetConfigScript = path.join(target, CONFIG_SCRIPT_NAME);
  const workbenchHtml = path.join(target, "workbench.html");
  const bundlePath = mainBundlePath
    ? path.resolve(mainBundlePath)
    : path.resolve(target, "..", "..", "..", "workbench", "workbench.desktop.main.js");

  if (!fs.existsSync(workbenchHtml)) throw new Error("Cannot find Cursor workbench.html at: " + workbenchHtml);

  return withPatchLock(root, () => {
    const html = fs.readFileSync(workbenchHtml, "utf8");
    const updated = html.replace(
      /\r?\n?<!-- Cursor Question Minimap PoC -->\r?\n<script src="\.\/cursor-question-minimap\.config\.js"><\/script>\r?\n<script src="\.\/cursor-question-minimap\.js" type="module"><\/script>/g,
      "",
    );
    if (updated !== html) {
      writePatchIfUnchanged(workbenchHtml, html, updated);
      console.log("Removed minimap injection from workbench.html");
    } else {
      console.log("No minimap injection found in workbench.html");
    }

    for (const file of [targetScript, targetConfigScript]) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
        console.log("Removed " + file);
      }
    }

    if (fs.existsSync(bundlePath)) {
      const mainBundle = fs.readFileSync(bundlePath, "utf8");
      let removable = null;
      let replacement = CATALOG.originalNeedle;
      for (const pair of CATALOG.uninstallPairs) {
        if (mainBundle.includes(pair.bridge)) {
          removable = pair.bridge;
          replacement = pair.original;
          break;
        }
      }
      if (!removable) {
        for (const legacy of CATALOG.legacyBridgeNeedles) {
          if (mainBundle.includes(legacy)) {
            removable = legacy;
            replacement = CATALOG.originalNeedle;
            break;
          }
        }
      }
      if (removable) {
        writePatchIfUnchanged(bundlePath, mainBundle, mainBundle.replace(removable, replacement));
        console.log("Removed minimap bridge from workbench.desktop.main.js");
      } else if (mainBundle.includes(BRIDGE_MARKER)) {
        console.log("Found minimap bridge marker, but exact bridge text did not match; restore a backup manually if needed.");
      } else {
        console.log("No minimap bridge found in workbench.desktop.main.js");
      }
    }
    return { target, bundlePath };
  });
}

function parseCli(argv) {
  const command = argv[0];
  const flags = {};
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) flags[key] = true;
      else { flags[key] = next; i += 1; }
    }
  }
  return { command, flags };
}

module.exports = {
  CATALOG,
  defaultCursorDbPath,
  getCursorWorkbenchCandidates,
  resolveCursorWorkbenchDir,
  savePatchBackup,
  ensureHelperConfig,
  setMaintenanceEnabled,
  installWorkbench,
  uninstallWorkbench,
};

if (require.main === module) {
  const { command, flags } = parseCli(process.argv.slice(2));
  try {
    if (command === "resolve-target") {
      console.log(resolveCursorWorkbenchDir(flags.target || ""));
    } else if (command === "ensure-config") {
      const cfg = ensureHelperConfig(path.resolve(flags.config || path.join(__dirname, "helper-config.json")), flags.db || defaultCursorDbPath());
      console.log(JSON.stringify({ host: cfg.host, port: cfg.port, dbPath: cfg.cursorGlobalStorageDb }));
    } else if (command === "set-maintenance") {
      const cfgPath = path.resolve(flags.config || path.join(__dirname, ".cursor-question-minimap-maintenance.json"));
      const enabled = flags.enabled === true || String(flags.enabled).toLowerCase() === "true";
      setMaintenanceEnabled(cfgPath, enabled, flags.target || "");
    } else if (command === "install") {
      installWorkbench({
        sourceRoot: flags["source-root"] || __dirname,
        targetDir: flags.target || "",
        mainBundlePath: flags["main-bundle"] || "",
        helperConfigPath: flags.config ? path.resolve(flags.config) : undefined,
        backupDir: flags["backup-dir"] ? path.resolve(flags["backup-dir"]) : undefined,
        dbPath: flags.db || undefined,
      });
    } else if (command === "uninstall") {
      uninstallWorkbench({
        sourceRoot: flags["source-root"] || __dirname,
        targetDir: flags.target || "",
        mainBundlePath: flags["main-bundle"] || "",
      });
    } else {
      console.error("Usage: patch-workbench.js <install|uninstall|resolve-target|ensure-config|set-maintenance> [options]");
      process.exit(2);
    }
  } catch (error) {
    console.error(error.message || error);
    process.exit(1);
  }
}
