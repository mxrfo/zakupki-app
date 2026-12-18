const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function read(rel) {
  return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
}

test('state.js defaults currentRole to employee (fail-closed)', () => {
  const src = read('src/js/core/state.js');
  assert.match(src, /let currentRole = 'employee';/);
});

test('advanced.js enforces HTTPS workerUrl, calls /ping with AbortController, strips proto keys, and blocks non-admin import', async () => {
  const src = read('src/js/logic/settings/advanced.js');
  const fetched = [];
  const toasts = [];
  const elements = {
    'set-worker-url': { value: 'https://custom.workers.dev' },
    'admin-worker-health-status': { textContent: '', className: '' },
  };
  const sandbox = {
    console,
    Date,
    URL,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    AbortController,
    setTimeout,
    clearTimeout,
    actualRoles: { isAdmin: false },
    settings: { workerUrl: '' },
    document: { getElementById: (id) => elements[id] || null, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, removeItem: () => {} },
    showToast: (msg, lvl) => toasts.push({ msg, lvl }),
    logAction: () => {},
    fetch: async (url, init) => {
      fetched.push({ url, hasSignal: Boolean(init && init.signal) });
      return { ok: true, status: 200 };
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);

  const adv = sandbox.window.AdminSettingsAdvanced;
  assert.equal(adv.sanitizeWorkerUrl('http://insecure.example.com'), '');
  assert.equal(adv.sanitizeWorkerUrl('https://user:pass@evil.example'), '');
  assert.equal(
    adv.sanitizeWorkerUrl('https://safe-worker.example.workers.dev/'),
    'https://safe-worker.example.workers.dev',
  );

  const polluted = adv.parseSettingsImportJson(
    '{"settings":{"mapping":{"__proto__":"evil","constructor":"evil","comment":"ufCrm17_COMM"}}}',
  );
  assert.equal(polluted.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(polluted.settings.mapping, '__proto__'), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(polluted.settings.mapping, 'constructor'),
    false,
  );
  assert.equal(polluted.settings.mapping.comment, 'ufCrm17_COMM');

  await sandbox.checkWorkerHealth();
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].url, 'https://custom.workers.dev/ping');
  assert.equal(fetched[0].hasSignal, true);

  const fileInput = { files: [{ name: 's.json' }], value: 'x' };
  sandbox.importSettingsJson(fileInput);
  assert.equal(fileInput.value, '');
  assert.match(toasts[toasts.length - 1].msg, /только администратору/i);
});

