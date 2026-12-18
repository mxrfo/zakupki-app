const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

const renderSource = read('src', 'js', 'ui', 'render.js');
const executorSource = read('src', 'js', 'ui', 'modals', 'executor.js');
const dataSource = read('src', 'js', 'ui', 'nova-port', 'data.js');
const viewSource = read('src', 'js', 'ui', 'modals', 'view.js');
const scene3dSource = read('src', 'js', 'ui', 'nova-port', 'scene3d.js');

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

function loadRules() {
  const sandbox = { Math, console: { warn() {} } };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(renderSource, 'itemVisibleInTab'), sandbox);
  vm.runInContext(extractFunction(renderSource, 'purchaseActionFlags'), sandbox);
  return sandbox;
}

function makeCtx(role, stageName, overrides = {}) {
  return {
    currentUser: { ID: '1', UF_DEPARTMENT: ['10'] },
    currentRole: role,
    spStages: { 'stage-1': { name: stageName } },
    settings: { deptHeads: {}, deptManagers: {}, visibleDepts: [] },
    departments: [
      { ID: '10', NAME: 'Отдел 10', UF_HEAD: '9' },
      { ID: '20', NAME: 'Отдел 20', UF_HEAD: '8' },
    ],
    actualFields: { dept: 'DEPT', manager: 'MANAGER', taskVyborSotr: 'TASK_V' },
    ...overrides,
  };
}

function makeItem(overrides = {}) {
  return {
    id: 101,
    createdBy: '55',
    stageId: 'stage-1',
    DEPT: ['10'],
    ...overrides,
  };
}

test('отправленная в работу заявка ST-01 видна во Входящих сотрудникам своего отдела, руководителю и админу', () => {
  const rules = loadRules();
  const sentItem = makeItem({ TASK_V: '501' });
  const unsentItem = makeItem();

  // Неотправленная заявка на ST-01 по-прежнему скрыта во Входящих
  assert.equal(
    rules.itemVisibleInTab('inbox', unsentItem, makeCtx('employee', 'Создание запроса')),
    false,
  );
  assert.equal(
    rules.itemVisibleInTab('inbox', unsentItem, makeCtx('admin', 'Создание запроса')),
    false,
  );

  // Отправленная в работу заявка на ST-01 видна своему отделу и админу во Входящих
  assert.equal(
    rules.itemVisibleInTab('inbox', sentItem, makeCtx('employee', 'Создание запроса')),
    true,
  );
  assert.equal(
    rules.itemVisibleInTab('inbox', sentItem, makeCtx('manager', 'Создание запроса')),
    true,
  );
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      sentItem,
      makeCtx('head', 'Создание запроса', { currentUser: { ID: '9', UF_DEPARTMENT: ['10'] } }),
    ),
    true,
  );
  assert.equal(
    rules.itemVisibleInTab('inbox', sentItem, makeCtx('admin', 'Создание запроса')),
    true,
  );

  // Чужой отдел не видит её во Входящих
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      sentItem,
      makeCtx('employee', 'Создание запроса', { currentUser: { ID: '2', UF_DEPARTMENT: ['20'] } }),
    ),
    false,
  );
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      sentItem,
      makeCtx('econ', 'Создание запроса', { currentUser: { ID: '3', UF_DEPARTMENT: ['20'] } }),
    ),
    false,
  );
});

test('сотрудник (employee), взявший заявку на себя, видит её во Входящих и получает действия менеджера', () => {
  const rules = loadRules();
  const claimedSbor = makeItem({ MANAGER: ['1'] });
  const otherSbor = makeItem({ MANAGER: ['2'] });

  const empCtx = makeCtx('employee', 'Сбор данных', { tab: 'inbox' });
  assert.equal(rules.itemVisibleInTab('inbox', claimedSbor, empCtx), true);
  assert.equal(rules.itemVisibleInTab('inbox', otherSbor, empCtx), false);

  const flags = rules.purchaseActionFlags(claimedSbor, empCtx);
  assert.equal(flags.isSelfAssignedManager, true);
  assert.equal(flags.fillData, true);

  const uploadFlags = rules.purchaseActionFlags(
    claimedSbor,
    makeCtx('employee', 'Загрузка входящего счёта', { tab: 'inbox' }),
  );
  assert.equal(uploadFlags.uploadInvoice, true);
});

