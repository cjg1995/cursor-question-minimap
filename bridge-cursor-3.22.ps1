# Exact adapter for the React transcript in Cursor 3.22.7. Shared with uninstall.
$reactOriginalBridgeNeedle = 'revealBubble:ii=>{y({selectedBubbleId:ii}),je(ii)},onFirstMessageRendered:'
$reactBridgeBody = @'
questionMinimapBridge:(()=>{try{
const cqHeaders=()=>D().filter(cqRow=>cqRow.type===kr.HUMAN&&cqRow.grouping?.isSimulatedMsg!==!0);
const cqAnchors=()=>{
  const cqPlane=se(),cqScroll=Be();
  if(!cqPlane||!cqScroll)return [];
  const cqGeometry=new Map(cqPlane.getGeometryDebug().rows.map(cqRow=>[cqRow.rowId,cqRow.topPx]));
  const cqKeys=Qr();
  return cqHeaders().flatMap(cqRow=>{
    const cqTop=cqGeometry.get(cqKeys.get(cqRow.bubbleId));
    return Number.isFinite(cqTop)?[{bubbleId:cqRow.bubbleId,visualOffset:cqTop-cqScroll.scrollTop}]:[];
  });
};
const cqBridge={
  get composerId(){return b()?.composerId??""},
  get selectedBubbleId(){return b()?.selectedBubbleId??""},
  get messages(){const cqMap=b()?.conversationMap??{};return cqHeaders().map((cqRow,cqIndex)=>({bubbleId:cqRow.bubbleId,index:cqIndex,text:(cqMap[cqRow.bubbleId]?.text??cqRow.text??"").trim()})).filter(cqRow=>cqRow.bubbleId&&cqRow.text)},
  revealBubble:cqId=>{
    const cqReveal=()=>{y({selectedBubbleId:cqId}),je(cqId)};
    try{const cqLoad=n.ensureBubbleBodies(v(),[cqId]);return cqLoad?.then?cqLoad.then(cqReveal,cqReveal):cqReveal()}catch{return cqReveal()}
  },
  scrollBubbleToStart:cqId=>{
    const cqKey=Qr().get(cqId),cqPlane=se();
    if(cqKey===void 0||!cqPlane?.isRevealReady())return !1;
    cqPlane.scrollTo({kind:"row",rowKey:cqKey,edgeOffsetPx:0});return !0;
  },
  getActiveHumanBubbleId:cqOffset=>{let cqId,cqBest=-Infinity;for(const cqRow of cqAnchors())if(cqRow.visualOffset<=cqOffset&&cqRow.visualOffset>cqBest){cqBest=cqRow.visualOffset;cqId=cqRow.bubbleId}return cqId},
  getTopVisibleHumanBubbleId:()=>{let cqId,cqBest=Infinity;for(const cqRow of cqAnchors())if(cqRow.visualOffset>=0&&cqRow.visualOffset<cqBest){cqBest=cqRow.visualOffset;cqId=cqRow.bubbleId}return cqId},
  isWithinBottomThreshold:cqOffset=>{const cqScroll=Be();return cqScroll?cqScroll.scrollHeight<=cqScroll.clientHeight||cqScroll.scrollTop>=cqScroll.scrollHeight-cqScroll.clientHeight-cqOffset:!0}
};
window.__cursorQuestionMinimapBridge=cqBridge;window.__cursorQuestionMinimapReceiveConversation?.(cqBridge);
}catch{};return void 0})(),
'@
$reactBundleBridgeNeedle = $reactOriginalBridgeNeedle.Replace('onFirstMessageRendered:', ($reactBridgeBody -replace '\r?\n\s*', '') + 'onFirstMessageRendered:')

# Cursor 3.24.12 retains the React plane contract with renamed closure bindings.
$react324OriginalBridgeNeedle = 'revealBubble:Gn=>{y({selectedBubbleId:Gn}),et(Gn)},onFirstMessageRendered:'
$react324BridgeBody = $reactBridgeBody.Replace('D()', 'P()').Replace('kr.HUMAN', 'Tr.HUMAN').Replace('se()', 'ue()').Replace('Be()', 'Le()').Replace('Qr()', 'Vm()').Replace('je(cqId)', 'et(cqId)')
$react324BundleBridgeNeedle = $react324OriginalBridgeNeedle.Replace('onFirstMessageRendered:', ($react324BridgeBody -replace '\r?\n\s*', '') + 'onFirstMessageRendered:')

# Keep the original adapters so existing installations can be upgraded/restored exactly.
$previousReactBundleBridgeNeedle = $reactBundleBridgeNeedle
$previousReact324BundleBridgeNeedle = $react324BundleBridgeNeedle
$reactBridgeBody = $reactBridgeBody.Replace(
  'get messages(){',
  'get bubbleIds(){return cqHeaders().map(cqRow=>cqRow.bubbleId)},getScrollElement:()=>Be(),get messages(){'
).Replace(
  'window.__cursorQuestionMinimapBridge=cqBridge;window.__cursorQuestionMinimapReceiveConversation?.(cqBridge);',
  'const cqRegistry=window.__cursorQuestionMinimapBridges??=new Set;cqRegistry.add(cqBridge);Tn(()=>{cqRegistry.delete(cqBridge);if(window.__cursorQuestionMinimapBridge===cqBridge)window.__cursorQuestionMinimapBridge=void 0;window.__cursorQuestionMinimapRefresh?.()});window.__cursorQuestionMinimapBridge=cqBridge;window.__cursorQuestionMinimapReceiveConversation?.(cqBridge);'
)
$reactBundleBridgeNeedle = $reactOriginalBridgeNeedle.Replace('onFirstMessageRendered:', ($reactBridgeBody -replace '\r?\n\s*', '') + 'onFirstMessageRendered:')
$react324BridgeBody = $reactBridgeBody.Replace('D()', 'P()').Replace('kr.HUMAN', 'Tr.HUMAN').Replace('se()', 'ue()').Replace('Be()', 'Le()').Replace('Qr()', 'Vm()').Replace('je(cqId)', 'et(cqId)').Replace('Tn(', 'An(')
$react324BundleBridgeNeedle = $react324OriginalBridgeNeedle.Replace('onFirstMessageRendered:', ($react324BridgeBody -replace '\r?\n\s*', '') + 'onFirstMessageRendered:')
