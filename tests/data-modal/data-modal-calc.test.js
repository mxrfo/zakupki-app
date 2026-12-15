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

function makeRow(price, qty) {
  const els = {
    '.data-det-price': makeEl(price),
    '.data-det-qty': makeEl(qty),
    '.data-det-total': makeEl(''),
  };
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

function loadPositions() {
  return setupDom([]);
}

test('computeDataRowTotal: total строки = price × qty', () => {
  const { sandbox } = loadPositions();
  const res = sandbox.window.computeDataRowTotal('10', '2');
  assert.equal(res.ok, true);
  assert.equal(res.total, 20);
  const resEmpty = sandbox.window.computeDataRowTotal('', '');
  assert.equal(resEmpty.ok, true);
  assert.equal(resEmpty.total, 0);
});

test('computeDataRowTotal: нечисловая цена не даёт 0', () => {
  const { sandbox } = loadPositions();
  const res = sandbox.window.computeDataRowTotal('abc', '1');
  assert.equal(res.ok, false);
  assert.equal(res.total, undefined);
  const resNeg = sandbox.window.computeDataRowTotal('-5', '1');
  assert.equal(resNeg.ok, false);
});

test('parseDataAmountInput: нечисловое и отрицательное значения — ошибка', () => {
  const { sandbox } = loadPositions();
  assert.equal(sandbox.window.parseDataAmountInput('abc').ok, false);
  assert.equal(sandbox.window.parseDataAmountInput('-5').ok, false);
  assert.equal(sandbox.window.parseDataAmountInput('10').ok, true);
  assert.equal(sandbox.window.parseDataAmountInput('').ok, true);
});

test('Σ строк синхронизируется с data-amount-product', () => {
  const rows = [makeRow('100', '2'), makeRow('50', '1')];
  const { sandbox, els } = setupDom(rows);
  sandbox.window.syncDataDetailTotals();
  // Σ строк = 100×2 + 50×1 = 250
  assert.equal(els['data-amount-product'].value, '250.00');
  assert.equal(rows[0].querySelector('.data-det-total').value, '200');
  assert.equal(rows[1].querySelector('.data-det-total').value, '50');
  assert.ok(els['data-sum-summary'].innerText.includes('Σ без доставки'));
});

test('итог с доставкой = Σ строк + доставка', () => {
  const rows = [makeRow('100', '2'), makeRow('50', '1')];
  const { sandbox, els } = setupDom(rows, { delivery: '100' });
  sandbox.window.syncDataDetailTotals();
  assert.equal(els['data-amount-product'].value, '250.00');
  assert.ok(els['data-sum-summary'].innerText.includes('350 ₽'), els['data-sum-summary'].innerText);
  assert.ok(els['data-sum-summary'].innerText.includes('250 ₽'), els['data-sum-summary'].innerText);
});

test('нечисловая цена не становится 0', () => {
  const rows = [makeRow('abc', '1')];
  const { sandbox, els } = setupDom(rows);
  sandbox.window.syncDataDetailTotals();
  // поле суммы не получает 0 из некорректной строки
  assert.equal(els['data-amount-product'].value, '');
  assert.equal(rows[0].querySelector('.data-det-total').value, '');
});

test('при некорректной цене сумма не пересчитывается частично (некорректное значение не игнорируется как 0)', () => {
  const rows = [makeRow('abc', '1'), makeRow('10', '1')];
  const { sandbox, els } = setupDom(rows, { amountProduct: '777' });
  sandbox.window.syncDataDetailTotals();
  // Некорректная строка не должна «схлопнуть» сумму в частичный итог.
  assert.equal(els['data-amount-product'].value, '777');
  assert.equal(rows[0].querySelector('.data-det-total').value, '');
  // Валидная строка всё равно показывает свой total.
  assert.equal(rows[1].querySelector('.data-det-total').value, '10');
});

test('некорректное количество не становится 0 и не даёт total', () => {
  const { sandbox } = loadPositions();
  const res = sandbox.window.computeDataRowTotal('100', 'abc');
  assert.equal(res.ok, false);
  assert.equal(res.total, undefined);

  const rows = [makeRow('100', 'abc')];
  const { sandbox: sb2, els } = setupDom(rows, { amountProduct: '500' });
  sb2.window.syncDataDetailTotals();
  assert.equal(els['data-amount-product'].value, '500');
  assert.equal(rows[0].querySelector('.data-det-total').value, '');
});

test('refreshDataSumSummary: итог с доставкой = amount-product + доставка (без перезаписи суммы)', () => {
  const rows = [makeRow('', '')];
  const { sandbox, els } = setupDom(rows, { amountProduct: '1200', delivery: '300' });
  sandbox.window.refreshDataSumSummary();
  assert.equal(els['data-amount-product'].value, '1200');
  const text = els['data-sum-summary'].innerText;
  assert.ok(text.includes('1 позиция'));
  assert.ok(text.includes('Σ без доставки:'));
  assert.ok(text.includes('итог с доставкой:'));
  // 1200 и 1500 должны присутствовать (с любым разделителем тысяч)
  assert.match(text.replace(/\u00A0/g, ' '), /1 200/);
  assert.match(text.replace(/\u00A0/g, ' '), /1 500/);
});

test('если в строках нет price/qty, сохранённая сумма товара не затирается', () => {
  const rows = [makeRow('', ''), makeRow('', '')];
  const { sandbox, els } = setupDom(rows, { amountProduct: '999.50', delivery: '10' });
  sandbox.window.syncDataDetailTotals();
  // Нет введённых price/qty -> не перезаписываем amount-product.
  assert.equal(els['data-amount-product'].value, '999.50');
  const text = els['data-sum-summary'].innerText;
  assert.ok(text.includes('2 позиции'));
  assert.ok(text.includes('Σ без доставки:'));
  assert.ok(text.includes('итог с доставкой:'));
});

test('formatDataRowTotal: пусто и ноль не показываются, тысячи с пробелом', () => {
  const { sandbox } = loadPositions();
  assert.equal(sandbox.window.formatDataRowTotal(''), '');
  assert.equal(sandbox.window.formatDataRowTotal(null), '');
  assert.equal(sandbox.window.formatDataRowTotal(0), '');
  assert.equal(sandbox.window.formatDataRowTotal('200.00'), '200');
  assert.equal(sandbox.window.formatDataRowTotal(3690).replace(/\u00A0/g, ' '), '3 690');
});

test('dataLinkDomain: домен без схемы и www, пустая ссылка', () => {
  const { sandbox } = loadPositions();
  assert.equal(sandbox.window.dataLinkDomain(''), '');
  assert.equal(sandbox.window.dataLinkDomain('https://www.ozon.ru/product/1'), 'ozon.ru');
});
