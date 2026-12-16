// js/api/absence.js — Проверка отсутствий сотрудников

const ABSENCE_PAGE_SIZE = 50;
const IM_ABSENT_CHUNK_SIZE = 50;
const USER_LOAD_DEADLINE_MS = 300000;
// Watchdog для блокирующей загрузки при старте приложения (init.js): если
// страницы перестали приносить прогресс или загрузка идёт дольше абсолютного
// лимита — приложение открывается с тем, что успело загрузиться.
const USER_LOAD_STALL_MS = 45000;
const USER_LOAD_MAX_WAIT_MS = 180000;
// Сколько подряд страниц подряд могут не давать ни одного нового уникального
// сотрудника, прежде чем пагинация признаётся зависшей (портал отдаёт
// пересекающиеся окна, а next/more продолжают обещать дальше).
const MAX_STAGNANT_PAGES = 2;
const USER_PARTIAL_CACHE_KEY = 'b24_users_partial_v1';
const USER_PARTIAL_CACHE_TTL_MS = 30 * 60 * 1000;
const USER_PARTIAL_SAVE_EVERY_PAGES = 5;
let lastAbsenceCheckError = '';
let lastAbsenceCheckSummary = null;
let lastUserLoadError = '';
let lastUserLoadTotal = null;
let lastUserLoadCount = 0;
let lastUserLoadComplete = true;
let lastUserLoadLoading = false;
let absenceCheckInFlight = false;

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

function refreshUnavailableUsers(done, onProgress) {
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
  runAbsenceCheck(done, onProgress);
}

function refreshUnavailableUsersForce(done, onProgress) {
  done = done || function () {};
  try {
    localStorage.removeItem('b24_absence_check_date');
  } catch (e) {
    if (typeof logAction === 'function')
      logAction('Ошибка сброса cache проверки отсутствий', 'error');
  }
  runAbsenceCheck(done, onProgress);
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

// Страница user.get (50 строк, минимальный select) на живом портале обычно
// укладывается в секунды; 20 с — запас на медленный портал/VPN без вечного ожидания.
const USER_PAGE_TIMEOUT_MS = 20000;
// 3 попытки на страницу (1 основная + 2 повтора) с растущей паузой: переживаем
// единичный таймаут/429 портала, но не долбим его бесконечно.
const USER_PAGE_MAX_ATTEMPTS = 3;
const USER_PAGE_RETRY_BASE_MS = 300;
const MAX_USER_PAGES = 1000;

function logUserGet(source, event, details, type) {
  let suffix = '';
  try {
    suffix = ' ' + JSON.stringify(details || {});
  } catch (e) {}
  if (typeof logAction === 'function')
    logAction('[user.get][' + source + '] ' + event + suffix, type || 'info');
}

function scheduleAfter(delayMs, fn) {
  if (typeof setTimeout === 'function') setTimeout(fn, delayMs);
  else fn();
}

// Отдаём управление event loop между страницами/чанкками: основной поток
// успевает перерисоваться, а портал не получает пачку запросов подряд без паузы.
function yieldToEventLoop(fn) {
  scheduleAfter(0, fn);
}

function isRetryableLoadError(kind) {
  return ['timeout', 'transport', 'api', 'invalid-response', 'sync', 'exception'].includes(kind);
}

// attempt — номер уже провалившейся попытки (1-based): 300 мс, 600 мс, 1200 мс...
function getPageRetryDelayMs(attempt) {
  const safeAttempt = typeof attempt === 'number' && attempt > 0 ? Math.floor(attempt) : 1;
  return USER_PAGE_RETRY_BASE_MS * Math.pow(2, safeAttempt - 1);
}

function chunkArray(list, size) {
  const safeSize =
    typeof size === 'number' && Number.isFinite(size) && size > 0 ? Math.floor(size) : 50;
  const arr = Array.isArray(list) ? list : [];
  const chunks = [];
  for (let i = 0; i < arr.length; i += safeSize) chunks.push(arr.slice(i, i + safeSize));
  return chunks;
}

function formatUserLoadProgress(loaded, total) {
  const loadedCount =
    typeof loaded === 'number' && Number.isFinite(loaded) && loaded > 0 ? loaded : 0;
  if (typeof total === 'number' && Number.isFinite(total) && total > 0)
    return loadedCount + ' из ' + total;
  return String(loadedCount);
}

// Чистая проверка для watchdog-а в init.js: загрузка «зависла», если с момента
// последнего прогресса прошло больше USER_LOAD_STALL_MS или весь запуск —
// дольше USER_LOAD_MAX_WAIT_MS, даже если прогресс формально идёт.
function isUserLoadStalled(startedAt, lastProgressAt, now) {
  const currentTime = typeof now === 'number' ? now : Date.now();
  if (typeof startedAt === 'number' && currentTime - startedAt > USER_LOAD_MAX_WAIT_MS) return true;
  if (typeof lastProgressAt === 'number' && currentTime - lastProgressAt > USER_LOAD_STALL_MS)
    return true;
  return false;
}

function partialUsersSelectKey(select) {
  return (Array.isArray(select) ? select : []).join(',');
}

function makePartialUsersState(select, users, nextStart, total, savedAt, pageStep, walkState) {
  const mode = walkState && walkState.mode === 'id' ? 'id' : 'start';
  return {
    v: 1,
    selectKey: partialUsersSelectKey(select),
    users: Array.isArray(users) ? users : [],
    nextStart: nextStart,
    total: total === undefined ? null : total,
    pageStep:
      typeof pageStep === 'number' && Number.isFinite(pageStep) && pageStep > 0
        ? Math.floor(pageStep)
        : null,
    mode: mode,
    anchorId:
      mode === 'id' &&
      walkState &&
      typeof walkState.anchorId === 'number' &&
      Number.isFinite(walkState.anchorId) &&
      walkState.anchorId >= 0
        ? walkState.anchorId
        : null,
    savedAt: typeof savedAt === 'number' ? savedAt : Date.now(),
  };
}

// Максимальный числовой ID страницы (ID могут быть строками или числами).
function getPageMaxId(page) {
  if (!Array.isArray(page)) return null;
  let maxId = null;
  page.forEach((u) => {
    if (!u || u.ID === undefined || u.ID === null) return;
    const numericId = Number(u.ID);
    if (Number.isFinite(numericId) && (maxId === null || numericId > maxId)) maxId = numericId;
  });
  return maxId;
}

// Параметры user.get для ID-обхода: фильтр по возрастанию ID вместо start.
// Некоторые порталы/прокси игнорируют start, но оператор '>ID' поддерживают.
function buildIdWalkParams(select, anchorId) {
  const filter = { ACTIVE: true };
  if (typeof anchorId === 'number' && Number.isFinite(anchorId) && anchorId >= 0)
    filter['>ID'] = anchorId;
  return { filter: filter, select: select, order: { ID: 'ASC' } };
}

function parsePartialUsersState(raw, select, now) {
  let parsed = raw;
  try {
    if (typeof raw === 'string') parsed = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;
  if (parsed.selectKey !== partialUsersSelectKey(select)) return null;
  if (!Array.isArray(parsed.users)) return null;
  const total =
    typeof parsed.total === 'number' && Number.isFinite(parsed.total) && parsed.total >= 0
      ? parsed.total
      : null;
  const pageStep =
    typeof parsed.pageStep === 'number' && Number.isFinite(parsed.pageStep) && parsed.pageStep > 0
      ? Math.floor(parsed.pageStep)
      : ABSENCE_PAGE_SIZE;
  const mode = parsed.mode === 'id' ? 'id' : 'start';
  if (mode === 'id') {
    // ID-обход: nextStart не используется, якорь обязан быть валидным целым >= 0.
    if (
      typeof parsed.anchorId !== 'number' ||
      !Number.isFinite(parsed.anchorId) ||
      parsed.anchorId < 0
    )
      return null;
  } else {
    // Отравленный resume (например, start=9200 при total=64 из сломанной
    // версии) выбрасываем: start должен быть целым кратным шагу страницы
    // и строго меньше total, иначе продолжаем с нуля.
    if (
      typeof parsed.nextStart !== 'number' ||
      !Number.isFinite(parsed.nextStart) ||
      !Number.isInteger(parsed.nextStart) ||
      parsed.nextStart <= 0 ||
      parsed.nextStart % pageStep !== 0 ||
      (total !== null && parsed.nextStart >= total)
    )
      return null;
  }
  const currentTime = typeof now === 'number' ? now : Date.now();
  if (typeof parsed.savedAt !== 'number' || parsed.savedAt > currentTime) return null;
  if (currentTime - parsed.savedAt > USER_PARTIAL_CACHE_TTL_MS) return null;
  return {
    users: parsed.users.filter((u) => u && u.ID !== undefined && u.ID !== null),
    nextStart: typeof parsed.nextStart === 'number' ? parsed.nextStart : 0,
    total: total,
    pageStep: pageStep,
    mode: mode,
    anchorId:
      mode === 'id' &&
      typeof parsed.anchorId === 'number' &&
      Number.isFinite(parsed.anchorId) &&
      parsed.anchorId >= 0
        ? parsed.anchorId
        : null,
    savedAt: parsed.savedAt,
  };
}

function readPartialUsersState(select) {
  try {
    if (typeof localStorage === 'undefined') return null;
    return parsePartialUsersState(localStorage.getItem(USER_PARTIAL_CACHE_KEY), select);
  } catch (e) {
    return null;
  }
}

function savePartialUsersState(state) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(USER_PARTIAL_CACHE_KEY, JSON.stringify(state));
  } catch (e) {
    if (typeof logAction === 'function')
      logAction('Не удалось сохранить частичный кэш сотрудников', 'error');
  }
}

