import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';
import { CAPTURE_QUEUE_LIMIT } from '../src/capture-queue.mjs';

function makeCapture(overrides = {}) {
  return {
    id: 'cap-1',
    ts: Date.now(),
    sourceUrl: 'https://example.com/p/1',
    product: { name: 'Item 1' },
    ...overrides,
  };
}

function makeKv({ throwOn } = {}) {
  const store = new Map();
  const puts = [];
  const deletes = [];
  return {
    store,
    puts,
    deletes,
    async get(key, type) {
      if (throwOn === 'get') throw new Error('kv get boom');
      if (!store.has(key)) return null;
      const value = store.get(key);
      if (type === 'json') return JSON.parse(value);
      return value;
    },
    async put(key, value, opts) {
      if (throwOn === 'put') throw new Error('kv put boom');
      puts.push({ key, value, opts });
      store.set(key, String(value));
    },
    async delete(key) {
      if (throwOn === 'delete') throw new Error('kv delete boom');
      deletes.push(key);
      store.delete(key);
    },
  };
}

async function call(path, body, env = {}) {
  const res = await worker.fetch(
    new Request(`https://example.test${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env,
    {},
  );
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }
  return { res, json, text };
}

const VALID_CODE = 'K7MN2PQ4'; // A-Z2-9, 8 chars

test('push then pull returns the verbatim capture', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const capture = makeCapture({ id: 'cap-verbatim', product: { name: 'X', price: 10, nested: { a: 1 } } });

  const push = await call('/relay/push', { code: VALID_CODE, capture }, env);
  assert.equal(push.res.status, 200);
  assert.deepEqual(push.json, { ok: true, queued: 1 });

  const pull = await call('/relay/pull', { code: VALID_CODE }, env);
  assert.equal(pull.res.status, 200);
  assert.equal(pull.json.ok, true);
  assert.equal(pull.json.captures.length, 1);
  assert.deepEqual(pull.json.captures[0], capture);
});

test('ack removes only named ids', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const baseTs = Date.now();
  const c1 = makeCapture({ id: 'id-1', ts: baseTs + 1 });
  const c2 = makeCapture({ id: 'id-2', ts: baseTs + 2 });
  const c3 = makeCapture({ id: 'id-3', ts: baseTs + 3 });

  await call('/relay/push', { code: VALID_CODE, capture: c1 }, env);
  await call('/relay/push', { code: VALID_CODE, capture: c2 }, env);
  await call('/relay/push', { code: VALID_CODE, capture: c3 }, env);

  const ack = await call('/relay/ack', { code: VALID_CODE, ids: ['id-2'] }, env);
  assert.equal(ack.res.status, 200);
  assert.deepEqual(ack.json, { ok: true, queued: 2 });

  const pull = await call('/relay/pull', { code: VALID_CODE }, env);
  const ids = pull.json.captures.map((c) => c.id).sort();
  assert.deepEqual(ids, ['id-1', 'id-3']);
});

test('clear empties', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  await call('/relay/push', { code: VALID_CODE, capture: makeCapture() }, env);

  const cleared = await call('/relay/clear', { code: VALID_CODE }, env);
  assert.equal(cleared.res.status, 200);
  assert.deepEqual(cleared.json, { ok: true });

  const pull = await call('/relay/pull', { code: VALID_CODE }, env);
  assert.deepEqual(pull.json, { ok: true, captures: [] });
});

test('invalid code: short, invalid chars, and lowercase-normalized valid accepted', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const capture = makeCapture();

  const short = await call('/relay/push', { code: 'ABC12', capture }, env);
  assert.equal(short.res.status, 400);
  assert.deepEqual(short.json, { error: 'Invalid code' });

  const invalidChars = await call('/relay/push', { code: 'AB1CDE2F', capture }, env); // contains '1'
  assert.equal(invalidChars.res.status, 400);
  assert.deepEqual(invalidChars.json, { error: 'Invalid code' });

  const invalidChars2 = await call('/relay/push', { code: 'AB0CDEFG', capture }, env); // contains '0'
  assert.equal(invalidChars2.res.status, 400);
  assert.deepEqual(invalidChars2.json, { error: 'Invalid code' });

  // lowercase-normalized valid: lowercased version of a valid code should be accepted
  const lower = await call('/relay/push', { code: 'k7mn2pq4', capture: makeCapture({ id: 'lower-ok' }) }, env);
  assert.equal(lower.res.status, 200);
  assert.deepEqual(lower.json, { ok: true, queued: 1 });
  // stored under normalized key
  const pull = await call('/relay/pull', { code: 'K7MN2PQ4' }, env);
  assert.equal(pull.json.captures[0].id, 'lower-ok');
});

test('invalid capture 400', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };

  const bad = await call('/relay/push', { code: VALID_CODE, capture: { nope: true } }, env);
  assert.equal(bad.res.status, 400);
  assert.deepEqual(bad.json, { error: 'Invalid capture' });

  const missing = await call('/relay/push', { code: VALID_CODE }, env);
  assert.equal(missing.res.status, 400);
  assert.deepEqual(missing.json, { error: 'Invalid capture' });
});

test('missing CAPTURES binding 500', async () => {
  const capture = makeCapture();
  for (const path of ['/relay/push', '/relay/pull', '/relay/ack', '/relay/clear']) {
    const body = path === '/relay/push' ? { code: VALID_CODE, capture }
      : path === '/relay/ack' ? { code: VALID_CODE, ids: [] }
      : { code: VALID_CODE };
    const r = await call(path, body, {});
    assert.equal(r.res.status, 500, `${path} status`);
    assert.deepEqual(r.json, { error: 'Relay storage not configured' }, `${path} body`);
  }
});

test('cap 20 and dedupe by id', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const baseTs = Date.now();

  // push 21 captures with distinct ids; oldest should fall off (cap 20)
  for (let i = 0; i < CAPTURE_QUEUE_LIMIT + 1; i++) {
    const r = await call('/relay/push', {
      code: VALID_CODE,
      capture: makeCapture({ id: `cap-${i}`, ts: baseTs + i }),
    }, env);
    assert.equal(r.res.status, 200);
  }
  const pull = await call('/relay/pull', { code: VALID_CODE }, env);
  assert.equal(pull.json.captures.length, CAPTURE_QUEUE_LIMIT);
  const ids = pull.json.captures.map((c) => c.id);
  // newest first, so cap-0 (oldest) should be gone
  assert.ok(!ids.includes('cap-0'));
  assert.ok(ids.includes(`cap-${CAPTURE_QUEUE_LIMIT}`));

  // dedupe by id: push same id with newer ts
  const dedupeCode = 'K7MN2PQR';
  await call('/relay/push', { code: dedupeCode, capture: makeCapture({ id: 'dup', ts: baseTs + 100, sourceUrl: 'https://old' }) }, env);
  await call('/relay/push', { code: dedupeCode, capture: makeCapture({ id: 'dup', ts: baseTs + 200, sourceUrl: 'https://new' }) }, env);
  const pull2 = await call('/relay/pull', { code: dedupeCode }, env);
  assert.equal(pull2.json.captures.length, 1);
  assert.equal(pull2.json.captures[0].sourceUrl, 'https://new');
  assert.equal(pull2.json.captures[0].ts, baseTs + 200);
});

test('push passes expirationTtl: 86400', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  await call('/relay/push', { code: VALID_CODE, capture: makeCapture() }, env);

  assert.ok(kv.puts.length >= 1);
  const last = kv.puts[kv.puts.length - 1];
  assert.equal(last.key, `relay:${VALID_CODE}`);
  assert.deepEqual(last.opts, { expirationTtl: 86400 });
});

test('CORS header on response', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };

  const pull = await call('/relay/pull', { code: VALID_CODE }, env);
  assert.equal(pull.res.headers.get('Access-Control-Allow-Origin'), '*');

  // also on error
  const bad = await call('/relay/push', { code: 'short', capture: makeCapture() }, env);
  assert.equal(bad.res.headers.get('Access-Control-Allow-Origin'), '*');
});

test('storage throw => 500', async () => {
  const capture = makeCapture();

  const pushEnv = { CAPTURES: makeKv({ throwOn: 'put' }) };
  const push = await call('/relay/push', { code: VALID_CODE, capture }, pushEnv);
  assert.equal(push.res.status, 500);
  assert.deepEqual(push.json, { error: 'Relay storage error' });

  const pullEnv = { CAPTURES: makeKv({ throwOn: 'get' }) };
  const pull = await call('/relay/pull', { code: VALID_CODE }, pullEnv);
  assert.equal(pull.res.status, 500);
  assert.deepEqual(pull.json, { error: 'Relay storage error' });

  // ack: needs a prefilled store then throw on put/delete - simulate by throwing on get
  const ackEnv = { CAPTURES: makeKv({ throwOn: 'get' }) };
  const ack = await call('/relay/ack', { code: VALID_CODE, ids: ['x'] }, ackEnv);
  assert.equal(ack.res.status, 500);
  assert.deepEqual(ack.json, { error: 'Relay storage error' });

  const clearEnv = { CAPTURES: makeKv({ throwOn: 'delete' }) };
  // clear will call delete; but need get not to throw
  const clear = await call('/relay/clear', { code: VALID_CODE }, clearEnv);
  assert.equal(clear.res.status, 500);
  assert.deepEqual(clear.json, { error: 'Relay storage error' });
});
