const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../src/js/ui/parsers/capture-bridge.js'), 'utf8');

function makeEl(initial = {}) {
  return {
    textContent: initial.textContent || '',
    hidden: !!initial.hidden,
    value: initial.value || '',
  };
}

function loadBridge(overrides = {}) {
  const store = new Map(Object.entries(overrides.storage || {}));
  const toasts = [];
  const listeners = {};
  const opened = [];
  const elements = Object.assign(
    {
      'capture-bridge-status': makeEl(),
      'capture-bridge-apply': makeEl({ hidden: true }),
    },
    overrides.elements || {},
  );
  const localStorage = {
    getItem(key) {
      if (overrides.throwOnGetItemKey === key) throw new Error('getItem failed');
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      if (overrides.throwOnSetItemKey === key || overrides.throwOnSetItemAll) {
        throw new Error('Quota exceeded');
      }
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
  const document = {
    readyState: overrides.readyState || 'complete',
    getElementById(id) {
      return Object.prototype.hasOwnProperty.call(elements, id) ? elements[id] : null;
    },
    addEventListener() {},
    querySelector() {
      return null;
    },
  };
  const sandbox = {
    window: {},
    document,
    localStorage,
    console: { debug() {}, warn() {}, error() {}, log() {} },
    URL,
    Date,
    Math,
    JSON,
    setTimeout,
    clearTimeout,
    crypto: {
      randomUUID() {
        return overrides.uuid || '11111111-1111-4111-8111-111111111111';
      },
    },
    showToast: (msg, type) => toasts.push({ msg, type }),
    b24Ready: overrides.b24Ready || false,
  };
  sandbox.window = sandbox;
  sandbox.window.localStorage = localStorage;
  sandbox.window.document = document;
  sandbox.window.showToast = sandbox.showToast;
  sandbox.window.crypto = sandbox.crypto;
  sandbox.window.open = (...args) => {
    opened.push(args);
    if (Object.prototype.hasOwnProperty.call(overrides, 'popup')) return overrides.popup;
    const popup = { closed: false, focusCalls: 0 };
    popup.focus = () => {
      popup.focusCalls += 1;
    };
    return popup;
  };
  sandbox.window.addEventListener = (name, fn) => {
    (listeners[name] ||= []).push(fn);
  };
  sandbox.window.removeEventListener = () => {};
  sandbox.window.dispatchEvent = (event) => {
    (listeners[event.type] || []).forEach((fn) => fn(event));
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return { sandbox, store, toasts, opened, listeners, elements, localStorage };
}

function validCapture(overrides = {}) {
  return {
    id: 'cap-1',
    ts: 1000000,
    sourceUrl: 'https://example.com/product/1',
    product: {
      name: 'Болт',
      price: 12.5,
      supplier: 'Acme',
      article: 'A-1',
      description: 'Описание товара',
      characteristics: { Цвет: 'Красный', Размер: 'M' },
    },
    ...overrides,
  };
}

function makeMessageEvent(data, overrides = {}) {
  const posted = [];
  return {
    type: 'message',
    origin: overrides.origin || 'https://zakupki-proxy.artemgvardin1.workers.dev',
    data,
    source:
      overrides.source === undefined
        ? {
            postMessage(msg, targetOrigin) {
              posted.push({ msg, targetOrigin });
            },
          }
        : overrides.source,
    posted,
  };
}

test('normalizeAppCapture accepts valid capture and normalizes fields', () => {
  const { sandbox } = loadBridge();
  const normalized = sandbox.normalizeAppCapture(validCapture());
  assert.deepEqual(JSON.parse(JSON.stringify(normalized)), {
    id: 'cap-1',
    ts: 1000000,
    sourceUrl: 'https://example.com/product/1',
    product: {
      name: 'Болт',
      price: 12.5,
      supplier: 'Acme',
      article: 'A-1',
      description: 'Описание товара',
      characteristics: { Цвет: 'Красный', Размер: 'M' },
    },
  });
});

test('normalizeAppCapture rejects invalid shapes', () => {
  const { sandbox } = loadBridge();
  const bad = [
    null,
    {},
    { id: '', ts: 1, sourceUrl: 'https://x.test', product: { name: 'x' } },
    { id: 'a', ts: '1', sourceUrl: 'https://x.test', product: { name: 'x' } },
    { id: 'a', ts: 1, sourceUrl: 'javascript:alert(1)', product: { name: 'x' } },
    { id: 'a', ts: 1, sourceUrl: 'https://x.test', product: null },
    { id: 'a', ts: -1, sourceUrl: 'https://x.test', product: { name: 'x' } },
    { id: 'a', ts: 1, sourceUrl: 'ftp://x.test', product: { name: 'x' } },
    { id: 'a', ts: 0, sourceUrl: 'https://x.test', product: { name: 'x' } },
    'not-object',
    { id: 'a', ts: 1, sourceUrl: 'https://x.test' },
  ];
  for (const value of bad) {
    assert.equal(sandbox.normalizeAppCapture(value), null);
  }
});

test('saveAppCaptureQueue dedupes by id, caps at 20, drops expired', () => {
  const { sandbox, store } = loadBridge();
  const now = 1_700_000_000_000;
  sandbox.Date.now = () => now;
  const items = [];
  for (let i = 0; i < 22; i++) {
    items.push(validCapture({ id: 'cap-' + i, ts: now - i * 1000 }));
  }
  // duplicate of cap-0 with newer ts
  items.push(validCapture({ id: 'cap-0', ts: now + 5000 }));
  // expired (older than 24h)
  items.push(validCapture({ id: 'old', ts: now - 25 * 60 * 60 * 1000 }));
  sandbox.saveAppCaptureQueue(items);
  const queue = sandbox.getAppCaptureQueue();
  assert.equal(queue.length, 20);
  assert.equal(queue[0].id, 'cap-0');
  assert.equal(queue[0].ts, now + 5000);
  assert.ok(queue.every((item) => item.id !== 'old'));
  assert.ok(queue.every((item) => now - item.ts <= 24 * 60 * 60 * 1000));
  const raw = JSON.parse(store.get('zakupki.app.captures.v1'));
  assert.equal(raw.length, 20);
});

test('getAppCaptureQueue dedupes, caps, and sorts legacy/tampered storage on read', () => {
  const now = 1_700_000_000_000;
  const items = [];
  for (let i = 0; i < 25; i++) {
    items.push(validCapture({ id: 'cap-' + i, ts: now - (25 - i) * 1000 }));
  }
  items.push(validCapture({ id: 'cap-24', ts: now + 9999 })); // duplicate newest
  items.push(validCapture({ id: 'old', ts: now - 26 * 60 * 60 * 1000 })); // expired
  items.push({ bad: true });
  const { sandbox } = loadBridge({ storage: { 'zakupki.app.captures.v1': JSON.stringify(items) } });
  sandbox.Date.now = () => now;
  const queue = sandbox.getAppCaptureQueue();
  assert.equal(queue.length, 20);
  assert.equal(queue[0].id, 'cap-24');
  assert.equal(queue[0].ts, now + 9999);
  assert.equal(new Set(queue.map((x) => x.id)).size, queue.length);
  assert.ok(queue.every((item) => item.id !== 'old'));
  for (let i = 1; i < queue.length; i++) {
    assert.ok(queue[i - 1].ts >= queue[i].ts);
  }
});

test('captureToPositionData maps fields, qty 1, no purpose, composes and truncates note', () => {
  const { sandbox } = loadBridge();
  const longDesc = 'D'.repeat(400);
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'Товар',
        price: 99.9,
        supplier: 'Поставщик',
        article: 'ART-9',
        description: longDesc,
        characteristics: { A: '1', B: '2' },
      },
    }),
  );
  assert.deepEqual(
    JSON.parse(
      JSON.stringify({
        name: mapped.name,
        price: mapped.price,
        qty: mapped.qty,
        supplier: mapped.supplier,
        article: mapped.article,
        link: mapped.link,
      }),
    ),
    {
      name: 'Товар',
      price: 99.9,
      qty: 1,
      supplier: 'Поставщик',
      article: 'ART-9',
      link: 'https://example.com/product/1',
    },
  );
  assert.equal(Object.prototype.hasOwnProperty.call(mapped, 'purpose'), false);
  assert.match(mapped.note, /^Характеристики: A: 1; B: 2 \| D+/);
  assert.equal(mapped.note.length, 300);
});

