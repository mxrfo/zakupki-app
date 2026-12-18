const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CATALOG_SRC = fs.readFileSync(path.join(__dirname, '../src/js/api/catalog.js'), 'utf8');
const INDEX_HTML = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const DEPS_SRC = fs.readFileSync(path.join(__dirname, '../src/js/logic/settings/deps.js'), 'utf8');
const WIZARD_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/forms/wizard.js'), 'utf8');
const SUBMIT_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/forms/submit.js'), 'utf8');

function createBaseContext(overrides = {}) {
  const storage = new Map();
  let savedCount = 0;
  const ctx = {
    window: {},
    document: {
      getElementById() {
        return null;
      },
    },
    localStorage: {
      getItem(k) {
        return storage.has(k) ? storage.get(k) : null;
      },
      setItem(k, v) {
        storage.set(k, String(v));
      },
    },
    CACHE_KEY: 'purchase_app_meta_cache_1088',
    ENTITY_TYPE_ID: 1072,
    actualFields: {
      section: 'ufCrm17_1793345894',
      direction: 'ufCrm17_1793345945',
    },
    fieldDefs: {
      ufCrm17_1793345894: {
        upperName: 'UF_CRM_17_1793345894',
        items: [{ ID: '10', VALUE: 'Стройка' }],
      },
      ufCrm17_1793345945: {
        upperName: 'UF_CRM_17_1793345945',
        items: [{ ID: '201', VALUE: 'Кирпич' }],
      },
    },
    settings: {
      listDependencies: { 10: ['201'] },
      allowManagersCatalogCreate: false,
      catalogUpdatedAt: 0,
    },
    actualRoles: { isAdmin: true, isEcon: false, isManager: false },
    currentRole: 'admin',
    getPortalDomain: () => 'https://smk.bitrix24.ru',
    getApiErrorMessage: (r) => (r && r.error && r.error()) || 'ERR',
    saveSettingsToBoth() {
      savedCount += 1;
    },
    logAction() {},
    showToast() {},
    fetch: async () => {
      throw new Error('unexpected fetch');
    },
    ...overrides,
  };
  ctx.window = ctx;
  ctx._getSavedCount = () => savedCount;
  ctx._storage = storage;
  vm.runInNewContext(CATALOG_SRC, ctx);
  return ctx;
}

test('canCreateCatalogEntry checks admin role vs manager permission flag', () => {
  const adminCtx = createBaseContext({
    actualRoles: { isAdmin: true },
    currentRole: 'admin',
    settings: { listDependencies: {}, allowManagersCatalogCreate: false },
  });
  assert.equal(adminCtx.canCreateCatalogEntry(), true);

  const mgrDisabledCtx = createBaseContext({
    actualRoles: { isAdmin: false, isManager: true },
    currentRole: 'manager',
    settings: { listDependencies: {}, allowManagersCatalogCreate: false },
  });
  assert.equal(mgrDisabledCtx.canCreateCatalogEntry(), false);

  const mgrEnabledCtx = createBaseContext({
    actualRoles: { isAdmin: false, isManager: true },
    currentRole: 'manager',
    settings: { listDependencies: {}, allowManagersCatalogCreate: true },
  });
  assert.equal(mgrEnabledCtx.canCreateCatalogEntry(), true);

  const empCtx = createBaseContext({
    actualRoles: { isAdmin: false, isManager: false },
    currentRole: 'employee',
    settings: { listDependencies: {}, allowManagersCatalogCreate: true },
  });
  assert.equal(empCtx.canCreateCatalogEntry(), false);
});

