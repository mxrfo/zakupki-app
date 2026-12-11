# Capture Bridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the zakupki Bitrix24 app receive product captures from the existing bookmarklet through a top-level `workers.dev` bridge window and auto-fill new purchase positions.

**Architecture:** A small `/bridge` page on the Cloudflare Worker shares first-party `localStorage` with the bookmarklet's `/collector` popup (both top-level on `workers.dev`). The bridge forwards captures to the app via `postMessage`; the app validates origin, queues them, and turns them into fully-filled position cards when the create-request modal opens. Captures leave the queue only after a successful `crm.item.add`.

**Tech Stack:** Cloudflare Worker (vanilla JS, Wrangler 4.173.1), Bitrix24 local app (classic scripts, Node 26 tests via `node:test` + `vm`), agent-browser for browser e2e.

**Spec:** `C:\Users\gvardin\Downloads\zakupki-app\docs\superpowers\specs\2026-12-11-capture-bridge-design.md`

## Global Constraints

- Worker origin: `https://zakupki-proxy.artemgvardin1.workers.dev`; app validates exact `event.origin`.
- Bridge must be a top-level popup, never a hidden iframe (Chrome storage partitioning).
- Worker storage keys: `zakupki.captures.v1`, `zakupki.bridge.token.v1`; app storage keys: `zakupki.app.captures.v1`, `zakupki.bridge.token.v1`.
- Queue limits: 20 captures, TTL 24 h, dedupe by `id`.
- Capture shape: `{id, ts, sourceUrl, product:{marketplace, article, name, price, priceDiscounted, supplier, description, characteristics}}`.
- Position fields: name, price, qty (`1` only if empty), supplier, article, link=`sourceUrl`, note=characteristics+description. `.det-purpose` never filled.
- Fill only empty fields; never overwrite user input.
- Create flow only. Edit flow and per-row `applyCaptureJson` keep manual behavior.
- Captures are cleared only after successful `crm.item.add`; cancel/delete keeps them.
- Manual JSON paste and collector copy button remain.
- No new dependencies, no server-side capture storage, no extension.
- Preserve existing `/collector` capture/auto-scroll, `/parse`, `/ai`, `/models`, `/ping`; preserve `BOOKMARKLET` and `#bookmarklet`.
- Never put cookies, Bitrix auth, or raw product HTML into the queue.
- Escape capture values (no unescaped `innerHTML`).
- Worker project is non-git: no commits; keep snapshots/diffs. App is git: no commit/push without user request.

## Review Focus

1. Two top-level `workers.dev` windows actually share `localStorage`; an iframe variant would silently fail under storage partitioning.
2. App rejects messages from any origin other than the Worker; bridge only acks `window.opener`.
3. Queue lifecycle: no loss on modal cancel or row delete, no duplicate rows on reopen, cleared only after create success.
4. Capture values cannot inject HTML/JS into position fields or notes.
5. Popup blocked/closed and storage failure leave manual JSON paste working and never throw.

---

### Task 1: Worker capture queue helpers + collector enqueue

**Files:**

