const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const positionsSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'forms', 'positions.js'),
  'utf8',
);

function parseAmountStub(v) {
  if (v === undefined || v === null) return '';
  const s = String(v).trim();
  if (s === '') return '';
  const n = Number(s);
  return Number.isFinite(n) ? n : '';
}

function formatMoneyStub(n) {
  return Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
}

function makeEl(value) {
  return { value: value === undefined ? '' : value };
}

function makeRow(values) {
  const els = {};
  Object.keys(values || {}).forEach(function (key) {
    els['.data-det-' + key] = makeEl(values[key]);
  });
  return {
    querySelector: function (sel) {
      return els[sel] || makeEl('');
    },
  };
}

function setupDom(rows, opts) {
  opts = opts || {};
  const els = {
    'data-detail-tbody': {
      querySelectorAll: function () {
        return rows;
      },
    },
    'data-amount-product': makeEl(opts.amountProduct || ''),
    'data-amount-delivery': makeEl(opts.delivery || ''),
    'data-sum-summary': { innerText: '' },
    'data-kpi-total': { textContent: '' },
    'data-kpi-count': { textContent: '' },
    'data-modal-sub': { textContent: '' },
    'data-details-count': { textContent: '' },
    'data-details-count-inline': { textContent: '' },
    'data-footer-count': { textContent: '' },
    'data-footer-total': { textContent: '' },
  };
  const sandbox = {
    window: {},
    console: { log() {} },
    parseAmount: parseAmountStub,
    formatMoney: formatMoneyStub,
    document: {
      getElementById: function (id) {
        return els[id] || null;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(positionsSource, sandbox);
  return { sandbox, els };
}

test('formatPositionCount: русское склонение для 0–25 и больших чисел', () => {
  const { sandbox } = setupDom([]);
  const cases = [
    [0, '0 позиций'],
    [1, '1 позиция'],
    [2, '2 позиции'],
    [3, '3 позиции'],
    [4, '4 позиции'],
    [5, '5 позиций'],
    [11, '11 позиций'],
    [12, '12 позиций'],
    [14, '14 позиций'],
    [21, '21 позиция'],
    [22, '22 позиции'],
    [25, '25 позиций'],
    [101, '101 позиция'],
    [111, '111 позиций'],
  ];
  cases.forEach(function (pair) {
    assert.equal(sandbox.window.formatPositionCount(pair[0]), pair[1], 'n=' + pair[0]);
  });
});

test('countFilledDataPositions: пустые строки не считаются позициями', () => {
  const { sandbox } = setupDom([]);
  const rows = [
    makeRow({ name: 'Болт' }),
    makeRow({}),
    makeRow({ price: '100' }),
    makeRow({ link: 'https://example.com' }),
    makeRow({ purpose: '', supplier: '  ' }),
  ];
  assert.equal(sandbox.window.countFilledDataPositions(rows), 3);
});

test('KPI-панель: количество заполненных позиций и итог с доставкой', () => {
  const rows = [makeRow({ name: 'Болт', price: '100', qty: '1' }), makeRow({})];
  const { sandbox, els } = setupDom(rows, { delivery: '50' });
  sandbox.window.syncDataDetailTotals();
  assert.equal(els['data-kpi-count'].textContent, '1 позиция');
  assert.equal(els['data-footer-count'].textContent, '1');
  assert.equal(els['data-modal-sub'].textContent, 'Заполнено: 1 позиция');
  assert.equal(els['data-kpi-total'].textContent, '150');
  assert.ok(els['data-footer-total'].textContent.includes('150'));
});

test('KPI-панель: две пустые строки дают 0 позиций (в отличие от легаси-сводки)', () => {
  const rows = [makeRow({}), makeRow({})];
  const { sandbox, els } = setupDom(rows, { amountProduct: '999', delivery: '1' });
  sandbox.window.syncDataDetailTotals();
  assert.equal(els['data-kpi-count'].textContent, '0 позиций');
  assert.equal(els['data-sum-summary'].innerText.includes('2 позиции'), true);
  assert.equal(els['data-kpi-total'].textContent.replace(/\u00A0/g, ' '), '1 000');
});
