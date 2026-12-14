// Регрессия: crm.item.* отдаёт UF-поля массивами даже для одиночных значений,
// поэтому поле сравнения поставщиков приходит как ["{json}"].
const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../../src/js/core/supplier-comparison.js');

test('normalizeCrmValue разворачивает массивы Bitrix и пустые значения', () => {
  assert.equal(sc.normalizeCrmValue(['{"version":1}']), '{"version":1}');
  assert.equal(sc.normalizeCrmValue(['', 'text']), 'text');
  assert.equal(sc.normalizeCrmValue([]), '');
  assert.equal(sc.normalizeCrmValue(null), '');
  assert.equal(sc.normalizeCrmValue(undefined), '');
  assert.equal(sc.normalizeCrmValue('plain'), 'plain');
  assert.equal(sc.normalizeCrmValue(42), 42);
});

test('readSupplierComparison принимает сравнение, обёрнутое в массив Bitrix', () => {
  const comparison = sc.createSupplierComparisonTemplate(
    { detailName: ['Position'], detailPrice: ['100|RUB'], detailQty: ['1'] },
    { detailName: 'detailName', detailPrice: 'detailPrice', detailQty: 'detailQty' },
    5,
  );
  const serialized = sc.serializeSupplierComparison(comparison);
  const result = sc.readSupplierComparison([serialized]);
  assert.equal(result.ok, true);
  assert.equal(result.value.purchaseId, 5);
  assert.equal(sc.readSupplierComparison([]).value, null);
});

test('readSupplierComparison по-прежнему отвергает не-объект внутри массива', () => {
  const result = sc.readSupplierComparison(['[]']);
  assert.equal(result.ok, false);
  assert.match(result.error, /объектом/i);
});
