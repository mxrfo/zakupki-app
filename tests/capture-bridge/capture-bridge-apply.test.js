const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const bridgeSource = fs.readFileSync(
  require.resolve('../../src/js/ui/parsers/capture-bridge.js'),
  'utf8',
);
const wizardSource = fs.readFileSync(require.resolve('../../src/js/ui/forms/wizard.js'), 'utf8');
const submitSource = fs.readFileSync(require.resolve('../../src/js/ui/forms/submit.js'), 'utf8');

function makeEl(initial = {}) {
  return {
    textContent: initial.textContent || '',
    hidden: !!initial.hidden,
    value: initial.value || '',
    dataset: { ...(initial.dataset || {}) },
    style: {},
    classList: { toggle() {}, remove() {}, add() {} },
    children: [],
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    appendChild() {},
    remove() {},
    setAttribute() {},
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs || {}, name) ? this.attrs[name] : null;
    },
    attrs: {},
  };
}

function makeContainer() {
  const cards = [];
  return {
    innerHTML: '',
    classList: { remove() {}, add() {}, toggle() {} },
    dataset: {},
    scrollTo() {},
    querySelector(sel) {
      if (sel === '.pos-empty') return this._empty || null;
      if (sel === '.pos-card:last-child') return cards[cards.length - 1] || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.pos-card') return cards.slice();
      if (sel === '[data-capture-id]') return cards.filter((c) => c.dataset && c.dataset.captureId);
      return [];
    },
    appendChild(el) {
      cards.push(el);
      this._empty = null;
    },
    removeChild(el) {
      const i = cards.indexOf(el);
      if (i >= 0) cards.splice(i, 1);
    },
    // test helper
    _cards: cards,
    _setCards(list) {
      cards.splice(0, cards.length, ...list);
    },
  };
}

function loadBridgeHarness(overrides = {}) {
  const store = new Map(Object.entries(overrides.storage || {}));
  const toasts = [];
  const listeners = {};
  const container = overrides.container || makeContainer();
  const elements = Object.assign(
    {
      'capture-bridge-status': makeEl(),
      'capture-bridge-apply': makeEl({ hidden: true }),
      'purchase-items-container': container,
    },
    overrides.elements || {},
  );
  const localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      if (overrides.throwOnSetItemKey === key) throw new Error('Quota exceeded');
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
  const document = {
    readyState: 'complete',
    getElementById(id) {
      return Object.prototype.hasOwnProperty.call(elements, id) ? elements[id] : null;
    },
    addEventListener() {},
    querySelector() {
      return null;
    },
  };
  const addDetailRowCalls = [];
  const sandbox = {
    window: {},
    document,
    localStorage,
    console: { debug() {}, warn() {}, error() {}, log() {} },
    URL,
    Date,
    Math,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    parseInt,
    parseFloat,
    isFinite,
    setTimeout,
    clearTimeout,
    crypto: {
      randomUUID() {
        return '11111111-1111-4111-8111-111111111111';
      },
      getRandomValues(arr) {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + 3) % 256;
        return arr;
      },
    },
    showToast: (msg, type) => toasts.push({ msg, type }),
    b24Ready: false,
    addDetailRow(data) {
      addDetailRowCalls.push(JSON.parse(JSON.stringify(data)));
      // simulate real addDetailRow: append a pos-card to container
      const card = {
        dataset: {},
        className: 'pos-card',
        _data: JSON.parse(JSON.stringify(data || {})),
        getAttribute(name) {
          return name === 'data-capture-id' ? this.dataset.captureId || null : null;
        },
        setAttribute(name, value) {
          if (name === 'data-capture-id') this.dataset.captureId = value;
        },
        remove() {
          container.removeChild(card);
        },
        querySelector(sel) {
          if (sel === '.det-price')
            return { value: String((this._data && this._data.price) ?? '') };
          if (sel === '.det-qty') return { value: String((this._data && this._data.qty) ?? 1) };
          return null;
        },
      };
      container.appendChild(card);
      return card;
    },
  };
  if (typeof overrides.calculateAllTotals === 'function')
    sandbox.calculateAllTotals = overrides.calculateAllTotals;
  if (typeof overrides.updateHeaderSum === 'function')
    sandbox.updateHeaderSum = overrides.updateHeaderSum;
  sandbox.window = sandbox;
  sandbox.window.localStorage = localStorage;
  sandbox.window.document = document;
  sandbox.window.showToast = sandbox.showToast;
  sandbox.window.crypto = sandbox.crypto;
  sandbox.window.open = () => null;
  sandbox.window.addEventListener = (name, fn) => {
    (listeners[name] ||= []).push(fn);
  };
  sandbox.window.removeEventListener = () => {};
  sandbox.window.dispatchEvent = (event) => {
    (listeners[event.type] || []).forEach((fn) => fn(event));
  };
  sandbox.Date.now = () => overrides.now || 1700000000000;

  vm.createContext(sandbox);
  vm.runInContext(bridgeSource, sandbox);
  return { sandbox, store, toasts, elements, container, addDetailRowCalls, localStorage };
}

const NOW = 1700000000000;

function validCapture(overrides = {}) {
  return {
    id: 'cap-1',
    ts: NOW,
    sourceUrl: 'https://example.com/product/1',
    product: {
      name: 'Товар',
      price: 12.5,
      supplier: 'Acme',
      article: 'A-1',
      description: 'Описание',
      characteristics: { Цвет: 'Красный' },
    },
    ...overrides,
  };
}

