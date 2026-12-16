# Collector Bookmark Installation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/collector` button that attempts to install the existing bookmarklet and reliably falls back to copying/manual bookmark creation.

**Architecture:** Keep all changes inside `collectorPage(origin)` in `worker.js`. Generated client JS gets one `addBookmarklet()` handler; setup HTML gets one button, status region, and readonly URL field. The existing `BOOKMARKLET` value, `#bookmarklet` drag target, and capture flow remain unchanged.

**Tech Stack:** Cloudflare Worker, plain JavaScript, HTML/CSS, Wrangler 4.173.1, agent-browser, Node.js test script. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-11-collector-bookmark-install-design.md`

## Global Constraints

- Button id: `add-bookmarklet`; type: `button`; label: `Добавить в закладки`.
- Bookmarklet title: `Закупки: захватить`.
- Status id: `bookmarklet-status`; `role="status"`.
- Manual URL field id: `bookmarklet-url`; `readonly`; initially `hidden`.
- Existing `#bookmarklet`, `BOOKMARKLET`, `href`, scrolling, capture, parsing, routes, secrets, and styles are not changed except for adding styles for the new controls if needed.
- On `window.external.AddFavorite`, call `window.external.AddFavorite(BOOKMARKLET, title)`, wrapped in `try/catch`; never require it in Chrome.
- Fallback order: Clipboard API `navigator.clipboard.writeText`, then reveal `#bookmarklet-url`; optional `document.execCommand('copy')` only if Clipboard API rejects.
- Fallback must explain that ordinary pages cannot create browser bookmarks, how to create a bookmark, which field receives the URL, and that dragging `#bookmarklet` remains available.
- Never execute `BOOKMARKLET`, assign `location`, or claim automatic creation when only a copy occurred.
- `OZON_COOKIE`, `GEMINI_API_KEY`, other secrets, `/parse`, `/ai`, `/models`, and `/ping` are untouched.

## Review Focus

1. Chrome has no `window.external.AddFavorite`; the page must not throw or skip the clipboard fallback.
2. Clipboard API can reject due to permissions; `#bookmarklet-url` must still expose the full URL and no error may escape the click handler.
3. Fallback text must include `javascript:` verbatim and not HTML-escape, truncate, or alter the bookmarklet URL.
4. Existing `#bookmarklet.href` must equal `BOOKMARKLET` before and after clicking `#add-bookmarklet`.
5. `javascript:` URLs in ordinary modern browsers cannot be used to create a bookmark programmatically; copy-only fallback must not be presented as actual installation.

---

### Task 1: Add failing browser test for bookmarklet installation

**Files:**
- Create: `C:\Users\gvardin\AppData\Local\Temp\opencode\verify-bookmarklet-install.mjs`
- Test target: `BASE_URL || https://zakupki-proxy.artemgvardin1.workers.dev`

**Interfaces:**
- Consumes: `#add-bookmarklet`, `#bookmarklet`, `#bookmarklet-status`, `#bookmarklet-url`, `BOOKMARKLET` rendered by `GET /collector`.
- Produces: reusable verification command `node C:\Users\gvardin\AppData\Local\Temp\opencode\verify-bookmarklet-install.mjs`.

- [ ] **Step 1: Write the failing test**

The test opens `/collector`, waits for `#bookmarklet.href` to start with `javascript:`, records its value, clicks `#add-bookmarklet`, waits for non-empty `#bookmarklet-status`, and asserts:

```js
assert.equal(awaitExists('#add-bookmarklet'), true);
assert.equal(bookmarkletBefore, bookmarkletAfter);
assert.equal(fieldValue, bookmarkletBefore);
assert.equal(fieldHidden, false); // Chrome fallback, after verifying no AddFavorite
assert.notEqual(statusText, '');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node C:\Users\gvardin\AppData\Local\Temp\opencode\verify-bookmarklet-install.mjs`

Expected: FAIL because `#add-bookmarklet` does not exist in currently rendered `/collector`.

### Task 2: Implement button and fallback in `collectorPage`

**Files:**
- Modify: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\worker.js` in `collectorPage`, `client`, `#setup`, and optionally `<style>`.
- Test: `C:\Users\gvardin\AppData\Local\Temp\opencode\verify-bookmarklet-install.mjs`

**Interfaces:**
- Consumes: existing `BOOKMARKLET` string.
- Produces generated client async function `addBookmarklet(): Promise<void>`; no Worker API change.
- `addBookmarklet()` uses `document.getElementById('bookmarklet-status')`, `document.getElementById('bookmarklet-url')`, `window.external`, `navigator.clipboard`, `BOOKMARKLET`, title `Закупки: захватить`.
- Event registration: `document.getElementById('add-bookmarklet').addEventListener('click', addBookmarklet);`

- [ ] **Step 1: Add generated `addBookmarklet` client JS**

Implementation branches:

