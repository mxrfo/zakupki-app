const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

const EMOJI_RE = /\p{Extended_Pictographic}/u;

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  let depth = 0;
  let seen = false;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') {
      depth += 1;
      seen = true;
    } else if (source[i] === '}') {
      depth -= 1;
    }
    if (seen && depth === 0) return source.slice(start, i + 1);
  }
  assert.fail(`${name} must have balanced braces`);
}

test('config.js содержит безопасные дефолты для Workflow, Комментариев, UI, Уведомлений и Worker', () => {
  const configSrc = read('src', 'js', 'core', 'config.js');
  const sandbox = { window: { location: { href: 'https://example.test/app' } } };
  vm.createContext(sandbox);
  vm.runInContext(`${configSrc}\nthis.__settings = settings;`, sandbox);
  const s = sandbox.__settings;

  assert.equal(s.allowSelfClaim, true);
  assert.equal(s.selfClaimCloseHeadTask, true);
  assert.equal(s.selfClaimCreateSborTask, false);
  assert.equal(s.selfClaimNotifyGroup, false);
  assert.equal(s.commentCollapseChars, 140);
  assert.equal(s.commentCollapseLines, 2);
  assert.equal(s.allowAdminEditComments, false);
  assert.equal(s.defaultView, 'table');
  assert.equal(s.tablePageSize, 10);
  assert.equal(s.hideClosedByDefault, true);
  assert.equal(s.notificationsSilentMode, false);
  assert.equal(s.personalNotificationsEnabled, true);
  assert.equal(s.groupNotificationsEnabled, true);
  assert.equal(typeof s.groupStatusEnabledKinds, 'object');
  assert.equal(s.groupStatusEnabledKinds.assigned, true);
  assert.equal(s.workerUrl, '');
});

test('CommentHistory поддерживает настраиваемый порог сворачивания и право правки админом', () => {
  const ch = require('../src/js/core/comment-history.js');

  assert.equal(ch.isLongComment('А'.repeat(60), { maxChars: 50, maxLines: 2 }), true);
  assert.equal(ch.isLongComment('А'.repeat(60), { maxChars: 100, maxLines: 2 }), false);
  assert.equal(ch.isLongComment('1\n2', { maxChars: 140, maxLines: 1 }), true);

  const entry = { authorId: '200', isLegacy: false };
  assert.equal(
    ch.canEditCommentEntry(entry, { ID: '175' }, { isAdmin: true, allowAdminEdit: false }),
    false,
  );
  assert.equal(
    ch.canEditCommentEntry(entry, { ID: '175' }, { isAdmin: true, allowAdminEdit: true }),
    true,
  );
  assert.equal(
    ch.canEditCommentEntry(entry, { ID: '175' }, { isAdmin: false, allowAdminEdit: true }),
    false,
  );
  assert.equal(
    ch.canEditCommentEntry(
      { authorId: '200', isLegacy: true },
      { ID: '175' },
      { isAdmin: true, allowAdminEdit: true },
    ),
    false,
  );

  // editCommentEntry принимает allowAdminEdit и записывает editedBy админа
  const seed = ch.appendStageComment('', '', {
    stageId: 'ST5',
    stageCode: 'ST-05',
    stageName: 'Загрузка счёта',
    authorId: '200',
    authorName: 'Ксения',
    text: 'Исходный текст',
    now: '2026-12-18T09:00:00.000Z',
  });
  const adminEdit = ch.editCommentEntry(
    seed.serialized,
    seed.entry.id,
    'Поправил админ',
    { ID: '175', name: 'Админ', isAdmin: true, allowAdminEdit: true },
    'ST5',
    '2026-12-18T10:00:00.000Z',
  );
  assert.equal(adminEdit.ok, true);
  assert.equal(adminEdit.entry.text, 'Поправил админ');
  assert.equal(adminEdit.entry.revisions[0].editedBy, '175');
});

