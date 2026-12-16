const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const INIT_SOURCE = fs.readFileSync(require.resolve('../../src/js/core/init.js'), 'utf8');

function makeLocalStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    _store: store,
  };
}

// Загружает init.js в изолированный контекст с заглушками окружения.
// Возвращает sandbox (глобалы + объявленные функции) и журналы вызовов.
function loadInit(options = {}) {
  const logs = [];
  const bx24Calls = [];
  let clearBotCacheCalls = 0;

  const sandbox = {
    window: {
      addEventListener: () => {},
      location: { search: '', href: 'https://portal.example/apps/test.html' },
    },
    document: {
      addEventListener: () => {},
      getElementById: () => null,
    },
    localStorage: makeLocalStorage(options.localStorage || {}),
    console,
    URLSearchParams,
    settings: options.settings || { chatId: '', botId: '', clientId: '' },
    actualRoles: { isAdmin: options.isAdmin === true, isEcon: false, isManager: false },
    APP_BUILD_ID: options.appBuildId || 'new-build',
    logAction: (message, level) => logs.push({ message, level }),
    showToast: () => {},
    getApiErrorMessage: () => 'ACCESS_DENIED',
    clearBotCache: () => {
      clearBotCacheCalls += 1;
    },
    BX24: {
      getAuth: () => (options.clientId ? { client_id: options.clientId } : {}),
      callMethod: (method, params, callback) => {
        bx24Calls.push({ method, params });
        if (method === 'app.option.get') {
          const settingsValue = options.appOptionSettings;
          callback({
            error: () => null,
            data: () => (settingsValue ? { settings: settingsValue } : {}),
          });
        } else if (method === 'app.option.set') {
          callback({ error: () => (options.appOptionSetError ? 'ACCESS_DENIED' : null) });
        }
      },
    },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(INIT_SOURCE, sandbox);
  return {
    sandbox,
    logs,
    bx24Calls,
    getClearBotCacheCalls: () => clearBotCacheCalls,
    appOptionSetCalls: () => bx24Calls.filter((c) => c.method === 'app.option.set'),
  };
}

test('restoreEmptySettingsFields fills empty chatId/botId/clientId from backup', () => {
  const { sandbox } = loadInit();
  assert.equal(
    typeof sandbox.restoreEmptySettingsFields,
    'function',
    'restoreEmptySettingsFields must be a pure merge helper in init.js',
  );
  const target = { chatId: '', botId: '   ', clientId: '', other: 'keep' };
  const backup = { chatId: 'chat-123', botId: '42', clientId: 'client-backup', other: 'changed' };
  sandbox.restoreEmptySettingsFields(target, backup);
  assert.deepEqual(target, {
    chatId: 'chat-123',
    botId: '42',
    clientId: 'client-backup',
    other: 'keep',
  });
});

test('restoreEmptySettingsFields never overwrites non-empty values and ignores empty backup', () => {
  const { sandbox } = loadInit();
  const target = { chatId: 'live-chat', botId: '', clientId: 'live-client' };
  sandbox.restoreEmptySettingsFields(target, {
    chatId: 'stale-chat',
    botId: '',
    clientId: 'stale-client',
  });
  assert.deepEqual(target, { chatId: 'live-chat', botId: '', clientId: 'live-client' });
});

test('loadSettingsWithFallback restores empty chatId/botId from local backup when app.option is valid', async () => {
  const { sandbox } = loadInit({
    settings: { chatId: '', botId: '', clientId: '' },
    appOptionSettings: JSON.stringify({ chatId: '', clientId: 'live-client' }),
    localStorage: {
      purchase_settings_backup: JSON.stringify({
        chatId: 'chat-123',
        botId: '42',
        clientId: 'backup-client',
      }),
    },
  });
  await sandbox.loadSettingsWithFallback();
  assert.equal(sandbox.settings.chatId, 'chat-123');
  assert.equal(sandbox.settings.botId, '42');
  // Непустое значение из app.option не перетирается backup-значением.
  assert.equal(sandbox.settings.clientId, 'live-client');
});

test('syncClientIdAndBuild updates lastBuildId without clearing bot cache', () => {
  const ctx = loadInit({
    isAdmin: true,
    appBuildId: 'new-build',
    clientId: 'client-1',
    settings: { clientId: 'client-1', lastBuildId: 'old-build', chatId: 'chat-1' },
  });
  ctx.sandbox.syncClientIdAndBuild();
  assert.equal(ctx.getClearBotCacheCalls(), 0, 'clearBotCache must not run on build change');
  assert.equal(ctx.sandbox.settings.lastBuildId, 'new-build');
});

test('saveSettingsToBoth for non-admin writes only localStorage and logs unavailable once', () => {
  const ctx = loadInit({ isAdmin: false, settings: { chatId: 'chat-1', botId: '7' } });
  ctx.sandbox.saveSettingsToBoth();
  ctx.sandbox.saveSettingsToBoth();
  assert.equal(
    ctx.appOptionSetCalls().length,
    0,
    'non-admin must not attempt app.option.set (ACCESS_DENIED spam)',
  );
  const backup = JSON.parse(ctx.sandbox.localStorage.getItem('purchase_settings_backup'));
  assert.equal(backup.chatId, 'chat-1');
  const unavailableLogs = ctx.logs.filter((l) => /недоступн/i.test(l.message));
  assert.equal(unavailableLogs.length, 1, 'unavailable shared write logged exactly once');
});

test('saveSettingsToBoth for admin still writes to app.option', () => {
  const ctx = loadInit({ isAdmin: true, settings: { chatId: 'chat-1' } });
  ctx.sandbox.saveSettingsToBoth();
  assert.equal(ctx.appOptionSetCalls().length, 1);
  const backup = JSON.parse(ctx.sandbox.localStorage.getItem('purchase_settings_backup'));
  assert.equal(backup.chatId, 'chat-1');
});
