(() => {
  const NS = "cqmn";
  const VERSION = "0.5.28";
  const INACTIVE_CONVERSATION_SELECTOR = '[data-keep-alive-hidden], [hidden], [aria-hidden="true"], [inert]';
  const MESSAGE_SELECTOR = '[data-message-role="human"]';
  const PANE_SELECTOR = ".virtualized-composer-messages-scroll-container";
  const TITLE_SELECTOR = "[data-testid='composer-title'], .composer-title, .pane-header, .monaco-workbench .part.editor .title, title";
  const CONVERSATION_SELECTOR = `${PANE_SELECTOR}, ${MESSAGE_SELECTOR}`;
  const SCROLL_PADDING_PX = 0;
  const HELPER_TIMEOUT_MS = 5000;
  const HELPER_SYNC_DEBOUNCE_MS = 80;
  const CONVERSATION_CACHE_LIMIT = 12;
  const CACHED_QUESTION_LIMIT = 1200;
  const HELPER_RETRY_DELAYS_MS = [1000, 2500, 5000, 10000, 30000];
  const SQLITE_SEEK_MAX_ATTEMPTS = 9;
  const SQLITE_SEEK_DELAYS_MS = [80, 120, 160, 180, 180, 180, 180, 180, 180];
  const BRIDGE_REVEAL_FALLBACK_MS = 900;
  const ACTIVE_TOP_TOLERANCE_PX = 3;
  const EDIT_MODE_MAX_WIDTH_PX = 520;
  const AGENT_OVERLAY_WIDTH_PX = 34;
  const EDIT_OVERLAY_WIDTH_PX = 24;
  const AGENT_OVERLAY_RIGHT_INSET_PX = 62;
  const EDIT_OVERLAY_RIGHT_INSET_PX = 32;
  const BRIDGE_TOP_VISIBLE_TOLERANCE_PX = 36;
  const BRIDGE_TOP_VISIBLE_MAX_RATIO = 0.35;
  const RAIL_BAR_GAP_PX = 14;
  const RAIL_VERTICAL_PADDING_PX = 8;
  const RAIL_MIN_HEIGHT_PX = 44;
  const RAIL_MAX_VISIBLE_BARS = 14;
  const RAIL_MAX_HEIGHT_PX = RAIL_VERTICAL_PADDING_PX * 2 + (RAIL_MAX_VISIBLE_BARS - 1) * RAIL_BAR_GAP_PX + 2;
  const RAIL_MAX_PANE_HEIGHT_RATIO = 0.45;
  const POPOVER_OPEN_WIDTH_PX = 322;
  const POPOVER_COLLAPSED_WIDTH_PX = 32;
  const POPOVER_MAX_HEIGHT_PX = 420;
  const POPOVER_SEARCH_HEIGHT_PX = 38;
  const POPOVER_ROW_HEIGHT_PX = 28;
  const POPOVER_BAR_RIGHT_OFFSET_PX = 20;
  const POPOVER_CLOSE_DELAY_MS = 150;
  const POPOVER_CLEANUP_DELAY_MS = 280;
  const LAYOUT_DIAGNOSTIC_TRACE_LIMIT = 160;
  const LAYOUT_DIAGNOSTIC_LOCAL_LIMIT = 60;
  const LAYOUT_DIAGNOSTIC_QUEUE_LIMIT = 80;
  const LAYOUT_DIAGNOSTIC_BATCH_SIZE = 20;
  const LAYOUT_DIAGNOSTIC_FLUSH_DELAY_MS = 750;
  const LAYOUT_DIAGNOSTIC_RETRY_MS = 5000;
  const LAYOUT_DIAGNOSTIC_HEARTBEAT_MS = 15000;
  const LAYOUT_DIAGNOSTIC_STORAGE_KEY = "cqmn-layout-diagnostics-v1";

  if (window.__cursorQuestionMinimapLoaded) {
    return;
  }
  window.__cursorQuestionMinimapLoaded = VERSION;

  const state = {
    records: new Map(),
    bridge: null,
    domScroller: null,
    storage: {
      composerId: "",
      questions: [],
      byBubbleId: new Map(),
      status: "idle",
      resolving: false,
      requestEpoch: 0,
      requestController: null,
      needsRefresh: false,
      lastSignature: "",
      lastError: "",
      retryCount: 0,
      retryAfter: 0
    },
    helperTimer: 0,
    conversationCache: new Map(),
    scheduled: false,
    fullScan: true,
    measureLivePositions: false,
    groups: [],
    resizeObserver: null,
    nextRecordId: 1,
    diagnostics: {
      enabled: false,
      heartbeat: 0,
      entries: [],
      queue: [],
      flushTimer: 0,
      sending: false,
      sequence: 0,
      lastFingerprint: "",
      lastRecordedAt: 0,
      lastFlushError: "",
      pendingReasons: new Set(["startup"])
    }
  };

  function addStyles() {
    if (document.getElementById(`${NS}-style`)) {
      return;
    }

    const style = document.createElement("style");
    style.id = `${NS}-style`;
    style.textContent = `
      .${NS}-overlay {
        --cqmn-surface: var(--vscode-menu-background, var(--vscode-editor-background, #ffffff));
        --cqmn-fg: var(--vscode-editor-foreground, #1f1f1f);
        --cqmn-text: #969696;
        --cqmn-text-hover: #383838;
        --cqmn-text-active: var(--cqmn-fg);
        --cqmn-bar: #d4d4d4;
        --cqmn-bar-hover: #666666;
        --cqmn-bar-active: var(--cqmn-fg);
        --cqmn-border: rgba(0, 0, 0, 0.07);
        --cqmn-divider: rgba(0, 0, 0, 0.06);
        --cqmn-divider-focus: rgba(0, 0, 0, 0.18);
        --cqmn-scrollbar: rgba(0, 0, 0, 0.16);
        --cqmn-scrollbar-hover: rgba(0, 0, 0, 0.3);
        --cqmn-shadow: 0 4px 20px rgba(0, 0, 0, 0.08), 0 1px 4px rgba(0, 0, 0, 0.04);
        --cqmn-placeholder: #a8a8a8;
        --cqmn-icon: #a0a0a0;
        --cqmn-font: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
        position: fixed;
        z-index: 99999;
        width: 34px;
        min-height: 44px;
        pointer-events: auto;
        user-select: none;
      }
      @supports (color: color-mix(in srgb, #000, #fff)) {
        .${NS}-overlay {
          --cqmn-text: color-mix(in srgb, var(--cqmn-fg) 42%, transparent);
          --cqmn-text-hover: color-mix(in srgb, var(--cqmn-fg) 80%, transparent);
          --cqmn-bar: color-mix(in srgb, var(--cqmn-fg) 18%, transparent);
          --cqmn-bar-hover: color-mix(in srgb, var(--cqmn-fg) 68%, transparent);
          --cqmn-border: color-mix(in srgb, var(--cqmn-fg) 8%, transparent);
          --cqmn-divider: color-mix(in srgb, var(--cqmn-fg) 7%, transparent);
          --cqmn-divider-focus: color-mix(in srgb, var(--cqmn-fg) 22%, transparent);
          --cqmn-scrollbar: color-mix(in srgb, var(--cqmn-fg) 18%, transparent);
          --cqmn-scrollbar-hover: color-mix(in srgb, var(--cqmn-fg) 32%, transparent);
          --cqmn-placeholder: color-mix(in srgb, var(--cqmn-fg) 36%, transparent);
          --cqmn-icon: color-mix(in srgb, var(--cqmn-fg) 40%, transparent);
        }
      }
      body.vscode-dark .${NS}-overlay,
      body.vscode-high-contrast .${NS}-overlay {
        --cqmn-shadow: 0 8px 28px rgba(0, 0, 0, 0.42), 0 1px 4px rgba(0, 0, 0, 0.28);
      }
      .${NS}-overlay.${NS}-edit-pane {
        width: 24px;
      }
      .${NS}-rail {
        position: absolute;
        inset: 0;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
        opacity: 1;
        transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1) 70ms;
      }
      .${NS}-overlay.${NS}-open .${NS}-rail,
      .${NS}-overlay:focus-within .${NS}-rail {
        opacity: 0;
        pointer-events: none;
        transition: opacity 100ms ease 0ms;
      }
      .${NS}-rail.${NS}-rail-fade-top {
        -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 18px, #000 100%);
        mask-image: linear-gradient(to bottom, transparent 0%, #000 18px, #000 100%);
      }
      .${NS}-rail.${NS}-rail-fade-bottom {
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 18px), transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 18px), transparent 100%);
      }
      .${NS}-rail.${NS}-rail-fade-top.${NS}-rail-fade-bottom {
        -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 18px, #000 calc(100% - 18px), transparent 100%);
        mask-image: linear-gradient(to bottom, transparent 0%, #000 18px, #000 calc(100% - 18px), transparent 100%);
      }
      .${NS}-rail::-webkit-scrollbar {
        width: 0;
        height: 0;
      }
      .${NS}-rail-content {
        position: relative;
        width: 100%;
        min-height: 100%;
      }
      .${NS}-bar {
        position: absolute;
        right: 6px;
        width: 8px;
        height: 2px;
        border-radius: 999px;
        background: var(--cqmn-bar);
        border: 0;
        padding: 0;
        cursor: pointer;
        transition:
          background-color 180ms cubic-bezier(0.22, 1, 0.36, 1),
          width 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .${NS}-bar::after {
        content: "";
        position: absolute;
        inset: -6px -8px;
      }
      .${NS}-bar.${NS}-active {
        width: 8px;
        height: 2px;
        background: var(--cqmn-bar-active);
      }
      .${NS}-bar:hover:not(.${NS}-active) {
        width: 12px;
        background: var(--cqmn-bar-hover);
      }
      .${NS}-overlay.${NS}-edit-pane .${NS}-bar {
        right: 4px;
        width: 8px;
      }
      .${NS}-overlay.${NS}-edit-pane .${NS}-bar.${NS}-active {
        right: 4px;
        width: 8px;
      }
      .${NS}-bar:focus {
        outline: none;
      }
      .${NS}-bar:focus-visible {
        outline: 1px solid var(--cqmn-divider-focus);
        outline-offset: 2px;
      }
      .${NS}-popover {
        position: fixed;
        z-index: 100000;
        display: flex;
        justify-content: flex-end;
        align-items: stretch;
        box-sizing: border-box;
        width: ${POPOVER_COLLAPSED_WIDTH_PX}px;
        max-height: min(${POPOVER_MAX_HEIGHT_PX}px, calc(100vh - 24px));
        overflow: hidden;
        padding: 0;
        border: 1px solid var(--cqmn-border);
        border-radius: 12px;
        background: var(--cqmn-surface);
        color: var(--cqmn-fg);
        box-shadow: var(--cqmn-shadow);
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transform: scaleY(0.56);
        transform-origin: right center;
        will-change: width, transform, opacity;
        transition:
          width 240ms cubic-bezier(0.4, 0, 0.2, 1),
          transform 240ms cubic-bezier(0.4, 0, 0.2, 1),
          opacity 190ms cubic-bezier(0.4, 0, 0.2, 1),
          visibility 0ms linear 240ms;
      }
      .${NS}-overlay.${NS}-open .${NS}-popover,
      .${NS}-overlay:focus-within .${NS}-popover {
        width: var(--cqmn-panel-width, ${POPOVER_OPEN_WIDTH_PX}px);
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
        transform: scaleY(1);
        transition:
          width 280ms cubic-bezier(0.25, 0.85, 0.35, 1),
          transform 280ms cubic-bezier(0.25, 0.85, 0.35, 1),
          opacity 200ms cubic-bezier(0.25, 0.85, 0.35, 1),
          visibility 0ms linear 0ms;
      }
      .${NS}-popover-inner {
        display: flex;
        flex-direction: column;
        flex: 0 0 calc(var(--cqmn-panel-width, ${POPOVER_OPEN_WIDTH_PX}px) - 2px);
        width: calc(var(--cqmn-panel-width, ${POPOVER_OPEN_WIDTH_PX}px) - 2px);
        box-sizing: border-box;
        padding: 4px 0 6px 0;
      }
      .${NS}-search {
        display: flex;
        align-items: center;
        gap: 6px;
        box-sizing: border-box;
        height: 34px;
        margin: 0 12px 4px 14px;
        padding: 0 2px 2px 2px;
        border: 0;
        border-bottom: 1px solid var(--cqmn-divider);
        background: transparent;
        color: var(--cqmn-fg);
        transition: border-color 180ms ease;
      }
      .${NS}-search:focus-within {
        border-bottom-color: var(--cqmn-divider-focus);
      }
      .${NS}-search-icon {
        flex: 0 0 auto;
        width: 13px;
        height: 13px;
        color: var(--cqmn-icon);
        pointer-events: none;
        transition: color 180ms ease;
      }
      .${NS}-search:focus-within .${NS}-search-icon {
        color: var(--cqmn-text-hover);
      }
      .${NS}-search-input {
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        padding: 0;
        border: 0;
        outline: 0;
        background: transparent;
        color: inherit;
        font: 12px/1.4 var(--cqmn-font);
      }
      .${NS}-search-input::-webkit-search-cancel-button {
        -webkit-appearance: none;
        appearance: none;
      }
      .${NS}-search-input::placeholder {
        color: var(--cqmn-placeholder);
      }
      .${NS}-search-meta {
        flex: 0 0 auto;
        font: 11px/1 var(--cqmn-font);
        color: var(--cqmn-text);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .${NS}-search-clear {
        display: none;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        width: 18px;
        height: 18px;
        padding: 0;
        border: 0;
        border-radius: 999px;
        background: transparent;
        color: var(--cqmn-icon);
        cursor: pointer;
        transition: color 140ms ease, background-color 140ms ease;
      }
      .${NS}-search-clear.${NS}-visible {
        display: inline-flex;
      }
      .${NS}-search-clear:hover {
        color: var(--cqmn-fg);
        background: var(--cqmn-divider);
      }
      .${NS}-list {
        display: flex;
        flex-direction: column;
        gap: 0;
        box-sizing: border-box;
        margin-right: 3px;
        max-height: calc(${POPOVER_MAX_HEIGHT_PX}px - 50px);
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 0;
        scrollbar-gutter: stable;
      }
      .${NS}-list::-webkit-scrollbar {
        width: 6px;
      }
      .${NS}-list::-webkit-scrollbar-track {
        background: transparent;
      }
      .${NS}-list::-webkit-scrollbar-button {
        display: none;
        width: 0;
        height: 0;
      }
      .${NS}-list::-webkit-scrollbar-thumb {
        background: var(--cqmn-scrollbar);
        border: 1px solid transparent;
        border-radius: 999px;
        background-clip: content-box;
      }
      .${NS}-list::-webkit-scrollbar-thumb:hover {
        background: var(--cqmn-scrollbar-hover);
        border: 1px solid transparent;
        background-clip: content-box;
      }
      .${NS}-empty {
        box-sizing: border-box;
        padding: 18px 14px;
        color: var(--cqmn-text);
        font: 12px/1.45 var(--cqmn-font);
        text-align: center;
      }
      .${NS}-item {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
        width: 100%;
        min-height: ${POPOVER_ROW_HEIGHT_PX}px;
        box-sizing: border-box;
        margin: 0;
        padding: 4px 10px 4px 16px;
        border: 0;
        border-radius: 0;
        background: transparent;
        color: var(--cqmn-text);
        font: 400 12px/1.45 var(--cqmn-font);
        letter-spacing: 0;
        text-align: right;
        cursor: pointer;
        transition: color 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .${NS}-item-text {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: right;
      }
      .${NS}-item-bar {
        flex: 0 0 auto;
        width: 8px;
        height: 2px;
        border-radius: 999px;
        background: var(--cqmn-bar);
        transition:
          width 220ms cubic-bezier(0.22, 1, 0.36, 1),
          background-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .${NS}-item:hover,
      .${NS}-item.${NS}-kbd-hover {
        color: var(--cqmn-text-hover);
      }
      .${NS}-item:hover .${NS}-item-bar,
      .${NS}-item.${NS}-kbd-hover .${NS}-item-bar {
        width: 16px;
        background: var(--cqmn-bar-hover);
      }
      .${NS}-item.${NS}-active,
      .${NS}-item.${NS}-active:hover {
        color: var(--cqmn-text-active);
        font-weight: 500;
      }
      .${NS}-item.${NS}-active .${NS}-item-bar,
      .${NS}-item.${NS}-active:hover .${NS}-item-bar {
        width: 8px;
        background: var(--cqmn-bar-active);
      }
      .${NS}-overlay.${NS}-open .${NS}-item.${NS}-active .${NS}-item-bar,
      .${NS}-overlay.${NS}-open .${NS}-item.${NS}-active:hover .${NS}-item-bar,
      .${NS}-overlay:focus-within .${NS}-item.${NS}-active .${NS}-item-bar,
      .${NS}-overlay:focus-within .${NS}-item.${NS}-active:hover .${NS}-item-bar {
        width: 24px;
      }
      .${NS}-item.${NS}-search-result {
        min-height: 36px;
        align-items: center;
        padding-top: 6px;
        padding-bottom: 6px;
      }
      .${NS}-item.${NS}-search-result .${NS}-item-text {
        display: -webkit-box;
        white-space: normal;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }
      .${NS}-match {
        margin: 0;
        padding: 0 2px;
        border-radius: 3px;
        background: var(--vscode-editor-findMatchHighlightBackground, rgba(255, 198, 0, 0.3));
        color: var(--cqmn-text-active);
        box-shadow: inset 0 0 0 1px var(--vscode-editor-findMatchBorder, transparent);
        font-weight: 600;
      }
      .${NS}-item:focus {
        outline: none;
      }
      .${NS}-item:focus-visible {
        color: var(--cqmn-text-hover);
        background: var(--cqmn-divider);
      }
      .${NS}-flash {
        outline: 1px solid var(--vscode-focusBorder, rgba(0, 120, 212, 0.85));
        outline-offset: 2px;
        transition: outline-color 200ms ease;
      }
      @media (prefers-reduced-motion: reduce) {
        .${NS}-rail,
        .${NS}-bar,
        .${NS}-popover,
        .${NS}-item,
        .${NS}-item-bar,
        .${NS}-search,
        .${NS}-search-icon,
        .${NS}-search-clear {
          transition-duration: 0ms !important;
          transition-delay: 0ms !important;
        }
      }
    `;
    document.documentElement.appendChild(style);
  }

  function hasLayout(el) {
    if (!(el instanceof Element) || el.closest(INACTIVE_CONVERSATION_SELECTOR)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isVisible(el) {
    if (!(el instanceof Element) || el.closest(INACTIVE_CONVERSATION_SELECTOR)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
      rect.top < window.innerHeight && rect.left < window.innerWidth;
  }

  function trimText(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  function normalizeComparableText(text) {
    return trimText(text).replace(/\.\.\.$/, "").toLowerCase();
  }

  function textsMatch(left, right) {
    const a = normalizeComparableText(left);
    const b = normalizeComparableText(right);
    if (!a || !b) {
      return false;
    }
    if (a === b) {
      return true;
    }
    const minLength = Math.min(a.length, b.length);
    if (minLength < 12) {
      return false;
    }
    return a.startsWith(b) || b.startsWith(a);
  }

  function truncateText(text) {
    const trimmed = trimText(text);
    return trimmed.length > 140 ? `${trimmed.slice(0, 137)}...` : trimmed;
  }

  function getHelperConfig() {
    const config = window.__cursorQuestionMinimapHelper;
    if (!config || !config.baseUrl || !config.token) {
      return null;
    }
    return {
      baseUrl: String(config.baseUrl).replace(/\/+$/, ""),
      token: String(config.token)
    };
  }

  async function helperFetchJson(path, options = {}) {
    const config = getHelperConfig();
    if (!config || typeof fetch !== "function") {
      return null;
    }

    const controller = new AbortController();
    const abortFromCaller = () => controller.abort();
    options.signal?.addEventListener("abort", abortFromCaller, { once: true });
    if (options.signal?.aborted) controller.abort();
    const timer = window.setTimeout(() => controller.abort(), HELPER_TIMEOUT_MS);
    try {
      const response = await fetch(`${config.baseUrl}${path}`, {
        ...options,
        signal: controller.signal,
        headers: {
          "X-Cursor-Question-Minimap-Token": config.token,
          "Content-Type": "application/json",
          ...(options.headers || {})
        }
      });
      if (!response.ok) {
        throw new Error(`helper returned ${response.status}`);
      }
      return await response.json();
    } finally {
      window.clearTimeout(timer);
      options.signal?.removeEventListener("abort", abortFromCaller);
    }
  }

  function persistLayoutDiagnosticsLocally() {
    try {
      const entries = state.diagnostics.entries.slice(-LAYOUT_DIAGNOSTIC_LOCAL_LIMIT);
      window.localStorage?.setItem(LAYOUT_DIAGNOSTIC_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Diagnostics must never affect the conversation renderer.
    }
  }

  function scheduleLayoutDiagnosticFlush(delay = LAYOUT_DIAGNOSTIC_FLUSH_DELAY_MS) {
    if (!state.diagnostics.enabled || state.diagnostics.flushTimer || state.diagnostics.sending || !getHelperConfig()) {
      return;
    }
    state.diagnostics.flushTimer = window.setTimeout(() => {
      state.diagnostics.flushTimer = 0;
      flushLayoutDiagnostics();
    }, delay);
  }

  async function flushLayoutDiagnostics() {
    if (state.diagnostics.sending || state.diagnostics.queue.length === 0 || !getHelperConfig()) {
      return;
    }

    const batch = state.diagnostics.queue.splice(0, LAYOUT_DIAGNOSTIC_BATCH_SIZE);
    state.diagnostics.sending = true;
    try {
      const payload = await helperFetchJson("/diagnostics", {
        method: "POST",
        body: JSON.stringify({
          kind: "layout",
          rendererVersion: VERSION,
          entries: batch
        })
      });
      if (!payload || payload.status !== "ok") {
        throw new Error("diagnostic helper did not acknowledge the batch");
      }
      state.diagnostics.lastFlushError = "";
    } catch (error) {
      if (!state.diagnostics.enabled) return;
      state.diagnostics.lastFlushError = String(error?.message || error || "diagnostic flush failed");
      state.diagnostics.queue = batch
        .concat(state.diagnostics.queue)
        .slice(-LAYOUT_DIAGNOSTIC_QUEUE_LIMIT);
    } finally {
      state.diagnostics.sending = false;
    }

    if (state.diagnostics.queue.length > 0) {
      scheduleLayoutDiagnosticFlush(
        state.diagnostics.lastFlushError ? LAYOUT_DIAGNOSTIC_RETRY_MS : LAYOUT_DIAGNOSTIC_FLUSH_DELAY_MS
      );
    }
  }

  function enqueueLayoutDiagnostic(entry) {
    state.diagnostics.entries.push(entry);
    if (state.diagnostics.entries.length > LAYOUT_DIAGNOSTIC_TRACE_LIMIT) {
      state.diagnostics.entries.splice(
        0,
        state.diagnostics.entries.length - LAYOUT_DIAGNOSTIC_TRACE_LIMIT
      );
    }

    state.diagnostics.queue.push(entry);
    if (state.diagnostics.queue.length > LAYOUT_DIAGNOSTIC_QUEUE_LIMIT) {
      state.diagnostics.queue.splice(
        0,
        state.diagnostics.queue.length - LAYOUT_DIAGNOSTIC_QUEUE_LIMIT
      );
    }

    persistLayoutDiagnosticsLocally();
    scheduleLayoutDiagnosticFlush();
  }

  function mountedMessages() {
    return Array.from(document.querySelectorAll(MESSAGE_SELECTOR)).filter(hasLayout);
  }

  function collectVisibleBubbleIds(nodes = mountedMessages()) {
    return [...new Set(nodes.map(getMessageBubbleId).filter(Boolean))];
  }

  function getConversationTitleHint() {
    const titleSelectors = [
      "[data-testid='composer-title']",
      ".composer-title",
      ".pane-header",
      ".monaco-workbench .part.editor .title"
    ];
    for (const selector of titleSelectors) {
      const node = Array.from(document.querySelectorAll(selector)).find(hasLayout);
      const text = trimText(node?.textContent || "");
      if (text) {
        return text;
      }
    }
    return trimText(document.title || "");
  }

  function scheduleHelperSync() {
    if (!getHelperConfig()) {
      state.storage.status = "unavailable";
      return;
    }
    if (document.hidden || state.storage.resolving || state.helperTimer) {
      return;
    }
    const normalDelay = state.storage.status === "idle" || state.storage.status === "loading"
      ? 0
      : HELPER_SYNC_DEBOUNCE_MS;
    const retryDelay = Math.max(0, state.storage.retryAfter - Date.now());
    const delay = Math.max(normalDelay, retryDelay);
    state.helperTimer = window.setTimeout(syncStorageQuestions, delay);
  }

  function resetHelperRetry() {
    state.storage.retryCount = 0;
    state.storage.retryAfter = 0;
  }

  function recordHelperFailure(error) {
    const retryIndex = Math.min(state.storage.retryCount, HELPER_RETRY_DELAYS_MS.length - 1);
    state.storage.lastError = String(error?.message || error || "helper unavailable");
    state.storage.retryCount += 1;
    state.storage.retryAfter = Date.now() + HELPER_RETRY_DELAYS_MS[retryIndex];
  }

  function setStorageQuestions(questions) {
    state.storage.questions = questions;
    state.storage.byBubbleId = new Map(questions.map(question => [question.bubbleId, question]));
  }

  function cacheHistory(composerId, questions) {
    const cache = state.conversationCache;
    cache.delete(composerId);
    if (questions.length > CACHED_QUESTION_LIMIT) return;
    cache.set(composerId, questions);
    let count = 0;
    for (const list of cache.values()) count += list.length;
    while (count > CACHED_QUESTION_LIMIT || cache.size > CONVERSATION_CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      count -= cache.get(oldest).length;
      cache.delete(oldest);
    }
  }

  function beginFullHistoryLoading(composerId) {
    window.clearTimeout(state.helperTimer);
    state.helperTimer = 0;
    state.storage.requestEpoch += 1;
    state.storage.requestController?.abort();
    state.storage.requestController = null;
    state.storage.resolving = false;
    const cached = state.conversationCache.get(composerId);
    state.storage.composerId = cached ? composerId : "";
    setStorageQuestions(cached || []);
    state.storage.status = cached ? "ok" : "loading";
    state.storage.needsRefresh = true;
    state.storage.lastSignature = "";
    state.storage.lastError = "";
    resetHelperRetry();
    for (const record of state.records.values()) {
      record.items.clear();
      record.bridgeComposerId = "";
      record.storageComposerId = "";
    }
    closeAll();
    scheduleHelperSync();
    scheduleUpdate();
  }

  async function syncStorageQuestions() {
    state.helperTimer = 0;
    if (document.hidden) return;
    const nodes = mountedMessages();
    ingestGlobalBridge(nodes);
    if (state.storage.resolving) {
      return;
    }

    const bridgeComposerId = state.bridge?.composerId ? String(state.bridge.composerId) : "";
    if (!bridgeComposerId && !nodes.length && !state.domScroller) return;
    const visibleBubbleIds = collectVisibleBubbleIds(nodes);
    const title = bridgeComposerId ? "" : getConversationTitleHint();
    const signature = `${bridgeComposerId}::${visibleBubbleIds.join("|")}::${title}`;
    if (!state.storage.needsRefresh && signature === state.storage.lastSignature && state.storage.status === "ok") {
      return;
    }
    if (
      !state.storage.needsRefresh && hasLoadedStorageQuestions() &&
      visibleBubbleIds.length > 0 &&
      visibleBubbleIds.every((bubbleId) => state.storage.byBubbleId.has(bubbleId))
    ) {
      state.storage.lastSignature = signature;
      return;
    }

    state.storage.resolving = true;
    const requestEpoch = state.storage.requestEpoch;
    const requestController = new AbortController();
    state.storage.requestController = requestController;
    if (!hasLoadedStorageQuestions()) {
      state.storage.status = "loading";
    }
    state.storage.lastSignature = signature;
    try {
      const payload = bridgeComposerId
        ? await helperFetchJson(`/questions?composerId=${encodeURIComponent(bridgeComposerId)}`, { signal: requestController.signal })
        : await helperFetchJson("/questions-for-visible-bubbles", {
          method: "POST",
          signal: requestController.signal,
          body: JSON.stringify({ visibleBubbleIds, title })
        });
      if (requestEpoch !== state.storage.requestEpoch) return;
      const payloadStatus = payload?.status || (Array.isArray(payload?.questions) ? "ok" : "unavailable");
      if (!payload || payloadStatus !== "ok" || !Array.isArray(payload.questions)) {
        state.storage.status = payloadStatus;
        recordHelperFailure(`helper ${state.storage.status}`);
        scheduleUpdate();
        return;
      }
      if (bridgeComposerId && payload.composerId !== bridgeComposerId) {
        throw new Error("helper returned a different conversation");
      }
      state.storage.composerId = String(payload.composerId || "");
      setStorageQuestions(payload.questions.map(normalizeStorageQuestion).filter(Boolean));
      state.storage.status = "ok";
      state.storage.needsRefresh = false;
      state.storage.lastError = "";
      if (state.storage.composerId) {
        cacheHistory(state.storage.composerId, state.storage.questions);
      }
      resetHelperRetry();
      scheduleUpdate();
    } catch (error) {
      if (requestEpoch !== state.storage.requestEpoch) return;
      state.storage.status = "error";
      recordHelperFailure(error);
      scheduleUpdate();
    } finally {
      if (requestEpoch === state.storage.requestEpoch) {
        state.storage.resolving = false;
        state.storage.requestController = null;
      }
    }
  }

  function normalizeStorageQuestion(question) {
    const bubbleId = question?.bubbleId ? String(question.bubbleId) : "";
    const text = truncateText(String(question?.text || ""));
    if (!bubbleId || !text) {
      return null;
    }
    const headerIndex = Number(question.headerIndex);
    const questionIndex = Number(question.questionIndex);
    const contentHeightHint = Number(question.contentHeightHint);
    const scrollRatioHint = Number(question.scrollRatioHint);
    return {
      bubbleId,
      text,
      headerIndex: Number.isFinite(headerIndex) ? headerIndex : undefined,
      questionIndex: Number.isFinite(questionIndex) ? questionIndex : undefined,
      contentHeightHint: Number.isFinite(contentHeightHint) ? contentHeightHint : 64,
      scrollRatioHint: Number.isFinite(scrollRatioHint) ? clamp(scrollRatioHint, 0, 1) : undefined
    };
  }

  function getMessageText(node) {
    const preferred = node.querySelector(".message-text, [data-lexical-editor], .markdown, p");
    return truncateText((preferred || node).textContent);
  }

  function getAnchorNode(node) {
    return node.closest(".composer-human-ai-pair-container, .virtualized-composer-messages-row") || node;
  }

  function getMessageBubbleId(node) {
    const carrier = node.closest("[data-message-id], [data-server-bubble-id], [data-bubble-id]") || node;
    const attrNames = ["data-message-id", "data-server-bubble-id", "data-bubble-id", "data-message-request-id"];
    for (const name of attrNames) {
      const value = carrier.getAttribute(name) || node.getAttribute(name);
      if (value) {
        return value;
      }
    }
    return "";
  }

  function getMessageIndex(node) {
    const value = node.getAttribute("data-message-index");
    return value === null || value === "" ? undefined : Number(value);
  }

  function getMessageKey(node, text, bubbleId = getMessageBubbleId(node)) {
    if (bubbleId) {
      return getBubbleKey(bubbleId);
    }

    const messageIndex = node.getAttribute("data-message-index");
    if (messageIndex) {
      return `index:${messageIndex}:${text.slice(0, 80)}`;
    }

    return `text:${text.slice(0, 110)}`;
  }

  function getBubbleKey(bubbleId) {
    return `bubble:${bubbleId}`;
  }

  function isScrollableOverflowValue(value) {
    return value === "auto" || value === "scroll" || value === "overlay";
  }

  function isFrameworkScrollContainer(node) {
    const className = String(node?.className || "");
    return className.includes("monaco-scrollable-element") ||
      className.includes("virtualized-composer-messages-scroll-container") ||
      className.includes("scrollable");
  }

  function findScrollContainer(node) {
    const nativeScroller = state.bridge?.scroller;
    if (nativeScroller?.contains(node)) return nativeScroller;
    let frameworkScroller = null;
    let current = node.parentElement;

    while (current && current !== document.body && current !== document.documentElement) {
      if (current.clientHeight > 80) {
        const overflowY = window.getComputedStyle(current).overflowY;
        if (isScrollableOverflowValue(overflowY)) return current;
        if (!frameworkScroller && isFrameworkScrollContainer(current)) {
          frameworkScroller = current;
        }
      }
      current = current.parentElement;
    }

    // A short virtualized conversation may not overflow its real scroller yet.
    // Message rows can still report scrollHeight > clientHeight while using
    // overflow: visible, so size deltas alone are not evidence of scroll ownership.
    return frameworkScroller || document.scrollingElement || document.documentElement;
  }

  function getRecord(scroller) {
    let record = state.records.get(scroller);
    if (record) {
      return record;
    }

    const overlay = document.createElement("div");
    overlay.className = `${NS}-overlay`;
    overlay.dataset.cursorQuestionMinimap = "true";

    const rail = document.createElement("div");
    rail.className = `${NS}-rail`;
    overlay.appendChild(rail);

    const popover = document.createElement("div");
    popover.className = `${NS}-popover`;
    overlay.appendChild(popover);

    record = {
      scroller,
      diagnosticId: state.nextRecordId++,
      createdAt: Date.now(),
      overlay,
      rail,
      popover,
      items: new Map(),
      mountedItems: new Set(),
      liveNodes: [],
      viewItems: [],
      closeTimer: 0,
      cleanupTimer: 0,
      typingPinned: false,
      kbdIndex: -1,
      panelWidth: POPOVER_OPEN_WIDTH_PX,
      popoverTop: 0,
      popoverEstimatedHeight: 0,
      lastRailActiveIndex: -1,
      lastRailViewportHeight: 0,
      searchQuery: ""
    };

    rail.addEventListener("scroll", () => updateRailFadeClasses(record), { passive: true });
    overlay.addEventListener("pointerenter", () => setOpen(record, true));
    overlay.addEventListener("focusin", event => {
      if (rail.contains(event.target)) {
        setOpen(record, true, { skipSearchFocus: true });
      }
    });
    overlay.addEventListener("pointerleave", event => {
      if (!event.relatedTarget || !overlay.contains(event.relatedTarget)) {
        scheduleClose(record);
      }
    });
    popover.addEventListener("pointerenter", () => setOpen(record, true));
    popover.addEventListener("pointerleave", event => {
      if (!event.relatedTarget || !overlay.contains(event.relatedTarget)) {
        scheduleClose(record);
      }
    });
    popover.addEventListener("pointerdown", (event) => event.stopPropagation());
    overlay.addEventListener("click", event => {
      const button = event.target.closest?.("button[data-position]");
      const item = button && record.viewItems[Number(button.dataset.position)];
      if (!item) return;
      event.preventDefault();
      event.stopPropagation();
      record.typingPinned = false;
      record.kbdIndex = -1;
      clearKbdHover(record);
      jumpToItem(record, getCurrentItemForJump(record, item));
    });
    state.records.set(scroller, record);
    return record;
  }

  function setOpen(record, open, options = {}) {
    window.clearTimeout(record.closeTimer);
    record.closeTimer = 0;
    window.clearTimeout(record.cleanupTimer);
    record.cleanupTimer = 0;
    const wasOpen = record.overlay.classList.contains(`${NS}-open`);
    if (open) {
      closeAll(record);
      ensureQuestionList(record);
      updatePopoverTransformOrigin(record);
      if (!wasOpen) {
        scrollActiveListItemIntoView(record, { onlyIfNeeded: false });
        // Commit the collapsed starting frame so width/scaleY/bar transitions always animate smoothly.
        void record.popover.offsetWidth;
      }
    } else {
      record.typingPinned = false;
      record.kbdIndex = -1;
      clearKbdHover(record);
      updatePopoverTransformOrigin(record);
    }
    record.overlay.classList.toggle(`${NS}-open`, open);
    if (open) {
      scheduleActiveListScroll(record, { onlyIfNeeded: wasOpen });
      if (!options.skipSearchFocus) {
        window.requestAnimationFrame(() => {
          if (record.overlay.classList.contains(`${NS}-open`)) {
            const input = record.popover.querySelector(`.${NS}-search-input`);
            if (input && document.activeElement !== input) {
              input.focus({ preventScroll: true });
            }
          }
        });
      }
    } else {
      blurOverlayFocus(record);
      if (record.viewItems.length > 80 && record.list && !record.searchQuery) {
        record.cleanupTimer = window.setTimeout(() => {
          record.cleanupTimer = 0;
          if (!record.overlay.classList.contains(`${NS}-open`) && record.viewItems.length > 80 && record.list && !record.searchQuery) {
            record.popover.replaceChildren();
            record.popoverInner = null;
            record.searchInput = null;
            record.searchMeta = null;
            record.searchClear = null;
            record.list = null;
          }
        }, POPOVER_CLEANUP_DELAY_MS);
      }
    }
  }

  function scheduleClose(record) {
    if (record.typingPinned) {
      return;
    }
    window.clearTimeout(record.closeTimer);
    record.closeTimer = window.setTimeout(() => {
      setOpen(record, false);
    }, POPOVER_CLOSE_DELAY_MS);
  }

  function closeAll(exceptRecord) {
    for (const record of state.records.values()) {
      if (record === exceptRecord) {
        continue;
      }
      setOpen(record, false);
    }
  }

  function blurOverlayFocus(record) {
    const focused = document.activeElement;
    if (focused && record.overlay.contains(focused)) {
      focused.blur();
    }
  }

  function handleDocumentPointerDown(event) {
    const path = event.composedPath?.() || [];
    const insideOverlay = Array.from(state.records.values()).some((record) => (
      path.includes(record.overlay) || record.overlay.contains(event.target)
    ));
    if (!insideOverlay) {
      closeAll();
    }
  }

  function handleDocumentKeyDown(event) {
    if (event.key === "Escape") {
      closeAll();
    }
  }

  function collectGroups(nodes) {
    const currentScroller = state.bridge?.scroller || state.domScroller;
    const visibleScroller = currentScroller && isVisible(currentScroller) ? currentScroller : null;
    if (visibleScroller && (state.bridge?.messages.length || hasLoadedStorageQuestions())) getRecord(visibleScroller);
    collectLiveItems(nodes, visibleScroller);
    mergeBridgeItems();
    mergeStorageItems();
    if (shouldSuppressPartialDomOnlyOverlay(nodes)) return [];

    let largest = null;
    for (const record of state.records.values()) {
      if (record.items.size && (!largest || record.items.size > largest.items.size) &&
          isCurrentConversationScroller(record.scroller) && isVisible(record.scroller)) largest = record;
    }
    return largest ? [{ record: largest, scroller: largest.scroller, items: getSortedItems(largest) }] : [];
  }

  function shouldSuppressPartialDomOnlyOverlay(nodes) {
    if (!getHelperConfig()) {
      return false;
    }
    if (hasLoadedStorageQuestions()) {
      return false;
    }
    if (state.bridge?.composerId && state.bridge.messages.length > 0) {
      if (state.bridge.scroller && isVisible(state.bridge.scroller)) return false;
      const bridgeIds = new Set(state.bridge.messages.map((message) => message.bubbleId));
      if (collectVisibleBubbleIds(nodes).some((bubbleId) => bridgeIds.has(bubbleId))) return false;
    }
    return !state.storage.lastError && (
      state.storage.status === "idle" ||
      state.storage.status === "loading" ||
      state.storage.resolving
    );
  }

  function hasLoadedStorageQuestions() {
    return !!state.storage.composerId && state.storage.questions.length > 0;
  }

  function collectLiveItems(nodes, visibleScroller) {
    for (const record of state.records.values()) {
      record.liveNodes = [];
      // A virtual row can disappear or be recycled for a different question.
      for (const item of record.mountedItems) {
        item.node = null;
        item.anchor = null;
      }
      record.mountedItems.clear();
    }
    for (const node of nodes) {
      const text = getMessageText(node);
      if (!text) {
        continue;
      }

      const scroller = findScrollContainer(node);
      if (!scroller || (scroller !== visibleScroller && !isVisible(scroller)) || !isCurrentConversationScroller(scroller)) {
        continue;
      }

      const record = getRecord(scroller);
      const item = upsertItem(record, node, text);
      record.liveNodes.push({ node, text, bubbleId: item.bubbleId, index: item.index });
    }
    if (nodes.length || state.bridge?.composerId || state.domScroller) scheduleHelperSync();
  }

  function collectLiveItemsForScroller(scroller) {
    const record = state.records.get(scroller);
    if (!record) return;
    const nodes = Array.from(scroller.querySelectorAll(MESSAGE_SELECTOR)).filter(hasLayout);
    for (const node of nodes) {
      const text = getMessageText(node);
      if (!text || findScrollContainer(node) !== scroller) {
        continue;
      }
      upsertItem(record, node, text);
    }
  }

  function upsertItem(record, node, text) {
    const anchor = getAnchorNode(node);
    const top = getAbsoluteTop(record.scroller, anchor);
    const bubbleId = getMessageBubbleId(node);
    const key = getMessageKey(node, text, bubbleId);
    const existing = record.items.get(key);
    const index = getMessageIndex(node);
    const storageQuestion = findStorageQuestionForLiveMessage(bubbleId, text);
    const item = existing || {
      key,
      text,
      bubbleId,
      node,
      anchor,
      top,
      index: Number.isFinite(index) ? index : undefined,
      source: "dom",
      firstSeen: Date.now(),
      lastSeen: Date.now()
    };

    item.text = text;
    item.bubbleId = bubbleId || item.bubbleId;
    item.node = node;
    item.anchor = anchor;
    item.top = Number.isFinite(top) ? top : item.top;
    item.index = Number.isFinite(index) ? index : item.index;
    applyStorageQuestionMetadata(item, storageQuestion);
    item.source = "dom";
    item.lastSeen = Date.now();
    record.items.set(key, item);
    record.mountedItems.add(item);
    return item;
  }

  function findStorageQuestionForLiveMessage(bubbleId, text) {
    if (bubbleId) return state.storage.byBubbleId.get(bubbleId) || null;
    return findStorageQuestionByText(text);
  }

  function findStorageQuestionByText(text) {
    const matches = (state.storage.questions || []).filter((question) => textsMatch(question.text, text));
    return matches.length === 1 ? matches[0] : null;
  }

  function canUseStorageTextFallback(item) {
    if (item.source !== "sqlite") {
      return false;
    }
    const match = findStorageQuestionByText(item.text);
    if (!match) {
      return false;
    }
    if (item.bubbleId && match.bubbleId !== item.bubbleId) {
      return false;
    }
    if (Number.isFinite(item.questionIndex) && Number.isFinite(match.questionIndex) && match.questionIndex !== item.questionIndex) {
      return false;
    }
    return true;
  }

  function applyStorageQuestionMetadata(item, question) {
    if (!question) {
      return;
    }
    item.headerIndex = question.headerIndex;
    item.questionIndex = question.questionIndex;
    item.contentHeightHint = question.contentHeightHint;
    item.scrollRatioHint = question.scrollRatioHint;
  }

  function mergeBridgeItems() {
    const bridge = state.bridge;
    if (!bridge || bridge.messages.length === 0) {
      return;
    }

    const visibleRecords = Array.from(state.records.values()).filter((record) => isVisible(record.scroller) && isCurrentConversationScroller(record.scroller));
    if (visibleRecords.length === 0) {
      return;
    }

    const bridgeKeys = bridge.byBubbleId;
    for (const record of visibleRecords) {
      if (record.bridgeComposerId !== bridge.composerId) {
        for (const [key, item] of record.items.entries()) {
          if (item.source === "bridge" && !item.node) {
            record.items.delete(key);
          }
        }
        record.bridgeComposerId = bridge.composerId;
      }

      for (const [key, item] of record.items.entries()) {
        if (item.source === "bridge" && !item.node && !bridgeKeys.has(item.bubbleId)) {
          record.items.delete(key);
        }
      }

      const anchors = [...record.mountedItems].filter(item => item.node?.isConnected &&
        Number.isFinite(item.index) && Number.isFinite(item.top)).sort((a, b) => a.index - b.index);
      const maxTop = getMaxScrollTop(record.scroller);
      for (const message of bridge.messages) {
        upsertBridgeItem(record, message, bridge, anchors, maxTop);
      }
      reconcileLiveBridgeItems(record);
    }
  }

  function upsertBridgeItem(record, message, bridge, anchors, maxTop) {
    const key = getBubbleKey(message.bubbleId);
    const existing = record.items.get(key);
    const item = existing || {
      key,
      text: message.text,
      bubbleId: message.bubbleId,
      index: message.index,
      source: "bridge",
      firstSeen: Date.now(),
      lastSeen: Date.now()
    };

    item.text = message.text;
    item.bubbleId = message.bubbleId;
    item.index = Number.isFinite(message.index) ? message.index : item.index;
    item.revealBubble = bridge.revealBubble;
    item.scrollBubbleToStart = bridge.scrollBubbleToStart;
    if (!item.node) {
      item.source = "bridge";
    }

    if (!Number.isFinite(item.top)) item.top = estimateBridgeTop(anchors, message.index, bridge.messages.length, maxTop);

    item.lastSeen = Date.now();
    record.items.set(key, item);
  }

  function mergeStorageItems() {
    const storage = state.storage;
    if (!storage.composerId || storage.questions.length === 0 ||
        (state.bridge?.composerId && state.bridge.composerId !== storage.composerId)) {
      return;
    }

    const visibleRecords = Array.from(state.records.values()).filter((record) => isVisible(record.scroller) && isCurrentConversationScroller(record.scroller));
    if (visibleRecords.length === 0) {
      return;
    }

    const storageKeys = storage.byBubbleId;
    const currentBridgeIds = state.bridge?.composerId === storage.composerId ? state.bridge.byBubbleId : null;
    for (const record of visibleRecords) {
      if (record.storageComposerId !== storage.composerId) {
        for (const [key, item] of record.items.entries()) {
          if (item.source === "sqlite" && !item.node) {
            record.items.delete(key);
          }
        }
        record.storageComposerId = storage.composerId;
      }

      for (const [key, item] of record.items.entries()) {
        const inCurrentBridge = currentBridgeIds?.has(item.bubbleId);
        if (!inCurrentBridge && !isItemInStorage(item, storageKeys)) {
          record.items.delete(key);
        }
      }

      for (const question of storage.questions) {
        upsertStorageItem(record, question);
      }
      reconcileLiveStorageItems(record);
    }
  }

  function upsertStorageItem(record, question) {
    const key = getBubbleKey(question.bubbleId);
    const existing = record.items.get(key);
    const item = existing || {
      key,
      text: question.text,
      bubbleId: question.bubbleId,
      source: "sqlite",
      firstSeen: Date.now(),
      lastSeen: Date.now()
    };

    item.text = question.text;
    item.bubbleId = question.bubbleId;
    applyStorageQuestionMetadata(item, question);
    if (!item.node) {
      item.source = "sqlite";
    }
    item.lastSeen = Date.now();
    record.items.set(key, item);
  }

  function reconcileLiveBridgeItems(record) {
    const liveItems = [...record.mountedItems].filter(item => !item.bubbleId);
    if (!liveItems.length) return;
    const bridgeItems = Array.from(record.items.values())
      .filter((item) => item.bubbleId && item.revealBubble);

    for (const liveItem of liveItems) {
      const bridgeItem = bridgeItems.find((candidate) => (
        candidate !== liveItem &&
        (
          (liveItem.bubbleId && candidate.bubbleId === liveItem.bubbleId) ||
          canReconcileItemsByText(liveItem, candidate)
        )
      ));
      if (!bridgeItem) {
        continue;
      }

      bridgeItem.node = liveItem.node;
      bridgeItem.anchor = liveItem.anchor;
      bridgeItem.top = liveItem.top;
      bridgeItem.index = liveItem.index;
      bridgeItem.source = "dom";
      bridgeItem.lastSeen = Date.now();
      if (liveItem.key !== bridgeItem.key) {
        record.items.delete(liveItem.key);
        record.mountedItems.delete(liveItem);
        record.mountedItems.add(bridgeItem);
      }
    }
  }

  function isItemInStorage(item, storageKeys) {
    if (item.bubbleId) {
      return storageKeys.has(item.bubbleId);
    }
    return !!findStorageQuestionByText(item.text);
  }

  function reconcileLiveStorageItems(record) {
    const liveItems = [...record.mountedItems].filter(item => !item.bubbleId);
    if (!liveItems.length) return;
    const storageItems = Array.from(record.items.values())
      .filter((item) => item.bubbleId && Number.isFinite(item.questionIndex));

    for (const liveItem of liveItems) {
      const storageItem = storageItems.find((candidate) => (
        candidate !== liveItem &&
        (
          (liveItem.bubbleId && candidate.bubbleId === liveItem.bubbleId) ||
          canReconcileItemsByText(liveItem, candidate)
        )
      ));
      if (!storageItem) {
        continue;
      }

      storageItem.node = liveItem.node;
      storageItem.anchor = liveItem.anchor;
      storageItem.top = liveItem.top;
      storageItem.index = liveItem.index;
      storageItem.source = "dom";
      storageItem.lastSeen = Date.now();
      if (liveItem.key !== storageItem.key) {
        record.items.delete(liveItem.key);
        record.mountedItems.delete(liveItem);
        record.mountedItems.add(storageItem);
      }
    }
  }

  function canReconcileItemsByText(liveItem, candidate) {
    const hasConflictingBubble = !!liveItem.bubbleId && !!candidate.bubbleId && liveItem.bubbleId !== candidate.bubbleId;
    const hasConflictingIndex = Number.isFinite(liveItem.index) && Number.isFinite(candidate.index) && liveItem.index !== candidate.index;
    return !hasConflictingBubble && !hasConflictingIndex && textsMatch(candidate.text, liveItem.text);
  }

  function estimateBridgeTop(live, index, count, maxTop) {
    if (!Number.isFinite(index) || count <= 1) return undefined;
    let lo = 0, hi = live.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (live[mid].index < index) lo = mid + 1;
      else hi = mid;
    }
    const before = live[lo - 1], after = live[lo];
    if (before && after && before !== after && after.index !== before.index) {
      const ratio = (index - before.index) / (after.index - before.index);
      return before.top + (after.top - before.top) * ratio;
    }
    if (before && before.index === index) {
      return before.top;
    }
    if (after && after.index === index) {
      return after.top;
    }

    return (index / (count - 1)) * maxTop;
  }

  function getItemScrollRatio(item) {
    if (Number.isFinite(item?.scrollRatioHint)) {
      return clamp(item.scrollRatioHint, 0, 1);
    }
    return undefined;
  }

  function getMeasuredQuestionItems(record) {
    return getSortedItems(record)
      .map((candidate) => ({
        item: candidate,
        questionIndex: candidate.questionIndex,
        ratio: getItemScrollRatio(candidate),
        top: getBestKnownTop(record, candidate)
      }))
      .filter((candidate) => (
        Number.isFinite(candidate.questionIndex) &&
        Number.isFinite(candidate.top)
      ))
      .sort((a, b) => a.questionIndex - b.questionIndex);
  }

  function getLiveQuestionItems(record) {
    return [...record.mountedItems]
      .map((candidate) => ({
        item: candidate,
        questionIndex: candidate.questionIndex,
        ratio: getItemScrollRatio(candidate),
        top: isItemNodeCurrent(record, candidate)
          ? getAbsoluteTop(record.scroller, candidate.anchor || getAnchorNode(candidate.node))
          : undefined
      }))
      .filter((candidate) => (
        Number.isFinite(candidate.questionIndex) &&
        Number.isFinite(candidate.top)
      ))
      .sort((a, b) => a.questionIndex - b.questionIndex);
  }

  function interpolateTop(before, after, targetValue, valueKey) {
    if (before && after && before !== after && after[valueKey] !== before[valueKey]) {
      const ratio = (targetValue - before[valueKey]) / (after[valueKey] - before[valueKey]);
      return before.top + (after.top - before.top) * ratio;
    }
    if (before && before[valueKey] === targetValue) {
      return before.top;
    }
    if (after && after[valueKey] === targetValue) {
      return after.top;
    }
    return undefined;
  }

  function estimateFromMeasuredWindow(record, item) {
    const measured = getMeasuredQuestionItems(record);
    if (measured.length === 0) {
      return undefined;
    }

    const targetRatio = getItemScrollRatio(item);
    if (Number.isFinite(targetRatio)) {
      const byRatio = measured
        .filter((candidate) => Number.isFinite(candidate.ratio))
        .sort((a, b) => a.ratio - b.ratio);
      const before = [...byRatio].reverse().find((candidate) => candidate.ratio <= targetRatio);
      const after = byRatio.find((candidate) => candidate.ratio >= targetRatio);
      const interpolated = interpolateTop(before, after, targetRatio, "ratio");
      if (Number.isFinite(interpolated)) {
        return interpolated;
      }

      const maxScrollTop = getMaxScrollTop(record.scroller);
      if (before) {
        return before.top + (targetRatio - before.ratio) * maxScrollTop;
      }
      if (after) {
        return after.top - (after.ratio - targetRatio) * maxScrollTop;
      }
    }

    if (Number.isFinite(item.questionIndex)) {
      const before = [...measured].reverse().find((candidate) => candidate.questionIndex <= item.questionIndex);
      const after = measured.find((candidate) => candidate.questionIndex >= item.questionIndex);
      const interpolated = interpolateTop(before, after, item.questionIndex, "questionIndex");
      if (Number.isFinite(interpolated)) {
        return interpolated;
      }

      const count = Math.max(1, getSortedItems(record).filter((candidate) => Number.isFinite(candidate.questionIndex)).length);
      const averageGap = count > 1 ? getMaxScrollTop(record.scroller) / (count - 1) : getClientHeight(record.scroller);
      if (before) {
        return before.top + (item.questionIndex - before.questionIndex) * averageGap;
      }
      if (after) {
        return after.top - (after.questionIndex - item.questionIndex) * averageGap;
      }
    }

    return undefined;
  }

  function interpolateSorted(points, value, field) {
    let lo = 0, hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (points[mid][field] <= value) lo = mid + 1;
      else hi = mid;
    }
    return interpolateTop(points[lo - 1], points[lo], value, field);
  }

  function liveRatioOrder(liveItems) {
    return liveItems.filter(point => Number.isFinite(point.ratio)).sort((a, b) => a.ratio - b.ratio);
  }

  function estimateFromLiveWindow(item, liveItems, byRatio = liveRatioOrder(liveItems)) {
    const ratio = getItemScrollRatio(item);
    if (Number.isFinite(ratio)) {
      const estimate = interpolateSorted(byRatio, ratio, "ratio");
      if (Number.isFinite(estimate)) return estimate;
    }
    if (Number.isFinite(item.questionIndex)) return interpolateSorted(liveItems, item.questionIndex, "questionIndex");
    return undefined;
  }

  function estimateRatioTop(record, item, questionCount) {
    const ratio = getItemScrollRatio(item);
    if (Number.isFinite(ratio)) {
      return ratio * getMaxScrollTop(record.scroller);
    }

    if (!Number.isFinite(item.questionIndex)) {
      return item.top;
    }

    const count = questionCount ?? getSortedItems(record).filter(candidate => Number.isFinite(candidate.questionIndex)).length;
    if (count <= 1) {
      return getScrollTop(record.scroller);
    }
    return (item.questionIndex / (count - 1)) * getMaxScrollTop(record.scroller);
  }

  function getActiveEstimatedTop(record, item, liveItems = getLiveQuestionItems(record), byRatio, questionCount) {
    if (isItemNodeCurrent(record, item)) {
      return getAbsoluteTop(record.scroller, item.anchor || getAnchorNode(item.node));
    }

    const liveEstimate = estimateFromLiveWindow(item, liveItems, byRatio);
    if (Number.isFinite(liveEstimate)) {
      return liveEstimate;
    }

    return estimateRatioTop(record, item, questionCount);
  }

  function estimateStorageTop(record, item) {
    const measuredEstimate = estimateFromMeasuredWindow(record, item);
    if (Number.isFinite(measuredEstimate)) {
      return measuredEstimate;
    }

    const ratio = getItemScrollRatio(item);
    if (Number.isFinite(ratio)) {
      return ratio * getMaxScrollTop(record.scroller);
    }

    if (!Number.isFinite(item.questionIndex)) {
      return item.top;
    }

    const items = getSortedItems(record);
    const measured = getMeasuredQuestionItems(record);

    const before = [...measured].reverse().find((candidate) => candidate.questionIndex <= item.questionIndex);
    const after = measured.find((candidate) => candidate.questionIndex >= item.questionIndex);
    const interpolated = interpolateTop(before, after, item.questionIndex, "questionIndex");
    if (Number.isFinite(interpolated)) {
      return interpolated;
    }

    const count = Math.max(1, items.filter((candidate) => Number.isFinite(candidate.questionIndex)).length);
    if (count <= 1) {
      return getScrollTop(record.scroller);
    }
    return (item.questionIndex / (count - 1)) * getMaxScrollTop(record.scroller);
  }

  function getEstimatedTop(record, item) {
    const top = getBestKnownTop(record, item);
    if (Number.isFinite(top)) {
      return top;
    }
    return estimateStorageTop(record, item);
  }

  function seekToStorageItem(record, item, attempt = 0, bounds = null) {
    if (attempt >= SQLITE_SEEK_MAX_ATTEMPTS) {
      return;
    }

    collectLiveItemsForScroller(record.scroller);
    const mountedItem = findLiveItem(record, item);
    if (mountedItem) {
      const mountedTop = getBestKnownTop(record, mountedItem);
      if (Number.isFinite(mountedTop)) {
        setScrollTopNow(record.scroller, mountedTop - SCROLL_PADDING_PX);
        flash(mountedItem.node);
        scheduleUpdate();
      }
      return;
    }

    const maxScrollTop = getMaxScrollTop(record.scroller);
    const nextBounds = bounds || {
      low: 0,
      high: maxScrollTop,
      hasDirectionalEvidence: false
    };
    nextBounds.high = Math.min(nextBounds.high, maxScrollTop);

    const liveItems = getLiveQuestionItems(record);
    let nextTop = estimateFromLiveWindow(item, liveItems);
    if (!Number.isFinite(nextTop) && Number.isFinite(item.questionIndex) && liveItems.length > 0) {
      const first = liveItems[0];
      const last = liveItems[liveItems.length - 1];
      const currentScrollTop = getScrollTop(record.scroller);
      if (item.questionIndex < first.questionIndex) {
        nextBounds.high = Math.min(nextBounds.high, currentScrollTop);
        nextBounds.hasDirectionalEvidence = true;
      } else if (item.questionIndex > last.questionIndex) {
        nextBounds.low = Math.max(nextBounds.low, currentScrollTop);
        nextBounds.hasDirectionalEvidence = true;
      }
    }

    if (!Number.isFinite(nextTop) && Number.isFinite(getItemScrollRatio(item)) && (!nextBounds.hasDirectionalEvidence || attempt === 0)) {
      nextTop = estimateRatioTop(record, item);
    }

    const minDirectionalRange = Math.max(64, getClientHeight(record.scroller) * 0.2);
    if (!Number.isFinite(nextTop) && nextBounds.hasDirectionalEvidence && nextBounds.high - nextBounds.low > minDirectionalRange) {
      nextTop = (nextBounds.low + nextBounds.high) * 0.5;
    }

    if (!Number.isFinite(nextTop)) {
      return;
    }

    setScrollTopNow(record.scroller, nextTop - SCROLL_PADDING_PX);

    const delay = SQLITE_SEEK_DELAYS_MS[Math.min(attempt, SQLITE_SEEK_DELAYS_MS.length - 1)];
    window.setTimeout(() => {
      collectLiveItemsForScroller(record.scroller);
      const currentItem = findLiveItem(record, item);
      if (currentItem) {
        const top = getBestKnownTop(record, currentItem);
        if (Number.isFinite(top)) {
          setScrollTopNow(record.scroller, top - SCROLL_PADDING_PX);
          flash(currentItem.node);
        }
        scheduleUpdate();
        return;
      }
      seekToStorageItem(record, item, attempt + 1, nextBounds);
    }, delay);
  }

  function getSortedItems(record) {
    return Array.from(record.items.values())
      .filter((item) => item.text)
      .sort((a, b) => {
        if (Number.isFinite(a.questionIndex) && Number.isFinite(b.questionIndex) && a.questionIndex !== b.questionIndex) {
          return a.questionIndex - b.questionIndex;
        }
        if (Number.isFinite(a.index) && Number.isFinite(b.index) && a.index !== b.index) {
          return a.index - b.index;
        }
        if (Number.isFinite(a.top) && Number.isFinite(b.top) && Math.abs(a.top - b.top) > 8) {
          return a.top - b.top;
        }
        return a.firstSeen - b.firstSeen;
      });
  }

  function getAbsoluteTop(scroller, node) {
    const anchor = getAnchorNode(node);
    if (isDocumentScroller(scroller)) {
      const nodeRect = anchor.getBoundingClientRect();
      return nodeRect.top + window.scrollY;
    }

    const nodeRect = anchor.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    return nodeRect.top - scrollerRect.top - (scroller.clientTop || 0) + getScrollTop(scroller);
  }

  function getVisualTop(scroller, node) {
    const nodeRect = node.getBoundingClientRect();
    if (isDocumentScroller(scroller)) {
      return nodeRect.top + window.scrollY;
    }

    const scrollerRect = scroller.getBoundingClientRect();
    return nodeRect.top - scrollerRect.top - (scroller.clientTop || 0) + getScrollTop(scroller);
  }

  function roundLayoutMetric(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number * 100) / 100 : null;
  }

  function snapshotLayoutRect(rect) {
    if (!rect) {
      return null;
    }
    return {
      left: roundLayoutMetric(rect.left),
      top: roundLayoutMetric(rect.top),
      right: roundLayoutMetric(rect.right),
      bottom: roundLayoutMetric(rect.bottom),
      width: roundLayoutMetric(rect.width),
      height: roundLayoutMetric(rect.height)
    };
  }

  function describeLayoutElement(element) {
    if (!element || !(element instanceof Element)) {
      return null;
    }
    return {
      tag: String(element.tagName || "").toLowerCase(),
      id: String(element.id || "").slice(0, 120),
      className: String(element.className || "").replace(/\s+/g, " ").trim().slice(0, 240),
      role: String(element.getAttribute("role") || "").slice(0, 80),
      testId: String(element.getAttribute("data-testid") || "").slice(0, 120)
    };
  }

  function describeScrollerLayout(scroller) {
    const style = window.getComputedStyle(scroller);
    return {
      ...describeLayoutElement(scroller),
      isDocumentScroller: isDocumentScroller(scroller),
      rect: snapshotLayoutRect(scroller.getBoundingClientRect()),
      clientWidth: scroller.clientWidth || 0,
      clientHeight: getClientHeight(scroller),
      scrollWidth: scroller.scrollWidth || 0,
      scrollHeight: scroller.scrollHeight || 0,
      scrollTop: roundLayoutMetric(getScrollTop(scroller)),
      overflowX: style.overflowX,
      overflowY: style.overflowY,
      position: style.position,
      transform: style.transform,
      contain: style.contain,
      willChange: style.willChange
    };
  }

  function collectLayoutAncestorTrace(node, selectedScroller) {
    const trace = [];
    let current = node?.parentElement;
    let depth = 0;
    while (current && depth < 18) {
      const style = window.getComputedStyle(current);
      const className = String(current.className || "");
      const qualifiesBySize = current.scrollHeight > current.clientHeight + 2 && current.clientHeight > 80;
      const qualifiesByOverflow = qualifiesBySize &&
        (style.overflowY === "auto" || style.overflowY === "scroll" || style.overflowY === "overlay");
      const frameworkLike = /scroll|composer|pane|editor/i.test(className);
      if (current === selectedScroller || qualifiesBySize || frameworkLike || style.transform !== "none") {
        trace.push({
          depth,
          selected: current === selectedScroller,
          qualifiesBySize,
          qualifiesByOverflow,
          ...describeLayoutElement(current),
          rect: snapshotLayoutRect(current.getBoundingClientRect()),
          clientHeight: current.clientHeight || 0,
          scrollHeight: current.scrollHeight || 0,
          overflowY: style.overflowY,
          position: style.position,
          transform: style.transform,
          contain: style.contain,
          willChange: style.willChange
        });
      }
      if (current === document.body || current === document.documentElement) {
        break;
      }
      current = current.parentElement;
      depth += 1;
    }
    return trace;
  }

  function getOverlayHorizontalLayout(rect) {
    const editPane = isEditPaneLayout(rect);
    const overlayWidth = editPane ? EDIT_OVERLAY_WIDTH_PX : AGENT_OVERLAY_WIDTH_PX;
    const rightInset = editPane ? EDIT_OVERLAY_RIGHT_INSET_PX : AGENT_OVERLAY_RIGHT_INSET_PX;
    const viewportRightGuard = editPane ? 8 : AGENT_OVERLAY_RIGHT_INSET_PX - AGENT_OVERLAY_WIDTH_PX;
    const viewportLeft = window.innerWidth - overlayWidth - viewportRightGuard;
    const scrollerLeft = rect.right - rightInset;
    const left = Math.max(0, Math.min(viewportLeft, scrollerLeft));
    return {
      editPane,
      overlayWidth,
      rightInset,
      viewportRightGuard,
      viewportLeft: roundLayoutMetric(viewportLeft),
      scrollerLeft: roundLayoutMetric(scrollerLeft),
      left: roundLayoutMetric(left)
    };
  }

  function snapshotOverlayLayout(overlay) {
    if (!overlay?.isConnected) {
      return {
        connected: false,
        inlineLeft: null,
        inlineTop: null,
        rect: null
      };
    }
    const style = window.getComputedStyle(overlay);
    return {
      connected: true,
      inlineLeft: roundLayoutMetric(Number.parseFloat(overlay.style.left)),
      inlineTop: roundLayoutMetric(Number.parseFloat(overlay.style.top)),
      inlineWidth: roundLayoutMetric(Number.parseFloat(overlay.style.width)),
      inlineHeight: roundLayoutMetric(Number.parseFloat(overlay.style.height)),
      rect: snapshotLayoutRect(overlay.getBoundingClientRect()),
      computedPosition: style.position,
      computedTransform: style.transform,
      offsetParent: describeLayoutElement(overlay.offsetParent)
    };
  }

  function recordGroupLayoutDiagnostic(group, context) {
    const { record, scroller, items } = group;
    const scrollerRect = scroller.getBoundingClientRect();
    const calculation = getOverlayHorizontalLayout(scrollerRect);
    const overlay = snapshotOverlayLayout(record.overlay);
    const suspicious = [];
    const inlineLeft = overlay.inlineLeft;
    const renderedLeft = overlay.rect?.left;

    if (!calculation.editPane && scrollerRect.right < window.innerWidth - 2) {
      suspicious.push("agent-scroller-right-inside-viewport");
    }
    if (inlineLeft !== null && Math.abs(inlineLeft - calculation.left) > 1) {
      suspicious.push("cached-inline-left-does-not-match-current-calculation");
    }
    if (inlineLeft !== null && renderedLeft !== null && Math.abs(renderedLeft - inlineLeft) > 2) {
      suspicious.push("fixed-element-rendered-with-containing-block-offset");
    }
    if (!isDocumentScroller(scroller) && scroller.scrollHeight <= scroller.clientHeight + 2) {
      suspicious.push("selected-scroller-is-no-longer-scrollable");
    }
    if (state.records.size > 1) {
      suspicious.push("multiple-scroll-container-records");
    }

    const liveNode = items.find((item) => item.node?.isConnected)?.node || null;
    const records = Array.from(state.records.values()).map((candidate) => {
      const candidateRect = candidate.scroller.getBoundingClientRect();
      return {
        id: candidate.diagnosticId,
        itemCount: candidate.items.size,
        visible: isVisible(candidate.scroller),
        scroller: describeLayoutElement(candidate.scroller),
        rect: snapshotLayoutRect(candidateRect),
        clientHeight: getClientHeight(candidate.scroller),
        scrollHeight: candidate.scroller.scrollHeight || 0
      };
    });
    const entry = {
      schemaVersion: 1,
      type: "layout",
      sequence: ++state.diagnostics.sequence,
      capturedAt: new Date().toISOString(),
      rendererVersion: VERSION,
      updateReasons: context.reasons,
      renderDecision: context.renderDecision,
      signatureChanged: context.signatureChanged,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: roundLayoutMetric(window.devicePixelRatio),
        visualViewport: window.visualViewport ? {
          width: roundLayoutMetric(window.visualViewport.width),
          height: roundLayoutMetric(window.visualViewport.height),
          offsetLeft: roundLayoutMetric(window.visualViewport.offsetLeft),
          offsetTop: roundLayoutMetric(window.visualViewport.offsetTop),
          scale: roundLayoutMetric(window.visualViewport.scale)
        } : null
      },
      activeRecordId: record.diagnosticId,
      activeRecordAgeMs: Date.now() - record.createdAt,
      itemCount: items.length,
      recordCount: state.records.size,
      records,
      conversation: snapshotConversationSelection(),
      scroller: describeScrollerLayout(scroller),
      calculation,
      overlay,
      documentLayout: {
        body: describeScrollerLayout(document.body),
        documentElement: describeScrollerLayout(document.documentElement)
      },
      ancestorTrace: collectLayoutAncestorTrace(liveNode, scroller),
      suspicious
    };

    const fingerprint = JSON.stringify({
      activeRecordId: entry.activeRecordId,
      conversation: entry.conversation,
      viewport: entry.viewport,
      records: entry.records,
      calculation: entry.calculation,
      overlay: entry.overlay,
      suspicious: entry.suspicious,
      renderDecision: entry.renderDecision
    });
    const now = Date.now();
    const heartbeatDue = now - state.diagnostics.lastRecordedAt >= LAYOUT_DIAGNOSTIC_HEARTBEAT_MS;
    if (fingerprint === state.diagnostics.lastFingerprint && !heartbeatDue) {
      return;
    }

    state.diagnostics.lastFingerprint = fingerprint;
    state.diagnostics.lastRecordedAt = now;
    enqueueLayoutDiagnostic(entry);
  }

  function removeStaleOverlays(activeRecords) {
    const active = new Set(activeRecords);
    for (const record of state.records.values()) {
      if (active.has(record)) {
        continue;
      }
      window.clearTimeout(record.closeTimer);
      window.clearTimeout(record.cleanupTimer);
      if (record.scroller !== document.documentElement) state.resizeObserver?.unobserve(record.scroller);
      record.overlay.remove();
      state.records.delete(record.scroller);
    }
  }

  function renderGroup(group, fullScan) {
    const { record, scroller, items } = group;
    if (!record.overlay.isConnected) {
      addStyles();
      document.body.appendChild(record.overlay);
      state.resizeObserver?.observe(scroller);
    }
    const rect = scroller.getBoundingClientRect();
    const horizontalLayout = getOverlayHorizontalLayout(rect);
    const { editPane, overlayWidth } = horizontalLayout;
    const rightInset = editPane ? EDIT_OVERLAY_RIGHT_INSET_PX : AGENT_OVERLAY_RIGHT_INSET_PX;
    const viewportRightGuard = editPane ? 8 : AGENT_OVERLAY_RIGHT_INSET_PX - AGENT_OVERLAY_WIDTH_PX;
    const railContentHeight = getRailContentHeight(items.length);
    const minTop = Math.max(44, rect.top + 42);
    const maxBottom = Math.min(window.innerHeight - 24, rect.bottom - 96);
    const availableHeight = Math.max(RAIL_MIN_HEIGHT_PX, maxBottom - minTop);
    const maxRailViewportHeight = Math.min(
      availableHeight,
      RAIL_MAX_HEIGHT_PX,
      Math.max(RAIL_MIN_HEIGHT_PX, Math.round(rect.height * RAIL_MAX_PANE_HEIGHT_RATIO))
    );
    const railViewportHeight = Math.min(railContentHeight, maxRailViewportHeight);
    const maxTop = Math.max(minTop, maxBottom - railViewportHeight);
    const top = clamp(rect.top + rect.height * 0.5 - railViewportHeight * 0.5, minTop, maxTop);
    const left = Math.max(0, Math.min(window.innerWidth - overlayWidth - viewportRightGuard, rect.right - rightInset));
    const oldIndex = record.lastRailActiveIndex;
    const activeIndex = getActiveIndex(record, items);
    const followActiveRail = record.lastRailActiveIndex !== activeIndex ||
      record.lastRailViewportHeight !== railViewportHeight;
    record.lastRailActiveIndex = activeIndex;
    record.lastRailViewportHeight = railViewportHeight;

    record.overlay.classList.toggle(`${NS}-edit-pane`, editPane);
    record.overlay.style.left = `${left}px`;
    record.overlay.style.top = `${top}px`;
    record.overlay.style.width = `${overlayWidth}px`;
    record.overlay.style.height = `${railViewportHeight}px`;

    record.viewItems = items;
    const contentChanged = fullScan && updateRail(record, items, railContentHeight);
    if (contentChanged || oldIndex !== activeIndex) {
      record.railContent.children[oldIndex]?.classList.remove(`${NS}-active`);
      record.railContent.children[activeIndex]?.classList.add(`${NS}-active`);
      if (record.list) {
        if (contentChanged) renderQuestionList(record);
        else {
          const oldButton = record.list.querySelector(`.${NS}-active`);
          oldButton?.classList.remove(`${NS}-active`);
          oldButton?.removeAttribute("aria-current");
          const current = record.list.querySelector(`[data-position="${activeIndex}"]`);
          current?.classList.add(`${NS}-active`);
          current?.setAttribute("aria-current", "true");
        }
      }
    }
    if (followActiveRail) scheduleActiveRailScroll(record);
    else updateRailFadeClasses(record);

    const barRightInset = editPane ? 4 : 6;
    const barRightInViewport = left + overlayWidth - barRightInset;
    const desiredPopoverRight = barRightInViewport + POPOVER_BAR_RIGHT_OFFSET_PX;
    const popoverRight = editPane
      ? Math.min(window.innerWidth - 8, rect.right - 2, desiredPopoverRight)
      : Math.min(window.innerWidth - 8, desiredPopoverRight);
    const maxPopoverWidth = Math.max(220, popoverRight - 8);
    const popoverWidth = editPane
      ? Math.min(300, maxPopoverWidth, Math.max(240, rect.width - 16))
      : Math.min(POPOVER_OPEN_WIDTH_PX, maxPopoverWidth);
    const popoverMaxHeight = Math.min(POPOVER_MAX_HEIGHT_PX, Math.max(180, window.innerHeight - 24));
    const estimatedContentHeight = POPOVER_SEARCH_HEIGHT_PX + 16 + Math.max(1, items.length) * POPOVER_ROW_HEIGHT_PX;
    const estimatedPopoverHeight = Math.min(popoverMaxHeight, estimatedContentHeight);
    const railCenterY = top + railViewportHeight * 0.5;
    const popoverTop = clamp(
      Math.round(railCenterY - estimatedPopoverHeight * 0.5),
      12,
      Math.max(12, window.innerHeight - estimatedPopoverHeight - 20)
    );
    const popoverRightCss = Math.max(8, Math.round(window.innerWidth - popoverRight));
    record.panelWidth = popoverWidth;
    record.popoverTop = popoverTop;
    record.popoverEstimatedHeight = estimatedPopoverHeight;
    record.popover.style.setProperty("--cqmn-panel-width", `${popoverWidth}px`);
    record.popover.style.maxHeight = `${popoverMaxHeight}px`;
    record.popover.style.left = "auto";
    record.popover.style.right = `${popoverRightCss}px`;
    record.popover.style.top = `${popoverTop}px`;
    const rawListHeight = Math.max(POPOVER_ROW_HEIGHT_PX, popoverMaxHeight - POPOVER_SEARCH_HEIGHT_PX - 12);
    record.listHeight = Math.floor(rawListHeight / POPOVER_ROW_HEIGHT_PX) * POPOVER_ROW_HEIGHT_PX;
    if (record.list) record.list.style.maxHeight = `${record.listHeight}px`;
    updatePopoverTransformOrigin(record);
    if ((followActiveRail || contentChanged) && record.overlay.classList.contains(`${NS}-open`)) {
      scheduleActiveListScroll(record, { onlyIfNeeded: true });
    }
  }

  function updateRail(record, items, height) {
    if (!record.railContent) {
      record.railContent = document.createElement("div");
      record.railContent.className = `${NS}-rail-content`;
      record.rail.appendChild(record.railContent);
    }
    const content = record.railContent;
    const countChanged = content.childElementCount !== items.length;
    let changed = countChanged;
    const additions = document.createDocumentFragment();
    while (content.childElementCount > items.length) content.lastElementChild.remove();
    items.forEach((item, index) => {
      let bar = content.children[index];
      if (!bar) {
        bar = document.createElement("button");
        bar.type = "button";
        bar.className = `${NS}-bar`;
        bar.dataset.position = String(index);
        additions.appendChild(bar);
      }
      const bubbleId = item.bubbleId || "";
      const questionIndex = Number.isFinite(item.questionIndex) ? String(item.questionIndex) : "";
      if (bar.title !== item.text || bar.dataset.bubbleId !== bubbleId || bar.dataset.questionIndex !== questionIndex) {
        bar.title = item.text;
        bar.setAttribute("aria-label", item.text);
        bar.dataset.bubbleId = bubbleId;
        bar.dataset.questionIndex = questionIndex;
        changed = true;
      }
      if (countChanged) bar.style.top = `${Math.round(getRailY(index, items.length, height))}px`;
    });
    if (additions.firstChild) content.appendChild(additions);
    if (countChanged) content.style.height = `${height}px`;
    return changed;
  }

  function createSvgIcon(paths, className) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.5");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    if (className) svg.setAttribute("class", className);
    for (const def of paths) {
      const node = document.createElementNS("http://www.w3.org/2000/svg", def.tag);
      for (const [k, v] of Object.entries(def.attrs)) node.setAttribute(k, v);
      svg.appendChild(node);
    }
    return svg;
  }

  function clearKbdHover(record) {
    record.list?.querySelector(`.${NS}-kbd-hover`)?.classList.remove(`${NS}-kbd-hover`);
  }

  function moveKbdHover(record, delta) {
    if (!record.list) return;
    const buttons = Array.from(record.list.querySelectorAll(`button.${NS}-item`));
    if (!buttons.length) return;
    clearKbdHover(record);
    if (record.kbdIndex < 0 || record.kbdIndex >= buttons.length) {
      record.kbdIndex = delta > 0 ? 0 : buttons.length - 1;
    } else {
      record.kbdIndex = (record.kbdIndex + delta + buttons.length) % buttons.length;
    }
    const target = buttons[record.kbdIndex];
    target.classList.add(`${NS}-kbd-hover`);
    target.scrollIntoView({ block: "nearest" });
  }

  function ensureQuestionList(record) {
    if (record.list) return;
    const inner = document.createElement("div");
    inner.className = `${NS}-popover-inner`;

    const search = document.createElement("div");
    search.className = `${NS}-search`;
    search.setAttribute("role", "search");

    const icon = createSvgIcon([
      { tag: "circle", attrs: { cx: "7", cy: "7", r: "4.5" } },
      { tag: "line", attrs: { x1: "10.5", y1: "10.5", x2: "14", y2: "14" } }
    ], `${NS}-search-icon`);

    const input = document.createElement("input");
    input.type = "search";
    input.className = `${NS}-search-input`;
    input.placeholder = "搜索问题";
    input.setAttribute("aria-label", "搜索问题");
    input.value = record.searchQuery;

    const meta = document.createElement("span");
    meta.className = `${NS}-search-meta`;

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = `${NS}-search-clear`;
    clearBtn.setAttribute("aria-label", "清除搜索");
    clearBtn.appendChild(createSvgIcon([
      { tag: "line", attrs: { x1: "4.5", y1: "4.5", x2: "11.5", y2: "11.5" } },
      { tag: "line", attrs: { x1: "11.5", y1: "4.5", x2: "4.5", y2: "11.5" } }
    ]));
    clearBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      record.searchQuery = "";
      record.typingPinned = false;
      record.kbdIndex = -1;
      input.value = "";
      renderQuestionList(record);
      record.list.scrollTop = 0;
      scheduleActiveListScroll(record, { onlyIfNeeded: false });
      input.focus({ preventScroll: true });
    });

    input.addEventListener("input", () => {
      record.searchQuery = input.value;
      record.typingPinned = Boolean(normalizeSearchText(input.value));
      record.kbdIndex = -1;
      window.clearTimeout(record.closeTimer);
      record.closeTimer = 0;
      renderQuestionList(record);
      record.list.scrollTop = 0;
      scheduleActiveListScroll(record, { onlyIfNeeded: false });
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveKbdHover(record, 1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        moveKbdHover(record, -1);
      } else if (event.key === "Enter") {
        const buttons = record.list ? Array.from(record.list.querySelectorAll(`button.${NS}-item`)) : [];
        const target = (record.kbdIndex >= 0 && buttons[record.kbdIndex]) ||
          (normalizeSearchText(record.searchQuery) ? buttons[0] : null);
        if (target) {
          event.preventDefault();
          target.click();
        }
      }
    });

    search.append(icon, input, meta, clearBtn);
    record.popoverInner = inner;
    record.searchInput = input;
    record.searchMeta = meta;
    record.searchClear = clearBtn;
    record.list = document.createElement("div");
    record.list.className = `${NS}-list`;
    record.list.style.maxHeight = `${record.listHeight}px`;
    inner.append(search, record.list);
    record.popover.replaceChildren(inner);
    renderQuestionList(record);
  }

  function renderQuestionList(record) {
    const query = normalizeSearchText(record.searchQuery);
    const fragment = document.createDocumentFragment();
    let matchedCount = 0;
    record.viewItems.forEach((item, index) => {
      if (query && !normalizeSearchText(item.text).includes(query)) return;
      matchedCount += 1;
      const active = index === record.lastRailActiveIndex;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `${NS}-item${active ? ` ${NS}-active` : ""}${query ? ` ${NS}-search-result` : ""}`;
      button.title = item.text;
      button.dataset.position = String(index);
      button.dataset.bubbleId = item.bubbleId || "";
      button.dataset.questionIndex = Number.isFinite(item.questionIndex) ? String(item.questionIndex) : "";
      if (active) button.setAttribute("aria-current", "true");
      const label = document.createElement("span");
      label.className = `${NS}-item-text`;
      renderItemText(label, item.text, query);
      const bar = document.createElement("span");
      bar.className = `${NS}-item-bar`;
      bar.setAttribute("aria-hidden", "true");
      button.append(label, bar);
      fragment.appendChild(button);
    });
    if (record.searchMeta) {
      record.searchMeta.textContent = query ? `${matchedCount}/${record.viewItems.length}` : "";
    }
    if (record.searchClear) {
      record.searchClear.classList.toggle(`${NS}-visible`, Boolean(record.searchQuery));
    }
    record.kbdIndex = -1;
    if (!fragment.firstChild) {
      const empty = document.createElement("div");
      empty.className = `${NS}-empty`;
      empty.textContent = "未找到匹配问题";
      empty.setAttribute("role", "status");
      fragment.appendChild(empty);
    }
    record.list.replaceChildren(fragment);
  }

  function normalizeSearchText(value) {
    return String(value || "").trim().toLocaleLowerCase();
  }

  function renderItemText(label, text, query) {
    if (!query) {
      label.textContent = text;
      return;
    }

    const snippet = getSearchContext(text, query);
    const normalizedSnippet = normalizeSearchText(snippet);
    let cursor = 0;
    let matchIndex = normalizedSnippet.indexOf(query);
    while (matchIndex >= 0) {
      if (matchIndex > cursor) {
        label.appendChild(document.createTextNode(snippet.slice(cursor, matchIndex)));
      }
      const mark = document.createElement("mark");
      mark.className = `${NS}-match`;
      mark.textContent = snippet.slice(matchIndex, matchIndex + query.length);
      label.appendChild(mark);
      cursor = matchIndex + query.length;
      matchIndex = normalizedSnippet.indexOf(query, cursor);
    }
    if (cursor < snippet.length) {
      label.appendChild(document.createTextNode(snippet.slice(cursor)));
    }
  }

  function getSearchContext(text, query) {
    const normalizedText = normalizeSearchText(text);
    const matchIndex = normalizedText.indexOf(query);
    if (matchIndex < 0) {
      return text;
    }

    const contextBefore = 24;
    const contextAfter = 56;
    const start = Math.max(0, matchIndex - contextBefore);
    const end = Math.min(text.length, matchIndex + query.length + contextAfter);
    return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
  }

  function scheduleActiveListScroll(record, options = {}) {
    window.requestAnimationFrame(() => scrollActiveListItemIntoView(record, options));
  }

  function scrollActiveListItemIntoView(record, options = {}) {
    const list = record.popover.querySelector(`.${NS}-list`);
    const active = record.popover.querySelector(`.${NS}-item.${NS}-active`);
    if (!list || !active) {
      return;
    }

    const maxScrollTop = Math.max(0, list.scrollHeight - list.clientHeight);
    if (maxScrollTop <= 0 || list.clientHeight <= 0) {
      return;
    }

    if (options.onlyIfNeeded) {
      const itemTop = active.offsetTop;
      const itemBottom = itemTop + active.offsetHeight;
      const viewTop = list.scrollTop;
      const viewBottom = viewTop + list.clientHeight;
      if (itemTop >= viewTop + 4 && itemBottom <= viewBottom - 4) {
        return;
      }
    }

    const rawTarget = active.offsetTop - Math.max(0, (list.clientHeight - active.offsetHeight) * 0.5);
    const snapped = !normalizeSearchText(record.searchQuery) && active.offsetHeight >= POPOVER_ROW_HEIGHT_PX
      ? Math.round(rawTarget / POPOVER_ROW_HEIGHT_PX) * POPOVER_ROW_HEIGHT_PX
      : Math.round(rawTarget);
    list.scrollTop = clamp(snapped, 0, maxScrollTop);
  }

  function updateRailFadeClasses(record) {
    const rail = record.rail;
    if (!rail) return;
    const maxScrollTop = Math.max(0, rail.scrollHeight - rail.clientHeight);
    rail.classList.toggle(`${NS}-rail-fade-top`, maxScrollTop > 2 && rail.scrollTop > 2);
    rail.classList.toggle(`${NS}-rail-fade-bottom`, maxScrollTop > 2 && rail.scrollTop < maxScrollTop - 2);
  }

  function updatePopoverTransformOrigin(record) {
    const estimatedHeight = record.popoverEstimatedHeight || POPOVER_MAX_HEIGHT_PX;
    const activeBar = record.rail?.querySelector(`.${NS}-bar.${NS}-active`);
    if (activeBar && Number.isFinite(record.popoverTop)) {
      const barRect = activeBar.getBoundingClientRect();
      if (barRect.height > 0) {
        const relativeY = (barRect.top + barRect.height * 0.5) - record.popoverTop;
        const clampedY = clamp(Math.round(relativeY), 24, Math.max(24, Math.round(estimatedHeight - 24)));
        record.popover.style.transformOrigin = `right ${clampedY}px`;
        return;
      }
    }
    record.popover.style.transformOrigin = "right center";
  }

  function scheduleActiveRailScroll(record) {
    window.requestAnimationFrame(() => scrollActiveRailBarIntoView(record));
  }

  function scrollActiveRailBarIntoView(record) {
    const active = record.rail.querySelector(`.${NS}-bar.${NS}-active`);
    const maxScrollTop = Math.max(0, record.rail.scrollHeight - record.rail.clientHeight);
    if (!active || maxScrollTop <= 0 || record.rail.clientHeight <= 0) {
      updateRailFadeClasses(record);
      return;
    }

    const target = active.offsetTop - Math.max(0, (record.rail.clientHeight - active.offsetHeight) * 0.5);
    record.rail.scrollTop = clamp(Math.round(target), 0, maxScrollTop);
    updateRailFadeClasses(record);
    updatePopoverTransformOrigin(record);
  }

  function isEditPaneLayout(rect) {
    return rect.width > 0 && rect.width <= EDIT_MODE_MAX_WIDTH_PX;
  }

  function getCurrentItemForJump(record, item) {
    const byKey = record.items.get(item.key);
    if (byKey) {
      return byKey;
    }
    if (item.bubbleId) {
      const byBubble = record.items.get(getBubbleKey(item.bubbleId));
      if (byBubble) {
        return byBubble;
      }
    }
    if (Number.isFinite(item.questionIndex)) {
      const byQuestionIndex = Array.from(record.items.values())
        .find((candidate) => (
          candidate.questionIndex === item.questionIndex &&
          (!item.bubbleId || candidate.bubbleId === item.bubbleId)
        ));
      if (byQuestionIndex) {
        return byQuestionIndex;
      }
    }
    return item;
  }

  function getRailContentHeight(count) {
    const occupiedHeight = RAIL_VERTICAL_PADDING_PX * 2 +
      Math.max(0, count - 1) * RAIL_BAR_GAP_PX + 2;
    return Math.max(RAIL_MIN_HEIGHT_PX, occupiedHeight);
  }

  function getRailY(index, count, contentHeight) {
    if (count <= 1) {
      return Math.floor((contentHeight - 2) * 0.5);
    }

    const occupiedSpan = (count - 1) * RAIL_BAR_GAP_PX;
    const start = Math.max(
      RAIL_VERTICAL_PADDING_PX,
      Math.floor((contentHeight - occupiedSpan - 2) * 0.5)
    );
    return start + index * RAIL_BAR_GAP_PX;
  }

  function getActiveIndex(record, items) {
    record.activeTrace = { reason: "none", marker: null };

    const marker = getActiveMarkerTop(record);
    record.activeTrace.marker = marker;
    const liveIndex = getActiveIndexFromLiveViewport(record, items, marker);
    if (liveIndex >= 0) {
      record.activeTrace.reason = "live";
      record.activeTrace.index = liveIndex;
      return liveIndex;
    }

    const bridgeIndex = getActiveIndexFromBridge(record, items, marker);
    if (bridgeIndex >= 0) {
      record.activeTrace.reason = "bridge";
      record.activeTrace.index = bridgeIndex;
      return bridgeIndex;
    }

    const activeIndex = getActiveIndexFromSectionMarker(record, items, marker);
    if (activeIndex >= 0) {
      record.activeTrace.reason = "section";
      record.activeTrace.index = activeIndex;
      return activeIndex;
    }
    record.activeTrace.reason = "fallback";
    record.activeTrace.index = 0;
    return 0;
  }

  function getActiveIndexFromBridge(record, items, marker) {
    const bridge = state.bridge;
    if (!bridge) {
      return -1;
    }

    if (typeof bridge.getActiveHumanBubbleId === "function") {
      let activeBubbleId = "";
      try {
        const markerOffset = marker - getScrollTop(record.scroller);
        activeBubbleId = String(bridge.getActiveHumanBubbleId(markerOffset) || "");
      } catch {
        activeBubbleId = "";
      }
      if (activeBubbleId) {
        const activeIndex = items.findIndex((item) => item.bubbleId === activeBubbleId);
        if (activeIndex >= 0) {
          return activeIndex;
        }
      }
    }

    if (typeof bridge.getTopVisibleHumanBubbleId !== "function") {
      return -1;
    }

    let topVisibleBubbleId = "";
    try {
      topVisibleBubbleId = String(bridge.getTopVisibleHumanBubbleId() || "");
    } catch {
      return -1;
    }
    if (!topVisibleBubbleId) {
      return -1;
    }

    const index = items.findIndex((item) => item.bubbleId === topVisibleBubbleId);
    if (index < 0 || !isBridgeTopVisibleCandidate(record, items[index], marker)) {
      return -1;
    }
    return index;
  }

  function isBridgeTopVisibleCandidate(record, item, marker) {
    const top = getActiveEstimatedTop(record, item);
    if (!Number.isFinite(top)) {
      return false;
    }

    const scrollTop = getScrollTop(record.scroller);
    const clientHeight = getClientHeight(record.scroller);
    const relativeTop = top - scrollTop;
    const maxRelativeTop = Math.max(72, clientHeight * BRIDGE_TOP_VISIBLE_MAX_RATIO);
    return relativeTop >= -BRIDGE_TOP_VISIBLE_TOLERANCE_PX &&
      relativeTop <= maxRelativeTop &&
      top <= marker + BRIDGE_TOP_VISIBLE_TOLERANCE_PX;
  }

  function getActiveMarkerTop(record) {
    const scrollTop = getScrollTop(record.scroller);
    return scrollTop + ACTIVE_TOP_TOLERANCE_PX;
  }

  function getActiveIndexFromLiveViewport(record, items, marker) {
    const scrollTop = getScrollTop(record.scroller);
    const minLiveTop = Math.max(0, scrollTop - BRIDGE_TOP_VISIBLE_TOLERANCE_PX);
    const maxLiveTop = marker;
    let activeLive = null;
    let bestTop = -Infinity;
    const trace = state.diagnostics.enabled ? [] : null;
    for (const candidate of record.liveNodes) {
      const node = candidate.node;
      if (!node.isConnected) continue;
      const top = getVisualTop(record.scroller, node);
      const inRange = top >= minLiveTop && top <= maxLiveTop;
      if (trace) trace.push({ text: candidate.text, top, inRange, bubbleId: candidate.bubbleId });
      if (inRange && top >= bestTop) {
        bestTop = top;
        activeLive = candidate;
      }
    }
    if (trace) record.activeTrace.rawCandidates = trace;
    if (!activeLive) {
      return -1;
    }

    return items.findIndex((item) => {
      const matchesBubble = !!item.bubbleId && activeLive.bubbleId && item.bubbleId === activeLive.bubbleId;
      const matchesIndex = Number.isFinite(item.index) && Number.isFinite(activeLive.index) && item.index === activeLive.index;
      return matchesBubble || matchesIndex || textsMatch(item.text, activeLive.text);
    });
  }

  function getActiveIndexFromSectionMarker(record, items, marker) {
    let activeIndex = -1;
    let activeTop = -Infinity;
    const liveItems = getLiveQuestionItems(record);
    const byRatio = liveRatioOrder(liveItems);
    const questionCount = items.reduce((count, item) => count + Number(Number.isFinite(item.questionIndex)), 0);
    for (let i = 0; i < items.length; i += 1) {
      const top = getActiveEstimatedTop(record, items[i], liveItems, byRatio, questionCount);
      if (Number.isFinite(top) && top <= marker && top >= activeTop) {
        activeIndex = i;
        activeTop = top;
      }
    }
    return activeIndex;
  }

  function jumpToItem(record, item) {
    collectLiveItemsForScroller(record.scroller);
    const liveItem = findLiveItem(record, item);
    const reveal = liveItem?.revealBubble || item.revealBubble || state.bridge?.revealBubble;
    const scrollBubbleToStart = liveItem?.scrollBubbleToStart || item.scrollBubbleToStart || state.bridge?.scrollBubbleToStart;

    if (item.bubbleId && typeof reveal === "function") {
      try {
        reveal(item.bubbleId);
      } catch {
        // Fall back to the best known scroll position below.
      }

      settleAfterReveal(record, item, scrollBubbleToStart);
      if (typeof scrollBubbleToStart === "function") {
        tryScrollBubbleToStart(scrollBubbleToStart, item.bubbleId);
        return;
      }
      if (!liveItem) {
        scheduleRevealFallback(record, item);
        return;
      }
    }

    if (!liveItem && item.source === "sqlite") {
      seekToStorageItem(record, item);
      return;
    }

    const top = getBestKnownTop(record, liveItem || item);
    if (!Number.isFinite(top)) {
      if (item.source === "sqlite") {
        seekToStorageItem(record, item);
      }
      return;
    }

    setScrollTopNow(record.scroller, top - SCROLL_PADDING_PX);
    settleAfterScroll(record, item);
  }

  function settleAfterReveal(record, item, scrollBubbleToStart) {
    const delays = [80, 180, 360, 700, 1100];
    let flashed = false;
    for (const delay of delays) {
      window.setTimeout(() => {
        const nativeHandled = tryScrollBubbleToStart(scrollBubbleToStart, item.bubbleId);
        collectLiveItemsForScroller(record.scroller);
        const mountedItem = findLiveItem(record, item);
        if (mountedItem && !nativeHandled && typeof scrollBubbleToStart !== "function") {
          setScrollTopNow(record.scroller, getBestKnownTop(record, mountedItem) - SCROLL_PADDING_PX);
        }
        if (mountedItem) {
          if (!flashed) {
            flash(mountedItem.node);
            flashed = true;
          }
        }
        scheduleUpdate();
      }, delay);
    }
  }

  function tryScrollBubbleToStart(scrollBubbleToStart, bubbleId) {
    if (typeof scrollBubbleToStart !== "function" || !bubbleId) {
      return false;
    }
    try {
      return scrollBubbleToStart(bubbleId) !== false;
    } catch {
      return false;
    }
  }

  function scheduleRevealFallback(record, item) {
    window.setTimeout(() => {
      collectLiveItemsForScroller(record.scroller);
      if (findLiveItem(record, item)) {
        return;
      }
      seekToStorageItem(record, item);
      scheduleUpdate();
    }, BRIDGE_REVEAL_FALLBACK_MS);
  }

  function settleAfterScroll(record, item) {
    const delays = [0, 80, 180, 360, 700, 1100];
    let flashed = false;
    for (const delay of delays) {
      window.setTimeout(() => {
        collectLiveItemsForScroller(record.scroller);
        const mountedItem = findLiveItem(record, item);
        const candidate = mountedItem || item;
        const top = getBestKnownTop(record, candidate);
        if (Number.isFinite(top)) {
          setScrollTopNow(record.scroller, top - SCROLL_PADDING_PX);
        }
        if (mountedItem && !flashed) {
          flash(mountedItem.node);
          flashed = true;
        }
        scheduleUpdate();
      }, delay);
    }
  }

  function getBestKnownTop(record, item) {
    if (isItemNodeCurrent(record, item)) {
      return getAbsoluteTop(record.scroller, item.anchor || getAnchorNode(item.node));
    }

    return item?.top;
  }

  function findLiveItem(record, item) {
    if (isItemNodeCurrent(record, item)) {
      return item;
    }

    const nodes = Array.from(record.scroller.querySelectorAll(MESSAGE_SELECTOR)).filter(hasLayout);
    const textFallbackCandidates = [];
    const canMatchStorageText = canUseStorageTextFallback(item);
    for (const node of nodes) {
      const text = getMessageText(node);
      if (!text || findScrollContainer(node) !== record.scroller) {
        continue;
      }

      const key = getMessageKey(node, text);
      const bubbleId = getMessageBubbleId(node);
      const nodeIndex = getMessageIndex(node);
      const hasStrongItemIdentity = !!item.bubbleId || Number.isFinite(item.index);
      const matchesBubble = !!item.bubbleId && bubbleId === item.bubbleId;
      const matchesIndex = Number.isFinite(item.index) && Number.isFinite(nodeIndex) && item.index === nodeIndex;
      const matchesWeakText = !hasStrongItemIdentity && (key === item.key || text === item.text);
      const hasConflictingBubble = !!item.bubbleId && !!bubbleId && bubbleId !== item.bubbleId;
      const hasConflictingIndex = Number.isFinite(item.index) && Number.isFinite(nodeIndex) && item.index !== nodeIndex;
      const matchesStorageText = canMatchStorageText && !hasConflictingBubble && !hasConflictingIndex && textsMatch(text, item.text);

      if (matchesBubble || (matchesIndex && !hasConflictingBubble) || matchesWeakText) {
        upsertItem(record, node, text);
        return record.items.get(getMessageKey(node, text));
      }
      if (matchesStorageText) {
        textFallbackCandidates.push({ node, text });
      }
    }

    if (textFallbackCandidates.length === 1) {
      const candidate = textFallbackCandidates[0];
      upsertItem(record, candidate.node, candidate.text);
      return record.items.get(getMessageKey(candidate.node, candidate.text));
    }

    return null;
  }

  function isItemNodeCurrent(record, item) {
    if (!item?.node || !item.node.isConnected || !hasLayout(item.node) || findScrollContainer(item.node) !== record.scroller) {
      return false;
    }

    const currentBubbleId = getMessageBubbleId(item.node);
    if (item.bubbleId && currentBubbleId) {
      return item.bubbleId === currentBubbleId;
    }

    return textsMatch(getMessageText(item.node), item.text);
  }

  function flash(node) {
    node.classList.add(`${NS}-flash`);
    window.setTimeout(() => {
      node.classList.remove(`${NS}-flash`);
    }, 700);
  }

  function isDocumentScroller(scroller) {
    return scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body;
  }

  function getScrollTop(scroller) {
    if (isDocumentScroller(scroller)) {
      return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    }
    return scroller.scrollTop || 0;
  }

  function getClientHeight(scroller) {
    if (isDocumentScroller(scroller)) {
      return window.innerHeight;
    }
    return scroller.clientHeight || 0;
  }

  function getMaxScrollTop(scroller) {
    if (isDocumentScroller(scroller)) {
      return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    }
    return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  }

  function setScrollTopNow(scroller, top) {
    const target = clamp(Math.round(top), 0, getMaxScrollTop(scroller));
    if (isDocumentScroller(scroller)) {
      window.scrollTo(0, target);
      return;
    }

    scroller.scrollTop = target;
    scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
  }

  function clamp(value, min, max) {
    if (max < min) {
      return min;
    }
    return Math.max(min, Math.min(max, value));
  }

  function update() {
    state.scheduled = false;
    if (document.hidden) return;
    const fullScan = state.fullScan;
    state.fullScan = false;
    if (fullScan) {
      const nodes = mountedMessages();
      ingestGlobalBridge(nodes);
      state.groups = collectGroups(nodes);
      removeStaleOverlays(state.groups.map(group => group.record));
    } else if (state.measureLivePositions) {
      for (const { record, scroller } of state.groups) {
        for (const item of record.mountedItems) {
          if (item.anchor?.isConnected) item.top = getAbsoluteTop(scroller, item.anchor);
        }
      }
    }
    state.measureLivePositions = false;
    const diagnostics = state.diagnostics;
    const reasons = diagnostics.enabled ? Array.from(diagnostics.pendingReasons) : null;
    diagnostics.pendingReasons.clear();
    for (const group of state.groups) {
      if (reasons) recordGroupLayoutDiagnostic(group, { reasons, renderDecision: "pre-render", signatureChanged: fullScan });
      renderGroup(group, fullScan);
      if (reasons) recordGroupLayoutDiagnostic(group, { reasons, renderDecision: "post-render", signatureChanged: fullScan });
    }
  }

  function scheduleUpdate(reason = "internal") {
    if (reason === "assistant-layout") state.measureLivePositions = true;
    else if (reason !== "scroller-scroll") state.fullScan = true;
    if (state.diagnostics.enabled) state.diagnostics.pendingReasons.add(reason);
    if (state.scheduled || document.hidden) return;
    state.scheduled = true;
    window.requestAnimationFrame(update);
  }

  function changesTranscriptNodes(mutation) {
    for (const nodes of [mutation.addedNodes, mutation.removedNodes]) {
      for (const node of nodes) {
        if (node.nodeType === Node.ELEMENT_NODE && !node.matches(`.${NS}-overlay, #${NS}-style`) &&
            (node.matches(CONVERSATION_SELECTOR) || node.querySelector(CONVERSATION_SELECTOR))) return true;
      }
    }
    return false;
  }

  function mutationReason(mutation) {
    const element = mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
    if (!element || element.closest(`.${NS}-overlay, #${NS}-style`)) return null;
    if (mutation.attributeName === "data-message-role") return "dom-mutation";
    const role = element.closest("[data-message-role]")?.getAttribute("data-message-role");
    if (role === "assistant" || role === "ai") {
      if (mutation.type === "childList" && changesTranscriptNodes(mutation)) return "dom-mutation";
      return state.groups.some(group => group.scroller.contains(element)) ? "assistant-layout" : null;
    }
    if (element.closest(CONVERSATION_SELECTOR) || element.closest(TITLE_SELECTOR)) return "dom-mutation";
    if (mutation.type === "attributes") {
      if (element === state.domScroller || [...state.records.keys()].some(scroller =>
        scroller !== document.documentElement && element.contains(scroller)) ||
        element.querySelector(CONVERSATION_SELECTOR)) return "dom-mutation";
    } else if (mutation.type === "childList") {
      if (changesTranscriptNodes(mutation) || state.groups.some(group =>
        !isDocumentScroller(group.scroller) && group.scroller.contains(element))) return "dom-mutation";
    }
    return null;
  }

  function setDiagnosticsEnabled(enabled) {
    const diagnostics = state.diagnostics;
    diagnostics.enabled = Boolean(enabled);
    window.clearInterval(diagnostics.heartbeat);
    diagnostics.heartbeat = 0;
    if (diagnostics.enabled) {
      diagnostics.heartbeat = window.setInterval(() => scheduleUpdate("diagnostic-heartbeat"), LAYOUT_DIAGNOSTIC_HEARTBEAT_MS);
      scheduleUpdate("diagnostics-enabled");
    } else {
      window.clearTimeout(diagnostics.flushTimer);
      diagnostics.flushTimer = 0;
      diagnostics.queue.length = 0;
      diagnostics.entries.length = 0;
      diagnostics.lastFingerprint = "";
    }
    return diagnostics.enabled;
  }

  function observe() {
    exposeBridgeReceiver();
    state.resizeObserver = new ResizeObserver(() => scheduleUpdate("layout-resize"));
    state.resizeObserver.observe(document.documentElement);
    const observer = new MutationObserver(mutations => {
      let reason = null;
      for (const mutation of mutations) {
        reason = mutationReason(mutation) || reason;
        if (reason === "dom-mutation") break;
      }
      if (reason) scheduleUpdate(reason);
    });
    observer.observe(document.documentElement, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ["class", "style", "aria-hidden", "hidden", "inert", "data-keep-alive-hidden", "data-message-id",
        "data-server-bubble-id", "data-bubble-id", "data-message-role", "data-message-index", "data-message-request-id"]
    });
    document.addEventListener("scroll", event => {
      if (event.target === document || state.groups.some(group =>
          event.target === group.scroller || event.target.contains?.(group.scroller))) scheduleUpdate("scroller-scroll");
    }, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleUpdate("visible"); });
    document.addEventListener("focusin", event => {
      if (event.target.closest?.(PANE_SELECTOR)) scheduleUpdate("pane-focus");
    });
    window.addEventListener("resize", () => scheduleUpdate("window-resize"), { passive: true });
    window.addEventListener("focus", () => scheduleUpdate("window-focus"), { passive: true });
    window.addEventListener("blur", () => closeAll(), { passive: true });
    document.addEventListener("pointerdown", handleDocumentPointerDown, true);
    document.addEventListener("keydown", handleDocumentKeyDown, true);
    exposeDebugApi();
    if (window.__cursorQuestionMinimapHelper?.layoutDiagnostics === true) setDiagnosticsEnabled(true);
    scheduleUpdate("observe-start");
  }

  function exposeDebugApi() {
    window.__cursorQuestionMinimapDebug = {
      version: VERSION,
      bridge: () => ({
        composerId: state.bridge?.composerId,
        selectedBubbleId: state.bridge?.selectedBubbleId,
        itemCount: state.bridge?.messages.length || 0,
        hasRevealBubble: typeof state.bridge?.revealBubble === "function",
        hasActiveBubble: typeof state.bridge?.getActiveHumanBubbleId === "function",
        hasTopVisible: typeof state.bridge?.getTopVisibleHumanBubbleId === "function",
        hasBottomThreshold: typeof state.bridge?.isWithinBottomThreshold === "function",
        receivedAt: state.bridge?.receivedAt
      }),
      storage: () => ({
        composerId: state.storage.composerId,
        itemCount: state.storage.questions.length,
        status: state.storage.status,
        lastError: state.storage.lastError
      }),
      conversation: snapshotConversationSelection,
      setDiagnosticsEnabled,
      diagnostics: () => ({
        enabled: state.diagnostics.enabled,
        entries: JSON.parse(JSON.stringify(state.diagnostics.entries)),
        queuedCount: state.diagnostics.queue.length,
        sending: state.diagnostics.sending,
        lastFlushError: state.diagnostics.lastFlushError,
        localStorageKey: LAYOUT_DIAGNOSTIC_STORAGE_KEY
      }),
      flushDiagnostics: () => {
        scheduleLayoutDiagnosticFlush(0);
        return state.diagnostics.queue.length;
      },
      resolveScroller: (node) => findScrollContainer(node),
      rescan: () => scheduleUpdate("debug-rescan"),
      dump: () => Array.from(state.records.values()).map((record) => ({
        scrollTop: getScrollTop(record.scroller),
        clientHeight: getClientHeight(record.scroller),
        scrollHeight: record.scroller.scrollHeight,
        itemCount: record.items.size,
        items: getSortedItems(record).map((item) => ({
          key: item.key,
          bubbleId: item.bubbleId,
          index: item.index,
          headerIndex: item.headerIndex,
          questionIndex: item.questionIndex,
          top: item.top,
          source: item.source,
          connected: !!item.node?.isConnected,
          text: item.text
        })),
        activeTrace: record.activeTrace || null
      }))
    };
  }

  function exposeBridgeReceiver() {
    window.__cursorQuestionMinimapReceiveConversation = receiveConversationBridge;
    window.__cursorQuestionMinimapRefresh = () => scheduleUpdate("bridge-disposed");
  }

  function snapshotConversationSelection() {
    return {
      bridgeComposerId: state.bridge?.composerId || "",
      storageComposerId: state.storage.composerId,
      bridgeItemCount: state.bridge?.messages.length || 0,
      storageStatus: state.storage.status,
      nativeBridgeCount: window.__cursorQuestionMinimapBridges?.size || 0,
      hasScopedBridge: !!state.bridge?.scroller,
      hasDomScope: !!state.domScroller,
      scrollContainers: Array.from(document.querySelectorAll(".virtualized-composer-messages-scroll-container"))
        .slice(0, 16).map((scroller) => ({
          keepAliveHidden: !!scroller.closest("[data-keep-alive-hidden]"),
          inactive: !!scroller.closest(INACTIVE_CONVERSATION_SELECTOR),
          currentNativeScroller: scroller === state.bridge?.scroller,
          visible: isVisible(scroller),
          rect: snapshotLayoutRect(scroller.getBoundingClientRect())
        }))
    };
  }

  function selectVisibleConversationBridge(visibleNodes = mountedMessages()) {
    const candidates = new Set(window.__cursorQuestionMinimapBridges || []);
    if (window.__cursorQuestionMinimapBridge) candidates.add(window.__cursorQuestionMinimapBridge);
    let selected = null;
    let bestScore = -Infinity;
    for (const candidate of candidates) {
      try {
        if (!candidate.composerId) continue;
        const scoped = typeof candidate.getScrollElement === "function";
        const scroller = scoped ? candidate.getScrollElement() : null;
        if (scoped && (!scroller?.isConnected || !isVisible(scroller))) continue;
        if (scoped && (scroller.closest(INACTIVE_CONVERSATION_SELECTOR) ||
            ["hidden", "collapse"].includes(window.getComputedStyle(scroller).visibility))) continue;
        const ids = new Set(candidate.bubbleIds || candidate.messages?.map((message) => message.bubbleId) || []);
        const visibleIds = visibleNodes.filter((node) => !scoped || scroller.contains(node)).map(getMessageBubbleId).filter(Boolean);
        const matches = visibleIds.filter((id) => ids.has(id)).length;
        // Even a reused scroller must not let stale headers override its current DOM.
        if (visibleIds.length > 0 && matches === 0) continue;
        const focused = scroller?.contains(document.activeElement) ? 1 : 0;
        const rect = scroller?.getBoundingClientRect();
        const area = rect ? rect.width * rect.height : 0;
        const score = focused * 1e9 + matches * 1e6 + (scoped ? 1e5 : 0) + Math.min(area, 99999);
        if (score > bestScore) { selected = candidate; bestScore = score; }
      } catch {
        // Disposed Cursor owners may no longer have readable signals.
      }
    }
    return selected;
  }

  function isCurrentConversationScroller(scroller) {
    const currentScroller = state.bridge?.scroller || state.domScroller;
    return !currentScroller || scroller === currentScroller;
  }

  function syncDomConversationScope() {
    const scrollers = Array.from(document.querySelectorAll(".virtualized-composer-messages-scroll-container"))
      .filter((scroller) => scroller.isConnected && isVisible(scroller));
    const focused = scrollers.find((scroller) => scroller.contains(document.activeElement));
    const next = focused || scrollers.sort((left, right) => {
      const leftRect = left.getBoundingClientRect();
      const rightRect = right.getBoundingClientRect();
      return rightRect.width * rightRect.height - leftRect.width * leftRect.height;
    })[0] || null;
    if (next === state.domScroller) return;
    const previous = state.domScroller;
    state.domScroller = next;
    if (previous) {
      // The SQLite/DOM fallback needs the same stale-request isolation as native bridges.
      state.bridge = null;
      beginFullHistoryLoading("");
    }
  }

  function ingestGlobalBridge(nodes = mountedMessages()) {
    syncDomConversationScope();
    const selected = selectVisibleConversationBridge(nodes);
    if (selected) {
      applyConversationBridge(selected);
    } else if (state.bridge) {
      state.bridge = null;
      beginFullHistoryLoading("");
    }
  }

  function receiveConversationBridge(payload) {
    if (typeof payload?.getScrollElement === "function" && selectVisibleConversationBridge() !== payload) return;
    applyConversationBridge(payload);
  }

  function applyConversationBridge(payload) {
    const incomingMessages = payload?.messages;
    if (!payload || !Array.isArray(incomingMessages)) {
      return;
    }

    const incomingComposerId = payload.composerId ? String(payload.composerId) : "";
    const previousComposerId = state.bridge?.composerId || state.storage.composerId || "";
    const conversationChanged = incomingComposerId && incomingComposerId !== previousComposerId;
    const incomingScroller = typeof payload.getScrollElement === "function" ? payload.getScrollElement() : null;
    const scrollerChanged = incomingScroller !== (state.bridge?.scroller || null);

    const messages = incomingMessages
      .map((message, position) => {
        const bubbleId = message?.bubbleId ? String(message.bubbleId) : "";
        const text = truncateText(String(message?.text || ""));
        const index = Number(message?.index);
        return {
          bubbleId,
          text,
          index: Number.isFinite(index) ? index : position
        };
      })
      .filter((message) => message.bubbleId && message.text);

    if (!incomingComposerId && messages.length === 0) {
      return;
    }

    const previous = state.bridge;
    const selectedBubbleId = String(payload.selectedBubbleId || "");
    const changed = !previous || conversationChanged || previous.selectedBubbleId !== selectedBubbleId ||
      messages.length !== previous.messages.length || messages.some((m, i) => {
        const old = previous.messages[i];
        return m.bubbleId !== old.bubbleId || m.index !== old.index || m.text !== old.text;
      });

    state.bridge = {
      composerId: incomingComposerId,
      selectedBubbleId,
      messages: changed ? messages : previous.messages,
      byBubbleId: changed ? new Set(messages.map(message => message.bubbleId)) : previous.byBubbleId,
      revealBubble: typeof payload.revealBubble === "function" ? payload.revealBubble : null,
      scrollBubbleToStart: typeof payload.scrollBubbleToStart === "function" ? payload.scrollBubbleToStart : null,
      getActiveHumanBubbleId: typeof payload.getActiveHumanBubbleId === "function" ? payload.getActiveHumanBubbleId : null,
      getTopVisibleHumanBubbleId: typeof payload.getTopVisibleHumanBubbleId === "function" ? payload.getTopVisibleHumanBubbleId : null,
      isWithinBottomThreshold: typeof payload.isWithinBottomThreshold === "function" ? payload.isWithinBottomThreshold : null,
      receivedAt: Date.now()
    };
    state.bridge.scroller = incomingScroller;
    if (conversationChanged) beginFullHistoryLoading(incomingComposerId);

    if (changed || scrollerChanged) {
      scheduleUpdate();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", observe, { once: true });
  } else {
    observe();
  }
})();
