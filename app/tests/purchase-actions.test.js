const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const dataSource = fs.readFileSync(
  path.join(root, 'src', 'js', 'ui', 'nova-port', 'data.js'),
  'utf8',
);
const viewSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'modals', 'view.js'), 'utf8');
const renderSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'render.js'), 'utf8');
const sceneSource = fs.readFileSync(
  path.join(root, 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
  'utf8',
);
const cssSource = fs.readFileSync(path.join(root, 'src', 'css', 'drawer.css'), 'utf8');

function loadNovaData() {
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(dataSource, sandbox);
  return sandbox.window.NovaData;
}

const keys = (actions) => Array.from(actions, (a) => a.key);

test('ST-04 админ: док и drawer получают один набор (correct + compare)', () => {
  const nova = loadNovaData();
  const ctx = {
    flags: { correctData: true, compareSuppliers: true },
    role: 'admin',
    dataSent: false,
    comparisonRequested: true,
    comparisonSaved: true,
    comparisonStatus: '',
  };
  const actions = nova.buildPurchaseActions({ id: 2053 }, ctx);
  const split = nova.splitPurchaseActions(actions);

  assert.deepEqual(keys(split.inline), ['correct', 'compare_edit']);
  assert.deepEqual(keys(split.overflow), []);
  assert.equal(split.primaryKey, 'correct');

  const byKey = Object.fromEntries(actions.map((a) => [a.key, a]));
  assert.equal(byKey.correct.label, 'Исправить данные');
  assert.equal(byKey.correct.tone, 'stage-quiet');
  assert.equal(byKey.compare_edit.label, 'Сравнить поставщиков');
  assert.equal(byKey.compare_edit.tone, 'info');
  // Админ не получает просмотр сравнения даже при сохранённых данных.
  assert.equal(byKey.compare_view, undefined);
  assert.ok(actions.every((a) => a.disabled === false));
});

test('parity: повторный build+split для дока и drawer идентичны', () => {
  const nova = loadNovaData();
  const ctx = {
    flags: { correctData: true, compareSuppliers: true, receiptPending: true },
    role: 'manager',
    dataSent: false,
    comparisonRequested: true,
    comparisonSaved: true,
    comparisonStatus: '',
  };
  const item = { id: 7 };
  const dockSplit = nova.splitPurchaseActions(nova.buildPurchaseActions(item, ctx));
  const drawerSplit = nova.splitPurchaseActions(nova.buildPurchaseActions(item, ctx));
  assert.deepEqual(dockSplit, drawerSplit);
});

test('согласование: approve → доработка → отказ в одном порядке и тонах', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 1 },
    { flags: { approveTerms: true }, role: 'econ' },
  );
  const split = nova.splitPurchaseActions(actions);
  assert.deepEqual(keys(split.inline), ['approve_terms', 'send_to_rework', 'reject_terms']);
  assert.deepEqual(
    Array.from(split.inline, (a) => a.tone),
    ['approve', 'rework', 'reject'],
  );
  assert.equal(split.primaryKey, 'approve_terms');
  assert.equal(split.overflow.length, 0);
});

test('счёт: process_invoice главное, reject и invoice — инлайн-слоты', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 2 },
    {
      flags: { processInvoice: true },
      role: 'econ',
      invoiceApproved: false,
      invoiceUrl: 'https://portal.example/file.pdf',
    },
  );
  const split = nova.splitPurchaseActions(actions);
  assert.deepEqual(keys(split.inline), ['process_invoice', 'reject_invoice', 'invoice']);
  assert.equal(split.inline[0].label, 'Утвердить счёт');
  assert.equal(split.inline[2].label, 'Счёт');
});

test('receiptPending не рендерит кнопку confirm_receipt до прибытия доставки', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 3 },
    { flags: { receiptPending: true, confirmReceipt: false }, role: 'employee' },
  );
  assert.equal(
    actions.some((a) => a.key === 'confirm_receipt'),
    false,
    'confirm_receipt must be hidden until delivery arrives',
  );
});

