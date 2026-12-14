# Capture bridge opener/handshake fix

## Status

Done (code + tests + worker deploy + app build). No commits. No portal check (no Bitrix24 access).

## Root cause

`/bridge` popup only sent messages to `window.opener`. When the named bridge window was reused after an app reload (or opener was null), the popup had no app handle and showed the disconnected status even though the app still held a popup handle.

## Changes

### Worker (`C:\Users\gvardin\Downloads\zakupki-proxy-worker\worker.js`)

- `bridgePage()` client now tracks `appWindow = window.opener || null` and sends all messages via `sendToApp()` (uses `appWindow`, not `window.opener` directly).
- On load: if `appWindow` exists, sends `zakupki-bridge-ready` + queued captures and marks status active; otherwise shows honest status: `??? ????? ? ???????????. ?????? ???? ??????? ??????????? ???????.`
- Message handler handles `zakupki-app-hello` first. Accepts only when hash token is non-empty and `d.token` is a non-empty string equal to it; sets `appWindow = event.source`, replies with `zakupki-bridge-ready` and queued captures, marks active. Wrong/empty token ignored.
- For `zakupki-ack` / `zakupki-bridge-ping`, requires `event.source === appWindow` and non-empty matching token (existing behavior preserved).
- Storage listener sends to `appWindow` only.
- Popup architecture kept (no iframe).

### App (`C:\Users\gvardin\Downloads\zakupki-app\src\js/ui/parsers/capture-bridge.js`)

- Added hello handshake state/helpers: `_helloTimer`, `_helloAttempts`, `HELLO_MAX_ATTEMPTS=10`, `HELLO_RETRY_MS=1000`, `_clearHelloRetry()`, `_sendBridgeHello()`, `_startHelloRetry()`.
- After `window.open(...)` succeeds, immediately posts `{type:'zakupki-app-hello', token}` to `CAPTURE_BRIDGE_ORIGIN` through the popup handle, then retries every 1s up to 10 attempts until `_bridgeReady` or `popup.closed`. Timer id stored/cleared.
- On reuse/focus of an existing popup, sends hello immediately (plus existing ping behavior).
- Clears hello retry on ready, on detected close (`_syncBridgeReadyState`), and on open failure/exception.
- Origin/token/persistence guards unchanged.

## Tests

### Worker (`tests/bridge-page.test.mjs`)

Added required VM cases:

- no opener; app hello with valid token => bridge sends ready + queued capture to hello source.
- wrong/empty hello token ignored.
- after hello, ack from different source rejected while ack from hello source removes item.

Adjusted one existing marker assertion (source-safety) from `event.source === window.opener` to `event.source === appWindow` to match the new (safer) binding model; intent preserved.

### App (`tests/capture-bridge.test.js`)

Added required cases:

- `openCaptureBridge` posts hello to popup with exact origin and token.
- no hello when popup blocked/throws.
- hello retry stops when ready (immediate hello + scheduled retry; timer cleared on ready; stale timer no-op).

Adjusted 2 existing tests to account for the new hello post on open (they previously asserted "no posts at all" / exact posted array including only ack; now they filter for ack messages). Intent preserved.

## Verification / actual outputs

### Worker

- `node --check worker.js`: OK (no output, exit 0)
- `node --test`: 22 tests, 22 pass, 0 fail (includes 13 capture-queue + 9 bridge-page)

Deploy:

- Command: `npx wrangler deploy --keep-vars --message "Fix bridge handshake"`
- Result: `Deployed zakupki-proxy triggers ... https://zakupki-proxy.artemgvardin1.workers.dev`
- Current Version ID: `40c74f8a-1d03-42e9-b407-c0abb0aa1fa1`
- Previous Version ID (active before deploy, per task context): `90980804-1fb5-4be7-b72d-aa6055c8c8e3`

Secrets (names only):

- `npx wrangler secret list` => `[{"name":"GEMINI_API_KEY","type":"secret_text"}]`

Live checks:

- `GET /ping` => `pong`
- `GET /bridge` contains: `appWindow`, `zakupki-app-hello`, `zakupki-bridge-ready`, and disconnected/connected status texts (`??? ????? ? ???????????...`, `???? ???????`).

### App

- Tests: `node --test tests/capture-bridge.test.js tests/capture-bridge-apply.test.js` => 28 tests, 28 pass, 0 fail.
- Prettier: `npx prettier --write src/js/ui/parsers/capture-bridge.js tests/capture-bridge.test.js` (formatted).
- ESLint: `npx eslint src/js/ui/parsers/capture-bridge.js tests/capture-bridge.test.js` => 5 pre-existing `no-undef` errors for `require` in `tests/capture-bridge.test.js` (same baseline pattern; no new src errors).
- Build: `npm run build` succeeded.
- ZIP: `C:\Users\gvardin\Downloads\zakupki-app\dist\releases\app_20261211_170553.zip`

## Concerns / notes

- Existing app test suite has pre-existing ESLint `no-undef` for CommonJS `require` in capture-bridge tests; not introduced by this change.
- The bridge hello retry uses `setTimeout` (1s, up to 10 attempts). It stops on ready/close/attempt cap; no background polling beyond that.
- `/bridge` still sends messages with `postMessage(..., '*')` as before (no change in scope); origin/token guards remain on both sides.
- No commits made. No Bitrix24 portal check.
