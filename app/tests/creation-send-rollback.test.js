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

test('list views render neat sent-to-work badge in stage area without old row-action-state', () => {
  assert.equal(renderSource.includes('cell-stage__sent-badge'), true);
  assert.equal(renderSource.includes('nova-card__sent-badge'), true);
  assert.equal(renderSource.includes('Отправлено в работу'), true);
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

test('rollbackItem clears future-stage CRM fields and caches (invoice on ST-06 -> ST-05)', () => {
  const pureUtils = require(path.join(root, 'src/js/core/pure-utils.js'));
  const syncSource = fs.readFileSync(path.join(root, 'src/js/api/sync.js'), 'utf8');

  const actualFields = {
    approvedInvoice: 'ufApprovedInv',
    paymentDate: 'ufPayDate',
    deliveryDate: 'ufDelDate',
    deliveryPlace: 'ufDelPlace',
    fileInvoice: 'ufFileInv',
    deadlinePay: 'ufDeadlinePay',
    approver: 'ufApprover',
    approvedAmount: 'ufApprovedAmt',
    taskZagruz: 'ufTaskZagruz',
    needOtherSuppliers: 'ufNeedSuppliers',
    supplierComparison: 'ufSupComp',
    contractConcluded: 'ufContract',
    taskSbor: 'ufTaskSbor',
  };
  const fieldDefs = {
    ufApprovedInv: { type: 'boolean', isMultiple: false },
    ufPayDate: { type: 'datetime', isMultiple: false },
    ufDelDate: { type: 'date', isMultiple: false },
    ufDelPlace: { type: 'string', isMultiple: false },
    ufFileInv: { type: 'file', isMultiple: true },
    ufDeadlinePay: { type: 'date', isMultiple: false },
    ufApprover: { type: 'employee', isMultiple: true },
    ufApprovedAmt: { type: 'string', isMultiple: false },
    ufTaskZagruz: { type: 'string', isMultiple: false },
    ufNeedSuppliers: { type: 'boolean', isMultiple: false },
    ufSupComp: { type: 'string', isMultiple: false },
    ufContract: { type: 'boolean', isMultiple: false },
    ufTaskSbor: { type: 'string', isMultiple: false },
  };
  const item = {
    id: 42,
    ufFileInv: [{ id: 10, url: 'https://b24/file.pdf', name: 'bill.pdf' }],
    ufDeadlinePay: '2026-12-30',
    ufApprovedInv: 'Y',
    ufPayDate: '2026-12-20',
    ufApprover: ['7'],
    ufApprovedAmt: '50000',
  };

  // Откат с ST-06 «Обработка счёта» на ST-05 «Загрузка входящего счёта»
  const toUpload = pureUtils.buildStageRollbackFields(item, 'ST5', 'Загрузка входящего счёта', {
    actualFields,
    fieldDefs,
  });
  assert.equal(toUpload.targetRank, 5);
  assert.equal(toUpload.fields.stageId, 'ST5');
  assert.deepEqual(toUpload.fields.ufFileInv, []);
  assert.equal(toUpload.fields.ufDeadlinePay, null);
  assert.equal(toUpload.fields.ufApprovedInv, 'N');
  assert.equal(toUpload.fields.ufPayDate, null);
  assert.equal(toUpload.fields.ufDelDate, null);
  assert.equal(toUpload.fields.ufDelPlace, null);
  assert.equal(toUpload.fields.ufApprover, undefined, 'approver stays intact on ST-05');
  assert.equal(toUpload.fields.ufApprovedAmt, undefined, 'approvedAmount stays intact on ST-05');
  assert.equal(toUpload.clearApprovedInvoice, true);
  assert.equal(toUpload.clearApprovedAmount, false);

  // Одиночное файловое поле очищается через null
  const singleFilePlan = pureUtils.buildStageRollbackFields(
    { ufFileInv: { id: 10, name: 'bill.pdf' } },
    'ST5',
    'Загрузка счёта',
    {
      actualFields,
      fieldDefs: { ...fieldDefs, ufFileInv: { type: 'file', isMultiple: false } },
    },
  );
  assert.equal(singleFilePlan.fields.ufFileInv, null);

  // Откат на ST-02 чистит согласование, сравнение поставщиков, счёт и доставку
  const toCollect = pureUtils.buildStageRollbackFields(item, 'ST2', 'Сбор данных и расчет', {
    actualFields,
    fieldDefs,
  });
  assert.equal(toCollect.targetRank, 2);
  assert.deepEqual(toCollect.fields.ufApprover, []);
  assert.equal(toCollect.fields.ufApprovedAmt, null);
  assert.equal(toCollect.fields.ufNeedSuppliers, 'N');
  assert.equal(toCollect.fields.ufSupComp, null);
  assert.equal(toCollect.fields.ufContract, 'N');
  assert.equal(toCollect.fields.ufTaskSbor, undefined);
  assert.equal(toCollect.clearApprovedAmount, true);
  assert.equal(toCollect.clearApprovedInvoice, true);

  assert.match(actionsSource, /ZakupkiPureUtils\.buildStageRollbackFields/);
  assert.match(actionsSource, /saveApprovedInvoices/);
  assert.match(actionsSource, /saveApprovedAmounts/);
  assert.match(syncSource, /reconcileStageCachesWithItems/);
});