test('applyCaptureQueueToCreateModal adds one card per capture with data-capture-id and no purpose', () => {
  const { sandbox, addDetailRowCalls, container } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a' })]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();

  assert.equal(addDetailRowCalls.length, 1);
  assert.equal(addDetailRowCalls[0].name, 'Товар');
  assert.equal(addDetailRowCalls[0].qty, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(addDetailRowCalls[0], 'purpose'), false);
  assert.equal(container._cards.length, 1);
  assert.equal(container._cards[0].dataset.captureId, 'cap-a');
});

test('cancel/reopen (reset then apply) reapplies captures once, no double apply', () => {
  const { sandbox, addDetailRowCalls, container } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a' })]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addDetailRowCalls.length, 1);

  // simulate cancel: modal closes, container cleared, reopen happens
  container._setCards([]);
  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addDetailRowCalls.length, 2);
  assert.equal(container._cards.length, 1);
  assert.equal(container._cards[0].dataset.captureId, 'cap-a');

  // applying again without reset should not double-apply
  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addDetailRowCalls.length, 2);
});

test('kept row cleared from buffer; deleted row remains buffered for finalize', () => {
  const { sandbox, container, localStorage } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([
    validCapture({ id: 'keep-me', ts: NOW - 100 }),
    validCapture({ id: 'delete-me', ts: NOW - 200 }),
  ]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(container._cards.length, 2);
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue().map((c) => c.id))),
    [],
  );

  // simulate user deleting one capture row
  const toDelete = container._cards.find((c) => c.dataset.captureId === 'delete-me');
  assert.ok(toDelete);
  container.removeChild(toDelete);
  assert.equal(container._cards.length, 1);

  sandbox.clearAppliedCaptures();
  const queue = sandbox.getAppCaptureQueue();
  // keep-me was cleared; delete-me remains in buffer (not lost) until finalize/restore
  assert.deepStrictEqual(JSON.parse(JSON.stringify(queue.map((c) => c.id))), []);
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(
    buf.map((x) => x.id),
    ['delete-me'],
  );
});

test('applyPendingCaptureOnButton applies only captures that arrived after modal opened and hides button when none', () => {
  const { sandbox, addDetailRowCalls, container, elements } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-old', ts: NOW - 200 })]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addDetailRowCalls.length, 1);

  // new capture arrives after modal opened (cap-old already moved to buffer)
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-new', ts: NOW - 100 })]);
  // simulate status refresh after message arrival
  sandbox.updateCaptureBridgeStatus();
  assert.equal(elements['capture-bridge-apply'].hidden, false);

  sandbox.applyPendingCaptureOnButton();
  assert.equal(addDetailRowCalls.length, 2);
  assert.deepEqual(addDetailRowCalls[1].name, 'Товар');
  assert.equal(container._cards.length, 2);
  const ids = container._cards.map((c) => c.dataset.captureId).sort();
  assert.deepEqual(ids, ['cap-new', 'cap-old']);

  // no unapplied captures remain
  assert.equal(elements['capture-bridge-apply'].hidden, true);

  // clicking/applying again does nothing
  sandbox.applyPendingCaptureOnButton();
  assert.equal(addDetailRowCalls.length, 2);
});