test('non-admin cannot call simulateRole, toggleTestMode, changeScenario, runScenarioAfterCreate, openAdminPanel, saveSettings, or silent stage changes', () => {
  const rolesSrc = read('src/js/logic/roles.js');
  const scenariosSrc = read('src/js/api/scenarios.js');
  const coreSettingsSrc = read('src/js/logic/settings/core.js');
  const actionsSrc = read('src/js/logic/actions.js');

  const calls = [];
  const toasts = [];
  const sandbox = {
    console,
    localStorage: { setItem: () => calls.push('ls'), getItem: () => null },
    actualRoles: { isAdmin: false, isEcon: false, isManager: true },
    currentRole: 'employee',
    currentUser: { ID: 10 },
    isTestMode: false,
    currentScenario: 'none',
    settings: { econDepts: [], deptHeads: {}, deptShortNames: {}, visibleDepts: [] },
    departments: [],
    items: [{ id: 1, stageId: 'DT1072_65:NEW' }],
    spStages: { DT1072_65: { name: 'Test' } },
    scenarioRunning: {},
    document: { getElementById: () => ({ value: '' }), querySelectorAll: () => [] },
    showToast: (m) => toasts.push(m),
    logAction: () => {},
    render: () => calls.push('render'),
    BX24: { callMethod: () => calls.push('bx24') },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(rolesSrc, sandbox);
  vm.runInContext(scenariosSrc, sandbox);
  vm.runInContext(coreSettingsSrc, sandbox);
  vm.runInContext(actionsSrc, sandbox);

  sandbox.simulateRole('admin');
  assert.equal(sandbox.currentRole, 'employee');

  sandbox.toggleTestMode(true);
  assert.equal(sandbox.isTestMode, false);

  sandbox.changeScenario('upload');
  assert.equal(sandbox.currentScenario, 'none');

  sandbox.isTestMode = true;
  sandbox.currentScenario = 'upload';
  sandbox.runScenarioAfterCreate(1);

  sandbox.openAdminPanel();
  sandbox.saveSettings();
  sandbox.openStageModal(1);
  sandbox.changePurchaseStageSilent(1, 'DT1072_65:NEW');

  assert.equal(calls.filter((c) => c === 'bx24' || c === 'ls').length, 0);
  assert.ok(toasts.length >= 5);
});

test('api/core.js rejects non-Bitrix DOMAIN parameter and attacker subdomains', () => {
  const src = read('src/js/api/core.js');
  const makeCtx = (search, referrer = '', bx24 = undefined) => {
    const ctx = {
      URL,
      BX24: bx24,
      window: {
        location: { search, origin: 'https://cdn-ru.bitrix24.ru', hostname: 'cdn-ru.bitrix24.ru' },
      },
      document: { referrer },
    };
    ctx.window.window = ctx.window;
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    return ctx;
  };

  assert.equal(makeCtx('?DOMAIN=evil.com').getPortalDomain(), '');
  assert.equal(makeCtx('?DOMAIN=bitrix24.evil.com').getPortalDomain(), '');
  assert.equal(
    makeCtx('?DOMAIN=portal.bitrix24.ru/path#x').getPortalDomain(),
    'https://portal.bitrix24.ru',
  );
  assert.equal(
    makeCtx('', 'https://smk.bitrix24.ru/stream/').getPortalDomain(),
    'https://smk.bitrix24.ru',
  );

  const authCtx = makeCtx('', '', {
    getDomain: () => 'smk.bitrix24.ru',
    getAuth: () => ({ access_token: 'tok-xyz' }),
  });
  assert.deepEqual(
    { ...authCtx.getWorkerAuthHeaders() },
    { 'X-Bitrix-Domain': 'smk.bitrix24.ru', 'X-Bitrix-Auth': 'tok-xyz' },
  );
});

test('positions.js openLink blocks unsafe URL schemes and wizard.js avoids innerHTML option injection', () => {
  const posSrc = read('src/js/ui/forms/positions.js');
  const wizSrc = read('src/js/ui/forms/wizard.js');
  const opened = [];
  const toasts = [];
  const ctx = {
    window: { open: (u) => opened.push(u) },
    isSafeHttpUrl: (u) => /^https?:\/\//i.test(String(u || '').trim()),
    showToast: (m) => toasts.push(m),
  };
  vm.createContext(ctx);
  vm.runInContext(posSrc, ctx);

  ctx.openLink({ disabled: false, dataset: { url: 'javascript:alert(1)' } });
  ctx.openLink({ disabled: false, dataset: { url: 'file:///C:/Windows/System32/calc.exe' } });
  assert.equal(opened.length, 0);
  assert.equal(toasts.length, 2);

  ctx.openLink({ disabled: false, dataset: { url: 'https://ozon.ru/product/123' } });
  assert.deepEqual(opened, ['https://ozon.ru/product/123']);

  assert.equal(/deptSelect\.innerHTML\s*\+=/.test(wizSrc), false);
});

test('capture-bridge.js ignores http origins & arbitrary localStorage worker overrides, prefers configured LINK_PARSER_WORKER_URL', () => {
  const src = read('src/js/ui/parsers/capture-bridge.js');
  const ctx = {
    URL,
    console,
    Date,
    Math,
    document: { getElementById: () => null, addEventListener: () => {} },
    localStorage: {
      getItem: (k) =>
        k === 'zakupki.worker.active_origin.v1' ? 'https://evil-attacker.example' : null,
      setItem: () => {},
      removeItem: () => {},
    },
    window: {
      LINK_PARSER_WORKER_URL: 'https://custom.workers.dev',
      addEventListener: () => {},
    },
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);

  assert.equal(ctx.window.getZakupkiWorkerOrigin(), 'https://custom.workers.dev');

  const httpCtx = {
    URL,
    console,
    Date,
    Math,
    document: { getElementById: () => null, addEventListener: () => {} },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    window: {
      LINK_PARSER_WORKER_URL: 'http://downgraded.workers.dev',
      addEventListener: () => {},
    },
  };
  httpCtx.window.window = httpCtx.window;
  vm.createContext(httpCtx);
  vm.runInContext(src, httpCtx);
  assert.equal(
    httpCtx.window.getZakupkiWorkerOrigin(),
    'https://zakupki-proxy.artemgvardin1.workers.dev',
  );
});

test('utils.js logAction passes messages through sanitizeErrorText', () => {
  const src = read('src/js/core/utils.js');
  const logs = [];
  const ctx = {
    window: {},
    console: { log: (s) => logs.push(s) },
    Date,
    document: { getElementById: () => null },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);

  ctx.logAction('fetch https://portal.bitrix24.ru/rest?auth=supersecret123456', 'error');
  assert.equal(logs[0].includes('supersecret123456'), false);
  assert.match(logs[0], /auth=\[REDACTED\]/);
});
