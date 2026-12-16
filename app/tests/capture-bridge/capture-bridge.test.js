const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(
  require.resolve('../../src/js/ui/parsers/capture-bridge.js'),
  'utf8',
);

function makeEl(initial = {}) {
  return {
    textContent: initial.textContent || '',
    hidden: !!initial.hidden,
    disabled: !!initial.disabled,
    value: initial.value || '',
    dataset: {},
    attrs: {},
    style: {},
    focusCalls: 0,
    focus() {
      this.focusCalls += 1;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
    addEventListener() {},
  };
}

function loadBridge(overrides = {}) {
  const store = overrides.store || new Map(Object.entries(overrides.storage || {}));
  const sessionStore =
    overrides.sessionStore || new Map(Object.entries(overrides.sessionStorage || {}));
  const toasts = [];
  const listeners = { window: {}, document: {} };
  const fetchCalls = [];
  const timers = [];
  let timerSeq = 0;
  const elements = Object.assign(
    {
      'capture-bridge-status': makeEl({ hidden: true }),
      'capture-bridge-apply': makeEl({ hidden: true }),
      'capture-bridge-refresh': makeEl(),
      'capture-bridge-clear': makeEl(),
      'capture-bridge': makeEl(),
      'capture-bridge-open-collector': Object.assign(makeEl(), { href: '#' }),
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
  const sessionStorage = {
    getItem(key) {
      if (overrides.throwOnSessionGetItemKey === key) throw new Error('session getItem failed');
      return sessionStore.has(key) ? sessionStore.get(key) : null;
    },
    setItem(key, value) {
      if (overrides.throwOnSessionSetItemKey === key) throw new Error('session setItem failed');
      sessionStore.set(key, String(value));
    },
    removeItem(key) {
      sessionStore.delete(key);
    },
  };
  const body = {
    children: [],
    appendChild(node) {
      this.children.push(node);
      node.parentNode = this;
      return node;
    },
    removeChild(node) {
      const i = this.children.indexOf(node);
      if (i >= 0) this.children.splice(i, 1);
      node.parentNode = null;
      return node;
    },
  };
  const document = {
    readyState: overrides.readyState || 'complete',
    visibilityState: overrides.visibilityState || 'visible',
    body,
    getElementById(id) {
      return Object.prototype.hasOwnProperty.call(elements, id) ? elements[id] : null;
    },
    addEventListener(name, fn) {
      (listeners.document[name] ||= []).push(fn);
    },
    removeEventListener() {},
    createRange() {
      return {
        selectNodeContents() {},
      };
    },
    querySelector(sel) {
      if (sel === '.capture-bridge') return elements['capture-bridge'] || null;
      return null;
    },
    createElement(tag) {
      const el = {
        tagName: String(tag || '').toUpperCase(),
        value: '',
        style: {},
        attrs: {},
        parentNode: null,
        setAttribute(name, value) {
          this.attrs[name] = value;
        },
        getAttribute(name) {
          return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
        },
        removeAttribute(name) {
          delete this.attrs[name];
        },
        select() {
          this._selected = true;
        },
        remove() {
          if (this.parentNode && typeof this.parentNode.removeChild === 'function') {
            this.parentNode.removeChild(this);
          }
        },
      };
      (document._createdElements ||= []).push(el);
      return el;
    },
    execCommand(cmd) {
      if (typeof overrides.execCommand === 'function') return overrides.execCommand(cmd, document);
      return false;
    },
  };
  const selection = {
    ranges: [],
    removeAllRanges() {
      this.ranges = [];
    },
    addRange(r) {
      this.ranges.push(r);
    },
  };
  const sandbox = {
    window: {},
    document,
    localStorage,
    sessionStorage,
    navigator: {
      clipboard: overrides.clipboard || null,
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    URL,
    Blob: overrides.Blob || globalThis.Blob,
    atob: overrides.atob || globalThis.atob,
    Date,
    Math,
    JSON,
    setTimeout,
    clearTimeout,
    setInterval(fn, ms) {
      const id = ++timerSeq;
      timers.push({ id, fn, ms, cleared: false, kind: 'interval' });
      return id;
    },
    clearInterval(id) {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    crypto: overrides.crypto || {
      getRandomValues(arr) {
        for (let i = 0; i < arr.length; i++) arr[i] = i + 1;
        return arr;
      },
    },
    fetch(...args) {
      fetchCalls.push(args);
      if (typeof overrides.fetch === 'function') return overrides.fetch(...args);
      return Promise.resolve({ ok: true, json: async () => ({ captures: [] }) });
    },
    showToast: (msg, type) => toasts.push({ msg, type }),
    b24Ready: overrides.b24Ready || false,
    getSelection() {
      return selection;
    },
  };
  sandbox.window = sandbox;
  sandbox.window.localStorage = localStorage;
  sandbox.window.sessionStorage = sessionStorage;
  sandbox.window.document = document;
  sandbox.window.showToast = sandbox.showToast;
  sandbox.window.crypto = sandbox.crypto;
  sandbox.window.navigator = sandbox.navigator;
  sandbox.window.getSelection = sandbox.getSelection;
  sandbox.window.addEventListener = (name, fn) => {
    (listeners.window[name] ||= []).push(fn);
  };
  sandbox.window.removeEventListener = () => {};
  sandbox.window.setInterval = sandbox.setInterval;
  sandbox.window.clearInterval = sandbox.clearInterval;
  if (overrides.extBundle) {
    sandbox.window.__ZAKUPKI_EXT_BUNDLE = overrides.extBundle;
  }
  if (typeof overrides.openModal === 'function') {
    sandbox.openModal = overrides.openModal;
    sandbox.window.openModal = overrides.openModal;
  }
  if (typeof overrides.showDirectoryPicker === 'function') {
    sandbox.showDirectoryPicker = overrides.showDirectoryPicker;
    sandbox.window.showDirectoryPicker = overrides.showDirectoryPicker;
  }
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);

  function dispatchWindow(name) {
    (listeners.window[name] || []).forEach((fn) => fn({ type: name }));
  }
  function dispatchDocument(name) {
    (listeners.document[name] || []).forEach((fn) => fn({ type: name }));
  }

  return {
    sandbox,
    store,
    sessionStore,
    toasts,
    elements,
    fetchCalls,
    timers,
    listeners,
    localStorage,
    sessionStorage,
    document,
    dispatchWindow,
    dispatchDocument,
    selection,
  };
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

async function flush(n = 6) {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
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
      priceDiscounted: null,
      supplier: 'Acme',
      marketplace: '',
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
  items.push(validCapture({ id: 'cap-0', ts: now + 5000 }));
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
  items.push(validCapture({ id: 'cap-24', ts: now + 9999 }));
  items.push(validCapture({ id: 'old', ts: now - 26 * 60 * 60 * 1000 }));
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

test('captureToPositionData maps fields, qty 1, no purpose, marketplace wins and truncates note', () => {
  const { sandbox } = loadBridge();
  const longChars = { A: '1'.repeat(400) };
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'Товар',
        price: 99.9,
        supplier: 'Поставщик',
        marketplace: 'Ozon',
        article: 'ART-9',
        description: 'Описание не должно попасть',
        characteristics: longChars,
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
      supplier: 'Ozon',
      article: 'ART-9',
      link: 'https://example.com/product/1',
    },
  );
  assert.equal(Object.prototype.hasOwnProperty.call(mapped, 'purpose'), false);
  assert.match(mapped.note, /^Характеристики: A: 1+/);
  assert.doesNotMatch(mapped.note, /Описание не должно попасть/);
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

test('captureToPositionData uses supplier fallback when marketplace is empty', () => {
  const { sandbox } = loadBridge();
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'X',
        price: 10,
        supplier: 'Supplier LLC',
        marketplace: '   ',
        article: '',
        description: '',
        characteristics: {},
      },
    }),
  );
  assert.equal(mapped.supplier, 'Supplier LLC');
});

test('captureToPositionData prefers discounted price note over characteristics and description', () => {
  const { sandbox } = loadBridge();
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'X',
        price: 100,
        priceDiscounted: 89.9,
        supplier: 'S',
        marketplace: 'Wildberries',
        article: '',
        description: 'Описание',
        characteristics: { Цвет: 'Красный' },
      },
    }),
  );
  assert.equal(mapped.supplier, 'Wildberries');
  assert.equal(mapped.note, 'Цена со скидкой: 89.9 ₽');
});

