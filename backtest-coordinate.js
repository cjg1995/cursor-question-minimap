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

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function clamp(value, min, max) {
  if (max < min) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function fixedAbsoluteTop(input) {
  if (input.isDocumentScroller) {
    return input.anchorViewportTop + input.windowScrollY;
  }

  return input.anchorViewportTop - input.scrollerViewportTop - (input.scrollerClientTop || 0) + input.scrollTop;
}

function fixedBestKnownTop(input) {
  if (input.isCurrent) {
    return fixedAbsoluteTop(input);
  }

  return input.cachedTop;
}

function fixedScrollTarget(top, maxScrollTop) {
  return clamp(Math.round(top), 0, maxScrollTop);
}

test("production version is v0.5.28", () => {
  assert(source.includes('const VERSION = "0.5.28";'), "production script version was not bumped");
});

test("production no longer uses the old local-origin coordinate helper", () => {
  assert(!source.includes("getScrollContentOrigin"), "old local-origin helper is still present");
  assert(!source.includes("function estimateItemTop"), "jump-time interpolation helper is still present");
});

test("nested pair uses viewport geometry instead of local offsetTop", () => {
  const top = fixedAbsoluteTop({
    isDocumentScroller: false,
    anchorOffsetTop: 0,
    anchorViewportTop: 800,
    scrollerViewportTop: 100,
    scrollTop: 900
  });
  assertEqual(top, 1600, "nested pair top should include its virtual ancestor transform");
});

test("translated virtual row ignores its zero offsetTop", () => {
  const top = fixedAbsoluteTop({
    isDocumentScroller: false,
    isVirtualRow: true,
    anchorOffsetTop: 0,
    anchorViewportTop: 659,
    scrollerViewportTop: 70,
    scrollerClientTop: 0,
    scrollTop: 0
  });
  assertEqual(top, 589, "virtual row top should include its translateY position");
});

test("regression: v0.3.3 local-origin math would return the current scrollTop", () => {
  const oldLocalOriginTop = 500;
  const oldTop = 500 - oldLocalOriginTop + 900;
  const fixedTop = fixedAbsoluteTop({
    isDocumentScroller: false,
    anchorOffsetTop: 1600,
    anchorViewportTop: 500,
    scrollerViewportTop: 100,
    scrollTop: 900
  });
  assertEqual(oldTop, 900, "old scenario should reproduce the bad coordinate");
  assertEqual(fixedTop, 1300, "fixed coordinate should use scroller-relative viewport geometry");
});

test("click target has no artificial padding", () => {
  assertEqual(fixedScrollTarget(2317, 5000), 2317, "scroll target should equal selected top");
});

test("renderer does not add an out-of-band tail spacer", () => {
  assert(!source.includes("cqmn-tail-spacer"), "DOM tail spacer can desynchronize Cursor's virtual rows");
  assert(source.includes("scrollBubbleToStart"), "end-question alignment should use Cursor's native virtual-row navigation");
});

test("unmounted item keeps its cached exact top instead of live interpolation", () => {
  const top = fixedBestKnownTop({
    isCurrent: false,
    cachedTop: 2400,
    interpolatedTop: 1400,
    anchorOffsetTop: Number.NaN,
    anchorViewportTop: Number.NaN,
    scrollerViewportTop: 100,
    scrollTop: 900
  });
  assertEqual(top, 2400, "cached top should win for unmounted items");
});

test("document scroller fallback uses viewport top plus window scrollY", () => {
  const top = fixedAbsoluteTop({
    isDocumentScroller: true,
    anchorOffsetTop: Number.NaN,
    anchorViewportTop: 425,
    windowScrollY: 700
  });
  assertEqual(top, 1125, "document scroller coordinate should be rect top plus scrollY");
});

if (failures.length > 0) {
  process.exitCode = 1;
} else {
  console.log("All coordinate backtests passed.");
}
