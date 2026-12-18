// js/core/init.js — Инициализация приложения

window.addEventListener('error', function (ev) {
  try {
    if (typeof logAction === 'function') {
      logAction(
        'JS ERROR: ' +
          (ev.message || 'unknown') +
          ' @ ' +
          (ev.filename || '') +
          ':' +
          (ev.lineno || ''),
        'error',
      );
    }
  } catch (e) {}
});

window.addEventListener('unhandledrejection', function (ev) {
  try {
    if (typeof logAction === 'function') {
      const reasonMsg = ev.reason && ev.reason.message ? ev.reason.message : ev.reason;
      logAction('UNHANDLED REJECTION: ' + reasonMsg, 'error');
    }
  } catch (e) {}
});

let allUsersComplete = false;

function setLoadingStep(step, total) {
  const container = document.getElementById('app-container');
  if (!container) return;
  const safeTotal = total > 0 ? total : 1;
  const pct = Math.max(0, Math.min(100, Math.round((step / safeTotal) * 100)));
  container.innerHTML = `<div class="loading loading-full"><div style="margin-bottom:12px;">Загрузка данных... ${pct}%</div><div class="progress-bar"><div class="progress-bar-fill" style="width:${pct}%;"></div></div></div>`;
}

function showNoAuthError() {
  const container = document.getElementById('app-container');
  if (!container) return;
  container.innerHTML = `
		<div class="error-box error-center">
			<h3 class="mt-0">Приложение открыто вне контекста Битрикс24</h3>
			<p style="line-height:1.6; margin-bottom: 16px;">
				Вы перешли по прямой ссылке на файл приложения (домен <code>cdn-*.bitrix24.ru</code>).
				В этом режиме нет авторизации портала и доступа к CRM.
			</p>
			<ol style="text-align:left; line-height:1.6; margin: 0 auto 20px; max-width: 400px; padding-left: 20px;">
				<li>Откройте ваш портал Битрикс24.</li>
				<li>Перейдите в раздел <b>CRM</b> или <b>Приложения</b>.</li>
				<li>Запустите приложение <b>«Закупки»</b> из списка установленных.</li>
			</ol>
			<button class="btn btn-primary mt-8" onclick="tryRedirectToPortal()">Перейти в Битрикс24</button>
		</div>`;
  logAction('BX24.init не выполнился — приложение открыто без авторизации портала', 'error');
}

function tryRedirectToPortal() {
  const domain = typeof getPortalDomain === 'function' ? getPortalDomain() : '';
  if (domain && /^https?:\/\//i.test(domain)) {
    window.location.href = domain + '/crm/smartprocess/' + parseInt(ENTITY_TYPE_ID, 10) + '/';
  } else {
    showToast('Не удалось определить адрес портала.', 'error');
  }
}

// ✅ FIX: убран fallback на settings.clientId — защита от подмены/устаревшего ID
function getClientId() {
  try {
    const auth = BX24.getAuth();
    if (auth && (auth.client_id || auth.CLIENT_ID)) {
      return String(auth.client_id || auth.CLIENT_ID).trim();
    }
  } catch (e) {}
  try {
    const params = new URLSearchParams(window.location.search);
    const urlClientId = params.get('client_id') || params.get('CLIENT_ID');
    if (urlClientId) return decodeURIComponent(urlClientId).trim();
  } catch (e) {}
  try {
    if (
      typeof BX24 !== 'undefined' &&
      BX24.placement &&
      typeof BX24.placement.info === 'function'
    ) {
      const info = BX24.placement.info();
      const options = (info && info.options) || {};
      if (options.client_id || options.CLIENT_ID) {
        return String(options.client_id || options.CLIENT_ID).trim();
      }
    }
  } catch (e) {}
  return '';
}

function getCurrentHandlerUrl() {
  return window.location.href.split('?')[0].split('#')[0];
}

function ensureAppPlacement() {
  const current = getCurrentHandlerUrl();
  BX24.callMethod('placement.get', {}, function (res) {
    if (res.error()) {
      logAction('placement.get: ' + getApiErrorMessage(res), 'error');
      return;
    }
    const list = res.data() || [];
    const mine = list.filter((p) => String(p.placement || '').toUpperCase() === 'REST_APP_URI');
    const already = mine.some((p) => p.handler === current);
    if (already) {
      logAction('placement: handler уже актуален (' + current + ')', 'info');
      settings.lastHandlerUrl = current;
      saveSettingsToBoth();
      return;
    }
    BX24.callMethod('placement.unbind', { PLACEMENT: 'REST_APP_URI' }, function (u) {
      if (u.error()) logAction('placement.unbind: ' + getApiErrorMessage(u), 'info');
      bindNewPlacement(current);
    });
  });
}