```js
async function addBookmarklet() {
  var title = 'Закупки: захватить';
  var url = BOOKMARKLET;
  var statusEl = document.getElementById('bookmarklet-status');
  // try window.external.AddFavorite(url, title); return after honest pending-confirmation status
  // try navigator.clipboard.writeText(url); reveal field; explain manual creation
  // optional document.execCommand('copy') after selecting revealed field
  // reveal field without claiming clipboard copy succeeded
}
```

- [ ] **Step 2: Add markup and wire event**

Replace setup instruction wording minimally to offer button **or** drag. Add `<button id="add-bookmarklet" type="button">Добавить в закладки</button>`, `<p id="bookmarklet-status" class="muted" role="status"></p>`, `<textarea id="bookmarklet-url" readonly hidden rows="4"></textarea>`. Preserve `<a id="bookmarklet">Закупки: захватить</a>`.

- [ ] **Step 3: Run syntax check**

Run: `node --check worker.js`

Expected: exit code 0, no output.

- [ ] **Step 4: Run test to verify it passes**

Set `$env:BASE_URL='http://127.0.0.1:8787'`, run local `npx wrangler dev --local --port 8787`, run test. If no local server can be started, run after deploy against production `BASE_URL`; first verify failing test already reproduces missing button on currently deployed version.

### Task 3: Regression-check existing capture and build

**Files:**
- Test: `C:\Users\gvardin\AppData\Local\Temp\opencode\verify-capture-lazy.mjs`
- Test: `C:\Users\gvardin\AppData\Local\Temp\opencode\verify-bookmarklet-install.mjs`
- Modify no other files.

**Interfaces:**
- Consumes verification scripts from previous tasks.
- Produces evidence that existing auto-scroll capture and new installation button both work.

- [ ] **Step 1: Run `node C:\Users\gvardin\AppData\Local\Temp\opencode\verify-capture-lazy.mjs`.** Expected: all assertions pass, characteristics include `Цвет=чёрный`, `Материал=микрофибра`, scroll restored, `/ping=pong`.
- [ ] **Step 2: Run `npx wrangler deploy --dry-run`.** Expected: compilation succeeds.
- [ ] **Step 3: Inspect generated `#bookmarklet`, `#add-bookmarklet`, `#bookmarklet-status`, `#bookmarklet-url`, and `BOOKMARKLET`; confirm `scrolling`, `window.scrollTo(0,pos);`, and `w.postMessage({type:'scrolling'},'*')` remain.**

### Task 4: Deploy and verify production

**Files:**
- No source changes.

**Interfaces:**
- Consumes `npx wrangler deploy --keep-vars`, `$env:BASE_URL='https://zakupki-proxy.artemgvardin1.workers.dev'`, verification scripts.
- Produces newly printed `Current Version ID`; preserves `GEMINI_API_KEY`, leaves `OZON_COOKIE` unset.

- [ ] **Step 1: Deploy** `npx wrangler deploy --keep-vars --message "Add bookmarklet installation button"`.
- [ ] **Step 2: Confirm `npx wrangler secret list` still lists `GEMINI_API_KEY`.**
- [ ] **Step 3: Run `$env:BASE_URL='https://zakupki-proxy.artemgvardin1.workers.dev'; node C:\Users\gvardin\AppData\Local\Temp\opencode\verify-bookmarklet-install.mjs`.** Expected: all assertions pass.
- [ ] **Step 4: Run `node C:\Users\gvardin\AppData\Local\Temp\opencode\verify-capture-lazy.mjs`.** Expected: all assertions pass.

### Task 5: Update session notes

**Files:**
- Modify: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\SESSION-NOTES.md`.

**Interfaces:**
- Consumes actual deploy output `Current Version ID`, actual verification output; no invented evidence.

- [ ] **Step 1: Replace last deployed version id with new id and previous version id with `78dd450e-ae3b-4f88-a99d-92141af53dfa`.**
- [ ] **Step 2: Add feature line: `/collector` has `Добавить в закладки`; tries `window.external.AddFavorite`, falls back to clipboard + revealed URL + manual instructions; keeps drag/drop; actual automatic creation requires extension in Chrome.**
- [ ] **Step 3: Add checks actually run, including this plan's test output and production version verification.**
- [ ] **Step 4: Update rollback command target to `78dd450e-ae3b-4f88-a99d-92141af53dfa`.**
- [ ] **Step 5: Leave `OZON_COOKIE` optional task unchanged.**

## Self-Review

- **Spec coverage:** button, title, URL verbatim, `AddFavorite`, clipboard, revealed field, instructions, honest status, preserved drag/drop, no capture regression, no other worker changes, extension out of scope.
- **Step scan:** each test and code step has a concrete check; no undecided values.
- **Type consistency:** `addBookmarklet`, `BOOKMARKLET`, `bookmarklet-status`, `bookmarklet-url`, `add-bookmarklet`, `title`, `url`, `statusEl` names match.
- **Review Focus:** missing API, rejected clipboard, verbatim `javascript:`, unchanged `href`, no false claims; `document.execCommand('copy')` is optional and not required in current Chrome.
- **Proportion:** one small source change, one test, regression checks, deploy, notes.
