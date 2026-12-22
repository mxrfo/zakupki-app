// js/logic/settings/core.js — Ядро панели настроек (переключение вкладок, открытие, сохранение)

var adminActiveTab = 'main';

function switchAdminTab(tab) {
  adminActiveTab = tab;
  document.querySelectorAll('.admin-tab').forEach(function (b) {
    b.classList.toggle('active', b.getAttribute('data-tab') === tab);
  });
  document.querySelectorAll('.admin-panel').forEach(function (p) {
    p.classList.toggle('active', p.getAttribute('data-panel') === tab);
  });
  if (tab === 'main' && typeof window.renderBackupList === 'function') {
    window.renderBackupList();
  }
  if (tab === 'bot') {
    renderBotStatus();
    if (window.AdminSettingsAdvanced) window.AdminSettingsAdvanced.renderNotificationControls();
  }
  if (tab === 'workflow' && window.AdminSettingsAdvanced) {
    window.AdminSettingsAdvanced.renderWorkflowSettings();
  }
  if (tab === 'stages' && typeof window.renderStageColorEditor === 'function') {
    window.renderStageColorEditor();
  }
  if (tab === 'absence') renderUnavailableUsers();
  if (tab === 'extension-sessions' && typeof window.renderExtensionSessions === 'function') {
    window.renderExtensionSessions();
  }
}

function openAdminPanel() {
  if (typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin !== true) {
    if (typeof showToast === 'function') {
      showToast('Настройки доступны только администратору', 'error');
    }
    return;
  }
  if (!document.getElementById('modal-settings')) return;
  try {
    document.getElementById('set-entityid').value = settings.entityTypeId;
    document.getElementById('set-categoryid').value = settings.categoryId;
    document.getElementById('set-systemuserid').value = settings.systemUserId || 175;
    document.getElementById('set-clientid').value = settings.clientId || '';
    document.getElementById('set-chatid').value = settings.chatId || '';
    document.getElementById('set-botid').value = settings.botId || '';
    document.getElementById('set-bothandler').value = settings.botHandler || '';
    document.getElementById('set-absence-field').value = settings.absenceField || '';
    document.getElementById('set-absence-values').value =
      settings.absenceValues || 'отпуск,больничный,командировка';
    document.getElementById('set-deadline-red').value = settings.deadlineRedDays;
    document.getElementById('set-deadline-yellow').value = settings.deadlineYellowDays;
    document.getElementById('set-deadline-warning-color').value =
      settings.deadlineWarningColor || '#ff6d00';
    document.getElementById('set-deadline-critical-color').value =
      settings.deadlineCriticalColor || '#d62828';
    document.getElementById('set-deadline-show-icon').checked =
      settings.deadlineBadgeShowIcon !== false;
    document.getElementById('set-deadline-show-date').checked =
      settings.deadlineBadgeShowDate !== false;
    document.getElementById('set-deadline-tint-date').checked =
      settings.deadlineBadgeTintDate === true;
    document.getElementById('set-deadline-hide-warning').checked =
      settings.deadlineBadgeHideWarning === true;
    document.getElementById('set-deadline-badge-style').value =
      settings.deadlineBadgeStyle === 'filled' ? 'filled' : 'outline';
    document.getElementById('set-deadline-tag-today').value =
      settings.deadlineTagToday || 'Сегодня';
    document.getElementById('set-deadline-tag-tomorrow').value =
      settings.deadlineTagTomorrow || 'Завтра';
    document.getElementById('set-deadline-tag-days').value = settings.deadlineTagDays || '{n} дн.';
    document.getElementById('set-deadline-tag-overdue').value =
      settings.deadlineTagOverdue || 'Просрочено';
    if (!deadlineSettingsSnapshot) {
      deadlineSettingsSnapshot = {};
      DEADLINE_SETTING_KEYS.forEach(function (key) {
        deadlineSettingsSnapshot[key] = settings[key];
      });
    }
    if (!stageColorsSnapshot) {
      stageColorsSnapshot = settings.stageColors ? { ...settings.stageColors } : null;
    }
    bindDeadlinePreviews();
    renderSettingsTable();
    renderListDependencies();
    renderMappingSettings();
    renderFieldsStatus();
    renderUnavailableUsers();
    renderBotStatus();
    if (window.AdminSettingsAdvanced) {
      window.AdminSettingsAdvanced.renderWorkflowSettings();
      window.AdminSettingsAdvanced.renderNotificationControls();
      window.AdminSettingsAdvanced.renderAdminDiagnostics();
    }
    if (typeof window.renderBackupSettings === 'function') window.renderBackupSettings();
    switchAdminTab('main');
    document.getElementById('modal-settings').style.display = 'flex';
  } catch (e) {
    const message = e && e.message ? e.message : String(e);
    if (typeof logAction === 'function') logAction('Ошибка открытия настроек: ' + message, 'error');
    else console.error('Ошибка открытия настроек:', e);
    showToast('Ошибка: ' + message, 'error');
  }
}

