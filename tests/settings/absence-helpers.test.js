const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ABSENCE_SOURCE = fs.readFileSync(require.resolve('../../src/js/api/absence.js'), 'utf8');

function loadAbsence(options = {}) {
  const logs = [];
  const calls = [];
  const localStorageStore = new Map(Object.entries(options.localStorage || {}));
  const sandbox = {
    window: {},
    console,
    settings: options.settings || {
      unavailableUsers: [],
      absenceField: '',
      absenceValues: 'отпуск,больничный,командировка',
    },
    allUsers: options.allUsers || [],
    logAction: (msg, type) => logs.push({ msg, type }),
    getApiErrorMessage: (res) => (res && res._err) || 'api-error',
    bx24CallWithTimeout: (method, params, cb) => {
      calls.push({ method, params });
      const plan = (options.bx24Plan || []).shift();
      if (!plan) {
        cb(null, 'timeout');
        return;
      }
      if (plan.transportError) {
        cb(null, plan.transportError);
        return;
      }
      cb(plan.response, null);
    },
    BX24: {
      callMethod: (method, params, cb) => {
        calls.push({ method, params });
        const plan = (options.bx24Plan || []).shift();
        if (!plan) {
          cb(null);
          return;
        }
        cb(plan.response);
      },
    },
    localStorage: {
      getItem: (key) => (localStorageStore.has(key) ? localStorageStore.get(key) : null),
      setItem: (key, value) => localStorageStore.set(key, String(value)),
      removeItem: (key) => localStorageStore.delete(key),
      _store: localStorageStore,
    },
  };
  vm.runInNewContext(ABSENCE_SOURCE, sandbox, { filename: 'absence.js' });
  return { sandbox, logs, calls, localStorageStore };
}

function makeUserPageResponse(users, { total, next, more } = {}) {
  return {
    data: () => users,
    error: () => null,
    total: () => (total === undefined ? users.length : total),
    next: () => next,
    more: () => (more === undefined ? next !== undefined && next !== null : more),
  };
}

test('parseAbsenceRanges: parses comma-separated Russian date ranges', () => {
  const { sandbox } = loadAbsence();
  const ranges = sandbox.window.parseAbsenceRanges('01.04.2026,05.04.2026,10.04.2026,12.04.2026');
  assert.equal(ranges.length, 2);
  assert.equal(ranges[0][0].getDate(), 1);
  assert.equal(ranges[0][1].getDate(), 5);
  assert.equal(ranges[1][0].getMonth(), 3);
});

test('parseAbsenceRanges: ignores invalid ranges and supports array pairs', () => {
  const { sandbox } = loadAbsence();
  const ranges = sandbox.window.parseAbsenceRanges([
    '2026-04-01',
    '2026-04-02',
    'bad',
    '2026-04-03',
  ]);
  assert.equal(ranges.length, 1);
  assert.equal(ranges[0][0].getFullYear(), 2026);
});

test('isBitrix24Absent and customAbsenceValueMatches detect absence sources', () => {
  const { sandbox } = loadAbsence();
  assert.equal(sandbox.window.isBitrix24Absent({ absent: true }), true);
  assert.equal(sandbox.window.isBitrix24Absent({ absent: '0' }), false);
  assert.equal(sandbox.window.isBitrix24Absent({ absent: false }), false);

  const user = { UF_STATUS: 'В отпуске' };
  assert.equal(
    sandbox.window.customAbsenceValueMatches(user, 'UF_STATUS', ['отпуск', 'больничный']),
    true,
  );
  assert.equal(
    sandbox.window.customAbsenceValueMatches({ UF_STATUS: 'Работает' }, 'UF_STATUS', ['отпуск']),
    false,
  );
  assert.equal(
    sandbox.window.customAbsenceValueMatches({ UF_STATUS: 'Отпуск' }, '', ['отпуск']),
    false,
  );
});

test('mergeCurrentUserIntoList adds missing current user and keeps unique ids', () => {
  const { sandbox } = loadAbsence();
  const users = [
    { ID: '1', NAME: 'A' },
    { ID: '2', NAME: 'B' },
  ];
  const merged = sandbox.window.mergeCurrentUserIntoList(users, {
    ID: 3,
    NAME: 'Me',
    LAST_NAME: 'User',
  });
  assert.deepStrictEqual(
    merged.map((u) => String(u.ID)),
    ['1', '2', '3'],
  );
  assert.deepStrictEqual(
    users.map((u) => String(u.ID)),
    ['1', '2'],
    'original list is not mutated',
  );

  const already = sandbox.window.mergeCurrentUserIntoList(merged, { ID: '3', NAME: 'Other' });
  assert.deepStrictEqual(
    already.map((u) => String(u.ID)),
    ['1', '2', '3'],
  );
  assert.equal(already[2].NAME, 'Me');
});

test('trimUsersToTotal dedupes by ID and trims to total', () => {
  const { sandbox } = loadAbsence();
  const users = [{ ID: 1 }, { ID: 2 }, { ID: 2 }, { ID: 3 }];
  const result = sandbox.window.trimUsersToTotal(users, 3);
  assert.deepStrictEqual(
    Array.from(result, (u) => u.ID),
    [1, 2, 3],
  );
});

test('getNextPageStart uses next, more+page size, and stops at total', () => {
  const { sandbox } = loadAbsence();
  const byNext = { next: () => 50, total: () => 64, more: () => true };
  assert.equal(sandbox.window.getNextPageStart(byNext, 0, 50), 50);

  const byMore = { next: () => undefined, total: () => 64, more: () => true };
  assert.equal(sandbox.window.getNextPageStart(byMore, 0, 50), 50);

  const done = { next: () => null, total: () => 64, more: () => false };
  assert.equal(sandbox.window.getNextPageStart(done, 50, 64), null);
});

test('fetchAllBitrixUsers merges paginated pages into one list', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      {
        response: makeUserPageResponse(
          Array.from({ length: 50 }, (_, i) => ({ ID: String(i + 1), NAME: 'U' + (i + 1) })),
          { total: 64, next: 50, more: true },
        ),
      },
      {
        response: makeUserPageResponse(
          Array.from({ length: 14 }, (_, i) => ({ ID: String(i + 51), NAME: 'U' + (i + 51) })),
          { total: 64, next: null, more: false },
        ),
      },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(
      ['ID', 'NAME', 'LAST_NAME', 'SECOND_NAME', 'UF_DEPARTMENT', 'ACTIVE'],
      resolve,
      reject,
      'metadata',
    );
  });

  assert.equal(users.length, 64);
  assert.equal(users[0].ID, '1');
  assert.equal(users[63].ID, '64');
  assert.equal(calls.filter((c) => c.method === 'user.get').length, 2);
  assert.equal(calls[0].params.start, 0);
  assert.equal(calls[1].params.start, 50);
});