test('менеджер на ST-07 с назначенной доставкой получает Доставка пришла и Изменить доставку', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 8 },
    {
      flags: { manageDelivery: true, deliveryAssigned: true, markDeliveryArrived: true },
      role: 'manager',
    },
  );
  const split = nova.splitPurchaseActions(actions);
  assert.equal(split.primaryKey, 'mark_delivery_arrived');
  assert.deepEqual(keys(split.inline), ['mark_delivery_arrived', 'manage_delivery']);
  assert.equal(split.inline[0].label, 'Доставка пришла');
  assert.equal(split.inline[1].label, 'Изменить доставку');
});

test('compare_select у экономиста становится главным действием', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 4 },
    {
      flags: { compareSuppliers: true },
      role: 'econ',
      comparisonStatus: 'sent',
    },
  );
  const split = nova.splitPurchaseActions(actions);
  assert.equal(split.primaryKey, 'compare_select');
  assert.equal(split.inline[0].key, 'compare_select');
  assert.equal(split.inline[0].tone, 'approve');
});

test('compare_view только у экономиста при отправленном сравнении (status sent)', () => {
  const nova = loadNovaData();
  const base = {
    flags: { compareSuppliers: true },
    comparisonRequested: true,
    comparisonSaved: true,
  };

  const econSent = nova.buildPurchaseActions(
    { id: 4 },
    { ...base, role: 'econ', comparisonStatus: 'sent' },
  );
  const view = econSent.find((a) => a.key === 'compare_view');
  assert.ok(view, 'econ при sent получает compare_view');
  assert.equal(view.label, 'Просмотреть сравнение');
  assert.equal(view.tone, 'info');
  assert.equal(view.onclick, 'openSupplierComparisonView(4)');
  assert.ok(
    econSent.some((a) => a.key === 'compare_select'),
    'econ при sent сохраняет compare_select',
  );

  for (const [status, hasSelect] of [
    ['selected', true],
    ['', false],
  ]) {
    const actions = nova.buildPurchaseActions(
      { id: 4 },
      { ...base, role: 'econ', comparisonStatus: status },
    );
    assert.ok(
      !actions.some((a) => a.key === 'compare_view'),
      `econ при статусе ${status || '(пусто)'} не получает compare_view`,
    );
    assert.equal(
      actions.some((a) => a.key === 'compare_select'),
      hasSelect,
    );
  }
  const noStatus = nova.buildPurchaseActions({ id: 4 }, { ...base, role: 'econ' });
  assert.ok(!noStatus.some((a) => a.key === 'compare_view'), 'econ без статуса — без view');

  for (const role of ['manager', 'admin']) {
    const actions = nova.buildPurchaseActions(
      { id: 4 },
      { ...base, role, comparisonStatus: 'sent' },
    );
    assert.ok(!actions.some((a) => a.key === 'compare_view'), `${role} не получает compare_view`);
    assert.ok(
      actions.some((a) => a.key === 'compare_edit'),
      `${role} сохраняет compare_edit`,
    );
  }
  const adminSent = nova.buildPurchaseActions(
    { id: 4 },
    { ...base, role: 'admin', comparisonStatus: 'sent' },
  );
  assert.ok(
    adminSent.some((a) => a.key === 'compare_select'),
    'admin как раньше подменяет econ для compare_select',
  );
});

test('2D-карточка и таблица не рендерят compare_view', () => {
  const start = renderSource.indexOf('function renderSupplierComparisonActions');
  assert.notEqual(start, -1, 'renderSupplierComparisonActions must exist');
  const end = renderSource.indexOf('let _surfaceTransitionTimer', start);
  assert.notEqual(end, -1, 'renderSupplierComparisonActions must be delimited');
  const fn = renderSource.slice(start, end);
  assert.doesNotMatch(fn, /Просмотреть сравнение/);
  assert.doesNotMatch(fn, /openSupplierComparisonView/);
  assert.ok(fn.includes("openSupplierComparison(${safeId}, 'edit')"), 'compare_edit сохранён');
  assert.ok(fn.includes('openSupplierComparisonSelection(${safeId})'), 'compare_select сохранён');
  const calls =
    renderSource.match(
      /renderSupplierComparisonActions\(item, safeId, isEconUI, (?:isMgrUI|canActAsMgr\w+)\)/g,
    ) || [];
  assert.ok(calls.length >= 3, 'определение + вызовы из карточки и таблицы');
});