test('captureToPositionData uses characteristics note when no discounted price', () => {
  const { sandbox } = loadBridge();
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'X',
        price: 100,
        priceDiscounted: null,
        supplier: 'S',
        article: '',
        description: 'Описание не должно попасть',
        characteristics: { Цвет: 'Красный', Размер: 'M', Пусто: '  ' },
      },
    }),
  );
  assert.equal(mapped.note, 'Характеристики: Цвет: Красный; Размер: M');
});

test('captureToPositionData uses description only when no discounted price and no characteristics', () => {
  const { sandbox } = loadBridge();
  const mapped = sandbox.captureToPositionData(
    validCapture({
      product: {
        name: 'X',
        price: 100,
        priceDiscounted: 0,
        supplier: 'S',
        article: '',
        description: '  Только описание  ',
        characteristics: {},
      },
    }),
  );
  assert.equal(mapped.note, 'Только описание');
});

test('code generated once, valid alphabet/length, stable on second call', () => {
  const { sandbox, store } = loadBridge({
    crypto: {
      getRandomValues(arr) {
        // deterministic bytes
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + 3) % 256;
        return arr;
      },
    },
  });
  const code1 = sandbox.ensureRelayCode();
  assert.match(code1, /^[A-Z2-9]{8}$/);
  assert.equal(code1.length, 8);
  const code2 = sandbox.ensureRelayCode();
  assert.equal(code2, code1);
  assert.equal(store.get('zakupki.relay.code.v1'), code1);
  // only allowed chars
  for (const ch of code1) {
    assert.ok('ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.includes(ch));
  }
});

test('pull merges captures, dedupes, acks only persisted ids; ack body exact', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  const { sandbox, store } = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.relay.code.v1': 'ABCD2345',
      'zakupki.app.captures.v1': JSON.stringify([validCapture({ id: 'existing', ts: now - 1000 })]),
    },
    crypto: {
      getRandomValues(arr) {
        return arr;
      },
    },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts)) });
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({
            captures: [
              validCapture({ id: 'existing', ts: now - 500 }), // dedupe by id
              validCapture({
                id: 'new-1',
                ts: now - 200,
                product: {
                  name: 'N1',
                  price: 1,
                  supplier: '',
                  article: '',
                  description: '',
                  characteristics: {},
                },
              }),
            ],
          }),
        };
      }
      if (String(url).endsWith('/relay/ack')) {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, json: async () => ({}) };
    },
  });
  sandbox.Date.now = () => now;

  await sandbox.pullRelayCaptures();

  const queue = sandbox.getAppCaptureQueue();
  const ids = JSON.parse(JSON.stringify(queue.map((x) => x.id).sort()));
  assert.deepEqual(ids, ['existing', 'new-1']);

  const pull = fetchCalls.find((c) => c.url.endsWith('/relay/pull'));
  assert.ok(pull);
  assert.equal(pull.opts.method, 'POST');
  assert.deepEqual(JSON.parse(pull.opts.body), { code: 'ABCD2345' });

  const ack = fetchCalls.find((c) => c.url.endsWith('/relay/ack'));
  assert.ok(ack);
  assert.deepEqual(JSON.parse(ack.opts.body), { code: 'ABCD2345', ids: ['existing', 'new-1'] });
});

test('save failure → no ack, error status', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  const { sandbox, elements, toasts } = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    throwOnSetItemKey: 'zakupki.app.captures.v1',
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts });
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'new-1', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, json: async () => ({}) };
    },
  });
  sandbox.Date.now = () => now;

  await sandbox.pullRelayCaptures();

  assert.equal(fetchCalls.filter((c) => c.url.endsWith('/relay/ack')).length, 0);
  assert.match(elements['capture-bridge-status'].textContent, /Синхронизация: ошибка/);
  assert.ok(toasts.some((t) => t.type === 'error'));
});

test('dropped-by-normalization id → not acked', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  const { sandbox } = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts)) });
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({
            captures: [{ bad: true }, validCapture({ id: 'good-1', ts: now })],
          }),
        };
      }
      if (String(url).endsWith('/relay/ack')) {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, json: async () => ({}) };
    },
  });
  sandbox.Date.now = () => now;

  await sandbox.pullRelayCaptures();

  const ack = fetchCalls.find((c) => c.url.endsWith('/relay/ack'));
  assert.ok(ack);
  assert.deepEqual(JSON.parse(ack.opts.body).ids, ['good-1']);
});

test('pull HTTP error/network → status error, no throw', async () => {
  const { sandbox, elements } = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull'))
        return { ok: false, status: 500, json: async () => ({}) };
      return { ok: false, json: async () => ({}) };
    },
  });
  await assert.doesNotReject(() => sandbox.pullRelayCaptures());
  assert.match(elements['capture-bridge-status'].textContent, /Синхронизация: ошибка/);

  const { sandbox: sandbox2, elements: elements2 } = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async () => {
      throw new Error('network down');
    },
  });
  await assert.doesNotReject(() => sandbox2.pullRelayCaptures());
  assert.match(elements2['capture-bridge-status'].textContent, /Синхронизация: ошибка/);
});

