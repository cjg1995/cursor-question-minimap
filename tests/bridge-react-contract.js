const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const headers = [
    { bubbleId: 'first', type: 1, text: 'First' },
    { bubbleId: 'answer', type: 2, text: 'Answer' },
    { bubbleId: 'simulated', type: 1, text: 'Hidden', grouping: { isSimulatedMsg: true } },
    { bubbleId: 'second', type: 1, text: 'Second' }
  ];
  const composer = { composerId: 'conversation', conversationMap: {} };
  const scroll = { scrollTop: 150, scrollHeight: 1000, clientHeight: 400 };
  const calls = [];
  const cleanups = [];
  let refreshes = 0;
  let ready = true;
  let rejectLoad = false;
  const plane = {
    isRevealReady: () => ready,
    getGeometryDebug: () => ({ rows: [{ rowId: 'r1', topPx: 100 }, { rowId: 'r2', topPx: 300 }] }),
    scrollTo: (request) => calls.push(['scroll', request])
  };
  const context = {
    window: { __cursorQuestionMinimapRefresh: () => refreshes++ }, D: () => headers, kr: { HUMAN: 1 }, b: () => composer,
    se: () => plane, Be: () => scroll,
    Qr: () => new Map([['first', 'r1'], ['second', 'r2']]),
    v: () => 'handle',
    n: { ensureBubbleBodies: async (handle, ids) => {
      calls.push(['load', handle, Array.from(ids)]);
      if (rejectLoad) throw new Error('offline');
    } },
    y: (selection) => calls.push(['select', selection.selectedBubbleId]),
    je: (id) => calls.push(['reveal', id]),
    Tn: (cleanup) => cleanups.push(cleanup)
  };
  if (process.argv[3] === '3.24') {
    for (const [oldName, newName] of [['D', 'P'], ['kr', 'Tr'], ['se', 'ue'], ['Be', 'Le'], ['Qr', 'Vm'], ['je', 'et'], ['Tn', 'An']]) {
      context[newName] = context[oldName];
      delete context[oldName];
    }
  }
  vm.runInNewContext(fs.readFileSync(process.argv[2], 'utf8'), context);
  const bridge = context.window.__cursorQuestionMinimapBridge;
  assert.ok(bridge, 'bridge must initialize');
  assert.ok(context.window.__cursorQuestionMinimapBridges.has(bridge), 'native owner registers for cached-pane switching');
  assert.equal(bridge.getScrollElement(), scroll);
  assert.equal(bridge.bubbleIds.join(','), 'first,second');
  assert.equal(bridge.messages.map(row => row.bubbleId).join(','), 'first,second');
  assert.equal(bridge.getActiveHumanBubbleId(0), 'first');
  assert.equal(bridge.getTopVisibleHumanBubbleId(), 'second');
  scroll.scrollTop = 300;
  assert.equal(bridge.getActiveHumanBubbleId(0), 'second');
  assert.equal(bridge.isWithinBottomThreshold(10), false);
  scroll.scrollTop = 595;
  assert.equal(bridge.isWithinBottomThreshold(10), true);
  assert.equal(bridge.scrollBubbleToStart('missing'), false);
  ready = false;
  assert.equal(bridge.scrollBubbleToStart('first'), false);
  ready = true;
  assert.equal(bridge.scrollBubbleToStart('first'), true);
  assert.equal(JSON.stringify(calls.pop()), JSON.stringify(['scroll', { kind: 'row', rowKey: 'r1', edgeOffsetPx: 0 }]));
  await bridge.revealBubble('second');
  assert.deepEqual(calls.splice(0), [['load', 'handle', ['second']], ['select', 'second'], ['reveal', 'second']]);
  rejectLoad = true;
  await bridge.revealBubble('first');
  assert.deepEqual(calls.splice(0), [['load', 'handle', ['first']], ['select', 'first'], ['reveal', 'first']]);
  headers.push({ bubbleId: 'third', type: 1, text: 'Third' });
  assert.equal(bridge.messages.length, 3, 'messages must remain current after initialization');
  assert.equal(cleanups.length, 1, 'native lifetime cleanup must be registered');
  cleanups[0]();
  assert.equal(context.window.__cursorQuestionMinimapBridges.size, 0, 'disposed native owners must leave registry');
  assert.equal(context.window.__cursorQuestionMinimapBridge, undefined);
  assert.equal(refreshes, 1);
  console.log('PASS React bridge contract');
})().catch(error => { console.error(error); process.exitCode = 1; });