function clearPartialUsersState() {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(USER_PARTIAL_CACHE_KEY);
  } catch (e) {}
}

// Один REST-вызов с таймаутом (bx24CallWithTimeout, а если его нет — BX24.callMethod)
// и повторами с backoff. callback(res, null) при успехе, callback(null, {message, kind})
// после исчерпания попыток. Каждый ответ обрабатывается ровно один раз (settled),
// поэтому поздний ответ после таймаута не задвоит страницу.
function callBitrixWithRetry(method, params, timeoutMs, maxAttempts, callback) {
  const attemptsLimit = maxAttempts && maxAttempts > 0 ? Math.floor(maxAttempts) : 1;
  let attempt = 0;
  let finished = false;

  function finish(res, failure) {
    if (finished) return;
    finished = true;
    callback(res, failure);
  }

  function failOrRetry(message, kind) {
    if (attempt < attemptsLimit && isRetryableLoadError(kind)) {
      const delayMs = getPageRetryDelayMs(attempt);
      if (typeof logAction === 'function')
        logAction(
          '[bitrix-retry] ' +
            method +
            ' попытка ' +
            attempt +
            ' не удалась (' +
            (kind || 'error') +
            '), повтор через ' +
            delayMs +
            ' мс: ' +
            message,
          'info',
        );
      scheduleAfter(delayMs, tryOnce);
    } else {
      finish(null, { message: message, kind: kind || 'exception' });
    }
  }

  function tryOnce() {
    attempt++;
    let settled = false;
    function handle(res, transportError) {
      if (settled || finished) return;
      settled = true;
      try {
        if (transportError) {
          failOrRetry(
            transportError === 'timeout' ? 'Таймаут запроса ' + method : String(transportError),
            transportError === 'timeout' ? 'timeout' : 'transport',
          );
          return;
        }
        if (!res || typeof res.error !== 'function') {
          failOrRetry('Пустой ответ Bitrix24 (' + method + ')', 'invalid-response');
          return;
        }
        if (res.error()) {
          failOrRetry(getApiErrorMessage(res), 'api');
          return;
        }
        finish(res, null);
      } catch (e) {
        failOrRetry(e && e.message ? e.message : String(e), 'exception');
      }
    }
    try {
      if (typeof bx24CallWithTimeout === 'function') {
        bx24CallWithTimeout(method, params, handle, timeoutMs);
      } else {
        BX24.callMethod(method, params, function (res) {
          handle(res, null);
        });
      }
    } catch (e) {
      if (!settled) {
        settled = true;
        failOrRetry(e && e.message ? e.message : String(e), 'sync');
      }
    }
  }

  tryOnce();
}