test('captureToPositionData omits empty note parts', () => {
  const { sandbox } = loadBridge();
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'X',
        price: null,
        supplier: '',
        article: '',
        description: '',
        characteristics: {},
      },
    }),
  );
  assert.equal(mapped.note, '');
  assert.equal(mapped.price, null);
});

test('storage setItem throws on queue save: no ack, no success toast, error/manual hint', () => {
  const { sandbox, toasts, store } = loadBridge({
    storage: { 'zakupki.bridge.token.v1': 'token-1' },
    throwOnSetItemKey: 'zakupki.app.captures.v1',
  });
  const event = makeMessageEvent({
    type: 'zakupki-capture',
    token: 'token-1',
    capture: validCapture(),
  });
  sandbox.handleCaptureBridgeMessage(event);

  assert.equal(event.posted.length, 0);
  assert.equal(
    toasts.some((t) => t.type === 'success'),
    false,
  );
  const err = toasts.find((t) => t.type === 'error');
  assert.ok(err);
  assert.match(err.msg, /вручн/i);
  assert.equal(store.has('zakupki.app.captures.v1'), false);
});

test('token persist fails: openCaptureBridge does not claim connected and capture is not accepted', () => {
  const { sandbox, toasts, elements, opened } = loadBridge({
    popup: null,
    throwOnSetItemKey: 'zakupki.bridge.token.v1',
  });
  const popup = sandbox.openCaptureBridge();
  assert.equal(popup, null);
  assert.equal(opened.length, 0);
  const err = toasts.find((t) => t.type === 'error');
  assert.ok(err);
  assert.match(err.msg, /вручн/i);
  assert.match(elements['capture-bridge-status'].textContent, /Захват: не подключён/);
  assert.doesNotMatch(elements['capture-bridge-status'].textContent, /Захват: подключён/);

  // no token persisted => message must not be accepted as a side effect
  const event = makeMessageEvent({
    type: 'zakupki-capture',
    token: '11111111-1111-4111-8111-111111111111',
    capture: validCapture(),
  });
  sandbox.handleCaptureBridgeMessage(event);
  assert.equal(event.posted.length, 0);
  assert.equal(sandbox.getAppCaptureQueue().length, 0);
});

