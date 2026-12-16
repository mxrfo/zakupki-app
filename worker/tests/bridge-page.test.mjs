import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import worker from '../src/worker.js';
import { CAPTURE_STORAGE_KEY } from '../src/capture-queue.mjs';

async function loadBridge({ hash = '', queue = null, withOpener = true } = {}) {
  const res = await worker.fetch(new Request('https://example.test/bridge'), {}, {});
  assert.equal(res.status, 200);
  const html = await res.text();
  const m = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(m, 'bridge script should exist');
  const script = m[1];

  const store = new Map();
  if (queue !== null) {
    store.set(CAPTURE_STORAGE_KEY, JSON.stringify(queue));
  }
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
  };

  const elements = {
    'bridge-status': { textContent: '' },
    'bridge-count': { textContent: '' },
    'bridge-clear': { textContent: '', _listeners: {}, addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }, click() { for (const fn of (this._listeners.click || [])) fn({}); } },
  };
  const document = {
    getElementById(id) { return elements[id] || null; },
  };

  const handlers = {};
  const openerMessages = [];
  const opener = withOpener ? { postMessage(msg) { openerMessages.push(msg); } } : null;
  const window = {
    opener,
    location: { hash },
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    crypto: { randomUUID() { return 'uuid-1'; } },
  };

  const context = {
    window,
    document,
    localStorage,
    location: window.location,
    URLSearchParams,
    Set,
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
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(script, context);

  function dispatchMessage(data, source = opener) {
    for (const fn of (handlers.message || [])) fn({ source, data });
  }

  return { elements, store, openerMessages, handlers, dispatchMessage, localStorage };
}

test('GET /bridge returns bridge page with required markers and handshake logic', async () => {
  const res = await worker.fetch(new Request('https://example.test/bridge'), {}, {});
  assert.equal(res.status, 200);
  const ct = res.headers.get('content-type') || '';
  assert.match(ct, /text\/html/i);
  assert.match(ct, /charset=utf-8/i);

  const html = await res.text();

  // UI ids
  assert.match(html, /id="bridge-status"/);
  assert.match(html, /id="bridge-count"/);
  assert.match(html, /id="bridge-clear"/);

  // Required texts
  assert.match(html, /Мост захвата/);
  assert.match(html, /Не закрывайте окно/);
  assert.match(html, /Мост активен/);
  assert.match(html, /Нет связи с приложением/);
  assert.match(html, /В очереди:/);
  assert.match(html, /Очистить/);

  // Storage key usage comes from the real constant
  assert.ok(html.includes(CAPTURE_STORAGE_KEY), 'page should embed CAPTURE_STORAGE_KEY');

  // Message protocol
  assert.match(html, /zakupki-bridge-ready/);
  assert.match(html, /zakupki-capture/);
  assert.match(html, /zakupki-ack/);
  assert.match(html, /zakupki-bridge-ping/);

  // Origin/source safety
  assert.match(html, /event\.source\s*===\s*appWindow/);

  // No iframe
  assert.doesNotMatch(html, /<iframe/i);
});

test('GET /bridge is registered next to collector and preserves existing routes', async () => {
  const bridge = await worker.fetch(new Request('https://example.test/bridge'), {}, {});
  assert.equal(bridge.status, 200);

  const collector = await worker.fetch(new Request('https://example.test/collector'), {}, {});
  assert.equal(collector.status, 200);
  const collectorHtml = await collector.text();
  assert.match(collectorHtml, /id="bookmarklet"/);
  assert.match(collectorHtml, /id="copy"/);
  assert.match(collectorHtml, /zakupki\.captures\.v1/);

  const ping = await worker.fetch(new Request('https://example.test/ping'), {}, {});
  assert.equal(ping.status, 200);
  assert.equal(await ping.text(), 'pong');
});

test('rejects opener ack/ping when hash token is empty even if message token is empty', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
  ];
  const env = await loadBridge({ hash: '', queue, withOpener: true });

  // clear initial on-load messages so we only observe post-load behavior
  env.openerMessages.length = 0;
  const beforeStatus = env.elements['bridge-status'].textContent;

  env.dispatchMessage({ type: 'zakupki-ack', token: '', ids: ['cap-1'] });
  const afterAckQueue = JSON.parse(env.store.get(CAPTURE_STORAGE_KEY));
  assert.equal(afterAckQueue.length, 1, 'ack with empty token must not remove captures');
  assert.equal(afterAckQueue[0].id, 'cap-1');

  env.dispatchMessage({ type: 'zakupki-bridge-ping', token: '' });
  const pingReadyMessages = env.openerMessages.filter((m) => m && m.type === 'zakupki-bridge-ready');
  assert.equal(pingReadyMessages.length, 0, 'ping with empty token must not trigger ready reply');
  // status should not be flipped to active by rejected ping (it was set on load; keep it unchanged by rejected message)
  assert.equal(env.elements['bridge-status'].textContent, beforeStatus);
});

test('accepts opener ack/ping when non-empty hash token matches message token', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
    { id: 'cap-2', ts: Date.now() - 1000, sourceUrl: 'https://example.com/p/2', product: { name: 'Item 2' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: true });

  env.openerMessages.length = 0;

  env.dispatchMessage({ type: 'zakupki-ack', token: 'secret123', ids: ['cap-1'] });
  const afterAckQueue = JSON.parse(env.store.get(CAPTURE_STORAGE_KEY));
  assert.deepEqual(afterAckQueue.map((x) => x.id), ['cap-2'], 'matching-token ack must remove acknowledged ids');
  assert.equal(env.elements['bridge-status'].textContent, 'Мост активен');
  assert.equal(env.elements['bridge-count'].textContent, 'В очереди: 1');

  env.dispatchMessage({ type: 'zakupki-bridge-ping', token: 'secret123' });
  const ready = env.openerMessages.filter((m) => m && m.type === 'zakupki-bridge-ready');
  assert.ok(ready.length >= 1, 'matching-token ping must trigger ready reply');
  assert.equal(ready[ready.length - 1].token, 'secret123');
});


