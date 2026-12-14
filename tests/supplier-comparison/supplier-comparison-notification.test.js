const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../../src/js/api/notifications.js'), 'utf8');

function loadNotifications(calls) {
  const sandbox = {
    window: {},
    buildTitle: (kind, item) => `${kind} — ${item.id}`,
    greetUser: (id) => `[USER=${id}]`,
    buildBody: () => '[B]Что нужно закупить[/B]',
    buildAppLink: (action, id, tab) => `https://portal.test/?action=${action}&id=${id}&tab=${tab}`,
    cleanText: (value) => String(value || '').trim(),
    notifyUserViaBot: (...args) => calls.push(args),
    logAction: () => {},
    showToast: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox;
}

test('supplier comparison notification sends economist link and stable purchase dedupe key', () => {
  const calls = [];
  const sandbox = loadNotifications(calls);
  const item = { id: 123, title: 'Закупка', shortDesc: 'Захваты' };
  const callback = () => {};
  sandbox.notifySupplierComparisonReady(42, item, 17, callback, '2026-12-08T00:00:00.000Z');
  assert.equal(calls.length, 1);
  const [userId, title, message, links, cb, dedupeBase] = calls[0];
  assert.equal(userId, 42);
  assert.match(title, /Таблица сравнения поставщиков/);
  assert.match(message, /\[USER=42\]/);
  assert.match(message, /Менеджер подготовил сравнение поставщиков/);
  assert.match(message, /Выберите поставщика/);
  assert.equal(cb, callback);
  assert.equal(dedupeBase, 'supplier_comparison_123_2026-12-08T00:00:00.000Z');
  assert.equal(links[0].text, '🔍 Выбрать поставщика');
  assert.match(links[0].url, /action=supplier_comparison_select/);
  assert.match(links[0].url, /id=123/);
  assert.match(links[0].url, /tab=inbox/);
  assert.ok(links.some((link) => /action=view/.test(link.url)));
});