function bindNewPlacement(current) {
  logAction('placement.bind: привязываю handler ' + current, 'info');
  BX24.callMethod(
    'placement.bind',
    { PLACEMENT: 'REST_APP_URI', HANDLER: current, TITLE: 'Закупки' },
    function (bindRes) {
      if (bindRes.error()) {
        logAction('placement.bind FAILED: ' + getApiErrorMessage(bindRes), 'error');
        return;
      }
      logAction('placement.bind: успешно зарегистрирован', 'success');
      settings.lastHandlerUrl = current;
      saveSettingsToBoth();
    },
  );
}

// ✅ FIX (регрессия аудита): возвращена проверка codeExists(cur).
// Авто-маппинг теперь пропускает ключ, только если:
//   1) значение задано (не пустое)
//   2) И поле реально существует в CRM (fieldDefs)
// Иначе — пересобираем из поиска по названию (например, если поле удалили из CRM
// или в mapping остался устаревший код от прошлой версии).
function autoMapInitFields() {
  const fd = window.fieldDefs || {};
  const mapping = settings.mapping || {};
  let changed = false;
  ['paymentDate', 'deliveryDate', 'deliveryPlace', 'commentHistory'].forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(mapping, key)) {
      mapping[key] = '';
      changed = true;
    }
  });
  const searchTerms = {
    comment: ['комментарий', 'comment'],
    commentHistory: ['история комментариев', 'comment_history', 'commenthistory'],
    detailPrice: ['цена за 1', 'цена за единицу', 'price'],
    detailSupplier: ['поставщик', 'supplier'],
    manager: ['менеджер отдела', 'исполнитель', 'manager'],
    deptHead: ['руководитель отдела', 'dept head', 'head'],
    taskVyborSotr: ['задача по выбору', 'vybor', 'выбор сотрудника'],
    taskSbor: ['задача по сбору', 'sbor', 'сбор данных'],
    taskZagruz: ['задача по загрузке', 'zagruz', 'загрузка счёта'],
    delegateHistory: ['делегирован', 'delegate', 'история делегирований'],
    postponeDate: ['дата отложения', 'отложен'],
    creator: ['кто создал', 'создал запрос', 'автор запроса'],
    paymentDate: ['дата оплаты'],
    deliveryDate: ['дата доставки', 'срок доставки'],
    deliveryPlace: ['адрес доставки', 'место доставки'],
  };

  const codeExists = (code) =>
    code && Object.keys(fd).some((k) => k.toLowerCase() === String(code).toLowerCase());

  for (const key in searchTerms) {
    const cur = mapping[key];
    // ✅ FIX: пропускаем авто-маппинг, только если значение задано И поле существует
    if (cur && String(cur).trim() !== '' && codeExists(cur)) continue;
    for (const fieldCode in fd) {
      const title = String((fd[fieldCode] && fd[fieldCode].title) || '').toLowerCase();
      let hit = false;
      for (const term of searchTerms[key]) {
        if (title.includes(term.toLowerCase())) {
          hit = true;
          break;
        }
      }
      if (hit) {
        mapping[key] = fieldCode;
        changed = true;
        logAction(`Авто-маппинг: ${key} → ${fieldCode} (${fd[fieldCode].title})`, 'info');
        break;
      }
    }
  }

  if (changed) {
    settings.mapping = mapping;
    saveSettingsToBoth();
  }
  return changed;
}

const SETTINGS_ID_FIELDS = ['chatId', 'botId', 'clientId'];

function isEmptySettingValue(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

// Восстанавливает пустые ID-поля из локального backup. Непустые значения не трогает.
function restoreEmptySettingsFields(target, backup) {
  if (!target || !backup || typeof backup !== 'object') return target;
  SETTINGS_ID_FIELDS.forEach(function (field) {
    if (isEmptySettingValue(target[field]) && !isEmptySettingValue(backup[field])) {
      target[field] = backup[field];
    }
  });
  return target;
}

function parseSafeSettingsJson(raw) {
  const parsed = JSON.parse(String(raw || ''), function (key, value) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
    return value;
  });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return parsed;
}

function sanitizeLoadedWorkerUrl(raw) {
  if (
    typeof window !== 'undefined' &&
    window.AdminSettingsAdvanced &&
    typeof window.AdminSettingsAdvanced.sanitizeWorkerUrl === 'function'
  ) {
    return window.AdminSettingsAdvanced.sanitizeWorkerUrl(raw);
  }
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch (e) {
    return '';
  }
}