test('polling starts only when visible; hidden clears; visible/focus triggers immediate pull', async () => {
  const fetchCalls = [];
  const env = loadBridge({
    visibilityState: 'visible',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts });
      return { ok: true, json: async () => ({ captures: [] }) };
    },
  });
  await flush();

  // started when visible: immediate pull + interval set
  assert.ok(fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length >= 1);
  const activeIntervals = env.timers.filter((t) => t.kind === 'interval' && !t.cleared);
  assert.equal(activeIntervals.length, 1);
  assert.equal(activeIntervals[0].ms, 5000);

  // hidden clears
  env.document.visibilityState = 'hidden';
  env.dispatchDocument('visibilitychange');
  assert.ok(env.timers.filter((t) => t.kind === 'interval' && !t.cleared).length === 0);

  // visible triggers immediate pull and restarts interval
  const before = fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length;
  env.document.visibilityState = 'visible';
  env.dispatchDocument('visibilitychange');
  await flush();
  const after = fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length;
  assert.ok(after >= before + 1);
  assert.ok(env.timers.filter((t) => t.kind === 'interval' && !t.cleared).length === 1);

  // focus triggers immediate pull when visible
  const beforeFocus = fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length;
  env.dispatchWindow('focus');
  await flush();
  const afterFocus = fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length;
  assert.ok(afterFocus >= beforeFocus + 1);
});

test('apply button count/hidden state', async () => {
  const now = 1_700_000_000_000;
  const { sandbox, elements } = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
  });
  sandbox.Date.now = () => now;
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: now })]);
  sandbox.updateCaptureBridgeStatus();
  assert.equal(elements['capture-bridge-apply'].hidden, false);
  assert.match(elements['capture-bridge-apply'].textContent, /Применить захват \(1\)/);

  sandbox.resetCaptureApplyState();
  sandbox.setCaptureApplyMode('edit');
  sandbox.updateCaptureBridgeStatus();
  assert.equal(elements['capture-bridge-apply'].hidden, true);
});

test('no window.open/postMessage references remain in the module', () => {
  assert.equal(/window\.open\s*\(/.test(source), false);
  assert.equal(/\bpostMessage\s*\(/.test(source), false);
});

test('persist-failure relay code is stable across repeated ensureRelayCode/pull calls (no churn)', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  const env = loadBridge({
    visibilityState: 'hidden',
    throwOnSetItemKey: 'zakupki.relay.code.v1',
    crypto: {
      getRandomValues(arr) {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + 3) % 256;
        return arr;
      },
    },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts || {})) });
      if (String(url).endsWith('/relay/pull'))
        return { ok: true, json: async () => ({ captures: [] }) };
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  env.sandbox.Date.now = () => now;

  const code1 = env.sandbox.ensureRelayCode();
  assert.match(code1, /^[A-Z2-9]{8}$/);
  const code2 = env.sandbox.ensureRelayCode();
  const code3 = env.sandbox.ensureRelayCode();
  assert.equal(code2, code1);
  assert.equal(code3, code1);

  await env.sandbox.pullRelayCaptures();
  await env.sandbox.pullRelayCaptures();

  const code4 = env.sandbox.ensureRelayCode();
  assert.equal(code4, code1);

  assert.equal(env.store.has('zakupki.relay.code.v1'), false);

  const persistErrors = env.toasts.filter(
    (t) =>
      t.type === 'error' &&
      /\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0441\u043e\u0445\u0440\u0430\u043d\u0438\u0442\u044c \u043a\u043e\u0434 \u0441\u0438\u043d\u0445\u0440\u043e\u043d\u0438\u0437\u0430\u0446\u0438\u0438/i.test(
        t.msg,
      ),
  );
  assert.equal(persistErrors.length, 1);

  const pulls = fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull'));
  assert.ok(pulls.length >= 2);
  for (const p of pulls) {
    assert.equal(JSON.parse(p.opts.body).code, code1);
  }
});

test('ack !ok keeps local queue, sets warning, and next poll re-acks queued ids', async () => {
  const now = 1_700_000_000_000;
  let ackCount = 0;
  const fetchCalls = [];
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts || {})) });
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'cap-a', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) {
        ackCount += 1;
        if (ackCount === 1) return { ok: false, status: 500, json: async () => ({}) };
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;

  await env.sandbox.pullRelayCaptures();
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id))), [
    'cap-a',
  ]);
  assert.match(env.elements['capture-bridge-status'].textContent, /предупреждени/i);

  await env.sandbox.pullRelayCaptures();
  const acks = fetchCalls.filter((c) => String(c.url).endsWith('/relay/ack'));
  assert.equal(acks.length, 2);
  assert.deepEqual(JSON.parse(acks[0].opts.body), { code: 'ABCD2345', ids: ['cap-a'] });
  assert.deepEqual(JSON.parse(acks[1].opts.body), { code: 'ABCD2345', ids: ['cap-a'] });
});

test('ack network throw keeps local queue, sets warning, and next poll re-acks queued ids', async () => {
  const now = 1_700_000_000_000;
  let ackCount = 0;
  const fetchCalls = [];
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts || {})) });
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'cap-b', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) {
        ackCount += 1;
        if (ackCount === 1) throw new Error('ack network');
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;

  await env.sandbox.pullRelayCaptures();
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id))), [
    'cap-b',
  ]);
  assert.match(env.elements['capture-bridge-status'].textContent, /предупреждени/i);

  await env.sandbox.pullRelayCaptures();
  const acks = fetchCalls.filter((c) => String(c.url).endsWith('/relay/ack'));
  assert.equal(acks.length, 2);
  assert.deepEqual(JSON.parse(acks[1].opts.body), { code: 'ABCD2345', ids: ['cap-b'] });
});

test('in-flight guard: second pull while first is pending sends no second fetch', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  let resolvePull;
  const pullPromise = new Promise((resolve) => {
    resolvePull = resolve;
  });
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts || {})) });
      if (String(url).endsWith('/relay/pull')) return pullPromise;
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  env.sandbox.Date.now = () => now;

  const p1 = env.sandbox.pullRelayCaptures();
  const p2 = env.sandbox.pullRelayCaptures();
  assert.equal(fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length, 1);
  resolvePull({ ok: true, json: async () => ({ captures: [] }) });
  await Promise.all([p1, p2, flush()]);
  assert.equal(fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length, 1);
});