test('edit mode / update branch does not clear queue (create branch does)', () => {
  const { sandbox, store } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a' })]);
  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();

  // Simulate submit.js behavior by evaluating its source in a sandbox where we control BX24.
  // We verify: edit path (crm.item.update at top level) does NOT call clear/finalize,
  // create path (crm.item.add) DOES clear/finalize on success.
  const calls = { clear: 0, finalize: 0 };
  const submitSandbox = {
    window: {},
    document: {
      getElementById(id) {
        const map = {
          'edit-item-id': { value: '123' }, // edit mode
          'create-deadline': { value: '2026-12-20' },
          'create-dept': { value: '7', options: [{ text: 'IT' }], selectedIndex: 0 },
          'create-short-desc': { value: 'Desc' },
          'create-amount-product': { value: '100' },
          'create-section': { value: '', options: [{ text: '' }], selectedIndex: 0 },
          'create-direction': { value: '', options: [{ text: '' }], selectedIndex: 0 },
          'btn-save-create': { disabled: false, innerText: '' },
          'purchase-items-container': {
            querySelectorAll() {
              return [];
            },
          },
        };
        return map[id] || makeEl();
      },
      querySelectorAll() {
        return [];
      },
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    JSON,
    Math,
    Date,
    parseInt,
    parseFloat,
    isFinite,
    Number,
    String,
    showToast() {},
    logAction() {},
    getApiErrorMessage() {
      return 'err';
    },
    closeModal() {},
    invalidateSuggestions() {},
    loadAllData() {},
    clearAppliedCaptures() {
      calls.clear += 1;
    },
    finalizeSubmittedCaptures(ids) {
      calls.finalize += 1;
      // mimic real finalize for this harness
      if (sandbox.finalizeSubmittedCaptures) return sandbox.finalizeSubmittedCaptures(ids);
      return { ok: true };
    },
    validateCreateStep() {
      return true;
    },
    goCreateStep() {},
    getStageIdByName() {
      return null;
    },
    parseAmount(v) {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : NaN;
    },
    spStages: {},
    items: [],
    departments: [{ ID: '7', NAME: 'IT' }],
    settings: { deptShortNames: { 7: 'IT' } },
    fieldDefs: {},
    actualFields: {
      shortDesc: 'sd',
      deadlineZakup: 'dl',
      dept: 'dept',
      creator: 'creator',
      amountProduct: 'ap',
      section: 'sec',
      direction: 'dir',
      combinedDir: 'cd',
      detailName: 'dn',
      detailPurpose: 'dp',
      detailPrice: 'dpr',
      detailQty: 'dq',
      detailLink: 'dlnk',
      detailSupplier: 'ds',
      detailArticle: 'da',
      detailNote: 'dno',
      taskSbor: 'ts',
    },
    currentCategoryId: 1,
    currentUser: { ID: 1 },
    isTestMode: false,
    currentScenario: 'none',
    ENTITY_TYPE_ID: 1,
    runScenarioAfterCreate() {},
    BX24: {
      callMethod(method, params, cb) {
        // Simulate success for both add and update
        cb({
          error() {
            return null;
          },
          data() {
            return { item: { id: 999 } };
          },
        });
      },
    },
    getShortDesc() {
      return '';
    },
    Array,
    Object,
  };
  submitSandbox.window = submitSandbox;
  vm.createContext(submitSandbox);
  vm.runInContext(submitSource, submitSandbox);

  // edit mode (edit-item-id = '123')
  submitSandbox.submitCreateRequest({ preventDefault() {} });
  assert.equal(calls.clear, 0, 'clearAppliedCaptures must NOT be called in edit/update branch');
  assert.equal(
    calls.finalize,
    0,
    'finalizeSubmittedCaptures must NOT be called in edit/update branch',
  );
  // Hybrid model: apply moved capture to buffer; edit submit must not delete it.
  const bufAfterEdit = JSON.parse(store.get('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(
    bufAfterEdit.map((c) => c.id),
    ['cap-a'],
  );

  // now create mode
  submitSandbox.document.getElementById = (id) => {
    const map = {
      'edit-item-id': { value: '' }, // create mode
      'create-deadline': { value: '2026-12-20' },
      'create-dept': { value: '7', options: [{ text: 'IT' }], selectedIndex: 0 },
      'create-short-desc': { value: 'Desc' },
      'create-amount-product': { value: '100' },
      'create-section': { value: '', options: [{ text: '' }], selectedIndex: 0 },
      'create-direction': { value: '', options: [{ text: '' }], selectedIndex: 0 },
      'btn-save-create': { disabled: false, innerText: '' },
    };
    return (
      map[id] || {
        value: '',
        innerText: '',
        disabled: false,
        options: [{ text: '' }],
        selectedIndex: 0,
        style: {},
        classList: { toggle() {} },
      }
    );
  };
  submitSandbox.document.querySelectorAll = () => [];
  submitSandbox.submitCreateRequest({ preventDefault() {} });
  assert.equal(
    calls.finalize,
    1,
    'finalizeSubmittedCaptures must be called once on successful create',
  );
});

test('apply recalculates aggregate (create amount reflects applied positions)', () => {
  const amountEl = makeEl({ value: '' });
  let calcCalls = 0;
  const { sandbox } = loadBridgeHarness({
    elements: { 'create-amount-product': amountEl },
    calculateAllTotals() {
      calcCalls += 1;
      let sum = 0;
      const container = sandbox.document.getElementById('purchase-items-container');
      container._cards.forEach((card) => {
        const price = parseFloat((card.querySelector('.det-price') || {}).value) || 0;
        const qty = parseFloat((card.querySelector('.det-qty') || {}).value) || 0;
        sum += price * qty;
      });
      amountEl.value = sum > 0 ? sum.toFixed(2) : '';
    },
  });
  sandbox.saveAppCaptureQueue([
    validCapture({
      id: 'cap-sum',
      product: {
        name: 'Товар',
        price: 12.5,
        supplier: 'Acme',
        article: 'A-1',
        description: '',
        characteristics: {},
      },
    }),
  ]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();

  assert.equal(calcCalls, 1);
  assert.equal(amountEl.value, '12.50');
});

test('edit mode: apply does not apply and button is hidden/disabled; queue untouched', () => {
  const { sandbox, addDetailRowCalls, container, elements } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a' })]);

  sandbox.setCaptureApplyMode('edit');
  sandbox.updateCaptureBridgeStatus();

  assert.equal(elements['capture-bridge-apply'].hidden, true);
  assert.equal(elements['capture-bridge-apply'].disabled, true);

  const applied = sandbox.applyPendingCaptureOnButton();
  assert.equal(applied, 0);
  assert.equal(addDetailRowCalls.length, 0);
  assert.equal(container._cards.length, 0);
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue().map((c) => c.id))),
    ['cap-a'],
  );
});