function fetchAllBitrixUsers(select, onSuccess, onError, source, onProgress) {
  // Серверный filter.ACTIVE: портал отдаёт только активных — уволенные не
  // занимают страницы и не раздувают список. Текущего пользователя при
  // необходимости добавит init.js (mergeCurrentUserIntoList) на клиенте.
  const effectiveSelect = select || [
    'ID',
    'NAME',
    'LAST_NAME',
    'SECOND_NAME',
    'UF_DEPARTMENT',
    'ACTIVE',
    'EMAIL',
  ];
  const sourceName = source || 'users';
  const startedAt = Date.now();
  onError = onError || function () {};
  onSuccess = onSuccess || function () {};

  // Инкрементальный кэш: прошлый незавершённый запуск продолжается с места обрыва,
  // а не грузится заново. Частичный список никогда не помечается complete.
  const resumed = readPartialUsersState(effectiveSelect);
  // Частичный кэш мог быть записан старой версией без серверного фильтра:
  // неактивных из него в новый справочник не переносим.
  const users = resumed ? resumed.users.filter(isUserAccountActive) : [];
  const loadedIds = new Set();
  users.forEach((u) => {
    if (u && u.ID !== undefined && u.ID !== null) loadedIds.add(String(u.ID));
  });
  const requestedPages = new Set();
  let currentStart = resumed ? resumed.nextStart : 0;
  let lastKnownTotal = resumed ? resumed.total : null;
  let pagesSincePartialSave = 0;
  let stagnantPages = 0;
  let emptyStreak = 0;
  // Шаг детерминированного обхода = фактическая длина первой страницы.
  // При resume длина первой страницы неизвестна — серверный размер 50.
  let pageStep = resumed ? resumed.pageStep || ABSENCE_PAGE_SIZE : null;
  // Обход по ID-фильтру (>ID) — включается, когда портал игнорирует start:
  // страница при новом start возвращает только уже загруженных.
  let walkMode = resumed && resumed.mode === 'id' ? 'id' : 'start';
  let idAnchor = resumed && typeof resumed.anchorId === 'number' ? resumed.anchorId : null;
  let maxIdSoFar = getPageMaxId(users);
  // Ровно один терминальный callback на всю загрузку — на любом пути,
  // включая дедлайн, стагнацию и поздние ответы после таймаута.
  let loadSettled = false;

  lastUserLoadLoading = true;
  lastUserLoadComplete = false;
  lastUserLoadError = '';
  lastUserLoadCount = loadedIds.size;
  lastUserLoadTotal = lastKnownTotal;

  function notifyProgress() {
    lastUserLoadCount = loadedIds.size;
    lastUserLoadTotal = lastKnownTotal;
    if (typeof onProgress !== 'function') return;
    try {
      onProgress({
        loaded: loadedIds.size,
        total: lastKnownTotal,
        loading: true,
        complete: false,
        // Копия: внутренний массив продолжит расти со следующими страницами.
        users: trimUsersToTotal(users, null).slice(),
      });
    } catch (e) {
      if (typeof logAction === 'function')
        logAction(
          '[user.get][' + sourceName + '] progress callback error: ' + (e && e.message),
          'error',
        );
    }
  }

  function savePartialForNextPage(nextStart) {
    pagesSincePartialSave++;
    if (pagesSincePartialSave < USER_PARTIAL_SAVE_EVERY_PAGES) return;
    pagesSincePartialSave = 0;
    savePartialUsersState(
      makePartialUsersState(
        effectiveSelect,
        users.slice(),
        nextStart,
        lastKnownTotal,
        undefined,
        pageStep,
        {
          mode: walkMode,
          anchorId: idAnchor,
        },
      ),
    );
  }

  function finishLoad(total, reason, resumeStart) {
    if (loadSettled) return;
    loadSettled = true;
    lastUserLoadLoading = false;
    const resultUsers = trimUsersToTotal(users, total);
    const effectiveTotal = total === null || total === undefined ? lastKnownTotal : total;
    lastUserLoadCount = resultUsers.length;
    lastUserLoadTotal = effectiveTotal;
    lastUserLoadComplete =
      !reason && (effectiveTotal === null || resultUsers.length >= effectiveTotal);
    lastUserLoadError = reason
      ? reason
      : lastUserLoadComplete
        ? ''
        : 'Bitrix24 вернул ' + resultUsers.length + ' из ' + lastUserLoadTotal + ' сотрудников';
    if (lastUserLoadComplete) {
      clearPartialUsersState();
    } else if (resumeStart && resumeStart > 0 && resultUsers.length > 0) {
      savePartialUsersState(
        makePartialUsersState(
          effectiveSelect,
          resultUsers,
          resumeStart,
          lastUserLoadTotal,
          undefined,
          pageStep,
          { mode: walkMode, anchorId: idAnchor },
        ),
      );
    }
    logUserGet(
      sourceName,
      lastUserLoadComplete ? 'success' : 'incomplete',
      {
        pages: requestedPages.size,
        usersLoaded: resultUsers.length,
        total: lastUserLoadTotal,
        message: lastUserLoadError || null,
        elapsedMs: Date.now() - startedAt,
      },
      lastUserLoadComplete ? 'info' : 'error',
    );
    onSuccess(resultUsers);
  }

  // Терминальная ошибка: если хоть что-то загружено — честный частичный результат
  // через onSuccess (complete=false, текст ошибки), а не потеря данных в onError.
  function failTerminal(message, kind) {
    if (loadSettled) return;
    logUserGet(
      sourceName,
      users.length > 0 ? 'partial-after-error' : 'error',
      {
        kind: kind || 'exception',
        message: message || 'Не удалось загрузить сотрудников',
        page: requestedPages.size,
        start: currentStart,
        usersLoaded: users.length,
        elapsedMs: Date.now() - startedAt,
        timeoutMs: USER_PAGE_TIMEOUT_MS,
      },
      'error',
    );
    if (users.length > 0) {
      finishLoad(
        lastKnownTotal,
        message || 'Не удалось загрузить сотрудников',
        currentStart > 0 ? currentStart : null,
      );
      return;
    }
    loadSettled = true;
    lastUserLoadLoading = false;
    lastUserLoadError = message || 'Не удалось загрузить сотрудников';
    lastUserLoadComplete = false;
    lastUserLoadCount = 0;
    lastUserLoadTotal = lastKnownTotal;
    clearPartialUsersState();
    onError(lastUserLoadError);
  }

  function requestPage(start) {
    if (loadSettled) return;
    currentStart = start;
    if (requestedPages.has(start)) {
      failTerminal('Повторная страница пользователей: start=' + start, 'pagination');
      return;
    }
    if (requestedPages.size >= MAX_USER_PAGES) {
      failTerminal('Превышен лимит страниц пользователей: ' + MAX_USER_PAGES, 'page-limit');
      return;
    }
    if (Date.now() - startedAt > USER_LOAD_DEADLINE_MS) {
      failTerminal(
        'Превышен общий лимит времени загрузки сотрудников: загружено ' +
          formatUserLoadProgress(loadedIds.size, lastKnownTotal),
        'deadline',
      );
      return;
    }
    requestedPages.add(start);
    const params = { filter: { ACTIVE: true }, select: effectiveSelect, start };
    const pageStartedAt = Date.now();
    logUserGet(sourceName, 'request', {
      page: requestedPages.size,
      params,
      timeoutMs: USER_PAGE_TIMEOUT_MS,
      elapsedMs: pageStartedAt - startedAt,
    });

    callBitrixWithRetry(
      'user.get',
      params,
      USER_PAGE_TIMEOUT_MS,
      USER_PAGE_MAX_ATTEMPTS,
      function (res, failure) {
        if (loadSettled) return;
        if (failure) {
          failTerminal(failure.message, failure.kind);
          return;
        }
        try {
          const rawPage = res.data();
          const page = Array.isArray(rawPage) ? rawPage : [];
          const uniqueBeforePage = loadedIds.size;
          page.forEach((u) => {
            if (u && u.ID !== undefined && u.ID !== null) loadedIds.add(String(u.ID));
          });
          // Детерминированный обход по смещениям: next()/more() — только
          // подсказка, не условие остановки. Шаг = фактическая длина первой
          // страницы; идём start+=шаг, пока не набран total уникальных,
          // не получено две пустые страницы подряд или две страницы подряд
          // без новых уникальных (признак «start игнорируется транспортом»).
          const newUniqueCount = loadedIds.size - uniqueBeforePage;
          if (newUniqueCount > 0) stagnantPages = 0;
          else stagnantPages++;
          if (page.length === 0) emptyStreak++;
          else emptyStreak = 0;
          if (page.length > 0 && pageStep === null) pageStep = page.length;
          const pageMaxId = getPageMaxId(page);
          if (pageMaxId !== null && (maxIdSoFar === null || pageMaxId > maxIdSoFar))
            maxIdSoFar = pageMaxId;
          users.push(...page);
          const total = getResponseTotal(res);
          if (total !== null) lastKnownTotal = total;
          const hintNextStart = getNextPageStart(res, start, loadedIds.size, page.length);
          const step = pageStep || ABSENCE_PAGE_SIZE;
          const deterministicNextStart = start + step;
          const reachedTotal =
            lastKnownTotal !== null &&
            loadedIds.size >= lastKnownTotal &&
            (lastKnownTotal > 0 || page.length === 0);
          let more;
          try {
            if (typeof res.more === 'function') more = res.more();
          } catch (e) {}
          const pageId = (u) => (u && u.ID !== undefined && u.ID !== null ? String(u.ID) : null);
          logUserGet(sourceName, 'page', {
            page: requestedPages.size,
            start,
            pageLength: page.length,
            firstId: page.length ? pageId(page[0]) : null,
            lastId: page.length ? pageId(page[page.length - 1]) : null,
            pageMaxId: pageMaxId,
            newUniqueUsers: newUniqueCount,
            usersLoaded: users.length,
            uniqueUsers: loadedIds.size,
            nextStart: hintNextStart,
            deterministicNextStart: deterministicNextStart,
            total: total,
            more: more === undefined ? null : more,
            pageMs: Date.now() - pageStartedAt,
            elapsedMs: Date.now() - startedAt,
          });

          if (reachedTotal) {
            finishLoad(total);
          } else if (emptyStreak >= 2) {
            finishLoad(
              total,
              'Две пустые страницы подряд при детерминированном обходе: загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal),
              deterministicNextStart,
            );
          } else if (page.length > 0 && newUniqueCount === 0 && walkMode === 'start') {
            // Живой сигнал с портала: на разные start приходят одни и те же
            // ID — портал/транспорт игнорирует параметр start. Не долбим
            // смещения дальше: переключаемся на обход фильтром >ID.
            if (maxIdSoFar === null) {
              finishLoad(
                total,
                'Портал не принимает параметр start и не отдаёт числовые ID для ID-обхода: загружено ' +
                  formatUserLoadProgress(loadedIds.size, lastKnownTotal) +
                  '. См. логи [user.get]',
                deterministicNextStart,
              );
            } else {
              walkMode = 'id';
              idAnchor = maxIdSoFar;
              logUserGet(sourceName, 'switch-id-walk', {
                fromStart: start,
                anchorId: idAnchor,
                pageLength: page.length,
                newUniqueUsers: newUniqueCount,
                uniqueUsers: loadedIds.size,
                total: lastKnownTotal,
              });
              notifyProgress();
              yieldToEventLoop(function () {
                requestIdPage();
              });
            }
          } else if (
            page.length > 0 &&
            newUniqueCount === 0 &&
            stagnantPages >= MAX_STAGNANT_PAGES
          ) {
            finishLoad(
              total,
              'Портал не принимает параметр start: разные start возвращают одних и тех же сотрудников, загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal) +
                '. См. логи [user.get]',
              deterministicNextStart,
            );
          } else {
            let effectiveNextStart = deterministicNextStart;
            if (hintNextStart !== null && hintNextStart > effectiveNextStart)
              effectiveNextStart = hintNextStart;
            if (effectiveNextStart <= start || requestedPages.has(effectiveNextStart)) {
              effectiveNextStart = getRescueNextStart(start, page.length);
            }
            if (effectiveNextStart <= start || requestedPages.has(effectiveNextStart)) {
              finishLoad(
                total,
                'Не удалось продвинуть пагинацию пользователей: загружено ' +
                  formatUserLoadProgress(loadedIds.size, lastKnownTotal),
                start,
              );
              return;
            }
            if (effectiveNextStart !== hintNextStart) {
              logUserGet(sourceName, 'det-next', {
                fromStart: start,
                deterministicNextStart: deterministicNextStart,
                hintNextStart: hintNextStart,
                effectiveNextStart: effectiveNextStart,
                pageStep: step,
                pageLength: page.length,
                newUniqueUsers: newUniqueCount,
                uniqueUsers: loadedIds.size,
                total: lastKnownTotal,
              });
            }
            notifyProgress();
            savePartialForNextPage(effectiveNextStart);
            yieldToEventLoop(function () {
              requestPage(effectiveNextStart);
            });
          }
        } catch (e) {
          failTerminal(e && e.message ? e.message : String(e), 'exception');
        }
      },
    );
  }

  // ID-обход: фильтр '>ID' вместо start. total() под фильтром — остаток
  // по фильтру, не общий размер: для trim/complete не используем, критерий
  // конца — пустая или короткая страница либо набран исходный total.
  function requestIdPage() {
    if (loadSettled) return;
    if (requestedPages.size >= MAX_USER_PAGES) {
      failTerminal('Превышен лимит страниц пользователей: ' + MAX_USER_PAGES, 'page-limit');
      return;
    }
    if (Date.now() - startedAt > USER_LOAD_DEADLINE_MS) {
      failTerminal(
        'Превышен общий лимит времени загрузки сотрудников: загружено ' +
          formatUserLoadProgress(loadedIds.size, lastKnownTotal),
        'deadline',
      );
      return;
    }
    const anchorKey = 'id:' + idAnchor;
    if (requestedPages.has(anchorKey)) {
      failTerminal('Повторный ID-якорь: ' + idAnchor, 'pagination');
      return;
    }
    requestedPages.add(anchorKey);
    const params = buildIdWalkParams(effectiveSelect, idAnchor);
    const pageStartedAt = Date.now();
    logUserGet(sourceName, 'id-request', {
      anchor: idAnchor,
      params,
      timeoutMs: USER_PAGE_TIMEOUT_MS,
      elapsedMs: pageStartedAt - startedAt,
    });
    callBitrixWithRetry(
      'user.get',
      params,
      USER_PAGE_TIMEOUT_MS,
      USER_PAGE_MAX_ATTEMPTS,
      function (res, failure) {
        if (loadSettled) return;
        if (failure) {
          failTerminal(failure.message, failure.kind);
          return;
        }
        try {
          const rawPage = res.data();
          const page = Array.isArray(rawPage) ? rawPage : [];
          const uniqueBeforePage = loadedIds.size;
          page.forEach((u) => {
            if (u && u.ID !== undefined && u.ID !== null) loadedIds.add(String(u.ID));
          });
          const newUniqueCount = loadedIds.size - uniqueBeforePage;
          const pageMaxId = getPageMaxId(page);
          const anchorBefore = idAnchor;
          const pageId = (u) => (u && u.ID !== undefined && u.ID !== null ? String(u.ID) : null);
          logUserGet(sourceName, 'id-page', {
            maxIdFrom: anchorBefore,
            maxIdTo: pageMaxId,
            pageLength: page.length,
            firstId: page.length ? pageId(page[0]) : null,
            lastId: page.length ? pageId(page[page.length - 1]) : null,
            newUniqueUsers: newUniqueCount,
            uniqueUsers: loadedIds.size,
            filteredTotal: getResponseTotal(res),
            pageMs: Date.now() - pageStartedAt,
            elapsedMs: Date.now() - startedAt,
          });
          users.push(...page);
          if (page.length === 0) {
            if (lastKnownTotal !== null && loadedIds.size < lastKnownTotal) {
              finishLoad(
                lastKnownTotal,
                'ID-обход завершился пустой страницей, но загружено ' +
                  formatUserLoadProgress(loadedIds.size, lastKnownTotal),
                null,
              );
            } else {
              finishLoad(lastKnownTotal);
            }
            return;
          }
          if (pageMaxId === null || pageMaxId <= anchorBefore) {
            finishLoad(
              lastKnownTotal,
              'Портал игнорирует фильтр по ID (>ID): max ID ответа (' +
                pageMaxId +
                ') не больше якоря (' +
                anchorBefore +
                '), загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal) +
                '. См. логи [user.get]',
              null,
            );
            return;
          }
          idAnchor = pageMaxId;
          if (maxIdSoFar === null || pageMaxId > maxIdSoFar) maxIdSoFar = pageMaxId;
          const reachedDirectoryTotal =
            lastKnownTotal !== null && lastKnownTotal > 0 && loadedIds.size >= lastKnownTotal;
          const step = pageStep || ABSENCE_PAGE_SIZE;
          if (reachedDirectoryTotal || page.length < step) {
            finishLoad(lastKnownTotal);
            return;
          }
          notifyProgress();
          savePartialUsersState(
            makePartialUsersState(
              effectiveSelect,
              users.slice(),
              0,
              lastKnownTotal,
              undefined,
              pageStep,
              { mode: 'id', anchorId: idAnchor },
            ),
          );
          yieldToEventLoop(function () {
            requestIdPage();
          });
        } catch (e) {
          failTerminal(e && e.message ? e.message : String(e), 'exception');
        }
      },
    );
  }

  if (resumed) {
    logUserGet(sourceName, 'resume', {
      usersLoaded: users.length,
      start: currentStart,
      total: lastKnownTotal,
      mode: walkMode,
      anchorId: idAnchor,
    });
    notifyProgress();
  }
  if (walkMode === 'id') requestIdPage();
  else requestPage(currentStart);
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
  // total=0 при непустой странице означает некорректный ответ API: данные важнее.
  if (!(total > 0)) return unique;
  return unique.slice(0, total);
}

