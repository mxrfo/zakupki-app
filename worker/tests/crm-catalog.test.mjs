import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';
import {
  toUpperFieldName,
  extractCrmEntityId,
  validateWebhookUrl,
  buildNextEnumPayload,
  buildFilteredEnumPayload,
  buildCatalogKvKey,
  handleCrmCatalog,
} from '../src/crm-catalog.mjs';

const cors = { 'Access-Control-Allow-Origin': '*' };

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
  };
}

function makeReq(body, headers = {}) {
  return new Request('https://example.test/crm/catalog', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

test('toUpperFieldName & extractCrmEntityId convert Bitrix24 smart process codes', () => {
  assert.equal(toUpperFieldName('ufCrm17_1793345894'), 'UF_CRM_17_1793345894');
  assert.equal(toUpperFieldName('UF_CRM_17_1793345894'), 'UF_CRM_17_1793345894');
  assert.equal(extractCrmEntityId('ufCrm17_1793345894'), 'CRM_17');
  assert.equal(extractCrmEntityId('UF_CRM_65_FOO'), 'CRM_65');
  assert.equal(buildCatalogKvKey('https://smk-alternative.bitrix24.ru/', 1072), 'catalog:v1:smk-alternative.bitrix24.ru:1072');
});

test('validateWebhookUrl allows only Bitrix24 HTTPS REST webhooks', () => {
  assert.equal(
    validateWebhookUrl('https://smk-alternative.bitrix24.ru/rest/1/secret123'),
    'https://smk-alternative.bitrix24.ru/rest/1/secret123/',
  );
  assert.equal(validateWebhookUrl('http://smk-alternative.bitrix24.ru/rest/1/secret123/'), null);
  assert.equal(validateWebhookUrl('https://evil.example/rest/1/secret123/'), null);
  assert.equal(validateWebhookUrl('https://smk-alternative.bitrix24.ru/crm/item.list'), null);
});

test('buildNextEnumPayload preserves existing IDs and catches case-insensitive duplicates', () => {
  const existing = [
    { id: '101', value: 'Стройка', sort: 100, def: 'N' },
    { id: '102', value: 'ИТ и связь', sort: 200, def: 'Y' },
  ];
  const added = buildNextEnumPayload(existing, '  Офис  и   склад ');
  assert.equal(added.duplicate, null);
  assert.equal(added.enumPayload.length, 3);
  assert.deepEqual(added.enumPayload[0], { id: '101', value: 'Стройка', def: 'N', sort: 100 });
  assert.deepEqual(added.enumPayload[2], { value: 'Офис и склад', def: 'N', sort: 300 });

  const dup = buildNextEnumPayload(existing, 'стройка');
  assert.deepEqual(dup.duplicate, { ID: '101', VALUE: 'Стройка' });
  assert.equal(dup.enumPayload.length, 2);
});

test('handleCrmCatalog returns status & 503 when BITRIX_WEBHOOK_URL is absent', async () => {
  const kv = makeKv();
  const statusRes = await worker.fetch(
    makeReq({ action: 'status', portalHost: 'smk.bitrix24.ru', entityTypeId: 1072 }),
    { CAPTURES: kv },
  );
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.ok, true);
  assert.equal(statusJson.webhookConfigured, false);

  const addRes = await handleCrmCatalog(
    makeReq({ action: 'add_enum', fieldCode: 'ufCrm17_1', value: 'Новый' }),
    { CAPTURES: kv },
    cors,
  );
  assert.equal(addRes.status, 503);
  const addJson = await addRes.json();
  assert.equal(addJson.code, 'WEBHOOK_NOT_CONFIGURED');
});

test('handleCrmCatalog adds enum item via Bitrix webhook and updates bound section in KV', async () => {
  const kv = makeKv();
  await kv.put(
    'catalog:v1:smk.bitrix24.ru:1072',
    JSON.stringify({
      listDependencies: { '10': ['201'] },
      allowManagersCatalogCreate: true,
      updatedAt: 100,
    }),
  );

  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    if (url.endsWith('/userfieldconfig.list.json')) {
      return new Response(
        JSON.stringify({ result: { fields: [{ id: '942', fieldName: 'UF_CRM_17_DIR' }] } }),
        { status: 200 },
      );
    }
    if (url.endsWith('/userfieldconfig.get.json')) {
      return new Response(
        JSON.stringify({
          result: {
            field: {
              id: '942',
              fieldName: 'UF_CRM_17_DIR',
              enum: [{ id: '201', value: 'Кирпич', def: 'N', sort: 100 }],
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/userfieldconfig.update.json')) {
      assert.equal(body.id, '942');
      assert.equal(body.field.enum.length, 2);
      assert.equal(body.field.enum[0].id, '201');
      assert.equal(body.field.enum[1].value, 'Кровля');
      return new Response(JSON.stringify({ result: { field: { id: '942' } } }), { status: 200 });
    }
    if (url.endsWith('/crm.item.fields.json')) {
      return new Response(
        JSON.stringify({
          result: {
            fields: {
              ufCrm17_dir: {
                upperName: 'UF_CRM_17_DIR',
                items: [
                  { ID: '201', VALUE: 'Кирпич' },
                  { ID: '202', VALUE: 'Кровля' },
                ],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    throw new Error('Unexpected call: ' + url);
  };

  const res = await handleCrmCatalog(
    makeReq({
      action: 'add_enum',
      portalHost: 'smk.bitrix24.ru',
      entityTypeId: 1072,
      fieldCode: 'ufCrm17_dir',
      value: 'Кровля',
      bindToSectionId: '10',
    }),
    {
      CAPTURES: kv,
      BITRIX_WEBHOOK_URL: 'https://smk.bitrix24.ru/rest/1/tok123/',
    },
    cors,
    fetchImpl,
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.alreadyExists, false);
  assert.deepEqual(data.item, { ID: '202', VALUE: 'Кровля' });
  assert.deepEqual(data.shared.listDependencies['10'], ['201', '202']);
  assert.equal(calls.length, 4);
});

test('handleCrmCatalog enforces portalHost match & optional CRM_CATALOG_TOKEN', async () => {
  const kv = makeKv();
  const resBadHost = await handleCrmCatalog(
    makeReq({ action: 'status', portalHost: 'other.bitrix24.ru' }),
    { CAPTURES: kv, BITRIX_WEBHOOK_URL: 'https://smk.bitrix24.ru/rest/1/tok/' },
    cors,
  );
  assert.equal(resBadHost.status, 403);

  const resBadTok = await handleCrmCatalog(
    makeReq({ action: 'status', portalHost: 'smk.bitrix24.ru' }),
    {
      CAPTURES: kv,
      BITRIX_WEBHOOK_URL: 'https://smk.bitrix24.ru/rest/1/tok/',
      CRM_CATALOG_TOKEN: 'secret-key',
    },
    cors,
  );
  assert.equal(resBadTok.status, 401);

  const resOk = await handleCrmCatalog(
    makeReq({ action: 'save_shared', portalHost: 'smk.bitrix24.ru', allowManagersCatalogCreate: true }, { 'X-Catalog-Token': 'secret-key' }),
    {
      CAPTURES: kv,
      BITRIX_WEBHOOK_URL: 'https://smk.bitrix24.ru/rest/1/tok/',
      CRM_CATALOG_TOKEN: 'secret-key',
    },
    cors,
  );
  assert.equal(resOk.status, 200);
  const body = await resOk.json();
  assert.equal(body.shared.allowManagersCatalogCreate, true);
});

test('buildFilteredEnumPayload removes target ID and handleCrmCatalog delete_enum cleans KV', async () => {
  const existing = [
    { id: '201', value: 'Кирпич', sort: 100, def: 'N' },
    { id: '202', value: 'Кровля', sort: 200, def: 'N' },
  ];
  const filtered = buildFilteredEnumPayload(existing, '202');
  assert.deepEqual(filtered.removed, { ID: '202', VALUE: 'Кровля' });
  assert.equal(filtered.enumPayload.length, 1);
  assert.equal(filtered.enumPayload[0].id, '201');

  const kv = makeKv();
  await kv.put(
    'catalog:v1:smk.bitrix24.ru:1072',
    JSON.stringify({
      listDependencies: { '10': ['201', '202'] },
      allowManagersCatalogCreate: false,
      updatedAt: 100,
    }),
  );

  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/userfieldconfig.list.json')) {
      return new Response(
        JSON.stringify({ result: { fields: [{ id: '942', fieldName: 'UF_CRM_17_DIR' }] } }),
        { status: 200 },
      );
    }
    if (url.endsWith('/userfieldconfig.get.json')) {
      return new Response(
        JSON.stringify({ result: { field: { id: '942', enum: existing } } }),
        { status: 200 },
      );
    }
    if (url.endsWith('/userfieldconfig.update.json')) {
      assert.equal(body.field.enum.length, 1);
      assert.equal(body.field.enum[0].id, '201');
      return new Response(JSON.stringify({ result: { field: { id: '942' } } }), { status: 200 });
    }
    if (url.endsWith('/crm.item.fields.json')) {
      return new Response(
        JSON.stringify({
          result: { fields: { ufCrm17_dir: { items: [{ ID: '201', VALUE: 'Кирпич' }] } } },
        }),
        { status: 200 },
      );
    }
    throw new Error('Unexpected ' + url);
  };

  const res = await handleCrmCatalog(
    makeReq({
      action: 'delete_enum',
      portalHost: 'smk.bitrix24.ru',
      entityTypeId: 1072,
      fieldCode: 'ufCrm17_dir',
      itemId: '202',
      kind: 'direction',
    }),
    { CAPTURES: kv, BITRIX_WEBHOOK_URL: 'https://smk.bitrix24.ru/rest/1/tok/' },
    cors,
    fetchImpl,
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.removed, { ID: '202', VALUE: 'Кровля' });
  assert.deepEqual(data.shared.listDependencies['10'], ['201']);
});