function loadSettingsWithFallback() {
  return new Promise(function (resolve) {
    BX24.callMethod('app.option.get', {}, function (res) {
      let loaded = false;
      if (res && !res.error() && res.data() && res.data().settings) {
        try {
          const parsedSettings = parseSafeSettingsJson(res.data().settings);
          settings = { ...settings, ...parsedSettings };
          if (Object.prototype.hasOwnProperty.call(settings, 'workerUrl')) {
            settings.workerUrl = sanitizeLoadedWorkerUrl(settings.workerUrl);
          }
          // Пустые chatId/botId/clientId в общем источнике не должны затирать локальные ID.
          try {
            const backupRaw = localStorage.getItem('purchase_settings_backup');
            if (backupRaw) restoreEmptySettingsFields(settings, parseSafeSettingsJson(backupRaw));
          } catch (e) {}
          delete settings.clientSecret;
          loaded = true;
          logAction('Настройки загружены из app.option', 'success');
        } catch (e) {
          logAction('Ошибка парсинга app.option: ' + e.message, 'error');
        }
      }
      if (!loaded) {
        try {
          const backup = localStorage.getItem('purchase_settings_backup');
          if (backup) {
            const parsedSettings = parseSafeSettingsJson(backup);
            settings = { ...settings, ...parsedSettings };
            if (Object.prototype.hasOwnProperty.call(settings, 'workerUrl')) {
              settings.workerUrl = sanitizeLoadedWorkerUrl(settings.workerUrl);
            }
            delete settings.clientSecret;
            logAction('Настройки восстановлены из localStorage', 'info');
            if (typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin === true) {
              BX24.callMethod(
                'app.option.set',
                { options: { settings: JSON.stringify(settings) } },
                function () {},
              );
            }
          } else {
            logAction('Настройки не найдены — используются значения по умолчанию', 'info');
          }
        } catch (e) {
          logAction('Ошибка чтения backup: ' + e.message, 'error');
        }
      }
      if (typeof applyRuntimeSettings === 'function') {
        try {
          applyRuntimeSettings(true);
        } catch (e) {}
      }
      resolve();
    });
  });
}

// ✅ ВНИМАНИЕ: идентичная копия этой функции есть в src/js/api/bot.js.
// Обе — function-декларации (hoisted). Т.к. init.js собирается позже bot.js,
// побеждает эта версия. Логика одинаковая, поэтому безопасно. При рефакторинге
// стоит оставить одну (в этом модуле).
let sharedSettingsWriteUnavailableLogged = false;

function saveSettingsToBoth() {
  const json = JSON.stringify(settings);
  try {
    localStorage.setItem('purchase_settings_backup', json);
  } catch (e) {
    logAction('Ошибка сохранения backup в localStorage', 'error');
  }
  // У не-администратора app.option.set даёт ACCESS_DENIED — пишем только локально.
  if (typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin === false) {
    if (!sharedSettingsWriteUnavailableLogged) {
      sharedSettingsWriteUnavailableLogged = true;
      logAction(
        'Общая запись настроек (app.option) недоступна для не-администратора — сохранено только в localStorage',
        'info',
      );
    }
    return;
  }
  try {
    BX24.callMethod('app.option.set', { options: { settings: json } }, function (res) {
      if (res && res.error())
        logAction('Ошибка сохранения в app.option: ' + getApiErrorMessage(res), 'error');
      else logAction('Настройки сохранены в app.option + localStorage', 'success');
    });
  } catch (e) {
    logAction('Ошибка app.option.set: ' + (e && e.message ? e.message : String(e)), 'error');
    throw e;
  }
}

function syncClientIdAndBuild() {
  const liveId = getClientId();
  const savedId = (settings.clientId || '').trim();
  if (liveId && liveId !== savedId) {
    logAction('client_id обновлён: ' + (savedId || '—') + ' → ' + liveId, 'info');
    settings.clientId = liveId;
  } else if (!liveId) {
    logAction(
      '⚠ client_id недоступен. Впишите его вручную: ⚙ Настройки → "Client ID приложения".',
      'error',
    );
  }
  const savedBuild = (settings.lastBuildId || '').trim();
  if ((savedBuild && savedBuild !== APP_BUILD_ID) || !savedBuild) {
    // Смена сборки НЕ сбрасывает кэш бота: clearBotCache — только явное ручное действие,
    // иначе при каждом обновлении архива пересоздаются личные чаты.
    logAction(
      'Обнаружено обновление архива (' +
        (savedBuild || 'первый запуск') +
        ' → ' +
        APP_BUILD_ID +
        '). Кэш бота не сбрасывается.',
      'info',
    );
    settings.lastBuildId = APP_BUILD_ID;
    saveSettingsToBoth();
  } else if (liveId && liveId !== savedId) {
    saveSettingsToBoth();
  }
}

