import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

import worker from '../src/worker.js';
import { CAPTURE_STORAGE_KEY } from '../src/capture-queue.mjs';

const RELAY_CODE_KEY = 'zakupki.relay.code.v1';
const BASE_STATUS = 'Готово. Скопируй данные и вставь их в приложении.';

function tick() {
  return new Promise((r) => setTimeout(r, 0));
}

async function loadCollector({
  captureMode = false,
  search = null,
  hash = '',
  storedCode = null,
  queue = null,
  fetchImpl = null,
  localStorageImpl = null,
} = {}) {
  const res = await worker.fetch(new Request('https://example.test/collector'), {}, {});
  assert.equal(res.status, 200);
  const html = await res.text();
  const m = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(m, 'collector script should exist');
  const script = m[1];

  const store = new Map();
  if (queue !== null) store.set(CAPTURE_STORAGE_KEY, JSON.stringify(queue));
  if (storedCode !== null) store.set(RELAY_CODE_KEY, storedCode);
  const baseLocalStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
  };
  const localStorage = localStorageImpl ? localStorageImpl(baseLocalStorage, store) : baseLocalStorage;

  const elements = {
    'bookmarklet': { href: '', onclick: null },
    'add-bookmarklet': { _listeners: {}, addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }, click() { return Promise.all((this._listeners.click || []).map((fn) => fn({}))); } },
    'bookmarklet-status': { textContent: '' },
    'bookmarklet-url': { value: '', hidden: true, focus() {}, select() {} },
    'setup': { hidden: false },
    'capture': { hidden: true },
    'status': { textContent: '' },
    'fields': { innerHTML: '', children: [], appendChild(el) { this.children.push(el); } },
    'json': { value: '', hidden: true, select() {} },
    'copy': { hidden: true, textContent: 'Copy', _listeners: {}, addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); } },
    'relay-code': { value: '' },
    'relay-code-save': { _listeners: {}, addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }, click() { return Promise.all((this._listeners.click || []).map((fn) => fn({}))); } },
    'relay-code-status': { textContent: '' },
  };
  const document = {
    getElementById(id) { return elements[id] || null; },
    createElement() { return { textContent: '' }; },
    execCommand() { return false; },
  };

  const handlers = {};
  const openerMessages = [];
  const opener = { postMessage(msg) { openerMessages.push(msg); } };
  const fetchCalls = [];
  const fetchFn = fetchImpl || (async () => { throw new Error('unexpected fetch'); });
  const wrappedFetch = async (url, opts) => { fetchCalls.push({ url, opts }); return await fetchFn(url, opts); };

  const resolvedSearch = search !== null ? search : (captureMode ? '?capture=1' : '');
  const window = {
    opener: captureMode ? opener : null,
    location: { search: resolvedSearch, hash: hash || '', origin: 'https://example.test', href: 'https://example.test/collector' + resolvedSearch + (hash || '') },
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    removeEventListener(type, fn) { handlers[type] = (handlers[type] || []).filter((f) => f !== fn); },
    crypto: { randomUUID() { return 'uuid-fixed'; }, getRandomValues(arr) { for (let i = 0; i < arr.length; i++) arr[i] = i; return arr; } },
  };

  const context = {
    window,
    document,
    localStorage,
    location: window.location,
    URL,
    URLSearchParams,
    fetch: wrappedFetch,
    JSON,
    Date,
    console,
    Object,
    Array,
    Number,
    String,
    Math,
    setTimeout,
    clearTimeout,
    Promise,
    navigator: {},
    crypto: window.crypto,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(script, context);

  function dispatchMessage(data, source = opener) {
    for (const fn of (handlers.message || [])) fn({ source, data });
  }

  return { html, elements, store, openerMessages, fetchCalls, handlers, dispatchMessage, localStorage, window };
}

test('collector page contains relay code UI, storage key, /relay/push and preserves existing markers', async () => {
  const res = await worker.fetch(new Request('https://example.test/collector'), {}, {});
  assert.equal(res.status, 200);
  const html = await res.text();

  // New relay UI
  assert.match(html, /id="relay-code"/);
  assert.match(html, /id="relay-code-save"/);
  assert.match(html, /id="relay-code-status"/);
  assert.match(html, /zakupki\.relay\.code\.v1/);
  assert.match(html, /\/relay\/push/);
  assert.match(html, /maxlength="8"/);

  // Preserved markers
  assert.match(html, /id="bookmarklet"/);
  assert.match(html, /id="add-bookmarklet"/);
  assert.match(html, /id="copy"/);
  assert.match(html, /id="json"/);
  assert.match(html, /id="status"/);
  assert.match(html, /zakupki\.captures\.v1/);
  assert.match(html, /get-html/);
  assert.match(html, /scrolling/);
  assert.match(html, /auto-scroll|tick\(\)/);

  // Preserved route markers in worker source
  const workerSrc = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
  for (const route of ["/bridge", "/parse", "/ai", "/models", "/ping"]) {
    assert.ok(workerSrc.includes(`pathname === '${route}'`), route);
  }
});

