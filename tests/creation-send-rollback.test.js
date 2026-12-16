// Стадия «Создание»: после отправки в работу создатель не видит метку
// «Отправлено» и кнопки редактирования; админ может откатить отправку.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const renderSource = fs.readFileSync(path.join(root, 'src/js/ui/render.js'), 'utf8');
const actionsSource = fs.readFileSync(path.join(root, 'src/js/logic/actions.js'), 'utf8');
const viewSource = fs.readFileSync(path.join(root, 'src/js/ui/modals/view.js'), 'utf8');
const sceneSource = fs.readFileSync(path.join(root, 'src/js/ui/nova-port/scene3d.js'), 'utf8');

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

function loadSentHelper() {
  const sandbox = {
    actualFields: { taskVyborSotr: 'TASK_VYBOR', manager: 'MANAGER' },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(renderSource, 'hasBeenSentToWork'), sandbox);
  return sandbox.hasBeenSentToWork;
}

test('hasBeenSentToWork: task id or manager means sent, empty means not sent', () => {
  const hasBeenSentToWork = loadSentHelper();
  assert.equal(hasBeenSentToWork({}, 'создание запроса'), false);
  assert.equal(hasBeenSentToWork({ TASK_VYBOR: '123' }, 'создание запроса'), true);
  assert.equal(hasBeenSentToWork({ MANAGER: ['7'] }, 'создание запроса'), true);
  assert.equal(hasBeenSentToWork({ MANAGER: [] }, 'создание запроса'), false);
});

test('list views render no sent label after sending to work', () => {
  assert.equal(renderSource.includes('Отправлено в работу'), false);
  assert.equal(renderSource.includes('row-action-state'), false);
});

test('admin gets rollback of the send on creation stage in card and table', () => {
  const calls = renderSource.split('rollbackSendToWork(').length - 1;
  assert.ok(calls >= 2, 'card and table both wire rollbackSendToWork');
  assert.ok(viewSource.includes('rollback_send'), 'drawer menu wires rollback_send');
  // Док больше не дублирует проверку hasBeenSentToWork: пункты «…» берутся
  // из DOM карточки, где render.js уже скрывает edit/delete у отправившего
  // создателя (showCreatorManage) и оставляет админу rollbackSendToWork.
  assert.ok(
    sceneSource.includes("'.purchase-card__actions-admin .action-icon-btn"),
    '3D dock menu inherits card admin actions (creator manage hidden after sending)',
  );
  assert.ok(
    renderSource.includes('showCreatorManage'),
    'card hides creator manage after sending to work',
  );
});

test('rollbackSendToWork clears task and manager fields and deletes the task', () => {
  assert.ok(actionsSource.includes('function rollbackSendToWork('));
  assert.ok(actionsSource.includes('fields[actualFields.taskVyborSotr] = null'));
  assert.ok(actionsSource.includes('fields[actualFields.manager] = null'));
  assert.ok(actionsSource.includes('tasks.task.delete'));
  assert.ok(actionsSource.includes('window.rollbackSendToWork = rollbackSendToWork'));
});
