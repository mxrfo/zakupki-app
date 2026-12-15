# Browser Mini-Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Manifest V3 extension that captures the current marketplace product page on `Ctrl+Shift+L` and pushes it to the existing Worker relay.

**Architecture:** `activeTab` + `scripting` inject a small function that returns `{url, html}`; the module service worker posts it to `/parse`, builds a capture, and pushes it to `/relay/push` with an 8-character code from `chrome.storage.local`. A popup manages the code; a collector content script saves the code from the app's «Открыть захват» link.

**Tech Stack:** Manifest V3, vanilla JS ES modules, Node `node:test`, no build step.

**Spec:** `C:\Users\gvardin\Downloads\zakupki-app\docs\superpowers\specs\2026-12-14-browser-extension-design.md`

## Global Constraints

- Location `extension/`; no build step; no new npm dependencies.
- Worker origin `https://zakupki-proxy.artemgvardin1.workers.dev`; host permission only that origin.
- Code `^[A-Z2-9]{8}$`; never logged; stored in `chrome.storage.local`.
- HTML cap 3 MB; capture `{id, ts, sourceUrl, product}`.
- No cookies/auth read; injected function only reads `location.href` and `document.documentElement.outerHTML`.
- No Chrome Web Store; no portal automation.
- App repo git: no commits/push without user request.

## Review Focus

1. Hotkey with no code / non-http page / blocked injection must not throw and must show a useful badge/title.
2. `/parse` returning a non-ok or product-less body must not push a broken capture.
3. `/relay/push` failure must not clear the badge as success.
4. Storage write failure must not claim the code was saved.
5. HTML over 3 MB is truncated safely; capture values are not injected into extension HTML.
6. Content script saves only a validated code and only on the Worker collector origin.

---

### Task 1: Extension scaffold + pure helpers + tests

**Files:**

- Create: `extension/manifest.json`, `extension/lib.js`, `extension/tests/extension.test.mjs`

**Interfaces:**

- `normalizeCode(value) -> string` (trim, uppercase)
- `isValidCode(value) -> boolean` (`^[A-Z2-9]{8}$`)
- `capHtml(html, max = 3 * 1024 * 1024) -> {html, truncated}`
- `buildCapture({url, product, id, ts}) -> {id, ts, sourceUrl, product}`
- `parseProductResponse(status, body) -> {ok, product, error}`
- `parsePushResponse(status, body) -> {ok, queued, error}`
- `badgeForError(kind) -> {text, title, color}` for `no-code`, `no-page`, `parse`, `push`, `network`, `storage`

- [ ] **Step 1: Write failing tests** in `extension/tests/extension.test.mjs` for valid/invalid codes, html cap boundary, capture shape, parse/push ok and error bodies, badge mapping, and manifest fields (MV3, permissions, command key, collector content-script match, host permission).
- [ ] **Step 2: Run** `node --test extension/tests/extension.test.mjs`; expected FAIL (missing module/manifest).
- [ ] **Step 3: Implement** `manifest.json` and `lib.js`.
- [ ] **Step 4: Run** test PASS; `node --check extension/lib.js`.

### Task 2: Background service worker + popup + collector content script

**Files:**

- Create: `extension/background.js`, `extension/popup.html`, `extension/popup.js`, `extension/collector-code.js`, `extension/README.md`
- Test: extend `extension/tests/extension.test.mjs` only for pure logic; chrome APIs are mocked in a Node smoke test if practical.

**Interfaces:**

- Background command handler `captureActiveTab()` using `chrome.tabs.query`, `chrome.scripting.executeScript`, `chrome.storage.local`, `fetch`, `chrome.action`.
- Popup input `relay-code-input`, button `relay-code-save`, status `relay-code-status`, hotkey hint, collector link.
- Collector content script reads `?code=`/`#code=`, validates, `chrome.storage.local.set({relayCode})`.

- [ ] **Step 1: Write the failing/expected-behavior notes and any pure-logic tests** for message building; confirm they fail where new logic is needed.
- [ ] **Step 2: Implement** background flow with try/catch and badge states:
  - no code → `!` «Введи код приложения в расширении»
  - non-http(s) → `!` «Открой страницу товара»
  - injection failure → `!` short message
  - `/parse` non-ok/product missing → `!` error
  - push non-ok → `!` error, never success
  - success → `✓` «<name> · в очереди: N», clear after 6 s
- [ ] **Step 3: Implement** popup code save (validate, storage try/catch, honest status) and collector content script.
- [ ] **Step 4: README** with install, hotkey, code setup (link or paste), limitations.
- [ ] **Step 5: Run** `node --check` on every extension JS file; `node --test extension/tests/extension.test.mjs`; targeted Prettier.

### Task 3: Manual verification checklist

**Files:**

- Modify: `extension/README.md` if the manual steps need clarification.

- [ ] **Step 1:** Load unpacked in Chrome; confirm no manifest errors and hotkey `Ctrl+Shift+L` appears.
- [ ] **Step 2:** Without a code, hotkey on a product page → badge `!` with the code hint.
- [ ] **Step 3:** Set the code in the popup; hotkey on a real product page → badge `✓`; app `/relay/pull` shows the capture (verify with a direct relay pull or the app).
- [ ] **Step 4:** Open `/collector?code=...` in the browser; confirm the content script saves it (popup shows it after reload).
- [ ] **Step 5:** Hotkey on `chrome://extensions` → `!` «Открой страницу товара», no exception.
- [ ] **Step 6:** Record results as PASS/NOT RUN; the agent cannot press the real global hotkey, so steps requiring it are NOT RUN unless the user reports them.

## Self-Review

- Spec coverage: hotkey, worker parse, relay push, code storage/zero-copy, badge errors, install README, no bookmark/popup.
- Step scan: each step has a check; manual-only steps marked NOT RUN.
- Type consistency: `relayCode`, `capture-product`, `/parse`, `/relay/push`, 3 MB cap shared with Worker.
- Review Focus: six risks mapped to Tasks 1–3.
- Proportion: one static extension, one test file, one README.
