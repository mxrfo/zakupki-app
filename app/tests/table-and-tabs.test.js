const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RENDER_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/render.js'), 'utf8');
const APP_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/nova-port/app.js'), 'utf8');
const VIEW_SRC = fs.readFileSync(path.join(__dirname, '../src/js/ui/modals/view.js'), 'utf8');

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