test('load prefills saved code and shows saved status', async () => {
  const env = await loadCollector({ storedCode: 'K7MN2PQ4' });
  assert.equal(env.elements['relay-code'].value, 'K7MN2PQ4');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код приложения сохранён');
});

test('invalid stored code is not treated as saved', async () => {
  const env = await loadCollector({ storedCode: 'bad' });
  assert.equal(env.elements['relay-code'].value, '');
  assert.equal(env.elements['relay-code-status'].textContent, '');
});

test('save valid code stores uppercase and shows exact saved status', async () => {
  const env = await loadCollector();
  env.elements['relay-code'].value = 'ab2cde34';
  await env.elements['relay-code-save'].click();
  await tick();
  assert.equal(env.store.get(RELAY_CODE_KEY), 'AB2CDE34');
  assert.equal(env.elements['relay-code'].value, 'AB2CDE34');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код сохранён');
});

test('save trims surrounding spaces', async () => {
  const env = await loadCollector();
  env.elements['relay-code'].value = '  ab2cde34  ';
  await env.elements['relay-code-save'].click();
  await tick();
  assert.equal(env.store.get(RELAY_CODE_KEY), 'AB2CDE34');
  assert.equal(env.elements['relay-code'].value, 'AB2CDE34');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код сохранён');
});

test('invalid code is not stored and shows exact error', async () => {
  const env = await loadCollector({ storedCode: 'K7MN2PQ4' });
  env.elements['relay-code'].value = 'abc';
  await env.elements['relay-code-save'].click();
  await tick();
  assert.equal(env.store.get(RELAY_CODE_KEY), 'K7MN2PQ4');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код из 8 символов (латиница/цифры)');
});

test('save shows honest error when storage throws and does not claim saved', async () => {
  const env = await loadCollector({
    storedCode: 'K7MN2PQ4',
    localStorageImpl: (base) => ({
      getItem: base.getItem,
      removeItem: base.removeItem,
      setItem(key, value) {
        if (key === RELAY_CODE_KEY) throw new Error('quota');
        return base.setItem(key, value);
      },
    }),
  });
  env.elements['relay-code'].value = 'AB2CDE34';
  await env.elements['relay-code-save'].click();
  await tick();
  assert.equal(env.store.get(RELAY_CODE_KEY), 'K7MN2PQ4');
  assert.equal(env.elements['relay-code-status'].textContent, 'Не удалось сохранить код');
});

test('capture with code posts exact shape and appends success on ok:true', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: 'K7MN2PQ4',
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, queued: 1 }) }),
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>Test Product</title></head><body></body></html>', url: 'https://example.com/p/1' });
  await tick();
  await tick();

  const relayCalls = env.fetchCalls.filter((c) => String(c.url).includes('/relay/push'));
  assert.equal(relayCalls.length, 1);
  assert.equal(relayCalls[0].url, 'https://example.test/relay/push');
  assert.equal(relayCalls[0].opts.method, 'POST');
  assert.equal(relayCalls[0].opts.headers['Content-Type'], 'application/json');
  const body = JSON.parse(relayCalls[0].opts.body);
  assert.deepEqual(Object.keys(body).sort(), ['capture', 'code']);
  assert.equal(body.code, 'K7MN2PQ4');

  const queue = JSON.parse(env.store.get(CAPTURE_STORAGE_KEY));
  assert.equal(queue.length, 1);
  assert.deepEqual(body.capture, queue[0]);
  assert.equal(body.capture.sourceUrl, 'https://example.com/p/1');
  assert.equal(body.capture.product.name, 'Test Product');
  assert.equal(env.elements['status'].textContent, BASE_STATUS + ' Сохранено в очереди приложения' + ' Отправлено в приложение.');
  assert.equal(env.elements['json'].hidden, false);
  assert.equal(env.elements['copy'].hidden, false);
});

test('HTTP-ok with body ok!==true appends exact failure', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: 'K7MN2PQ4',
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: false }) }),
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>T</title></head><body></body></html>', url: 'https://example.com/x' });
  await tick();
  await tick();
  assert.equal(env.elements['status'].textContent, BASE_STATUS + ' Сохранено в очереди приложения' + ' Не удалось отправить в приложение.');
  assert.equal(env.elements['json'].hidden, false);
});

test('non-ok response appends exact failure', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: 'K7MN2PQ4',
    fetchImpl: async () => ({ ok: false, json: async () => ({ error: 'Invalid code' }) }),
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>T</title></head><body></body></html>', url: 'https://example.com/x' });
  await tick();
  await tick();
  assert.equal(env.elements['status'].textContent, BASE_STATUS + ' Сохранено в очереди приложения' + ' Не удалось отправить в приложение.');
});