test('initial load sends ready and queued captures to opener', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
    { id: 'cap-2', ts: Date.now() - 1000, sourceUrl: 'https://example.com/p/2', product: { name: 'Item 2' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: true });

  const ready = env.openerMessages.filter((m) => m && m.type === 'zakupki-bridge-ready');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].token, 'secret123');

  const captures = env.openerMessages.filter((m) => m && m.type === 'zakupki-capture');
  assert.deepEqual(captures.map((m) => m.capture.id), ['cap-1', 'cap-2']);
  assert.ok(captures.every((m) => m.token === 'secret123'));
});

test('ping resends unacked queued items after clearing sentIds', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
    { id: 'cap-2', ts: Date.now() - 1000, sourceUrl: 'https://example.com/p/2', product: { name: 'Item 2' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: true });

  // initial send happened
  env.openerMessages.length = 0;

  // no ack; ping should resend captures that were previously attempted
  env.dispatchMessage({ type: 'zakupki-bridge-ping', token: 'secret123' });

  const ready = env.openerMessages.filter((m) => m && m.type === 'zakupki-bridge-ready');
  const captures = env.openerMessages.filter((m) => m && m.type === 'zakupki-capture');
  assert.equal(ready.length, 1);
  assert.deepEqual(captures.map((m) => m.capture.id), ['cap-1', 'cap-2']);
});

test('ack prunes sentIds so a reappeared item can be resent', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: true });
  env.openerMessages.length = 0;

  // Ack removes from queue and should prune sentIds.
  env.dispatchMessage({ type: 'zakupki-ack', token: 'secret123', ids: ['cap-1'] });
  const afterAckQueue = JSON.parse(env.store.get(CAPTURE_STORAGE_KEY));
  assert.deepEqual(afterAckQueue, []);

  // Simulate the same item being present again (e.g. not actually removed / re-queued copy).
  env.store.set(CAPTURE_STORAGE_KEY, JSON.stringify(queue));
  for (const fn of (env.handlers.storage || [])) fn({ key: CAPTURE_STORAGE_KEY });

  const captures = env.openerMessages.filter((m) => m && m.type === 'zakupki-capture');
  assert.deepEqual(captures.map((m) => m.capture.id), ['cap-1']);
});


test('no opener: app hello with valid token makes bridge send ready + queued capture to hello source', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: false });

  // No opener => no initial messages
  assert.equal(env.openerMessages.length, 0);
  assert.match(env.elements['bridge-status'].textContent, /Нет связи с приложением/);

  const helloSource = { messages: [], postMessage(msg) { this.messages.push(msg); } };
  env.dispatchMessage({ type: 'zakupki-app-hello', token: 'secret123' }, helloSource);

  const ready = helloSource.messages.filter((m) => m && m.type === 'zakupki-bridge-ready');
  const captures = helloSource.messages.filter((m) => m && m.type === 'zakupki-capture');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].token, 'secret123');
  assert.deepEqual(captures.map((m) => m.capture.id), ['cap-1']);
  assert.ok(captures.every((m) => m.token === 'secret123'));
  assert.equal(env.elements['bridge-status'].textContent, 'Мост активен');
});

test('no opener: wrong/empty hello token is ignored', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: false });
  const helloSource = { messages: [], postMessage(msg) { this.messages.push(msg); } };

  env.dispatchMessage({ type: 'zakupki-app-hello', token: '' }, helloSource);
  env.dispatchMessage({ type: 'zakupki-app-hello', token: 'wrong' }, helloSource);
  env.dispatchMessage({ type: 'zakupki-app-hello', token: null }, helloSource);
  env.dispatchMessage({ type: 'zakupki-app-hello' }, helloSource);

  assert.equal(helloSource.messages.length, 0);
  assert.match(env.elements['bridge-status'].textContent, /Нет связи с приложением/);
});

test('after hello, ack from different source is rejected while ack from hello source removes item', async () => {
  const queue = [
    { id: 'cap-1', ts: Date.now(), sourceUrl: 'https://example.com/p/1', product: { name: 'Item 1' } },
    { id: 'cap-2', ts: Date.now() - 1000, sourceUrl: 'https://example.com/p/2', product: { name: 'Item 2' } },
  ];
  const env = await loadBridge({ hash: '#token=secret123', queue, withOpener: false });
  const helloSource = { messages: [], postMessage(msg) { this.messages.push(msg); } };
  const otherSource = { messages: [], postMessage(msg) { this.messages.push(msg); } };

  env.dispatchMessage({ type: 'zakupki-app-hello', token: 'secret123' }, helloSource);
  helloSource.messages.length = 0;

  // ack from different source must be rejected
  env.dispatchMessage({ type: 'zakupki-ack', token: 'secret123', ids: ['cap-1'] }, otherSource);
  let q = JSON.parse(env.store.get(CAPTURE_STORAGE_KEY));
  assert.deepEqual(q.map((x) => x.id), ['cap-1', 'cap-2']);

  // ack from hello source must work
  env.dispatchMessage({ type: 'zakupki-ack', token: 'secret123', ids: ['cap-1'] }, helloSource);
  q = JSON.parse(env.store.get(CAPTURE_STORAGE_KEY));
  assert.deepEqual(q.map((x) => x.id), ['cap-2']);
});