function getResponseNext(res, start) {
  if (!res) return null;
  let next;
  try {
    next = typeof res.next === 'function' ? res.next() : res.next;
  } catch (e) {
    next = null;
  }
  let numeric = null;
  if (typeof next === 'number') numeric = next;
  else if (typeof next === 'string' && /^\d+$/.test(next.trim())) numeric = Number(next.trim());
  if (numeric === null || !Number.isFinite(numeric) || numeric <= start) return null;
  return numeric;
}

function getResponseMore(res) {
  if (!res) return false;
  try {
    if (typeof res.more === 'function') return !!res.more();
    return !!res.more;
  } catch (e) {
    return false;
  }
}

// Rescue-сдвиг пагинации: следующий start по фактически полученной длине
// страницы (для пустой страницы — на серверный размер 50).
function getRescueNextStart(start, pageLength) {
  const safeStart = typeof start === 'number' && Number.isFinite(start) && start >= 0 ? start : 0;
  const safeLength =
    typeof pageLength === 'number' && Number.isFinite(pageLength) && pageLength > 0
      ? Math.floor(pageLength)
      : 0;
  return safeStart + (safeLength > 0 ? safeLength : ABSENCE_PAGE_SIZE);
}

function getNextPageStart(res, start, usersLoaded, pageLength) {
  if (!res) return null;
  const total = getResponseTotal(res);
  // usersLoaded должен быть числом УНИКАЛЬНЫХ пользователей: total считает
  // уникальных, а страницы Bitrix24 могут пересекаться.
  if (total !== null && total > 0 && usersLoaded !== undefined && usersLoaded >= total) return null;
  const next = getResponseNext(res, start);
  if (next !== null) return next;
  if (getResponseMore(res)) return getRescueNextStart(start, pageLength);
  // next() присутствует, но битый (тот же/меньший start), more() молчит,
  // а total ещё не набран: пробуем сдвинуться на длину страницы.
  // Если next() просто отсутствует — портал сказал «конец»: уважаем это
  // и завершаемся честным shortfall по total, без лишних запросов.
  let rawNext;
  try {
    rawNext = typeof res.next === 'function' ? res.next() : res.next;
  } catch (e) {
    rawNext = null;
  }
  const brokenNext =
    (typeof rawNext === 'number' && Number.isFinite(rawNext) && rawNext <= start) ||
    (typeof rawNext === 'string' &&
      /^\d+$/.test(rawNext.trim()) &&
      Number(rawNext.trim()) <= start);
  if (brokenNext && total !== null && total > 0 && usersLoaded !== undefined && usersLoaded < total)
    return getRescueNextStart(start, pageLength);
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

function queryBitrix24AbsentUserIds(list, onSuccess, onError, onProgress) {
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

  // Раньше все ID уходили одним im.user.list.get — на большом портале такой
  // запрос не укладывался в таймаут. Теперь последовательно по 50 ID на чанк.
  const chunks = chunkArray(ids, IM_ABSENT_CHUNK_SIZE);
  const absentIds = [];
  let chunkIndex = 0;
  let checkedCount = 0;
  let settled = false;

  function succeed() {
    if (settled) return;
    settled = true;
    onSuccess(absentIds.filter(Boolean));
  }

  function reject(message, kind) {
    if (settled) return;
    settled = true;
    onError(message || 'Не удалось получить Bitrix24 absent', kind || 'exception');
  }

  function notifyChunkProgress() {
    if (typeof onProgress !== 'function') return;
    try {
      onProgress({ phase: 'absent', loaded: checkedCount, total: ids.length });
    } catch (e) {}
  }

  function extractAbsentIds(imUsers) {
    return imUsers.filter(isBitrix24Absent).map((user) => {
      const id =
        user.id !== undefined && user.id !== null
          ? user.id
          : user.ID !== undefined && user.ID !== null
            ? user.ID
            : '';
      return String(id);
    });
  }

  function requestChunk() {
    if (settled) return;
    if (chunkIndex >= chunks.length) {
      succeed();
      return;
    }
    const chunk = chunks[chunkIndex];
    const chunkNumber = chunkIndex + 1;
    chunkIndex++;
    const params = { ID: chunk, RESULT_TYPE: 'array', AVATAR_HR: 'N' };
    if (typeof logAction === 'function')
      logAction(
        '[im.user.list.get] request ' +
          JSON.stringify({
            chunk: chunkNumber,
            chunks: chunks.length,
            usersRequested: chunk.length,
            usersTotal: ids.length,
          }),
      );
    callBitrixWithRetry(
      'im.user.list.get',
      params,
      USER_PAGE_TIMEOUT_MS,
      USER_PAGE_MAX_ATTEMPTS,
      function (res, failure) {
        if (settled) return;
        if (failure) {
          reject(
            failure.message +
              ' (проверено ' +
              checkedCount +
              ' из ' +
              ids.length +
              ' пользователей)',
            failure.kind,
          );
          return;
        }
        try {
          const imUsers = normalizeImUserList(res.data() || []);
          absentIds.push(...extractAbsentIds(imUsers));
          checkedCount += chunk.length;
          if (typeof logAction === 'function')
            logAction(
              '[im.user.list.get] page ' +
                JSON.stringify({
                  chunk: chunkNumber,
                  chunks: chunks.length,
                  usersChecked: checkedCount,
                  absent: absentIds.length,
                }),
            );
          notifyChunkProgress();
          yieldToEventLoop(requestChunk);
        } catch (e) {
          reject(e && e.message ? e.message : String(e), 'exception');
        }
      },
    );
  }

  requestChunk();
}

function runAbsenceCheck(done, onProgress) {
  done = done || function () {};
  // Вторая параллельная проверка только удваивает нагрузку на портал и путает
  // callback-и кнопки: честно завершаем повторный запуск как неуспешный.
  if (absenceCheckInFlight) {
    logAction('Проверка отсутствий уже запущена — повторный запуск отклонён', 'info');
    done(false);
    return;
  }
  absenceCheckInFlight = true;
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
  const loadedIds = new Set();
  const requestedPages = new Set();
  const startedAt = Date.now();
  let currentStart = 0;
  let completed = false;
  let lastKnownTotal = null;
  let stagnantPages = 0;
  let emptyStreak = 0;
  let pageStep = null;
  let walkMode = 'start';
  let idAnchor = null;
  let maxIdSoFar = null;

  function proceedToImCheck() {
    // lastKnownTotal — исходный total из start-страниц; total под ID-фильтром
    // (остаток) для trim не используем. При неизвестном total — только дедуп.
    const resultUsers = trimUsersToTotal(
      users,
      lastKnownTotal !== null ? lastKnownTotal : Number.MAX_SAFE_INTEGER,
    );
    logUserGet('absence', 'pagination-complete', {
      pages: requestedPages.size,
      usersLoaded: resultUsers.length,
      walkMode: walkMode,
      elapsedMs: Date.now() - startedAt,
    });
    notifyUsersProgress();
    queryBitrix24AbsentUserIds(
      resultUsers,
      (bitrix24AbsentIds) => finishCheck(resultUsers, bitrix24AbsentIds),
      fail,
      onProgress,
    );
  }

  function notifyUsersProgress() {
    if (typeof onProgress !== 'function') return;
    try {
      onProgress({ phase: 'users', loaded: loadedIds.size, total: lastKnownTotal });
    } catch (e) {}
  }

  function complete(ok) {
    if (completed) return;
    completed = true;
    absenceCheckInFlight = false;
    try {
      if (typeof done === 'function') done(ok);
    } catch (e) {
      if (typeof logAction === 'function')
        logAction(
          'Ошибка callback проверки отсутствий: ' + (e && e.message ? e.message : String(e)),
          'error',
        );
    }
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
    if (Date.now() - startedAt > USER_LOAD_DEADLINE_MS) {
      fail(
        'Превышен общий лимит времени проверки отсутствий: загружено ' +
          formatUserLoadProgress(loadedIds.size, lastKnownTotal),
        'deadline',
      );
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

    callBitrixWithRetry(
      'user.get',
      params,
      USER_PAGE_TIMEOUT_MS,
      USER_PAGE_MAX_ATTEMPTS,
      function (res, failure) {
        if (failure) {
          fail(failure.message, failure.kind);
          return;
        }
        try {
          const rawPage = res.data();
          const page = Array.isArray(rawPage) ? rawPage : [];
          const uniqueBeforePage = loadedIds.size;
          page.forEach((u) => {
            if (u && u.ID !== undefined && u.ID !== null) loadedIds.add(String(u.ID));
          });
          // Детерминированный обход как в загрузке справочника: шаг первой
          // страницы, next()/more() — только подсказка.
          const newUniqueCount = loadedIds.size - uniqueBeforePage;
          if (newUniqueCount > 0) stagnantPages = 0;
          else stagnantPages++;
          if (page.length === 0) emptyStreak++;
          else emptyStreak = 0;
          if (page.length > 0 && pageStep === null) pageStep = page.length;
          const pageMaxId = getPageMaxId(page);
          if (pageMaxId !== null && (maxIdSoFar === null || pageMaxId > maxIdSoFar))
            maxIdSoFar = pageMaxId;
          users.push(...page);
          let hintNextStart = getNextPageStart(res, start, loadedIds.size, page.length);
          let total = getResponseTotal(res);
          if (total !== null) lastKnownTotal = total;
          const step = pageStep || ABSENCE_PAGE_SIZE;
          const deterministicNextStart = start + step;
          const reachedTotal =
            lastKnownTotal !== null &&
            loadedIds.size >= lastKnownTotal &&
            (lastKnownTotal > 0 || page.length === 0);
          let more;
          try {
            if (typeof res.more === 'function') more = res.more();
          } catch (e) {}
          const pageId = (u) => (u && u.ID !== undefined && u.ID !== null ? String(u.ID) : null);
          logUserGet('absence', 'page', {
            page: requestedPages.size,
            start,
            pageLength: page.length,
            firstId: page.length ? pageId(page[0]) : null,
            lastId: page.length ? pageId(page[page.length - 1]) : null,
            pageMaxId: pageMaxId,
            newUniqueUsers: newUniqueCount,
            usersLoaded: users.length,
            uniqueUsers: loadedIds.size,
            nextStart: hintNextStart,
            deterministicNextStart: deterministicNextStart,
            total: total === undefined ? null : total,
            more: more === undefined ? null : more,
            pageMs: Date.now() - pageStartedAt,
            elapsedMs: Date.now() - startedAt,
          });
          let failReason = null;
          let failKind = null;
          let switchToId = false;
          if (!reachedTotal && hintNextStart !== null) {
            if (emptyStreak >= 2) {
              failReason =
                'Две пустые страницы подряд при детерминированном обходе: загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal);
              failKind = 'empty-page';
            } else if (page.length > 0 && newUniqueCount === 0 && walkMode === 'start') {
              // Портал игнорирует start (живой сигнал: одинаковые ID на
              // разных start) — переключаемся на ID-обход, а не сдаёмся.
              if (maxIdSoFar === null) {
                failReason =
                  'Портал не принимает параметр start и не отдаёт числовые ID для ID-обхода: загружено ' +
                  formatUserLoadProgress(loadedIds.size, lastKnownTotal) +
                  '. См. логи [user.get]';
                failKind = 'stagnation';
              } else {
                switchToId = true;
              }
            } else if (
              page.length > 0 &&
              newUniqueCount === 0 &&
              stagnantPages >= MAX_STAGNANT_PAGES
            ) {
              failReason =
                'Портал не принимает параметр start: разные start возвращают одних и тех же сотрудников, загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal) +
                '. См. логи [user.get]';
              failKind = 'stagnation';
            }
          }
          let nextStart = hintNextStart;
          if (!failReason && switchToId) {
            walkMode = 'id';
            idAnchor = maxIdSoFar;
            logUserGet('absence', 'switch-id-walk', {
              fromStart: start,
              anchorId: idAnchor,
              pageLength: page.length,
              newUniqueUsers: newUniqueCount,
              uniqueUsers: loadedIds.size,
              total: lastKnownTotal,
            });
            notifyUsersProgress();
            yieldToEventLoop(function () {
              requestIdPageAbsence();
            });
          } else if (!failReason && !reachedTotal && hintNextStart !== null) {
            nextStart = deterministicNextStart;
            if (hintNextStart > nextStart) nextStart = hintNextStart;
            if (nextStart <= start || requestedPages.has(nextStart))
              nextStart = getRescueNextStart(start, page.length);
            if (nextStart !== hintNextStart) {
              logUserGet('absence', 'det-next', {
                fromStart: start,
                deterministicNextStart: deterministicNextStart,
                hintNextStart: hintNextStart,
                effectiveNextStart: nextStart,
                pageStep: step,
                pageLength: page.length,
                newUniqueUsers: newUniqueCount,
                uniqueUsers: loadedIds.size,
                total: lastKnownTotal,
              });
            }
            if (nextStart <= start || requestedPages.has(nextStart)) {
              failReason =
                'Не удалось продвинуть пагинацию пользователей: загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal);
              failKind = 'pagination';
            }
          }
          if (failReason) {
            fail(failReason, failKind);
          } else if (switchToId) {
            // requestIdPageAbsence уже запланирован выше
          } else if (reachedTotal || nextStart === null || nextStart === undefined) {
            proceedToImCheck();
          } else if (nextStart <= start) {
            fail('Некорректная пагинация пользователей: start=' + nextStart, 'pagination');
          } else {
            notifyUsersProgress();
            yieldToEventLoop(function () {
              requestPage(nextStart);
            });
          }
        } catch (e) {
          fail(e && e.message ? e.message : String(e), 'exception');
        }
      },
    );
  }

  // ID-обход проверки отсутствий: фильтр '>ID' вместо игнорируемого start.
  // total() под фильтром не используем (остаток), конец — пустая/короткая
  // страница или набран исходный total из start-страниц.
  function requestIdPageAbsence() {
    if (completed) return;
    if (requestedPages.size >= MAX_USER_PAGES) {
      fail('Превышен лимит страниц пользователей: ' + MAX_USER_PAGES, 'page-limit');
      return;
    }
    if (Date.now() - startedAt > USER_LOAD_DEADLINE_MS) {
      fail(
        'Превышен общий лимит времени проверки отсутствий: загружено ' +
          formatUserLoadProgress(loadedIds.size, lastKnownTotal),
        'deadline',
      );
      return;
    }
    const anchorKey = 'id:' + idAnchor;
    if (requestedPages.has(anchorKey)) {
      fail('Повторный ID-якорь: ' + idAnchor, 'pagination');
      return;
    }
    requestedPages.add(anchorKey);
    const params = buildIdWalkParams(select, idAnchor);
    const pageStartedAt = Date.now();
    logUserGet('absence', 'id-request', {
      anchor: idAnchor,
      params,
      timeoutMs: USER_PAGE_TIMEOUT_MS,
      elapsedMs: pageStartedAt - startedAt,
    });
    callBitrixWithRetry(
      'user.get',
      params,
      USER_PAGE_TIMEOUT_MS,
      USER_PAGE_MAX_ATTEMPTS,
      function (res, failure) {
        if (completed) return;
        if (failure) {
          fail(failure.message, failure.kind);
          return;
        }
        try {
          const rawPage = res.data();
          const page = Array.isArray(rawPage) ? rawPage : [];
          const uniqueBeforePage = loadedIds.size;
          page.forEach((u) => {
            if (u && u.ID !== undefined && u.ID !== null) loadedIds.add(String(u.ID));
          });
          const newUniqueCount = loadedIds.size - uniqueBeforePage;
          const pageMaxId = getPageMaxId(page);
          const anchorBefore = idAnchor;
          const pageId = (u) => (u && u.ID !== undefined && u.ID !== null ? String(u.ID) : null);
          logUserGet('absence', 'id-page', {
            maxIdFrom: anchorBefore,
            maxIdTo: pageMaxId,
            pageLength: page.length,
            firstId: page.length ? pageId(page[0]) : null,
            lastId: page.length ? pageId(page[page.length - 1]) : null,
            newUniqueUsers: newUniqueCount,
            uniqueUsers: loadedIds.size,
            filteredTotal: getResponseTotal(res),
            pageMs: Date.now() - pageStartedAt,
            elapsedMs: Date.now() - startedAt,
          });
          users.push(...page);
          if (page.length === 0) {
            proceedToImCheck();
            return;
          }
          if (pageMaxId === null || pageMaxId <= anchorBefore) {
            fail(
              'Портал игнорирует фильтр по ID (>ID): max ID ответа (' +
                pageMaxId +
                ') не больше якоря (' +
                anchorBefore +
                '), загружено ' +
                formatUserLoadProgress(loadedIds.size, lastKnownTotal) +
                '. См. логи [user.get]',
              'stagnation',
            );
            return;
          }
          idAnchor = pageMaxId;
          if (maxIdSoFar === null || pageMaxId > maxIdSoFar) maxIdSoFar = pageMaxId;
          const reachedDirectoryTotal =
            lastKnownTotal !== null && lastKnownTotal > 0 && loadedIds.size >= lastKnownTotal;
          const step = pageStep || ABSENCE_PAGE_SIZE;
          if (reachedDirectoryTotal || page.length < step) {
            proceedToImCheck();
            return;
          }
          notifyUsersProgress();
          yieldToEventLoop(function () {
            requestIdPageAbsence();
          });
        } catch (e) {
          fail(e && e.message ? e.message : String(e), 'exception');
        }
      },
    );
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

function buildUserSearchText(user, deptName) {
  if (!user) return '';
  return [user.LAST_NAME, user.NAME, user.SECOND_NAME, deptName, user.EMAIL, user.ID]
    .filter((part) => part !== undefined && part !== null && part !== '')
    .join(' ');
}

window.isUserUnavailable = isUserUnavailable;
window.isUserAccountActive = isUserAccountActive;
window.getLastUserLoadError = function () {
  return lastUserLoadError;
};
window.getLastUserLoadInfo = function () {
  return {
    loaded: lastUserLoadCount,
    total: lastUserLoadTotal,
    complete: lastUserLoadComplete,
    loading: lastUserLoadLoading,
    error: lastUserLoadError,
  };
};
window.buildUserSearchText = buildUserSearchText;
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
window.isUserLoadStalled = isUserLoadStalled;
window.getPageMaxId = getPageMaxId;
window.buildIdWalkParams = buildIdWalkParams;
window.getRescueNextStart = getRescueNextStart;
window.chunkArray = chunkArray;
window.formatUserLoadProgress = formatUserLoadProgress;
window.getPageRetryDelayMs = getPageRetryDelayMs;
window.isRetryableLoadError = isRetryableLoadError;
window.makePartialUsersState = makePartialUsersState;
window.parsePartialUsersState = parsePartialUsersState;
window.queryBitrix24AbsentUserIds = queryBitrix24AbsentUserIds;
window.refreshUnavailableUsersForce = refreshUnavailableUsersForce;