- Create: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\capture-queue.mjs`
- Modify: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\worker.js` (`collectorPage` client + import of helpers)
- Test: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\tests\capture-queue.test.mjs`

**Interfaces:**

- Produces (exported from `capture-queue.mjs`): `CAPTURE_STORAGE_KEY`, `CAPTURE_QUEUE_LIMIT`, `CAPTURE_TTL_MS`, `normalizeCaptureQueue(list, now)`, `enqueueCaptureToList(list, capture, now)`.
- `worker.js` imports these from `./capture-queue.mjs`; tests import the same module. The worker has no `package.json` `type: module`, so a `.mjs` helper is required for Node ESM imports.
- `normalizeCaptureQueue` keeps valid captures with `id`, `ts`, `sourceUrl`, `product.name`, drops expired (`now - ts > CAPTURE_TTL_MS`), dedupes by `id`, sorts newest first, caps at 20.
- `enqueueCaptureToList` prepends a normalized capture, dedupes by `id`, applies TTL/cap.

- [ ] **Step 1: Write failing tests** for TTL, cap, dedupe, invalid entries, newest-first.
- [ ] **Step 2: Run** `node --test tests/capture-queue.test.mjs`; expected FAIL because `capture-queue.mjs` does not exist.
- [ ] **Step 3: Implement** `capture-queue.mjs` and import helpers in `worker.js`.
- [ ] **Step 4: Run** test; expected PASS; `node --check worker.js`.
- [ ] **Step 5: Wire collector enqueue:** after `showResult(parsed)` in the capture message handler, call a local `enqueueCapture(parsed, d.url)` that reads/writes `localStorage[CAPTURE_STORAGE_KEY]` in try/catch and appends «Сохранено в очередь приложения» to the status. Keep JSON textarea/copy.
- [ ] **Step 6: Verify generated `/collector`** contains the enqueue call and still contains all auto-scroll lines; save diff vs snapshot.

### Task 2: Worker `/bridge` page + handshake

**Files:**

- Modify: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\worker.js` (route + `bridgePage` function)
- Test: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\tests\bridge-page.test.mjs`

**Interfaces:**

- Route `GET /bridge` returns HTML.
- Bridge reads `location.hash` token, `localStorage[CAPTURE_STORAGE_KEY]`.
- Messages to opener: `{type:'zakupki-bridge-ready', token}`, `{type:'zakupki-capture', token, capture}`.
- Messages from opener: `{type:'zakupki-ack', token, ids}` (delete ids), `{type:'zakupki-bridge-ping', token}`.
- Only handle messages where `event.source === window.opener`.
- UI ids: `bridge-status`, `bridge-count`, `bridge-clear`.

- [ ] **Step 1: Write failing test** calling the worker fetch handler for `/bridge` and asserting: HTML contains ids, storage key, ready/capture/ack message types, `event.source === window.opener`, no iframe.
- [ ] **Step 2: Run** test; expected FAIL (404 or missing markers).
- [ ] **Step 3: Implement** route + `bridgePage()` with a `storage` listener, initial queue send, ack removal, clear button, status text.
- [ ] **Step 4: Run** test PASS; `node --check worker.js`.

### Task 3: Deploy Worker and browser e2e

**Files:**

- Test: `C:\Users\gvardin\AppData\Local\Temp\opencode\verify-capture-bridge.mjs` (new temp harness)
- No source changes.

**Interfaces:**

- Consumes deployed `/bridge`, `/collector`, bookmarklet.

- [ ] **Step 1: Pre-check** `node --check worker.js`; `npx wrangler deploy --dry-run`; record active version via `npx wrangler deployments list`.
- [ ] **Step 2: Deploy** `npx wrangler deploy --keep-vars --message "Add capture bridge"`; record Current Version ID and previous ID.
- [ ] **Step 3: Verify secrets** `npx wrangler secret list` lists only `GEMINI_API_KEY`; `OZON_COOKIE` absent.
- [ ] **Step 4: Browser e2e** with agent-browser:
  - open `/bridge` from a stub opener page (local HTML that records `message` events on `window`);
  - in a separate tab on the Worker origin write a capture to `localStorage`;
  - assert the stub opener received `zakupki-capture` with the same verbatim capture;
  - send ack from opener; assert storage entry removed;
  - open `/collector`, click bookmarklet on `capture-lazy-demo.html`; assert capture appears in Worker `localStorage`.
- [ ] **Step 5: Regression** `/ping=pong`; `verify-capture-lazy.mjs` PASS; `/collector` still has manual JSON and auto-scroll.
- [ ] **Step 6: Record** version, rollback command, actual e2e output in the plan workspace.

### Task 4: App bridge module + status UI

**Files:**

- Create: `C:\Users\gvardin\Downloads\zakupki-app\src\js\ui\parsers\capture-bridge.js`
- Modify: `C:\Users\gvardin\Downloads\zakupki-app\src\index.html` (script include before `ai-parser.js`; bridge controls in `.position-list-footer`)
- Test: `C:\Users\gvardin\Downloads\zakupki-app\tests\capture-bridge.test.js`

**Interfaces (globals):**

- `CAPTURE_BRIDGE_ORIGIN = 'https://zakupki-proxy.artemgvardin1.workers.dev'`
- `getAppCaptureQueue()`, `saveAppCaptureQueue(queue)`
- `normalizeAppCapture(capture)` returns `{id, ts, sourceUrl, product}` or `null`
- `captureToPositionData(capture)` returns `{name, price, qty, supplier, article, link, note}`
- `handleCaptureBridgeMessage(event)` validates origin/token/shape, enqueues, acks
- `openCaptureBridge()`, `updateCaptureBridgeStatus()`
- UI ids: `capture-bridge-status`, `capture-bridge-connect`, `capture-bridge-apply`

- [ ] **Step 1: Write failing tests** via `vm` for normalization, invalid shapes, queue cap/TTL, and `captureToPositionData` mapping (qty=1, purpose absent, note composition).
- [ ] **Step 2: Run** `node --test tests/capture-bridge.test.js`; expected FAIL.
- [ ] **Step 3: Implement** module with pure functions + browser wiring; add script tag and footer markup (`Подключить захват`, status, hidden `Применить захват (N)`).
- [ ] **Step 4: Run** test PASS; `npm run build`; `npm run check`.

### Task 5: Apply queue to create modal + clear on success

**Files:**

- Modify: `C:\Users\gvardin\Downloads\zakupki-app\src\js\ui\forms\wizard.js` (`openCreateModal`)
- Modify: `C:\Users\gvardin\Downloads\zakupki-app\src\js\ui\forms\submit.js` (`submitCreateRequest` success branch)
- Modify: `C:\Users\gvardin\Downloads\zakupki-app\src\js\ui\parsers\capture-bridge.js`
- Test: `C:\Users\gvardin\Downloads\zakupki-app\tests\capture-bridge-apply.test.js`

**Interfaces:**

- `applyCaptureQueueToCreateModal()` creates one `addDetailRow(captureToPositionData(c))` per pending capture and sets `card.dataset.captureId = c.id`; never removes from queue.
- `applyPendingCaptureOnButton()` applies only captures arriving after the modal opened.
- `clearAppliedCaptures()` removes captures whose `data-capture-id` row is still present in `#purchase-items-container`; called after `crm.item.add` success (not edit).
- `resetCaptureApplyState()` called at the start of `openCreateModal`; pending captures from a cancelled modal are applied again.