test('wizard wiring: openCreateModal sets create mode, resets, then applies capture queue', () => {
  const calls = [];
  const el = (v = '') => ({
    value: v,
    innerText: '',
    textContent: '',
    disabled: false,
    style: {},
    dataset: {},
    hidden: false,
    classList: { toggle() {}, remove() {}, add() {} },
    options: [{ text: '' }],
    selectedIndex: 0,
    innerHTML: '',
    appendChild() {},
    setAttribute() {},
    removeAttribute() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    insertAdjacentElement() {},
    scrollTo() {},
  });
  const elements = {
    'create-dept': Object.assign(el(''), { innerHTML: '' }),
    'create-modal-title': el(''),
    'create-modal-eyebrow': el(''),
    'form-create': { reset() {} },
    'edit-item-id': el(''),
    'purchase-items-container': Object.assign(el(''), {
      innerHTML: '',
      classList: { remove() {}, add() {}, toggle() {} },
      dataset: {},
      scrollTo() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    }),
    'create-amount-product': el(''),
    'btn-save-create': el(''),
    'create-modal-content': Object.assign(el(''), { dataset: {}, style: {} }),
    'create-short-desc': { value: '', dataset: {}, classList: { toggle() {} } },
    'create-deadline': {
      value: '',
      classList: { remove() {}, add() {}, toggle() {} },
      setAttribute() {},
      removeAttribute() {},
      oninput: null,
      parentElement: {
        querySelector() {
          return { remove() {} };
        },
      },
      addEventListener() {},
      dispatchEvent() {},
      insertAdjacentElement() {},
    },
    'create-section': Object.assign(el(''), { innerHTML: '', value: '' }),
    'create-direction': Object.assign(el(''), { innerHTML: '' }),
    'cs-fill': { style: {} },
    'btn-create-back': { style: {} },
    'btn-create-next': { style: {} },
    'modal-create': { style: {} },
    'create-header-sum': { innerText: '', classList: { toggle() {} } },
  };
  const sandbox = {
    window: {},
    document: {
      getElementById(id) {
        return elements[id] || el('');
      },
      querySelectorAll() {
        return [];
      },
      querySelector() {
        return null;
      },
      createElement() {
        return el('');
      },
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    departments: [{ ID: '7', NAME: 'IT' }],
    settings: { visibleDepts: ['7'], deptShortNames: { 7: 'IT' }, listDependencies: {} },
    fieldDefs: {},
    actualFields: { section: 'sec', direction: 'dir' },
    showToast() {},
    escapeHtml(s) {
      return String(s || '');
    },
    renderEmptyState() {},
    buildItemSuggestions() {},
    updateHeaderSum() {},
    calculateAllTotals() {},
    renderCreateSummary() {},
    setCaptureApplyMode(mode) {
      calls.push(['mode', mode]);
    },
    resetCaptureApplyState() {
      calls.push(['reset']);
    },
    applyCaptureQueueToCreateModal() {
      calls.push(['apply']);
    },
    Date,
    JSON,
    Math,
    String,
    Number,
    Array,
    Object,
    parseInt,
    parseFloat,
    isFinite,
    Event: function Event() {
      this.type = arguments[0];
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(wizardSource, sandbox);

  sandbox.openCreateModal();

  const names = calls.map((c) => c[0]);
  assert.deepEqual(names, ['mode', 'reset', 'apply']);
  assert.equal(calls[0][1], 'create');
});

test('wizard wiring: openEditModal sets edit mode (no create apply)', () => {
  const calls = [];
  const el = (v = '') => ({
    value: v,
    innerText: '',
    textContent: '',
    disabled: false,
    style: {},
    dataset: {},
    hidden: false,
    classList: { toggle() {}, remove() {}, add() {} },
    options: [{ text: '' }],
    selectedIndex: 0,
    innerHTML: '',
    appendChild() {},
    setAttribute() {},
    removeAttribute() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    insertAdjacentElement() {},
    scrollTo() {},
  });
  const elements = {
    'create-dept': Object.assign(el(''), { innerHTML: '' }),
    'create-modal-title': el(''),
    'create-modal-eyebrow': el(''),
    'form-create': { reset() {} },
    'edit-item-id': el(''),
    'purchase-items-container': Object.assign(el(''), {
      innerHTML: '',
      classList: { remove() {}, add() {}, toggle() {} },
      dataset: {},
      scrollTo() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    }),
    'create-amount-product': el(''),
    'btn-save-create': el(''),
    'create-modal-content': Object.assign(el(''), { dataset: {}, style: {} }),
    'create-short-desc': { value: '', dataset: {}, classList: { toggle() {} } },
    'create-deadline': {
      value: '',
      classList: { remove() {}, add() {}, toggle() {} },
      setAttribute() {},
      removeAttribute() {},
      oninput: null,
      parentElement: {
        querySelector() {
          return { remove() {} };
        },
      },
      addEventListener() {},
      dispatchEvent() {},
      insertAdjacentElement() {},
    },
    'create-section': Object.assign(el(''), { innerHTML: '', value: '' }),
    'create-direction': Object.assign(el(''), { innerHTML: '' }),
    'cs-fill': { style: {} },
    'btn-create-back': { style: {} },
    'btn-create-next': { style: {} },
    'modal-create': { style: {} },
    'create-header-sum': { innerText: '', classList: { toggle() {} } },
  };
  const sandbox = {
    window: {},
    document: {
      getElementById(id) {
        return elements[id] || el('');
      },
      querySelectorAll() {
        return [];
      },
      querySelector() {
        return null;
      },
      createElement() {
        return el('');
      },
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    departments: [{ ID: '7', NAME: 'IT' }],
    settings: { visibleDepts: ['7'], deptShortNames: { 7: 'IT' }, listDependencies: {} },
    fieldDefs: {},
    actualFields: {
      section: 'sec',
      direction: 'dir',
      deadlineZakup: 'dl',
      dept: 'dept',
      amountProduct: 'ap',
      detailName: 'dn',
      detailPurpose: 'dp',
      detailPrice: 'dpr',
      detailQty: 'dq',
      detailLink: 'dlnk',
      detailSupplier: 'ds',
      detailArticle: 'da',
      detailNote: 'dno',
    },
    items: [
      {
        id: 5,
        stageId: 'S1',
        createdTime: '2026-01-01',
        sd: 'desc',
        dl: '2026-12-20',
        dept: '7',
        ap: 100,
      },
    ],
    spStages: { S1: { color: '#fff' } },
    showToast() {},
    escapeHtml(s) {
      return String(s || '');
    },
    getShortDesc() {
      return 'desc';
    },
    parseAmount(v) {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : NaN;
    },
    renderEmptyState() {},
    buildItemSuggestions() {},
    updateHeaderSum() {},
    calculateAllTotals() {},
    renderCreateSummary() {},
    addDetailRow() {},
    setCaptureApplyMode(mode) {
      calls.push(['mode', mode]);
    },
    resetCaptureApplyState() {
      calls.push(['reset']);
    },
    applyCaptureQueueToCreateModal() {
      calls.push(['apply']);
    },
    Date,
    JSON,
    Math,
    String,
    Number,
    Array,
    Object,
    parseInt,
    parseFloat,
    isFinite,
    Event: function Event() {
      this.type = arguments[0];
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(wizardSource, sandbox);

  sandbox.openEditModal(5);

  assert.deepEqual(calls, [['mode', 'edit']]);
});

test('status shows queue before apply and applied count after apply; button hides', () => {
  const { sandbox, elements } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([
    validCapture({ id: 'cap-a', ts: NOW - 100 }),
    validCapture({ id: 'cap-b', ts: NOW - 200 }),
  ]);

  sandbox.resetCaptureApplyState();
  sandbox.updateCaptureBridgeStatus();
  assert.equal(elements['capture-bridge-apply'].hidden, false);
  assert.ok(elements['capture-bridge-status'].textContent.includes(': 2'));
  assert.equal(elements['capture-bridge-apply'].textContent.includes('(2)'), true);

  sandbox.applyPendingCaptureOnButton();

  // Hybrid: applied captures moved to buffer, so queue is empty and K shows buffer count.
  const text = elements['capture-bridge-status'].textContent;
  assert.ok(text.includes(': 2'));
  assert.ok(text.includes(': 0'));
  assert.equal(elements['capture-bridge-apply'].hidden, true);
});

test('status shows partial apply with total queue count (K=1,U=2,N=2)', () => {
  const { sandbox, elements } = loadBridgeHarness();
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: NOW - 100 })]);

  sandbox.resetCaptureApplyState();
  sandbox.applyPendingCaptureOnButton();

  // two more captures arrive after first was applied (cap-a is now in buffer, not queue)
  sandbox.saveAppCaptureQueue([
    validCapture({ id: 'cap-c', ts: NOW - 300 }),
    validCapture({ id: 'cap-b', ts: NOW - 200 }),
  ]);
  sandbox.updateCaptureBridgeStatus();

  const text = elements['capture-bridge-status'].textContent;
  assert.ok(text.includes(': 1'));
  assert.ok(text.includes(': 2'));
  assert.equal(elements['capture-bridge-apply'].hidden, false);
  assert.ok(elements['capture-bridge-apply'].textContent.includes('(2)'));
});

test('create submit clears collected capture ids even if DOM rows were removed after submit start', () => {
  const calls = { clearIdsArgs: [], clearApplied: 0 };
  const submitSandbox = {
    window: { __captureIdsToClear: null },
    document: {
      getElementById(id) {
        const map = {
          'edit-item-id': { value: '' },
          'create-deadline': { value: '2026-12-20' },
          'create-dept': { value: '7', options: [{ text: 'IT' }], selectedIndex: 0 },
          'create-short-desc': { value: 'Desc' },
          'create-amount-product': { value: '100' },
          'create-section': { value: '', options: [{ text: '' }], selectedIndex: 0 },
          'create-direction': { value: '', options: [{ text: '' }], selectedIndex: 0 },
          'btn-save-create': { disabled: false, innerText: '' },
        };
        return map[id] || makeEl();
      },
      querySelectorAll(sel) {
        if (sel === '#purchase-items-container [data-capture-id]') {
          return [{ dataset: { captureId: 'cap-a' } }, { dataset: { captureId: 'cap-b' } }];
        }
        return [];
      },
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    JSON,
    Math,
    Date,
    parseInt,
    parseFloat,
    isFinite,
    Number,
    String,
    showToast() {},
    logAction() {},
    getApiErrorMessage() {
      return 'err';
    },
    closeModal() {},
    invalidateSuggestions() {},
    loadAllData() {},
    clearCaptureIds(ids) {
      calls.clearIdsArgs.push(Array.isArray(ids) ? ids.slice() : ids);
      return Array.isArray(ids) ? ids.length : 0;
    },
    clearAppliedCaptures() {
      calls.clearApplied += 1;
    },
    validateCreateStep() {
      return true;
    },
    goCreateStep() {},
    getStageIdByName() {
      return null;
    },
    parseAmount(v) {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : NaN;
    },
    spStages: {},
    items: [],
    departments: [{ ID: '7', NAME: 'IT' }],
    settings: { deptShortNames: { 7: 'IT' } },
    fieldDefs: {},
    actualFields: {
      shortDesc: 'sd',
      deadlineZakup: 'dl',
      dept: 'dept',
      creator: 'creator',
      amountProduct: 'ap',
      section: 'sec',
      direction: 'dir',
      combinedDir: 'cd',
      detailName: 'dn',
      detailPurpose: 'dp',
      detailPrice: 'dpr',
      detailQty: 'dq',
      detailLink: 'dlnk',
      detailSupplier: 'ds',
      detailArticle: 'da',
      detailNote: 'dno',
      taskSbor: 'ts',
    },
    currentCategoryId: 1,
    currentUser: { ID: 1 },
    isTestMode: false,
    currentScenario: 'none',
    ENTITY_TYPE_ID: 1,
    runScenarioAfterCreate() {},
    BX24: {
      callMethod(method, params, cb) {
        // Simulate DOM rows gone by the time callback runs
        submitSandbox.document.querySelectorAll = () => [];
        cb({
          error() {
            return null;
          },
          data() {
            return { item: { id: 999 } };
          },
        });
      },
    },
  };
  submitSandbox.window = submitSandbox;
  vm.createContext(submitSandbox);
  vm.runInContext(submitSource, submitSandbox);

  submitSandbox.submitCreateRequest({ preventDefault() {} });

  assert.equal(calls.clearIdsArgs.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.clearIdsArgs[0])), ['cap-a', 'cap-b']);
  assert.deepEqual(JSON.parse(JSON.stringify(submitSandbox.window.__captureIdsToClear)), [
    'cap-a',
    'cap-b',
  ]);
  assert.equal(calls.clearApplied, 0);
});

test('create submit does not clear captures when create fails', () => {
  const calls = { clearIds: 0, clearApplied: 0 };
  const submitSandbox = {
    window: {},
    document: {
      getElementById(id) {
        const map = {
          'edit-item-id': { value: '' },
          'create-deadline': { value: '2026-12-20' },
          'create-dept': { value: '7', options: [{ text: 'IT' }], selectedIndex: 0 },
          'create-short-desc': { value: 'Desc' },
          'create-amount-product': { value: '100' },
          'create-section': { value: '', options: [{ text: '' }], selectedIndex: 0 },
          'create-direction': { value: '', options: [{ text: '' }], selectedIndex: 0 },
          'btn-save-create': { disabled: false, innerText: '' },
        };
        return map[id] || makeEl();
      },
      querySelectorAll(sel) {
        if (sel === '#purchase-items-container [data-capture-id]') {
          return [{ dataset: { captureId: 'cap-a' } }];
        }
        return [];
      },
    },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    JSON,
    Math,
    Date,
    parseInt,
    parseFloat,
    isFinite,
    Number,
    String,
    showToast() {},
    logAction() {},
    getApiErrorMessage() {
      return 'err';
    },
    closeModal() {},
    invalidateSuggestions() {},
    loadAllData() {},
    clearCaptureIds() {
      calls.clearIds += 1;
    },
    clearAppliedCaptures() {
      calls.clearApplied += 1;
    },
    validateCreateStep() {
      return true;
    },
    goCreateStep() {},
    getStageIdByName() {
      return null;
    },
    parseAmount(v) {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : NaN;
    },
    spStages: {},
    items: [],
    departments: [{ ID: '7', NAME: 'IT' }],
    settings: { deptShortNames: { 7: 'IT' } },
    fieldDefs: {},
    actualFields: {
      shortDesc: 'sd',
      deadlineZakup: 'dl',
      dept: 'dept',
      creator: 'creator',
      amountProduct: 'ap',
      section: 'sec',
      direction: 'dir',
      combinedDir: 'cd',
      detailName: 'dn',
      detailPurpose: 'dp',
      detailPrice: 'dpr',
      detailQty: 'dq',
      detailLink: 'dlnk',
      detailSupplier: 'ds',
      detailArticle: 'da',
      detailNote: 'dno',
      taskSbor: 'ts',
    },
    currentCategoryId: 1,
    currentUser: { ID: 1 },
    isTestMode: false,
    currentScenario: 'none',
    ENTITY_TYPE_ID: 1,
    runScenarioAfterCreate() {},
    BX24: {
      callMethod(method, params, cb) {
        cb({
          error() {
            return { message: 'fail' };
          },
          data() {
            return null;
          },
        });
      },
    },
  };
  submitSandbox.window = submitSandbox;
  vm.createContext(submitSandbox);
  vm.runInContext(submitSource, submitSandbox);

  submitSandbox.submitCreateRequest({ preventDefault() {} });

  assert.equal(calls.clearIds, 0);
  assert.equal(calls.clearApplied, 0);
});

function loadBridgeHarnessWithSession(overrides = {}) {
  const store = overrides.store || new Map(Object.entries(overrides.storage || {}));
  const sessionStore =
    overrides.sessionStore || new Map(Object.entries(overrides.sessionStorage || {}));
  const toasts = [];
  const listeners = {};
  const container = overrides.container || makeContainer();
  const elements = Object.assign(
    {
      'capture-bridge-status': makeEl(),
      'capture-bridge-apply': makeEl({ hidden: true }),
      'purchase-items-container': container,
    },
    overrides.elements || {},
  );
  const localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      if (overrides.throwOnSetItemKey === key) throw new Error('Quota exceeded');
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
  const sessionStorage = {
    getItem(key) {
      return sessionStore.has(key) ? sessionStore.get(key) : null;
    },
    setItem(key, value) {
      if (overrides.throwOnSessionSetItemKey === key) throw new Error('Session quota exceeded');
      sessionStore.set(key, String(value));
    },
    removeItem(key) {
      sessionStore.delete(key);
    },
  };
  const document = {
    readyState: 'complete',
    getElementById(id) {
      return Object.prototype.hasOwnProperty.call(elements, id) ? elements[id] : null;
    },
    addEventListener() {},
    querySelector() {
      return null;
    },
  };
  const addDetailRowCalls = [];
  const sandbox = {
    window: {},
    document,
    localStorage,
    sessionStorage,
    console: { debug() {}, warn() {}, error() {}, log() {} },
    URL,
    Date,
    Math,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    parseInt,
    parseFloat,
    isFinite,
    setTimeout,
    clearTimeout,
    crypto: {
      randomUUID() {
        return '11111111-1111-4111-8111-111111111111';
      },
      getRandomValues(arr) {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 7 + 3) % 256;
        return arr;
      },
    },
    showToast: (msg, type) => toasts.push({ msg, type }),
    b24Ready: false,
    addDetailRow(data) {
      addDetailRowCalls.push(JSON.parse(JSON.stringify(data)));
      const card = {
        dataset: {},
        className: 'pos-card',
        _data: JSON.parse(JSON.stringify(data || {})),
        getAttribute(name) {
          return name === 'data-capture-id' ? this.dataset.captureId || null : null;
        },
        setAttribute(name, value) {
          if (name === 'data-capture-id') this.dataset.captureId = value;
        },
        remove() {
          container.removeChild(card);
        },
        querySelector(sel) {
          if (sel === '.det-price')
            return { value: String((this._data && this._data.price) ?? '') };
          if (sel === '.det-qty') return { value: String((this._data && this._data.qty) ?? 1) };
          return null;
        },
      };
      container.appendChild(card);
      return card;
    },
  };
  sandbox.window = sandbox;
  sandbox.window.localStorage = localStorage;
  sandbox.window.sessionStorage = sessionStorage;
  sandbox.window.document = document;
  sandbox.window.showToast = sandbox.showToast;
  sandbox.window.crypto = sandbox.crypto;
  sandbox.window.open = () => null;
  sandbox.window.addEventListener = (name, fn) => {
    (listeners[name] ||= []).push(fn);
  };
  sandbox.window.removeEventListener = () => {};
  sandbox.Date.now = () => overrides.now || NOW;

  vm.createContext(sandbox);
  vm.runInContext(bridgeSource, sandbox);
  return {
    sandbox,
    store,
    sessionStore,
    toasts,
    elements,
    container,
    addDetailRowCalls,
    localStorage,
    sessionStorage,
  };
}