// Живое применение настроек дедлайна: бейджи в приложении обновляются сразу,
// а «Отмена»/«X» возвращают значения, которые были до открытия панели.
let deadlineSettingsSnapshot = null;
let stageColorsSnapshot = null;

const DEADLINE_SETTING_KEYS = [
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
];

function readDeadlineSettingsFromDom() {
  return {
    deadlineRedDays: safeInt(document.getElementById('set-deadline-red').value, 3),
    deadlineYellowDays: safeInt(document.getElementById('set-deadline-yellow').value, 7),
    deadlineWarningColor: document.getElementById('set-deadline-warning-color').value || '#ff6d00',
    deadlineCriticalColor:
      document.getElementById('set-deadline-critical-color').value || '#d62828',
    deadlineBadgeShowIcon: document.getElementById('set-deadline-show-icon').checked,
    deadlineBadgeShowDate: document.getElementById('set-deadline-show-date').checked,
    deadlineBadgeTintDate: document.getElementById('set-deadline-tint-date').checked,
    deadlineBadgeHideWarning: document.getElementById('set-deadline-hide-warning').checked,
    deadlineBadgeStyle:
      document.getElementById('set-deadline-badge-style').value === 'filled' ? 'filled' : 'outline',
    deadlineTagToday: document.getElementById('set-deadline-tag-today').value.trim() || 'Сегодня',
    deadlineTagTomorrow:
      document.getElementById('set-deadline-tag-tomorrow').value.trim() || 'Завтра',
    deadlineTagDays: document.getElementById('set-deadline-tag-days').value.trim() || '{n} дн.',
    deadlineTagOverdue:
      document.getElementById('set-deadline-tag-overdue').value.trim() || 'Просрочено',
  };
}

function applyDeadlineSettingsLive() {
  const next = readDeadlineSettingsFromDom();
  let changed = false;
  Object.keys(next).forEach(function (key) {
    if (settings[key] !== next[key]) changed = true;
  });
  if (!changed) return;
  Object.assign(settings, next);
  if (typeof render === 'function') render();
}

function cancelSettings() {
  let needsRender = false;
  if (deadlineSettingsSnapshot) {
    Object.assign(settings, deadlineSettingsSnapshot);
    deadlineSettingsSnapshot = null;
    needsRender = true;
  }
  if (stageColorsSnapshot !== null) {
    settings.stageColors = { ...stageColorsSnapshot };
    stageColorsSnapshot = null;
    needsRender = true;
  }
  if (needsRender && typeof render === 'function') render();
  closeModal('modal-settings');
}

function onDeadlineSettingChanged() {
  updateDeadlinePreviews();
  applyDeadlineSettingsLive();
}

function bindDeadlinePreviews() {
  const fields = [
    'set-deadline-red',
    'set-deadline-yellow',
    'set-deadline-warning-color',
    'set-deadline-critical-color',
    'set-deadline-show-icon',
    'set-deadline-show-date',
    'set-deadline-tint-date',
    'set-deadline-hide-warning',
    'set-deadline-badge-style',
    'set-deadline-tag-today',
    'set-deadline-tag-tomorrow',
    'set-deadline-tag-days',
    'set-deadline-tag-overdue',
  ];

  fields.forEach(function (id) {
    const input = document.getElementById(id);
    if (!input) return;
    if (input.dataset.deadlinePreviewBound !== 'true') {
      input.addEventListener('input', onDeadlineSettingChanged);
      input.addEventListener('change', onDeadlineSettingChanged);
      input.dataset.deadlinePreviewBound = 'true';
    }
  });

  updateDeadlinePreviews();
}