test('duplicate-toast suppression: second pull of an already queued id does not toast again', async () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'cap-dup', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) return { ok: true, json: async () => ({ ok: true }) };
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;

  await env.sandbox.pullRelayCaptures();
  const afterFirst = env.toasts.filter(
    (t) => t.type === 'success' && /Получено новых захватов/i.test(t.msg),
  ).length;
  assert.equal(afterFirst, 1);

  await env.sandbox.pullRelayCaptures();
  const afterSecond = env.toasts.filter(
    (t) => t.type === 'success' && /Получено новых захватов/i.test(t.msg),
  ).length;
  assert.equal(afterSecond, 1);
});

test('interval callback while hidden self-stops polling', async () => {
  const env = loadBridge({
    visibilityState: 'visible',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async () => ({ ok: true, json: async () => ({ captures: [] }) }),
  });
  await flush();
  const interval = env.timers.find((t) => t.kind === 'interval' && !t.cleared);
  assert.ok(interval);
  env.document.visibilityState = 'hidden';
  interval.fn();
  assert.equal(env.timers.filter((t) => t.kind === 'interval' && !t.cleared).length, 0);
});

test('ack request has POST/json headers/body', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts || {})) });
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'cap-h', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) return { ok: true, json: async () => ({ ok: true }) };
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;
  await env.sandbox.pullRelayCaptures();
  const ack = fetchCalls.find((c) => String(c.url).endsWith('/relay/ack'));
  assert.ok(ack);
  assert.equal(ack.opts.method, 'POST');
  assert.deepEqual(ack.opts.headers, { 'Content-Type': 'application/json' });
  assert.deepEqual(JSON.parse(ack.opts.body), { code: 'ABCD2345', ids: ['cap-h'] });
});

test('updateCaptureBridgeStatus sets data-state (error/warn/ok/empty)', async () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull'))
        return { ok: false, status: 500, json: async () => ({}) };
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;

  // initial/never
  env.sandbox.updateCaptureBridgeStatus();
  assert.equal(env.elements['capture-bridge'].getAttribute('data-state'), null);

  // error
  await env.sandbox.pullRelayCaptures();
  assert.equal(env.elements['capture-bridge'].getAttribute('data-state'), 'error');

  // warning (ack fails)
  const warnEnv = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull'))
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'cap-w', ts: now })] }),
        };
      if (String(url).endsWith('/relay/ack'))
        return { ok: false, status: 500, json: async () => ({}) };
      return { ok: false, json: async () => ({}) };
    },
  });
  warnEnv.sandbox.Date.now = () => now;
  await warnEnv.sandbox.pullRelayCaptures();
  assert.equal(warnEnv.elements['capture-bridge'].getAttribute('data-state'), 'warn');

  // ok
  const okEnv = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull'))
        return { ok: true, json: async () => ({ captures: [] }) };
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  await okEnv.sandbox.pullRelayCaptures();
  assert.equal(okEnv.elements['capture-bridge'].getAttribute('data-state'), 'ok');
});

function makeModal() {
  const listeners = {};
  return {
    addEventListener(name, fn) {
      (listeners[name] ||= []).push(fn);
    },
    dispatchClick(target) {
      (listeners.click || []).forEach((fn) => fn({ target }));
    },
  };
}

function makeButton(attrs = {}) {
  return {
    className: attrs.className || '',
    textContent: attrs.textContent || '',
    classList: {
      contains(n) {
        return String(this._c || '')
          .split(/\s+/)
          .includes(n);
      },
      _c: attrs.className || '',
    },
    closest(sel) {
      // very small selector support for tests
      const parts = String(sel)
        .split(',')
        .map((s) => s.trim());
      for (const part of parts) {
        if (
          part === 'button' ||
          part === '[role="button"]' ||
          part === 'a' ||
          part === 'button, [role="button"], a'
        )
          return this;
      }
      return null;
    },
  };
}

test('reservations: tab A applies, tab B cannot apply same capture; B status shows total and U excludes it', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-r1', ts: now });

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  const addedA = [];
  envA.sandbox.addDetailRow = (data) => {
    addedA.push(data);
    return { dataset: {} };
  };
  envA.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedA.length, 1);

  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (data) => {
    addedB.push(data);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  const appliedB = envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(appliedB, 0);
  assert.equal(addedB.length, 0);
  // U excludes reserved capture
  assert.equal(envB.elements['capture-bridge-apply'].hidden, true);
  // Hybrid: capture moved to tab A buffer, so queue is empty (N=0). Core reservation contract preserved:
  // B cannot apply and button hidden.
  assert.match(envB.elements['capture-bridge-status'].textContent, /в очереди: 0/);
});

test('reservations: after A releases (reset), B can apply', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-r2', ts: now });

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.addDetailRow = () => ({ dataset: {} });
  envA.sandbox.applyCaptureQueueToCreateModal();

  // release via reset (simulates reopen/cancel flow in same tab)
  envA.sandbox.resetCaptureApplyState();

  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (data) => {
    addedB.push(data);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 1);
});

test('reservations: expired reservation is pruned so B can apply', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  sharedStore.set(
    'zakupki.app.captures.v1',
    JSON.stringify([validCapture({ id: 'cap-r3', ts: now })]),
  );
  sharedStore.set(
    'zakupki.capture.reservations.v1',
    JSON.stringify({
      'cap-r3': { tab: 'tab-a', at: now - (10 * 60 * 1000 + 1) },
    }),
  );

  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (data) => {
    addedB.push(data);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 1);
});

test('reservations: successful create clear removes queue and reservation, neither tab re-applies', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-r4', ts: now });

  // Tab A applies
  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.addDetailRow = () => ({ dataset: {} });
  envA.sandbox.applyCaptureQueueToCreateModal();

  // Simulate DOM has the applied row so clearAppliedCaptures can find it
  const containerA = (envA.elements['purchase-items-container'] = {
    querySelectorAll(sel) {
      if (sel === '[data-capture-id]') return [{ dataset: { captureId: 'cap-r4' } }];
      return [];
    },
  });
  // also wire getElementById to return it (our harness already uses elements map)
  envA.document.getElementById = (id) => {
    if (id === 'purchase-items-container') return containerA;
    return Object.prototype.hasOwnProperty.call(envA.elements, id) ? envA.elements[id] : null;
  };
  // need sandbox.document to see it too
  envA.sandbox.document.getElementById = envA.document.getElementById;

  const cleared = envA.sandbox.clearAppliedCaptures();
  assert.equal(cleared, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(envA.sandbox.getAppCaptureQueue())), []);

  // Reservation for cap-r4 should be gone
  const reservations = JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-r4'], undefined);

  // Tab A cannot re-apply (queue empty)
  const addedA2 = [];
  envA.sandbox.addDetailRow = (d) => {
    addedA2.push(d);
    return { dataset: {} };
  };
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedA2.length, 0);

  // Tab B cannot re-apply (queue empty)
  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (d) => {
    addedB.push(d);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 0);
});