test('hybrid: apply moves ids from queue to buffer; status K=2, N=0, button hidden', () => {
  const { sandbox, elements, localStorage } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  sandbox.saveAppCaptureQueue([
    validCapture({ id: 'cap-a', ts: NOW - 100 }),
    validCapture({ id: 'cap-b', ts: NOW - 200 }),
  ]);

  sandbox.resetCaptureApplyState();
  sandbox.applyPendingCaptureOnButton();

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue().map((c) => c.id))),
    [],
  );
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(buf.map((x) => x.id).sort(), ['cap-a', 'cap-b']);
  assert.ok(buf.every((x) => x.tab === 'tab-a'));
  const text = elements['capture-bridge-status'].textContent;
  assert.ok(text.includes(': 2'));
  assert.ok(text.includes(': 0'));
  assert.equal(elements['capture-bridge-apply'].hidden, true);
});

test('hybrid: cancel/reopen restores same captures once and applies them again', () => {
  const { sandbox, addDetailRowCalls, container, localStorage } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: NOW - 100 })]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addDetailRowCalls.length, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue())), []);

  // cancel/close: rows cleared visually, reopen triggers reset+apply
  container._setCards([]);
  sandbox.resetCaptureApplyState();
  // restore should put capture back in queue before auto-apply
  const qAfterReset = sandbox.getAppCaptureQueue().map((c) => c.id);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(qAfterReset)), ['cap-a']);

  sandbox.applyCaptureQueueToCreateModal();
  assert.equal(addDetailRowCalls.length, 2);
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue().map((c) => c.id))),
    [],
  );
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(
    buf.map((x) => x.id),
    ['cap-a'],
  );
});

