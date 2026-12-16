const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ABSENCE_SOURCE = fs.readFileSync(require.resolve('../../src/js/api/absence.js'), 'utf8');
const ABSENCE_SETTINGS_SOURCE = fs.readFileSync(
  require.resolve('../../src/js/logic/settings/absence.js'),
  'utf8',
);

function loadAbsence(options = {}) {
  const logs = [];
  const calls = [];
  const localStorageStore = new Map(Object.entries(options.localStorage || {}));
  const sandbox = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    saveSettingsToBoth: () => {},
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

function makeImResponse(users) {
  return {
    data: () => users,
    error: () => null,
    total: () => users.length,
    next: () => undefined,
    more: () => false,
  };
}

function idRange(from, to) {
  return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
}

function userRange(from, to, extra = {}) {
  return idRange(from, to).map((id) => ({ ID: id, NAME: 'U' + id, ...extra }));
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
  const withZeroTotal = sandbox.window.trimUsersToTotal([{ ID: 5 }], 0);
  assert.deepStrictEqual(
    Array.from(withZeroTotal, (u) => u.ID),
    [5],
    'total=0 при непустой странице не должен обнулять список',
  );
});

test('getNextPageStart uses next, more+page size, and stops at total', () => {
  const { sandbox } = loadAbsence();
  const byNext = { next: () => 50, total: () => 64, more: () => true };
  assert.equal(sandbox.window.getNextPageStart(byNext, 0, 50), 50);

  const byMore = { next: () => undefined, total: () => 64, more: () => true };
  assert.equal(sandbox.window.getNextPageStart(byMore, 0, 50), 50);
  assert.equal(
    sandbox.window.getNextPageStart(byMore, 50, 50, 25),
    75,
    'при more() шаг равен длине реальной страницы',
  );

  const done = { next: () => null, total: () => 64, more: () => false };
  assert.equal(sandbox.window.getNextPageStart(done, 50, 64), null);

  const reachedTotal = { next: () => 100, total: () => 60, more: () => true };
  assert.equal(sandbox.window.getNextPageStart(reachedTotal, 50, 60), null);

  const zeroTotalWithData = { next: () => 50, total: () => 0, more: () => true };
  assert.equal(
    sandbox.window.getNextPageStart(zeroTotalWithData, 0, 50),
    50,
    'total=0 не должен останавливать пагинацию при наличии данных',
  );
});

test('getNextPageStart falls back to start+pageLength when next() is broken', () => {
  const { sandbox } = loadAbsence();
  const getNext = sandbox.window.getNextPageStart;
  const resp = ({ next, total, more }) => ({
    next: () => next,
    total: () => total,
    more: () => more,
  });

  // Нормальный next
  assert.equal(getNext(resp({ next: 50, total: 64, more: true }), 0, 50, 50), 50);
  assert.equal(getNext(resp({ next: '50', total: 64, more: true }), 0, 50, 50), 50);

  // next() вернул то же значение, что и текущий start → +pageLength
  assert.equal(getNext(resp({ next: 50, total: 64, more: false }), 50, 50, 50), 100);
  // next() меньше start → +pageLength
  assert.equal(getNext(resp({ next: 10, total: 64, more: false }), 50, 50, 50), 100);

  // next() undefined при more()=true → +pageLength (фактической длины страницы)
  assert.equal(getNext(resp({ next: undefined, total: 64, more: true }), 50, 50, 36), 86);

  // next() отсутствует и more()=false — портал сказал «конец» даже при
  // недоборе total: уважаем конец (честный shortfall в вызывающем коде)
  assert.equal(getNext(resp({ next: undefined, total: 64, more: false }), 50, 50, 50), null);

  // total неизвестен, next/more пусты → стоп
  assert.equal(getNext(resp({ next: undefined, total: undefined, more: false }), 50, 50, 50), null);

  // total набран → стоп даже при живом next()
  assert.equal(getNext(resp({ next: 100, total: 64, more: true }), 50, 64, 14), null);

  const rescue = sandbox.window.getRescueNextStart;
  assert.equal(rescue(50, 50), 100);
  assert.equal(rescue(50, 0), 100, 'пустая страница → сдвиг на серверный размер 50');
  assert.equal(rescue(50, 14), 64);
  assert.equal(rescue(0, 50), 50);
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
  assert.deepStrictEqual(
    plain(calls[0].params.filter),
    { ACTIVE: true },
    'справочник грузится серверным фильтром только активных',
  );
  assert.deepStrictEqual(plain(calls[1].params.filter), { ACTIVE: true });
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
});