test('purchaseActionFlags выставляет sentToWorkPending, takeInWork и assignExecutor по ролям', () => {
  const rules = loadRules();
  const sentItem = makeItem({ TASK_V: '501' });
  const unsentItem = makeItem();

  assert.equal(
    rules.purchaseActionFlags(unsentItem, makeCtx('employee', 'Создание запроса', { tab: 'inbox' }))
      .sentToWorkPending,
    false,
  );
  assert.equal(
    rules.purchaseActionFlags(sentItem, makeCtx('employee', 'Создание запроса', { tab: 'inbox' }))
      .sentToWorkPending,
    true,
  );

  // Сотрудник своего отдела во Входящих: может взять в работу, но не назначать другого
  const empFlags = rules.purchaseActionFlags(
    sentItem,
    makeCtx('employee', 'Создание запроса', { tab: 'inbox' }),
  );
  assert.equal(empFlags.takeInWork, true);
  assert.equal(empFlags.assignExecutor, false);

  // Руководитель своего отдела во Входящих: может и взять в работу, и назначить исполнителя
  const headFlags = rules.purchaseActionFlags(
    sentItem,
    makeCtx('head', 'Создание запроса', {
      tab: 'inbox',
      currentUser: { ID: '9', UF_DEPARTMENT: ['10'] },
    }),
  );
  assert.equal(headFlags.takeInWork, true);
  assert.equal(headFlags.assignExecutor, true);

  // В «Мои» кнопки взятия/назначения не показываются
  const myFlags = rules.purchaseActionFlags(
    sentItem,
    makeCtx('head', 'Создание запроса', {
      tab: 'my_requests',
      currentUser: { ID: '9', UF_DEPARTMENT: ['10'] },
    }),
  );
  assert.equal(myFlags.takeInWork, false);
  assert.equal(myFlags.assignExecutor, false);

  // Чужой отдел не получает takeInWork
  const alienFlags = rules.purchaseActionFlags(
    sentItem,
    makeCtx('employee', 'Создание запроса', {
      tab: 'inbox',
      currentUser: { ID: '2', UF_DEPARTMENT: ['20'] },
    }),
  );
  assert.equal(alienFlags.takeInWork, false);
  assert.equal(alienFlags.assignExecutor, false);
});