test('HTTP-ok with invalid JSON appends exact server unavailable', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: 'K7MN2PQ4',
    fetchImpl: async () => ({ ok: true, json: async () => { throw new Error('bad json'); } }),
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>T</title></head><body></body></html>', url: 'https://example.com/x' });
  await tick();
  await tick();
  assert.equal(env.elements['status'].textContent, BASE_STATUS + ' Сохранено в очереди приложения' + ' Сервер недоступен');
});

test('fetch throws appends exact server unavailable', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: 'K7MN2PQ4',
    fetchImpl: async () => { throw new Error('network down'); },
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>T</title></head><body></body></html>', url: 'https://example.com/x' });
  await tick();
  await tick();
  assert.equal(env.elements['status'].textContent, BASE_STATUS + ' Сохранено в очереди приложения' + ' Сервер недоступен');
  assert.equal(env.elements['json'].hidden, false);
});

test('no code appends exact hint and does not call fetch', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: null,
    fetchImpl: async () => { throw new Error('should not be called'); },
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>T</title></head><body></body></html>', url: 'https://example.com/x' });
  await tick();
  await tick();
  assert.equal(env.fetchCalls.length, 0);
  assert.equal(env.elements['status'].textContent, BASE_STATUS + ' Сохранено в очереди приложения' + ' Код приложения не задан');
  assert.equal(env.elements['json'].hidden, false);
  const raw = env.store.get(CAPTURE_STORAGE_KEY);
  assert.ok(raw);
  const queue = JSON.parse(raw);
  assert.equal(queue.length, 1);
});

test('enqueue storage failure does not push or claim saved queue', async () => {
  const env = await loadCollector({
    captureMode: true,
    storedCode: 'K7MN2PQ4',
    localStorageImpl: (base) => ({
      getItem: base.getItem,
      removeItem: base.removeItem,
      setItem(key, value) {
        if (key === CAPTURE_STORAGE_KEY) throw new Error('quota');
        return base.setItem(key, value);
      },
    }),
    fetchImpl: async () => { throw new Error('should not be called'); },
  });
  env.dispatchMessage({ type: 'html', html: '<html><head><title>T</title></head><body></body></html>', url: 'https://example.com/x' });
  await tick();
  await tick();
  assert.equal(env.fetchCalls.length, 0);
  assert.equal(env.elements['status'].textContent, BASE_STATUS);
  assert.equal(env.elements['json'].hidden, false);
});

test('collector serializes vseinstrumenti marketplace and parseHtml maps it', async () => {
  const env = await loadCollector();
  assert.match(env.html, /vseinstrumenti\\\\.ru/);
  assert.match(env.html, /ВсеИнструменты/);
  const parsed = env.window.__parseHtml('<html><head><title>X</title></head><body></body></html>', 'https://www.vseinstrumenti.ru/product/123');
  assert.equal(parsed.marketplace, 'ВсеИнструменты');
});

test('valid code from URL query is saved, prefilled, and shows link status', async () => {
  const env = await loadCollector({ search: '?code=k7mn2pq4' });
  assert.equal(env.store.get(RELAY_CODE_KEY), 'K7MN2PQ4');
  assert.equal(env.elements['relay-code'].value, 'K7MN2PQ4');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код получен по ссылке');
});

test('valid code from URL hash is accepted', async () => {
  const env = await loadCollector({ hash: '#code=AB2CDE34' });
  assert.equal(env.store.get(RELAY_CODE_KEY), 'AB2CDE34');
  assert.equal(env.elements['relay-code'].value, 'AB2CDE34');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код получен по ссылке');
});

test('invalid code from URL is ignored and stored code is kept', async () => {
  const env = await loadCollector({ search: '?code=bad', storedCode: 'K7MN2PQ4' });
  assert.equal(env.store.get(RELAY_CODE_KEY), 'K7MN2PQ4');
  assert.equal(env.elements['relay-code'].value, 'K7MN2PQ4');
  assert.equal(env.elements['relay-code-status'].textContent, 'Код приложения сохранён');
});

test('invalid code from URL does not overwrite storage when nothing stored', async () => {
  const env = await loadCollector({ search: '?code=DROP_TABLE' });
  assert.equal(env.store.has(RELAY_CODE_KEY), false);
  assert.equal(env.elements['relay-code'].value, '');
  assert.equal(env.elements['relay-code-status'].textContent, '');
});

test('code from URL is trimmed and uppercased before validation', async () => {
  const env = await loadCollector({ search: '?code=%20ab2cde34%20' });
  assert.equal(env.store.get(RELAY_CODE_KEY), 'AB2CDE34');
  assert.equal(env.elements['relay-code'].value, 'AB2CDE34');
});
