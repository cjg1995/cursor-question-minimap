const fs = require("fs");
const path = require("path");

const source = fs.readFileSync(path.join(__dirname, "cursor-question-minimap.js"), "utf8");
const failures = [];

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL ${name}`);
    console.error(`  ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

test("production version is v0.5.28", () => {
  assert(source.includes('const VERSION = "0.5.28";'), "production script version was not bumped");
});

test("Cursor retained hidden transcripts are excluded even when their layout is unchanged", () => {
  assert(source.includes('[data-keep-alive-hidden]'), "Cursor keep-alive ancestor marker is missing");
  assert(source.includes('|| el.closest(INACTIVE_CONVERSATION_SELECTOR)) return false;'), "all DOM and scroller reads must exclude retained inactive panes");
  assert(source.includes('"data-keep-alive-hidden", "data-message-id"'), "attribute-only conversation switches must trigger a scan immediately");
});

test("short conversations keep the semantic scroll container", () => {
  assert(source.includes("function isScrollableOverflowValue"), "scroll ownership must use computed overflow semantics");
  assert(source.includes("function isFrameworkScrollContainer"), "known Cursor virtual scrollers need a no-overflow fallback");
  assert(source.includes("return frameworkScroller || document.scrollingElement"), "overflow-visible rows must not be used as size-only scroll fallbacks");
  assert(!source.includes("return frameworkScroller || candidates[0]"), "message rows must not remain the generic scroll fallback");
});

test("helper refresh preserves a stable minimap during slow or failed reads", () => {
  assert(source.includes("const HELPER_TIMEOUT_MS = 5000;"), "helper timeout should allow large Cursor databases to finish");
  assert(source.includes("const HELPER_RETRY_DELAYS_MS = [1000, 2500, 5000, 10000, 30000];"), "helper retries should use backoff");
  assert(source.includes("function recordHelperFailure"), "helper failures should be tracked without clearing history");
  assert(source.includes("return !state.storage.lastError && ("), "partial bars should remain visible after the first failed full-history read");
});

test("rail keeps a fixed WorkBuddy gap and triggers scroll before filling the pane", () => {
  assert(source.includes("const RAIL_BAR_GAP_PX = 14;"), "fixed WorkBuddy rail gap is missing");
  assert(source.includes("const RAIL_MAX_VISIBLE_BARS = 14;"), "early outer rail scroll cap is missing");
  assert(source.includes("const RAIL_MAX_HEIGHT_PX ="), "max outer rail height cap is missing");
  assert(source.includes("return start + index * RAIL_BAR_GAP_PX;"), "bar positions should use the fixed gap");
  assert(source.includes(".${NS}-rail-content"), "rail content container is missing");
  assert(source.includes("overflow-y: auto;"), "long rails should scroll vertically");
  assert(source.includes("function scheduleActiveRailScroll"), "active rail auto-scroll is missing");
  assert(!source.includes("function getCompactY"), "bars should not use the old proportional compression helper");
  assert(!source.includes("58, 180"), "rail height should not retain the old 180px compression cap");
});

test("renderer reads helper config from window", () => {
  assert(source.includes("window.__cursorQuestionMinimapHelper"), "helper config global is not used");
  assert(source.includes("function getHelperConfig"), "getHelperConfig is missing");
});

test("renderer has passive helper sync and sqlite merge", () => {
  assert(source.includes("function scheduleHelperSync"), "scheduleHelperSync is missing");
  assert(source.includes("function syncStorageQuestions"), "syncStorageQuestions is missing");
  assert(source.includes("function mergeStorageItems"), "mergeStorageItems is missing");
  assert(source.includes('source: "sqlite"'), "sqlite source items are not created");
});

test("renderer loads full history directly from the Cursor bridge composer id", () => {
  assert(source.includes("const bridgeComposerId = state.bridge?.composerId"), "bridge composer id is not preferred");
  assert(source.includes("/questions?composerId=${encodeURIComponent(bridgeComposerId)}"), "bridge composer id does not use the direct full-history endpoint");
  assert(source.includes('Array.isArray(payload?.questions) ? "ok"'), "direct endpoint should remain compatible with helpers that omit status");
  assert(source.includes('helperFetchJson("/questions-for-visible-bubbles"'), "visible-message resolution fallback is missing");
});