test('addCatalogEntry uses BX24 userfieldconfig for admin and binds new direction', async () => {
  const bxCalls = [];
  const ctx = createBaseContext({
    BX24: {},
    bx24CallWithTimeout(method, params, cb) {
      bxCalls.push({ method, params });
      if (method === 'userfieldconfig.list') {
        cb({
          error: () => false,
          data: () => ({ fields: [{ id: '942', fieldName: 'UF_CRM_17_1793345945' }] }),
        });
        return;
      }
      if (method === 'userfieldconfig.get') {
        cb({
          error: () => false,
          data: () => ({
            field: {
              id: '942',
              enum: [{ id: '201', value: 'Кирпич', def: 'N', sort: 100 }],
            },
          }),
        });
        return;
      }
      if (method === 'userfieldconfig.update') {
        assert.equal(params.field.enum.length, 2);
        assert.equal(params.field.enum[0].id, '201');
        assert.equal(params.field.enum[1].value, 'Кровля');
        cb({ error: () => false, data: () => ({ field: { id: '942' } }) });
        return;
      }
      if (method === 'crm.item.fields') {
        cb({
          error: () => false,
          data: () => ({
            fields: {
              ufCrm17_1793345894: {
                upperName: 'UF_CRM_17_1793345894',
                items: [{ ID: '10', VALUE: 'Стройка' }],
              },
              ufCrm17_1793345945: {
                upperName: 'UF_CRM_17_1793345945',
                items: [
                  { ID: '201', VALUE: 'Кирпич' },
                  { ID: '202', VALUE: 'Кровля' },
                ],
              },
            },
          }),
        });
      }
    },
  });

  const res = await ctx.addCatalogEntry({
    kind: 'direction',
    value: 'Кровля',
    bindToSectionId: '10',
  });
  assert.equal(res.ok, true);
  assert.equal(res.item.ID, '202');
  assert.deepEqual([...ctx.settings.listDependencies['10']], ['201', '202']);
  assert.equal(ctx._getSavedCount(), 1);
  assert.deepEqual(
    bxCalls.map((c) => c.method),
    ['userfieldconfig.list', 'userfieldconfig.get', 'userfieldconfig.update', 'crm.item.fields'],
  );
});

test('addCatalogEntry delegates manager creation to Worker /crm/catalog and updates local catalog', async () => {
  const workerRequests = [];
  const ctx = createBaseContext({
    actualRoles: { isAdmin: false, isManager: true },
    currentRole: 'manager',
    settings: {
      listDependencies: { 10: ['201'] },
      allowManagersCatalogCreate: true,
      catalogUpdatedAt: 100,
    },
    zakupkiWorkerFetch: async (pathUrl, init) => {
      const body = JSON.parse(init.body);
      workerRequests.push({ pathUrl, body });
      return new Response(
        JSON.stringify({
          ok: true,
          alreadyExists: false,
          item: { ID: '11', VALUE: 'Мебель' },
          fields: {
            ufCrm17_1793345894: {
              upperName: 'UF_CRM_17_1793345894',
              items: [
                { ID: '10', VALUE: 'Стройка' },
                { ID: '11', VALUE: 'Мебель' },
              ],
            },
          },
          shared: {
            listDependencies: { 10: ['201'] },
            allowManagersCatalogCreate: true,
            updatedAt: 500,
          },
        }),
        { status: 200 },
      );
    },
  });

  const res = await ctx.addCatalogEntry({ kind: 'section', value: 'Мебель' });
  assert.equal(res.item.ID, '11');
  assert.equal(workerRequests.length, 1);
  assert.equal(workerRequests[0].pathUrl, '/crm/catalog');
  assert.equal(workerRequests[0].body.action, 'add_enum');
  assert.equal(ctx.fieldDefs.ufCrm17_1793345894.items.length, 2);
  assert.equal(ctx.settings.catalogUpdatedAt, 500);
});