test('fetchAllBitrixUsers follows next() even when pages overlap', async () => {
  const range = (from, to) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ ID: String(from + i) }));
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(range(1, 50), { total: 60, next: 50, more: true }) },
      // 5 дублей + 5 новых: суммарно 60 строк, но уникальных только 55
      { response: makeUserPageResponse(range(46, 55), { total: 60, next: 100, more: true }) },
      { response: makeUserPageResponse(range(56, 60), { total: 60, next: null, more: false }) },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
  });

  assert.equal(calls.length, 3, 'пересечение страниц не должно останавливать загрузку');
  assert.equal(users.length, 60);
  assert.equal(new Set(users.map((u) => String(u.ID))).size, 60);
});

test('fetchAllBitrixUsers reports shortfall after deterministic walk finds two empty pages', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      {
        response: makeUserPageResponse(
          Array.from({ length: 50 }, (_, i) => ({ ID: String(i + 1) })),
          { total: 64, next: undefined, more: false },
        ),
      },
      // next()/more() молчат, но total не набран: детерминированный обход идёт дальше
      { response: makeUserPageResponse([], { total: 64, next: undefined, more: false }) },
      { response: makeUserPageResponse([], { total: 64, next: undefined, more: false }) },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
  });
  const info = sandbox.window.getLastUserLoadInfo();

  assert.equal(users.length, 50);
  assert.equal(info.loaded, 50);
  assert.equal(info.total, 64);
  assert.equal(info.complete, false);
  assert.match(info.error, /Две пустые страницы.*50 из 64/);
  assert.deepStrictEqual(plain(calls.map((c) => c.params.start)), [0, 50, 100]);
});

test('fetchAllBitrixUsers keeps partial data on an empty page with more indicator', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      {
        response: makeUserPageResponse(
          Array.from({ length: 50 }, (_, i) => ({ ID: String(i + 1) })),
          { total: 64, next: 50, more: true },
        ),
      },
      { response: makeUserPageResponse([], { total: 64, next: 100, more: true }) },
      // rescue-шаг start=100 тоже пустой → честный partial
      { response: makeUserPageResponse([], { total: 64, next: 150, more: true }) },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
  });
  const info = sandbox.window.getLastUserLoadInfo();

  assert.equal(users.length, 50);
  assert.equal(info.complete, false);
  assert.match(info.error, /Две пустые страницы.*50 из 64/);
  assert.deepStrictEqual(
    plain(calls.map((c) => c.params.start)),
    [0, 50, 100],
    'после пустой страницы обход продолжается на start+шаг',
  );
});

test('matchesAdminSearch matches full name in any order, case and ё/е insensitive', () => {
  const { sandbox } = loadAbsence();
  const match = sandbox.window.matchesAdminSearch;

  assert.equal(match('Иванов Иван Иванович', 'иван иванов'), true);
  assert.equal(match('Петров Пётр', 'петр петров'), true);
  assert.equal(match('Семёнов Алексей', 'семенов'), true);
  assert.equal(match('Иванов Иван', 'петров'), false);
  assert.equal(match('Иванов Иван', ''), true);
});

test('buildUserSearchText includes full name parts, department, email and ID', () => {
  const { sandbox } = loadAbsence();
  const text = sandbox.window.buildUserSearchText(
    {
      ID: 7,
      LAST_NAME: 'Иванов',
      NAME: 'Иван',
      SECOND_NAME: 'Иванович',
      EMAIL: 'ivanov@example.ru',
    },
    'Отдел закупок',
  );

  assert.equal(text, 'Иванов Иван Иванович Отдел закупок ivanov@example.ru 7');
  assert.equal(sandbox.window.buildUserSearchText(null, 'Отдел'), '');
});

const plain = (value) => JSON.parse(JSON.stringify(value));