function updateDeadlinePreviews() {
  const readValue = function (id, fallback) {
    const el = document.getElementById(id);
    return el ? el.value : fallback;
  };
  const readText = function (id, fallback) {
    const value = String(readValue(id, '') || '').trim();
    return value || fallback;
  };
  const readChecked = function (id, fallback) {
    const el = document.getElementById(id);
    return el ? el.checked : fallback;
  };
  const escape = function (text) {
    return typeof escapeHtml === 'function' ? escapeHtml(text) : String(text);
  };

  const warningColor = readText('set-deadline-warning-color', '#ff6d00');
  const criticalColor = readText('set-deadline-critical-color', '#d62828');
  const setHex = function (valueId, hexId) {
    const el = document.getElementById(hexId);
    if (el) el.textContent = String(readValue(valueId, '') || '').toUpperCase();
  };
  setHex('set-deadline-warning-color', 'set-deadline-warning-hex');
  setHex('set-deadline-critical-color', 'set-deadline-critical-hex');
  const showIcon = readChecked('set-deadline-show-icon', true);
  const showDate = readChecked('set-deadline-show-date', true);
  const tintDate = readChecked('set-deadline-tint-date', false);
  const filled = readText('set-deadline-badge-style', 'outline') === 'filled';
  const todayText = readText('set-deadline-tag-today', 'Сегодня');
  const tomorrowText = readText('set-deadline-tag-tomorrow', 'Завтра');
  const daysTemplate = readText('set-deadline-tag-days', '{n} дн.');
  const icon = showIcon && typeof getDeadlineIconSvg === 'function' ? getDeadlineIconSvg() : '';
  const dateText = new Date().toLocaleDateString('ru-RU');

  const tagFor = function (days) {
    if (days === 0) return todayText;
    if (days === 1) return tomorrowText;
    return daysTemplate.replace(/\{n\}/g, String(days));
  };

  [
    ['set-deadline-red', 'set-deadline-red-preview', criticalColor, 3],
    ['set-deadline-yellow', 'set-deadline-yellow-preview', warningColor, 7],
  ].forEach(function (field) {
    const input = document.getElementById(field[0]);
    const preview = document.getElementById(field[1]);
    if (!input || !preview) return;
    const days = Math.max(0, safeInt(input.value, field[3]));
    const tag = tagFor(days);
    preview.style.setProperty('--deadline-tone', field[2]);
    preview.classList.toggle('deadline-badge--filled', filled);
    preview.classList.toggle('deadline-badge--tinted', tintDate);
    const dateHtml = showDate
      ? '<span class="deadline-badge__date">' + escape(dateText) + '</span>'
      : '';
    preview.innerHTML =
      icon + dateHtml + '<span class="deadline-badge__tag">' + escape(tag) + '</span>';
    preview.setAttribute('aria-label', 'Пример отображения: ' + tag);
  });
}

// ✅ Безопасный парсинг числа с дефолтом
function safeInt(v, def) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

function saveSettings() {
  if (typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin !== true) {
    if (typeof showToast === 'function') {
      showToast('Сохранение настроек доступно только администратору', 'error');
    }
    return;
  }
  try {
    saveSettingsInner();
  } catch (e) {
    const message = e && e.message ? e.message : String(e);
    if (typeof logAction === 'function')
      logAction('Ошибка сохранения настроек: ' + message, 'error');
    showToast('Ошибка сохранения: ' + message, 'error');
  }
}