test('ready message sets connected only for valid origin+token; wrong origin/token does not', () => {
  const popup = { closed: false, focus() {} };
  const { sandbox, elements } = loadBridge({
    storage: { 'zakupki.bridge.token.v1': 'token-1' },
    popup,
  });
  sandbox.openCaptureBridge();

  sandbox.handleCaptureBridgeMessage(
    makeMessageEvent(
      { type: 'zakupki-bridge-ready', token: 'token-1' },
      { origin: 'https://evil.test', source: popup },
    ),
  );
  assert.doesNotMatch(elements['capture-bridge-status'].textContent, /Захват: подключён/);

  sandbox.handleCaptureBridgeMessage(
    makeMessageEvent({ type: 'zakupki-bridge-ready', token: 'wrong' }, { source: popup }),
  );
  assert.doesNotMatch(elements['capture-bridge-status'].textContent, /Захват: подключён/);

  sandbox.handleCaptureBridgeMessage(
    makeMessageEvent({ type: 'zakupki-bridge-ready', token: 'token-1' }, { source: popup }),
  );
  assert.match(elements['capture-bridge-status'].textContent, /Захват: подключён/);
});

test('openCaptureBridge reuses open popup, focuses it, and sends bridge ping', () => {
  const popup = {
    closed: false,
    focusCalls: 0,
    focus() {
      this.focusCalls += 1;
    },
    messages: [],
    postMessage(msg, targetOrigin) {
      this.messages.push({ msg, targetOrigin });
    },
  };
  const { sandbox, opened } = loadBridge({ popup, storage: {} });
  const first = sandbox.openCaptureBridge();
  const second = sandbox.openCaptureBridge();
  assert.equal(first, popup);
  assert.equal(second, popup);
  assert.equal(opened.length, 1);
  assert.equal(popup.focusCalls, 1);
  const pings = popup.messages.filter((m) => m.msg && m.msg.type === 'zakupki-bridge-ping');
  assert.equal(pings.length, 1);
  assert.match(pings[0].msg.token, /.+/);
  assert.equal(pings[0].targetOrigin, 'https://zakupki-proxy.artemgvardin1.workers.dev');
});

test('openCaptureBridge blocked popup shows manual paste hint', () => {
  const { sandbox, toasts, elements } = loadBridge({ popup: null });
  const result = sandbox.openCaptureBridge();
  assert.equal(result, null);
  const err = toasts.find((t) => t.type === 'error');
  assert.ok(err);
  assert.match(err.msg, /вручн/i);
  assert.match(elements['capture-bridge-status'].textContent, /Захват: не подключён/);
});

test('ack is sent only to event.source with explicit origin and only on successful save', () => {
  const { sandbox, toasts } = loadBridge({ storage: { 'zakupki.bridge.token.v1': 'token-1' } });
  const event = makeMessageEvent({
    type: 'zakupki-capture',
    token: 'token-1',
    capture: validCapture({ id: 'cap-ack', ts: Date.now() }),
  });

  sandbox.handleCaptureBridgeMessage(event);

  assert.deepEqual(JSON.parse(JSON.stringify(event.posted)), [
    {
      msg: { type: 'zakupki-ack', token: 'token-1', ids: ['cap-ack'] },
      targetOrigin: 'https://zakupki-proxy.artemgvardin1.workers.dev',
    },
  ]);
  assert.ok(toasts.some((t) => t.type === 'success'));

  // no source -> no throw, no ack
  const noSource = makeMessageEvent(
    {
      type: 'zakupki-capture',
      token: 'token-1',
      capture: validCapture({ id: 'cap-2', ts: Date.now() }),
    },
    { source: null },
  );
  assert.doesNotThrow(() => sandbox.handleCaptureBridgeMessage(noSource));
});