test('chunkArray splits into fixed-size chunks and tolerates bad input', () => {
  const { sandbox } = loadAbsence();
  assert.deepStrictEqual(plain(sandbox.window.chunkArray([1, 2, 3, 4, 5], 2)), [
    [1, 2],
    [3, 4],
    [5],
  ]);
  assert.deepStrictEqual(plain(sandbox.window.chunkArray([], 50)), []);
  assert.deepStrictEqual(plain(sandbox.window.chunkArray(null, 50)), []);
  assert.deepStrictEqual(
    plain(sandbox.window.chunkArray([1, 2], 0)),
    [[1, 2]],
    'size<=0 → default 50',
  );
  assert.equal(sandbox.window.chunkArray(idRange(1, 120), 50).length, 3);
});

test('getPageRetryDelayMs grows exponentially from the base delay', () => {
  const { sandbox } = loadAbsence();
  assert.equal(sandbox.window.getPageRetryDelayMs(1), 300);
  assert.equal(sandbox.window.getPageRetryDelayMs(2), 600);
  assert.equal(sandbox.window.getPageRetryDelayMs(3), 1200);
  assert.equal(sandbox.window.getPageRetryDelayMs(0), 300);
});

test('isRetryableLoadError retries transient failures only', () => {
  const { sandbox } = loadAbsence();
  for (const kind of ['timeout', 'transport', 'api', 'invalid-response']) {
    assert.equal(sandbox.window.isRetryableLoadError(kind), true, kind);
  }
  for (const kind of ['pagination', 'page-limit', 'empty-page', 'deadline']) {
    assert.equal(sandbox.window.isRetryableLoadError(kind), false, kind);
  }
});

test('formatUserLoadProgress renders honest counters', () => {
  const { sandbox } = loadAbsence();
  assert.equal(sandbox.window.formatUserLoadProgress(50, 64), '50 из 64');
  assert.equal(sandbox.window.formatUserLoadProgress(50, null), '50');
  assert.equal(sandbox.window.formatUserLoadProgress(0, 64), '0 из 64');
  assert.equal(sandbox.window.formatUserLoadProgress(undefined, undefined), '0');
});

test('partial users cache state round-trips and rejects stale or foreign states', () => {
  const { sandbox } = loadAbsence();
  const now = 1000000000000;
  const state = sandbox.window.makePartialUsersState(['ID'], [{ ID: '1' }], 50, 64, now);
  const parsed = sandbox.window.parsePartialUsersState(JSON.stringify(state), ['ID'], now + 1000);
  assert.equal(parsed.users.length, 1);
  assert.equal(parsed.nextStart, 50);
  assert.equal(parsed.total, 64);

  assert.equal(
    sandbox.window.parsePartialUsersState(JSON.stringify(state), ['ID', 'NAME'], now + 1000),
    null,
    'другой select — чужой частичный кэш',
  );
  assert.equal(
    sandbox.window.parsePartialUsersState(JSON.stringify(state), ['ID'], now + 31 * 60 * 1000),
    null,
    'старше TTL — не продолжаем',
  );
  assert.equal(sandbox.window.parsePartialUsersState('not-json', ['ID'], now), null);
  assert.equal(
    sandbox.window.parsePartialUsersState(
      JSON.stringify({ ...state, nextStart: 0 }),
      ['ID'],
      now + 1000,
    ),
    null,
    'nextStart<=0 невалиден',
  );
});

test('fetchAllBitrixUsers retries a transient page timeout and then succeeds', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { transportError: 'timeout' },
      {
        response: makeUserPageResponse(userRange(1, 2), { total: 2, next: null, more: false }),
      },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
  });

  assert.equal(users.length, 2);
  assert.equal(calls.length, 2, 'та же страница повторена один раз');
  assert.equal(calls[0].params.start, 0);
  assert.equal(calls[1].params.start, 0);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
});

test('fetchAllBitrixUsers reports progress per page while loading', async () => {
  const progress = [];
  const { sandbox } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 64, next: 50, more: true }) },
      { response: makeUserPageResponse(userRange(51, 64), { total: 64, next: null, more: false }) },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata', (info) =>
      progress.push(info),
    );
  });

  assert.equal(users.length, 64);
  assert.equal(progress.length, 1, 'прогресс после каждой нефинальной страницы');
  assert.equal(progress[0].loaded, 50);
  assert.equal(progress[0].total, 64);
  assert.equal(progress[0].loading, true);
  assert.equal(progress[0].users.length, 50);
  assert.equal(sandbox.window.getLastUserLoadInfo().loading, false);
});