- [ ] **Step 1: Write failing tests** for applied-id computation: row kept → cleared; row deleted → kept; edit mode → untouched; cancel/reopen → reapplied once.
- [ ] **Step 2: Run** test; expected FAIL.
- [ ] **Step 3: Implement** hooks in `openCreateModal`, `submit.js` create-success branch, and button handler.
- [ ] **Step 4: Run** test PASS; `npm run build`; `npm run check`.

### Task 6: Portal end-to-end + documentation

**Files:**

- Modify: `C:\Users\gvardin\Downloads\zakupki-proxy-worker\SESSION-NOTES.md`
- Modify: `C:\Users\gvardin\Downloads\zakupki-app\docs\PROJECT_CONTEXT.md` only via `npm run context:update` if the project expects it.
- Test: manual in Bitrix24 portal + all automated suites.

**Interfaces:**

- Consumes deployed Worker version and built app.

- [ ] **Step 1: Build/check** `npm run release` in the app; all Worker tests `node --test`.
- [ ] **Step 2: Portal manual check:** open app in Bitrix24, click «Подключить захват», confirm bridge status, capture a real marketplace product, confirm queue count, open «Создать запрос», confirm a fully-filled position, cancel and confirm capture kept, create request and confirm capture cleared.
- [ ] **Step 3: Fallback check:** close bridge, capture again, confirm manual JSON still applies.
- [ ] **Step 4: Update `SESSION-NOTES.md`** with actual versions, checks, and remaining gaps (legacy AddFavorite, real bookmark creation, popup requirement).
- [ ] **Step 5: Final diff/scope check** in both projects; no unrelated files.

## Self-Review

- Spec coverage: bridge popup, installation/status, queue, auto-fill fields, lifecycle, create-only, collector fallback, origin/token, tests.
- Step scan: each step has a concrete command or assertion; non-git commit steps replaced by snapshots/diff.
- Type consistency: capture shape, storage keys, ids (`capture-bridge-*`, `data-capture-id`), message types shared between Worker and app.
- Review Focus: five risk lines each mapped to a task (Task 1/3 storage, Task 2/4 origin, Task 5 lifecycle, Task 4 escaping, Task 3/6 fallback).
- Proportion: plan describes interfaces and checks; exact markup/CSS left to implementer per spec.