test('reservations: same tab reopen after cancel re-applies', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-r5', ts: now });

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);

  // first open
  envA.sandbox.resetCaptureApplyState();
  const added = [];
  envA.sandbox.addDetailRow = (d) => {
    added.push(d);
    return { dataset: {} };
  };
  envA.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(added.length, 1);

  // cancel/reopen: reset (which releases reservations) then apply
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(added.length, 2);
});

test('reservations: storage throw in reservation read/write does not break apply/status', () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    throwOnGetItemKey: 'zakupki.capture.reservations.v1',
    throwOnSetItemKey: 'zakupki.capture.reservations.v1',
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  env.sandbox.Date.now = () => now;
  env.sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-r6', ts: now })]);

  const added = [];
  env.sandbox.addDetailRow = (d) => {
    added.push(d);
    return { dataset: {} };
  };

  assert.doesNotThrow(() => env.sandbox.resetCaptureApplyState());
  assert.doesNotThrow(() => env.sandbox.applyCaptureQueueToCreateModal());
  assert.equal(added.length, 1); // apply still works (reservation failure is non-fatal)

  assert.doesNotThrow(() => env.sandbox.updateCaptureBridgeStatus());
  // Hybrid: successful apply moves capture to applied buffer (K=1, N=0).
  // Core reservation-failure contract preserved: apply/status do not throw and apply still happened.
  assert.match(env.elements['capture-bridge-status'].textContent, /применено: 1/);
  assert.match(env.elements['capture-bridge-status'].textContent, /в очереди: 0/);
});

function makeClickableButton(attrs = {}) {
  const className = String(attrs.className || '');
  const classes = new Set(className.split(/\s+/).filter(Boolean));
  const btn = {
    textContent: attrs.textContent || '',
    classList: {
      contains(n) {
        return classes.has(n);
      },
    },
    closest(sel) {
      const parts = String(sel)
        .split(',')
        .map((s) => s.trim());
      const isButton =
        parts.includes('button') || parts.includes('[role="button"]') || parts.includes('a');
      return isButton ? btn : null;
    },
  };
  return btn;
}

function makeModalEl() {
  const listeners = {};
  return {
    addEventListener(name, fn) {
      (listeners[name] ||= []).push(fn);
    },
    dispatch(name, event) {
      (listeners[name] || []).forEach((fn) => fn(event));
    },
  };
}

test('cancel control literals are real UTF-8 Cyrillic (not question marks)', () => {
  const src = fs.readFileSync(require.resolve('../../src/js/ui/parsers/capture-bridge.js'), 'utf8');
  assert.ok(src.includes("text === 'Отмена'"));
  assert.ok(src.includes("text === 'Отменить'"));
  assert.ok(!src.includes("text === '??????'"));
  // byte-level: 'Отмена' starts with Cyrillic О (U+041E) = D0 9E in UTF-8
  const buf = fs.readFileSync(require.resolve('../../src/js/ui/parsers/capture-bridge.js'));
  const needle = Buffer.from("text === 'Отмена'", 'utf8');
  assert.ok(buf.indexOf(needle) !== -1);
  assert.equal(needle[10], 0xd0);
  assert.equal(needle[11], 0x9e);
});

test('reservations: footer Отмена click releases tab reservations (other tab can apply)', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-cancel-1', ts: now });
  const modalA = makeModalEl();

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
    elements: { 'modal-create': modalA },
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.addDetailRow = () => ({ dataset: {} });
  envA.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(
    JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}')['cap-cancel-1'].tab,
    'tab-a',
  );

  // Click real footer cancel button (no .btn-close class)
  const cancelBtn = makeClickableButton({ className: 'btn', textContent: 'Отмена' });
  modalA.dispatch('click', { target: cancelBtn });

  const reservations = JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-cancel-1'], undefined);

  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (d) => {
    addedB.push(d);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 1);
});

test('reservations: .btn-close click (including SVG child target) releases tab reservations', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-close-1', ts: now });
  const modalA = makeModalEl();

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
    elements: { 'modal-create': modalA },
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.addDetailRow = () => ({ dataset: {} });
  envA.sandbox.applyCaptureQueueToCreateModal();

  // Simulate click on an SVG child inside the close button
  const closeBtn = makeClickableButton({ className: 'btn-close', textContent: '' });
  const svgChild = {
    closest(sel) {
      return closeBtn.closest(sel);
    },
  };
  modalA.dispatch('click', { target: svgChild });

  const reservations = JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-close-1'], undefined);

  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (d) => {
    addedB.push(d);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 1);
});

test('reservations: non-cancel click inside modal does NOT release reservations', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-nocancel-1', ts: now });
  const modalA = makeModalEl();

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
    elements: { 'modal-create': modalA },
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.addDetailRow = () => ({ dataset: {} });
  envA.sandbox.applyCaptureQueueToCreateModal();

  const saveBtn = makeClickableButton({ className: 'btn btn-primary', textContent: 'Сохранить' });
  modalA.dispatch('click', { target: saveBtn });

  const reservations = JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-nocancel-1'].tab, 'tab-a');

  // B still blocked
  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (d) => {
    addedB.push(d);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 0);
});

test('reservations: beforeunload releases tab reservations (other tab can apply)', () => {
  const now = 1_700_000_000_000;
  const sharedStore = new Map();
  const cap = validCapture({ id: 'cap-unload-1', ts: now });

  const envA = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    visibilityState: 'hidden',
  });
  envA.sandbox.Date.now = () => now;
  envA.sandbox.saveAppCaptureQueue([cap]);
  envA.sandbox.resetCaptureApplyState();
  envA.sandbox.addDetailRow = () => ({ dataset: {} });
  envA.sandbox.applyCaptureQueueToCreateModal();
  assert.ok(JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}')['cap-unload-1']);

  envA.dispatchWindow('beforeunload');

  const reservations = JSON.parse(sharedStore.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-unload-1'], undefined);

  const envB = loadBridge({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
    visibilityState: 'hidden',
  });
  envB.sandbox.Date.now = () => now;
  const addedB = [];
  envB.sandbox.addDetailRow = (d) => {
    addedB.push(d);
    return { dataset: {} };
  };
  envB.sandbox.resetCaptureApplyState();
  envB.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addedB.length, 1);
});