test('fetchAllBitrixUsers keeps partial data and saves resumable state after retry exhaustion', async () => {
  const { sandbox, calls, localStorageStore } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 100, next: 50, more: true }) },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
  });
  const info = sandbox.window.getLastUserLoadInfo();

  assert.equal(users.length, 50, 'уже загруженное не теряется');
  assert.equal(info.complete, false);
  assert.match(info.error, /Таймаут/);
  assert.equal(calls.filter((c) => c.params.start === 50).length, 3, '3 попытки на страницу');

  const saved = sandbox.window.parsePartialUsersState(
    localStorageStore.get('b24_users_partial_v1'),
    ['ID'],
  );
  assert.ok(saved, 'частичный кэш сохранён для продолжения');
  assert.equal(saved.users.length, 50);
  assert.equal(saved.nextStart, 50);
});

test('fetchAllBitrixUsers fails via onError only when nothing was loaded', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { transportError: 'timeout' },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
    ],
  });

  await assert.rejects(
    new Promise((resolve, reject) => {
      sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
    }),
    /Таймаут/,
  );
  assert.equal(calls.length, 3);
  const info = sandbox.window.getLastUserLoadInfo();
  assert.equal(info.complete, false);
  assert.equal(info.loading, false);
  assert.equal(info.loaded, 0);
});

test('fetchAllBitrixUsers resumes from the partial cache instead of starting over', async () => {
  const seed = {
    v: 1,
    selectKey: 'ID',
    users: userRange(1, 50),
    nextStart: 50,
    total: 64,
    savedAt: Date.now(),
  };
  const { sandbox, calls, localStorageStore } = loadAbsence({
    localStorage: { b24_users_partial_v1: JSON.stringify(seed) },
    bx24Plan: [
      { response: makeUserPageResponse(userRange(51, 64), { total: 64, next: null, more: false }) },
    ],
  });

  const users = await new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(['ID'], resolve, reject, 'metadata');
  });

  assert.equal(calls.length, 1, 'продолжаем с места обрыва, а не сначала');
  assert.equal(calls[0].params.start, 50);
  assert.equal(users.length, 64);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
  assert.equal(
    localStorageStore.has('b24_users_partial_v1'),
    false,
    'полная загрузка очищает частичный кэш',
  );
});

test('runAbsenceCheck chunks im.user.list.get by 50 ids and merges all absence sources', async () => {
  const now = new Date();
  const from = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const to = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const page = (users, next, more) => makeUserPageResponse(users, { total: 120, next, more });
  const firstPage = userRange(1, 50).map((u) =>
    u.ID === '5' ? { ...u, UF_ABSENCE: [from, to] } : u,
  );
  const settings = { unavailableUsers: [], absenceField: '', absenceValues: '' };
  const { sandbox, calls } = loadAbsence({
    settings,
    bx24Plan: [
      { response: page(firstPage, 50, true) },
      { response: page(userRange(51, 100), 100, true) },
      { response: page(userRange(101, 120), null, false) },
      // im чанки по 50: absent у 3 (чанк 1), 77 (чанк 2), 120 (чанк 3)
      {
        response: makeImResponse([
          { id: '3', absent: true },
          { id: '4', absent: '0' },
        ]),
      },
      { response: makeImResponse([{ id: '77', absent: 1 }]) },
      { response: makeImResponse([{ id: '120', absent: true }]) },
    ],
  });
  const progress = [];
  const ok = await new Promise((resolve) => {
    sandbox.window.runAbsenceCheck(resolve, (info) => progress.push(info));
  });

  assert.equal(ok, true);
  assert.deepStrictEqual(
    plain(settings.unavailableUsers.map(String)),
    ['3', '5', '77', '120'],
    'im absent (3, 77, 120) + текущий диапазон UF_ABSENCE (5)',
  );
  const imCalls = calls.filter((c) => c.method === 'im.user.list.get');
  assert.equal(imCalls.length, 3, '120 id → 3 чанка по 50');
  for (const call of imCalls) assert.ok(call.params.ID.length <= 50);
  assert.deepStrictEqual(plain(imCalls[0].params.ID), idRange(1, 50));
  assert.deepStrictEqual(plain(imCalls[2].params.ID), idRange(101, 120));

  const absentProgress = progress.filter((p) => p.phase === 'absent');
  assert.equal(absentProgress[absentProgress.length - 1].loaded, 120);
  assert.equal(absentProgress[absentProgress.length - 1].total, 120);
  assert.ok(progress.some((p) => p.phase === 'users' && p.loaded === 50));
});

