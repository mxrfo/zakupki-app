// js/api/absence.js — Проверка отсутствий сотрудников

const ABSENCE_PAGE_SIZE = 50;
let lastAbsenceCheckError = '';
let lastAbsenceCheckSummary = null;
let lastUserLoadError = '';

function isUserAccountActive(user) {
  if (!user || user.ACTIVE === undefined || user.ACTIVE === null) return true;
  if (user.ACTIVE === false || user.ACTIVE === 0) return false;
  const value = String(user.ACTIVE).trim().toLowerCase();
  return !['n', 'no', 'false', '0', 'inactive', 'dismissed'].includes(value);
}

function isUserUnavailable(userId) {
  userId = String(userId);
  if (!settings.unavailableUsers) return false;
  if (settings.unavailableUsers.some((id) => String(id) === userId)) return true;
  const u = allUsers.find((x) => String(x.ID) === userId);
  return !!u && !isUserAccountActive(u);
}

function refreshUnavailableUsers(done) {
  done = done || function () {};
  const today = new Date().toISOString().slice(0, 10);
  let checkedToday = false;
  try {
    checkedToday = localStorage.getItem('b24_absence_check_date') === today;
  } catch (e) {
    if (typeof logAction === 'function')
      logAction('Ошибка чтения cache проверки отсутствий', 'error');
  }
  if (checkedToday) {
    logAction('Отсутствия уже обновлены сегодня', 'info');
    return done(true);
  }
  runAbsenceCheck(done);
}

function refreshUnavailableUsersForce(done) {
  done = done || function () {};
  try {
    localStorage.removeItem('b24_absence_check_date');
  } catch (e) {
    if (typeof logAction === 'function')
      logAction('Ошибка сброса cache проверки отсутствий', 'error');
  }
  runAbsenceCheck(done);
}

function parseAbsenceDate(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const source = String(value).trim();
  if (!source) return null;

  const russianDate = source.match(
    /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
  );
  if (russianDate) {
    const parsed = new Date(
      Number(russianDate[3]),
      Number(russianDate[2]) - 1,
      Number(russianDate[1]),
      Number(russianDate[4] || 0),
      Number(russianDate[5] || 0),
      Number(russianDate[6] || 0),
    );
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function validRange(fromValue, toValue) {
  const from = parseAbsenceDate(fromValue);
  const to = parseAbsenceDate(toValue);
  return from && to ? [from, to] : null;
}

function parseAbsenceRanges(ab) {
  const ranges = [];
  if (!ab) return ranges;
  if (Array.isArray(ab)) {
    for (let i = 0; i + 1 < ab.length; i += 2) {
      const range = validRange(ab[i], ab[i + 1]);
      if (range) ranges.push(range);
    }
  } else if (typeof ab === 'string' && ab.trim()) {
    const parts = ab
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const range = validRange(parts[i], parts[i + 1]);
      if (range) ranges.push(range);
    }
  } else if (ab && typeof ab === 'object') {
    Object.keys(ab).forEach((k) => {
      const pair = ab[k];
      if (Array.isArray(pair) && pair.length >= 2) {
        const range = validRange(pair[0], pair[1]);
        if (range) ranges.push(range);
      }
    });
  }
  return ranges;
}

function customAbsenceValueMatches(user, customField, values) {
  if (!customField) return false;
  let value = user[customField];
  if (Array.isArray(value)) value = value[0];
  if (value && typeof value === 'object' && value.VALUE !== undefined) value = value.VALUE;
  const text = String(value || '')
    .trim()
    .toLowerCase();
  if (!text) return false;
  return values.some((val) => text.includes(val));
}

function userHasCurrentRangeAbsence(user, now) {
  const ranges = parseAbsenceRanges(user.UF_ABSENCE);
  return ranges.some(([from, to]) => {
    const toEnd = new Date(to.getTime() + 24 * 60 * 60 * 1000);
    return now >= from && now <= toEnd;
  });
}

function normalizeAdminSearchText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
}