test('allowSelfClaim=false скрывает takeInWork и блокирует takePurchaseInWork; тумблеры задач и чата работают', async () => {
  const renderSrc = read('src', 'js', 'ui', 'render.js');
  const rules = { Math, console: { warn() {} } };
  vm.createContext(rules);
  vm.runInContext(extractFunction(renderSrc, 'itemVisibleInTab'), rules);
  vm.runInContext(extractFunction(renderSrc, 'purchaseActionFlags'), rules);

  const sentItem = { id: 101, createdBy: '55', stageId: 'st1', DEPT: ['10'], TASK_V: '501' };
  const empCtxOff = {
    currentUser: { ID: '1', UF_DEPARTMENT: ['10'] },
    currentRole: 'employee',
    tab: 'inbox',
    spStages: { st1: { name: 'Создание запроса' } },
    settings: { allowSelfClaim: false, deptHeads: {}, deptManagers: {}, visibleDepts: [] },
    departments: [{ ID: '10', NAME: 'Отдел 10', UF_HEAD: '9' }],
    actualFields: { dept: 'DEPT', manager: 'MANAGER', taskVyborSotr: 'TASK_V' },
  };
  assert.equal(rules.itemVisibleInTab('inbox', sentItem, empCtxOff), false);
  assert.equal(rules.purchaseActionFlags(sentItem, empCtxOff).takeInWork, false);

  // Руководитель при allowSelfClaim=false всё ещё видит заявку во Входящих для назначения
  const headCtxOff = {
    ...empCtxOff,
    currentUser: { ID: '9', UF_DEPARTMENT: ['10'] },
    currentRole: 'head',
  };
  assert.equal(rules.itemVisibleInTab('inbox', sentItem, headCtxOff), true);
  assert.equal(rules.purchaseActionFlags(sentItem, headCtxOff).assignExecutor, true);
  assert.equal(rules.purchaseActionFlags(sentItem, headCtxOff).takeInWork, false);

  // Проверка тумблеров takePurchaseInWork (selfClaimCreateSborTask + selfClaimNotifyGroup)
  const executorSrc = read('src', 'js', 'ui', 'modals', 'executor.js');
  const calls = [];
  let groupNotified = 0;
  const item = { id: 404, stageId: 'ST1', DEPT: ['10'], MANAGER: [], TASK_V: '800' };
  const execSandbox = {
    console,
    setTimeout,
    clearTimeout,
    Promise,
    ENTITY_TYPE_ID: 1072,
    systemUserId: 1,
    settings: {
      allowSelfClaim: true,
      selfClaimCloseHeadTask: false,
      selfClaimCreateSborTask: true,
      selfClaimNotifyGroup: true,
    },
    items: [item],
    currentUser: { ID: '42', NAME: 'Иван', LAST_NAME: 'Петров' },
    userNames: { 42: 'Иван Петров' },
    actualFields: { manager: 'MANAGER', dept: 'DEPT', taskVyborSotr: 'TASK_V', taskSbor: 'TASK_S' },
    spStages: {
      ST1: { id: 'ST1', name: 'Создание запроса' },
      ST2: { id: 'ST2', name: 'Сбор данных' },
    },
    getStageIdByName: (n) => (String(n).includes('сбор данных') ? 'ST2' : ''),
    getShortDesc: () => 'Тест',
    resolveDeptHeadId: () => 9,
    showToast: () => {},
    logAction: () => {},
    loadAllData: () => {},
    groupStatusNotify: () => {
      groupNotified += 1;
    },
    getApiErrorMessage: () => 'err',
    BX24: {
      callMethod: (method, params, cb) => {
        calls.push({ method, params });
        if (method === 'crm.item.get') cb({ error: () => false, data: () => ({ item }) });
        else if (method === 'crm.item.update') cb({ error: () => false, data: () => ({}) });
        else if (method === 'tasks.task.add')
          cb({ error: () => false, data: () => ({ task: { id: 999 } }) });
      },
    },
    document: { getElementById: () => null },
  };
  execSandbox.window = execSandbox;
  vm.createContext(execSandbox);
  vm.runInContext(executorSrc, execSandbox);

  const ok = await execSandbox.takePurchaseInWork(404);
  assert.equal(ok, true);
  assert.equal(
    calls.some((c) => c.method === 'tasks.task.update'),
    false,
    'selfClaimCloseHeadTask=false не закрывает задачу',
  );
  assert.equal(
    calls.some((c) => c.method === 'tasks.task.add'),
    true,
    'selfClaimCreateSborTask=true создаёт задачу сбора',
  );
  assert.equal(groupNotified, 1, 'selfClaimNotifyGroup=true отправляет групповой статус');
});

