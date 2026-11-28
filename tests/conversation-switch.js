const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function harness() {
  let visible = [];
  const panes = [];
  let timerId = 0;
  const requests = [];
  const timers = new Map();
  class Element {
    constructor(id, pane = null) { this.id = id; this.pane = pane; this.isConnected = true; this.hidden = false; }
    getBoundingClientRect() {
      const shown = !this.hidden && !this.pane?.hidden;
      return { width: shown ? 100 : 0, height: shown ? 40 : 0, top: 0, left: 0, right: shown ? 100 : 0, bottom: shown ? 40 : 0 };
    }
    contains(node) { return node === this || node?.pane === this; }
    closest(selector) {
      if (selector.includes('[data-keep-alive-hidden]')) return this.keepAliveHidden || this.pane?.keepAliveHidden ? this : null;
      return selector.startsWith('[hidden]') ? null : this;
    }
    getAttribute(name) { return name === 'data-message-id' ? this.id : null; }
  }
  const context = {
    Element, AbortController, console,
    document: {
      readyState: 'loading', title: 'Conversation', addEventListener() {},
      querySelector: () => null, querySelectorAll: (selector) => selector === '.virtualized-composer-messages-scroll-container' ? panes : visible
    },
    window: {
      innerWidth: 1280, innerHeight: 900,
      getComputedStyle: (node) => ({ visibility: node.visibility || 'visible' }),
      __cursorQuestionMinimapHelper: { baseUrl: 'http://fixture', token: 'fixture' },
      setTimeout(fn, ms) { timers.set(++timerId, { fn, ms }); return timerId; },
      clearTimeout(id) { timers.delete(id); }, requestAnimationFrame() {}
    },
    // Intentionally ignore cancellation to exercise late responses from old requests.
    fetch(url, options) {
      return new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }));
    }
  };
  let source = fs.readFileSync(path.join(__dirname, '..', 'cursor-question-minimap.js'), 'utf8');
  source = source.replace('  if (document.readyState === "loading") {',
    '  window.testApi = { state, receiveConversationBridge, ingestGlobalBridge, syncStorageQuestions, shouldSuppressPartialDomOnlyOverlay };\n  if (document.readyState === "loading") {');
  vm.runInNewContext(source, context);
  const api = context.window.testApi;
  return {
    ...api, requests, timers, window: context.window,
    switchTo(id, ids = [id]) {
      visible = ids.map(bubbleId => new Element(bubbleId));
      context.window.__cursorQuestionMinimapBridge = { composerId: id, messages: ids.map((bubbleId, index) => ({ bubbleId, text: bubbleId, index })) };
      api.receiveConversationBridge(context.window.__cursorQuestionMinimapBridge);
    },
    retainPane(id, ids = [id]) {
      const pane = new Element(id);
      panes.push(pane);
      const nodes = ids.map(bubbleId => new Element(bubbleId, pane));
      const bridge = { composerId: id, bubbleIds: ids, getScrollElement: () => pane,
        messages: ids.map((bubbleId, index) => ({ bubbleId, text: bubbleId, index })) };
      context.window.__cursorQuestionMinimapBridges ||= new Set();
      context.window.__cursorQuestionMinimapBridges.add(bridge);
      visible.push(...nodes);
      return { pane, bridge };
    },
    respond(index, id, ids = [id]) {
      requests[index].resolve({ ok: true, json: async () => ({ status: 'ok', composerId: id, questions: ids.map(bubbleId => ({ bubbleId, text: bubbleId })) }) });
    }
  };
}

