import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';
import {
  MAX_BACKUPS,
  buildBackupKvKey,
  buildBackupIndexKey,
  buildBackupConfigKey,
  normalizeBackupConfig,
  validateBackupPayload,
  pruneBackupSlots,
  handleBackup,
  runScheduledBackup,
} from '../src/backup.mjs';
import { clearAuthCacheForTests } from '../src/auth.mjs';

const cors = { 'Access-Control-Allow-Origin': '*' };
const PORTAL = 'smk.bitrix24.ru';

function makeKv() {
  const store = new Map();
  return {
    store,
    async get(key, type) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, val) {
      store.set(key, String(val));
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function makeReq(body, headers = {}) {
  const hasDomain = Object.prototype.hasOwnProperty.call(headers, 'X-Bitrix-Domain');
  const hasToken = Object.prototype.hasOwnProperty.call(headers, 'X-Catalog-Token');
  const defaultAuth = hasDomain || hasToken ? {} : { 'X-Bitrix-Domain': PORTAL, 'X-Bitrix-Auth': 'tok' };
  return new Request('https://example.test/backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...defaultAuth, ...headers },
    body: JSON.stringify(body),
  });
}

function mockBitrixAuth(url, opts = {}) {
  if (String(url).endsWith('/user.current.json')) {
    return new Response(
      JSON.stringify({ result: { ID: opts.userId || '1', ACTIVE: true } }),
      { status: 200 },
    );
  }
  if (String(url).endsWith('/user.admin.json')) {
    return new Response(JSON.stringify({ result: opts.isAdmin !== false }), { status: 200 });
  }
  return null;
}

function makeBackup(overrides = {}) {
  return {
    format: 'zakupki-backup',
    formatVersion: 1,
    createdAt: new Date().toISOString(),
    source: 'manual',
    portalHost: PORTAL,
    entityTypeId: 1072,
    categoryId: null,
    settings: {},
    items: [{ id: 1 }, { id: 2 }],
    counts: { items: 2 },
    ...overrides,
  };
}

function adminFetch(opts = {}) {
  return async (url) =>
    mockBitrixAuth(url, { isAdmin: opts.isAdmin !== undefined ? opts.isAdmin : true }) ||
    new Response('{}', { status: 404 });
}

function envWith(kv, extra = {}) {
  return {
    CAPTURES: kv,
    BITRIX_WEBHOOK_URL: `https://${PORTAL}/rest/1/tok/`,
    ...extra,
  };
}

test('pruneBackupSlots keeps newest 5 of 7', () => {
  const slots = [];
  for (let i = 0; i < 7; i++) slots.push({ id: `b${i}`, createdAt: new Date(1000 + i * 1000).toISOString() });
  const { kept, removed } = pruneBackupSlots(slots, 5);
  assert.equal(kept.length, 5);
  assert.equal(removed.length, 2);
  assert.deepEqual(kept.map((s) => s.id), ['b6', 'b5', 'b4', 'b3', 'b2']);
  assert.deepEqual(removed.map((s) => s.id), ['b1', 'b0']);
});

test('validateBackupPayload rejects bad format and accepts valid payload', () => {
  const bad = validateBackupPayload({ format: 'other', formatVersion: 2, entityTypeId: 0, items: 'no' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 4);

  assert.equal(validateBackupPayload(null).ok, false);
  const missingItems = validateBackupPayload({ format: 'zakupki-backup', formatVersion: 1, entityTypeId: 1072 });
  assert.equal(missingItems.ok, false);

  const good = validateBackupPayload(makeBackup());
  assert.equal(good.ok, true);
  assert.deepEqual(good.errors, []);

  const noSettings = validateBackupPayload(makeBackup({ settings: undefined }));
  assert.equal(noSettings.ok, true);
});

test('backup keys are namespaced by portal+entity', () => {
  assert.equal(buildBackupKvKey(PORTAL, 1072, 'x'), `backup:v1:${PORTAL}:1072:x`);
  assert.equal(buildBackupKvKey('https://other.example/', 0, 'x'), 'backup:v1:other.example:1072:x');
  assert.equal(buildBackupIndexKey(PORTAL, 1072), `backup:v1:${PORTAL}:1072:index`);
  assert.equal(buildBackupConfigKey(PORTAL, 1072), `backup:v1:${PORTAL}:1072:config`);
});

test('create->list->download roundtrip via worker route; non-admin rejected on create', async () => {
  clearAuthCacheForTests();
  const kv = makeKv();
  const env = envWith(kv);

  // non-admin rejected on create
  const nonAdminRes = await handleBackup(
    makeReq({ action: 'create', backup: makeBackup(), portalHost: PORTAL }),
    env,
    cors,
    adminFetch({ isAdmin: false }),
  );
  assert.equal(nonAdminRes.status, 403);

  // admin create
  const createRes = await handleBackup(
    makeReq({ action: 'create', backup: makeBackup(), portalHost: PORTAL }),
    env,
    cors,
    adminFetch(),
  );
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.equal(created.pruned.length, 0);
  assert.equal(created.slot.itemCount, 2);
  assert.ok(created.slot.sizeBytes > 0);

  // list
  const listRes = await handleBackup(
    makeReq({ action: 'list', portalHost: PORTAL }),
    env,
    cors,
    adminFetch(),
  );
  assert.equal(listRes.status, 200);
  const listed = await listRes.json();
  assert.equal(listed.ok, true);
  assert.equal(listed.slots.length, 1);
  assert.equal(listed.slots[0].id, created.slot.id);
  assert.equal(listed.maxBackups, 5);
  assert.equal(listed.config.enabled, false);

  // download
  const dlRes = await handleBackup(
    makeReq({ action: 'download', id: created.slot.id, portalHost: PORTAL }),
    env,
    cors,
    adminFetch(),
  );
  assert.equal(dlRes.status, 200);
  const dl = await dlRes.json();
  assert.equal(dl.ok, true);
  assert.equal(dl.backup.format, 'zakupki-backup');
  assert.equal(dl.backup.items.length, 2);

  // also verify route wiring through default export (catalog token grants admin)
  const routeRes = await worker.fetch(
    makeReq({ action: 'list', portalHost: PORTAL }, { 'X-Catalog-Token': 'secret-key' }),
    { ...env, CRM_CATALOG_TOKEN: 'secret-key' },
  );
  assert.equal(routeRes.status, 200);
});

test('6th create evicts oldest body from KV (rotation to MAX_BACKUPS)', async () => {
  clearAuthCacheForTests();
  const kv = makeKv();
  const env = envWith(kv);
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const res = await handleBackup(
      makeReq({
        action: 'create',
        portalHost: PORTAL,
        backup: makeBackup({ createdAt: new Date(1000 + i * 10000).toISOString(), items: [{ n: i }] }),
      }),
      env,
      cors,
      adminFetch(),
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    ids.push(data.slot.id);
  }
  assert.equal(ids.length, 6);
  // index holds only 5
  const index = await kv.get(buildBackupIndexKey(PORTAL, 1072), 'json');
  assert.equal(index.length, 5);
  // oldest body removed from KV
  assert.equal(await kv.get(buildBackupKvKey(PORTAL, 1072, ids[0])), null);
  // newest body still there
  assert.ok(await kv.get(buildBackupKvKey(PORTAL, 1072, ids[5])));

  // create a 7th via the route to confirm pruned list reported
  const res7 = await worker.fetch(
    makeReq(
      {
        action: 'create',
        portalHost: PORTAL,
        backup: makeBackup({ items: [{ n: 6 }] }),
      },
      { 'X-Catalog-Token': 'secret-key' },
    ),
    { ...env, CRM_CATALOG_TOKEN: 'secret-key' },
  );
  assert.equal(res7.status, 200);
  const data7 = await res7.json();
  assert.equal(data7.pruned.length, 1);
  assert.equal(data7.pruned[0], ids[1]);
});

test('save_config admin-only; get_config allowed for non-admin', async () => {
  clearAuthCacheForTests();
  const kv = makeKv();
  const env = envWith(kv);

  const nonAdmin = await handleBackup(
    makeReq({ action: 'save_config', portalHost: PORTAL, config: { enabled: true, recipientUserId: '42' } }),
    env,
    cors,
    adminFetch({ isAdmin: false }),
  );
  assert.equal(nonAdmin.status, 403);

  const saved = await handleBackup(
    makeReq({ action: 'save_config', portalHost: PORTAL, config: { enabled: true, recipientUserId: '42', botId: '7' } }),
    env,
    cors,
    adminFetch(),
  );
  assert.equal(saved.status, 200);
  const savedJson = await saved.json();
  assert.equal(savedJson.ok, true);
  assert.equal(savedJson.config.recipientUserId, '42');
  assert.equal(savedJson.config.botId, '7');
  assert.equal(savedJson.config.enabled, true);

  const got = await handleBackup(
    makeReq({ action: 'get_config', portalHost: PORTAL }),
    env,
    cors,
    adminFetch({ isAdmin: false }),
  );
  assert.equal(got.status, 200);
  const gotJson = await got.json();
  assert.equal(gotJson.config.recipientUserId, '42');
});

test('delete removes body and index slot; download of deleted id is 404', async () => {
  clearAuthCacheForTests();
  const kv = makeKv();
  const env = envWith(kv);
  const createRes = await handleBackup(
    makeReq({ action: 'create', portalHost: PORTAL, backup: makeBackup() }),
    env,
    cors,
    adminFetch(),
  );
  const { slot } = await createRes.json();

  const delRes = await handleBackup(
    makeReq({ action: 'delete', id: slot.id, portalHost: PORTAL }),
    env,
    cors,
    adminFetch(),
  );
  assert.equal(delRes.status, 200);
  const del = await delRes.json();
  assert.equal(del.slots.length, 0);
  assert.equal(await kv.get(buildBackupKvKey(PORTAL, 1072, slot.id)), null);

  const dlRes = await handleBackup(
    makeReq({ action: 'download', id: slot.id, portalHost: PORTAL }),
    env,
    cors,
    adminFetch(),
  );
  assert.equal(dlRes.status, 404);
});

test('runScheduledBackup skips without webhook and when disabled', async () => {
  const kv = makeKv();
  assert.deepEqual(await runScheduledBackup({ CAPTURES: kv }), { skipped: 'no-webhook' });

  const env = envWith(kv);
  // config absent -> disabled
  assert.deepEqual(await runScheduledBackup(env, adminFetch()), { skipped: 'disabled' });
});

test('runScheduledBackup creates backup, rotates, and notifies via imbot/im.notify', async () => {
  clearAuthCacheForTests();
  const kv = makeKv();
  const env = envWith(kv);
  const calls = [];
  await kv.put(
    buildBackupConfigKey(PORTAL, 1072),
    JSON.stringify(normalizeBackupConfig({ enabled: true, recipientUserId: '42', botId: '7', entityTypeId: 1072 })),
  );
  await kv.put(
    buildBackupIndexKey(PORTAL, 1072),
    JSON.stringify([
      { id: 'old1', createdAt: new Date(1000).toISOString(), source: 'scheduled', sizeBytes: 1, itemCount: 1 },
      { id: 'old2', createdAt: new Date(2000).toISOString(), source: 'scheduled', sizeBytes: 1, itemCount: 1 },
    ]),
  );

  const fetchImpl = async (url, init) => {
    const authRes = mockBitrixAuth(url);
    if (authRes) return authRes;
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.endsWith('/crm.item.list.json')) {
      const start = JSON.parse(init.body).start || 0;
      if (start === 0) {
        return new Response(
          JSON.stringify({ result: { items: [{ id: 1 }, { id: 2 }], next: 2 } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ result: { items: [{ id: 3 }] } }), { status: 200 });
    }
    if (url.endsWith('/imbot.v2.Chat.add.json')) {
      return new Response(JSON.stringify({ result: { dialogId: 'chat99' } }), { status: 200 });
    }
    if (url.endsWith('/imbot.v2.Chat.Message.send.json')) {
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    }
    throw new Error('Unexpected call: ' + url);
  };

  const summary = await runScheduledBackup(env, fetchImpl);
  assert.equal(summary.error, undefined);
  assert.equal(summary.notified, true);
  assert.equal(summary.stored.length, 1);

  const index = await kv.get(buildBackupIndexKey(PORTAL, 1072), 'json');
  assert.equal(index.length, 3); // new + 2 old
  const newSlot = index[0];
  assert.equal(newSlot.source, 'scheduled');
  assert.equal(newSlot.itemCount, 3);

  const body = await kv.get(buildBackupKvKey(PORTAL, 1072, newSlot.id), 'json');
  assert.equal(body.source, 'scheduled');
  assert.equal(body.items.length, 3);
  assert.equal(body.settings !== null && typeof body.settings === 'object', true);

  // imbot path used
  const chatAdd = calls.find((c) => c.url.endsWith('/imbot.v2.Chat.add.json'));
  const msgSend = calls.find((c) => c.url.endsWith('/imbot.v2.Chat.Message.send.json'));
  assert.ok(chatAdd);
  assert.equal(chatAdd.body.fields.userIds[0], 42);
  assert.ok(msgSend);
  assert.ok(msgSend.body.dialogId);
  assert.ok(String(msgSend.body.fields.message).includes(String(newSlot.id)));
  assert.ok(String(msgSend.body.fields.message).includes('3'));
});

test('runScheduledBackup falls back to im.notify when imbot fails, still rotates to max 5', async () => {
  clearAuthCacheForTests();
  const kv = makeKv();
  const env = envWith(kv);
  await kv.put(
    buildBackupConfigKey(PORTAL, 1072),
    JSON.stringify(normalizeBackupConfig({ enabled: true, recipientUserId: '42' })), // no botId
  );
  // prefill 5 slots -> new one must evict oldest
  const oldSlots = [];
  for (let i = 0; i < 5; i++) {
    const id = `pre${i}`;
    oldSlots.push(id);
    await kv.put(
      buildBackupKvKey(PORTAL, 1072, id),
      JSON.stringify(makeBackup({ source: 'scheduled' })),
    );
  }
  await kv.put(
    buildBackupIndexKey(PORTAL, 1072),
    JSON.stringify(
      oldSlots.map((id, i) => ({
        id,
        createdAt: new Date(1000 + i * 1000).toISOString(),
        source: 'scheduled',
        sizeBytes: 10,
        itemCount: 1,
      })),
    ),
  );

  const notifyCalls = [];
  const fetchImpl = async (url, init) => {
    const authRes = mockBitrixAuth(url);
    if (authRes) return authRes;
    if (url.endsWith('/crm.item.list.json')) {
      return new Response(JSON.stringify({ result: { items: [{ id: 9 }] } }), { status: 200 });
    }
    if (url.endsWith('/im.notify.json')) {
      notifyCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    }
    throw new Error('Unexpected call: ' + url);
  };

  const summary = await runScheduledBackup(env, fetchImpl);
  assert.equal(summary.error, undefined);
  assert.equal(summary.notified, true);
  assert.equal(notifyCalls.length, 1);
  assert.equal(notifyCalls[0].USER_ID, '42');

  const index = await kv.get(buildBackupIndexKey(PORTAL, 1072), 'json');
  assert.equal(index.length, 5);
  assert.equal(await kv.get(buildBackupKvKey(PORTAL, 1072, 'pre0')), null);
  assert.ok(await kv.get(buildBackupKvKey(PORTAL, 1072, index[0].id)));
});
