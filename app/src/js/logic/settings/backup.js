// js/logic/settings/backup.js — Резервные копии: локальный JSON, хранилище Worker, автобэкап

(function (global) {
  'use strict';

  const BACKUP_FORMAT = 'zakupki-backup';
  const BACKUP_FORMAT_VERSION = 1;
  const DEFAULT_WORKER_URLS = [
    'https://zakupki-proxy.artemgvardin1.workers.dev',
    'https://zakupki-proxy.pages.dev',
  ];
  // Базовые поля смарт-процесса, которые можно вернуть в CRM при импорте.
  const BASE_ITEM_FIELDS = [
    'title',
    'stageId',
    'categoryId',
    'opportunity',
    'currencyId',
    'assignedById',
    'description',
  ];
  const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype'];

  function getPortalHost() {
    try {
      if (typeof getPortalDomain !== 'function') return '';
      const domain = getPortalDomain();
      if (!domain) return '';
      return new URL(String(domain)).hostname.toLowerCase();
    } catch (e) {
      return '';
    }
  }

  function copySafe(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (key) {
      if (FORBIDDEN_KEYS.indexOf(key) !== -1) return;
      out[key] = raw[key];
    });
    return out;
  }

  function buildBackupPayload(source) {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    const sanitized = JSON.parse(JSON.stringify(copySafe(s)));
    delete sanitized.clientSecret;
    const list = typeof items !== 'undefined' && Array.isArray(items) ? items : [];
    return {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      source: String(source || 'app'),
      portalHost: getPortalHost(),
      entityTypeId: Number(s.entityTypeId) || Number(ENTITY_TYPE_ID) || 0,
      categoryId: Number(s.categoryId) || Number(currentCategoryId) || 0,
      settings: sanitized,
      items: list,
      counts: { items: list.length },
    };
  }

  function validateBackupPayload(raw) {
    const errors = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, errors: ['payload: ожидается объект'] };
    }
    if (raw.format !== BACKUP_FORMAT) errors.push('format: ожидается ' + BACKUP_FORMAT);
    if (Number(raw.formatVersion) !== BACKUP_FORMAT_VERSION) {
      errors.push('formatVersion: поддерживается только ' + BACKUP_FORMAT_VERSION);
    }
    if (!Array.isArray(raw.items)) {
      errors.push('items: ожидается массив');
    } else {
      raw.items.forEach(function (item, index) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          errors.push('items[' + index + ']: ожидается объект');
        } else if (!item.id && !item.title) {
          errors.push('items[' + index + ']: нет ни id, ни title');
        }
      });
    }
    if (!raw.settings || typeof raw.settings !== 'object' || Array.isArray(raw.settings)) {
      errors.push('settings: ожидается объект');
    }
    if (!Number(raw.entityTypeId)) errors.push('entityTypeId: не указан');
    return { ok: errors.length === 0, errors: errors };
  }

  function knownFieldSet() {
    const out = new Set(BASE_ITEM_FIELDS);
    const fields = typeof actualFields === 'object' && actualFields ? actualFields : {};
    Object.keys(fields).forEach(function (key) {
      if (fields[key]) out.add(fields[key]);
    });
    return out;
  }

  function pickImportableFields(item) {
    const out = {};
    if (!item || typeof item !== 'object') return out;
    knownFieldSet().forEach(function (key) {
      if (key === 'id') return;
      if (!Object.prototype.hasOwnProperty.call(item, key)) return;
      if (item[key] === undefined || item[key] === null) return;
      out[key] = item[key];
    });
    if (out.title !== undefined) out.title = String(out.title || '');
    return out;
  }

  function isCompleteForAdd(fields) {
    return Boolean(String(fields.title || '').trim() && fields.categoryId);
  }

  function workerBase() {
    const custom = typeof window !== 'undefined' && window.LINK_PARSER_WORKER_URL;
    return String(custom || DEFAULT_WORKER_URLS[0]).replace(/\/+$/, '');
  }

  async function callWorkerBackup(payload) {
    const authHeaders =
      typeof window !== 'undefined' && typeof window.getWorkerAuthHeaders === 'function'
        ? window.getWorkerAuthHeaders()
        : {};
    const reqInit = {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders || {}),
      body: JSON.stringify(payload || {}),
    };
    let response;
    if (typeof window !== 'undefined' && typeof window.zakupkiWorkerFetch === 'function') {
      response = await window.zakupkiWorkerFetch('/backup', reqInit, 20000);
    } else {
      response = await fetch(workerBase() + '/backup', reqInit);
    }
    const data = await response.json().catch(function () {
      return null;
    });
    if (!response.ok || !data || data.ok !== true) {
      throw new Error((data && data.error) || 'Ошибка Worker HTTP ' + response.status);
    }
    return data;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function backupFileName(date) {
    const parsed = date ? new Date(date) : new Date();
    const d = isNaN(parsed.getTime()) ? new Date() : parsed;
    return (
      'zakupki-backup-' +
      d.getFullYear() +
      pad2(d.getMonth() + 1) +
      pad2(d.getDate()) +
      '-' +
      pad2(d.getHours()) +
      pad2(d.getMinutes()) +
      '.json'
    );
  }

  function downloadJson(text, fileName) {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function exportBackupJson() {
    try {
      const payload = buildBackupPayload('manual-export');
      downloadJson(JSON.stringify(payload, null, 2), backupFileName(new Date(payload.createdAt)));
      if (typeof showToast === 'function') {
        showToast('Резервная копия выгружена (' + payload.items.length + ' закупок)', 'success');
      }
    } catch (err) {
      if (typeof showToast === 'function') {
        showToast('Ошибка экспорта копии: ' + (err && err.message ? err.message : ''), 'error');
      }
    }
  }

  function callCrm(method, params) {
    if (typeof window !== 'undefined' && typeof window.bx24Call === 'function') {
      return window.bx24Call(method, params);
    }
    return Promise.reject(new Error('BX24 API недоступен'));
  }

  async function upsertBackupItems(payload) {
    const entityTypeId = Number(payload.entityTypeId) || Number(ENTITY_TYPE_ID) || 0;
    const stats = { updated: 0, added: 0, skipped: 0, failed: 0 };
    const list = Array.isArray(payload.items) ? payload.items : [];
    for (let i = 0; i < list.length; i += 1) {
      const source = list[i];
      const fields = pickImportableFields(source);
      if (!fields.categoryId && payload.categoryId) fields.categoryId = payload.categoryId;
      try {
        const id = Number(source && source.id);
        if (Number.isFinite(id) && id > 0) {
          if (Object.keys(fields).length === 0) {
            stats.skipped += 1;
            continue;
          }
          await callCrm('crm.item.update', { entityTypeId: entityTypeId, id: id, fields: fields });
          stats.updated += 1;
        } else if (isCompleteForAdd(fields)) {
          await callCrm('crm.item.add', { entityTypeId: entityTypeId, fields: fields });
          stats.added += 1;
        } else {
          stats.skipped += 1;
        }
      } catch (e) {
        stats.failed += 1;
      }
    }
    return stats;
  }

  async function applyBackupPayload(payload) {
    if (typeof settings !== 'undefined' && settings) {
      Object.assign(settings, copySafe(payload.settings));
    }
    if (typeof saveSettingsToBoth === 'function') saveSettingsToBoth();
    if (typeof applyActualFieldsFromMapping === 'function') applyActualFieldsFromMapping();

    const stats = await upsertBackupItems(payload);
    const summary =
      'Обновлено: ' +
      stats.updated +
      ', добавлено: ' +
      stats.added +
      ', пропущено: ' +
      stats.skipped +
      ', ошибок: ' +
      stats.failed;
    if (typeof logAction === 'function') logAction('Импорт резервной копии — ' + summary, 'info');
    if (typeof showToast === 'function') showToast(summary, stats.failed ? 'error' : 'success');
    if (typeof loadAllData === 'function') loadAllData();
  }

  function confirmImport(payload) {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    const currentType = Number(s.entityTypeId) || Number(ENTITY_TYPE_ID) || 0;
    let note = '';
    if (currentType && Number(payload.entityTypeId) !== currentType) {
      note =
        '\n\nВНИМАНИЕ: копия сделана для entityTypeId ' +
        payload.entityTypeId +
        ', сейчас ' +
        currentType +
        '.';
    }
    const text =
      'Импортировать резервную копию?\n\n' +
      'Создана: ' +
      (payload.createdAt || '—') +
      '\n' +
      'Источник: ' +
      (payload.source || '—') +
      '\n' +
      'Закупок в файле: ' +
      payload.items.length +
      '\n\n' +
      'Настройки будут заменены. Существующие закупки обновятся по id, новые добавятся. Удаления не будет.' +
      note;
    return typeof confirm !== 'function' || confirm(text);
  }

  async function runBackupImport(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || ''));
    } catch (e) {
      if (typeof showToast === 'function') showToast('Некорректный JSON-файл копии', 'error');
      return;
    }
    const res = validateBackupPayload(parsed);
    if (!res.ok) {
      if (typeof showToast === 'function')
        showToast(res.errors[0] || 'Повреждённый файл копии', 'error');
      return;
    }
    if (!confirmImport(parsed)) return;
    await applyBackupPayload(parsed);
  }

  function importBackupJson(fileInput) {
    if (typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin !== true) {
      if (fileInput) fileInput.value = '';
      if (typeof showToast === 'function') {
        showToast('Импорт копии доступен только администратору', 'error');
      }
      return;
    }
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const text = String(reader.result || '');
      if (fileInput) fileInput.value = '';
      return runBackupImport(text).catch(function (e) {
        if (typeof showToast === 'function') {
          showToast('Ошибка импорта копии: ' + (e && e.message ? e.message : ''), 'error');
        }
      });
    };
    reader.onerror = function () {
      if (fileInput) fileInput.value = '';
      if (typeof showToast === 'function') showToast('Не удалось прочитать файл копии', 'error');
    };
    reader.readAsText(file, 'utf-8');
  }

  function slotItemsCount(slot) {
    if (!slot) return 0;
    if (Number.isFinite(Number(slot.items))) return Number(slot.items);
    if (Number.isFinite(Number(slot.itemCount))) return Number(slot.itemCount);
    if (slot.counts && Number.isFinite(Number(slot.counts.items))) return Number(slot.counts.items);
    return 0;
  }

  function formatBytes(size) {
    const n = Number(size);
    if (!Number.isFinite(n) || n <= 0) return '—';
    return n < 1024 ? n + ' Б' : Math.round(n / 1024) + ' КБ';
  }

  function formatTs(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    return isNaN(d.getTime()) ? String(ts) : d.toLocaleString('ru-RU');
  }

  function textCell(value) {
    const td = document.createElement('td');
    td.textContent = value === null || value === undefined || value === '' ? '—' : String(value);
    return td;
  }

  function buildBackupTable(slots) {
    const table = document.createElement('table');
    table.className = 'settings-table';
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Создана', 'Источник', 'Закупок', 'Размер', 'Действия'].forEach(function (label) {
      const th = document.createElement('th');
      th.textContent = label;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    slots.forEach(function (slot) {
      const tr = document.createElement('tr');
      tr.appendChild(textCell(formatTs(slot && slot.createdAt)));
      tr.appendChild(textCell(slot && slot.source));
      tr.appendChild(textCell(slotItemsCount(slot)));
      tr.appendChild(textCell(formatBytes(slot && (slot.sizeBytes || slot.size))));

      const actionsTd = document.createElement('td');
      const downloadBtn = document.createElement('button');
      downloadBtn.type = 'button';
      downloadBtn.className = 'btn btn-sm';
      downloadBtn.textContent = 'Скачать';
      downloadBtn.addEventListener('click', function () {
        downloadBackupFromWorker(slot && slot.id);
      });
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-sm';
      deleteBtn.textContent = 'Удалить';
      deleteBtn.addEventListener('click', function () {
        deleteBackupFromWorker(slot && slot.id);
      });
      actionsTd.append(downloadBtn, document.createTextNode(' '), deleteBtn);
      tr.appendChild(actionsTd);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  async function renderBackupList() {
    const container = document.getElementById('backup-slots');
    if (!container) return;
    container.textContent = 'Загрузка списка копий...';
    try {
      const data = await callWorkerBackup({ action: 'list' });
      const slots = Array.isArray(data.slots)
        ? data.slots
        : Array.isArray(data.backups)
          ? data.backups
          : [];
      container.innerHTML = '';
      if (slots.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'field-hint';
        empty.textContent = 'Сохранённых копий на сервере нет';
        container.appendChild(empty);
        return;
      }
      container.appendChild(buildBackupTable(slots));
    } catch (e) {
      container.textContent = 'Не удалось получить список копий';
      if (typeof logAction === 'function') {
        logAction(
          'Список резервных копий недоступен: ' + (e && e.message ? e.message : ''),
          'error',
        );
      }
    }
  }

  async function pushBackupToWorker() {
    try {
      const payload = buildBackupPayload('app-now');
      const data = await callWorkerBackup({
        action: 'create',
        portalHost: payload.portalHost,
        entityTypeId: payload.entityTypeId,
        backup: payload,
      });
      const pruned = Number(data && data.pruned);
      const note = pruned > 0 ? ', удалено старых: ' + pruned : '';
      if (typeof showToast === 'function') {
        showToast(
          'Копия сохранена на сервере (' + payload.items.length + ' закупок' + note + ')',
          'success',
        );
      }
      renderBackupList();
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось сохранить копию: ' + (e && e.message ? e.message : ''), 'error');
      }
    }
  }

  async function downloadBackupFromWorker(id) {
    if (!id) return;
    try {
      const data = await callWorkerBackup({ action: 'download', id: id });
      const payload = data.backup || data.payload || data;
      const stamp = payload && payload.createdAt ? new Date(payload.createdAt) : new Date();
      downloadJson(JSON.stringify(payload, null, 2), backupFileName(stamp));
      if (typeof showToast === 'function') showToast('Копия скачана', 'success');
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось скачать копию: ' + (e && e.message ? e.message : ''), 'error');
      }
    }
  }

  async function deleteBackupFromWorker(id) {
    if (!id) return;
    if (typeof confirm === 'function' && !confirm('Удалить резервную копию с сервера?')) return;
    try {
      await callWorkerBackup({ action: 'delete', id: id });
      if (typeof showToast === 'function') showToast('Копия удалена', 'success');
      renderBackupList();
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось удалить копию: ' + (e && e.message ? e.message : ''), 'error');
      }
    }
  }

  async function pushBackupConfigToWorker() {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    try {
      await callWorkerBackup({
        action: 'save_config',
        portalHost: getPortalHost(),
        entityTypeId: Number(s.entityTypeId) || Number(ENTITY_TYPE_ID) || 0,
        config: {
          enabled: s.backupAutoEnabled === true,
          recipientUserId: String(s.backupRecipientUserId || ''),
          botId: String(s.botId || ''),
        },
      });
    } catch (e) {
      if (typeof logAction === 'function') {
        logAction(
          'Настройки автобэкапа не отправлены в Worker: ' + (e && e.message ? e.message : ''),
          'error',
        );
      }
    }
  }

  function renderBackupSettings() {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    const enabledEl = document.getElementById('set-backup-enabled');
    if (enabledEl) enabledEl.checked = s.backupAutoEnabled === true;

    const select = document.getElementById('set-backup-recipient');
    if (!select) return;
    const selected = String(s.backupRecipientUserId || '');
    const users = typeof allUsers !== 'undefined' && Array.isArray(allUsers) ? allUsers : [];
    select.innerHTML = '';
    const none = document.createElement('option');
    none.value = '';
    none.textContent = '— не выбран —';
    select.appendChild(none);
    users.forEach(function (user) {
      if (!user || !user.ID) return;
      const opt = document.createElement('option');
      opt.value = String(user.ID);
      const fullName = [user.LAST_NAME, user.NAME].filter(Boolean).join(' ');
      opt.textContent =
        fullName || (typeof userNames !== 'undefined' && userNames[user.ID]) || 'ID ' + user.ID;
      select.appendChild(opt);
    });
    select.value = selected;
  }

  global.ZakupkiBackup = {
    buildBackupPayload: buildBackupPayload,
    validateBackupPayload: validateBackupPayload,
    pickImportableFields: pickImportableFields,
    backupFileName: backupFileName,
  };
  global.buildBackupPayload = buildBackupPayload;
  global.validateBackupPayload = validateBackupPayload;
  global.pickImportableFields = pickImportableFields;
  global.exportBackupJson = exportBackupJson;
  global.importBackupJson = importBackupJson;
  global.pushBackupToWorker = pushBackupToWorker;
  global.renderBackupList = renderBackupList;
  global.renderBackupSettings = renderBackupSettings;
  global.downloadBackupFromWorker = downloadBackupFromWorker;
  global.deleteBackupFromWorker = deleteBackupFromWorker;
  global.pushBackupConfigToWorker = pushBackupConfigToWorker;
})(typeof window !== 'undefined' ? window : globalThis);