function readLocalStorageSafe(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function init() {
  logAction('Инициализация приложения... build=' + APP_BUILD_ID, 'info');
  setLoadingStep(0, 5);

  if (typeof BX24 === 'undefined' || !BX24 || typeof BX24.init !== 'function') {
    logAction('ОШИБКА: BX24 API не загружен.', 'error');
    const container = document.getElementById('app-container');
    if (container) {
      container.innerHTML =
        '<div class="error-box">Нет подключения к порталу Битрикс24. Откройте приложение внутри портала.</div>';
    }
    return;
  }

  let inited = false;
  const initTimeout = setTimeout(function () {
    if (inited) return;
    showNoAuthError();
  }, 8000);

  BX24.init(() => {
    inited = true;
    clearTimeout(initTimeout);
    b24Ready = true;

    try {
      const d = BX24.getDomain();
      if (d && d.indexOf('cdn-') === -1) window.__portalDomain = 'https://' + d;
    } catch (e) {}

    setLoadingStep(1, 5);

    BX24.callBatch({ user: ['user.current', {}], isAdmin: ['user.admin', {}] }, (res) => {
      if (res.user && !res.user.error()) {
        currentUser = res.user.data();
        userNames[currentUser.ID] = `${currentUser.NAME} ${currentUser.LAST_NAME}`;
      } else {
        logAction('Ошибка получения пользователя', 'error');
        return;
      }

      if (res.isAdmin && !res.isAdmin.error()) {
        actualRoles.isAdmin = res.isAdmin.data() === true;
        if (actualRoles.isAdmin) {
          const adminControls = document.getElementById('admin-controls');
          if (adminControls) adminControls.style.display = 'flex';

          // Остальной код оставляем как есть:
          const btnSettings = document.getElementById('btn-settings');
          const roleViewerContainer = document.getElementById('role-viewer-container');
          const testModeContainer = document.getElementById('test-mode-container');
          const scenarioContainer = document.getElementById('scenario-container');
          const scenarioSelect = document.getElementById('scenario-select');
          if (btnSettings) btnSettings.style.display = 'flex';
          if (roleViewerContainer) roleViewerContainer.style.display = 'flex';
          if (testModeContainer) testModeContainer.style.display = 'flex';
          if (scenarioContainer) {
            scenarioContainer.style.display = 'flex';
            if (scenarioSelect) scenarioSelect.value = currentScenario;
          }
        }
      }

      loadSettingsWithFallback().then(function () {
        let mappingMigrated = false;
        if (!settings.mapping) {
          settings.mapping = { ...DEFAULT_MAPPING };
          mappingMigrated = true;
        } else {
          if (settings.mapping.shortDesc === 'ufCrm17_1792761268') {
            settings.mapping.shortDesc = DEFAULT_MAPPING.shortDesc;
            mappingMigrated = true;
          }
          if (settings.mapping.detailPrice === 'ufCrm17_price_ed') {
            settings.mapping.detailPrice = DEFAULT_MAPPING.detailPrice;
            mappingMigrated = true;
          }
          [
            'manager',
            'deptHead',
            'approver',
            'taskVyborSotr',
            'taskSbor',
            'taskZagruz',
            'delegateHistory',
            'approvedAmount',
            'approvedInvoice',
          ].forEach((k) => {
            if (!settings.mapping[k]) {
              settings.mapping[k] = DEFAULT_MAPPING[k];
              mappingMigrated = true;
            }
          });
        }
        if (mappingMigrated) {
          logAction('Миграция маппинга выполнена', 'info');
          saveSettingsToBoth();
        }

        isTestMode = actualRoles.isAdmin
          ? readLocalStorageSafe('purchase_test_mode') === 'true'
          : false;
        const testToggle = document.getElementById('test-mode-toggle');
        if (testToggle) testToggle.checked = isTestMode;
        currentScenario = actualRoles.isAdmin
          ? readLocalStorageSafe('purchase_scenario') || 'none'
          : 'none';
        ENTITY_TYPE_ID = settings.entityTypeId || 1072;
        currentCategoryId = settings.categoryId || 65;
        systemUserId = settings.systemUserId || 175;

        setLoadingStep(2, 5);

        syncClientIdAndBuild();
        try {
          if (actualRoles.isAdmin) ensureAppPlacement();
        } catch (e) {}

        const CACHE_TTL = 5 * 60 * 1000;
        const cachedMeta = readLocalStorageSafe(CACHE_KEY);
        let useCache = false;

        if (cachedMeta) {
          try {
            const parsed = JSON.parse(cachedMeta);
            if (
              typeof ZakupkiPureUtils !== 'undefined' &&
              !ZakupkiPureUtils.validateMetadataCache(parsed)
            ) {
              throw new Error('Неверная структура кэша метаданных');
            }
            if (
              parsed.timestamp &&
              Date.now() - parsed.timestamp < CACHE_TTL &&
              parsed.usersComplete === true
            ) {
              useCache = true;
              allUsersComplete = true;
              fieldDefs = parsed.fieldDefs || {};
              spStages = parsed.spStages || {};
              spStagesSorted = parsed.spStagesSorted || [];
              departments = parsed.departments || [];
              allUsers = parsed.allUsers || [];
              window.allUsersDirectory = Array.isArray(parsed.allUsersDirectory)
                ? parsed.allUsersDirectory
                : allUsers;
              // Старый кэш мог содержать полный справочник с неактивными
              // сотрудниками: сервер теперь отдаёт только активных, и в UI
              // неактивные из кэша снова не попадают.
              if (typeof window.isUserAccountActive === 'function') {
                allUsers = allUsers.filter((u) => window.isUserAccountActive(u));
                window.allUsersDirectory = window.allUsersDirectory.filter((u) =>
                  window.isUserAccountActive(u),
                );
              }
              userNames = { ...userNames, ...(parsed.userNames || {}) };
              userDepts = { ...userDepts, ...(parsed.userDepts || {}) };
              logAction(
                `Использован свежий кэш метаданных (${Math.round((Date.now() - parsed.timestamp) / 1000)} сек назад)`,
                'info',
              );
            }
          } catch (e) {
            console.warn('Ошибка чтения кэша', e);
          }
        }

        function ensureCurrentUserInAllUsers() {
          if (typeof window.mergeCurrentUserIntoList === 'function') {
            allUsers = window.mergeCurrentUserIntoList(allUsers, currentUser);
            window.allUsersDirectory = window.mergeCurrentUserIntoList(
              window.allUsersDirectory,
              currentUser,
            );
          } else if (
            currentUser &&
            !allUsers.some((u) => String(u && u.ID) === String(currentUser.ID))
          ) {
            allUsers = (allUsers || []).concat([currentUser]);
          }
          if (currentUser && currentUser.ID && !userNames[currentUser.ID]) {
            userNames[currentUser.ID] =
              `${currentUser.NAME || ''} ${currentUser.LAST_NAME || ''}`.trim();
          }
        }

        function applyUsersDirectory(users) {
          const list = Array.isArray(users) ? users : [];
          // Справочник — только активные (серверный фильтр + страховка на
          // клиенте). Текущего пользователя при необходимости после этого
          // добавляет ensureCurrentUserInAllUsers.
          const activeList =
            typeof window.isUserAccountActive === 'function'
              ? list.filter((u) => window.isUserAccountActive(u))
              : list.slice();
          window.allUsersDirectory = activeList;
          allUsers = activeList.slice();
        }

        function sortUsersByName(list) {
          list.sort((a, b) => {
            const lastName = String(a.LAST_NAME || '').localeCompare(
              String(b.LAST_NAME || ''),
              'ru',
            );
            if (lastName) return lastName;
            return String(a.NAME || '').localeCompare(String(b.NAME || ''), 'ru');
          });
          return list;
        }

        function isUserListComplete() {
          return typeof window.getLastUserLoadInfo === 'function'
            ? window.getLastUserLoadInfo().complete !== false
            : true;
        }

        function indexUserDirectory(users) {
          (users || []).forEach((u) => {
            if (!u || u.ID === undefined || u.ID === null) return;
            userNames[u.ID] = `${u.NAME || ''} ${u.LAST_NAME || ''}`.trim();
            if (u.UF_DEPARTMENT && Array.isArray(u.UF_DEPARTMENT) && u.UF_DEPARTMENT.length > 0) {
              const deptNames = u.UF_DEPARTMENT.map((dId) => {
                const dept = departments.find((d) => String(d.ID) === String(dId));
                return dept ? dept.NAME : '';
              }).filter((n) => n);
              if (deptNames.length > 0) userDepts[u.ID] = deptNames.join(', ');
            }
          });
          if (currentUser && !userDepts[currentUser.ID] && currentUser.UF_DEPARTMENT) {
            const dIds = Array.isArray(currentUser.UF_DEPARTMENT)
              ? currentUser.UF_DEPARTMENT
              : [currentUser.UF_DEPARTMENT];
            const deptNames = dIds
              .map((dId) => {
                const dept = departments.find((d) => String(d.ID) === String(dId));
                return dept ? dept.NAME : '';
              })
              .filter((n) => n);
            if (deptNames.length > 0) userDepts[currentUser.ID] = deptNames.join(', ');
          }
        }

        let appDataLoadStarted = false;

        function setLoadingLineText(text) {
          const container = document.getElementById('app-container');
          const line = container ? container.querySelector('.loading div') : null;
          if (line) line.textContent = text;
        }

        function startAppDataLoadOnce() {
          if (appDataLoadStarted) return;
          appDataLoadStarted = true;
          setLoadingStep(5, 5);
          loadAllData();
        }

        // Ожидание проверки отсутствий жёстко ограничено сверху: экран нельзя
        // держать на загрузке дольше этого срока ни при каком раскладе —
        // приложение открывается, а проверка догоняет результат в фоне.
        function loadDataAfterAbsenceCheck() {
          const absenceWaitTimer = setTimeout(function () {
            logAction(
              'Проверка отсутствий не завершилась вовремя — открываем приложение без неё',
              'error',
            );
            startAppDataLoadOnce();
          }, 60000);
          refreshUnavailableUsers(
            function () {
              clearTimeout(absenceWaitTimer);
              if (typeof window.renderUnavailableUsers === 'function')
                window.renderUnavailableUsers();
              startAppDataLoadOnce();
            },
            function (progress) {
              if (!progress || appDataLoadStarted) return;
              const counts =
                typeof window.formatUserLoadProgress === 'function'
                  ? window.formatUserLoadProgress(progress.loaded, progress.total)
                  : String(progress.loaded);
              setLoadingLineText(
                (progress.phase === 'absent' ? 'Проверка absent… ' : 'Проверка отсутствий… ') +
                  counts,
              );
            },
          );
        }

        function refreshUsersListInBackground() {
          if (typeof window.fetchAllBitrixUsers !== 'function') return;
          let lastProgressRenderAt = 0;
          window.fetchAllBitrixUsers(
            ['ID', 'NAME', 'LAST_NAME', 'SECOND_NAME', 'UF_DEPARTMENT', 'ACTIVE', 'EMAIL'],
            (users) => {
              applyUsersDirectory(sortUsersByName(Array.isArray(users) ? users : []));
              allUsersComplete = isUserListComplete();
              ensureCurrentUserInAllUsers();
              indexUserDirectory(window.allUsersDirectory);
              saveToCacheWithTimestamp();
              if (typeof window.renderUnavailableUsers === 'function')
                window.renderUnavailableUsers();
              logAction(`Фоновое обновление пользователей: ${allUsers.length}`, 'info');
            },
            (error) => {
              allUsersComplete = false;
              ensureCurrentUserInAllUsers();
              if (typeof window.renderUnavailableUsers === 'function')
                window.renderUnavailableUsers();
              logAction('Фоновое обновление пользователей не удалось: ' + error, 'error');
            },
            'metadata-bg',
            (progress) => {
              // Страницы применяются по ходу загрузки: открытая админка видит
              // сотрудников сразу, а не после последней страницы. Полный
              // re-render списка — не чаще раза в 1,5 с, чтобы не морозить UI.
              if (!progress || !Array.isArray(progress.users)) return;
              applyUsersDirectory(progress.users);
              allUsersComplete = false;
              ensureCurrentUserInAllUsers();
              const now = Date.now();
              if (now - lastProgressRenderAt >= 1500) {
                lastProgressRenderAt = now;
                indexUserDirectory(window.allUsersDirectory);
                if (typeof window.renderUnavailableUsers === 'function')
                  window.renderUnavailableUsers();
              }
            },
          );
        }

        if (useCache) {
          applyActualFieldsFromMapping();
          if (autoMapInitFields()) {
            applyActualFieldsFromMapping();
            saveToCacheWithTimestamp();
          }
          checkUserRoles();
          ensureCurrentUserInAllUsers();
          refreshUsersListInBackground();
          if (typeof window.syncCatalogFromCrm === 'function') {
            window.syncCatalogFromCrm({ notify: false }).catch(function () {});
          }
          loadDataAfterAbsenceCheck();
          return;
        }

        logAction('Загрузка свежих полей и справочников...', 'info');
        setLoadingStep(3, 5);

        BX24.callBatch(
          {
            uCurrent: ['user.get', { ID: currentUser.ID }],
            fields: ['crm.item.fields', { entityTypeId: ENTITY_TYPE_ID }],
            statuses: ['crm.status.list', {}],
            depts: ['department.get', {}],
          },
          (metaRes) => {
            setLoadingStep(4, 5);

            if (
              metaRes.uCurrent &&
              !metaRes.uCurrent.error() &&
              metaRes.uCurrent.data().length > 0
            ) {
              currentUser.UF_DEPARTMENT = metaRes.uCurrent.data()[0].UF_DEPARTMENT;
            }

            if (metaRes.fields && !metaRes.fields.error()) {
              fieldDefs = metaRes.fields.data().fields;
              applyActualFieldsFromMapping();
              autoMapInitFields();
              applyActualFieldsFromMapping();
              logAction('Поля успешно обновлены', 'success');
            }

            if (metaRes.statuses && !metaRes.statuses.error()) {
              spStages = {};
              spStagesSorted = [];
              const prefix = `DT${ENTITY_TYPE_ID}_${currentCategoryId}:`;
              metaRes.statuses.data().forEach((s) => {
                if (s.STATUS_ID && s.STATUS_ID.startsWith(prefix)) {
                  spStages[s.STATUS_ID] = { name: s.NAME, color: s.COLOR };
                  spStagesSorted.push({
                    id: s.STATUS_ID,
                    name: s.NAME,
                    sort: parseInt(s.SORT, 10) || 0,
                  });
                }
              });
              spStagesSorted.sort((a, b) => a.sort - b.sort);
            }

            if (metaRes.depts && !metaRes.depts.error()) {
              departments = metaRes.depts.data() || [];
              departments.sort((a, b) => a.NAME.localeCompare(b.NAME));
            }

            let metadataFinished = false;
            let usersLoadWatchdog = null;

            function finishMetadata() {
              if (metadataFinished) return;
              metadataFinished = true;
              if (usersLoadWatchdog) clearInterval(usersLoadWatchdog);
              saveToCacheWithTimestamp();
              checkUserRoles();
              if (typeof window.syncCatalogFromCrm === 'function') {
                window.syncCatalogFromCrm({ notify: false }).catch(function () {});
              }
              if (typeof window.renderUnavailableUsers === 'function')
                window.renderUnavailableUsers();
              loadDataAfterAbsenceCheck();
            }

            // Жёсткий верхний предел блокирующей загрузки справочника:
            // если страницы перестали давать прогресс (зависшая страница,
            // пересекающиеся окна портала) или загрузка идёт дольше
            // абсолютного лимита — приложение открывается с тем, что уже
            // загружено, а не висит на экране загрузки навсегда.
            const usersLoadStartedAt = Date.now();
            let usersLoadLastProgressAt = usersLoadStartedAt;
            usersLoadWatchdog = setInterval(function () {
              if (metadataFinished) {
                clearInterval(usersLoadWatchdog);
                return;
              }
              const stalled =
                typeof window.isUserLoadStalled === 'function'
                  ? window.isUserLoadStalled(
                      usersLoadStartedAt,
                      usersLoadLastProgressAt,
                      Date.now(),
                    )
                  : Date.now() - usersLoadStartedAt > 180000;
              if (!stalled) return;
              clearInterval(usersLoadWatchdog);
              logAction(
                'Загрузка сотрудников не завершается вовремя — открываем приложение с загруженным списком: ' +
                  (window.allUsersDirectory || []).length,
                'error',
              );
              finishMetadata();
            }, 5000);

            window.fetchAllBitrixUsers(
              ['ID', 'NAME', 'LAST_NAME', 'SECOND_NAME', 'UF_DEPARTMENT', 'ACTIVE', 'EMAIL'],
              (users) => {
                applyUsersDirectory(sortUsersByName(Array.isArray(users) ? users : []));
                allUsersComplete = isUserListComplete();
                ensureCurrentUserInAllUsers();
                indexUserDirectory(window.allUsersDirectory);
                logAction(
                  `Загружено пользователей: ${allUsers.length} активных из ${window.allUsersDirectory.length}` +
                    (allUsersComplete
                      ? ' (все страницы)'
                      : ' (НЕПОЛНЫЙ список: ' +
                        (typeof window.getLastUserLoadError === 'function'
                          ? window.getLastUserLoadError()
                          : '') +
                        ')'),
                  allUsersComplete ? 'info' : 'error',
                );
                if (metadataFinished) {
                  // Watchdog уже открыл приложение: поздно пришедший результат
                  // всё равно применяем и сохраняем, но старт не повторяем.
                  saveToCacheWithTimestamp();
                  if (typeof window.renderUnavailableUsers === 'function')
                    window.renderUnavailableUsers();
                  return;
                }
                finishMetadata();
              },
              (error) => {
                allUsersComplete = false;
                ensureCurrentUserInAllUsers();
                indexUserDirectory(window.allUsersDirectory);
                logAction('Ошибка загрузки сотрудников: ' + error, 'error');
                finishMetadata();
              },
              'metadata',
              (progress) => {
                usersLoadLastProgressAt = Date.now();
                if (!progress || !Array.isArray(progress.users)) return;
                applyUsersDirectory(progress.users);
                allUsersComplete = false;
                ensureCurrentUserInAllUsers();
                const counts =
                  typeof window.formatUserLoadProgress === 'function'
                    ? window.formatUserLoadProgress(progress.loaded, progress.total)
                    : String(progress.loaded);
                setLoadingLineText('Загрузка сотрудников… ' + counts);
              },
            );
          },
        );
      });
    });
  });
}

function applyActualFieldsFromMapping() {
  actualFields = {};
  settings.mapping = settings.mapping || {};
  for (const key of [
    'needOtherSuppliers',
    'supplierComparison',
    'contractConcluded',
    'commentHistory',
  ]) {
    if (!Object.prototype.hasOwnProperty.call(settings.mapping, key)) settings.mapping[key] = '';
  }
  for (const key of Object.keys(settings.mapping)) {
    const fieldCode = settings.mapping[key];
    const foundKey = Object.keys(fieldDefs).find(
      (k) => k.toLowerCase() === String(fieldCode).toLowerCase(),
    );
    actualFields[key] = foundKey || fieldCode;
  }

  function findByTitle(needles) {
    return Object.keys(fieldDefs).find((code) => {
      const t = String((fieldDefs[code] && fieldDefs[code].title) || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      return needles.some((n) => t.includes(n));
    });
  }

  const codeExists = (code) =>
    code && Object.keys(fieldDefs).some((k) => k.toLowerCase() === String(code).toLowerCase());

  if (!codeExists(actualFields.dept)) {
    const f = findByTitle(['ответственный отдел']);
    if (f) actualFields.dept = f;
  }
  if (!codeExists(actualFields.combinedDir)) {
    const f = findByTitle(['раздел+направление', 'раздел + направление']);
    if (f) actualFields.combinedDir = f;
  }
  if (!codeExists(actualFields.postponeDate)) {
    const f = findByTitle(['дата отложения', 'отложен']);
    if (f) actualFields.postponeDate = f;
  }
  if (!codeExists(actualFields.paymentDate)) {
    const f = findByTitle(['дата оплаты']);
    if (f) actualFields.paymentDate = f;
  }
  if (!codeExists(actualFields.deliveryDate)) {
    const f = findByTitle(['дата доставки', 'срок доставки']);
    if (f) actualFields.deliveryDate = f;
  }
  if (!codeExists(actualFields.deliveryPlace)) {
    const f = findByTitle(['адрес доставки', 'место доставки']);
    if (f) actualFields.deliveryPlace = f;
  }
  if (!codeExists(actualFields.creator)) {
    const f = findByTitle(['кто создал', 'создал запрос', 'автор запроса']);
    if (f) actualFields.creator = f;
  }
  if (!codeExists(actualFields.detailSupplier)) {
    const f = findByTitle(['поставщик', 'supplier']);
    if (f) actualFields.detailSupplier = f;
  }
}

function saveToCacheWithTimestamp() {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        fieldDefs,
        spStages,
        spStagesSorted,
        departments,
        allUsers,
        allUsersDirectory: window.allUsersDirectory || allUsers,
        usersComplete: allUsersComplete,
        userNames,
        userDepts,
      }),
    );
  } catch (e) {
    console.warn('Ошибка сохранения кэша', e);
  }
}

window.onload = init;

/* ── User menu (профиль + админ-контролы) ── */
function toggleUserMenu(e) {
  if (e) e.stopPropagation();
  const dd = document.getElementById('user-menu-dropdown');
  const trigger = document.getElementById('user-menu-trigger');
  if (!dd || !trigger) return;
  const open = dd.hasAttribute('hidden');
  if (open) {
    dd.removeAttribute('hidden');
    trigger.setAttribute('aria-expanded', 'true');
  } else {
    dd.setAttribute('hidden', '');
    trigger.setAttribute('aria-expanded', 'false');
  }
}

function closeUserMenu() {
  const dd = document.getElementById('user-menu-dropdown');
  const trigger = document.getElementById('user-menu-trigger');
  if (dd) dd.setAttribute('hidden', '');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

document.addEventListener('click', function (e) {
  const menu = document.getElementById('user-menu');
  if (!menu) return;
  if (!menu.contains(e.target)) closeUserMenu();
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeUserMenu();
});

window.restoreEmptySettingsFields = restoreEmptySettingsFields;
window.toggleUserMenu = toggleUserMenu;
window.closeUserMenu = closeUserMenu;
window.applyActualFieldsFromMapping = applyActualFieldsFromMapping;