test('clearCaptureIds removes only submitted ids even if DOM rows are gone', () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.app.captures.v1': JSON.stringify([
        validCapture({ id: 'cap-a', ts: now - 100 }),
        validCapture({ id: 'cap-b', ts: now - 200 }),
        validCapture({ id: 'cap-c', ts: now - 300 }),
      ]),
      'zakupki.capture.reservations.v1': JSON.stringify({
        'cap-a': { tab: 'tab-1', at: now },
        'cap-b': { tab: 'tab-1', at: now },
        'cap-c': { tab: 'tab-1', at: now },
      }),
    },
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-1' },
  });
  env.sandbox.Date.now = () => now;

  const removed = env.sandbox.clearCaptureIds(['cap-a', 'cap-c']);
  assert.equal(removed, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id))), [
    'cap-b',
  ]);
  const reservations = JSON.parse(env.store.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-a'], undefined);
  assert.equal(reservations['cap-c'], undefined);
  assert.equal(reservations['cap-b'].tab, 'tab-1');
});

test('clearCaptureIds save failure keeps queue and shows error', () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.app.captures.v1': JSON.stringify([validCapture({ id: 'cap-a', ts: now })]),
    },
  });
  env.sandbox.Date.now = () => now;
  env.sandbox.localStorage.setItem = () => {
    throw new Error('Quota exceeded');
  };
  // also patch window/localStorage reference used by _safeSetStorage
  env.localStorage.setItem = () => {
    throw new Error('Quota exceeded');
  };

  const removed = env.sandbox.clearCaptureIds(['cap-a']);
  assert.equal(removed, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id))), [
    'cap-a',
  ]);
  assert.ok(
    env.toasts.some(
      (t) => t.type === 'error' && /Не удалось очистить очередь захватов/.test(t.msg),
    ),
  );
});

test('clearAllCaptures empties queue and releases this tab reservations', () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.app.captures.v1': JSON.stringify([
        validCapture({ id: 'cap-a', ts: now - 100 }),
        validCapture({ id: 'cap-b', ts: now - 200 }),
      ]),
      'zakupki.capture.reservations.v1': JSON.stringify({
        'cap-a': { tab: 'tab-1', at: now },
        'cap-b': { tab: 'tab-2', at: now },
      }),
    },
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-1' },
  });
  env.sandbox.Date.now = () => now;

  const ok = env.sandbox.clearAllCaptures();
  assert.equal(ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue())), []);
  const reservations = JSON.parse(env.store.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-a'], undefined);
  // other tab reservation should remain pruned/kept (not this tab's) - clearAll clears queue and this tab's reservations
  assert.equal(reservations['cap-b'].tab, 'tab-2');
  assert.ok(env.toasts.some((t) => t.type === 'success' && /Очередь захватов очищена/.test(t.msg)));
});

test('handleClearClick: confirm unavailable aborts (does not clear)', () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.app.captures.v1': JSON.stringify([validCapture({ id: 'cap-a', ts: now })]),
    },
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-1' },
  });
  env.sandbox.Date.now = () => now;
  delete env.sandbox.confirm;
  delete env.sandbox.window.confirm;

  const result = env.sandbox.handleClearClick();
  assert.equal(result, false);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id))), [
    'cap-a',
  ]);
  assert.equal(
    env.toasts.some((t) => /Очередь захватов очищена/.test(t.msg)),
    false,
  );
});

test('handleClearClick: confirm cancel aborts, confirm accept clears and resets applied map', () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.app.captures.v1': JSON.stringify([validCapture({ id: 'cap-a', ts: now })]),
    },
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-1' },
  });
  env.sandbox.Date.now = () => now;

  // simulate applied state
  env.sandbox.resetCaptureApplyState();
  env.sandbox.setCaptureApplyMode('create');
  const added = [];
  env.sandbox.addDetailRow = (d) => {
    added.push(d);
    return { dataset: {} };
  };
  env.sandbox.applyCaptureQueueToCreateModal();
  assert.equal(added.length, 1);

  // cancel
  env.sandbox.confirm = () => false;
  env.sandbox.window.confirm = env.sandbox.confirm;
  const canceled = env.sandbox.handleClearClick();
  assert.equal(canceled, false);
  // Hybrid: after apply capture is in applied buffer (queue empty). Cancel must not lose it.
  const qAfterCancel = JSON.parse(
    JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id)),
  );
  const bufAfterCancel = JSON.parse(env.store.get('zakupki.app.captures.applied.v1') || '[]').map(
    (x) => x.id,
  );
  assert.deepEqual(qAfterCancel, []);
  assert.deepEqual(bufAfterCancel, ['cap-a']);

  // accept (clears queue + reservations + applied map)
  let confirmCalls = 0;
  env.sandbox.confirm = () => {
    confirmCalls += 1;
    return true;
  };
  env.sandbox.window.confirm = env.sandbox.confirm;
  const accepted = env.sandbox.handleClearClick();
  assert.equal(accepted, true);
  assert.equal(confirmCalls, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue())), []);
  const reservations = JSON.parse(env.store.get('zakupki.capture.reservations.v1') || '{}');
  assert.equal(reservations['cap-a'], undefined);

  // applied-map reset proof: same capture id re-queued should apply without resetCaptureApplyState()
  env.sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: now })]);
  env.sandbox.setCaptureApplyMode('create');
  const appliedCount = env.sandbox.applyPendingCaptureOnButton();
  assert.equal(appliedCount, 1);
  assert.equal(added.length, 2);
});

test('handleRefreshClick: in-flight shows already updating and returns without second pull', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  let resolvePull;
  const pullPromise = new Promise((resolve) => {
    resolvePull = resolve;
  });
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts: JSON.parse(JSON.stringify(opts || {})) });
      if (String(url).endsWith('/relay/pull')) return pullPromise;
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  env.sandbox.Date.now = () => now;
  const btn = env.elements['capture-bridge-refresh'];
  btn.disabled = false;

  const p1 = env.sandbox.handleRefreshClick();
  await flush();
  assert.equal(btn.disabled, true);
  const p2 = env.sandbox.handleRefreshClick();
  assert.equal(fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull')).length, 1);
  assert.match(env.elements['capture-bridge-status'].textContent, /Синхронизация уже выполняется/);

  resolvePull({ ok: true, json: async () => ({ captures: [] }) });
  await Promise.all([p1, p2, flush()]);
  assert.equal(btn.disabled, false);
});