test("renderer keeps DOM-only fallback when helper config is unavailable", () => {
  assert(source.includes('state.storage.status = "unavailable"'), "unavailable helper state is not recorded");
  assert(source.includes("return null;"), "helper config miss should return null");
});

test("renderer keeps page-load startup passive", () => {
  assert(!source.includes("autoCollectHistory"), "auto history collection flag should not exist");
  assert(!source.includes("scrollTo(0, 0)"), "startup must not scroll to top");
});

test("renderer has bounded sqlite-only seeking", () => {
  assert(source.includes("const SQLITE_SEEK_MAX_ATTEMPTS = 9;"), "bounded seek max attempts is missing");
  assert(source.includes("function seekToStorageItem"), "seekToStorageItem is missing");
  assert(source.includes("function estimateStorageTop"), "estimateStorageTop is missing");
});

test("renderer uses sqlite scroll ratio hints for unmounted questions", () => {
  assert(source.includes("scrollRatioHint"), "scroll ratio hints are not read from helper payloads");
  assert(source.includes("function getEstimatedTop"), "estimated top helper is missing");
  assert(source.includes("function getItemScrollRatio"), "scroll ratio helper is missing");
});

test("active marker prefers exact current-position evidence", () => {
  assert(source.includes("function getActiveIndex(record, items)"), "active index should receive the record");
  assert(source.includes("getActiveEstimatedTop(record, items[i], liveItems, byRatio, questionCount)"), "active marker does not use active-safe estimated tops");
  assert(source.includes("function getActiveEstimatedTop"), "active-safe top estimator is missing");
  assert(source.includes("estimateFromLiveWindow(item, liveItems, byRatio)"), "active marker should calibrate with the live DOM window");
  assert(source.includes("function getActiveIndexFromLiveViewport"), "active marker should prefer the current live viewport");
  assert(source.includes("function getActiveIndexFromBridge"), "active marker should prefer Cursor bridge visibility when available");
  assert(source.includes("getActiveHumanBubbleId"), "bridge exact active human id is not used");
  assert(source.includes("markerOffset"), "bridge should receive the viewport reading-line offset");
  assert(source.includes("getTopVisibleHumanBubbleId"), "bridge top-visible human id is not used");
  assert(source.includes("isWithinBottomThreshold"), "bridge bottom-threshold compatibility is missing");
  assert(source.includes("function getActiveMarkerTop"), "active marker helper is missing");
  assert(source.includes("const ACTIVE_TOP_TOLERANCE_PX = 3"), "viewport-top tolerance is missing");
  assert(source.includes("return scrollTop + ACTIVE_TOP_TOLERANCE_PX"), "active marker should use the viewport top");
  assert(!source.includes("getLatestVisibleIndex"), "a partially visible final question must not override the viewport-top section");
  assert(!source.includes("bridge.isWithinBottomThreshold(BOTTOM_ACTIVE_EPSILON_PX)"), "near-bottom state must not force the final question active");
  assert(source.includes("const liveIndex = getActiveIndexFromLiveViewport(record, items, marker)"), "live viewport active lookup is not used first");
  assert(source.includes("getVisualTop(record.scroller, node)"), "active live viewport must use the human bubble visual position, not the pair container");
  assert(source.includes("top >= minLiveTop"), "live viewport active lookup must ignore far-above mounted buffer rows");
  assert(source.includes("top <= maxLiveTop"), "live viewport active lookup must ignore far-below mounted buffer rows");
  assert(!source.includes("activeLockKey"), "clicked item must not override the actual current conversation highlight");
  assert(source.indexOf("const bridgeIndex = getActiveIndexFromBridge") < source.indexOf("const activeIndex = getActiveIndexFromSectionMarker"), "exact bridge anchors should be evaluated before estimated section tops");
  assert(!source.includes("} else {\n        break;\n      }\n    }\n    return activeIndex"), "active scan must not stop early on non-monotonic virtual-list estimates");
});

