import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';

function makeKv({ throwOn } = {}) {
  const store = new Map();
  const puts = [];
  const deletes = [];
  const lists = [];
  return {
    store,
    puts,
    deletes,
    lists,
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
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      if (throwOn === 'list') throw new Error('kv list boom');
      lists.push({ prefix, cursor, limit });
      const keys = [];
      for (const name of store.keys()) {
        if (name.startsWith(prefix)) keys.push({ name });
      }
      keys.sort((a, b) => a.name.localeCompare(b.name));
      const start = cursor ? parseInt(cursor, 10) : 0;
      const slice = keys.slice(start, start + limit);
      const next = start + slice.length;
      return {
        keys: slice,
        list_complete: next >= keys.length,
        cursor: next >= keys.length ? undefined : String(next),
      };
    },
  };
}

async function call(path, body, env = {}, headers = {}) {
  const res = await worker.fetch(
    new Request(`https://example.test${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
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

function withAdminSessionFetch(fn, { isAdmin = true } = {}) {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/user.current.json')) {
      return new Response(JSON.stringify({ result: { ID: '1', ACTIVE: true } }), { status: 200 });
    }
    if (String(url).endsWith('/user.admin.json')) {
      return new Response(JSON.stringify({ result: isAdmin }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = origFetch;
    });
}

const ADMIN_HEADERS = { 'X-Bitrix-Domain': 'p1.bitrix24.ru', 'X-Bitrix-Auth': 'adm-tok' };

const CODE = 'K7MN2PQ4';
const CODE2 = 'ABCD2EFG';

test('POST /relay/session stores session with 30-day TTL and returns ok', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const r = await call('/relay/session', { code: CODE, userId: 42, userName: 'Ivan Petrov', portal: 'example.bitrix24.ru' }, env);
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(kv.puts.length, 1);
  assert.equal(kv.puts[0].key, `session:${CODE}`);
  assert.equal(kv.puts[0].opts.expirationTtl, 2592000);
  assert.equal(kv.puts[0].opts.metadata.userId, '42');
  assert.equal(kv.puts[0].opts.metadata.userName, 'Ivan Petrov');
  assert.equal(kv.puts[0].opts.metadata.portal, 'example.bitrix24.ru');
  assert.equal(typeof kv.puts[0].opts.metadata.ts, 'number');
  const stored = JSON.parse(kv.puts[0].value);
  assert.equal(stored.code, CODE);
  assert.equal(stored.userId, '42');
  assert.equal(stored.userName, 'Ivan Petrov');
  assert.equal(stored.portal, 'example.bitrix24.ru');
  assert.equal(typeof stored.ts, 'number');
});

test('POST /relay/extension stores extension heartbeat with 30-day TTL and returns ok', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const r = await call('/relay/extension', { code: CODE, installId: 'inst-12345678', version: '0.1.0' }, env);
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(kv.puts.length, 1);
  assert.equal(kv.puts[0].key, `ext:${CODE}`);
  assert.equal(kv.puts[0].opts.expirationTtl, 2592000);
  assert.equal(kv.puts[0].opts.metadata.installIdShort, 'inst-123');
  assert.equal(kv.puts[0].opts.metadata.version, '0.1.0');
  assert.equal(typeof kv.puts[0].opts.metadata.ts, 'number');
  const stored = JSON.parse(kv.puts[0].value);
  assert.equal(stored.code, CODE);
  assert.equal(stored.installId, 'inst-12345678');
  assert.equal(stored.version, '0.1.0');
  assert.equal(typeof stored.ts, 'number');
});

test('session/extension validation rejects bad input', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const bad = [
    ['/relay/session', { code: 'BAD', userId: '1', userName: 'N', portal: 'p' }],
    ['/relay/session', { code: CODE, userId: '', userName: 'N', portal: 'p' }],
    ['/relay/session', { code: CODE, userId: '1', userName: '', portal: 'p' }],
    ['/relay/session', { code: CODE, userId: '1', userName: 'N', portal: '' }],
    ['/relay/extension', { code: 'BAD', installId: 'inst-12345678', version: '1.0' }],
    ['/relay/extension', { code: CODE, installId: 'short', version: '1.0' }],
    ['/relay/extension', { code: CODE, installId: 'inst-12345678', version: '' }],
  ];
  for (const [path, body] of bad) {
    const r = await call(path, body, env);
    assert.equal(r.res.status, 400, `${path} status`);
    assert.equal(r.json.ok, undefined);
    assert.equal(typeof r.json.error, 'string');
  }
  assert.equal(kv.puts.length, 0);
});

test('POST /relay/sessions merges by code, masks code, computes active, sorts desc, caps 100', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const now = Date.now();
  // active session (app recent, ext recent)
  await kv.put(`session:${CODE}`, JSON.stringify({ code: CODE, userId: '42', userName: 'Ivan', portal: 'p1.bitrix24.ru', ts: now - 1000 }));
  await kv.put(`ext:${CODE}`, JSON.stringify({ code: CODE, installId: 'install-abcdef123456', version: '0.1.0', ts: now - 2000 }));
  // inactive session (old)
  const old = now - 8 * 24 * 60 * 60 * 1000;
  await kv.put(`session:${CODE2}`, JSON.stringify({ code: CODE2, userId: '7', userName: 'Old', portal: 'p2.bitrix24.ru', ts: old }));
  await kv.put(`ext:${CODE2}`, JSON.stringify({ code: CODE2, installId: 'install-old000000', version: '0.0.1', ts: old }));

  const r = await withAdminSessionFetch(() => call('/relay/sessions', {}, env, ADMIN_HEADERS));
  assert.equal(r.res.status, 200);
  assert.equal(r.json.ok, true);
  assert.ok(Array.isArray(r.json.sessions));
  assert.equal(r.json.sessions.length, 2);

  // sorted desc by latest, prefix never exposed
  assert.equal(r.json.sessions[0].codeMasked, '••••••Q4');
  assert.equal(r.json.sessions[1].codeMasked, '••••••FG');

  const first = r.json.sessions[0];
  assert.equal(first.userId, '42');
  assert.equal(first.userName, 'Ivan');
  assert.equal(first.portal, 'p1.bitrix24.ru');
  assert.equal(first.appLastSeen, now - 1000);
  assert.equal(first.extensionLastSeen, now - 2000);
  assert.equal(first.extensionVersion, '0.1.0');
  assert.equal(first.installIdShort, 'install-');
  assert.equal(first.active, true);

  const second = r.json.sessions[1];
  assert.equal(second.active, false);

  // never full code
  const text = JSON.stringify(r.json);
  assert.ok(!text.includes(CODE));
  assert.ok(!text.includes(CODE2));
  // no captures field
  assert.equal('captures' in r.json, false);

  // list used prefixes
  const prefixes = kv.lists.map((l) => l.prefix).sort();
  assert.deepEqual(prefixes, ['ext:', 'session:']);
});

test('POST /relay/sessions caps at 100 and handles missing side', async () => {
  const kv = makeKv();
  const env = { CAPTURES: kv };
  const now = Date.now();
  // 101 sessions only
  for (let i = 0; i < 101; i++) {
    const code = String(i).padStart(8, 'A').slice(0, 8).toUpperCase().replace(/[^A-Z2-9]/g, 'A');
    // generate valid-ish unique codes
  }
  // easier: generate 101 valid codes
  const codes = [];
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 101; i++) {
    let c = '';
    let n = i + 1000;
    for (let j = 0; j < 8; j++) { c += alphabet[(n + j * 7) % alphabet.length]; }
    // ensure unique
    let cc = c;
    let k = 0;
    while (codes.includes(cc)) { cc = alphabet[k % alphabet.length] + cc.slice(1); k++; }
    codes.push(cc);
    await kv.put(`session:${cc}`, JSON.stringify({ code: cc, userId: String(i), userName: 'U' + i, portal: 'p', ts: now - i }));
  }
  const r = await withAdminSessionFetch(() => call('/relay/sessions', {}, env, ADMIN_HEADERS));
  assert.equal(r.res.status, 200);
  assert.equal(r.json.sessions.length, 100);
  // newest first (i=0 has largest ts)
  assert.equal(r.json.sessions[0].userId, '0');
  assert.equal(r.json.sessions[0].active, true);
  assert.equal(r.json.sessions[0].extensionLastSeen, null);
});

test('relay session/extension/sessions errors: missing binding and storage throw', async () => {
  const r1 = await call('/relay/session', { code: CODE, userId: '1', userName: 'N', portal: 'p' }, {});
  assert.equal(r1.res.status, 500);
  assert.deepEqual(r1.json, { error: 'Relay storage not configured' });
  const r2 = await call('/relay/extension', { code: CODE, installId: 'inst-12345678', version: '1' }, {});
  assert.equal(r2.res.status, 500);
  const r3 = await withAdminSessionFetch(() => call('/relay/sessions', {}, {}, ADMIN_HEADERS));
  assert.equal(r3.res.status, 500);

  const unauthSessions = await call('/relay/sessions', {}, { CAPTURES: makeKv() });
  assert.equal(unauthSessions.res.status, 401);

  const nonAdminSessions = await withAdminSessionFetch(
    () =>
      call('/relay/sessions', {}, { CAPTURES: makeKv() }, { 'X-Bitrix-Domain': 'p1.bitrix24.ru', 'X-Bitrix-Auth': 'usr-tok' }),
    { isAdmin: false },
  );
  assert.equal(nonAdminSessions.res.status, 403);

  const kv = makeKv({ throwOn: 'put' });
  const r4 = await call('/relay/session', { code: CODE, userId: '1', userName: 'N', portal: 'p' }, { CAPTURES: kv });
  assert.equal(r4.res.status, 500);
  assert.deepEqual(r4.json, { error: 'Relay storage error' });
});
