// Завершение админки: нет кнопок создания полей CRM, кнопки бота в одном
// ряду (в разметке), реестр чатов бота собирается из кэша, логи цветные.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const indexSource = read('src/index.html');
const crmSource = read('src/js/logic/settings/crm.js');
const botSource = read('src/js/logic/settings/bot.js');
const adminCss = read('src/css/admin.css');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  let depth = 0;
  let seen = false;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') {
      depth += 1;
      seen = true;
    } else if (source[i] === '}') {
      depth -= 1;
    }
    if (seen && depth === 0) return source.slice(start, i + 1);
  }
  assert.fail(`${name} must have balanced braces`);
}

test('collectBotChatRows: group first, personals sorted by user id, junk skipped', () => {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(botSource, 'collectBotChatRows'), sandbox);
  const rows = sandbox.collectBotChatRows(
    {
      b24_bot_chat_10: 'dialog10',
      b24_bot_chat_2: 'dialog2',
      b24_bot_chat_7: '',
      unrelated: 'x',
    },
    'group99',
  );
  // vm-realm массивы: deepStrictEqual сверяет прототипы, сравниваем строкой.
  assert.equal(
    JSON.stringify(rows.map((r) => [r.kind, r.userId, r.chatId])),
    JSON.stringify([
      ['group', '', 'group99'],
      ['personal', '2', 'dialog2'],
      ['personal', '10', 'dialog10'],
    ]),
  );
  assert.equal(sandbox.collectBotChatRows({}, '—').length, 0);
  assert.equal(sandbox.collectBotChatRows(null, '').length, 0);
});

test('CRM create-field buttons and logic are removed', () => {
  assert.equal(indexSource.includes('Создать поле'), false);
  assert.equal(indexSource.includes('createField('), false);
  assert.equal(crmSource.includes('function createField'), false);
});

test('bot actions live in one row in markup; chats registry is wired', () => {
  assert.ok(indexSource.includes('id="bot-chats-container"'));
  assert.equal(indexSource.split('forceCreateGroupChat()').length - 1, 1);
  assert.equal(botSource.includes('Проверить групповой чат'), false);
  assert.ok(botSource.includes('function renderBotChats()'));
  assert.ok(botSource.includes('function deleteBotChatRow('));
  assert.ok(botSource.includes("key.indexOf('b24_bot_chat_') === 0"));
});

test('admin css colours log lines and styles chats/health extras', () => {
  assert.ok(adminCss.includes('.log-error'));
  assert.ok(adminCss.includes('.log-success'));
  assert.ok(adminCss.includes('.bot-chats__row'));
  assert.ok(adminCss.includes('.admin-health__strip'));
  assert.ok(adminCss.includes('.stage-overview__swatch--token'));
});
