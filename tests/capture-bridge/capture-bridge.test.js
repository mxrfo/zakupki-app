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
  const store = new Map(Object.entries(overrides.storage || {}));
  const toasts = [];
  const listeners = { window: {}, document: {} };
  const fetchCalls = [];
  const timers = [];
  let timerSeq = 0;
  const elements = Object.assign(
    {
      'capture-bridge-status': makeEl(),
      'capture-bridge-apply': makeEl({ hidden: true }),
      'capture-bridge-code': makeEl(),
      'capture-bridge-copy': makeEl(),
      'capture-bridge-refresh': makeEl(),
      'capture-bridge': makeEl(),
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
    visibilityState: overrides.visibilityState || 'visible',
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
    navigator: {
      clipboard: overrides.clipboard || null,
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    URL,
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
    toasts,
    elements,
    fetchCalls,
    timers,
    listeners,
    localStorage,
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

test('apply button count/hidden state; copy failure fallback', async () => {
  const now = 1_700_000_000_000;
  const { sandbox, elements, toasts } = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
  });
  sandbox.Date.now = () => now;
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: now })]);
  sandbox.updateCaptureBridgeStatus();
  assert.equal(elements['capture-bridge-apply'].hidden, false);
  assert.match(elements['capture-bridge-apply'].textContent, /Применить захват \(1\)/);

  // mark applied by using apply mode internals via applyCaptureQueueToCreateModal flow
  sandbox.resetCaptureApplyState();
  sandbox.setCaptureApplyMode('edit');
  sandbox.updateCaptureBridgeStatus();
  assert.equal(elements['capture-bridge-apply'].hidden, true);

  // copy failure fallback
  const env2 = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    clipboard: {
      writeText: async () => {
        throw new Error('denied');
      },
    },
  });
  const result = await env2.sandbox.copyRelayCode();
  assert.equal(result, false);
  assert.ok(env2.toasts.some((t) => t.type === 'error' && /вручн/i.test(t.msg)));
  // selection/focus fallback attempted
  assert.equal(env2.elements['capture-bridge-code'].focusCalls >= 1, true);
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
  assert.equal(env.elements['capture-bridge-code'].textContent, code1);

  // no saved code in storage
  assert.equal(env.store.has('zakupki.relay.code.v1'), false);

  // toast once (honest error, no spam)
  const persistErrors = env.toasts.filter(
    (t) => t.type === 'error' && /сохранить код синхронизации/i.test(t.msg),
  );
  assert.equal(persistErrors.length, 1);

  // pull body uses same stable code
  const pulls = fetchCalls.filter((c) => String(c.url).endsWith('/relay/pull'));
  assert.ok(pulls.length >= 2);
  for (const pull of pulls) {
    assert.deepEqual(JSON.parse(pull.opts.body), { code: code1 });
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

test('ack request has POST/json headers/body and clipboard success path works', async () => {
  const now = 1_700_000_000_000;
  const fetchCalls = [];
  const env = loadBridge({
    visibilityState: 'hidden',
    storage: { 'zakupki.relay.code.v1': 'ABCD2345' },
    clipboard: { writeText: async () => undefined },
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

  const copied = await env.sandbox.copyRelayCode();
  assert.equal(copied, true);
  assert.ok(env.toasts.some((t) => t.type === 'success' && /Код скопирован/i.test(t.msg)));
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
        return { ok: true, json: async () => ({ captures: [validCapture({ id: 'cap-w', ts: now })] }) };
      if (String(url).endsWith('/relay/ack')) return { ok: false, status: 500, json: async () => ({}) };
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
      if (String(url).endsWith('/relay/pull')) return { ok: true, json: async () => ({ captures: [] }) };
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  await okEnv.sandbox.pullRelayCaptures();
  assert.equal(okEnv.elements['capture-bridge'].getAttribute('data-state'), 'ok');
});