test('runAbsenceCheck fails honestly when an im chunk keeps timing out', async () => {
  const settings = { unavailableUsers: ['keep-me'], absenceField: '', absenceValues: '' };
  const { sandbox } = loadAbsence({
    settings,
    bx24Plan: [
      {
        response: makeUserPageResponse(userRange(1, 60), { total: 60, next: null, more: false }),
      },
      { response: makeImResponse([{ id: '2', absent: true }]) },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
    ],
  });

  const ok = await new Promise((resolve) => sandbox.window.runAbsenceCheck(resolve));

  assert.equal(ok, false);
  assert.deepStrictEqual(
    settings.unavailableUsers,
    ['keep-me'],
    'частичный im-результат не затирает предыдущие отсутствия',
  );
});

async function withTimeout(promise, ms = 8000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('HANG: загрузка не завершилась вовремя')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function fetchUsersCounted(sandbox) {
  const counters = { success: 0, error: 0 };
  const promise = new Promise((resolve, reject) => {
    sandbox.window.fetchAllBitrixUsers(
      ['ID'],
      (users) => {
        counters.success++;
        resolve(users);
      },
      (error) => {
        counters.error++;
        reject(error);
      },
      'metadata',
    );
  });
  return { promise, counters };
}

test('portal ignores both start and >ID filter: honest diagnostic, partial exactly once', async () => {
  const dupPage = (next) => makeUserPageResponse(userRange(1, 50), { total: 86, next, more: true });
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: dupPage(50) },
      // start=50 проигнорирован: те же ID → переключение на ID-обход
      { response: dupPage(100) },
      // фильтр >ID=50 тоже проигнорирован: те же ID, max не растёт → диагностика
      { response: dupPage(150) },
    ],
  });
  const { promise, counters } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);
  const info = sandbox.window.getLastUserLoadInfo();

  assert.equal(users.length, 50);
  assert.equal(info.complete, false);
  assert.match(info.error, /игнорирует фильтр по ID.*50 из 86/);
  assert.equal(counters.success, 1, 'onSuccess ровно один раз');
  assert.equal(counters.error, 0, 'onError ни разу при непустом partial');
  assert.equal(calls.length, 3, 'страница + дубль по start + одна ID-страница — и стоп');
  assert.deepStrictEqual(plain(calls.slice(0, 2).map((c) => c.params.start)), [0, 50]);
  assert.deepStrictEqual(plain(calls[2].params.filter), { ACTIVE: true, '>ID': 50 });
  assert.equal(calls[2].params.start, undefined, 'в ID-обходе start не используется');
  assert.deepStrictEqual(plain(calls[2].params.order), { ID: 'ASC' });
});

test('total=86: empty second page finishes with partial 50 and complete=false', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 86, next: 50, more: true }) },
      { response: makeUserPageResponse([], { total: 86, next: 100, more: true }) },
      // rescue на start=100 тоже пустой → partial 50/86
      { response: makeUserPageResponse([], { total: 86, next: 150, more: true }) },
    ],
  });
  const { promise, counters } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 50);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, false);
  assert.match(sandbox.window.getLastUserLoadInfo().error, /Две пустые страницы.*50 из 86/);
  assert.equal(counters.success, 1);
  assert.deepStrictEqual(plain(calls.map((c) => c.params.start)), [0, 50, 100]);
});

