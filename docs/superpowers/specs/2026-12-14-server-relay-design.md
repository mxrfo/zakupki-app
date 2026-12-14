# Server relay for capture delivery (replaces popup bridge in Bitrix24 desktop)

## Why

The popup bridge cannot work reliably in the Bitrix24 desktop client: the shell opens new windows without `window.opener`, and `window.open` returns `null`. A server relay removes the window dependency.

## Goals

- Deliver captures from the bookmarklet popup to the app without popups, opener, or postMessage.
- One-time pairing code, then automatic delivery.
- Keep the existing app queue, create-modal auto-apply, totals recalculation, create-only gating, and clear-after-create semantics.
- Keep the manual JSON paste fallback.

## Non-goals

- Detecting bookmarklet installation.
- Encrypting capture data at rest (product data is non-confidential; TTL and access code limit exposure).
- Multi-user accounts or long-term history.
- Browser extension.

## Architecture

### Worker

KV namespace bound as `CAPTURES` (`env.CAPTURES`).

Endpoints (all POST, JSON, existing CORS headers):

- `POST /relay/push` `{code, capture}`:
  - validate `code` matches `^[A-Z2-9]{8}$` and capture via `isValidCapture`;
  - read `relay:<code>`, normalize/enqueue (20 max, 24 h TTL, dedupe by id);
  - write with `expirationTtl: 86400`;
  - return `{ok:true, queued:N}`.
- `POST /relay/pull` `{code}`:
  - validate code; read queue; return `{ok:true, captures:[...]}`; do not delete.
- `POST /relay/ack` `{code, ids}`:
  - validate code and ids; remove matching ids; write back with TTL; return `{ok:true, queued:N}`.
- `POST /relay/clear` `{code}`: delete the key; return `{ok:true}`.

Errors: `400` invalid code/capture/body, `500` storage failure. Never echo stored data for an invalid code.

### Pairing code

- App generates 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` using `crypto.getRandomValues`, stores it in app `localStorage` under `zakupki.relay.code.v1`, and shows it with a copy button.
- User enters it once in the collector page; stored in worker-origin `localStorage` under `zakupki.relay.code.v1`.
- The bookmarklet capture handler posts to `/relay/push` with that code.
- Codes are bearer secrets for this non-sensitive queue. No personal data beyond product cards.

### App

- `capture-bridge.js` becomes the relay client:
  - `getRelayCode()`, `ensureRelayCode()`, `copyRelayCode()`;
  - `pullRelayCaptures()` POSTs `/relay/pull`, merges into the app queue, acks ids after persistence, updates status;
  - poll every 5 s while the document is visible, plus on focus and after opening the create modal;
  - `updateCaptureBridgeStatus()` shows code, queue count, last sync state;
  - no popup, no `window.open`, no `postMessage`.
- Existing `applyCaptureQueueToCreateModal`, `applyPendingCaptureOnButton`, `clearAppliedCaptures`, `resetCaptureApplyState`, `captureToPositionData` stay.
- UI footer: code text, «Копировать код», «Обновить», apply button.
- The collector page gets a code input and «Сохранить код»; its status shows whether the capture was sent to the relay.

## Data

Capture shape unchanged: `{id, ts, sourceUrl, product}`.

KV value: JSON array, normalized newest-first, max 20, `expirationTtl: 86400`.

## Failure handling

- No code in collector: capture stays local, manual JSON remains; status asks for the code.
- Relay down: app status shows error; captures stay in KV until TTL; retry on next poll/focus.
- Ack only after the app queue persisted the id.
- KV read-modify-write is not atomic; single-user low concurrency accepted, last write wins.
- KV unavailable in local dev: tests use a fake KV; production deploy verifies real KV.

## Testing

- Worker unit tests with in-memory fake KV: push/pull/ack/clear, code validation, capture validation, cap/TTL option, missing binding error.
- Production: push a test capture with a random code, pull, ack, pull empty, invalid code rejected.
- App unit tests with fake fetch/localStorage: code generation/stability, pull merge, ack after persist, ack not sent when persist fails, poll gating, status.
- App build and existing apply/clear tests remain green.

## Decisions

- B2 server relay chosen because the desktop shell blocks the popup bridge.
- KV, not Durable Objects: low volume, single user, TTL is enough.
- One-time code entry in the collector page.
- Polling every 5 s while visible.