test('hybrid: finalizeSubmittedCaptures deletes submitted ids from buffer/queue', () => {
  const { sandbox, localStorage } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  sandbox.saveAppCaptureQueue([
    validCapture({ id: 'cap-a', ts: NOW - 100 }),
    validCapture({ id: 'cap-b', ts: NOW - 200 }),
  ]);
  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue())), []);

  const result = sandbox.finalizeSubmittedCaptures(['cap-a', 'cap-b']);
  assert.equal(result.ok, true);
  assert.equal(result.removed, 2);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue())), []);
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(buf, []);
});

test('hybrid: deleted row capture is restored to queue on finalize', () => {
  const { sandbox, container } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  sandbox.saveAppCaptureQueue([
    validCapture({ id: 'keep-me', ts: NOW - 100 }),
    validCapture({ id: 'delete-me', ts: NOW - 200 }),
  ]);
  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();

  // user deleted one row; submit collects only remaining row
  const toDelete = container._cards.find((c) => c.dataset.captureId === 'delete-me');
  container.removeChild(toDelete);

  const result = sandbox.finalizeSubmittedCaptures(['keep-me']);
  assert.equal(result.ok, true);
  assert.equal(result.removed, 1);
  assert.equal(result.restored, 1);
  const queueIds = sandbox.getAppCaptureQueue().map((c) => c.id);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(queueIds)), ['delete-me']);
});

