// js/api/catalog.js — Создание и CRM-синхронизация разделов и направлений закупок

(function () {
  'use strict';

  const DEFAULT_CATALOG_WORKER_URLS = [
    'https://zakupki-proxy.artemgvardin1.workers.dev',
    'https://zakupki-proxy.pages.dev',
  ];

  let _lastWorkerCatalogStatus = null;

  function toUpperFieldName(code) {
    const raw = String(code || '').trim();
    if (!raw) return '';
    if (/^UF_CRM_/i.test(raw)) return raw.toUpperCase();
    const match = raw.match(/^ufCrm(\d+)_(.+)$/i);
    if (match) return 'UF_CRM_' + match[1] + '_' + match[2].toUpperCase();
    return raw.toUpperCase();
  }

  function extractCrmEntityId(fieldCode) {
    const upper = toUpperFieldName(fieldCode);
    const match = upper.match(/^UF_CRM_(\d+)_/);
    return match ? 'CRM_' + match[1] : '';
  }

  function buildCatalogEnumPayload(currentEnum, newValue) {
    const normalizedTarget = String(newValue || '')
      .trim()
      .replace(/\s+/g, ' ');
    const list = Array.isArray(currentEnum) ? currentEnum : [];
    const lowerTarget = normalizedTarget.toLowerCase();

    let maxSort = 0;
    const existingSanitized = [];
    let duplicate = null;

    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const rawVal = item.value !== undefined ? item.value : item.VALUE;
      const val = String(rawVal || '').trim();
      const id = item.id !== undefined ? item.id : item.ID;
      const rawSort = item.sort !== undefined ? item.sort : item.SORT;
      const sortNum = Number(rawSort) || 0;
      if (sortNum > maxSort) maxSort = sortNum;

      if (val.replace(/\s+/g, ' ').toLowerCase() === lowerTarget) {
        duplicate = { ID: String(id !== undefined && id !== null ? id : ''), VALUE: val };
      }

      const rawDef = item.def !== undefined ? item.def : item.DEF;
      const entry = {
        value: val,
        def: String(rawDef || 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
        sort: sortNum || (existingSanitized.length + 1) * 100,
      };
      if (id !== undefined && id !== null && String(id) !== '') entry.id = id;
      if (item.xmlId || item.XML_ID) entry.xmlId = item.xmlId || item.XML_ID;
      existingSanitized.push(entry);
    }

    if (duplicate) {
      return { duplicate: duplicate, enumPayload: existingSanitized };
    }

    existingSanitized.push({
      value: normalizedTarget,
      def: 'N',
      sort: maxSort > 0 ? maxSort + 100 : (existingSanitized.length + 1) * 100,
    });
    return { duplicate: null, enumPayload: existingSanitized };
  }

  function resolveCatalogFieldCode(kind) {
    if (typeof actualFields !== 'object' || !actualFields) return '';
    return kind === 'section' ? actualFields.section || '' : actualFields.direction || '';
  }

  function getCatalogPortalHost() {
    if (typeof getPortalDomain !== 'function') return '';
    const domain = getPortalDomain();
    if (!domain) return '';
    try {
      return new URL(domain).hostname.toLowerCase();
    } catch (e) {
      return String(domain)
        .replace(/^https?:\/\//i, '')
        .split('/')[0]
        .toLowerCase();
    }
  }

  function canCreateCatalogEntry() {
    const isRealAdmin =
      typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin === true;
    if (isRealAdmin) return true;
    const role = typeof currentRole !== 'undefined' ? String(currentRole) : '';
    if (role === 'admin') return true;
    const allowManagers =
      typeof settings !== 'undefined' && settings && Boolean(settings.allowManagersCatalogCreate);
    if (!allowManagers) return false;
    return role === 'manager' || role === 'head' || role === 'econ';
  }

  function findLocalCatalogDuplicate(fieldCode, value) {
    const def = typeof fieldDefs === 'object' && fieldDefs ? fieldDefs[fieldCode] : null;
    if (!def || !Array.isArray(def.items)) return null;
    const norm = String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
    if (!norm) return null;
    const match = def.items.find(
      (it) =>
        String((it && it.VALUE) || '')
          .trim()
          .replace(/\s+/g, ' ')
          .toLowerCase() === norm,
    );
    return match ? { ID: String(match.ID || ''), VALUE: String(match.VALUE || '') } : null;
  }

  function persistFieldDefsToCache() {
    if (typeof CACHE_KEY === 'undefined' || typeof fieldDefs !== 'object' || !fieldDefs) return;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      parsed.fieldDefs = fieldDefs;
      localStorage.setItem(CACHE_KEY, JSON.stringify(parsed));
    } catch (e) {}
  }

  function applyFieldDefsFromSource(nextFields) {
    if (!nextFields || typeof nextFields !== 'object') return;
    if (typeof fieldDefs !== 'object' || !fieldDefs) return;
    Object.keys(nextFields).forEach(function (k) {
      if (nextFields[k]) fieldDefs[k] = nextFields[k];
    });
    persistFieldDefsToCache();
  }

  function applySharedStateFromServer(shared) {
    if (!shared || typeof shared !== 'object' || typeof settings !== 'object' || !settings) {
      return false;
    }
    const serverTs = Number(shared.updatedAt) || 0;
    const localTs = Number(settings.catalogUpdatedAt) || 0;
    if (!serverTs || serverTs <= localTs) return false;

    if (shared.listDependencies && typeof shared.listDependencies === 'object') {
      settings.listDependencies = shared.listDependencies;
    }
    if (typeof shared.allowManagersCatalogCreate === 'boolean') {
      settings.allowManagersCatalogCreate = shared.allowManagersCatalogCreate;
    }
    settings.catalogUpdatedAt = serverTs;
    try {
      localStorage.setItem('purchase_settings_backup', JSON.stringify(settings));
    } catch (e) {}
    return true;
  }

  function saveDependenciesLocallyAndPersist(sectionId, directionId, forceBind) {
    if (typeof settings !== 'object' || !settings) return;
    settings.listDependencies = settings.listDependencies || {};
    const secKey = String(sectionId || '').trim();
    const dirKey = String(directionId || '').trim();
    let changed = false;
    if (secKey && dirKey) {
      const currentList = Array.isArray(settings.listDependencies[secKey])
        ? settings.listDependencies[secKey].map(String)
        : [];
      if ((forceBind || currentList.length > 0) && currentList.indexOf(dirKey) === -1) {
        settings.listDependencies[secKey] = currentList.concat([dirKey]);
        changed = true;
      }
    }
    if (changed) {
      settings.catalogUpdatedAt = Date.now();
    }
    if (typeof saveSettingsToBoth === 'function') {
      saveSettingsToBoth();
    } else {
      try {
        localStorage.setItem('purchase_settings_backup', JSON.stringify(settings));
      } catch (e) {}
    }
  }

  async function callWorkerCatalog(payload) {
    const authHeaders =
      typeof window !== 'undefined' && typeof window.getWorkerAuthHeaders === 'function'
        ? window.getWorkerAuthHeaders()
        : {};
    const reqInit = {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders || {}),
      body: JSON.stringify(payload || {}),
    };
    let response = null;
    if (typeof window.zakupkiWorkerFetch === 'function') {
      response = await window.zakupkiWorkerFetch('/crm/catalog', reqInit, 15000);
    } else {
      const bases = window.LINK_PARSER_WORKER_URL
        ? [window.LINK_PARSER_WORKER_URL]
        : DEFAULT_CATALOG_WORKER_URLS;
      let lastErr = null;
      for (let i = 0; i < bases.length; i += 1) {
        try {
          const res = await fetch(String(bases[i]).replace(/\/+$/, '') + '/crm/catalog', reqInit);
          if (res.status < 500 || i === bases.length - 1) {
            response = res;
            break;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      if (!response) throw lastErr || new Error('Нет связи с Worker');
    }
    const data = await response.json().catch(function () {
      return null;
    });
    if (!response.ok) {
      const err = new Error(
        (data && data.error) || 'Ошибка сервера Worker HTTP ' + response.status,
      );
      err.status = response.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  function bx24CallAsync(method, params) {
    return new Promise(function (resolve, reject) {
      if (typeof bx24CallWithTimeout !== 'function') {
        reject(new Error('BX24 API недоступен'));
        return;
      }
      bx24CallWithTimeout(method, params, function (res, timeoutError) {
        if (timeoutError) {
          reject(new Error('Таймаут запроса ' + method));
          return;
        }
        if (!res) {
          reject(new Error('Пустой ответ от ' + method));
          return;
        }
        if (typeof res.error === 'function' && res.error()) {
          const msg =
            typeof getApiErrorMessage === 'function'
              ? getApiErrorMessage(res)
              : String(res.error());
          const err = new Error(msg);
          err.bitrixError = String(res.error());
          reject(err);
          return;
        }
        resolve(typeof res.data === 'function' ? res.data() : res);
      });
    });
  }

  async function findCrmFieldConfigViaBx24(fieldCode) {
    const upperName = toUpperFieldName(fieldCode);
    const entityId = extractCrmEntityId(upperName);
    const attempts = [];
    if (entityId)
      attempts.push({ moduleId: 'crm', filter: { entityId: entityId, fieldName: upperName } });
    attempts.push({ moduleId: 'crm', filter: { fieldName: upperName } });

    for (let i = 0; i < attempts.length; i += 1) {
      const listData = await bx24CallAsync('userfieldconfig.list', attempts[i]);
      const fields = listData && Array.isArray(listData.fields) ? listData.fields : [];
      const hit =
        fields.find(function (f) {
          return String((f && f.fieldName) || '').toUpperCase() === upperName;
        }) || fields[0];
      if (hit && hit.id) {
        const fullData = await bx24CallAsync('userfieldconfig.get', {
          moduleId: 'crm',
          id: hit.id,
        });
        return (fullData && fullData.field) || hit;
      }
    }
    return null;
  }

  async function refreshFieldDefsFromCrmViaBx24() {
    const resData = await bx24CallAsync('crm.item.fields', {
      entityTypeId: typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : 1072,
    });
    const nextFields = (resData && resData.fields) || resData || {};
    applyFieldDefsFromSource(nextFields);
    return nextFields;
  }

  async function addEnumViaBx24(fieldCode, value, bindToSectionId, forceBind) {
    const cfg = await findCrmFieldConfigViaBx24(fieldCode);
    if (!cfg || !cfg.id) {
      throw new Error('Поле ' + toUpperFieldName(fieldCode) + ' не найдено в настройках CRM');
    }
    const built = buildCatalogEnumPayload(cfg.enum, value);
    const alreadyExists = Boolean(built.duplicate);

    if (!alreadyExists) {
      await bx24CallAsync('userfieldconfig.update', {
        moduleId: 'crm',
        id: cfg.id,
        field: {
          userTypeId: 'enumeration',
          enum: built.enumPayload,
        },
      });
    }

    const freshFields = await refreshFieldDefsFromCrmViaBx24();
    const targetDef =
      freshFields[fieldCode] || (typeof fieldDefs === 'object' ? fieldDefs[fieldCode] : null);
    const itemsList = (targetDef && Array.isArray(targetDef.items) && targetDef.items) || [];
    const norm = String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
    const matches = itemsList.filter(function (it) {
      return (
        String((it && it.VALUE) || '')
          .trim()
          .replace(/\s+/g, ' ')
          .toLowerCase() === norm
      );
    });
    const createdItem = matches.length ? matches[matches.length - 1] : built.duplicate;

    if (bindToSectionId && createdItem && createdItem.ID) {
      saveDependenciesLocallyAndPersist(bindToSectionId, createdItem.ID, forceBind);
    } else if (!alreadyExists) {
      settings.catalogUpdatedAt = Date.now();
      if (typeof saveSettingsToBoth === 'function') saveSettingsToBoth();
    }

    // Фоново обновляем общую копию связей в Worker KV, чтобы менеджеры тоже увидели изменения.
    pushCatalogSharedSettingsToWorker().catch(function () {
      /* optional background sync */
    });

    return {
      ok: true,
      alreadyExists: alreadyExists,
      item: createdItem || { ID: '', VALUE: value },
      fields: freshFields,
    };
  }

  function refreshCatalogUiAfterChange(opts) {
    const options = opts || {};
    const secSelect = document.getElementById('create-section');
    const dirSelect = document.getElementById('create-direction');
    if (secSelect && typeof window.populateCreateSection === 'function') {
      const prevSec =
        options.selectedSectionId !== undefined ? options.selectedSectionId : secSelect.value;
      const prevDir =
        options.selectedDirectionId !== undefined
          ? options.selectedDirectionId
          : dirSelect
            ? dirSelect.value
            : '';
      window.populateCreateSection();
      if (prevSec) {
        secSelect.value = String(prevSec);
        if (typeof window.updateDirectionsCreate === 'function') {
          window.updateDirectionsCreate(prevDir ? String(prevDir) : null);
        }
      }
      if (typeof window.syncCreateCatalogButtons === 'function') {
        window.syncCreateCatalogButtons();
      }
    }
    if (typeof window.renderListDependencies === 'function') {
      window.renderListDependencies();
    }
    if (typeof window.render === 'function') {
      window.render();
    }
  }

  async function addCatalogEntry(opts) {
    const kind = opts && opts.kind === 'section' ? 'section' : 'direction';
    const value = String((opts && opts.value) || '')
      .trim()
      .replace(/\s+/g, ' ');
    const bindToSectionId = opts && opts.bindToSectionId ? String(opts.bindToSectionId).trim() : '';
    const forceBind = Boolean(opts && opts.forceBind);

    if (!canCreateCatalogEntry()) {
      throw new Error('Добавление разделов и направлений запрещено настройками прав');
    }
    if (!value) {
      throw new Error('Введите название');
    }
    const fieldCode = resolveCatalogFieldCode(kind);
    if (!fieldCode) {
      throw new Error(
        'Не сопоставлено поле CRM для ' + (kind === 'section' ? 'раздела' : 'направления'),
      );
    }

    const localDup = findLocalCatalogDuplicate(fieldCode, value);
    if (localDup) {
      if (kind === 'direction' && bindToSectionId && localDup.ID) {
        saveDependenciesLocallyAndPersist(bindToSectionId, localDup.ID, forceBind);
        pushCatalogSharedSettingsToWorker().catch(function () {});
      }
      refreshCatalogUiAfterChange({
        selectedSectionId: kind === 'section' ? localDup.ID : undefined,
        selectedDirectionId: kind === 'direction' ? localDup.ID : undefined,
      });
      return { ok: true, alreadyExists: true, item: localDup };
    }

    const isRealAdmin =
      typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin === true;
    let result = null;

    if (isRealAdmin && typeof BX24 !== 'undefined') {
      try {
        result = await addEnumViaBx24(
          fieldCode,
          value,
          kind === 'direction' ? bindToSectionId : '',
          forceBind,
        );
      } catch (bxErr) {
        const msg = String((bxErr && (bxErr.bitrixError || bxErr.message)) || '');
        if (!/ACCESS_DENIED|insufficient|доступ/i.test(msg)) {
          throw bxErr;
        }
      }
    }

    if (!result) {
      const workerRes = await callWorkerCatalog({
        action: 'add_enum',
        portalHost: getCatalogPortalHost(),
        entityTypeId: typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : 1072,
        fieldCode: fieldCode,
        value: value,
        bindToSectionId: kind === 'direction' ? bindToSectionId : '',
        forceBind: forceBind,
      });
      if (workerRes && workerRes.fields) {
        applyFieldDefsFromSource(workerRes.fields);
      }
      if (workerRes && workerRes.shared) {
        applySharedStateFromServer(workerRes.shared);
      }
      if (
        kind === 'direction' &&
        bindToSectionId &&
        workerRes &&
        workerRes.item &&
        workerRes.item.ID
      ) {
        saveDependenciesLocallyAndPersist(bindToSectionId, workerRes.item.ID, forceBind);
      }
      result = workerRes;
    }

    if (typeof logAction === 'function') {
      logAction(
        (kind === 'section' ? 'Раздел «' : 'Направление «') + value + '» синхронизирован(о) с CRM',
        'success',
      );
    }

    refreshCatalogUiAfterChange({
      selectedSectionId:
        kind === 'section' && result && result.item && result.item.ID ? result.item.ID : undefined,
      selectedDirectionId:
        kind === 'direction' && result && result.item && result.item.ID
          ? result.item.ID
          : undefined,
    });

    return result;
  }

  async function pushCatalogSharedSettingsToWorker() {
    if (typeof settings !== 'object' || !settings) return null;
    try {
      const res = await callWorkerCatalog({
        action: 'save_shared',
        portalHost: getCatalogPortalHost(),
        entityTypeId: typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : 1072,
        listDependencies: settings.listDependencies || {},
        allowManagersCatalogCreate: Boolean(settings.allowManagersCatalogCreate),
      });
      if (res && res.shared && res.shared.updatedAt) {
        settings.catalogUpdatedAt = res.shared.updatedAt;
      }
      return res;
    } catch (e) {
      return null;
    }
  }

  async function syncCatalogFromCrm(opts) {
    const notify = Boolean(opts && opts.notify);
    const isRealAdmin =
      typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin === true;

    let refreshedFromBx24 = false;
    if (isRealAdmin && typeof BX24 !== 'undefined') {
      try {
        await refreshFieldDefsFromCrmViaBx24();
        refreshedFromBx24 = true;
      } catch (e) {
        if (notify && typeof showToast === 'function') {
          showToast('Не удалось обновить поля из CRM: ' + e.message, 'error');
        }
      }
    }

    try {
      const statusOrShared = await callWorkerCatalog({
        action: 'get_shared',
        portalHost: getCatalogPortalHost(),
        entityTypeId: typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : 1072,
        withFields: !refreshedFromBx24,
      });
      if (statusOrShared && statusOrShared.fields) {
        applyFieldDefsFromSource(statusOrShared.fields);
      }
      if (statusOrShared && statusOrShared.shared) {
        const merged = applySharedStateFromServer(statusOrShared.shared);
        if (merged && isRealAdmin && typeof saveSettingsToBoth === 'function') {
          saveSettingsToBoth();
        }
      }
    } catch (e) {
      /* Worker может быть оффлайн или без вебхука */
    }

    try {
      const st = await callWorkerCatalog({
        action: 'status',
        portalHost: getCatalogPortalHost(),
        entityTypeId: typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : 1072,
      });
      _lastWorkerCatalogStatus = st || null;
    } catch (e) {
      _lastWorkerCatalogStatus = { webhookConfigured: false, error: e.message };
    }

    refreshCatalogUiAfterChange();
    if (notify && typeof showToast === 'function') {
      showToast('Разделы и направления синхронизированы с CRM', 'success');
    }
    return _lastWorkerCatalogStatus;
  }

  function getLastWorkerCatalogStatus() {
    return _lastWorkerCatalogStatus;
  }

  function buildFilteredCatalogEnumPayload(currentEnum, itemIdToDelete) {
    const targetId = String(
      itemIdToDelete !== undefined && itemIdToDelete !== null ? itemIdToDelete : '',
    ).trim();
    const list = Array.isArray(currentEnum) ? currentEnum : [];
    const next = [];
    let removed = null;

    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const rawVal = item.value !== undefined ? item.value : item.VALUE;
      const val = String(rawVal || '').trim();
      const id = item.id !== undefined ? item.id : item.ID;
      const idStr = id !== undefined && id !== null ? String(id) : '';
      const rawSort = item.sort !== undefined ? item.sort : item.SORT;
      const sortNum = Number(rawSort) || 0;

      if (targetId && idStr === targetId) {
        removed = { ID: idStr, VALUE: val };
        continue;
      }

      const rawDef = item.def !== undefined ? item.def : item.DEF;
      const entry = {
        value: val,
        def: String(rawDef || 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
        sort: sortNum || (next.length + 1) * 100,
      };
      if (idStr) entry.id = id;
      if (item.xmlId || item.XML_ID) entry.xmlId = item.xmlId || item.XML_ID;
      next.push(entry);
    }

    return { removed: removed, enumPayload: next };
  }

  function cleanupDeletedDependencies(kind, itemId) {
    if (typeof settings !== 'object' || !settings) return;
    settings.listDependencies = settings.listDependencies || {};
    const idStr = String(itemId || '').trim();
    if (!idStr) return;

    if (kind === 'section') {
      delete settings.listDependencies[idStr];
    } else {
      Object.keys(settings.listDependencies).forEach(function (secId) {
        const list = settings.listDependencies[secId];
        if (!Array.isArray(list)) return;
        settings.listDependencies[secId] = list.filter(function (dId) {
          return String(dId) !== idStr;
        });
      });
    }
    settings.catalogUpdatedAt = Date.now();
    if (typeof saveSettingsToBoth === 'function') {
      saveSettingsToBoth();
    } else {
      try {
        localStorage.setItem('purchase_settings_backup', JSON.stringify(settings));
      } catch (e) {}
    }
  }

  async function deleteCatalogEntry(opts) {
    const isRealAdmin =
      typeof actualRoles !== 'undefined' && actualRoles && actualRoles.isAdmin === true;
    if (!isRealAdmin) {
      throw new Error('Удаление разделов и направлений доступно только администратору');
    }

    const kind = opts && opts.kind === 'section' ? 'section' : 'direction';
    const itemId = String((opts && opts.itemId) || '').trim();
    if (!itemId) throw new Error('Не указан ID удаляемого пункта');

    const fieldCode = resolveCatalogFieldCode(kind);
    if (!fieldCode) {
      throw new Error(
        'Не сопоставлено поле CRM для ' + (kind === 'section' ? 'раздела' : 'направления'),
      );
    }

    let result = null;
    if (isRealAdmin && typeof BX24 !== 'undefined') {
      try {
        const cfg = await findCrmFieldConfigViaBx24(fieldCode);
        if (!cfg || !cfg.id) {
          throw new Error('Поле ' + toUpperFieldName(fieldCode) + ' не найдено в настройках CRM');
        }
        const built = buildFilteredCatalogEnumPayload(cfg.enum, itemId);
        if (!built.removed) {
          throw new Error('Пункт не найден в списке CRM');
        }
        if (built.enumPayload.length === 0) {
          throw new Error('Нельзя удалить последний оставшийся пункт списка в CRM');
        }
        await bx24CallAsync('userfieldconfig.update', {
          moduleId: 'crm',
          id: cfg.id,
          field: {
            userTypeId: 'enumeration',
            enum: built.enumPayload,
          },
        });
        const freshFields = await refreshFieldDefsFromCrmViaBx24();
        cleanupDeletedDependencies(kind, itemId);
        pushCatalogSharedSettingsToWorker().catch(function () {});
        result = { ok: true, removed: built.removed, fields: freshFields };
      } catch (bxErr) {
        const msg = String((bxErr && (bxErr.bitrixError || bxErr.message)) || '');
        if (!/ACCESS_DENIED|insufficient|доступ/i.test(msg)) {
          throw bxErr;
        }
      }
    }

    if (!result) {
      const workerRes = await callWorkerCatalog({
        action: 'delete_enum',
        portalHost: getCatalogPortalHost(),
        entityTypeId: typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : 1072,
        fieldCode: fieldCode,
        itemId: itemId,
        kind: kind,
      });
      if (workerRes && workerRes.fields) applyFieldDefsFromSource(workerRes.fields);
      if (workerRes && workerRes.shared) applySharedStateFromServer(workerRes.shared);
      cleanupDeletedDependencies(kind, itemId);
      result = workerRes;
    }

    if (typeof logAction === 'function') {
      const label = (result && result.removed && result.removed.VALUE) || itemId;
      logAction(
        (kind === 'section' ? 'Раздел «' : 'Направление «') + label + '» удалён из CRM',
        'info',
      );
    }

    refreshCatalogUiAfterChange();
    return result;
  }

  window.toUpperFieldName = toUpperFieldName;
  window.extractCrmEntityId = extractCrmEntityId;
  window.buildCatalogEnumPayload = buildCatalogEnumPayload;
  window.buildFilteredCatalogEnumPayload = buildFilteredCatalogEnumPayload;
  window.canCreateCatalogEntry = canCreateCatalogEntry;
  window.addCatalogEntry = addCatalogEntry;
  window.deleteCatalogEntry = deleteCatalogEntry;
  window.syncCatalogFromCrm = syncCatalogFromCrm;
  window.pushCatalogSharedSettingsToWorker = pushCatalogSharedSettingsToWorker;
  window.getLastWorkerCatalogStatus = getLastWorkerCatalogStatus;
})();