test('dataSent скрывает fill/correct едино для дока и drawer', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 5 },
    { flags: { fillData: true, correctData: true }, role: 'manager', dataSent: true },
  );
  assert.equal(actions.length, 0);
});

test('порядок actions повторяет прежний rank drawer (main → compare → rework → reject → invoice)', () => {
  const nova = loadNovaData();
  const actions = [
    { key: 'send_to_rework' },
    { key: 'compare_view' },
    { key: 'reject_terms' },
    { key: 'approve_terms' },
    { key: 'process_invoice' },
    { key: 'compare_edit' },
    { key: 'reject_invoice' },
    { key: 'manage_delivery' },
  ];
  assert.deepEqual(keys(nova.orderPurchaseActions(actions, 'approve_terms')), [
    'approve_terms',
    'compare_view',
    'compare_edit',
    'send_to_rework',
    'reject_terms',
    'reject_invoice',
    'process_invoice',
    'manage_delivery',
  ]);
  assert.equal(nova.orderPurchaseActions(actions, 'process_invoice')[0].key, 'process_invoice');
});

test('drawer-контейнер действий — один горизонтальный ряд без переноса', () => {
  const match = cssSource.match(/\.purchase-modal__actions\s*\{([^}]*)\}/);
  assert.ok(match, '.purchase-modal__actions rule must exist');
  assert.match(match[1], /flex-wrap:\s*nowrap/);
  assert.match(match[1], /overflow-x:\s*auto/);
  assert.doesNotMatch(match[1], /flex-direction:\s*column/);
});

test('drawer-кнопки без сплошной primary-заливки и с нейтральной рамкой в покое', () => {
  const primary = cssSource.match(/\.drawer-action--primary\s*\{([^}]*)\}/);
  assert.ok(primary, '.drawer-action--primary rule must exist');
  assert.match(primary[1], /border-color:\s*var\(--line-strong\)/);
  assert.doesNotMatch(primary[1], /var\(--ink\)/);
  assert.doesNotMatch(primary[1], /background/);
  assert.doesNotMatch(primary[1], /(?<![\w-])color\s*:/);
  assert.doesNotMatch(cssSource, /\.drawer-action--primary:hover/);
  assert.match(cssSource, /\.drawer-action\s*\{[^}]*height:\s*36px/);
  assert.match(cssSource, /\.pm-details\s*\{[^}]*border:\s*1px solid var\(--line\)/);
  assert.match(cssSource, /\.pm-details\s*\{[^}]*background:\s*var\(--surface\)/);
});

test('оба потребителя подключены к единой модели, старые пикеры удалены', () => {
  for (const [name, source] of [
    ['view.js', viewSource],
    ['scene3d.js', sceneSource],
  ]) {
    assert.match(source, /buildPurchaseActions/, `${name} must build actions via NovaData`);
    assert.match(source, /splitPurchaseActions/, `${name} must split actions via NovaData`);
  }
  assert.doesNotMatch(sceneSource, /function pickDockActions/);
  assert.doesNotMatch(sceneSource, /function pickCompareAction/);
  assert.doesNotMatch(sceneSource, /function pickInvoiceAction/);
  assert.doesNotMatch(viewSource, /function viewActionRank/);
  assert.doesNotMatch(viewSource, /function orderViewActions/);
});

test('ST-04 админ с отправленным сравнением: «Исправить данные» остаётся в основном ряду, а не в меню «…»', () => {
  const nova = loadNovaData();
  const actions = nova.buildPurchaseActions(
    { id: 2065 },
    {
      flags: { correctData: true, compareSuppliers: true },
      role: 'admin',
      dataSent: false,
      comparisonRequested: true,
      comparisonSaved: true,
      comparisonStatus: 'sent',
    },
  );
  const split = nova.splitPurchaseActions(actions);
  assert.deepEqual(keys(split.inline), ['compare_select', 'compare_edit', 'correct']);
  assert.deepEqual(keys(split.overflow), []);
});