test('уведомления уважают silentMode, personal/group тумблеры и groupStatusEnabledKinds (тест-отправка не блокируется)', () => {
  const botSrc = read('src', 'js', 'api', 'bot.js');
  const gsSrc = read('src', 'js', 'api', 'group-status.js');
  const botCalls = [];
  const gsSandbox = {
    console,
    settings: {
      notificationsSilentMode: false,
      personalNotificationsEnabled: true,
      groupNotificationsEnabled: true,
      groupStatusEnabledKinds: { assigned: false, approved: true },
    },
    actualFields: {},
    buildTitle: (t) => t,
    getShortDesc: () => 'Тест',
    getCreatorInfo: () => ({ id: '1', name: 'Автор' }),
    getMgrInfo: () => ({ id: '2', name: 'Менеджер' }),
    resolveDeptHeadId: () => 3,
    greetUser: () => 'Привет',
    parseAmount: () => 0,
    logAction: () => {},
    notifyGroupStatus: (title) => botCalls.push(title),
  };
  gsSandbox.window = gsSandbox;
  vm.createContext(gsSandbox);
  vm.runInContext(gsSrc, gsSandbox);

  // assigned отключено -> не шлём
  gsSandbox.groupStatusNotify({ id: 1, stageId: 'ST2' }, 'assigned');
  assert.equal(botCalls.length, 0);

  // approved включено -> шлём
  gsSandbox.groupStatusNotify({ id: 1, stageId: 'ST5' }, 'approved');
  assert.equal(botCalls.length, 1);

  // silentMode=true -> блокирует даже approved
  gsSandbox.settings.notificationsSilentMode = true;
  gsSandbox.groupStatusNotify({ id: 1, stageId: 'ST5' }, 'approved');
  assert.equal(botCalls.length, 1);

  // Проверка хелпера в bot.js (в том числе пропуск тестовых отправок в тихом режиме)
  assert.match(botSrc, /function isBotNotificationSuppressed\(/);
  const botSandbox = {
    settings: {
      notificationsSilentMode: true,
      personalNotificationsEnabled: false,
      groupNotificationsEnabled: false,
    },
  };
  vm.createContext(botSandbox);
  vm.runInContext(extractFunction(botSrc, 'isBotNotificationSuppressed'), botSandbox);
  assert.equal(botSandbox.isBotNotificationSuppressed('personal', 'notify_1'), true);
  assert.equal(botSandbox.isBotNotificationSuppressed('personal', 'test_175_123'), false);
  assert.equal(botSandbox.isBotNotificationSuppressed('group', 'test_group_175_123'), false);
});

test('advanced.js экспортирует/импортирует настройки JSON безопасно, проверяет Worker и без эмодзи', () => {
  const advSrc = read('src', 'js', 'logic', 'settings', 'advanced.js');
  assert.equal(EMOJI_RE.test(advSrc), false, 'В advanced.js не должно быть эмодзи');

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
    APP_BUILD_ID: 'abc1234',
    settings: {
      entityTypeId: 1072,
      categoryId: 65,
      allowSelfClaim: true,
      workerUrl: 'https://my-worker.example.workers.dev',
      mapping: { comment: 'ufCrm17_COMM' },
    },
    DEFAULT_MAPPING: { comment: 'ufCrm17_COMM', commentHistory: '' },
    fieldDefs: { ufCrm17_COMM: { title: 'Комментарий' } },
    localStorage: { getItem: () => null, removeItem: () => {} },
    document: { getElementById: () => null, querySelectorAll: () => [] },
    showToast: () => {},
    logAction: () => {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(advSrc, sandbox);

  const adv = sandbox.window.AdminSettingsAdvanced;
  assert.ok(adv);

  const exported = adv.buildSettingsExportJson(sandbox.settings);
  const parsed = adv.parseSettingsImportJson(exported);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.settings.entityTypeId, 1072);
  assert.equal(parsed.settings.workerUrl, 'https://my-worker.example.workers.dev');

  // Невалидный JSON и опасный workerUrl (javascript:) отклоняются
  assert.equal(adv.parseSettingsImportJson('not json').ok, false);
  const badUrl = adv.parseSettingsImportJson(
    JSON.stringify({ settings: { workerUrl: 'javascript:alert(1)' } }),
  );
  assert.equal(badUrl.ok, true);
  assert.equal(badUrl.settings.workerUrl, '');
});

test('админка в index.html, crm.js, nova-port/app.js и utils.js содержит все новые вкладки и контролы', () => {
  const html = read('src', 'index.html');
  const crmSrc = read('src', 'js', 'logic', 'settings', 'crm.js');
  const appSrc = read('src', 'js', 'ui', 'nova-port', 'app.js');
  const utilsSrc = read('src', 'js', 'core', 'utils.js');

  assert.ok(html.includes('data-tab="workflow"'));
  assert.ok(html.includes('data-panel="workflow"'));
  assert.ok(html.includes('id="set-allow-self-claim"'));
  assert.ok(html.includes('id="set-comment-collapse-chars"'));
  assert.ok(html.includes('id="set-worker-url"'));
  assert.ok(html.includes('id="admin-diagnostics-strip"'));
  assert.ok(html.includes('id="set-notify-silent"'));
  assert.ok(html.includes('id="bot-group-events-grid"'));
  assert.ok(html.includes('id="crm-mapping-search"'));
  assert.ok(html.includes('id="crm-mapping-only-missing"'));
  assert.ok(html.includes('id="logs-level-filter"'));
  assert.ok(html.includes('copyLogsToClipboard()'));
  assert.ok(html.includes('exportSettingsJson()'));
  assert.ok(html.includes('importSettingsJson('));
  assert.ok(html.includes('resetAppMetadataCache()'));
  assert.ok(html.includes('src="src/js/logic/settings/advanced.js"'));

  assert.match(crmSrc, /CRM_FIELD_GROUPS/);
  assert.match(appSrc, /'extension-sessions':/);
  assert.match(appSrc, /workflow:/);
  assert.match(appSrc, /resetStageColors/);
  assert.match(utilsSrc, /function filterLogPanel\(/);
  assert.match(utilsSrc, /function copyLogsToClipboard\(/);
});
