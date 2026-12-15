# Browser mini-extension for hotkey capture

## Why

The bookmarklet requires a bookmark click. The user wants a real hotkey and no bookmarks. A web page cannot register a global hotkey, so a Manifest V3 extension is the only path.

## Goals

- One hotkey (`Ctrl+Shift+L` default, configurable in `chrome://extensions/shortcuts`) captures the current marketplace product page.
- No bookmark, no collector popup, no manual copy.
- Reuse the deployed Worker parsing (`/parse` with `{url, html}`) and relay (`/relay/push`).
- Store the app pairing code once in `chrome.storage.local`.
- Clear badge feedback: success, working, error.
- Install by loading an unpacked folder.

## Non-goals

- Chrome Web Store publication.
- Detecting the extension from the Bitrix24 desktop app (different browser environments).
- Capturing `chrome://`, extension, or non-http(s) pages.
- Local parsing (the user chose Worker parsing).
- Syncing the code from the desktop app automatically; the collector link content script handles the zero-copy path when opened in the same browser.

## Architecture

Location: `C:\Users\gvardin\Downloads\zakupki-app\extension\`.

- `manifest.json` (MV3): permissions `activeTab`, `scripting`, `storage`; host permission for the Worker origin; command `capture-product` (`Ctrl+Shift+L`, Mac `Command+Shift+L`); action popup; content script on the collector page.
- `background.js` (module service worker):
  1. on command, query the active tab; require http(s);
  2. inject a function that returns `{url: location.href, html: document.documentElement.outerHTML}`;
  3. truncate html to 3 MB (Worker `MAX_HTML_CHARS`);
  4. read `relayCode` from `chrome.storage.local`; require `^[A-Z2-9]{8}$`;
  5. `POST /parse` JSON `{url, html}`;
  6. build `{id: crypto.randomUUID(), ts: Date.now(), sourceUrl: url, product}`;
  7. `POST /relay/push` JSON `{code, capture}`;
  8. badge `✓` + title with name/queued, or `!` + short error; clear after 6 s.
- `popup.html` / `popup.js`: code input, save, current code, hotkey hint, link to the collector, last status. Validate before saving; never log the code.
- `collector-code.js`: content script on `https://zakupki-proxy.artemgvardin1.workers.dev/collector*`; reads `?code=` or `#code=`, validates, saves to `chrome.storage.local`, so opening the app's «Открыть захват» link configures the extension with zero copy.
- `lib.js`: pure helpers imported by `background.js` and Node tests: `normalizeCode`, `isValidCode`, `capHtml`, `buildCapture`, `parseProductResponse`, `parsePushResponse`, `badgeForError`.
- `README.md`: install (chrome://extensions → developer mode → Load unpacked), hotkey setup, code setup, limitations.

## Data flow

Marketplace tab → injected capture → background → `/parse` → `/relay/push` → app `/relay/pull` → position auto-fill.

## Error handling

- No code: badge `!`, title «Введи код приложения в расширении», popup opens manually.
- Non-http(s) page: «Открой страницу товара».
- `/parse` error: message from response, truncated.
- `/relay/push` error: same.
- Network error: «Нет связи с сервером».
- Storage failures: caught; code not claimed saved.
- HTML too large: truncated with a warning title.

## Security / privacy

- Raw product HTML is sent only to the user's Worker origin; not stored there beyond request processing.
- No cookies or auth headers are read or sent by the extension.
- Pairing code is a bearer code for non-confidential product data; it is shown only in the popup input and never logged.
- Injected function reads only `location.href` and `document.documentElement.outerHTML`.
- Host permission limited to the Worker origin; `activeTab` for the capture.

## Testing

- Node tests for `lib.js` (code validation/normalization, html cap, capture shape, parse/push responses, error mapping).
- Manifest JSON assertions: MV3, permissions, command key, content script match, host permission.
- `node --check` every JS file.
- Manual: load unpacked in Chrome, set hotkey, set code, capture a real product, confirm the app pulls the position; error cases (no code, non-product page).
- No Bitrix24 portal automation.

## Decisions

- Manifest V3, no build step.
- Worker parsing, not local.
- `Ctrl+Shift+L` default.
- Code in `chrome.storage.local`, zero-copy via collector content script or one-time popup paste.
- Extension lives under the app repo `extension/` folder, not part of the app build.
