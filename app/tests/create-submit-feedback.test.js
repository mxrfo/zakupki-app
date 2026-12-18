const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const utilsSource = fs.readFileSync(path.join(root, 'src/js/core/utils.js'), 'utf8');
const submitSource = fs.readFileSync(path.join(root, 'src/js/ui/forms/submit.js'), 'utf8');

test('create and data forms use novalidate so hidden wizard steps never block submit silently', () => {
  assert.match(html, /<form[^>]*id="form-create"[^>]*\bnovalidate\b/);
  assert.match(html, /<form[^>]*id="form-data"[^>]*\bnovalidate\b/);
});

test('showToast sets toast--<type> modifier class and clears previous timer', () => {
  const toastEl = {
    id: 'toast',
    textContent: '',
    className: '',
    classList: {
      remove() {},
    },
  };
  let cleared = 0;
  let seq = 1;
  const sandbox = {
    document: {
      getElementById(id) {
        return id === 'toast' ? toastEl : null;
      },
    },
    setTimeout() {
      return seq++;
    },
    clearTimeout() {
      cleared += 1;
    },
    String,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(utilsSource, sandbox);

  sandbox.showToast('Ошибка', 'error');
  assert.equal(toastEl.textContent, 'Ошибка');
  assert.match(toastEl.className, /\btoast\b/);
  assert.match(toastEl.className, /\bshow\b/);
  assert.match(toastEl.className, /\btoast--error\b/);

  sandbox.showToast('Готово', 'success');
  assert.equal(cleared, 1);
  assert.match(toastEl.className, /\btoast--success\b/);
});

test('submitCreateRequest restores Save button and toasts error if BX24 is unavailable or times out', () => {
  const toasts = [];
  const btn = { disabled: false, innerText: 'Сохранить' };
  const elements = {
    'btn-save-create': btn,
    'edit-item-id': { value: '' },
    'create-deadline': { value: '2099-01-01' },
    'create-dept': { value: '7' },
    'create-short-desc': { value: 'Закупка' },
    'create-amount-product': { value: '' },
    'create-section': { value: '1', selectedIndex: 0, options: [{ text: 'IT' }] },
    'create-direction': { value: '2', selectedIndex: 0, options: [{ text: 'ПК' }] },
  };
  const sandbox = {
    document: {
      getElementById(id) {
        return elements[id] || null;
      },
      querySelectorAll() {
        return [];
      },
    },
    validateCreateStep() {
      return true;
    },
    goCreateStep() {},
    logAction() {},
    showToast(msg, type) {
      toasts.push({ msg, type });
    },
    parseAmount(v) {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : NaN;
    },
    closeModal() {},
    invalidateSuggestions() {},
    loadAllData() {},
    getApiErrorMessage() {
      return 'err';
    },
    settings: { deptShortNames: { 7: 'IT' } },
    departments: [{ ID: '7', NAME: 'IT' }],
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
    },
    fieldDefs: {},
    currentCategoryId: 1,
    currentUser: { ID: 1 },
    isTestMode: false,
    currentScenario: 'none',
    ENTITY_TYPE_ID: 1,
    items: [],
    Array,
    Object,
    Date,
    Math,
    Number,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(submitSource, sandbox);

  // Case 1: BX24 missing
  sandbox.submitCreateRequest({ preventDefault() {} });
  assert.equal(btn.disabled, false);
  assert.equal(btn.innerText, 'Сохранить');
  assert.equal(toasts[0].type, 'error');
  assert.match(toasts[0].msg, /Битрикс24/);

  // Case 2: bx24CallWithTimeout times out
  sandbox.BX24 = { callMethod() {} };
  sandbox.bx24CallWithTimeout = (_method, _params, cb) => cb(null, 'timeout');
  sandbox.submitCreateRequest({ preventDefault() {} });
  assert.equal(btn.disabled, false);
  assert.equal(btn.innerText, 'Сохранить');
  assert.equal(toasts[1].type, 'error');
  assert.match(toasts[1].msg, /таймаут/i);

  // Case 3: success passes 'success' toast type
  sandbox.bx24CallWithTimeout = (_method, _params, cb) =>
    cb(
      {
        error: () => null,
        data: () => ({ item: { id: 55 } }),
      },
      null,
    );
  sandbox.submitCreateRequest({ preventDefault() {} });
  assert.equal(btn.disabled, false);
  assert.equal(btn.innerText, 'Сохранить');
  assert.deepEqual({ ...toasts[2] }, { msg: 'Запрос создан', type: 'success' });
});

test('wizard save button is Сохранить черновик before step 3 and Сохранить on step 3; pre-step-3 save marks _DRAFT until step 3', () => {
  const wizardSource = fs.readFileSync(path.join(root, 'src/js/ui/forms/wizard.js'), 'utf8');
  const utilsSourceLocal = utilsSource;

  // Test button state across goCreateStep(1..3)
  const cls = new Set(['btn', 'create-btn-draft']);
  const saveBtn = {
    style: { display: '' },
    innerText: 'Сохранить черновик',
    title: '',
    disabled: false,
    classList: {
      toggle(name, on) {
        if (on) cls.add(name);
        else cls.delete(name);
      },
      contains(name) {
        return cls.has(name);
      },
    },
  };
  const nextBtn = { style: { display: '' } };
  const backBtn = { style: { display: 'none' } };
  const wizSandbox = {
    document: {
      getElementById(id) {
        if (id === 'btn-save-create') return saveBtn;
        if (id === 'btn-create-next') return nextBtn;
        if (id === 'btn-create-back') return backBtn;
        if (id === 'create-dept')
          return { value: '7', selectedIndex: 0, options: [{ text: 'IT' }] };
        if (id === 'create-deadline') return { value: '2099-01-01' };
        if (id === 'create-section')
          return { value: '1', selectedIndex: 0, options: [{ text: 'IT' }] };
        if (id === 'create-direction')
          return { value: '2', selectedIndex: 0, options: [{ text: 'ПК' }] };
        if (id === 'create-short-desc') return { value: 'Тест' };
        if (id === 'create-amount-product') return { value: '100' };
        if (id === 'create-review-container') return { innerHTML: '' };
        return null;
      },
      querySelectorAll() {
        return [];
      },
      querySelector() {
        return null;
      },
    },
    escapeHtml: (s) => String(s),
    updateHeaderSum() {},
    settings: { visibleDepts: [], deptShortNames: {}, listDependencies: {} },
    departments: [],
    actualFields: {},
    fieldDefs: {},
    spStages: {},
    items: [],
    Number,
    String,
    Boolean,
    Array,
    Date,
    parseFloat,
  };
  wizSandbox.window = wizSandbox;
  vm.createContext(wizSandbox);
  vm.runInContext(wizardSource, wizSandbox);

  wizSandbox.goCreateStep(1, 'forward');
  assert.equal(saveBtn.innerText, 'Сохранить черновик');
  assert.equal(saveBtn.classList.contains('create-btn-draft'), true);
  assert.equal(saveBtn.classList.contains('nova-rainbow-hover'), false);

  wizSandbox.goCreateStep(2, 'forward');
  assert.equal(saveBtn.innerText, 'Сохранить черновик');
  assert.equal(saveBtn.classList.contains('create-btn-draft'), true);
  assert.equal(saveBtn.classList.contains('nova-rainbow-hover'), false);

  wizSandbox.goCreateStep(3, 'forward');
  assert.equal(saveBtn.innerText, 'Сохранить');
  assert.equal(saveBtn.classList.contains('nova-rainbow-hover'), true);
  assert.equal(saveBtn.classList.contains('create-btn-draft'), false);

  // Test submit.js marks _DRAFT when step < 3 and strips _DRAFT on step 3 edit
  const bxCalls = [];
  const subToasts = [];
  const subBtn = { disabled: false, innerText: 'Сохранить черновик' };
  let activeStep = 2;
  const subEls = {
    'btn-save-create': subBtn,
    'edit-item-id': { value: '' },
    'create-deadline': { value: '2099-01-01' },
    'create-dept': { value: '7' },
    'create-short-desc': { value: 'Черновик' },
    'create-amount-product': { value: '' },
    'create-section': { value: '1', selectedIndex: 0, options: [{ text: 'IT' }] },
    'create-direction': { value: '2', selectedIndex: 0, options: [{ text: 'ПК' }] },
  };
  const subSandbox = {
    document: {
      getElementById(id) {
        return subEls[id] || null;
      },
      querySelectorAll() {
        return [];
      },
    },
    getCreateStep: () => activeStep,
    validateCreateStep: () => true,
    goCreateStep() {},
    logAction() {},
    showToast(msg, type) {
      subToasts.push({ msg, type });
    },
    parseAmount: (v) => parseFloat(v),
    closeModal() {},
    invalidateSuggestions() {},
    loadAllData() {},
    getApiErrorMessage: () => 'err',
    settings: { deptShortNames: { 7: 'IT' } },
    departments: [{ ID: '7', NAME: 'IT' }],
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
    },
    fieldDefs: {},
    currentCategoryId: 1,
    currentUser: { ID: 1 },
    isTestMode: false,
    currentScenario: 'none',
    ENTITY_TYPE_ID: 1,
    items: [{ id: 77, createdTime: '2026-12-17T10:00:00Z', xmlId: 'APP_PURCHASE_123_DRAFT' }],
    BX24: {
      callMethod(method, params, cb) {
        bxCalls.push({ method, params });
        cb({ error: () => null, data: () => ({ item: { id: 77 } }) });
      },
    },
    Array,
    Object,
    Date,
    Math,
    Number,
    String,
  };
  subSandbox.window = subSandbox;
  vm.createContext(subSandbox);
  vm.runInContext(utilsSourceLocal, subSandbox);
  subSandbox.showToast = (msg, type) => {
    subToasts.push({ msg, type });
  };
  vm.runInContext(submitSource, subSandbox);

  // Create from step 2 -> _DRAFT marker
  subSandbox.submitCreateRequest({ preventDefault() {} });
  const addCall = bxCalls.find((c) => c.method === 'crm.item.add');
  assert.match(addCall.params.fields.xmlId, /_DRAFT$/);
  assert.equal(subSandbox.isDraftPurchase({ xmlId: addCall.params.fields.xmlId }), true);
  assert.equal(subBtn.innerText, 'Сохранить черновик');
  assert.match(subToasts[0].msg, /Черновик/);

  // Complete on step 3 -> strips _DRAFT marker
  activeStep = 3;
  subEls['edit-item-id'].value = '77';
  subSandbox.submitCreateRequest({ preventDefault() {} });
  const updCall = bxCalls.find((c) => c.method === 'crm.item.update' && c.params.id === '77');
  assert.equal(updCall.params.fields.xmlId, 'APP_PURCHASE_123');
  assert.equal(subSandbox.isDraftPurchase({ xmlId: updCall.params.fields.xmlId }), false);
  assert.equal(subBtn.innerText, 'Сохранить');
});
