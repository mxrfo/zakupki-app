const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

function createActionsSandbox({ item, freshItem } = {}) {
  const ch = require('../src/js/core/comment-history.js');
  const commentsSrc = read('src', 'js', 'ui', 'comments.js');
  const actionsSrc = read('src', 'js', 'logic', 'actions.js');
  const deliverySrc = read('src', 'js', 'ui', 'modals', 'delivery.js');

  const updates = [];
  const getCalls = [];
  const baseItem = item || {
    id: 77,
    stageId: 'ST4',
    COMM: '',
    HIST: '',
    POSTPONE: '2026-12-25',
    DELIV_DATE: '2026-12-22',
    DELIV_PLACE: 'Склад А',
    MGR: ['200'],
    DEPT: ['5'],
  };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Promise,
    Map,
    Set,
    localStorage: { setItem: () => {}, getItem: () => null },
    CommentHistory: ch,
    ENTITY_TYPE_ID: 1072,
    isTestMode: false,
    currentView: 'cards',
    sendToWorkInProgress: {},
    approvedAmounts: {},
    approvedInvoices: {},
    settings: { systemUserId: 1, deptHeads: { 5: 300 } },
    departments: [],
    currentUser: { ID: '175', NAME: 'Артем', LAST_NAME: 'Гвардин' },
    userNames: { 175: 'Артем Гвардин', 200: 'Ксения Шумилкина', 300: 'Руководитель' },
    actualFields: {
      comment: 'COMM',
      commentHistory: 'HIST',
      postponeDate: 'POSTPONE',
      deliveryDate: 'DELIV_DATE',
      deliveryPlace: 'DELIV_PLACE',
      manager: 'MGR',
      dept: 'DEPT',
      deptHead: 'HEAD',
      approver: 'APPR',
      approvedAmount: 'APPR_AMT',
      shortDesc: 'DESC',
      taskVyborSotr: 'TASK_V',
      needOtherSuppliers: 'NEED_SUP',
      supplierComparison: 'SUP_CMP',
    },
    fieldDefs: {
      COMM: { title: 'Комментарий' },
      HIST: { title: 'История комментариев' },
      POSTPONE: { title: 'Дата отложения' },
      DELIV_DATE: { title: 'Дата доставки' },
      DELIV_PLACE: { title: 'Место доставки' },
      MGR: { title: 'Менеджер' },
      DEPT: { title: 'Отдел' },
      HEAD: { title: 'Руководитель' },
      APPR: { title: 'Согласующий' },
      APPR_AMT: { title: 'Согласованная сумма' },
      DESC: { title: 'Кратко' },
      TASK_V: { title: 'Задача' },
      NEED_SUP: { title: 'Другие поставщики' },
      SUP_CMP: { title: 'Сравнение' },
    },
    spStages: {
      ST3: { id: 'ST3', name: 'Корректировка' },
      ST4: { id: 'ST4', name: 'Согласование условий' },
      ST5: { id: 'ST5', name: 'Загрузка счёта' },
      ST7: { id: 'ST7', name: 'Ожидание доставки' },
    },
    spStagesSorted: [
      { id: 'ST3', name: 'Корректировка' },
      { id: 'ST4', name: 'Согласование условий' },
      { id: 'ST5', name: 'Загрузка счёта' },
      { id: 'ST7', name: 'Ожидание доставки' },
    ],
    items: [baseItem],
    getStageIdByName: (needle) => {
      const n = String(needle).toLowerCase();
      if (n.includes('корректировк')) return 'ST3';
      if (n.includes('загрузка')) return 'ST5';
      return '';
    },
    getNovaStageMeta: (it) => ({
      code: it && it.stageId === 'ST3' ? 'ST-03' : it && it.stageId === 'ST5' ? 'ST-05' : 'ST-04',
      color: '#7c3aed',
      label: 'Этап',
    }),
    cleanText: (v) => String(v || '').trim(),
    escapeHtml: (v) => String(v || ''),
    calculateTotalAmount: () => 1000,
    ZakupkiPureUtils: {
      parseAmountMinor: (v) => Math.round(Number(v) * 100),
      buildStageRollbackFields: () => ({ fields: {} }),
    },
    SupplierComparison: {
      buildReworkCrmFields: (fields) => ({ ...fields }),
    },
    showToast: () => {},
    logAction: () => {},
    closeModal: () => {},
    loadAllData: () => {},
    render: () => {},
    saveApprovedAmounts: () => {},
    saveApprovedInvoices: () => {},
    notifyReworkNeeded: () => {},
    notifyAfterDecision: () => {},
    notifySelectExecutor: () => {},
    notifyDeliveryArrived: () => {},
    groupStatusNotify: () => {},
    getApiErrorMessage: () => 'err',
    bx24CallWithTimeout: (method, params, cb) => {
      if (method === 'crm.item.get') {
        getCalls.push(params);
        cb({ error: () => false, data: () => ({ item: freshItem || baseItem }) }, null);
      } else if (method === 'crm.item.update') {
        updates.push(params);
        cb({ error: () => false, data: () => ({}) }, null);
      }
    },
    BX24: {
      callMethod: (method, params, cb) => {
        if (method === 'crm.item.get') {
          getCalls.push(params);
          cb({ error: () => false, data: () => ({ item: freshItem || baseItem }) });
        } else if (method === 'crm.item.update') {
          updates.push(params);
          cb({ error: () => false, data: () => ({}) });
        } else if (method === 'tasks.task.add') {
          cb({ error: () => false, data: () => ({ task: { id: 901 } }) });
        }
      },
    },
    document: {
      readyState: 'complete',
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(commentsSrc, sandbox);
  vm.runInContext(deliverySrc, sandbox);
  vm.runInContext(actionsSrc, sandbox);
  return { sandbox, ch, updates, getCalls, baseItem };
}

function fakeActionEvent(id, type, comment) {
  const form = {
    closest: () => ({ id: `modal-action-${type}` }),
    querySelector: (sel) => {
      if (sel === '[data-action-id]') return { value: String(id) };
      if (sel === '[data-action-type]') return { value: type };
      if (sel === '[data-action-comment]') return { value: comment };
      if (sel === '[data-postpone-date]') return { value: '' };
      if (sel === '[data-need-other-suppliers]') return { checked: false };
      if (sel === 'button[type="submit"]') return { disabled: false, innerText: 'OK', dataset: {} };
      return null;
    },
  };
  return {
    preventDefault: () => {},
    currentTarget: form,
    target: form,
  };
}

test('approve_terms и send_to_rework записывают commentHistory с привязкой к целевому этапу', async () => {
  // 1. approve_terms: ST4 -> ST5
  const env1 = createActionsSandbox();
  await env1.sandbox.submitAction(fakeActionEvent(77, 'approve_terms', 'Условия согласованы'));
  assert.equal(env1.updates.length, 1);
  assert.equal(env1.updates[0].fields.COMM, 'Условия согласованы');
  assert.ok(env1.updates[0].fields.HIST, 'approve_terms должен записывать commentHistory');
  const h1 = env1.ch.readCommentHistory(env1.updates[0].fields.HIST).value;
  assert.equal(h1.entries.length, 1);
  assert.equal(h1.entries[0].stageId, 'ST5');
  assert.equal(h1.entries[0].action, 'approve_terms');
  assert.equal(h1.entries[0].authorId, '175');

  // 2. send_to_rework: ST4 -> ST3
  const env2 = createActionsSandbox();
  await env2.sandbox.submitAction(fakeActionEvent(77, 'send_to_rework', 'Уточните поставщика'));
  assert.equal(env2.updates.length, 1);
  assert.equal(env2.updates[0].fields.COMM, 'Уточните поставщика');
  assert.ok(env2.updates[0].fields.HIST, 'send_to_rework должен записывать commentHistory');
  const h2 = env2.ch.readCommentHistory(env2.updates[0].fields.HIST).value;
  assert.equal(h2.entries.length, 1);
  assert.equal(h2.entries[0].stageId, 'ST3');
  assert.equal(h2.entries[0].action, 'send_to_rework');
});

test('remove_postpone, send_to_work и executeMarkDeliveryArrived пишут commentHistory на текущий этап', async () => {
  // remove_postpone
  const env1 = createActionsSandbox();
  await env1.sandbox.submitAction(fakeActionEvent(77, 'remove_postpone', 'Снимаю отложку'));
  assert.equal(env1.updates.length, 1);
  assert.ok(env1.updates[0].fields.HIST, 'remove_postpone должен писать commentHistory');
  assert.equal(
    env1.ch.readCommentHistory(env1.updates[0].fields.HIST).value.entries[0].stageId,
    'ST4',
  );

  // send_to_work
  const envWork = createActionsSandbox();
  await envWork.sandbox.submitAction(fakeActionEvent(77, 'send_to_work', 'Срочно в работу'));
  assert.ok(envWork.updates.length >= 1);
  assert.ok(envWork.updates[0].fields.HIST, 'send_to_work должен писать commentHistory');
  assert.equal(
    envWork.ch.readCommentHistory(envWork.updates[0].fields.HIST).value.entries[0].action,
    'send_to_work',
  );
  assert.equal(
    envWork.ch.readCommentHistory(envWork.updates[0].fields.HIST).value.entries[0].stageId,
    'ST4',
  );

  // executeMarkDeliveryArrived с комментарием
  const env2 = createActionsSandbox();
  await env2.sandbox.executeMarkDeliveryArrived(77, 'Привезли на склад');
  assert.equal(env2.updates.length, 1);
  assert.equal(env2.updates[0].fields.COMM, 'Привезли на склад');
  assert.ok(env2.updates[0].fields.HIST, 'executeMarkDeliveryArrived должен писать commentHistory');
  const hDeliv = env2.ch.readCommentHistory(env2.updates[0].fields.HIST).value;
  assert.equal(hDeliv.entries[0].action, 'mark_delivery_arrived');
  assert.equal(hDeliv.entries[0].stageId, 'ST4');

  // executeMarkDeliveryArrived без комментария не трогает HIST
  const env3 = createActionsSandbox();
  await env3.sandbox.executeMarkDeliveryArrived(77, '');
  assert.equal(env3.updates.length, 1);
  assert.equal(env3.updates[0].fields.HIST, undefined);
});

test('Review #6: повторный submit во время асинхронного чтения commentHistory блокируется', async () => {
  let resolveGet;
  const env = createActionsSandbox();
  env.sandbox.bx24CallWithTimeout = (method, params, cb) => {
    if (method === 'crm.item.get') {
      resolveGet = () => cb({ error: () => false, data: () => ({ item: env.baseItem }) }, null);
    }
  };
  const submitBtn = { disabled: false, innerText: 'Согласовать', dataset: {} };
  const form = {
    dataset: {},
    closest: () => ({ id: 'modal-action-approve-terms' }),
    querySelector: (sel) => {
      if (sel === '[data-action-id]') return { value: '77' };
      if (sel === '[data-action-type]') return { value: 'approve_terms' };
      if (sel === '[data-action-comment]') return { value: 'Первый клик' };
      if (sel === '[data-postpone-date]') return { value: '' };
      if (sel === 'button[type="submit"]') return submitBtn;
      return null;
    },
  };
  const evt = { preventDefault: () => {}, currentTarget: form, target: form };

  const p1 = env.sandbox.submitAction(evt);
  assert.equal(
    submitBtn.disabled,
    true,
    'Кнопка submit должна быть заблокирована на время async-запроса',
  );
  // Второй клик во время первого запроса должен быть проигнорирован
  const p2 = env.sandbox.submitAction(evt);
  resolveGet();
  await Promise.all([p1, p2]);
  assert.equal(env.updates.length, 1, 'crm.item.update должен вызваться ровно 1 раз');
  assert.equal(submitBtn.disabled, false, 'После завершения кнопка должна разблокироваться');
});