test("clicking a near-end question delegates to Cursor virtual-row navigation", () => {
  assert(source.includes("scrollBubbleToStart"), "native virtual-row start navigation is missing");
  assert(source.includes("function tryScrollBubbleToStart"), "native navigation retry helper is missing");
  assert(source.includes("settleAfterReveal(record, item, scrollBubbleToStart)"), "revealed bubbles should settle through native navigation");
  assert(!source.includes("cqmn-tail-spacer"), "renderer must not inject tail content into Cursor's virtual scroller");
  assert(!source.includes("ensureScrollTargetReachable"), "manual scroll-range extension can desynchronize questions and answers");
});

test("sqlite seek adjusts from the currently mounted window", () => {
  assert(source.includes("function estimateFromMeasuredWindow"), "measured-window seek estimator is missing");
  assert(source.includes("function getMeasuredQuestionItems"), "measured question collection is missing");
  assert(source.includes("function getLiveQuestionItems"), "live question window collection is missing");
  assert(source.includes("hasDirectionalEvidence"), "sqlite seek does not use directional bounds");
  assert(source.includes("(nextBounds.low + nextBounds.high) * 0.5"), "sqlite seek should bisect directional bounds");
  assert(source.includes("attempt === 0"), "ratio seek should not override later directional convergence");
  assert(source.includes("matchesStorageText"), "mounted sqlite targets need a text fallback when bubble ids are unavailable");
  assert(source.includes("textsMatch(text, item.text)"), "mounted sqlite text fallback should allow partial rendered text matches");
  assert(source.includes("function reconcileLiveStorageItems"), "live DOM items should reconcile into sqlite items after first storage load");
  assert(source.includes("function reconcileLiveBridgeItems"), "live DOM items should reconcile into bridge items before sqlite loads");
});

test("sqlite text fallback rejects conflicting visible identities", () => {
  assert(source.includes("function canUseStorageTextFallback"), "storage text fallback should be guarded");
  assert(source.includes("hasConflictingBubble"), "text fallback should reject conflicting bubble ids");
  assert(source.includes("hasConflictingIndex"), "text fallback should reject conflicting message indexes");
  assert(source.includes("textFallbackCandidates.length === 1"), "text fallback should require a unique live text candidate");
});

test("renderer suppresses partial dom-only bars while full history is pending", () => {
  assert(source.includes("function shouldSuppressPartialDomOnlyOverlay"), "partial dom-only suppression helper is missing");
  assert(source.includes("shouldSuppressPartialDomOnlyOverlay(nodes)"), "collectGroups should suppress partial dom-only rendering");
});

test("sqlite seek starts only inside jumpToItem", () => {
  const jumpIndex = source.indexOf("function jumpToItem");
  const seekIndex = source.indexOf("seekToStorageItem(record, item)");
  const observeIndex = source.indexOf("function observe");
  assert(jumpIndex >= 0, "jumpToItem is missing");
  assert(seekIndex > jumpIndex, "seek call should be inside or after jumpToItem");
  assert(!(observeIndex >= 0 && seekIndex > observeIndex && seekIndex < observeIndex + 900), "observe should not start sqlite seek");
});

test("renderer persists non-invasive layout diagnostics", () => {
  assert(source.includes("function recordGroupLayoutDiagnostic"), "layout diagnostic recorder is missing");
  assert(source.includes('helperFetchJson("/diagnostics"'), "layout diagnostics are not sent to the helper");
  assert(source.includes("ancestorTrace: collectLayoutAncestorTrace"), "scroll ancestor evidence is missing");
  assert(source.includes("agent-scroller-right-inside-viewport"), "inner scroller right-edge anomaly is not classified");
  assert(source.includes("cached-inline-left-does-not-match-current-calculation"), "stale layout cache is not classified");
  assert(source.includes("fixed-element-rendered-with-containing-block-offset"), "fixed-position containing-block drift is not classified");
  assert(source.includes("LAYOUT_DIAGNOSTIC_STORAGE_KEY"), "local diagnostic fallback is missing");
});

if (failures.length > 0) {
  process.exitCode = 1;
} else {
  console.log("All storage source backtests passed.");
}