test('ready flag is cleared when popup is closed', () => {
  const popup = { closed: false, focus() {} };
  const { sandbox, elements } = loadBridge({
    storage: { 'zakupki.bridge.token.v1': 'token-1' },
    popup,
  });
  sandbox.openCaptureBridge();
  sandbox.handleCaptureBridgeMessage(
    makeMessageEvent({ type: 'zakupki-bridge-ready', token: 'token-1' }, { source: popup }),
  );
  assert.match(elements['capture-bridge-status'].textContent, /Захват: подключён/);

  popup.closed = true;
  sandbox.updateCaptureBridgeStatus();
  assert.match(elements['capture-bridge-status'].textContent, /Захват: окно закрыто/);
  assert.doesNotMatch(elements['capture-bridge-status'].textContent, /подключён · в очереди/);
});

test('foreign source with valid origin+token is rejected and not acked', () => {
  const popup = { closed: false, focus() {}, postMessage() {} };
  const foreignSource = {
    postMessage() {
      throw new Error('should not be called');
    },
  };
  const { sandbox, toasts, store } = loadBridge({
    storage: { 'zakupki.bridge.token.v1': 'token-1' },
    popup,
  });
  sandbox.openCaptureBridge();
  sandbox.updateCaptureBridgeStatus();

  const event = makeMessageEvent(
    { type: 'zakupki-capture', token: 'token-1', capture: validCapture({ id: 'cap-foreign' }) },
    { source: foreignSource },
  );
  const result = sandbox.handleCaptureBridgeMessage(event);
  assert.equal(result, undefined);
  assert.equal(event.posted.length, 0);
  assert.equal(store.has('zakupki.app.captures.v1'), false);
  assert.equal(
    toasts.some((t) => t.type === 'success'),
    false,
  );
});

test('ack-success stores capture id and acks only when saved queue contains the id', () => {
  const posted = [];
  const popup = {
    closed: false,
    focus() {},
    postMessage(msg, targetOrigin) {
      posted.push({ msg, targetOrigin });
    },
  };
  const { sandbox, toasts } = loadBridge({
    storage: { 'zakupki.bridge.token.v1': 'token-1' },
    popup,
  });
  sandbox.openCaptureBridge();
  const event = makeMessageEvent(
    {
      type: 'zakupki-capture',
      token: 'token-1',
      capture: validCapture({ id: 'cap-ok', ts: Date.now() }),
    },
    { source: popup },
  );

  sandbox.handleCaptureBridgeMessage(event);

  const saved = JSON.parse(sandbox.window.localStorage.getItem('zakupki.app.captures.v1'));
  assert.ok(saved.some((x) => x.id === 'cap-ok'));
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [
    {
      msg: { type: 'zakupki-ack', token: 'token-1', ids: ['cap-ok'] },
      targetOrigin: 'https://zakupki-proxy.artemgvardin1.workers.dev',
    },
  ]);
  assert.ok(toasts.some((t) => t.type === 'success'));
});

test('dropped capture (expired by TTL) is not acked and produces no success toast', () => {
  const posted = [];
  const popup = {
    closed: false,
    focus() {},
    postMessage(msg, targetOrigin) {
      posted.push({ msg, targetOrigin });
    },
  };
  const { sandbox, toasts } = loadBridge({
    storage: { 'zakupki.bridge.token.v1': 'token-1' },
    popup,
  });
  sandbox.openCaptureBridge();
  const event = makeMessageEvent(
    {
      type: 'zakupki-capture',
      token: 'token-1',
      capture: validCapture({ id: 'cap-old', ts: 1000 }),
    },
    { source: popup },
  );

  const result = sandbox.handleCaptureBridgeMessage(event);

  assert.equal(result, null);
  assert.equal(posted.length, 0);
  const saved = sandbox.getAppCaptureQueue();
  assert.equal(
    saved.some((x) => x.id === 'cap-old'),
    false,
  );
  assert.equal(
    toasts.some((t) => t.type === 'success'),
    false,
  );
  const err = toasts.find((t) => t.type === 'error');
  assert.ok(err);
});
