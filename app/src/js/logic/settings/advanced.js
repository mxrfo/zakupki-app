// js/logic/settings/advanced.js — Настройки процесса, уведомлений, Worker, диагностика и экспорт/импорт

(function (global) {
  'use strict';

  const GROUP_EVENT_LABELS = {
    assigned: 'Передано в обработку (назначен исполнитель)',
    sent_to_approval: 'Отправлено на согласование',
    approved: 'Условия согласованы',
    rejected: 'Закупка отклонена',
    rework: 'Отправлено на доработку',
    invoice_received: 'Счёт получен',
    invoice_paid: 'Счёт оплачен',
    delivery_scheduled: 'Доставка назначена',
    delivery_updated: 'Параметры доставки изменены',
    delivery_delayed: 'Задержка доставки',
    delivery_cancelled: 'Доставка отменена',
    delivery_arrived: 'Доставка прибыла',
    completed: 'Закупка завершена',
  };

  function sanitizeWorkerUrl(raw) {
    const trimmed = String(raw || '')
      .trim()
      .replace(/\/+$/, '');
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return '';
      if (parsed.username || parsed.password) return '';
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    } catch {
      return '';
    }
  }

  function sanitizePlainMap(raw, valueTransform) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((key) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
      out[key] = valueTransform ? valueTransform(raw[key]) : raw[key];
    });
    return out;
  }

  function clampInt(raw, fallback, min, max) {
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function buildSettingsExportJson(srcSettings) {
    const s = srcSettings || (typeof settings !== 'undefined' ? settings : {});
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      buildId: typeof APP_BUILD_ID !== 'undefined' ? String(APP_BUILD_ID) : '',
      settings: s,
    };
    return JSON.stringify(payload, null, 2);
  }

  function parseSettingsImportJson(rawText) {
    if (!rawText || typeof rawText !== 'string') {
      return { ok: false, error: 'Файл настроек пуст' };
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return { ok: false, error: 'Некорректный JSON-файл' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Неверная структура файла настроек' };
    }
    const incoming =
      parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)
        ? parsed.settings
        : parsed;

    const clean = {};
    const copyKeys = [
      'entityTypeId',
      'categoryId',
      'systemUserId',
      'clientId',
      'chatId',
      'botId',
      'botHandler',
      'absenceField',
      'absenceValues',
      'deptHeads',
      'deptManagers',
      'deptShortNames',
      'visibleDepts',
      'econDepts',
      'listDependencies',
      'allowManagersCatalogCreate',
      'mapping',
      'deadlineRedDays',
      'deadlineYellowDays',
      'deadlineWarningColor',
      'deadlineCriticalColor',
      'deadlineBadgeShowIcon',
      'deadlineBadgeShowDate',
      'deadlineBadgeTintDate',
      'deadlineBadgeHideWarning',
      'deadlineBadgeStyle',
      'deadlineTagToday',
      'deadlineTagTomorrow',
      'deadlineTagDays',
      'deadlineTagOverdue',
      'unavailableUsers',
      'stageColors',
      'allowSelfClaim',
      'selfClaimCloseHeadTask',
      'selfClaimCreateSborTask',
      'selfClaimNotifyGroup',
      'commentCollapseChars',
      'commentCollapseLines',
      'allowAdminEditComments',
      'defaultView',
      'tablePageSize',
      'hideClosedByDefault',
      'notificationsSilentMode',
      'personalNotificationsEnabled',
      'groupNotificationsEnabled',
      'groupStatusEnabledKinds',
      'workerUrl',
    ];
    copyKeys.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(incoming, key)) {
        clean[key] = incoming[key];
      }
    });

    if (Object.prototype.hasOwnProperty.call(clean, 'workerUrl')) {
      clean.workerUrl = sanitizeWorkerUrl(clean.workerUrl);
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'mapping')) {
      clean.mapping = sanitizePlainMap(clean.mapping, (v) => String(v || ''));
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'deptHeads')) {
      clean.deptHeads = sanitizePlainMap(clean.deptHeads, (v) => String(v || ''));
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'deptManagers')) {
      clean.deptManagers = sanitizePlainMap(clean.deptManagers, (v) => String(v || ''));
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'deptShortNames')) {
      clean.deptShortNames = sanitizePlainMap(clean.deptShortNames, (v) => String(v || ''));
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'stageColors')) {
      clean.stageColors = sanitizePlainMap(clean.stageColors, (v) => String(v || ''));
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'listDependencies')) {
      clean.listDependencies = sanitizePlainMap(clean.listDependencies, (v) =>
        Array.isArray(v) ? v.map((item) => String(item || '')).filter(Boolean) : [],
      );
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'groupStatusEnabledKinds')) {
      clean.groupStatusEnabledKinds = sanitizePlainMap(
        clean.groupStatusEnabledKinds,
        (v) => v === true,
      );
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'defaultView')) {
      const v = String(clean.defaultView || '');
      clean.defaultView = v === '2d' || v === 'grid' || v === 'table' ? v : 'table';
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'tablePageSize')) {
      clean.tablePageSize = clampInt(clean.tablePageSize, 10, 5, 50);
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'commentCollapseChars')) {
      clean.commentCollapseChars = clampInt(clean.commentCollapseChars, 140, 40, 1000);
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'commentCollapseLines')) {
      clean.commentCollapseLines = clampInt(clean.commentCollapseLines, 2, 1, 10);
    }

    if (Object.keys(clean).length === 0) {
      return { ok: false, error: 'В файле не найдено ни одной известной настройки' };
    }
    return { ok: true, settings: clean };
  }

  function renderWorkflowSettings() {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    const setChecked = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(val);
    };
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    };

    setChecked('set-allow-self-claim', s.allowSelfClaim !== false);
    setChecked('set-self-claim-close-task', s.selfClaimCloseHeadTask !== false);
    setChecked('set-self-claim-create-sbor', s.selfClaimCreateSborTask === true);
    setChecked('set-self-claim-notify-group', s.selfClaimNotifyGroup === true);
    setVal('set-comment-collapse-chars', clampInt(s.commentCollapseChars, 140, 40, 1000));
    setVal('set-comment-collapse-lines', clampInt(s.commentCollapseLines, 2, 1, 10));
    setChecked('set-allow-admin-edit-comments', s.allowAdminEditComments === true);
    setVal(
      'set-default-view',
      s.defaultView === '2d' || s.defaultView === 'grid' ? s.defaultView : 'table',
    );
    setVal('set-table-page-size', clampInt(s.tablePageSize, 10, 5, 50));
    setChecked('set-hide-closed-default', s.hideClosedByDefault !== false);
    syncSelfClaimSubChecks();
  }

  function syncSelfClaimSubChecks() {
    const master = document.getElementById('set-allow-self-claim');
    if (!master) return;
    const disabled = !master.checked;
    [
      'set-self-claim-close-task',
      'set-self-claim-create-sbor',
      'set-self-claim-notify-group',
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = disabled;
    });
  }

  function readWorkflowSettingsFromDom() {
    const out = {};
    const readChecked = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? Boolean(el.checked) : fallback;
    };
    const readVal = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : null;
    };

    if (document.getElementById('set-allow-self-claim')) {
      out.allowSelfClaim = readChecked('set-allow-self-claim', true);
      out.selfClaimCloseHeadTask = readChecked('set-self-claim-close-task', true);
      out.selfClaimCreateSborTask = readChecked('set-self-claim-create-sbor', false);
      out.selfClaimNotifyGroup = readChecked('set-self-claim-notify-group', false);
    }
    if (document.getElementById('set-comment-collapse-chars')) {
      out.commentCollapseChars = clampInt(readVal('set-comment-collapse-chars'), 140, 40, 1000);
      out.commentCollapseLines = clampInt(readVal('set-comment-collapse-lines'), 2, 1, 10);
      out.allowAdminEditComments = readChecked('set-allow-admin-edit-comments', false);
    }
    if (document.getElementById('set-default-view')) {
      const v = String(readVal('set-default-view') || 'table');
      out.defaultView = v === '2d' || v === 'grid' ? v : 'table';
      out.tablePageSize = clampInt(readVal('set-table-page-size'), 10, 5, 50);
      out.hideClosedByDefault = readChecked('set-hide-closed-default', true);
    }
    return out;
  }

  function renderNotificationControls() {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    const silentEl = document.getElementById('set-notify-silent');
    const personalEl = document.getElementById('set-notify-personal');
    const groupEl = document.getElementById('set-notify-group');
    const bannerEl = document.getElementById('notify-silent-banner');

    if (silentEl) {
      silentEl.checked = s.notificationsSilentMode === true;
      if (silentEl.dataset.bound !== '1') {
        silentEl.addEventListener('change', syncNotificationBanner);
        silentEl.dataset.bound = '1';
      }
    }
    if (personalEl) personalEl.checked = s.personalNotificationsEnabled !== false;
    if (groupEl) groupEl.checked = s.groupNotificationsEnabled !== false;
    if (bannerEl) bannerEl.hidden = !(silentEl && silentEl.checked);

    const grid = document.getElementById('bot-group-events-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const kindsMap = s.groupStatusEnabledKinds || {};
    const fragment = document.createDocumentFragment();
    Object.keys(GROUP_EVENT_LABELS).forEach((kind) => {
      const label = document.createElement('label');
      label.className = 'settings-inline-check';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'bot-group-event-check';
      input.setAttribute('data-kind', kind);
      input.checked = kindsMap[kind] !== false;
      const text = document.createElement('span');
      text.textContent = GROUP_EVENT_LABELS[kind];
      label.append(input, text);
      fragment.appendChild(label);
    });
    grid.appendChild(fragment);
  }

  function syncNotificationBanner() {
    const silentEl = document.getElementById('set-notify-silent');
    const bannerEl = document.getElementById('notify-silent-banner');
    if (bannerEl) bannerEl.hidden = !(silentEl && silentEl.checked);
  }

  function readNotificationControlsFromDom() {
    const out = {};
    const silentEl = document.getElementById('set-notify-silent');
    const personalEl = document.getElementById('set-notify-personal');
    const groupEl = document.getElementById('set-notify-group');
    if (silentEl) out.notificationsSilentMode = Boolean(silentEl.checked);
    if (personalEl) out.personalNotificationsEnabled = Boolean(personalEl.checked);
    if (groupEl) out.groupNotificationsEnabled = Boolean(groupEl.checked);

    const checks = document.querySelectorAll('.bot-group-event-check');
    if (checks && checks.length > 0) {
      const map = {};
      checks.forEach((chk) => {
        const k = chk.getAttribute('data-kind');
        if (k) map[k] = Boolean(chk.checked);
      });
      out.groupStatusEnabledKinds = map;
    }
    return out;
  }

  function renderAdminDiagnostics() {
    const workerInput = document.getElementById('set-worker-url');
    if (workerInput) {
      workerInput.value = (typeof settings !== 'undefined' && settings.workerUrl) || '';
    }
    const strip = document.getElementById('admin-diagnostics-strip');
    if (!strip) return;

    const buildId = typeof APP_BUILD_ID !== 'undefined' ? String(APP_BUILD_ID) : '—';
    const mapping = (typeof settings !== 'undefined' && settings.mapping) || {};
    const defs = typeof fieldDefs !== 'undefined' && fieldDefs ? fieldDefs : {};
    const keys = Object.keys(typeof DEFAULT_MAPPING !== 'undefined' ? DEFAULT_MAPPING : mapping);
    const mappedCount = keys.filter((k) => mapping[k] && defs[mapping[k]]).length;
    const workerOrigin =
      (typeof settings !== 'undefined' && settings.workerUrl) ||
      (typeof window !== 'undefined' && window.LINK_PARSER_WORKER_URL) ||
      'по умолчанию';

    strip.innerHTML = '';
    const bits = [
      ['Сборка', buildId],
      ['Поля CRM', mappedCount + ' / ' + keys.length],
      ['Worker', workerOrigin.replace(/^https?:\/\//, '')],
    ];
    bits.forEach(([k, v]) => {
      const chip = document.createElement('span');
      chip.className = 'admin-diag-chip';
      const strong = document.createElement('strong');
      strong.textContent = v;
      chip.append(document.createTextNode(k + ': '), strong);
      strip.appendChild(chip);
    });
  }

  async function checkWorkerHealth() {
    const statusEl = document.getElementById('admin-worker-health-status');
    const inputEl = document.getElementById('set-worker-url');
    const customUrl = sanitizeWorkerUrl(inputEl ? inputEl.value : '');
    const target =
      customUrl ||
      (typeof window !== 'undefined' && window.LINK_PARSER_WORKER_URL) ||
      'https://zakupki-proxy.artemgvardin1.workers.dev';
    if (statusEl) {
      statusEl.textContent = 'Проверка...';
      statusEl.className = 'field-hint';
    }
    const started = Date.now();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
    try {
      const res = await fetch(target + '/ping', {
        method: 'GET',
        signal: controller ? controller.signal : undefined,
      });
      if (timer) clearTimeout(timer);
      const ms = Date.now() - started;
      if (res.ok) {
        if (statusEl) {
          statusEl.textContent = 'Доступен (' + res.status + ', ' + ms + ' мс)';
          statusEl.className = 'field-hint admin-health-ok';
        }
        if (typeof showToast === 'function')
          showToast('Worker доступен (' + ms + ' мс)', 'success');
      } else {
        if (statusEl) {
          statusEl.textContent = 'Ответ HTTP ' + res.status;
          statusEl.className = 'field-hint admin-health-bad';
        }
        if (typeof showToast === 'function')
          showToast('Worker ответил HTTP ' + res.status, 'error');
      }
    } catch (err) {
      if (timer) clearTimeout(timer);
      const errMsg =
        err && err.name === 'AbortError'
          ? 'таймаут 8 с'
          : err && err.message
            ? err.message
            : 'ошибка сети';
      if (statusEl) {
        statusEl.textContent = 'Недоступен: ' + errMsg;
        statusEl.className = 'field-hint admin-health-bad';
      }
      if (typeof showToast === 'function') showToast('Не удалось связаться с Worker', 'error');
    }
  }

  function exportSettingsJson() {
    const json = buildSettingsExportJson(typeof settings !== 'undefined' ? settings : {});
    try {
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = 'zakupki-settings-' + stamp + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (typeof showToast === 'function') showToast('Настройки выгружены в JSON', 'success');
    } catch (err) {
      if (typeof showToast === 'function')
        showToast('Ошибка экспорта: ' + (err && err.message ? err.message : ''), 'error');
    }
  }

  function importSettingsJson(fileInput) {
    if (typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin !== true) {
      if (fileInput) fileInput.value = '';
      if (typeof showToast === 'function') {
        showToast('Импорт настроек доступен только администратору', 'error');
      }
      return;
    }
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const res = parseSettingsImportJson(String(reader.result || ''));
      if (fileInput) fileInput.value = '';
      if (!res.ok) {
        if (typeof showToast === 'function') showToast(res.error || 'Ошибка импорта', 'error');
        return;
      }
      const currentWorker =
        typeof settings !== 'undefined' && settings ? sanitizeWorkerUrl(settings.workerUrl) : '';
      const importedWorker = sanitizeWorkerUrl(res.settings && res.settings.workerUrl);
      const workerChangedNote =
        importedWorker && importedWorker !== currentWorker
          ? '\n\nВНИМАНИЕ: в файле указан URL Worker: ' + importedWorker + '.'
          : '';
      if (
        typeof confirm === 'function' &&
        !confirm(
          'Применить импортированные настройки? Текущие значения будут заменены и сохранены.' +
            workerChangedNote,
        )
      ) {
        return;
      }
      if (typeof settings !== 'undefined' && settings) {
        Object.assign(settings, res.settings);
      }
      applyRuntimeSettings(false);
      if (typeof saveSettingsToBoth === 'function') saveSettingsToBoth();
      if (typeof window !== 'undefined' && typeof window.openAdminPanel === 'function') {
        window.openAdminPanel();
      }
      if (typeof render === 'function') render();
      if (typeof showToast === 'function') showToast('Настройки успешно импортированы', 'success');
    };
    reader.onerror = function () {
      if (fileInput) fileInput.value = '';
      if (typeof showToast === 'function') showToast('Не удалось прочитать файл', 'error');
    };
    reader.readAsText(file, 'utf-8');
  }

  function resetAppMetadataCache() {
    try {
      if (typeof CACHE_KEY !== 'undefined') localStorage.removeItem(CACHE_KEY);
      localStorage.removeItem('purchase_app_meta_cache_1088');
    } catch {}
    if (typeof logAction === 'function') logAction('Локальный кэш метаданных очищен', 'info');
    if (typeof showToast === 'function')
      showToast('Кэш очищен — обновляем данные из Б24', 'success');
    if (typeof loadAllData === 'function') loadAllData();
  }

  function applyRuntimeSettings(isInitialBoot) {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    const customWorker = sanitizeWorkerUrl(s.workerUrl);
    if (typeof window !== 'undefined') {
      if (customWorker) {
        window.LINK_PARSER_WORKER_URL = customWorker;
      } else if (typeof window.getZakupkiWorkerOrigin === 'function') {
        window.LINK_PARSER_WORKER_URL = window.getZakupkiWorkerOrigin();
      }
    }

    if (isInitialBoot) {
      try {
        if (localStorage.getItem('purchase_show_closed_1088') === null) {
          if (typeof hideClosedPurchases !== 'undefined') {
            hideClosedPurchases = s.hideClosedByDefault !== false;
          }
        }
      } catch {}
      if (
        (s.defaultView === '2d' || s.defaultView === 'grid' || s.defaultView === 'table') &&
        typeof currentView !== 'undefined' &&
        currentView !== s.defaultView &&
        typeof switchView === 'function'
      ) {
        switchView(s.defaultView);
      }
    }
  }

  global.AdminSettingsAdvanced = {
    GROUP_EVENT_LABELS,
    sanitizeWorkerUrl,
    buildSettingsExportJson,
    parseSettingsImportJson,
    renderWorkflowSettings,
    readWorkflowSettingsFromDom,
    syncSelfClaimSubChecks,
    renderNotificationControls,
    readNotificationControlsFromDom,
    renderAdminDiagnostics,
    checkWorkerHealth,
    exportSettingsJson,
    importSettingsJson,
    resetAppMetadataCache,
    applyRuntimeSettings,
  };
  global.exportSettingsJson = exportSettingsJson;
  global.importSettingsJson = importSettingsJson;
  global.checkWorkerHealth = checkWorkerHealth;
  global.resetAppMetadataCache = resetAppMetadataCache;
  global.syncSelfClaimSubChecks = syncSelfClaimSubChecks;
  global.applyRuntimeSettings = applyRuntimeSettings;
})(typeof window !== 'undefined' ? window : globalThis);
