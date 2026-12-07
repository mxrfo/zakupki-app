const test = require('node:test');
const assert = require('node:assert/strict');
const {
  readJsonStorage,
  parseAmountMinor,
  formatMoneyMinor,
  validateMetadataCache,
} = require('../src/js/core/pure-utils.js');

test('readJsonStorage returns fallback for invalid JSON', () => {
  const storage = {
    getItem: () => '{broken',
    removeItem: () => {},
  };
  assert.deepEqual(readJsonStorage(storage, 'state', [], Array.isArray), []);
});

test('readJsonStorage validates parsed values', () => {
  const storage = {
    getItem: () => '[]',
    removeItem: () => {},
  };
  assert.deepEqual(
    readJsonStorage(storage, 'state', {}, (value) => value && !Array.isArray(value)),
    {},
  );
});

test('parseAmountMinor handles Russian and English separators', () => {
  assert.equal(parseAmountMinor('12.345,67'), 1234567);
  assert.equal(parseAmountMinor('12,345.67'), 1234567);
  assert.equal(parseAmountMinor('100 ₽'), 10000);
});

test('parseAmountMinor rejects invalid and scientific notation', () => {
  assert.equal(parseAmountMinor('12e3'), '');
  assert.equal(parseAmountMinor(''), '');
  assert.equal(parseAmountMinor('not-a-number'), '');
});

test('formatMoneyMinor formats integer minor units', () => {
  const formatted = formatMoneyMinor(123456);
  assert.match(formatted, /1.?234,56 ₽/);
});

test('validateMetadataCache rejects damaged nested cache structures', () => {
  assert.equal(validateMetadataCache({ spStagesSorted: 'bad' }), false);
  assert.equal(
    validateMetadataCache({
      fieldDefs: {},
      spStages: {},
      spStagesSorted: [],
      departments: [],
      allUsers: [],
      userNames: {},
      userDepts: {},
    }),
    true,
  );
});