test('portal ignores start (same ids at any start) but honors >ID: ID walk completes all 64', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 64, next: 50, more: true }) },
      // start игнорируется: те же ID 1..50 при start=50
      {
        response: makeUserPageResponse(userRange(1, 50), { total: 64, next: 50, more: false }),
      },
      // ID-обход >ID=50: оставшиеся 14, total под фильтром = 14 (остаток, не справочник)
      {
        response: makeUserPageResponse(userRange(51, 64), { total: 14, next: null, more: false }),
      },
    ],
  });
  const { promise, counters } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 64, 'filtered total=14 не обрезал список до 14');
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
  assert.equal(counters.success, 1);
  assert.deepStrictEqual(plain(calls.slice(0, 2).map((c) => c.params.start)), [0, 50]);
  assert.deepStrictEqual(plain(calls[2].params.filter), { ACTIVE: true, '>ID': 50 });
  assert.equal(calls[2].params.start, undefined);
});

test('runAbsenceCheck switches to >ID walk when portal ignores start', async () => {
  const settings = { unavailableUsers: [], absenceField: '', absenceValues: '' };
  const { sandbox, calls } = loadAbsence({
    settings,
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 64, next: 50, more: true }) },
      // дубль на start=50 → переключение на ID-обход
      { response: makeUserPageResponse(userRange(1, 50), { total: 64, next: 100, more: true }) },
      { response: makeUserPageResponse(userRange(51, 64), { total: 14, next: null, more: false }) },
      { response: makeImResponse([{ id: '3', absent: true }]) },
      { response: makeImResponse([{ id: '60', absent: true }]) },
    ],
  });

  const ok = await withTimeout(new Promise((resolve) => sandbox.window.runAbsenceCheck(resolve)));

  assert.equal(ok, true);
  assert.deepStrictEqual(plain(settings.unavailableUsers.map(String)), ['3', '60']);
  const idCall = calls.find((c) => c.params.filter && c.params.filter['>ID'] !== undefined);
  assert.ok(idCall, 'был запрос с фильтром >ID');
  assert.equal(idCall.params.filter['>ID'], 50);
});

test('total=86: second page timing out on all retries still finishes with partial 50', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 86, next: 50, more: true }) },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
      { transportError: 'timeout' },
    ],
  });
  const { promise, counters } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 50);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, false);
  assert.match(sandbox.window.getLastUserLoadInfo().error, /Таймаут/);
  assert.equal(counters.success, 1);
  assert.equal(counters.error, 0);
  assert.equal(calls.filter((c) => c.params.start === 50).length, 3);
});

test('total=86: partially overlapping second page without next finishes incomplete with unique count', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 86, next: 50, more: true }) },
      // 36 строк: 16 дублей (35..50) + 20 новых (51..70) → уникальных 70 из 86
      {
        response: makeUserPageResponse(userRange(35, 70), {
          total: 86,
          next: null,
          more: false,
        }),
      },
      // next() молчит, но обход по total продолжается до двух пустых страниц
      { response: makeUserPageResponse([], { total: 86, next: null, more: false }) },
      { response: makeUserPageResponse([], { total: 86, next: null, more: false }) },
    ],
  });
  const { promise, counters } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);
  const info = sandbox.window.getLastUserLoadInfo();

  assert.equal(users.length, 70);
  assert.equal(info.complete, false);
  assert.match(info.error, /Две пустые страницы.*70 из 86/);
  assert.equal(counters.success, 1);
  assert.deepStrictEqual(plain(calls.map((c) => c.params.start)), [0, 50, 100, 150]);
});

test('total=86: reaching total on second page completes even when next() is still present', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 50), { total: 86, next: 50, more: true }) },
      {
        response: makeUserPageResponse(userRange(51, 86), { total: 86, next: 100, more: true }),
      },
    ],
  });
  const { promise } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 86);
  assert.equal(calls.length, 2, 'дальше total не ходим');
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
  assert.equal(sandbox.window.getLastUserLoadInfo().loading, false);
});

