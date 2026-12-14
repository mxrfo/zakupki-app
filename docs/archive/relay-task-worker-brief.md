# Task W: Worker server relay for capture delivery

Read first. Project: `C:\Users\gvardin\Downloads\zakupki-proxy-worker` (non-git; no commits). Production `https://zakupki-proxy.artemgvardin1.workers.dev`, active version `40c74f8a-1d03-42e9-b407-c0abb0aa1fa1`, secrets only `GEMINI_API_KEY`. Do not touch `SESSION-NOTES.md`, `.wrangler`, or unrelated files. No subagents.

## Goal

Replace the popup bridge transport with a server relay stored in Cloudflare KV. The popup bridge code may stay for compatibility, but the app will use the relay. Do not remove existing `/bridge` or bookmarklet capture behavior.

## KV

- Run `npx wrangler kv namespace create CAPTURES` (confirm exact command with `npx wrangler kv --help` for this installed version).
- Add to `wrangler.jsonc`:
  ```jsonc
  "kv_namespaces": [{ "binding": "CAPTURES", "id": "<created id>" }]
  ```
- Record namespace id in the report.
- `--keep-vars` on deploy must not affect KV bindings.

## Endpoints

All `POST`, JSON body, existing CORS headers (`Access-Control-Allow-Origin: *`, methods GET/POST/OPTIONS, headers Content-Type). OPTIONS already returns CORS.

```
POST /relay/push  {code, capture}
POST /relay/pull  {code}
POST /relay/ack   {code, ids}
POST /relay/clear {code}
```

Rules:

- `code = String(body.code || '').trim().toUpperCase()`; must match `^[A-Z2-9]{8}$`; otherwise 400 `{error:'Invalid code'}`.
- If `!env.CAPTURES`: 500 `{error:'Relay storage not configured'}`.
- KV key: `relay:` + code.
- push: validate `isValidCapture(capture)` from `./capture-queue.mjs`; invalid → 400 `{error:'Invalid capture'}`. Read queue (`get(key, 'json')`), `enqueueCaptureToList(queue || [], capture, Date.now())`, `put(key, JSON.stringify(next), { expirationTtl: 86400 })`, return `{ok:true, queued:next.length}`.
- pull: read queue, return `{ok:true, captures: queue || []}`; never delete.
- ack: `ids` must be an array of strings; remove matching ids; if remaining empty delete key else `put` with `{expirationTtl:86400}`; return `{ok:true, queued:remaining.length}`.
- clear: `delete(key)`; `{ok:true}`.
- Storage exceptions: 500 `{error:'Relay storage error'}` with `console.error`.
- Never log capture contents or code.

## Tests

Create `tests/relay.test.mjs` with an in-memory fake KV implementing `get(key, type)`, `put(key, value, opts)`, `delete(key)`; record put options. Cases:

- push then pull returns the verbatim capture;
- ack removes only named ids;
- clear empties;
- invalid code (short/lowercase-normalized valid/invalid chars) 400;
- invalid capture 400;
- missing CAPTURES binding 500;
- cap 20 and dedupe by id;
- push passes `expirationTtl: 86400`;
- CORS header on response;
- storage throw → 500.
  Run RED first (relay absent), then GREEN. `node --check worker.js`.

## Deploy and production verification

- `npx wrangler deploy --keep-vars --message "Add server relay for captures"`.
- Record Current Version ID and previous version id.
- `npx wrangler secret list` (names only) unchanged.
- With a random code `TESTCODE` style matching `^[A-Z2-9]{8}$` (e.g. `AB12CD34` is invalid because 1/I/0/O excluded; use `AB2CDE34`? 8 chars from allowed set, e.g. `K7MN2PQ4`):
  1. push one valid capture; expect `queued:1`;
  2. pull; expect the same capture;
  3. ack `[id]`; expect `queued:0`;
  4. pull; expect `[]`;
  5. clear; expect ok;
  6. invalid code and invalid capture return 400.
- Use PowerShell `Invoke-RestMethod`/`Invoke-WebRequest`; print bodies only (no secrets).
- No local server needed; test production endpoints.

## Report

`C:\Users\gvardin\Downloads\zakupki-app\.superpowers\relay-worker-report.md`: KV id, endpoints, tests (RED/GREEN output), version ids, production check outputs, rollback command, concerns. Return: Status; worker version id; KV id; one-line test summary; concerns; report path.
