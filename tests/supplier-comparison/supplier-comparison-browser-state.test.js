// Регрессия: модалка сравнения поставщиков должна читать состояние приложения
// из общей области видимости классического скрипта (let items в state.js),
// а не только из window.items, которого в браузерном бандле не существует.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MODAL_PATH = path.join(
  __dirname,
  '..',
  '..',
  'src',
  'js',
  'ui',
  'modals',
  'supplier-comparison.js',
);
const MODAL_SOURCE = fs.readFileSync(MODAL_PATH, 'utf8');

function loadModalWithSharedScope(prelude) {
  const sandbox = { module: { exports: {} }, exports: {}, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${prelude}\n${MODAL_SOURCE}`, sandbox, { filename: MODAL_PATH });
  return sandbox.module.exports;
}

test('findPurchase видит items из общей области видимости, даже когда window.items не задан', () => {
  const modal = loadModalWithSharedScope("let items = [{ id: 7, title: 'Закупка 7' }];");
  assert.equal(typeof modal.findPurchase, 'function');
  const found = modal.findPurchase(7);
  assert.ok(found, 'закупка должна находиться по лексическому items');
  assert.equal(found.id, 7);
  assert.equal(found.title, 'Закупка 7');
});

test('findPurchase откатывается к global.items, когда лексического items нет', () => {
  const modal = loadModalWithSharedScope("globalThis.items = [{ id: 9, title: 'Закупка 9' }];");
  const found = modal.findPurchase('9');
  assert.ok(found);
  assert.equal(found.id, 9);
});