function matchesAdminSearch(text, query) {
  const needle = normalizeAdminSearchText(query);
  if (!needle) return true;
  const haystack = normalizeAdminSearchText(text);
  if (haystack.includes(needle)) return true;
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

const USER_PAGE_TIMEOUT_MS = 30000;
const MAX_USER_PAGES = 1000;

function logUserGet(source, event, details, type) {
  let suffix = '';
  try {
    suffix = ' ' + JSON.stringify(details || {});
  } catch (e) {}
  if (typeof logAction === 'function')
    logAction('[user.get][' + source + '] ' + event + suffix, type || 'info');
}

function fetchAllBitrixUsers(select, onSuccess, onError, source) {
  const users = [];
  const requestedPages = new Set();
  const sourceName = source || 'users';
  const startedAt = Date.now();
  let currentStart = 0;
  onError = onError || function () {};
  onSuccess = onSuccess || function () {};

  function fail(message, kind) {
    lastUserLoadError = message || 'Не удалось загрузить сотрудников';
    logUserGet(
      sourceName,
      'error',
      {
        kind: kind || 'exception',
        message: lastUserLoadError,
        page: requestedPages.size,
        start: currentStart,
        usersLoaded: users.length,
        elapsedMs: Date.now() - startedAt,
        timeoutMs: USER_PAGE_TIMEOUT_MS,
      },
      'error',
    );
    onError(lastUserLoadError);
  }

  function requestPage(start) {
    currentStart = start;
    if (requestedPages.has(start)) {
      fail('Повторная страница пользователей: start=' + start, 'pagination');
      return;
    }
    if (requestedPages.size >= MAX_USER_PAGES) {
      fail('Превышен лимит страниц пользователей: ' + MAX_USER_PAGES, 'page-limit');
      return;
    }
    requestedPages.add(start);
    const params = {
      filter: { ACTIVE: true },
      select: select || ['ID', 'NAME', 'LAST_NAME', 'UF_DEPARTMENT', 'ACTIVE'],
      start,
    };
    const pageStartedAt = Date.now();
    logUserGet(sourceName, 'request', {
      page: requestedPages.size,
      params,
      timeoutMs: USER_PAGE_TIMEOUT_MS,
      elapsedMs: pageStartedAt - startedAt,
    });

    function handleResponse(res, transportError) {
      try {
        if (transportError) {
          fail(
            transportError === 'timeout'
              ? 'Таймаут загрузки страницы пользователей: start=' + start
              : String(transportError),
            transportError === 'timeout' ? 'timeout' : 'transport',
          );
          return;
        }
        if (!res || typeof res.error !== 'function') {
          fail('Пустой ответ Bitrix24', 'invalid-response');
          return;
        }
        if (res.error()) {
          fail(getApiErrorMessage(res), 'api');
          return;
        }
        const rawPage = res.data();
        const page = Array.isArray(rawPage) ? rawPage : [];
        users.push(...page);
        const nextStart = getNextPageStart(res, start, users.length);
        let total;
        let more;
        try {
          if (typeof res.total === 'function') total = res.total();
        } catch (e) {}
        try {
          if (typeof res.more === 'function') more = res.more();
        } catch (e) {}
        logUserGet(sourceName, 'page', {
          page: requestedPages.size,
          start,
          pageLength: page.length,
          usersLoaded: users.length,
          nextStart: nextStart === null ? null : nextStart,
          total: total === undefined ? null : total,
          more: more === undefined ? null : more,
          pageMs: Date.now() - pageStartedAt,
          elapsedMs: Date.now() - startedAt,
        });
        if (nextStart === null || nextStart === undefined) {
          lastUserLoadError = '';
          const resultUsers = trimUsersToTotal(users, getResponseTotal(res));
          logUserGet(sourceName, 'success', {
            pages: requestedPages.size,
            usersLoaded: resultUsers.length,
            elapsedMs: Date.now() - startedAt,
          });
          onSuccess(resultUsers);
        } else if (page.length === 0) {
          fail('Пустая страница пользователей при признаке следующей страницы', 'empty-page');
        } else if (nextStart <= start) {
          fail('Некорректная пагинация пользователей', 'pagination');
        } else requestPage(nextStart);
      } catch (e) {
        fail(e && e.message ? e.message : String(e), 'exception');
      }
    }

    try {
      if (typeof bx24CallWithTimeout === 'function') {
        bx24CallWithTimeout('user.get', params, handleResponse, USER_PAGE_TIMEOUT_MS);
      } else {
        BX24.callMethod('user.get', params, handleResponse);
      }
    } catch (e) {
      fail(e && e.message ? e.message : String(e), 'sync');
    }
  }

  requestPage(0);
}

function getResponseTotal(res) {
  if (!res) return null;
  let total;
  try {
    if (typeof res.total === 'function') total = res.total();
    else if (typeof res.total === 'number' || typeof res.total === 'string') total = res.total;
  } catch (e) {
    return null;
  }
  const numericTotal = Number(total);
  return total !== undefined && total !== null && Number.isFinite(numericTotal) && numericTotal >= 0
    ? numericTotal
    : null;
}

function trimUsersToTotal(users, total) {
  if (total === null || total === undefined) return users;
  const unique = [];
  const seenIds = new Set();
  users.forEach((user, index) => {
    const hasId = user && user.ID !== undefined && user.ID !== null;
    const key = hasId ? String(user.ID) : '__row_' + index;
    if (seenIds.has(key)) return;
    seenIds.add(key);
    unique.push(user);
  });
  return unique.slice(0, total);
}

function getNextPageStart(res, start, usersLoaded) {
  if (!res) return null;
  const total = getResponseTotal(res);
  if (total !== null && usersLoaded !== undefined && usersLoaded >= total) return null;
  if (total === 0) return null;
  if (typeof res.next === 'number') return res.next;
  if (typeof res.next === 'string' && /^\d+$/.test(res.next)) return Number(res.next);
  if (typeof res.more === 'function' && res.more()) return start + ABSENCE_PAGE_SIZE;
  return null;
}

function mergeCurrentUserIntoList(users, currentUser) {
  const list = Array.isArray(users) ? users.slice() : [];
  if (
    !currentUser ||
    currentUser.ID === undefined ||
    currentUser.ID === null ||
    currentUser.ID === ''
  ) {
    return list;
  }
  const currentId = String(currentUser.ID);
  const exists = list.some(
    (u) => u && u.ID !== undefined && u.ID !== null && String(u.ID) === currentId,
  );
  if (exists) return list;
  list.push(Object.assign({}, currentUser));
  return list;
}

function isBitrix24Absent(user) {
  if (!user) return false;
  const value = user.absent;
  return !(
    value === undefined ||
    value === null ||
    value === false ||
    value === 0 ||
    value === '' ||
    value === 'false' ||
    value === '0'
  );
}

function normalizeImUserList(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  return Object.keys(value).map((key) => {
    const user = value[key];
    if (!user || typeof user !== 'object') return null;
    return Object.assign({ id: key }, user);
  });
}

function queryBitrix24AbsentUserIds(list, onSuccess, onError) {
  const ids = [];
  list.forEach((user) => {
    if (!user) return;
    const id = user.ID !== undefined && user.ID !== null ? user.ID : user.Id;
    if (id === undefined || id === null || id === '') return;
    ids.push(String(id));
  });

  if (ids.length === 0) {
    onSuccess([]);
    return;
  }

  const params = { ID: ids, RESULT_TYPE: 'array', AVATAR_HR: 'N' };
  let settled = false;
  if (typeof logAction === 'function')
    logAction('[im.user.list.get] request ' + JSON.stringify({ usersRequested: ids.length }));

  function succeed(absentIds) {
    if (settled) return;
    settled = true;
    onSuccess(absentIds);
  }

  function reject(message, kind) {
    if (settled) return;
    settled = true;
    onError(message || 'Не удалось получить Bitrix24 absent', kind || 'exception');
  }

  function handleResponse(res, transportError) {
    try {
      if (settled) return;
      if (transportError) {
        reject(
          transportError === 'timeout'
            ? 'Таймаут проверки Bitrix24 absent'
            : String(transportError),
          transportError === 'timeout' ? 'timeout' : 'transport',
        );
        return;
      }
      if (!res || typeof res.error !== 'function') {
        reject('Пустой ответ Bitrix24 im.user.list.get', 'invalid-response');
        return;
      }
      if (res.error()) {
        reject(getApiErrorMessage(res), 'api');
        return;
      }
      const imUsers = normalizeImUserList(res.data() || []);
      const absentIds = imUsers.filter(isBitrix24Absent).map((user) => {
        const id =
          user.id !== undefined && user.id !== null
            ? user.id
            : user.ID !== undefined && user.ID !== null
              ? user.ID
              : '';
        return String(id);
      });
      if (typeof logAction === 'function')
        logAction(
          '[im.user.list.get] page ' +
            JSON.stringify({ usersChecked: imUsers.length, absent: absentIds.length }),
        );
      succeed(absentIds.filter(Boolean));
    } catch (e) {
      reject(e && e.message ? e.message : String(e), 'exception');
    }
  }

  try {
    if (typeof bx24CallWithTimeout === 'function') {
      bx24CallWithTimeout('im.user.list.get', params, handleResponse, USER_PAGE_TIMEOUT_MS);
    } else {
      BX24.callMethod('im.user.list.get', params, handleResponse);
    }
  } catch (e) {
    reject(e && e.message ? e.message : String(e), 'sync');
  }
}

function runAbsenceCheck(done) {
  done = done || function () {};
  const customField = (settings.absenceField || '').trim();
  const values = (settings.absenceValues || 'отпуск,больничный,командировка,не в офисе')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const select = ['ID', 'NAME', 'LAST_NAME', 'UF_ABSENCE', 'ACTIVE'];
  if (customField && !select.includes(customField)) select.push(customField);

  lastAbsenceCheckError = '';
  logAction(
    'Проверка отсутствий (Bitrix24 absent + UF_ABSENCE' +
      (customField ? ' + ' + customField : '') +
      ')...',
    'info',
  );

  const users = [];
  const requestedPages = new Set();
  const startedAt = Date.now();
  let currentStart = 0;
  let completed = false;

  function complete(ok) {
    if (completed) return;
    completed = true;
    if (typeof done === 'function') done(ok);
  }

  function fail(message, kind) {
    if (completed) return;
    lastAbsenceCheckError = message || 'Не удалось проверить отсутствия';
    logUserGet(
      'absence',
      'error',
      {
        kind: kind || 'exception',
        message: lastAbsenceCheckError,
        page: requestedPages.size,
        start: currentStart,
        usersLoaded: users.length,
        elapsedMs: Date.now() - startedAt,
        timeoutMs: USER_PAGE_TIMEOUT_MS,
      },
      'error',
    );
    logAction('Ошибка проверки отсутствий: ' + lastAbsenceCheckError, 'error');
    complete(false);
  }

  function requestPage(start) {
    currentStart = start;
    if (requestedPages.has(start)) {
      fail('Повторная страница пользователей: start=' + start, 'pagination');
      return;
    }
    if (requestedPages.size >= MAX_USER_PAGES) {
      fail('Превышен лимит страниц пользователей: ' + MAX_USER_PAGES, 'page-limit');
      return;
    }
    requestedPages.add(start);
    const params = { filter: { ACTIVE: true }, select, start };
    const pageStartedAt = Date.now();
    logUserGet('absence', 'request', {
      page: requestedPages.size,
      params,
      timeoutMs: USER_PAGE_TIMEOUT_MS,
      elapsedMs: pageStartedAt - startedAt,
    });

    function handleResponse(res, transportError) {
      try {
        if (transportError) {
          fail(
            transportError === 'timeout'
              ? 'Таймаут загрузки страницы пользователей: start=' + start
              : String(transportError),
            transportError === 'timeout' ? 'timeout' : 'transport',
          );
          return;
        }
        if (!res || typeof res.error !== 'function') {
          fail('Пустой ответ Bitrix24', 'invalid-response');
          return;
        }
        const error = res.error();
        if (error) {
          fail(getApiErrorMessage(res), 'api');
          return;
        }
        const rawPage = res.data();
        const page = Array.isArray(rawPage) ? rawPage : [];
        users.push(...page);
        const nextStart = getNextPageStart(res, start, users.length);
        let total;
        let more;
        try {
          if (typeof res.total === 'function') total = res.total();
        } catch (e) {}
        try {
          if (typeof res.more === 'function') more = res.more();
        } catch (e) {}
        logUserGet('absence', 'page', {
          page: requestedPages.size,
          start,
          pageLength: page.length,
          usersLoaded: users.length,
          nextStart: nextStart === null ? null : nextStart,
          total: total === undefined ? null : total,
          more: more === undefined ? null : more,
          pageMs: Date.now() - pageStartedAt,
          elapsedMs: Date.now() - startedAt,
        });
        if (nextStart === null || nextStart === undefined) {
          const resultUsers = trimUsersToTotal(users, getResponseTotal(res));
          logUserGet('absence', 'pagination-complete', {
            pages: requestedPages.size,
            usersLoaded: resultUsers.length,
            elapsedMs: Date.now() - startedAt,
          });
          queryBitrix24AbsentUserIds(
            resultUsers,
            (bitrix24AbsentIds) => finishCheck(resultUsers, bitrix24AbsentIds),
            fail,
          );
        } else if (page.length === 0) {
          fail('Пустая страница пользователей при признаке следующей страницы', 'empty-page');
        } else if (nextStart <= start) {
          fail('Некорректная пагинация пользователей: start=' + nextStart, 'pagination');
        } else {
          requestPage(nextStart);
        }
      } catch (e) {
        fail(e && e.message ? e.message : String(e), 'exception');
      }
    }

    try {
      if (typeof bx24CallWithTimeout === 'function') {
        bx24CallWithTimeout('user.get', params, handleResponse, USER_PAGE_TIMEOUT_MS);
      } else {
        BX24.callMethod('user.get', params, handleResponse);
      }
    } catch (e) {
      fail(e && e.message ? e.message : String(e), 'sync');
    }
  }

  function finishCheck(list, bitrix24AbsentIds) {
    if (completed) return;
    const bitrix24Absent = new Set(bitrix24AbsentIds || []);
    const absents = [];
    const withAbsenceRaw = [];
    let withCustomRaw = 0;
    let invalidRangeCount = 0;
    const now = new Date();
    const customValues = values;

    list.forEach((u) => {
      if (!u || u.ID === undefined || u.ID === null) return;
      const hasRangeSource = parseAbsenceRanges(u.UF_ABSENCE).length > 0;
      if (u.UF_ABSENCE) {
        if (hasRangeSource) withAbsenceRaw.push(String(u.ID));
        else invalidRangeCount++;
      }
      if (customField && u[customField]) withCustomRaw++;

      const userId = String(u.ID);
      const absent =
        bitrix24Absent.has(userId) ||
        userHasCurrentRangeAbsence(u, now) ||
        customAbsenceValueMatches(u, customField, customValues);
      if (absent) absents.push(userId);
    });

    settings.unavailableUsers = absents;
    const checkedDate = new Date().toISOString().slice(0, 10);
    try {
      localStorage.setItem('b24_absence_check_date', checkedDate);
    } catch (e) {
      if (typeof logAction === 'function')
        logAction('Ошибка сохранения cache проверки отсутствий', 'error');
    }

    lastAbsenceCheckSummary = {
      total: list.length,
      absent: absents.length,
      withBitrix24Absent: bitrix24Absent.size,
      withAbsenceRaw: withAbsenceRaw.length,
      withCustomRaw,
      invalidRangeCount,
      customField,
      checkedAt: new Date().toISOString(),
    };
    lastAbsenceCheckError = '';

    logAction(
      'Проверка выполнена: всего пользователей ' +
        list.length +
        ', Bitrix24 absent ' +
        bitrix24Absent.size +
        ', с непустым UF_ABSENCE ' +
        withAbsenceRaw.length +
        ', сейчас отсутствуют ' +
        absents.length,
      'success',
    );
    if (bitrix24Absent.size === 0 && withAbsenceRaw.length === 0 && !customField)
      logAction(
        'Ни у кого нет Bitrix24 absent или UF_ABSENCE. Проверьте, что сотрудник отмечен в отпуске / отсутствии в Bitrix24.',
        'info',
      );
    if (invalidRangeCount > 0)
      logAction(
        'Не удалось разобрать диапазоны UF_ABSENCE у сотрудников: ' + invalidRangeCount,
        'info',
      );

    try {
      saveSettingsToBoth();
    } catch (e) {
      lastAbsenceCheckError = 'Отсутствия проверены, но настройки не сохранились';
      logAction('Ошибка сохранения проверки отсутствий', 'error');
      complete(false);
      return;
    }
    complete(true);
  }

  requestPage(0);
}

window.isUserUnavailable = isUserUnavailable;
window.isUserAccountActive = isUserAccountActive;
window.getLastUserLoadError = function () {
  return lastUserLoadError;
};
window.fetchAllBitrixUsers = fetchAllBitrixUsers;
window.refreshUnavailableUsers = refreshUnavailableUsers;
window.refreshUnavailableUsersForce = refreshUnavailableUsersForce;
window.parseAbsenceRanges = parseAbsenceRanges;
window.runAbsenceCheck = runAbsenceCheck;
window.matchesAdminSearch = matchesAdminSearch;
window.mergeCurrentUserIntoList = mergeCurrentUserIntoList;
window.trimUsersToTotal = trimUsersToTotal;
window.getNextPageStart = getNextPageStart;
window.isBitrix24Absent = isBitrix24Absent;
window.customAbsenceValueMatches = customAbsenceValueMatches;