test('админ-меню во всех видах используют единый .pm-menu__item и единые иконки NovaIcons', () => {
  assert.match(renderSource, /function renderAdminMenuItem\(/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'edit',\s*'Редактировать'/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'undo-2',\s*'Откатить стадию'/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'arrow-right',\s*'Сменить стадию'/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'send',\s*'Делегировать'/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'clock',\s*'Снять отложку'/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'trash',\s*'Удалить'/);
  assert.match(renderSource, /renderAdminMenuItem\(\s*'panel-right',\s*'Открыть детали'/);
  assert.match(viewSource, /if \(isAdmin\)\s+entries\.push\(\{\s*action: 'change_stage'/);
  assert.match(sceneSource, /class="pm-menu__item/);
  assert.doesNotMatch(sceneSource, /action-dock__btn--icon[^"]*data-admin/);
});

test('changePurchaseStageSilent переводит закупку в любую стадию без уведомлений только для admin', () => {
  const actionsSource = fs.readFileSync(
    path.join(root, 'src', 'js', 'logic', 'actions.js'),
    'utf8',
  );
  const start = actionsSource.indexOf('function changePurchaseStageSilent(');
  assert.notEqual(start, -1, 'changePurchaseStageSilent should exist');
  const bodyStart = actionsSource.indexOf('{', start);
  let depth = 0;
  let fnSrc = '';
  for (let i = bodyStart; i < actionsSource.length; i += 1) {
    if (actionsSource[i] === '{') depth += 1;
    else if (actionsSource[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        fnSrc = actionsSource.slice(start, i + 1);
        break;
      }
    }
  }

  const crmCalls = [];
  const notifyCalls = [];
  let loadAllCalls = 0;
  const ctx = {
    ENTITY_TYPE_ID: 1072,
    currentRole: 'manager',
    items: [{ id: 2071, stageId: 'DT1072_65:NEW' }],
    spStages: {
      'DT1072_65:NEW': { name: 'Создание запроса' },
      'DT1072_65:SUCCESS': { name: 'Исполнен' },
      'DT1072_65:PREPARATION': { name: 'Сбор данных и расчет' },
    },
    BX24: {
      callMethod(method, params, cb) {
        crmCalls.push({ method, params });
        cb({ error: () => false });
      },
    },
    reconcileStageCachesWithItems() {},
    showToast() {},
    logAction() {},
    loadAllData() {
      loadAllCalls += 1;
    },
    notifyAfterDecision() {
      notifyCalls.push('notifyAfterDecision');
    },
    groupStatusNotify() {
      notifyCalls.push('groupStatusNotify');
    },
    sendBotNotification() {
      notifyCalls.push('sendBotNotification');
    },
  };

  vm.runInNewContext(fnSrc, ctx);

  let nonAdminOk = null;
  ctx.changePurchaseStageSilent(2071, 'DT1072_65:SUCCESS', (ok) => {
    nonAdminOk = ok;
  });
  assert.equal(nonAdminOk, false);
  assert.equal(crmCalls.length, 0);

  ctx.currentRole = 'admin';
  let adminOk = null;
  ctx.changePurchaseStageSilent(2071, 'DT1072_65:SUCCESS', (ok) => {
    adminOk = ok;
  });
  assert.equal(adminOk, true);
  assert.equal(crmCalls.length, 1);
  assert.equal(crmCalls[0].method, 'crm.item.update');
  assert.equal(crmCalls[0].params.entityTypeId, 1072);
  assert.equal(crmCalls[0].params.id, 2071);
  assert.equal(crmCalls[0].params.fields.stageId, 'DT1072_65:SUCCESS');
  assert.equal(ctx.items[0].stageId, 'DT1072_65:SUCCESS');
  assert.equal(notifyCalls.length, 0);
  assert.equal(loadAllCalls, 1);
});
