const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RENDER_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/render.js'), 'utf8');
const APP_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/nova-port/app.js'), 'utf8');
const VIEW_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/modals/view.js'), 'utf8');
const SCENE_SRC = fs.readFileSync(
  path.join(__dirname, '../src/js/ui/nova-port/scene3d.js'),
  'utf8',
);

function extractFunction(src, name) {
  const signature = `function ${name}(`;
  const start = src.indexOf(signature);
  assert.notEqual(start, -1, `function ${name} not found`);
  const bodyStart = src.indexOf('{', start);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

function makeFakeButton(tab, initialActive) {
  const classes = new Set(initialActive ? ['active'] : []);
  return {
    getAttribute(attr) {
      return attr === 'data-tab' ? tab : null;
    },
    classList: {
      add(c) {
        classes.add(c);
      },
      remove(c) {
        classes.delete(c);
      },
      toggle(c, force) {
        if (force) classes.add(c);
        else classes.delete(c);
      },
      contains(c) {
        return classes.has(c);
      },
    },
  };
}

test('switchTab ignores admin/invalid tabs and keeps current tab active', () => {
  const buttons = [
    makeFakeButton('my_requests', true),
    makeFakeButton('inbox', false),
    makeFakeButton('all', false),
  ];
  let renderCalls = 0;
  const ctx = {
    activeTab: 'my_requests',
    tablePage: 2,
    document: {
      querySelectorAll(sel) {
        if (sel === '.tab-btn') return buttons;
        if (sel === '.mobile-nav-btn, .tab-chip') return [];
        return [];
      },
    },
    animateSurfaceTransition(_kind, fn) {
      fn();
    },
    updateScreenTitle() {},
    render() {
      renderCalls += 1;
    },
  };

  const snippet = [
    "const VALID_MAIN_TABS = new Set(['my_requests', 'inbox', 'all']);",
    extractFunction(RENDER_SRC, 'syncActiveTabUI'),
    extractFunction(RENDER_SRC, 'switchTab'),
  ].join('\n');
  vm.runInNewContext(snippet, ctx);

  ctx.switchTab('roles');
  ctx.switchTab('main');
  ctx.switchTab('settings');
  assert.equal(ctx.activeTab, 'my_requests');
  assert.equal(renderCalls, 0);
  assert.equal(buttons[0].classList.contains('active'), true);
  assert.equal(buttons[1].classList.contains('active'), false);

  ctx.switchTab('inbox');
  assert.equal(ctx.activeTab, 'inbox');
  assert.equal(renderCalls, 1);
  assert.equal(buttons[0].classList.contains('active'), false);
  assert.equal(buttons[1].classList.contains('active'), true);
});

test('nova-port/app.js never binds switchTab to .admin-tab controls', () => {
  assert.match(APP_SRC, /btn\.classList\.contains\('admin-tab'\)/);
  assert.match(APP_SRC, /tab !== 'my_requests' && tab !== 'inbox' && tab !== 'all'/);
  assert.match(
    RENDER_SRC,
    /if \(!VALID_MAIN_TABS\.has\(activeTab\)\) \{\s*activeTab = 'my_requests';\s*\}/,
  );
});

test('renderTable uses requested column order, inline details for manager, and dept short names in participants', () => {
  const snippet = [
    'let _lastRenderedTablePageSize = 0;',
    extractFunction(RENDER_SRC, 'getAdaptiveTablePageSize'),
    extractFunction(RENDER_SRC, 'novaBtnIcon'),
    extractFunction(RENDER_SRC, 'renderAdminMenuItem'),
    extractFunction(RENDER_SRC, 'getUserDeptShortName'),
    extractFunction(RENDER_SRC, 'getItemConfiguredDeptShort'),
    extractFunction(RENDER_SRC, 'formatParticipantWithDept'),
    extractFunction(RENDER_SRC, 'renderTable'),
    extractFunction(RENDER_SRC, 'tablePageNumbers'),
  ].join('\n');

  function runRenderTable(role) {
    const container = {
      innerHTML: '',
      querySelectorAll() {
        return [];
      },
    };
    const item = {
      id: 2065,
      stageId: 'DT1088_1:CORRECTION',
      createdBy: 10,
      createdTime: '2026-12-15T10:00:00Z',
      ufDept: '15',
      ufManager: '20',
      ufAmountDelivery: 120,
      ufDeadline: '2026-12-22',
      ufSection: '1',
      ufDirection: '2',
      ufShortDesc: 'Профиль для ремонта',
    };
    const ctx = {
      window: {
        NovaIcons: { icon: (name) => `<svg data-icon="${name}"></svg>` },
        NovaData: { getStageProgress: () => 4, isPurchaseOverdue: () => false },
        allUsersDirectory: [
          { ID: 10, NAME: 'Артем', LAST_NAME: 'Гвардин', UF_DEPARTMENT: [151] },
          { ID: 20, NAME: 'Иван', LAST_NAME: 'Петров', UF_DEPARTMENT: [30] },
        ],
      },
      currentRole: role,
      currentUser: { ID: 20 },
      activeTab: 'inbox',
      tablePage: 0,
      TABLE_PAGE_SIZE: 25,
      spStages: {
        'DT1088_1:CORRECTION': { name: 'Корректировка данных', color: '#ff6d00' },
      },
      actualFields: {
        dept: 'ufDept',
        manager: 'ufManager',
        amountDelivery: 'ufAmountDelivery',
        deadlineZakup: 'ufDeadline',
        section: 'ufSection',
        direction: 'ufDirection',
        shortDesc: 'ufShortDesc',
        fileInvoice: 'ufInvoice',
        postponeDate: 'ufPostpone',
      },
      settings: {
        deptShortNames: { 15: 'ITD', 30: 'ОМТС' },
      },
      departments: [
        { ID: 15, NAME: 'IT департамент', PARENT: 1 },
        { ID: 151, NAME: 'Сектор поддержки', PARENT: 15 },
        { ID: 30, NAME: 'Снабжение', PARENT: 1 },
      ],
      allUsers: [],
      userNames: { 10: 'Артем Гвардин', 20: 'Иван Петров' },
      buildRulesContext: () => ({}),
      purchaseActionFlags: () => ({}),
      getNovaStageMeta: () => ({ code: 'ST-04', color: '#ff6d00', text: '#141414' }),
      calculateTotalAmount: () => 2120,
      parseAmount: (v) => Number(v) || 0,
      getDeadlineDisplay: (v) => v,
      getCreatorInfo: () => ({ id: 10, name: 'Артем Гвардин' }),
      escapeHtml: (s) => String(s),
      cleanText: (s) => String(s || ''),
      resolveCombinedDir: () => 'Общий / Санбытблок',
      getDisplayValue: (_i, field) => (field === 'ufSection' ? 'Общий' : 'Санбытблок'),
      getShortDesc: (i) => i.ufShortDesc,
      getFileInfo: () => null,
      isSafeHttpUrl: () => false,
      isDeptHeadForItem: () => false,
      isDataAlreadySent: () => false,
      hasBeenSentToWork: () => true,
      isTerminalStage: () => false,
      formatMoney: (n) => `${n} ₽`,
      compactTableActions: (s) => s,
      render: () => {},
    };
    vm.runInNewContext(snippet, ctx);
    ctx.renderTable(container, [item]);
    return container.innerHTML;
  }

  const managerHtml = runRenderTable('manager');
  const headers = [...managerHtml.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map((m) => m[1].trim());
  assert.deepEqual(headers, [
    'Закупка',
    'Что нужно закупить',
    'Сумма закупки',
    'Срок закупки',
    'Стадия',
    'Действие',
    'Участники',
  ]);

  assert.equal(
    managerHtml.includes('row-menu__trigger'),
    false,
    'manager should not have a 3-dots menu for a single details action',
  );
  assert.match(managerHtml, /table-action-icon--details[^>]*title="Открыть детали"/);
  assert.match(managerHtml, /Артем Гвардин <span class="cell-people__dept">\(ITD\)<\/span>/);
  assert.match(managerHtml, /Иван Петров <span class="cell-people__dept">\(ОМТС\)<\/span>/);

  const adminHtml = runRenderTable('admin');
  assert.equal(
    adminHtml.includes('row-menu__trigger'),
    true,
    'admin should keep the 3-dots menu when admin actions exist',
  );
  assert.match(adminHtml, /Открыть детали/);
  assert.match(adminHtml, /Редактировать/);
});

test('selection sync: opening details in table selects row and preserves purchase across 2D/3D/table views', () => {
  // 1) openViewModal immediately toggles .is-selected on table rows and syncs carousel if present
  assert.match(
    VIEW_SRC,
    /document\.querySelectorAll\('#app-container tr\[data-id\]'\)\.forEach\(\(row\) => \{\s*row\.classList\.toggle\('is-selected', String\(row\.dataset\.id\) === String\(item\.id\)\);/,
  );
  assert.match(VIEW_SRC, /viewContainer\._novaGoTo\(targetSlideIdx, 'auto'\)/);

  // 2) initializePurchaseCarousel protects auto positioning with programmaticUntil and ignores hidden 3D scroll
  const carouselSrc = extractFunction(RENDER_SRC, 'initializePurchaseCarousel');
  assert.match(
    carouselSrc,
    /if \(document\.body && !document\.body\.classList\.contains\('nova-2d-view'\)\) return;/,
  );
  assert.match(
    carouselSrc,
    /if \(scrollBehavior === 'auto'\) \{\s*programmaticUntil = performance\.now\(\) \+ 240;/,
  );
  assert.match(
    carouselSrc,
    /programmaticUntil = performance\.now\(\) \+ 300;\s*setActive\(activeIndex\);/,
  );

  // 3) Switching to table jumps tablePage to the page containing activePurchaseId
  const snippet = [
    'let syncTablePageToActive = true;',
    'let _lastRenderedTablePageSize = 0;',
    extractFunction(RENDER_SRC, 'getAdaptiveTablePageSize'),
    extractFunction(RENDER_SRC, 'novaBtnIcon'),
    extractFunction(RENDER_SRC, 'renderAdminMenuItem'),
    extractFunction(RENDER_SRC, 'getUserDeptShortName'),
    extractFunction(RENDER_SRC, 'getItemConfiguredDeptShort'),
    extractFunction(RENDER_SRC, 'formatParticipantWithDept'),
    extractFunction(RENDER_SRC, 'renderTable'),
    extractFunction(RENDER_SRC, 'tablePageNumbers'),
  ].join('\n');

  const container = { innerHTML: '', querySelectorAll: () => [] };
  const rows = [101, 102, 103, 104, 105].map((id) => ({
    id,
    stageId: 'ST1',
    createdBy: 1,
    createdTime: '2026-12-15T10:00:00Z',
  }));
  const ctx = {
    window: { NovaIcons: { icon: () => '' }, NovaData: { getStageProgress: () => 1 } },
    currentRole: 'manager',
    currentUser: { ID: 1 },
    activeTab: 'my_requests',
    activePurchaseId: 104,
    tablePage: 0,
    TABLE_PAGE_SIZE: 2,
    spStages: { ST1: { name: 'Создание', color: '#999' } },
    actualFields: {},
    settings: { deptShortNames: {} },
    departments: [],
    allUsers: [],
    userNames: { 1: 'Иван' },
    buildRulesContext: () => ({}),
    purchaseActionFlags: () => ({}),
    getNovaStageMeta: () => ({ code: 'ST-01', color: '#999', text: '#141414' }),
    calculateTotalAmount: () => 0,
    parseAmount: () => 0,
    getDeadlineDisplay: () => '—',
    getCreatorInfo: () => ({ id: 1, name: 'Иван' }),
    escapeHtml: (s) => String(s),
    cleanText: (s) => String(s || ''),
    resolveCombinedDir: () => '',
    getDisplayValue: () => '',
    getShortDesc: () => 'Тест',
    getFileInfo: () => null,
    isSafeHttpUrl: () => false,
    isDeptHeadForItem: () => false,
    isDataAlreadySent: () => false,
    hasBeenSentToWork: () => true,
    isTerminalStage: () => false,
    formatMoney: (n) => `${n} ₽`,
    compactTableActions: (s) => s,
    render: () => {},
  };
  vm.runInNewContext(snippet, ctx);
  ctx.renderTable(container, rows);
  assert.equal(ctx.tablePage, 1, 'tablePage should jump to page 2 (index 1) containing item 104');
  assert.match(container.innerHTML, /<tr data-id="104" class="is-selected"/);
});

test('isClosedPurchase and toggleHideClosed filter out Исполнен and Отменен items', () => {
  const storage = new Map();
  const btnClasses = new Set();
  const btnAttrs = {};
  const btn = {
    classList: {
      toggle(c, force) {
        if (force) btnClasses.add(c);
        else btnClasses.delete(c);
      },
    },
    setAttribute(k, v) {
      btnAttrs[k] = v;
    },
  };
  let renderedIds = [];
  const container = { innerHTML: '', className: '' };

  const snippet = [
    "const VALID_MAIN_TABS = new Set(['my_requests', 'inbox', 'all']);",
    'var tablePage = 2;',
    'var hideClosedPurchases = true;',
    'let searchQuery = "";',
    'let novaStageFilter = "";',
    'let currentSort = "default";',
    'let customOrder = [];',
    'let activeTab = "all";',
    'let currentView = "table";',
    'let currentCategoryId = 65;',
    'let isTestMode = false;',
    'let currentRole = "admin";',
    'let currentUser = { ID: 1 };',
    'let actualFields = { shortDesc: "ufShort" };',
    'let userNames = {};',
    'let purchaseListHasMore = false;',
    'const spStages = {',
    '  "DT1072_65:NEW": { name: "Создание запроса" },',
    '  "DT1072_65:UC_GDFBNS": { name: "Получение заказа" },',
    '  "DT1072_65:SUCCESS": { name: "Исполнен" },',
    '  "DT1072_65:FAIL": { name: "Отменен" },',
    '};',
    'const items = [',
    '  { id: 1, categoryId: 65, stageId: "DT1072_65:NEW", createdBy: 1 },',
    '  { id: 2, categoryId: 65, stageId: "DT1072_65:UC_GDFBNS", createdBy: 1 },',
    '  { id: 3, categoryId: 65, stageId: "DT1072_65:SUCCESS", createdBy: 1 },',
    '  { id: 4, categoryId: 65, stageId: "DT1072_65:FAIL", createdBy: 1 },',
    '];',
    extractFunction(RENDER_SRC, 'isTerminalStage'),
    extractFunction(RENDER_SRC, 'isClosedPurchase'),
    extractFunction(RENDER_SRC, 'syncHideClosedControl'),
    extractFunction(RENDER_SRC, 'toggleHideClosed'),
    extractFunction(RENDER_SRC, 'syncSortControl'),
    extractFunction(RENDER_SRC, 'getItemDeadlineTime'),
    extractFunction(RENDER_SRC, 'getItemCreatedTime'),
    extractFunction(RENDER_SRC, 'getItemStageOrder'),
    extractFunction(RENDER_SRC, 'sortPurchasesList'),
    extractFunction(RENDER_SRC, 'render'),
  ].join('\n');

  const ctx = {
    localStorage: {
      setItem(k, v) {
        storage.set(k, v);
      },
      getItem(k) {
        return storage.get(k) || null;
      },
    },
    document: {
      body: { classList: { add() {}, remove() {} } },
      getElementById(id) {
        if (id === 'hide-closed-btn') return btn;
        if (id === 'app-container') return container;
        return null;
      },
    },
    syncActiveTabUI() {},
    buildRulesContext: () => ({}),
    itemVisibleInTab: () => true,
    getNovaStageCode: () => '',
    calculateTotalAmount: () => 0,
    novaBtnIcon: () => '',
    renderTable(_c, list) {
      renderedIds = list.map((i) => i.id);
    },
  };

  vm.runInNewContext(snippet, ctx);

  assert.equal(ctx.isClosedPurchase({ stageId: 'DT1072_65:NEW' }), false);
  assert.equal(ctx.isClosedPurchase({ stageId: 'DT1072_65:UC_GDFBNS' }), false);
  assert.equal(ctx.isClosedPurchase({ stageId: 'DT1072_65:SUCCESS' }), true);
  assert.equal(ctx.isClosedPurchase({ stageId: 'DT1072_65:FAIL' }), true);
  assert.equal(ctx.isClosedPurchase({ stageId: 'UNKNOWN:SUCCESS' }), true);

  ctx.render();
  assert.deepEqual([...renderedIds], [2, 1], 'closed items should be hidden by default');
  assert.equal(btnAttrs['aria-pressed'], 'false');

  ctx.toggleHideClosed();
  assert.equal(storage.get('purchase_show_closed_1088'), '1');
  assert.equal(ctx.tablePage, 0);
  assert.equal(btnClasses.has('is-active'), true);
  assert.equal(btnAttrs['aria-pressed'], 'true');
  assert.deepEqual([...renderedIds], [4, 3, 2, 1]);

  ctx.toggleHideClosed(true);
  assert.equal(storage.get('purchase_show_closed_1088'), '0');
  assert.equal(btnClasses.has('is-active'), false);
  assert.equal(btnAttrs['aria-pressed'], 'false');
  assert.deepEqual([...renderedIds], [2, 1]);
});

test('sortPurchasesList supports urgent, deadline, stage, date and amount modes', () => {
  const snippet = [
    'let customOrder = [];',
    'let actualFields = { deadlineZakup: "ufDeadline" };',
    'const spStages = {',
    '  "DT1072_65:NEW": { name: "Создание запроса" },',
    '  "DT1072_65:PAY": { name: "Оплата" },',
    '  "DT1072_65:SUCCESS": { name: "Исполнен" },',
    '};',
    extractFunction(RENDER_SRC, 'isTerminalStage'),
    extractFunction(RENDER_SRC, 'isClosedPurchase'),
    extractFunction(RENDER_SRC, 'getItemDeadlineTime'),
    extractFunction(RENDER_SRC, 'getItemCreatedTime'),
    extractFunction(RENDER_SRC, 'getItemStageOrder'),
    extractFunction(RENDER_SRC, 'sortPurchasesList'),
  ].join('\n');

  const stageOrders = {
    'DT1072_65:NEW': 'ST-01',
    'DT1072_65:PAY': 'ST-05',
    'DT1072_65:SUCCESS': 'ST-08',
  };
  const sample = [
    {
      id: 10,
      stageId: 'DT1072_65:SUCCESS',
      ufDeadline: '2026-12-01',
      createdTime: '2026-12-01T10:00:00Z',
      total: 50000,
    },
    {
      id: 20,
      stageId: 'DT1072_65:NEW',
      ufDeadline: '2026-12-25',
      createdTime: '2026-12-10T10:00:00Z',
      total: 10000,
    },
    {
      id: 30,
      stageId: 'DT1072_65:PAY',
      ufDeadline: '2026-12-10',
      createdTime: '2026-12-05T10:00:00Z',
      total: 30000,
    },
    {
      id: 40,
      stageId: 'DT1072_65:NEW',
      ufDeadline: '',
      createdTime: '2026-12-15T10:00:00Z',
      total: 90000,
    },
  ];

  const ctx = {
    window: {
      NovaData: {
        getNovaStageMeta: (it) => ({ code: stageOrders[it.stageId] || 'ST-99' }),
      },
    },
    calculateTotalAmount: (it) => it.total || 0,
  };
  vm.runInNewContext(snippet, ctx);

  assert.deepEqual(
    ctx.sortPurchasesList([...sample], 'urgent').map((i) => i.id),
    [30, 20, 40, 10],
    'urgent should place earliest active deadline first and closed last',
  );
  assert.deepEqual(
    ctx.sortPurchasesList([...sample], 'deadline_asc').map((i) => i.id),
    [30, 20, 40, 10],
  );
  assert.deepEqual(
    ctx.sortPurchasesList([...sample], 'stage_asc').map((i) => i.id),
    [40, 20, 30, 10],
  );
  assert.deepEqual(
    ctx.sortPurchasesList([...sample], 'stage_desc').map((i) => i.id),
    [30, 40, 20, 10],
    'stage_desc prioritizes active highest stage first and puts closed at the bottom',
  );
  assert.deepEqual(
    ctx.sortPurchasesList([...sample], 'date_asc').map((i) => i.id),
    [10, 30, 20, 40],
  );
  assert.deepEqual(
    ctx.sortPurchasesList([...sample], 'amount_desc').map((i) => i.id),
    [40, 10, 30, 20],
  );
});

test('getAdaptiveTablePageSize uses 10 rows by default and preserves explicit overrides', () => {
  const snippet = extractFunction(RENDER_SRC, 'getAdaptiveTablePageSize');

  const desktopCtx = { TABLE_PAGE_SIZE: 8, window: { innerWidth: 1920, innerHeight: 1080 } };
  vm.runInNewContext(snippet, desktopCtx);
  assert.equal(desktopCtx.getAdaptiveTablePageSize(), 10);

  const mobileCtx = { TABLE_PAGE_SIZE: 8, window: { innerWidth: 375, innerHeight: 812 } };
  vm.runInNewContext(snippet, mobileCtx);
  assert.equal(mobileCtx.getAdaptiveTablePageSize(), 10);

  const overrideCtx = { TABLE_PAGE_SIZE: 25 };
  vm.runInNewContext(snippet, overrideCtx);
  assert.equal(overrideCtx.getAdaptiveTablePageSize(), 25);
});

test('calendar helper, 2D/3D triggers, and mobile CSS rules are wired properly', () => {
  const calSnippet = [
    extractFunction(APP_SRC, 'pad2'),
    extractFunction(APP_SRC, 'toDayKeyFromDate'),
    extractFunction(APP_SRC, 'parseCalendarDayKey'),
    extractFunction(APP_SRC, 'getCalItemRawDate'),
    extractFunction(APP_SRC, 'buildPurchaseCalendarData'),
  ].join('\n');

  const calCtx = {
    actualFields: { deadlineZakup: 'ufDeadline', shortDesc: 'ufDesc' },
    calculateTotalAmount: (it) => Number(it.sum) || 0,
    getShortDesc: (it) => it.ufDesc,
    window: {
      NovaData: {
        getNovaStageMeta: (it) => ({ code: it.code, label: 'Этап', color: '#22c55e' }),
      },
    },
  };
  vm.runInNewContext(calSnippet, calCtx);

  const cal = calCtx.buildPurchaseCalendarData(
    [
      {
        id: 101,
        ufDeadline: '2026-12-18T00:00:00+03:00',
        ufDesc: 'Болты',
        sum: 1200,
        code: 'ST-03',
      },
      { id: 102, ufDeadline: '18.12.2026', ufDesc: 'Гайки', sum: 800, code: 'ST-04' },
      {
        id: 103,
        ufDeadline: '',
        createdTime: '2026-12-09T12:00:00Z',
        ufDesc: 'Рулетки',
        sum: 2340,
        code: 'ST-06',
      },
    ],
    'deadline',
  );
  assert.equal(cal.totalCount, 3);
  assert.equal((cal.byDay['2026-12-18'] || []).length, 2);
  assert.equal(cal.unscheduled.length, 1);
  assert.equal(cal.unscheduled[0].id, '103');
  assert.deepEqual([...cal.months], ['2026-12']);

  const createdCal = calCtx.buildPurchaseCalendarData(
    [
      {
        id: 103,
        ufDeadline: '',
        createdTime: '2026-12-09T12:00:00Z',
        ufDesc: 'Рулетки',
        sum: 2340,
        code: 'ST-06',
      },
    ],
    'created',
  );
  assert.equal((createdCal.byDay['2026-12-09'] || []).length, 1);

  assert.match(APP_SRC, /carousel__indicator-counter/);
  assert.match(APP_SRC, /carousel__quick-viewport/);
  assert.match(APP_SRC, /carousel__quick-track/);
  assert.match(APP_SRC, /winSize = total <= 6 \? total : 5/);
  assert.match(APP_SRC, /carousel__progress/);
  assert.match(APP_SRC, /carousel__mobile-cal/);
  assert.match(SCENE_SRC, /stage-pager__status/);

  const filtersCss = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'css', 'filters.css'),
    'utf8',
  );
  const tableCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'css', 'table.css'), 'utf8');
  const cardsCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'css', 'cards.css'), 'utf8');
  assert.doesNotMatch(
    filtersCss,
    /@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\.sort-select\s*\{\s*display:\s*none/i,
  );
  assert.match(tableCss, /@media\s*\(max-width:\s*767px\)[\s\S]*?min-width:\s*0/);
  assert.match(cardsCss, /\.cal-popover:is\(:popover-open,\s*\.is-open\)/);
  assert.match(
    cardsCss,
    /\.carousel__quick-viewport\s*\{[\s\S]*?min-width:\s*0;[\s\S]*?overflow-x:\s*auto;/,
  );
  assert.doesNotMatch(cardsCss, /\.carousel__quick\s*\{[^}]*overflow-x:\s*auto/);
});