function saveSettingsInner() {
  // ✅ FIX: НЕ сбрасываем объекты настроек. Собираем только то, что реально есть в DOM
  // (т.е. только из отрендеренных вкладок). Если вкладка не открывалась — её данные сохраняются.
  settings.entityTypeId = safeInt(document.getElementById('set-entityid').value, 1072);
  settings.categoryId = safeInt(document.getElementById('set-categoryid').value, 65);
  settings.systemUserId = safeInt(document.getElementById('set-systemuserid').value, 175);
  settings.clientId = document.getElementById('set-clientid').value.trim();
  settings.chatId = document.getElementById('set-chatid').value.trim();
  settings.botId = document.getElementById('set-botid').value.trim();
  settings.botHandler = document.getElementById('set-bothandler').value.trim();
  settings.absenceField = document.getElementById('set-absence-field').value.trim();
  settings.absenceValues = document.getElementById('set-absence-values').value.trim();
  const backupEnabledEl = document.getElementById('set-backup-enabled');
  if (backupEnabledEl) settings.backupAutoEnabled = Boolean(backupEnabledEl.checked);
  const backupRecipientEl = document.getElementById('set-backup-recipient');
  if (backupRecipientEl) settings.backupRecipientUserId = backupRecipientEl.value || '';
  Object.assign(settings, readDeadlineSettingsFromDom());
  if (window.AdminSettingsAdvanced) {
    const workerInput = document.getElementById('set-worker-url');
    if (workerInput) {
      settings.workerUrl = window.AdminSettingsAdvanced.sanitizeWorkerUrl(workerInput.value);
    }
    Object.assign(settings, window.AdminSettingsAdvanced.readWorkflowSettingsFromDom());
    Object.assign(settings, window.AdminSettingsAdvanced.readNotificationControlsFromDom());
  }
  // Палитра стадий (если вкладка «Стадии» открывалась)
  const stageColorInputs = document.querySelectorAll(
    '#stages-mapping-container input[data-stage-id]',
  );
  if (stageColorInputs.length > 0) {
    const colors = {};
    stageColorInputs.forEach((inp) => {
      colors[String(inp.dataset.stageId)] = inp.value;
    });
    settings.stageColors = colors;
  }

  // ✅ FIX: собираем только из DOM, не трогая остальные поля.
  // Роли отделов — только если таблица отрендерена.
  const shortInputs = document.querySelectorAll('.short-input');
  if (shortInputs.length > 0) {
    settings.deptShortNames = {};
    shortInputs.forEach((inp) => {
      if (inp.value.trim())
        settings.deptShortNames[inp.getAttribute('data-dept')] = inp.value.trim();
    });
  }
  const visibleChecks = document.querySelectorAll('.visible-check');
  if (visibleChecks.length > 0) {
    settings.visibleDepts = [];
    visibleChecks.forEach((chk) => {
      if (chk.checked) settings.visibleDepts.push(chk.getAttribute('data-dept'));
    });
  }
  const headSelects = document.querySelectorAll('.head-select');
  if (headSelects.length > 0) {
    settings.deptHeads = {};
    headSelects.forEach((sel) => {
      if (sel.value) settings.deptHeads[sel.getAttribute('data-dept')] = sel.value;
    });
  }
  const mgrSelects = document.querySelectorAll('.mgr-select');
  if (mgrSelects.length > 0) {
    settings.deptManagers = {};
    mgrSelects.forEach((sel) => {
      if (sel.value) settings.deptManagers[sel.getAttribute('data-dept')] = sel.value;
    });
  }
  const econChecks = document.querySelectorAll('.econ-check');
  if (econChecks.length > 0) {
    settings.econDepts = [];
    econChecks.forEach((chk) => {
      if (chk.checked) settings.econDepts.push(chk.getAttribute('data-dept'));
    });
  }

  // Связи списков и права каталога — только если вкладка отрендерена
  const dirDepChecks = document.querySelectorAll('.dir-dep-check');
  if (dirDepChecks.length > 0) {
    settings.listDependencies = {};
    dirDepChecks.forEach((chk) => {
      if (chk.checked) {
        const secId = chk.getAttribute('data-sec');
        const dirId = chk.value;
        if (!settings.listDependencies[secId]) settings.listDependencies[secId] = [];
        settings.listDependencies[secId].push(dirId);
      }
    });
  }
  const allowMgrCatalog = document.getElementById('set-allow-mgr-catalog');
  if (allowMgrCatalog) {
    settings.allowManagersCatalogCreate = Boolean(allowMgrCatalog.checked);
  }
  settings.catalogUpdatedAt = Date.now();

  // Маппинг полей CRM — только если отрендерен
  const mapSelects = document.querySelectorAll('.map-select');
  if (mapSelects.length > 0) {
    settings.mapping = {};
    mapSelects.forEach((sel) => {
      if (sel.value) settings.mapping[sel.getAttribute('data-key')] = sel.value;
    });
  }

  // Отсутствия — только если отрендерены
  const unavailChecks = document.querySelectorAll('.unavail-check');
  if (unavailChecks.length > 0) {
    settings.unavailableUsers = [];
    unavailChecks.forEach((chk) => {
      if (chk.checked) settings.unavailableUsers.push(chk.getAttribute('data-uid'));
    });
  }

  logAction('Сохранение настроек...', 'info');
  deadlineSettingsSnapshot = null;
  stageColorsSnapshot = null;
  if (window.AdminSettingsAdvanced) {
    window.AdminSettingsAdvanced.applyRuntimeSettings(false);
  }
  // saveSettingsToBoth определена в core/init.js (hoisted в глобальный scope)
  saveSettingsToBoth();
  if (typeof window.pushBackupConfigToWorker === 'function') {
    window.pushBackupConfigToWorker();
  }
  if (typeof window.pushCatalogSharedSettingsToWorker === 'function') {
    window.pushCatalogSharedSettingsToWorker();
  }
  if (typeof window.syncCreateCatalogButtons === 'function') {
    window.syncCreateCatalogButtons();
  }
  if (typeof window.applyActualFieldsFromMapping === 'function')
    window.applyActualFieldsFromMapping();
  if (typeof render === 'function') render();
  showToast('Настройки сохранены');
  deadlineSettingsSnapshot = null;
  closeModal('modal-settings');
}

window.switchAdminTab = switchAdminTab;
window.openAdminPanel = openAdminPanel;
window.saveSettings = saveSettings;
window.cancelSettings = cancelSettings;