test('resume from partial cache drops inactive users saved by the old unfiltered version', async () => {
  const seed = {
    v: 1,
    selectKey: 'ID',
    users: [
      ...userRange(1, 50).map((u) => ({ ...u, ACTIVE: 'Y' })),
      { ID: '901', ACTIVE: 'N' },
      { ID: '902', ACTIVE: 'N' },
    ],
    nextStart: 50,
    total: 64,
    savedAt: Date.now(),
  };
  const { sandbox, calls } = loadAbsence({
    localStorage: { b24_users_partial_v1: JSON.stringify(seed) },
    bx24Plan: [
      {
        response: makeUserPageResponse(
          userRange(51, 64).map((u) => ({ ...u, ACTIVE: 'Y' })),
          { total: 64, next: null, more: false },
        ),
      },
    ],
  });
  const { promise } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(calls[0].params.start, 50);
  assert.equal(users.length, 64);
  assert.ok(!users.some((u) => u.ID === '901' || u.ID === '902'));
});

test('isUserLoadStalled detects no-progress stalls and the absolute wait cap', () => {
  const { sandbox } = loadAbsence();
  const isStalled = sandbox.window.isUserLoadStalled;
  const t0 = 1000000;

  assert.equal(isStalled(t0, t0, t0 + 1000), false, 'свежий прогресс — не зависло');
  assert.equal(isStalled(t0, t0, t0 + 46000), true, '45+ с без прогресса — зависло');
  assert.equal(isStalled(t0, t0 + 179000, t0 + 179500), false, 'прогресс идёт и лимит не превышен');
  assert.equal(
    isStalled(t0, t0 + 180000, t0 + 181000),
    true,
    'абсолютный лимит превышен даже при свежем прогрессе',
  );
  assert.equal(isStalled(undefined, undefined, t0), false);
});

test('deterministic walk by total completes even when next()/more() never help', async () => {
  const { sandbox, calls } = loadAbsence({
    bx24Plan: [
      {
        response: makeUserPageResponse(userRange(1, 50), {
          total: 64,
          next: undefined,
          more: false,
        }),
      },
      {
        response: makeUserPageResponse(userRange(51, 64), {
          total: 64,
          next: undefined,
          more: false,
        }),
      },
    ],
  });
  const { promise } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 64);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
  assert.deepStrictEqual(plain(calls.map((c) => c.params.start)), [0, 50]);
});

test('mixed numeric and string IDs dedupe to the same unique users', async () => {
  const numericPage = userRange(1, 50).map((u) => ({ ...u, ID: Number(u.ID) }));
  const stringPage = userRange(41, 64).map((u) => ({ ...u, ID: String(u.ID) }));
  const { sandbox } = loadAbsence({
    bx24Plan: [
      { response: makeUserPageResponse(numericPage, { total: 64, next: 50, more: true }) },
      { response: makeUserPageResponse(stringPage, { total: 64, next: null, more: false }) },
    ],
  });
  const { promise } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 64, 'числовые 41..50 и строковые «41»..«50» — одни люди');
  assert.equal(new Set(users.map((u) => String(u.ID))).size, 64);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
});

test('users without ACTIVE field in response are kept, not dropped as inactive', async () => {
  const noActive = userRange(1, 2).map((u) => ({ ID: u.ID, NAME: u.NAME }));
  const { sandbox } = loadAbsence({
    bx24Plan: [{ response: makeUserPageResponse(noActive, { total: 2, next: null, more: false }) }],
  });
  const { promise } = fetchUsersCounted(sandbox);

  const users = await withTimeout(promise);

  assert.equal(users.length, 2);
  assert.equal(sandbox.window.isUserAccountActive({ ID: '5' }), true);
  assert.equal(sandbox.window.getLastUserLoadInfo().complete, true);
});