test('handleRefreshClick: success shows new count toast (0) and ok status', async () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull'))
        return { ok: true, json: async () => ({ captures: [] }) };
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  env.sandbox.Date.now = () => now;
  const btn = env.elements['capture-bridge-refresh'];
  btn.disabled = false;

  const result = await env.sandbox.handleRefreshClick();
  assert.ok(Array.isArray(result));
  assert.equal(result.newCount, 0);
  assert.ok(env.toasts.some((t) => t.type === 'success' && t.msg === 'Новых захватов: 0'));
  assert.equal(env.elements['capture-bridge'].getAttribute('data-state'), 'ok');
  assert.equal(btn.disabled, false);
});

test('handleRefreshClick: queue non-empty but 0 new captures toasts 0 (not total)', async () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: {
      'zakupki.relay.code.v1': 'ABCD2345',
      'zakupki.app.captures.v1': JSON.stringify([
        validCapture({ id: 'cap-old-1', ts: now - 1000 }),
        validCapture({ id: 'cap-old-2', ts: now - 2000 }),
      ]),
    },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({
            captures: [validCapture({ id: 'cap-old-1', ts: now - 1000 })],
          }),
        };
      }
      if (String(url).endsWith('/relay/ack')) return { ok: true, json: async () => ({ ok: true }) };
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;
  const btn = env.elements['capture-bridge-refresh'];
  btn.disabled = false;

  const result = await env.sandbox.handleRefreshClick();
  assert.ok(Array.isArray(result));
  assert.equal(result.newCount, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sandbox.getAppCaptureQueue().map((x) => x.id))), [
    'cap-old-1',
    'cap-old-2',
  ]);
  assert.ok(env.toasts.some((t) => t.type === 'success' && t.msg === 'Новых захватов: 0'));
  assert.equal(
    env.toasts.some((t) => t.type === 'success' && t.msg === 'Новых захватов: 2'),
    false,
  );
  assert.equal(env.elements['capture-bridge'].getAttribute('data-state'), 'ok');
  assert.equal(btn.disabled, false);
});

test('handleRefreshClick: success shows new count toast (N) and ok status', async () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({
            captures: [
              validCapture({ id: 'cap-1', ts: now }),
              validCapture({ id: 'cap-2', ts: now - 1 }),
            ],
          }),
        };
      }
      if (String(url).endsWith('/relay/ack')) return { ok: true, json: async () => ({ ok: true }) };
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;
  const btn = env.elements['capture-bridge-refresh'];
  btn.disabled = false;

  const result = await env.sandbox.handleRefreshClick();
  assert.ok(Array.isArray(result));
  assert.equal(result.newCount, 2);
  assert.ok(env.toasts.some((t) => t.type === 'success' && t.msg === 'Новых захватов: 2'));
  assert.equal(env.elements['capture-bridge'].getAttribute('data-state'), 'ok');
  assert.equal(btn.disabled, false);
});

test('handleRefreshClick: failure shows error toast and error status and reenables button', async () => {
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull'))
        return { ok: false, status: 500, json: async () => ({}) };
      return { ok: false, json: async () => ({}) };
    },
  });
  const btn = env.elements['capture-bridge-refresh'];
  btn.disabled = false;

  const result = await env.sandbox.handleRefreshClick();
  assert.equal(result, null);
  assert.ok(env.toasts.some((t) => t.type === 'error' && t.msg === 'Ошибка синхронизации'));
  assert.equal(env.elements['capture-bridge'].getAttribute('data-state'), 'error');
  assert.equal(btn.disabled, false);
});

test('open-collector link falls back to /extension without a valid code and shows exact code in href when present', () => {
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    elements: {
      'capture-bridge-open-collector': Object.assign(makeEl(), { href: '#' }),
    },
  });
  const link = env.elements['capture-bridge-open-collector'];
  assert.equal(
    link.href,
    'https://zakupki-proxy.artemgvardin1.workers.dev/extension?code=ABCD2345',
  );

  const env2 = loadBridge({
    visibilityState: 'hidden',
    crypto: {
      getRandomValues() {
        throw new Error('no crypto');
      },
    },
    storage: {},
    elements: {
      'capture-bridge-open-collector': Object.assign(makeEl(), { href: '#' }),
    },
  });
  const link2 = env2.elements['capture-bridge-open-collector'];
  assert.equal(link2.href, 'https://zakupki-proxy.artemgvardin1.workers.dev/extension');
});

test('pullRelayCaptures falls back to pages.dev when workers.dev fails', async () => {
  const now = 1_700_000_000_000;
  const seen = [];
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      seen.push(String(url));
      if (String(url).startsWith('https://zakupki-proxy.artemgvardin1.workers.dev')) {
        throw new Error('network timeout');
      }
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ captures: [validCapture({ id: 'cap-fb1', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;
  const saved = await env.sandbox.pullRelayCaptures();
  assert.equal(saved.length, 1);
  assert.ok(
    seen.some((u) => u.startsWith('https://zakupki-proxy.artemgvardin1.workers.dev/relay/pull')),
  );
  assert.ok(seen.some((u) => u.startsWith('https://zakupki-proxy.pages.dev/relay/pull')));
  assert.equal(env.store.get('zakupki.worker.active_origin.v1'), 'https://zakupki-proxy.pages.dev');
});

test('status element stays hidden and refresh/clear icon titles reflect sync and queue counts', async () => {
  const now = 1_700_000_000_000;
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    fetch: async (url) => {
      if (String(url).endsWith('/relay/pull')) {
        return {
          ok: true,
          json: async () => ({ captures: [validCapture({ id: 'cap-t1', ts: now })] }),
        };
      }
      if (String(url).endsWith('/relay/ack')) return { ok: true, json: async () => ({ ok: true }) };
      return { ok: false, json: async () => ({}) };
    },
  });
  env.sandbox.Date.now = () => now;
  await env.sandbox.pullRelayCaptures();

  const status = env.elements['capture-bridge-status'];
  const refresh = env.elements['capture-bridge-refresh'];
  const clear = env.elements['capture-bridge-clear'];
  assert.equal(status.hidden, true);
  assert.match(
    status.textContent,
    /\u0421\u0438\u043d\u0445\u0440\u043e\u043d\u0438\u0437\u0430\u0446\u0438\u044f: \u043e\u043a/,
  );
  assert.match(status.textContent, /\u0432 \u043e\u0447\u0435\u0440\u0435\u0434\u0438: 1/);
  assert.match(
    refresh.title,
    /\u041e\u0431\u043d\u043e\u0432\u0438\u0442\u044c \u0437\u0430\u0445\u0432\u0430\u0442\u044b/,
  );
  assert.match(
    refresh.title,
    /\u0421\u0438\u043d\u0445\u0440\u043e\u043d\u0438\u0437\u0430\u0446\u0438\u044f: \u043e\u043a/,
  );
  assert.match(
    clear.title,
    /\u041e\u0447\u0438\u0441\u0442\u0438\u0442\u044c \u043e\u0447\u0435\u0440\u0435\u0434\u044c \u0437\u0430\u0445\u0432\u0430\u0442\u043e\u0432/,
  );
  assert.match(clear.title, /\u0432 \u043e\u0447\u0435\u0440\u0435\u0434\u0438: 1/);
});

function makeClickableEl(initial = {}) {
  const el = makeEl(initial);
  const handlers = {};
  el._handlers = handlers;
  el.addEventListener = (name, fn) => {
    (handlers[name] ||= []).push(fn);
  };
  el.trigger = (name, event = {}) => {
    (handlers[name] || []).forEach((fn) => fn(event));
  };
  return el;
}

test('clicking open-collector opens embedded install modal when __ZAKUPKI_EXT_BUNDLE is present', () => {
  const opened = [];
  const collector = Object.assign(makeClickableEl(), { href: '#' });
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    extBundle: {
      version: '0.1.2',
      zipBase64: 'UEsDBBQAAAA=',
      files: [{ path: 'manifest.json', content: '{}' }],
    },
    openModal: (id) => opened.push(id),
    elements: {
      'capture-bridge-open-collector': collector,
      'modal-ext-install': makeClickableEl(),
      'ext-install-code': makeEl(),
      'ext-install-version': makeEl(),
      'ext-install-download-folder': makeClickableEl(),
      'ext-install-download': makeClickableEl(),
      'ext-install-copy-code': makeClickableEl(),
      'ext-install-chrome-link': makeClickableEl(),
      'ext-install-online-link': Object.assign(makeEl(), { href: '#' }),
      'ext-install-status': makeEl(),
    },
  });

  let prevented = false;
  collector.trigger('click', {
    preventDefault() {
      prevented = true;
    },
  });

  assert.equal(prevented, true);
  assert.deepEqual(opened, ['modal-ext-install']);
  assert.equal(env.elements['ext-install-code'].textContent, 'ABCD2345');
  assert.equal(env.elements['ext-install-version'].textContent, 'v0.1.2');
  assert.equal(env.elements['ext-install-download-folder'].disabled, false);
  assert.equal(env.elements['ext-install-download'].disabled, false);
  assert.equal(
    env.elements['ext-install-online-link'].href,
    'https://zakupki-proxy.artemgvardin1.workers.dev/extension?code=ABCD2345',
  );
});