test('UI wiring for Settings deps panel and Form inline catalog creation is complete', () => {
  assert.match(INDEX_HTML, /src="src\/js\/api\/catalog\.js"/);
  assert.match(INDEX_HTML, /id="deps-new-section"/);
  assert.match(INDEX_HTML, /id="deps-new-direction"/);
  assert.match(INDEX_HTML, /id="set-allow-mgr-catalog"/);
  assert.match(INDEX_HTML, /id="deps-directions-manage"/);
  assert.match(INDEX_HTML, /id="btn-inline-add-section"/);
  assert.match(INDEX_HTML, /id="btn-inline-add-direction"/);
  assert.doesNotMatch(INDEX_HTML, /id="btn-save-create"[\s\S]{0,80}display:\s*none/);
  assert.match(DEPS_SRC, /handleAdminAddCatalog/);
  assert.match(DEPS_SRC, /handleAdminDeleteCatalog/);
  assert.match(DEPS_SRC, /handleDepsSyncClick/);
  assert.match(WIZARD_SRC, /toggleInlineCatalogForm/);
  assert.match(WIZARD_SRC, /submitInlineCatalogForm/);
  assert.match(WIZARD_SRC, /syncCreateCatalogButtons/);
  assert.match(WIZARD_SRC, /if\s*\(save\)\s*save\.style\.display\s*=\s*''/);
  assert.match(SUBMIT_SRC, /rawShortDesc \|\| firstItemName \|\| combinedText/);
});

test('deleteCatalogEntry is restricted to admin and removes item + dependency', async () => {
  const mgrCtx = createBaseContext({
    actualRoles: { isAdmin: false, isManager: true },
    currentRole: 'manager',
    settings: { listDependencies: { 10: ['201'] }, allowManagersCatalogCreate: true },
  });
  await assert.rejects(
    () => mgrCtx.deleteCatalogEntry({ kind: 'direction', itemId: '201' }),
    /только администратору/,
  );

  const bxCalls = [];
  const adminCtx = createBaseContext({
    BX24: {},
    fieldDefs: {
      ufCrm17_1793345894: {
        upperName: 'UF_CRM_17_1793345894',
        items: [{ ID: '10', VALUE: 'Стройка' }],
      },
      ufCrm17_1793345945: {
        upperName: 'UF_CRM_17_1793345945',
        items: [
          { ID: '201', VALUE: 'Кирпич' },
          { ID: '202', VALUE: 'Кровля' },
        ],
      },
    },
    settings: {
      listDependencies: { 10: ['201', '202'] },
      allowManagersCatalogCreate: false,
      catalogUpdatedAt: 0,
    },
    bx24CallWithTimeout(method, params, cb) {
      bxCalls.push({ method, params });
      if (method === 'userfieldconfig.list') {
        cb({
          error: () => false,
          data: () => ({ fields: [{ id: '942', fieldName: 'UF_CRM_17_1793345945' }] }),
        });
        return;
      }
      if (method === 'userfieldconfig.get') {
        cb({
          error: () => false,
          data: () => ({
            field: {
              id: '942',
              enum: [
                { id: '201', value: 'Кирпич', def: 'N', sort: 100 },
                { id: '202', value: 'Кровля', def: 'N', sort: 200 },
              ],
            },
          }),
        });
        return;
      }
      if (method === 'userfieldconfig.update') {
        assert.equal(params.field.enum.length, 1);
        assert.equal(params.field.enum[0].id, '201');
        cb({ error: () => false, data: () => ({ field: { id: '942' } }) });
        return;
      }
      if (method === 'crm.item.fields') {
        cb({
          error: () => false,
          data: () => ({
            fields: {
              ufCrm17_1793345945: {
                upperName: 'UF_CRM_17_1793345945',
                items: [{ ID: '201', VALUE: 'Кирпич' }],
              },
            },
          }),
        });
      }
    },
  });

  const res = await adminCtx.deleteCatalogEntry({ kind: 'direction', itemId: '202' });
  assert.equal(res.ok, true);
  assert.deepEqual({ ...res.removed }, { ID: '202', VALUE: 'Кровля' });
  assert.deepEqual([...adminCtx.settings.listDependencies['10']], ['201']);
  assert.equal(bxCalls.length, 4);
});