test('takePurchaseInWork назначает текущего сотрудника, переводит в Сбор данных, закрывает задачу выбора без уведомлений', async () => {
  const calls = [];
  const toasts = [];
  let notified = 0;
  let loaded = 0;

  function loadExecutor({ taskCloseFails = false, serverManager = [] } = {}) {
    calls.length = 0;
    toasts.length = 0;
    notified = 0;
    loaded = 0;
    const item = { id: 303, stageId: 'ST1', DEPT: ['10'], MANAGER: [], TASK_V: '888' };
    const sandbox = {
      console,
      setTimeout,
      clearTimeout,
      Promise,
      ENTITY_TYPE_ID: 1072,
      systemUserId: 1,
      items: [item],
      currentUser: { ID: '42', NAME: 'Иван', LAST_NAME: 'Петров', UF_DEPARTMENT: ['10'] },
      userNames: { 42: 'Иван Петров', 99: 'Другой Менеджер' },
      actualFields: {
        manager: 'MANAGER',
        dept: 'DEPT',
        taskVyborSotr: 'TASK_V',
        taskSbor: 'TASK_S',
      },
      spStages: {
        ST1: { id: 'ST1', name: 'Создание запроса' },
        ST2: { id: 'ST2', name: 'Сбор данных' },
      },
      getStageIdByName: (n) => (String(n).includes('сбор данных') ? 'ST2' : ''),
      showToast: (msg, type) => toasts.push({ msg, type }),
      logAction: () => {},
      loadAllData: () => {
        loaded += 1;
      },
      render: () => {},
      openViewModal: () => {},
      groupStatusNotify: () => {
        notified += 1;
      },
      notifyCollectData: () => {
        notified += 1;
      },
      getApiErrorMessage: () => 'ACCESS_DENIED',
      BX24: {
        callMethod: (method, params, cb) => {
          calls.push({ method, params });
          if (method === 'crm.item.get') {
            cb({ error: () => false, data: () => ({ item: { ...item, MANAGER: serverManager } }) });
          } else if (method === 'crm.item.update') {
            cb({ error: () => false, data: () => ({}) });
          } else if (method === 'tasks.task.update') {
            cb({ error: () => taskCloseFails, data: () => ({}) });
          }
        },
      },
      document: { getElementById: () => null },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(executorSource, sandbox);
    return { sandbox, item };
  }

  // 1. Успешное самостоятельное взятие: CRM update + закрытие taskVyborSotr, 0 уведомлений, 0 tasks.task.add
  const env1 = loadExecutor();
  assert.equal(typeof env1.sandbox.takePurchaseInWork, 'function');
  const ok1 = await env1.sandbox.takePurchaseInWork(303);
  assert.equal(ok1, true);
  const crmUpd = calls.find((c) => c.method === 'crm.item.update');
  assert.ok(crmUpd);
  assert.deepEqual([...crmUpd.params.fields.MANAGER], ['42']);
  assert.equal(crmUpd.params.fields.stageId, 'ST2');
  const taskUpd = calls.find((c) => c.method === 'tasks.task.update');
  assert.ok(taskUpd, 'Должна быть попытка закрыть задачу выбора исполнителя');
  assert.equal(taskUpd.params.taskId, 888);
  assert.equal(
    calls.some((c) => c.method === 'tasks.task.add'),
    false,
    'Задачу сбора не создаём',
  );
  assert.equal(notified, 0, 'Уведомления при самостоятельном взятии не отправляются');
  assert.equal(loaded, 1);

  // 2. Нет прав на закрытие чужой задачи руководителя -> заявка ВСЁ РАВНО взята в работу (CRM не откатывается)
  const env2 = loadExecutor({ taskCloseFails: true });
  const ok2 = await env2.sandbox.takePurchaseInWork(303);
  assert.equal(ok2, true);
  assert.equal(calls.filter((c) => c.method === 'crm.item.update').length, 1);
  assert.equal(
    toasts.some((t) => t.type === 'success'),
    true,
  );

  // 3. Гонка: другой сотрудник уже успел взять заявку на сервере -> без crm.item.update
  const env3 = loadExecutor({ serverManager: ['99'] });
  const ok3 = await env3.sandbox.takePurchaseInWork(303);
  assert.equal(ok3, false);
  assert.equal(calls.filter((c) => c.method === 'crm.item.update').length, 0);
  assert.equal(
    toasts.some((t) => t.type === 'info'),
    true,
  );
});

test('NovaData.buildPurchaseActions и все 4 вида поддерживают пометку Отправлено в работу и кнопки взятия/назначения', () => {
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(dataSource, sandbox);

  const actions = sandbox.window.NovaData.buildPurchaseActions(
    { id: 101 },
    {
      role: 'head',
      flags: { takeInWork: true, assignExecutor: true },
    },
  );
  const split = sandbox.window.NovaData.splitPurchaseActions(actions);
  assert.equal(
    split.inline.some((a) => a.key === 'take_in_work'),
    true,
  );
  assert.equal(
    split.inline.some((a) => a.key === 'assign_executor'),
    true,
  );
  assert.equal(split.overflow.length, 0, 'Обе кнопки должны быть видны inline без скрытия в меню');

  // Проверяем наличие пометки «Отправлено в работу» во всех 4 видах
  assert.match(renderSource, /cell-stage__sent-badge/);
  assert.match(renderSource, /nova-card__sent-badge/);
  assert.match(scene3dSource, /ОТПРАВЛЕНО В РАБОТУ/);
  assert.match(viewSource, /pm-sent-badge/);
  assert.match(renderSource, /takePurchaseInWork\(/);
  assert.match(renderSource, /openExecutorModal\(/);
});
