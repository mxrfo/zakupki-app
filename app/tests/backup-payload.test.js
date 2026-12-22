const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKUP_SRC = fs.readFileSync(
  path.join(__dirname, '../src/js/logic/settings/backup.js'),
  'utf8',
);

function createContext(overrides = {}) {
  const ctx = {
    window: {},
    document: {
      getElementById() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    },
    settings: {
      entityTypeId: 1072,
      categoryId: 65,
      clientId: 'my-client-secret',
      botId: '9',
      mapping: { section: 'ufCrm17_section' },
    },
    items: [
      { id: 1, title: 'Закупка А', stageId: 'DT1072_1:NEW', categoryId: 65 },
      { id: 2, title: 'Закупка Б', stageId: 'DT1072_1:NEW', categoryId: 65 },
    ],
    ENTITY_TYPE_ID: 1072,
    currentCategoryId: 65,
    actualFields: { section: 'ufCrm17_section' },
    URL,
    getPortalDomain: () => 'https://smk.bitrix24.ru',
    logAction() {},
    showToast() {},
    fetch: async () => {
      throw new Error('unexpected fetch');
    },
    ...overrides,
  };
  ctx.window = ctx;
  vm.runInNewContext(BACKUP_SRC, ctx);
  return ctx;
}

test('buildBackupPayload builds contract payload, counts items and strips clientSecret', () => {
  const ctx = createContext();
  const payload = ctx.buildBackupPayload('app-now');
  assert.equal(payload.format, 'zakupki-backup');
  assert.equal(payload.formatVersion, 1);
  assert.equal(payload.source, 'app-now');
  assert.equal(payload.portalHost, 'smk.bitrix24.ru');
  assert.equal(payload.entityTypeId, 1072);
  assert.equal(payload.categoryId, 65);
  assert.equal(payload.items.length, 2);
  assert.deepEqual({ ...payload.counts }, { items: 2 });
  assert.match(
    ctx.ZakupkiBackup.backupFileName(new Date('2026-12-22T08:05:00')),
    /^zakupki-backup-20261222-0805\.json$/,
  );
  assert.equal(payload.settings.clientSecret, undefined);
  assert.equal(payload.settings.clientId, 'my-client-secret');
  assert.ok(payload.settings.actualFields === undefined);
});

test('validateBackupPayload accepts a payload produced by buildBackupPayload', () => {
  const ctx = createContext();
  const res = ctx.validateBackupPayload(ctx.buildBackupPayload('manual-export'));
  assert.equal(res.ok, true);
  assert.deepEqual([...res.errors], []);
});

test('validateBackupPayload rejects wrong format and formatVersion', () => {
  const ctx = createContext();
  const badFormat = ctx.validateBackupPayload({ ...ctx.buildBackupPayload('x'), format: 'other' });
  assert.equal(badFormat.ok, false);
  assert.ok(badFormat.errors.length > 0);

  const badVersion = ctx.validateBackupPayload({
    ...ctx.buildBackupPayload('x'),
    formatVersion: 2,
  });
  assert.equal(badVersion.ok, false);
  assert.ok(badVersion.errors.length > 0);
});

test('validateBackupPayload rejects non-object, bad items and bad settings', () => {
  const ctx = createContext();
  const base = ctx.buildBackupPayload('x');

  assert.equal(ctx.validateBackupPayload(null).ok, false);
  assert.equal(ctx.validateBackupPayload('{}').ok, false);
  assert.equal(ctx.validateBackupPayload({ ...base, items: 'nope' }).ok, false);
  assert.equal(ctx.validateBackupPayload({ ...base, items: [null] }).ok, false);
  assert.equal(ctx.validateBackupPayload({ ...base, items: [{ stageId: 'X' }] }).ok, false);
  assert.equal(ctx.validateBackupPayload({ ...base, settings: [] }).ok, false);
});

test('pickImportableFields keeps only known CRM fields', () => {
  const ctx = createContext();
  const fields = ctx.pickImportableFields({
    id: 5,
    title: 'Закупка',
    stageId: 'DT1072_1:NEW',
    categoryId: 65,
    createdTime: '2026-01-01T00:00:00+03:00',
    updatedTime: '2026-01-01T00:00:00+03:00',
    ufCrm17_section: '10',
    ufCrm17_unknown: 'drop me',
  });
  assert.deepEqual(
    { ...fields },
    {
      title: 'Закупка',
      stageId: 'DT1072_1:NEW',
      categoryId: 65,
      ufCrm17_section: '10',
    },
  );
});