test('downloadEmbeddedExtensionToFolder creates zakupki-capture folder and writes safe files', async () => {
  const writtenFiles = new Map();
  function makeDirHandle(prefix, name) {
    return {
      name,
      async getDirectoryHandle(sub) {
        return makeDirHandle(prefix ? `${prefix}/${sub}` : sub, sub);
      },
      async getFileHandle(file) {
        let buf = '';
        return {
          async createWritable() {
            return {
              async write(content) {
                buf += content;
              },
              async close() {
                writtenFiles.set(`${prefix}/${file}`, buf);
              },
              async abort() {},
            };
          },
        };
      },
    };
  }

  const env = loadBridge({
    visibilityState: 'hidden',
    extBundle: {
      version: '0.1.2',
      zipBase64: 'UEsDBBQAAAA=',
      files: [
        { path: 'manifest.json', content: '{"name":"Zakupki"}' },
        { path: 'sub/lib.js', content: 'console.log(1);' },
        { path: '../evil.js', content: 'nope' },
      ],
    },
    showDirectoryPicker: async () => makeDirHandle('', 'Downloads'),
    elements: {
      'ext-install-status': makeEl(),
    },
  });

  const res = await env.sandbox.downloadEmbeddedExtensionToFolder();
  assert.equal(res.ok, true);
  assert.equal(res.written, 2);
  assert.equal(res.folder, 'zakupki-capture');
  assert.equal(writtenFiles.get('zakupki-capture/manifest.json'), '{"name":"Zakupki"}');
  assert.equal(writtenFiles.get('zakupki-capture/sub/lib.js'), 'console.log(1);');
  assert.equal(writtenFiles.has('../evil.js'), false);
});

test('downloadEmbeddedExtensionToFolder reports SecurityError and missing showDirectoryPicker cleanly', async () => {
  const envNoPicker = loadBridge({
    visibilityState: 'hidden',
    extBundle: {
      version: '0.1.2',
      files: [{ path: 'manifest.json', content: '{}' }],
    },
    elements: { 'ext-install-status': makeEl() },
  });
  const res1 = await envNoPicker.sandbox.downloadEmbeddedExtensionToFolder();
  assert.equal(res1.ok, false);
  assert.equal(res1.reason, 'no_picker');
  assert.match(envNoPicker.elements['ext-install-status'].textContent, /Скачать ZIP/);

  const envSec = loadBridge({
    visibilityState: 'hidden',
    extBundle: {
      version: '0.1.2',
      files: [{ path: 'manifest.json', content: '{}' }],
    },
    showDirectoryPicker: async () => {
      const err = new Error('Cross origin sub frames');
      err.name = 'SecurityError';
      throw err;
    },
    elements: { 'ext-install-status': makeEl() },
  });
  const res2 = await envSec.sandbox.downloadEmbeddedExtensionToFolder();
  assert.equal(res2.ok, false);
  assert.equal(res2.reason, 'security_error');
  assert.match(envSec.elements['ext-install-status'].textContent, /Скачать ZIP/);
});

test('downloadEmbeddedExtensionZip decodes base64 ZIP bytes starting with PK\\x03\\x04', () => {
  // Valid minimal local file header bytes: PK\x03\x04 + zeros
  const sampleBase64 = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]).toString('base64');
  const env = loadBridge({
    visibilityState: 'hidden',
    extBundle: { version: '0.1.2', zipBase64: sampleBase64 },
    elements: {
      'ext-install-status': makeEl(),
    },
  });

  const res = env.sandbox.downloadEmbeddedExtensionZip();
  assert.equal(res.ok, true);
  assert.equal(res.version, '0.1.2');
  assert.equal(res.size, 6);
  assert.deepEqual(Array.from(res.bytes.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04]);

  const anchor = (env.document._createdElements || []).find((el) => el.tagName === 'A');
  assert.ok(anchor);
  assert.equal(anchor.download, 'zakupki-capture-extension.zip');
});

test('clicking open-collector does not prevent default navigation when __ZAKUPKI_EXT_BUNDLE is absent', () => {
  const collector = Object.assign(makeClickableEl(), { href: '#' });
  loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    elements: {
      'capture-bridge-open-collector': collector,
    },
  });

  let prevented = false;
  collector.trigger('click', {
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, false);
});