test('poisoned partial resume (start=9200, total=64) is discarded; ID-walk state round-trips', async () => {
  const { sandbox } = loadAbsence();
  const now = Date.now();
  const poisoned = {
    v: 1,
    selectKey: 'ID',
    users: userRange(1, 50),
    nextStart: 9200,
    total: 64,
    savedAt: now,
  };
  assert.equal(
    sandbox.window.parsePartialUsersState(JSON.stringify(poisoned), ['ID'], now + 1000),
    null,
    'start >= total — отравленный кэш выбрасывается',
  );
  assert.equal(
    sandbox.window.parsePartialUsersState(
      JSON.stringify({ ...poisoned, nextStart: 75 }),
      ['ID'],
      now + 1000,
    ),
    null,
    'start не кратен шагу страницы — выбрасывается',
  );

  const idState = sandbox.window.makePartialUsersState(['ID'], [{ ID: '171' }], 0, 64, now, 50, {
    mode: 'id',
    anchorId: 171,
  });
  const parsedId = sandbox.window.parsePartialUsersState(
    JSON.stringify(idState),
    ['ID'],
    now + 1000,
  );
  assert.equal(parsedId.mode, 'id');
  assert.equal(parsedId.anchorId, 171);

  assert.equal(sandbox.window.getPageMaxId([{ ID: '10' }, { ID: 7 }, { ID: '171' }]), 171);
  assert.equal(sandbox.window.getPageMaxId([]), null);
  assert.deepStrictEqual(plain(sandbox.window.buildIdWalkParams(['ID'], 171)), {
    filter: { ACTIVE: true, '>ID': 171 },
    select: ['ID'],
    order: { ID: 'ASC' },
  });

  const seeded = loadAbsence({
    localStorage: { b24_users_partial_v1: JSON.stringify(poisoned) },
    bx24Plan: [
      { response: makeUserPageResponse(userRange(1, 2), { total: 2, next: null, more: false }) },
    ],
  });
  const { promise } = fetchUsersCounted(seeded.sandbox);
  const users = await withTimeout(promise);

  assert.equal(seeded.calls[0].params.start, 0, 'загрузка начинается заново с 0, а не с 9200');
  assert.equal(users.length, 2);
});

function loadAbsenceSettings(options = {}) {
  const sandbox = {
    window: options.window || {},
    console,
    allUsers: options.allUsers || [],
    userDepts: {},
    settings: { unavailableUsers: [] },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      readyState: 'complete',
      querySelector: () => null,
      addEventListener: () => {},
      getElementById: () => null,
    },
  };
  vm.runInNewContext(ABSENCE_SETTINGS_SOURCE, sandbox, { filename: 'settings/absence.js' });
  return sandbox;
}

test('getUsersDirectory prefers the full directory and falls back to allUsers', () => {
  const full = loadAbsenceSettings({
    window: { allUsersDirectory: [{ ID: 2 }] },
    allUsers: [{ ID: 1 }],
  });
  assert.deepStrictEqual(
    Array.from(full.getUsersDirectory(), (u) => u.ID),
    [2],
  );

  const fallback = loadAbsenceSettings({ allUsers: [{ ID: 1 }] });
  assert.deepStrictEqual(
    Array.from(fallback.getUsersDirectory(), (u) => u.ID),
    [1],
  );
});

test('buildAbsenceRowSearchText uses shared builder and has a local fallback', () => {
  const shared = loadAbsenceSettings();
  shared.window.buildUserSearchText = (user, dept) => `X:${user.ID}:${dept}`;
  assert.equal(shared.buildAbsenceRowSearchText({ ID: 9 }, 'Отдел'), 'X:9:Отдел');

  const fallback = loadAbsenceSettings();
  assert.equal(
    fallback.buildAbsenceRowSearchText({ ID: 9, LAST_NAME: 'Иванов', NAME: 'Иван' }, 'Отдел'),
    'Иванов Иван Отдел 9',
  );
});

test('formatLoadProgress prefers the shared formatter and falls back locally', () => {
  const shared = loadAbsenceSettings();
  shared.window.formatUserLoadProgress = (loaded, total) => loaded + '/' + total;
  assert.equal(shared.formatLoadProgress(5, 10), '5/10');

  const fallback = loadAbsenceSettings();
  assert.equal(fallback.formatLoadProgress(5, 10), '5 из 10');
  assert.equal(fallback.formatLoadProgress(5, null), '5');
});

test('getUserLoadInfo proxies window.getLastUserLoadInfo including loading flag', () => {
  const sandbox = loadAbsenceSettings();
  assert.equal(sandbox.getUserLoadInfo(), null);

  sandbox.window.getLastUserLoadInfo = () => ({
    loaded: 50,
    total: 64,
    complete: false,
    loading: true,
    error: '',
  });
  assert.deepStrictEqual(sandbox.getUserLoadInfo(), {
    loaded: 50,
    total: 64,
    complete: false,
    loading: true,
    error: '',
  });
});