test('hybrid: create failure leaves buffer intact', () => {
  const { sandbox, localStorage } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: NOW - 100 })]);
  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();

  // simulate create failure: no finalize called
  const queue = sandbox.getAppCaptureQueue();
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(queue)), []);
  assert.deepStrictEqual(
    buf.map((x) => x.id),
    ['cap-a'],
  );
});

test('hybrid: manual clear clears queue+buffer', () => {
  const { sandbox, localStorage } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-q', ts: NOW - 100 })]);
  // also put something in buffer
  localStorage.setItem(
    'zakupki.app.captures.applied.v1',
    JSON.stringify([
      {
        id: 'cap-buf',
        capture: validCapture({ id: 'cap-buf', ts: NOW - 200 }),
        tab: 'tab-a',
        at: NOW,
      },
    ]),
  );

  const ok = sandbox.clearAllCaptures();
  assert.equal(ok, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue())), []);
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(buf, []);
});

test('hybrid: buffer TTL prunes old entries', () => {
  const now = NOW;
  const { sandbox, localStorage } = loadBridgeHarnessWithSession({
    now,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  localStorage.setItem(
    'zakupki.app.captures.applied.v1',
    JSON.stringify([
      {
        id: 'old',
        capture: validCapture({ id: 'old', ts: now - 3 * 60 * 60 * 1000 }),
        tab: 'tab-a',
        at: now - 3 * 60 * 60 * 1000,
      },
      {
        id: 'fresh',
        capture: validCapture({ id: 'fresh', ts: now - 1000 }),
        tab: 'tab-a',
        at: now - 1000,
      },
    ]),
  );

  sandbox.updateCaptureBridgeStatus();
  const buf = JSON.parse(localStorage.getItem('zakupki.app.captures.applied.v1') || '[]');
  assert.deepStrictEqual(
    buf.map((x) => x.id),
    ['fresh'],
  );
});

test('hybrid: storage write failure keeps queue unchanged and shows error', () => {
  const { sandbox, toasts, container } = loadBridgeHarnessWithSession({
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
    throwOnSetItemKey: 'zakupki.app.captures.applied.v1',
  });
  sandbox.saveAppCaptureQueue([validCapture({ id: 'cap-a', ts: NOW - 100 })]);

  sandbox.resetCaptureApplyState();
  sandbox.applyCaptureQueueToCreateModal();

  // Move to buffer failed => queue must remain intact, no phantom success
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(sandbox.getAppCaptureQueue().map((c) => c.id))),
    ['cap-a'],
  );
  assert.ok(toasts.some((t) => t.type === 'error'));
  // DOM row may be rolled back; at minimum queue not lost
  assert.ok(container._cards.length === 0 || container._cards.length === 1);
});

