// Спецификация правил вкладок и кнопок. Пока helpers не реализованы, тесты красные:
// это контракт для реализации, а не регрессия. После подтверждения пользователем
// файл переименовывается в tests/tab-visibility.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const renderSource = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'js', 'ui', 'render.js'),
  'utf8',
);

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in render.js`);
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
  vm.runInContext(extractFunction(renderSource, 'buildDeliveryUpdate'), sandbox);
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
    actualFields: { dept: 'DEPT', manager: 'MANAGER' },
    ...overrides,
  };
}

function makeItem(overrides = {}) {
  return {
    id: 101,
    createdBy: '1',
    stageId: 'stage-1',
    DEPT: ['10'],
    ...overrides,
  };
}

// ── Видимость по вкладкам ─────────────────────────────

test('my requests shows my items on every stage, including creation', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Создание запроса');
  assert.equal(rules.itemVisibleInTab('my_requests', makeItem(), ctx), true);
});

test('my requests hides items created by another user', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Сбор данных');
  assert.equal(rules.itemVisibleInTab('my_requests', makeItem({ createdBy: '2' }), ctx), false);
});

test('inbox and all never list creation-stage items', () => {
  const rules = loadRules();
  for (const tab of ['inbox', 'all']) {
    const ctx = makeCtx('admin', 'Создание запроса');
    assert.equal(
      rules.itemVisibleInTab(tab, makeItem(), ctx),
      false,
      `${tab} must hide "Создание запроса"`,
    );
  }
});

test('inbox shows a manager every working stage', () => {
  const rules = loadRules();
  [
    'Сбор данных',
    'Согласование условий',
    'Загрузка входящего счёта',
    'Обработка входящего счёта',
    'Корректировка данных',
  ].forEach((stage) => {
    const ctx = makeCtx('manager', stage);
    assert.equal(
      rules.itemVisibleInTab('inbox', makeItem(), ctx),
      true,
      `manager must see "${stage}" in inbox`,
    );
  });
});

test('delivery reaches a manager in inbox only after payment is confirmed', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Доставка', {
    actualFields: { dept: 'DEPT', manager: 'MANAGER', paymentDate: 'PAYMENT_DATE' },
  });
  assert.equal(rules.itemVisibleInTab('inbox', makeItem(), ctx), false);
  assert.equal(
    rules.itemVisibleInTab('inbox', makeItem({ PAYMENT_DATE: '2026-12-10' }), ctx),
    true,
  );
});

test('inbox hides unrelated stages from a manager', () => {
  const rules = loadRules();
  ['Выполнено'].forEach((stage) => {
    const ctx = makeCtx('manager', stage);
    assert.equal(
      rules.itemVisibleInTab('inbox', makeItem(), ctx),
      false,
      `manager must not see "${stage}" in inbox`,
    );
  });
});

test('econ inbox shows only approval and invoice processing', () => {
  const rules = loadRules();
  ['Согласование условий', 'Обработка входящего счёта'].forEach((stage) => {
    const ctx = makeCtx('econ', stage);
    assert.equal(
      rules.itemVisibleInTab('inbox', makeItem(), ctx),
      true,
      `econ must see "${stage}" in inbox`,
    );
  });
  ['Сбор данных', 'Загрузка входящего счёта', 'Корректировка данных', 'Доставка'].forEach(
    (stage) => {
      const ctx = makeCtx('econ', stage);
      assert.equal(
        rules.itemVisibleInTab('inbox', makeItem(), ctx),
        false,
        `econ must not see "${stage}" in inbox`,
      );
    },
  );
});

test('econ inbox shows correction stage when supplier comparison is sent for selection', () => {
  const rules = loadRules();
  const ctx = makeCtx('econ', 'Корректировка данных', {
    actualFields: {
      dept: 'DEPT',
      manager: 'MANAGER',
      needOtherSuppliers: 'NEED_OTHER',
      supplierComparison: 'SUPPLIER_CMP',
    },
  });

  // Отправленное сравнение (строка и Bitrix24-массив) и статус selected — видны экономисту.
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      makeItem({
        NEED_OTHER: 'Y',
        SUPPLIER_CMP: JSON.stringify({ version: 1, status: 'sent', items: [] }),
      }),
      ctx,
    ),
    true,
  );
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      makeItem({
        NEED_OTHER: ['Y'],
        SUPPLIER_CMP: [JSON.stringify({ version: 1, status: 'sent', items: [] })],
      }),
      ctx,
    ),
    true,
  );
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      makeItem({
        NEED_OTHER: 'Y',
        SUPPLIER_CMP: JSON.stringify({ version: 1, status: 'selected', items: [] }),
      }),
      ctx,
    ),
    true,
  );

  // Черновики менеджера, битый JSON и обычная доработка без флага — скрыты.
  for (const status of ['requested', 'saved']) {
    assert.equal(
      rules.itemVisibleInTab(
        'inbox',
        makeItem({
          NEED_OTHER: 'Y',
          SUPPLIER_CMP: JSON.stringify({ version: 1, status, items: [] }),
        }),
        ctx,
      ),
      false,
      `econ must not see correction while comparison is ${status}`,
    );
  }
  assert.equal(
    rules.itemVisibleInTab(
      'inbox',
      makeItem({
        NEED_OTHER: 'N',
        SUPPLIER_CMP: JSON.stringify({ version: 1, status: 'selected', items: [] }),
      }),
      ctx,
    ),
    false,
    'stale comparison must not surface plain rework in econ inbox',
  );
  assert.equal(
    rules.itemVisibleInTab('inbox', makeItem({ NEED_OTHER: 'Y', SUPPLIER_CMP: '{broken' }), ctx),
    false,
  );
});

test('all requests shows another user item from my department only', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Сбор данных');
  assert.equal(
    rules.itemVisibleInTab('all', makeItem({ createdBy: '2', DEPT: ['10'] }), ctx),
    true,
  );
  assert.equal(
    rules.itemVisibleInTab('all', makeItem({ createdBy: '2', DEPT: ['20'] }), ctx),
    false,
  );
});

test('all requests shows the whole portal to admin and econ', () => {
  const rules = loadRules();
  for (const role of ['admin', 'econ']) {
    const ctx = makeCtx(role, 'Сбор данных');
    assert.equal(
      rules.itemVisibleInTab('all', makeItem({ createdBy: '2', DEPT: ['20'] }), ctx),
      true,
      `${role} must see every department in "Все"`,
    );
  }
});

// ── Кнопки по стадиям и ролям ─────────────────────────

test('my requests: creation item offers send-to-work to its creator', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Создание запроса');
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).sendToWork, true);
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).isDraft, false);
});

test('my requests: draft item saved before step 3 blocks sendToWork until step 3 completes', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Создание запроса', { tab: 'my_requests' });
  const draftFlags = rules.purchaseActionFlags(makeItem({ xmlId: 'APP_PURCHASE_123_DRAFT' }), ctx);
  assert.equal(draftFlags.isDraft, true);
  assert.equal(draftFlags.sendToWork, false);

  const completedFlags = rules.purchaseActionFlags(makeItem({ xmlId: 'APP_PURCHASE_123' }), ctx);
  assert.equal(completedFlags.isDraft, false);
  assert.equal(completedFlags.sendToWork, true);
});

test('my requests: delivery item offers confirm receipt to its creator and admin once arrived', () => {
  const rules = loadRules();
  const arrived = {
    DELIVERY_DATE: '2026-12-20',
    DELIVERY_PLACE: 'Склад Москва [Доставлено]',
  };
  const ctx = makeCtx('manager', 'Доставка', {
    actualFields: {
      dept: 'DEPT',
      manager: 'MANAGER',
      deliveryDate: 'DELIVERY_DATE',
      deliveryPlace: 'DELIVERY_PLACE',
    },
  });
  assert.equal(rules.purchaseActionFlags(makeItem(arrived), ctx).confirmReceipt, true);
  assert.equal(
    rules.purchaseActionFlags(makeItem({ ...arrived, createdBy: '2' }), ctx).confirmReceipt,
    false,
  );
  const adminCtx = makeCtx('admin', 'Доставка', { actualFields: ctx.actualFields });
  assert.equal(
    rules.purchaseActionFlags(makeItem({ ...arrived, createdBy: '2' }), adminCtx).confirmReceipt,
    true,
  );
});

test('confirm receipt is enabled only when delivery term, place and arrival are set', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Доставка', {
    actualFields: {
      dept: 'DEPT',
      manager: 'MANAGER',
      deliveryDate: 'DELIVERY_DATE',
      deliveryPlace: 'DELIVERY_PLACE',
    },
  });
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).confirmReceipt, false);
  assert.equal(
    rules.purchaseActionFlags(makeItem({ DELIVERY_DATE: '2026-12-20' }), ctx).confirmReceipt,
    false,
  );
  assert.equal(
    rules.purchaseActionFlags(
      makeItem({ DELIVERY_DATE: '2026-12-20', DELIVERY_PLACE: 'Склад Москва' }),
      ctx,
    ).confirmReceipt,
    false,
  );
  assert.equal(
    rules.purchaseActionFlags(
      makeItem({ DELIVERY_DATE: '2026-12-20', DELIVERY_PLACE: 'Склад Москва [Доставлено]' }),
      ctx,
    ).confirmReceipt,
    true,
  );
});

test('inbox manager: fill action only on data collection', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Сбор данных');
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).fillData, true);
});

test('inbox manager: approval stage has no approval action (econ/admin only)', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Согласование условий');
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).approveTerms, false);
});

test('inbox econ and admin: approval action on approval stage', () => {
  const rules = loadRules();
  for (const role of ['econ', 'admin']) {
    const ctx = makeCtx(role, 'Согласование условий');
    assert.equal(
      rules.purchaseActionFlags(makeItem(), ctx).approveTerms,
      true,
      `${role} must approve terms`,
    );
  }
});

test('inbox manager: upload invoice on incoming invoice stage', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Загрузка входящего счёта');
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).uploadInvoice, true);
});

test('inbox manager: invoice processing has no invoice action; econ/admin do', () => {
  const rules = loadRules();
  const managerCtx = makeCtx('manager', 'Обработка входящего счёта');
  assert.equal(rules.purchaseActionFlags(makeItem(), managerCtx).processInvoice, false);
  for (const role of ['econ', 'admin']) {
    const ctx = makeCtx(role, 'Обработка входящего счёта');
    assert.equal(
      rules.purchaseActionFlags(makeItem(), ctx).processInvoice,
      true,
      `${role} must process invoice`,
    );
  }
});

test('delivery modal is offered to manager, head and admin after payment', () => {
  const rules = loadRules();
  const fieldOverrides = {
    actualFields: { dept: 'DEPT', manager: 'MANAGER', paymentDate: 'PAYMENT_DATE' },
  };
  for (const role of ['manager', 'head', 'admin']) {
    const ctx = makeCtx(role, 'Доставка', fieldOverrides);
    assert.equal(
      rules.purchaseActionFlags(makeItem({ PAYMENT_DATE: '2026-12-10' }), ctx).manageDelivery,
      true,
      `${role} must manage delivery after payment`,
    );
    assert.equal(rules.purchaseActionFlags(makeItem(), ctx).manageDelivery, false);
  }
});

test('delivery badge appears once term and place are saved', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Доставка', {
    actualFields: {
      dept: 'DEPT',
      manager: 'MANAGER',
      deliveryDate: 'DELIVERY_DATE',
      deliveryPlace: 'DELIVERY_PLACE',
    },
  });
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).deliveryAssigned, false);
  assert.equal(
    rules.purchaseActionFlags(
      makeItem({ DELIVERY_DATE: '2026-12-20', DELIVERY_PLACE: 'Склад Москва' }),
      ctx,
    ).deliveryAssigned,
    true,
  );
});

// ── Стадия получения заказа (ST-07) ──────────────────

const receiptFields = {
  dept: 'DEPT',
  manager: 'MANAGER',
  paymentDate: 'PAYMENT_DATE',
  deliveryDate: 'DELIVERY_DATE',
  deliveryPlace: 'DELIVERY_PLACE',
};

test('receipt stage: manager gets delivery action even without a payment date', () => {
  const rules = loadRules();
  const ctx = {
    ...makeCtx('manager', 'Получение заказа'),
    tab: 'inbox',
    actualFields: receiptFields,
  };
  const flags = rules.purchaseActionFlags(makeItem(), ctx);
  assert.equal(flags.manageDelivery, true);
  assert.equal(flags.deliveryAssigned, false);
});

test('receipt stage: manager sees the item in inbox even without a payment date', () => {
  const rules = loadRules();
  const ctx = { ...makeCtx('manager', 'Получение заказа'), actualFields: receiptFields };
  assert.equal(rules.itemVisibleInTab('inbox', makeItem(), ctx), true);
});

test('receipt stage bypass does not remove the payment gate from the delivery stage', () => {
  const rules = loadRules();
  const ctx = { ...makeCtx('manager', 'Доставка'), tab: 'inbox', actualFields: receiptFields };
  assert.equal(rules.purchaseActionFlags(makeItem(), ctx).manageDelivery, false);
  assert.equal(
    rules.purchaseActionFlags(makeItem({ PAYMENT_DATE: '2026-12-10' }), ctx).manageDelivery,
    true,
  );
});

test('receipt stage: head and admin also get delivery action without a payment date', () => {
  const rules = loadRules();
  for (const role of ['head', 'admin']) {
    const ctx = {
      ...makeCtx(role, 'Получение заказа'),
      tab: role === 'head' ? 'inbox' : 'my_requests',
      actualFields: receiptFields,
    };
    assert.equal(
      rules.purchaseActionFlags(makeItem(), ctx).manageDelivery,
      true,
      `${role} must manage delivery at the receipt stage`,
    );
  }
});

test('receipt stage: creator gets confirm receipt only after delivery arrives', () => {
  const rules = loadRules();
  const ctx = {
    ...makeCtx('manager', 'Получение заказа'),
    tab: 'my_requests',
    actualFields: receiptFields,
  };
  const pendingFlags = rules.purchaseActionFlags(makeItem(), ctx);
  assert.equal(pendingFlags.confirmReceipt, false);
  assert.equal(pendingFlags.deliveryAssigned, false);
  assert.equal(pendingFlags.deliveryArrived, false);
  assert.equal(pendingFlags.receiptPending, true);

  const assigned = makeItem({ DELIVERY_DATE: '2026-12-20', DELIVERY_PLACE: 'Склад Москва' });
  const assignedFlags = rules.purchaseActionFlags(assigned, ctx);
  assert.equal(assignedFlags.deliveryAssigned, true);
  assert.equal(assignedFlags.deliveryArrived, false);
  assert.equal(assignedFlags.confirmReceipt, false);
  assert.equal(assignedFlags.receiptPending, true);

  const arrived = makeItem({
    DELIVERY_DATE: '2026-12-20',
    DELIVERY_PLACE: 'Склад Москва [Доставлено]',
  });
  const arrivedFlags = rules.purchaseActionFlags(arrived, ctx);
  assert.equal(arrivedFlags.deliveryAssigned, true);
  assert.equal(arrivedFlags.deliveryArrived, true);
  assert.equal(arrivedFlags.confirmReceipt, true);
  assert.equal(arrivedFlags.receiptPending, false);
});

test('receipt stage: manager gets markDeliveryArrived once delivery is assigned and before arrival', () => {
  const rules = loadRules();
  const ctx = {
    ...makeCtx('manager', 'Получение заказа'),
    tab: 'inbox',
    actualFields: receiptFields,
  };
  const notAssigned = rules.purchaseActionFlags(makeItem(), ctx);
  assert.equal(notAssigned.manageDelivery, true);
  assert.equal(notAssigned.markDeliveryArrived, false);
  assert.equal(notAssigned.cancelDelivery, false);

  const inTransit = rules.purchaseActionFlags(
    makeItem({ DELIVERY_DATE: '2026-12-20', DELIVERY_PLACE: 'Склад Москва' }),
    ctx,
  );
  assert.equal(inTransit.manageDelivery, true);
  assert.equal(inTransit.markDeliveryArrived, true);
  assert.equal(inTransit.cancelDelivery, true);

  const arrived = rules.purchaseActionFlags(
    makeItem({ DELIVERY_DATE: '2026-12-20', DELIVERY_PLACE: 'Склад Москва [Доставлено]' }),
    ctx,
  );
  assert.equal(arrived.manageDelivery, false);
  assert.equal(arrived.markDeliveryArrived, false);
  assert.equal(arrived.cancelDelivery, false);
});

test('creator is resolved from the mapped creator field when createdBy is technical', () => {
  const rules = loadRules();
  const ctx = {
    ...makeCtx('manager', 'Получение заказа'),
    tab: 'my_requests',
    actualFields: { ...receiptFields, creator: 'CREATOR' },
  };
  const item = makeItem({
    createdBy: '175',
    CREATOR: ['1'],
    DELIVERY_DATE: '2026-12-20',
    DELIVERY_PLACE: 'Склад Москва [Доставлено]',
  });
  assert.equal(rules.purchaseActionFlags(item, ctx).confirmReceipt, true);
  assert.equal(rules.itemVisibleInTab('my_requests', item, ctx), true);
});

test('my requests still hides delivery from a manager at the receipt stage', () => {
  const rules = loadRules();
  const ctx = {
    ...makeCtx('manager', 'Получение заказа'),
    tab: 'my_requests',
    actualFields: receiptFields,
  };
  assert.equal(
    rules.purchaseActionFlags(makeItem({ PAYMENT_DATE: '2026-12-10' }), ctx).manageDelivery,
    false,
  );
});

test('all requests still hides delivery from a manager at the receipt stage', () => {
  const rules = loadRules();
  const ctx = {
    ...makeCtx('manager', 'Получение заказа'),
    tab: 'all',
    actualFields: receiptFields,
  };
  assert.equal(
    rules.purchaseActionFlags(makeItem({ PAYMENT_DATE: '2026-12-10' }), ctx).manageDelivery,
    false,
  );
});

test('my requests hides workflow stage actions from a manager', () => {
  const rules = loadRules();
  const ctx = { ...makeCtx('manager', 'Корректировка данных'), tab: 'my_requests' };
  const flags = rules.purchaseActionFlags(makeItem(), ctx);
  [
    'fillData',
    'uploadInvoice',
    'approveTerms',
    'processInvoice',
    'manageDelivery',
    'correctData',
    'compareSuppliers',
  ].forEach((name) => assert.equal(flags[name], false, name));
});

test('my requests keeps workflow stage actions for admin', () => {
  const rules = loadRules();
  const ctx = { ...makeCtx('admin', 'Корректировка данных'), tab: 'my_requests' };
  const flags = rules.purchaseActionFlags(makeItem(), ctx);
  assert.equal(flags.correctData, true);
  assert.equal(flags.compareSuppliers, true);
});

test('manager in all requests keeps no workflow actions', () => {
  const rules = loadRules();
  const ctx = { ...makeCtx('manager', 'Корректировка данных'), tab: 'all' };
  const flags = rules.purchaseActionFlags(makeItem(), ctx);
  assert.equal(flags.correctData, false);
  assert.equal(flags.compareSuppliers, false);
});

test('head in all requests gets manager actions for own department', () => {
  const rules = loadRules();
  const headCtx = { ...makeCtx('head', 'Сбор данных'), tab: 'all' };
  const managerCtx = { ...makeCtx('manager', 'Сбор данных'), tab: 'all' };
  assert.equal(rules.purchaseActionFlags(makeItem(), headCtx).fillData, true);
  assert.equal(rules.purchaseActionFlags(makeItem(), managerCtx).fillData, false);
});

test('delivery modal saves term and place without changing the stage', () => {
  const rules = loadRules();
  const ctx = makeCtx('manager', 'Доставка', {
    actualFields: {
      dept: 'DEPT',
      manager: 'MANAGER',
      paymentDate: 'PAYMENT_DATE',
      deliveryDate: 'DELIVERY_DATE',
      deliveryPlace: 'DELIVERY_PLACE',
    },
  });
  const fields = rules.buildDeliveryUpdate(
    makeItem({ PAYMENT_DATE: '2026-12-10' }),
    { term: '2026-12-20', place: 'Склад Москва, ул. Пример, 1' },
    ctx,
  );
  assert.deepEqual(fields, {
    DELIVERY_DATE: '2026-12-20',
    DELIVERY_PLACE: 'Склад Москва, ул. Пример, 1',
  });
  assert.equal('stageId' in fields, false, 'delivery modal must not change the stage');
});
