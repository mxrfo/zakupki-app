const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const indexHtml = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const modalsCss = fs.readFileSync(path.join(root, 'src', 'css', 'modals.css'), 'utf8');
const positionsSource = fs.readFileSync(
  path.join(root, 'src', 'js', 'ui', 'forms', 'positions.js'),
  'utf8',
);
const dataSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'modals', 'data.js'), 'utf8');

function parseAmountStub(v) {
  if (v === undefined || v === null) return '';
  const s = String(v).trim().replace(',', '.');
  if (s === '') return '';
  const n = Number(s);
  return Number.isFinite(n) ? n : '';
}

function loadPositions() {
  const sandbox = {
    window: {},
    console: { log() {} },
    parseAmount: parseAmountStub,
    document: {
      getElementById: function () {
        return null;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(positionsSource, sandbox);
  return sandbox;
}

function makeDomRow(values) {
  const vals = values || {};
  const els = {
    '.data-det-name': { value: vals.name || '' },
    '.data-det-purpose': { value: vals.purpose || '' },
    '.data-det-price': { value: vals.price || '' },
    '.data-det-qty': { value: vals.qty || '' },
    '.data-det-link': { value: vals.link || '' },
    '.data-det-supplier': { value: vals.supplier || '' },
  };
  return {
    querySelector: function (sel) {
      return els[sel] || { value: '' };
    },
  };
}

function setupData(opts) {
  opts = opts || {};
  const rows = (opts.rowsValues || []).map(makeDomRow);
  const item = {
    id: '42',
    stageId: 'STAGE_CURRENT',
    UF_AMOUNT_PRODUCT: 0,
    UF_AMOUNT_DELIVERY: 0,
  };
  const els = {
    'data-id': { value: opts.id === undefined ? '42' : opts.id },
    'data-amount-product': { value: opts.amountProduct || '' },
    'data-amount-delivery': { value: opts.amountDelivery || '' },
    'data-btn-save-draft': { disabled: false },
  };
  const bxCalls = [];
  const toasts = [];
  const closed = [];
  const stats = { loaded: 0, invalidated: 0 };
  const sandbox = {
    window: {},
    console: { log() {} },
    parseAmount: parseAmountStub,
    actualFields: {
      amountProduct: 'UF_AMOUNT_PRODUCT',
      amountDelivery: 'UF_AMOUNT_DELIVERY',
      detailName: 'UF_DETAIL_NAME',
      detailPurpose: 'UF_DETAIL_PURPOSE',
      detailPrice: 'UF_DETAIL_PRICE',
      detailQty: 'UF_DETAIL_QTY',
      detailLink: 'UF_DETAIL_LINK',
      detailSupplier: 'UF_DETAIL_SUPPLIER',
    },
    fieldDefs: { UF_DETAIL_SUPPLIER: true },
    ENTITY_TYPE_ID: 1234,
    items: [item],
    BX24: {
      callMethod: function (method, params, cb) {
        bxCalls.push({ method: method, params: params });
        if (opts.bxError)
          cb({
            error: function () {
              return 'boom';
            },
          });
        else
          cb({
            error: function () {
              return null;
            },
          });
      },
    },
    showToast: function (message, type) {
      toasts.push({ message: message, type: type });
    },
    closeModal: function (id) {
      closed.push(id);
    },
    loadAllData: function () {
      stats.loaded++;
    },
    invalidateSuggestions: function () {
      stats.invalidated++;
    },
    logAction: function () {},
    getApiErrorMessage: function () {
      return 'boom';
    },
    document: {
      getElementById: function (id) {
        return els[id] || null;
      },
      querySelectorAll: function (sel) {
        return String(sel).indexOf('data-detail-tbody') !== -1 ? rows : [];
      },
      querySelector: function () {
        return null;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(dataSource, sandbox);
  return {
    sandbox: sandbox,
    els: els,
    item: item,
    bxCalls: bxCalls,
    toasts: toasts,
    closed: closed,
    stats: stats,
  };
}

test('buildDataDraftFields: частичный прогресс без stageId и без обязательных полей', () => {
  const { sandbox } = setupData({});
  const fields = sandbox.window.buildDataDraftFields({
    amountProductRaw: '',
    amountDeliveryRaw: '',
    rows: [
      { name: 'Болт', purpose: '', price: '100', qty: '', link: '', supplier: 'Ozon' },
      { name: '', purpose: '', price: '', qty: '', link: '', supplier: '' },
    ],
  });
  assert.ok(!('stageId' in fields));
  assert.equal(fields.UF_AMOUNT_PRODUCT, 0);
  assert.ok(!('UF_AMOUNT_DELIVERY' in fields));
  assert.deepEqual(Array.from(fields.UF_DETAIL_NAME), ['Болт']);
  assert.deepEqual(Array.from(fields.UF_DETAIL_PRICE), ['100|RUB']);
  assert.deepEqual(Array.from(fields.UF_DETAIL_QTY), ['']);
  assert.deepEqual(Array.from(fields.UF_DETAIL_SUPPLIER), ['Ozon']);
});

test('buildDataDraftFields: доставка и пустые строки дают пустые массивы детализации', () => {
  const { sandbox } = setupData({});
  const fields = sandbox.window.buildDataDraftFields({
    amountProductRaw: '250',
    amountDeliveryRaw: '50',
    rows: [{ name: '', purpose: '', price: '', qty: '', link: '', supplier: '' }],
  });
  assert.equal(fields.UF_AMOUNT_PRODUCT, 250);
  assert.equal(fields.UF_AMOUNT_DELIVERY, 50);
  assert.deepEqual(Array.from(fields.UF_DETAIL_NAME), []);
  assert.deepEqual(Array.from(fields.UF_DETAIL_PRICE), []);
});

test('saveDataDraft: сохраняет частично заполненную строку, стадию не меняет', () => {
  const ctx = setupData({
    amountProduct: '20',
    rowsValues: [
      {
        name: '',
        price: '10',
        qty: '2',
        supplier: 'Ozon',
        link: 'https://ozon.ru/product/1',
        purpose: '',
      },
    ],
  });
  ctx.sandbox.window.saveDataDraft({
    preventDefault: function () {},
  });
  assert.equal(ctx.bxCalls.length, 1);
  assert.equal(ctx.bxCalls[0].method, 'crm.item.update');
  assert.equal(ctx.bxCalls[0].params.entityTypeId, 1234);
  assert.equal(ctx.bxCalls[0].params.id, '42');
  assert.ok(!('stageId' in ctx.bxCalls[0].params.fields));
  assert.deepEqual(Array.from(ctx.bxCalls[0].params.fields.UF_DETAIL_NAME), ['']);
  assert.deepEqual(Array.from(ctx.bxCalls[0].params.fields.UF_DETAIL_PRICE), ['10|RUB']);
  assert.deepEqual(Array.from(ctx.bxCalls[0].params.fields.UF_DETAIL_SUPPLIER), ['Ozon']);
  assert.deepEqual(Array.from(ctx.bxCalls[0].params.fields.UF_DETAIL_LINK), [
    'https://ozon.ru/product/1',
  ]);
  assert.equal(ctx.toasts.length, 1);
  assert.equal(ctx.toasts[0].message, 'Прогресс сохранён без отправки на согласование');
  assert.deepEqual(ctx.closed, ['modal-data']);
  assert.equal(ctx.stats.loaded, 1);
  assert.equal(ctx.item.stageId, 'STAGE_CURRENT');
  assert.equal(ctx.item.UF_AMOUNT_PRODUCT, 20);
  assert.equal(ctx.els['data-btn-save-draft'].disabled, false);
});

test('saveDataDraft: нечисловая цена и отрицательная сумма блокируют только себя', () => {
  const badPrice = setupData({
    amountProduct: '10',
    rowsValues: [{ name: 'Болт', price: 'abc', qty: '1' }],
  });
  badPrice.sandbox.window.saveDataDraft({ preventDefault: function () {} });
  assert.equal(badPrice.bxCalls.length, 0);
  assert.ok(badPrice.toasts.some((t) => t.message.includes('цена должна быть числом')));

  const badAmount = setupData({ amountProduct: '-5', rowsValues: [{ name: 'Болт' }] });
  badAmount.sandbox.window.saveDataDraft({ preventDefault: function () {} });
  assert.equal(badAmount.bxCalls.length, 0);
  assert.ok(badAmount.toasts.some((t) => t.message.includes('не может быть отрицательной')));
});

test('saveDataDraft: ошибка Bitrix24 не закрывает модалку и возвращает кнопку', () => {
  const ctx = setupData({
    amountProduct: '10',
    bxError: true,
    rowsValues: [{ name: 'Болт', price: '10', qty: '1' }],
  });
  ctx.sandbox.window.saveDataDraft({ preventDefault: function () {} });
  assert.equal(ctx.bxCalls.length, 1);
  assert.deepEqual(ctx.closed, []);
  assert.equal(ctx.stats.loaded, 0);
  assert.equal(ctx.els['data-btn-save-draft'].disabled, false);
  assert.ok(ctx.toasts.some((t) => t.message.includes('Ошибка')));
});

test('dataDetailRowHtml: домен со ↗ и карандаш с ссылкой; без ссылки — «+ Ссылка»', () => {
  const sandbox = loadPositions();
  const html = sandbox.window.dataDetailRowHtml({
    index: 1,
    name: 'Продувочный пистолет удлиненный',
    purpose: 'Работа',
    price: '325',
    qty: '1',
    total: 325,
    supplier: 'Ozon',
    link: 'https://www.ozon.ru/product/1',
  });
  assert.match(html, /<textarea[^>]*class="data-det-name"[^>]*oninput="autoGrowDataName\(this\)"/);
  assert.ok(html.includes('link-cell__domain-text'));
  assert.ok(html.includes('ozon.ru'));
  assert.ok(html.includes('↗'));
  assert.ok(html.includes('link-cell__edit-icon'));
  assert.ok(html.includes('onclick="openLink(this)"'));
  assert.ok(html.includes('onclick="openAiParseModal(this)"'));
  assert.ok(html.includes('aria-label="Изменить ссылку"'));
  assert.ok(!html.includes('>Изменить<'));

  const noLink = sandbox.window.dataDetailRowHtml({ index: 1, name: 'Болт', link: '' });
  assert.ok(noLink.includes('+ Ссылка'));
  assert.ok(noLink.includes('link-cell__edit-icon'));
  assert.ok(!noLink.includes('ozon.ru'));
});

test('updateLinkBtnState: с URL домен кликабелен, текст кнопки пуст; без URL — «+ Ссылка»', () => {
  const sandbox = loadPositions();
  function makeLinkCard(url) {
    const domainText = { textContent: '' };
    const domain = {
      textContent: '',
      title: '',
      dataset: {},
      querySelector: function (sel) {
        return sel === '.link-cell__domain-text' ? domainText : null;
      },
    };
    const editTxt = { textContent: 'old' };
    const editBtn = {
      attrs: {},
      title: '',
      setAttribute: function (k, v) {
        this.attrs[k] = v;
      },
    };
    const toggled = {};
    const cell = {
      classList: {
        toggle: function (cls, val) {
          toggled[cls] = val;
        },
      },
      querySelector: function (sel) {
        if (sel === '.link-cell__domain') return domain;
        if (sel === '.link-cell__edit .bl-txt') return editTxt;
        if (sel === '.link-cell__edit') return editBtn;
        return null;
      },
    };
    const card = {
      querySelector: function (sel) {
        if (sel === '.det-link' || sel === '.data-det-link') return { value: url };
        if (sel === '.link-cell') return cell;
        return null;
      },
      querySelectorAll: function () {
        return [];
      },
    };
    return {
      card: card,
      domain: domain,
      domainText: domainText,
      editTxt: editTxt,
      editBtn: editBtn,
      toggled: toggled,
    };
  }

  const withLink = makeLinkCard('https://www.ozon.ru/product/1');
  sandbox.window.updateLinkBtnState(withLink.card);
  assert.equal(withLink.domainText.textContent, 'ozon.ru');
  assert.equal(withLink.domain.dataset.url, 'https://www.ozon.ru/product/1');
  assert.equal(withLink.editTxt.textContent, '');
  assert.equal(withLink.editBtn.attrs['aria-label'], 'Изменить ссылку');
  assert.equal(withLink.toggled['has-link'], true);

  const withoutLink = makeLinkCard('');
  sandbox.window.updateLinkBtnState(withoutLink.card);
  assert.equal(withoutLink.domainText.textContent, '');
  assert.equal(withoutLink.editTxt.textContent, '+ Ссылка');
  assert.equal(withoutLink.toggled['has-link'], false);
});

test('autoGrowDataName: высота под scrollHeight', () => {
  const sandbox = loadPositions();
  const input = { style: {}, scrollHeight: 56 };
  sandbox.window.autoGrowDataName(input);
  assert.equal(input.style.height, '56px');
});

test('ТЗ-1/ТЗ-2 разметка: счётчик позиций только один, без дублей «Закупка» и переноса номера позиции', () => {
  assert.ok(!/id="data-details-count"/.test(indexHtml));
  assert.ok(indexHtml.includes('id="data-details-count-inline"'));
  assert.ok(!indexHtml.includes('id="data-modal-sub"'));
  assert.ok(!indexHtml.includes('id="data-footer-count"'));
  assert.ok(!indexHtml.includes('data-purchase-strip__eyebrow'));
  assert.ok(indexHtml.includes('id="data-footer-total"'));
  assert.ok(!positionsSource.includes("setText('data-details-count',"));
  assert.match(modalsCss, /\.pos-num\s*\{[^}]*white-space:\s*nowrap/s);
});

test('ТЗ-3 футер: Отмена → Сохранить (draft) → Отправить на согласование', () => {
  const modalDataHtml = indexHtml.slice(indexHtml.indexOf('id="modal-data"'));
  const cancelIdx = modalDataHtml.search(/>\s*Отмена\s*</);
  const draftIdx = modalDataHtml.indexOf('id="data-btn-save-draft"');
  const submitIdx = modalDataHtml.search(/>\s*Отправить на согласование\s*</);
  assert.ok(cancelIdx !== -1 && draftIdx !== -1 && submitIdx !== -1);
  assert.ok(cancelIdx < draftIdx && draftIdx < submitIdx);
  assert.ok(indexHtml.includes('onclick="saveDataDraft(event)"'));
  assert.ok(indexHtml.includes('data-modal__btn-draft'));
  const dataJs = dataSource;
  assert.ok(dataJs.includes('window.saveDataDraft = saveDataDraft'));
  assert.ok(
    !/fields\.stageId/.test(
      dataJs.split('function saveDataDraft')[1].split('function focusDataAmountProduct')[0],
    ),
  );
});

test('Детализация в #modal-data использует карточки .pos-card, кнопку расширения, радужные кнопки и адаптацию', () => {
  assert.ok(modalsCss.includes('--data-modal-width: min(740px,'));
  assert.match(modalsCss, /\.data-modal \.modal \{[^}]*width: var\(--data-modal-width\)/s);
  assert.match(modalsCss, /\.data-position-list \{[^}]*gap:\s*16px/s);
  assert.match(modalsCss, /\.data-pos-card\.is-active/);
  assert.doesNotMatch(modalsCss, /\.nova-rainbow-hover\[data-ready="true"\]/);
  assert.match(modalsCss, /\.data-pos-main \{/);
  assert.match(modalsCss, /@media \(max-width: 860px\)/);
  assert.match(modalsCss, /@media \(max-width: 600px\)/);
  assert.match(modalsCss, /@media \(max-height: 760px\)/);
  assert.match(modalsCss, /\.data-details__actions \{[^}]*justify-content: space-between/s);

  assert.ok(indexHtml.includes('id="data-ext-install-btn"'));
  assert.ok(indexHtml.includes("openPastItemsModal('data')"));
  assert.ok(indexHtml.includes('id="data-btn-toggle-all"'));
  assert.match(indexHtml, /id="data-btn-save-draft"\s+class="btn data-modal__btn-draft"/);
  assert.doesNotMatch(indexHtml, /id="data-btn-save-draft"[^>]*nova-rainbow-hover/);
  assert.match(
    indexHtml,
    /id="modal-upload"[\s\S]*?<button type="submit" class="btn nova-rainbow-hover">Передать экономисту<\/button>/,
  );
  assert.match(dataSource, /submitBtn\.className = 'btn nova-rainbow-hover'/);

  const cardsCss = fs.readFileSync(path.join(root, 'src', 'css', 'cards.css'), 'utf8');
  const renderJs = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'render.js'), 'utf8');
  assert.match(renderJs, /class="nova-card__stage-block"/);
  assert.match(
    cardsCss,
    /\.nova-card__stage-block\s*\{[^}]*border-top:\s*1px solid var\(--line\)/s,
  );
});

test('Шаг 2 создания по размеру, #modal-data с пагинацией, поиск позиций и модалка полной таблицы', () => {
  assert.match(modalsCss, /\.create-modal\[data-step="2"\]\s*\{[^}]*height:\s*auto/s);
  assert.doesNotMatch(modalsCss, /\.create-modal\[data-step="2"\]\s*\{[^}]*900px/s);
  assert.match(modalsCss, /\.data-position-list \.data-pos-card\.is-current\s*\{/);
  assert.match(modalsCss, /\.positions-table-modal\s*\{/);

  assert.ok(indexHtml.includes('id="create-pos-search"'));
  assert.ok(indexHtml.includes('id="data-pos-search"'));
  assert.ok(indexHtml.includes('id="data-position-nav"'));
  assert.ok(indexHtml.includes('id="btn-create-all-positions"'));
  assert.ok(indexHtml.includes('id="btn-data-all-positions"'));
  assert.ok(indexHtml.includes('id="modal-positions-table"'));

  const sandbox = {
    window: {},
    parseAmount: (v) => Number(v),
    formatMoney: (n) => `${n} ₽`,
    document: { getElementById: () => null },
  };
  vm.createContext(sandbox);
  vm.runInContext(positionsSource, sandbox);

  const card1 = {
    querySelector: (sel) =>
      ({
        '.det-name': { value: 'Принтер HP' },
        '.det-purpose': { value: 'Для бухгалтерии' },
        '.det-supplier': { value: 'DNS' },
      })[sel] || { value: '' },
  };
  assert.equal(sandbox.window.posMatchesQuery(card1, 'create', 'dns', 0), true);
  assert.equal(sandbox.window.posMatchesQuery(card1, 'create', 'бухгалтер', 0), true);
  assert.equal(sandbox.window.posMatchesQuery(card1, 'create', 'позиция 1', 0), true);
  assert.equal(sandbox.window.posMatchesQuery(card1, 'create', 'болты', 0), false);

  const dataHtml = sandbox.window.dataDetailRowHtml({
    index: 1,
    name: 'Монитор',
    purpose: 'Офис',
    price: '12000',
    qty: '1',
    supplier: '',
    article: 'MON-27',
    note: '',
    link: '',
  });
  assert.ok(dataHtml.includes('<details class="pos-extra" open>'));
  assert.ok(dataHtml.includes('data-det-supplier'));
  assert.ok(dataHtml.includes('data-det-article'));
  assert.ok(dataHtml.includes('data-det-note'));
});