(async () => {
  const h = harness();
  h.switchTo('A');
  const pendingA = h.syncStorageQuestions();
  assert.equal(h.shouldSuppressPartialDomOnlyOverlay(), false, 'native messages render while helper is pending');
  h.switchTo('B');
  assert.equal(h.requests[0].options.signal.aborted, true, 'switch aborts obsolete request');
  const pendingB = h.syncStorageQuestions();
  assert.equal(h.requests.length, 2, 'new request starts without waiting for old helper');
  assert.ok(h.requests[1].url.endsWith('composerId=B'));
  h.respond(0, 'A');
  await pendingA;
  assert.equal(h.state.storage.composerId, '', 'old response must not replace current data');
  assert.equal(h.state.storage.resolving, true, 'old finally must not unlock current request');
  h.respond(1, 'B', ['B', 'B-history']);
  await pendingB;
  h.switchTo('C', []);
  assert.equal(h.state.bridge.composerId, 'C', 'empty bridge immediately changes conversation identity');
  assert.equal(h.state.bridge.messages.length, 0);
  h.switchTo('B');
  assert.equal(h.state.storage.questions.length, 2, 'returning conversation restores complete cache immediately');
  assert.equal(h.shouldSuppressPartialDomOnlyOverlay(), false);
  const refreshB = h.syncStorageQuestions();
  assert.equal(h.requests.length, 3, 'cache is revalidated even when visible ids match');
  h.respond(2, 'B', ['B', 'B-history', 'B-new']);
  await refreshB;
  assert.equal(h.state.storage.questions.length, 3);

  h.switchTo('D');
  const pendingD = h.syncStorageQuestions();
  h.switchTo('E');
  const pendingE = h.syncStorageQuestions();
  h.requests[3].reject(new Error('obsolete failure'));
  await pendingD;
  assert.equal(h.state.storage.lastError, '', 'old failures must not delay current conversation with retry backoff');
  assert.equal(h.state.storage.resolving, true);
  h.respond(4, 'E');
  await pendingE;
  for (let index = 0; index < 15; index++) {
    const id = 'cache-' + index;
    h.switchTo(id);
    const request = h.syncStorageQuestions();
    h.respond(h.requests.length - 1, id);
    await request;
  }
  assert.equal(h.state.conversationCache.size, 12, 'cache is bounded');
  h.switchTo('empty', []);
  const emptyRequest = h.syncStorageQuestions();
  h.respond(h.requests.length - 1, 'empty', []);
  await emptyRequest;
  const requestCount = h.requests.length;
  await h.syncStorageQuestions();
  assert.equal(h.requests.length, requestCount, 'empty conversations should not continuously reread the helper');

  h.switchTo('oversized');
  const oversized = h.syncStorageQuestions();
  h.respond(h.requests.length - 1, 'oversized', Array.from({length: 1500}, (_, i) => 'long-' + i));
  await oversized;
  assert.equal(h.state.storage.questions.length, 1500, 'a long active list must remain complete');
  assert.equal(h.state.conversationCache.has('oversized'), false, 'oversized histories must not be pinned after switching');

  for (let i = 0; i < 2; i++) {
    const id = 'medium-' + i;
    h.switchTo(id);
    const pending = h.syncStorageQuestions();
    h.respond(h.requests.length - 1, id, Array.from({length: 700}, (_, n) => id + '-' + n));
    await pending;
  }
  assert.equal(h.state.conversationCache.has('medium-0'), false, 'many medium histories must respect the total question budget');
  assert.equal(h.state.conversationCache.has('medium-1'), true);

  const retained = harness();
  const first = retained.retainPane('retained-A');
  const second = retained.retainPane('retained-B', ['B-1', 'B-2']);
  second.pane.hidden = true;
  retained.window.__cursorQuestionMinimapBridge = first.bridge;
  retained.ingestGlobalBridge();
  assert.equal(retained.state.bridge.composerId, 'retained-A');
  first.pane.hidden = true;
  second.pane.hidden = false;
  retained.ingestGlobalBridge();
  assert.equal(retained.state.bridge.composerId, 'retained-B', 'cached visible pane overrides stale global bridge');
  assert.equal(retained.state.bridge.messages.length, 2);
  assert.equal(retained.state.bridge.scroller, second.pane);
  const pendingRetained = retained.syncStorageQuestions();
  assert.ok(retained.requests[0].url.endsWith('composerId=retained-B'), 'helper follows the visible native pane');
  retained.respond(0, 'retained-B', ['B-1', 'B-2', 'B-history']);
  await pendingRetained;
  first.pane.hidden = false;
  second.pane.hidden = true;
  retained.ingestGlobalBridge();
  assert.equal(retained.state.bridge.composerId, 'retained-A', 'switching back reselects the original cached pane');
  const blank = retained.retainPane('retained-blank', []);
  first.pane.hidden = true;
  retained.ingestGlobalBridge();
  assert.equal(retained.state.bridge.composerId, 'retained-blank', 'empty visible conversation clears old questions');
  assert.equal(retained.state.bridge.messages.length, 0);
  blank.pane.isConnected = false;
  retained.ingestGlobalBridge();
  assert.equal(retained.state.bridge, null, 'disconnected or hidden native owners cannot remain current');
  retained.switchTo('legacy-A');
  retained.window.__cursorQuestionMinimapBridge.messages = [{ bubbleId: 'legacy-old', text: 'old' }];
  retained.ingestGlobalBridge();
  assert.equal(retained.state.bridge, null, 'legacy stale global must not defeat visible conversation evidence');
  const recycled = harness();
  const reused = recycled.retainPane('recycled', ['current-bubble']);
  reused.bridge.bubbleIds = ['obsolete-bubble'];
  reused.bridge.messages = [{ bubbleId: 'obsolete-bubble', text: 'obsolete' }];
  recycled.window.__cursorQuestionMinimapBridge = reused.bridge;
  recycled.ingestGlobalBridge();
  assert.equal(recycled.state.bridge, null, 'scroller reuse must reject headers belonging to a different conversation');
  reused.bridge.bubbleIds = ['current-bubble'];
  reused.bridge.messages = [{ bubbleId: 'current-bubble', text: 'current' }];
  reused.pane.visibility = 'hidden';
  recycled.ingestGlobalBridge();
  assert.equal(recycled.state.bridge, null, 'visibility-hidden cached panes must be excluded even when their rect remains nonzero');
  reused.pane.visibility = 'visible';
  recycled.ingestGlobalBridge();
  assert.equal(recycled.state.bridge.composerId, 'recycled');
  const keepAlive = harness();
  const cachedA = keepAlive.retainPane('keep-alive-A', ['A-0', 'A-1', 'A-2', 'A-3']);
  const cachedB = keepAlive.retainPane('keep-alive-B', ['B-0']);
  cachedB.pane.keepAliveHidden = true;
  keepAlive.window.__cursorQuestionMinimapBridge = cachedA.bridge;
  keepAlive.ingestGlobalBridge();
  assert.equal(keepAlive.state.bridge.composerId, 'keep-alive-A');
  cachedA.pane.keepAliveHidden = true;
  cachedB.pane.keepAliveHidden = false;
  keepAlive.ingestGlobalBridge();
  assert.equal(keepAlive.state.bridge.composerId, 'keep-alive-B', 'Cursor keep-alive-hidden panels keep geometry but must not remain selected');
  const domOnly = harness();
  const domA = domOnly.retainPane('dom-A');
  const domB = domOnly.retainPane('dom-B');
  domOnly.window.__cursorQuestionMinimapBridges.clear();
  domB.pane.keepAliveHidden = true;
  const pendingDomA = domOnly.syncStorageQuestions();
  assert.ok(JSON.parse(domOnly.requests[0].options.body).visibleBubbleIds.includes('dom-A'));
  domA.pane.keepAliveHidden = true;
  domB.pane.keepAliveHidden = false;
  domOnly.ingestGlobalBridge();
  assert.equal(domOnly.requests[0].options.signal.aborted, true, 'DOM-only switches cancel the previous pane request without a native bridge');
  const pendingDomB = domOnly.syncStorageQuestions();
  assert.equal(JSON.parse(domOnly.requests[1].options.body).visibleBubbleIds.join(','), 'dom-B', 'helper resolution receives only foreground pane bubble IDs');
  domOnly.respond(0, 'dom-A');
  await pendingDomA;
  assert.equal(domOnly.state.storage.composerId, '', 'old DOM-only response cannot repopulate a newly visible conversation');
  domOnly.respond(1, 'dom-B');
  await pendingDomB;
  assert.equal(domOnly.state.storage.composerId, 'dom-B');
  console.log('PASS native bars, cancellation, stale response isolation, bounded cache, retained pane A/B/A switching, blank/disconnected panes and stale legacy bridges');
})().catch(error => { console.error(error); process.exitCode = 1; });
