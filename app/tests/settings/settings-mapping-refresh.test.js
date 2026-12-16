const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../../src/js/logic/settings/core.js'), 'utf8');

function runSaveSettings() {
  const calls = [];
  const values = {
    'set-entityid': '1072',
    'set-categoryid': '65',
    'set-systemuserid': '175',
    'set-clientid': '',
    'set-chatid': '',
    'set-botid': '',
    'set-bothandler': '',
    'set-absence-field': '',
    'set-absence-values': '',
    'set-deadline-red': '3',
    'set-deadline-yellow': '7',
  };
  const sandbox = {
    window: {
      applyActualFieldsFromMapping: () => calls.push('apply'),
    },
    document: {
      getElementById: (id) => ({ value: values[id] || '' }),
      querySelectorAll: () => [],
    },
    settings: { mapping: {}, deptShortNames: {}, deptHeads: {}, deptManagers: {} },
    safeInt: (value, fallback) => Number.parseInt(value, 10) || fallback,
    logAction: () => {},
    saveSettingsToBoth: () => calls.push('save'),
    render: () => calls.push('render'),
    showToast: () => {},
    closeModal: () => calls.push('close'),
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  sandbox.saveSettings();
  return calls;
}

test('saveSettings saves mapping, reapplies actualFields, renders, then closes', () => {
  const calls = runSaveSettings();
  assert.deepEqual(calls, ['save', 'apply', 'render', 'close']);
});