test('hybrid: two tabs isolate buffer; tab A restore returns only its captures', () => {
  const sharedStore = new Map();
  const tabA = loadBridgeHarnessWithSession({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-a' },
  });
  const tabB = loadBridgeHarnessWithSession({
    store: sharedStore,
    sessionStorage: { 'zakupki.capture.tab.v1': 'tab-b' },
  });

  tabA.sandbox.saveAppCaptureQueue([
    validCapture({ id: 'cap-a', ts: NOW - 100 }),
    validCapture({ id: 'cap-b', ts: NOW - 200 }),
  ]);
  tabA.sandbox.resetCaptureApplyState();
  tabA.sandbox.applyPendingCaptureOnButton();
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(tabA.sandbox.getAppCaptureQueue().map((c) => c.id))),
    [],
  );

  // Tab B sees no queue items and cannot see tab A buffer as its own K
  tabB.sandbox.resetCaptureApplyState();
  tabB.sandbox.updateCaptureBridgeStatus();
  assert.equal(tabB.elements['capture-bridge-apply'].hidden, true);
  assert.ok(tabB.elements['capture-bridge-status'].textContent.includes(': 0'));
  // tab B should not show K from tab A
  assert.ok(!tabB.elements['capture-bridge-status'].textContent.includes(': 2'));

  // Tab A reopen/restore brings its captures back
  tabA.sandbox.resetCaptureApplyState();
  assert.deepStrictEqual(
    JSON.parse(
      JSON.stringify(
        tabA.sandbox
          .getAppCaptureQueue()
          .map((c) => c.id)
          .sort(),
      ),
    ),
    ['cap-a', 'cap-b'],
  );
  tabA.sandbox.updateCaptureBridgeStatus();
  assert.ok(tabA.elements['capture-bridge-status'].textContent.includes(': 2'));
});
