/**
 * Синхронизация справочника разделов и направлений закупок с Bitrix24 CRM
 * и общих связей/прав (listDependencies, allowManagersCatalogCreate) через KV.
 *
 * Позволяет не-администраторам (например, менеджерам при включённой опции)
 * добавлять пункты в списки CRM без прав администратора в Bitrix24, используя
 * серверный секрет env.BITRIX_WEBHOOK_URL.
 */

import { isAllowedInvoiceHost, parseExtraHosts } from './invoice-file.mjs';
import { verifyBitrixCaller } from './auth.mjs';

const BITRIX_REST_TIMEOUT_MS = 15000;
const CATALOG_VALUE_MAX_LEN = 120;

export function toUpperFieldName(code) {
  const raw = String(code || '').trim();
  if (!raw) return '';
  if (/^UF_CRM_/i.test(raw)) return raw.toUpperCase();
  const match = raw.match(/^ufCrm(\d+)_(.+)$/i);
  if (match) return `UF_CRM_${match[1]}_${match[2].toUpperCase()}`;
  return raw.toUpperCase();
}

export function extractCrmEntityId(fieldCode) {
  const upper = toUpperFieldName(fieldCode);
  const match = upper.match(/^UF_CRM_(\d+)_/);
  return match ? `CRM_${match[1]}` : '';
}

export function validateWebhookUrl(raw, extraHosts) {
  let parsed;
  try {
    parsed = new URL(String(raw || '').trim());
  } catch (e) {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;
  if (!isAllowedInvoiceHost(parsed.hostname, extraHosts)) return null;
  if (!/^\/rest\/\d+\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)) return null;
  const basePath = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
  return `${parsed.origin}${basePath}`;
}

export function normalizePortalHost(raw) {
  const text = String(raw || '').trim().toLowerCase();
  if (!text) return '';
  try {
    const u = text.includes('://') ? new URL(text) : new URL(`https://${text}`);
    return u.hostname.toLowerCase();
  } catch (e) {
    return '';
  }
}

export function buildCatalogKvKey(portalHost, entityTypeId) {
  const host = normalizePortalHost(portalHost) || 'default';
  const eid = Number(entityTypeId) > 0 ? Math.floor(Number(entityTypeId)) : 1072;
  return `catalog:v1:${host}:${eid}`;
}

export function sanitizeDependencies(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const entries = Object.entries(raw).slice(0, 250);
  for (const [secId, list] of entries) {
    const key = String(secId || '').trim();
    if (!key || !Array.isArray(list)) continue;
    const seen = new Set();
    const cleaned = [];
    for (const dirId of list) {
      const val = String(dirId || '').trim();
      if (!val || seen.has(val)) continue;
      seen.add(val);
      cleaned.push(val);
    }
    out[key] = cleaned;
  }
  return out;
}

export function normalizeCatalogSharedState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    listDependencies: sanitizeDependencies(src.listDependencies),
    allowManagersCatalogCreate: Boolean(src.allowManagersCatalogCreate),
    updatedAt: Number(src.updatedAt) > 0 ? Number(src.updatedAt) : 0,
  };
}

export function buildNextEnumPayload(currentEnum, newValue) {
  const normalizedTarget = String(newValue || '')
    .trim()
    .replace(/\s+/g, ' ');
  const list = Array.isArray(currentEnum) ? currentEnum : [];
  const lowerTarget = normalizedTarget.toLowerCase();

  let maxSort = 0;
  const existingSanitized = [];
  let duplicate = null;

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const val = String(item.value ?? item.VALUE ?? '').trim();
    const id = item.id ?? item.ID;
    const sortNum = Number(item.sort ?? item.SORT) || 0;
    if (sortNum > maxSort) maxSort = sortNum;

    if (val.replace(/\s+/g, ' ').toLowerCase() === lowerTarget) {
      duplicate = { ID: String(id ?? ''), VALUE: val };
    }

    const entry = {
      value: val,
      def: String(item.def ?? item.DEF ?? 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
      sort: sortNum || (existingSanitized.length + 1) * 100,
    };
    if (id !== undefined && id !== null && String(id) !== '') entry.id = id;
    if (item.xmlId || item.XML_ID) entry.xmlId = item.xmlId || item.XML_ID;
    existingSanitized.push(entry);
  }

  if (duplicate) {
    return { duplicate, enumPayload: existingSanitized };
  }

  return {
    duplicate: null,
    enumPayload: [
      ...existingSanitized,
      {
        value: normalizedTarget,
        def: 'N',
        sort: maxSort > 0 ? maxSort + 100 : (existingSanitized.length + 1) * 100,
      },
    ],
  };
}

export function buildFilteredEnumPayload(currentEnum, itemIdToDelete) {
  const targetId = String(itemIdToDelete ?? '').trim();
  const list = Array.isArray(currentEnum) ? currentEnum : [];
  const next = [];
  let removed = null;

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const val = String(item.value ?? item.VALUE ?? '').trim();
    const id = item.id ?? item.ID;
    const idStr = id !== undefined && id !== null ? String(id) : '';
    const sortNum = Number(item.sort ?? item.SORT) || 0;
    if (targetId && idStr === targetId) {
      removed = { ID: idStr, VALUE: val };
      continue;
    }
    const entry = {
      value: val,
      def: String(item.def ?? item.DEF ?? 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
      sort: sortNum || (next.length + 1) * 100,
    };
    if (idStr) entry.id = id;
    if (item.xmlId || item.XML_ID) entry.xmlId = item.xmlId || item.XML_ID;
    next.push(entry);
  }

  return { removed, enumPayload: next };
}

function jsonResp(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
  });
}

async function callBitrixWebhook(webhookBase, method, params, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BITRIX_REST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${webhookBase}${method}.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {}),
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = null;
    }
    if (!res.ok || (data && data.error)) {
      const msg =
        (data && (data.error_description || data.error)) ||
        `Bitrix24 HTTP ${res.status}`;
      const err = new Error(String(msg));
      err.status = res.status;
      err.bitrixError = data && data.error;
      throw err;
    }
    return data ? data.result : null;
  } finally {
    clearTimeout(timer);
  }
}

async function findFieldConfig(webhookBase, fieldCode, fetchImpl) {
  const upperName = toUpperFieldName(fieldCode);
  const entityId = extractCrmEntityId(upperName);
  const attempts = [];
  if (entityId) {
    attempts.push({ moduleId: 'crm', filter: { entityId, fieldName: upperName } });
  }
  attempts.push({ moduleId: 'crm', filter: { fieldName: upperName } });

  for (const params of attempts) {
    const listRes = await callBitrixWebhook(webhookBase, 'userfieldconfig.list', params, fetchImpl);
    const fields = listRes && Array.isArray(listRes.fields) ? listRes.fields : [];
    const hit =
      fields.find((f) => String(f.fieldName || '').toUpperCase() === upperName) || fields[0];
    if (hit && hit.id) {
      const fullRes = await callBitrixWebhook(
        webhookBase,
        'userfieldconfig.get',
        { moduleId: 'crm', id: hit.id },
        fetchImpl,
      );
      return (fullRes && fullRes.field) || hit;
    }
  }
  return null;
}

async function readKvShared(env, kvKey) {
  if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
    return normalizeCatalogSharedState(null);
  }
  try {
    const raw = await env.CAPTURES.get(kvKey, 'json');
    return normalizeCatalogSharedState(raw);
  } catch (e) {
    return normalizeCatalogSharedState(null);
  }
}

async function writeKvShared(env, kvKey, shared) {
  if (!env || !env.CAPTURES || typeof env.CAPTURES.put !== 'function') return;
  await env.CAPTURES.put(kvKey, JSON.stringify(normalizeCatalogSharedState(shared)));
}

async function checkAuth(request, body, env, webhookBase, portalHost, fetchImpl) {
  const caller = await verifyBitrixCaller(request, env, {
    allowCatalogToken: true,
    checkAdminFlag: true,
    body,
    fetchImpl,
  });
  if (!caller.ok) return caller;

  if (caller.portalHost && portalHost && caller.portalHost !== portalHost) {
    return { ok: false, status: 403, error: 'Домен портала не совпадает с текущей сессией' };
  }
  if (webhookBase && portalHost) {
    const webhookHost = new URL(webhookBase).hostname.toLowerCase();
    if (webhookHost !== portalHost) {
      return { ok: false, status: 403, error: 'Домен портала не совпадает с настроенным вебхуком' };
    }
  }
  return caller;
}

export async function handleCrmCatalog(request, env, corsHeaders, fetchImpl = fetch) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return jsonResp({ error: 'Invalid JSON' }, 400, corsHeaders);
  }

  const action = String((body && body.action) || 'status').trim();
  const entityTypeId = Number(body && body.entityTypeId) > 0 ? Math.floor(Number(body.entityTypeId)) : 1072;
  const portalHost = normalizePortalHost(body && body.portalHost);
  const extraHosts = parseExtraHosts(env && env.PORTAL_HOSTS);
  const webhookBase = validateWebhookUrl(env && env.BITRIX_WEBHOOK_URL, extraHosts);

  const auth = await checkAuth(request, body, env, webhookBase, portalHost, fetchImpl);
  if (!auth.ok) return jsonResp({ error: auth.error }, auth.status, corsHeaders);

  const effectiveHost =
    portalHost || auth.portalHost || (webhookBase ? new URL(webhookBase).hostname.toLowerCase() : 'default');
  const kvKey = buildCatalogKvKey(effectiveHost, entityTypeId);

  if (action === 'status') {
    const shared = await readKvShared(env, kvKey);
    return jsonResp(
      {
        ok: true,
        webhookConfigured: Boolean(webhookBase),
        portalHost: effectiveHost,
        shared,
      },
      200,
      corsHeaders,
    );
  }

  if (action === 'get_shared') {
    const shared = await readKvShared(env, kvKey);
    let fields = null;
    if (body && body.withFields && webhookBase) {
      try {
        const crmRes = await callBitrixWebhook(
          webhookBase,
          'crm.item.fields',
          { entityTypeId },
          fetchImpl,
        );
        fields = (crmRes && crmRes.fields) || crmRes || null;
      } catch (e) {
        return jsonResp({ ok: true, shared, fieldsError: e.message }, 200, corsHeaders);
      }
    }
    return jsonResp({ ok: true, shared, fields }, 200, corsHeaders);
  }

  if (action === 'save_shared') {
    if (!auth.isAdmin) {
      return jsonResp(
        { error: 'Изменение общих настроек справочника доступно только администратору' },
        403,
        corsHeaders,
      );
    }
    const nextShared = normalizeCatalogSharedState({
      listDependencies: body && body.listDependencies,
      allowManagersCatalogCreate: body && body.allowManagersCatalogCreate,
      updatedAt: Date.now(),
    });
    await writeKvShared(env, kvKey, nextShared);
    return jsonResp({ ok: true, shared: nextShared }, 200, corsHeaders);
  }

  if (action === 'add_enum') {
    const shared = await readKvShared(env, kvKey);
    if (!auth.isAdmin && !shared.allowManagersCatalogCreate) {
      return jsonResp(
        { error: 'Добавление пунктов в справочник запрещено политикой портала' },
        403,
        corsHeaders,
      );
    }
    if (!webhookBase) {
      return jsonResp(
        {
          error:
            'На сервере Worker не задан секрет BITRIX_WEBHOOK_URL. Администратор должен добавить пункт или прописать входящий вебхук в Worker.',
          code: 'WEBHOOK_NOT_CONFIGURED',
        },
        503,
        corsHeaders,
      );
    }

    const fieldCode = String((body && body.fieldCode) || '').trim();
    const value = String((body && body.value) || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (!fieldCode) return jsonResp({ error: 'Не указан код поля CRM' }, 400, corsHeaders);
    if (!/^(?:ufCrm\d+_|UF_CRM_\d+_)/i.test(fieldCode)) {
      return jsonResp({ error: 'Недопустимый код поля CRM' }, 400, corsHeaders);
    }
    if (!value) return jsonResp({ error: 'Введите название значения' }, 400, corsHeaders);
    if (value.length > CATALOG_VALUE_MAX_LEN) {
      return jsonResp(
        { error: `Название слишком длинное (максимум ${CATALOG_VALUE_MAX_LEN} символов)` },
        400,
        corsHeaders,
      );
    }

    try {
      const cfg = await findFieldConfig(webhookBase, fieldCode, fetchImpl);
      if (!cfg || !cfg.id) {
        return jsonResp(
          { error: `Не найдена конфигурация поля ${toUpperFieldName(fieldCode)} в CRM` },
          404,
          corsHeaders,
        );
      }
      if (cfg.userTypeId && String(cfg.userTypeId).toLowerCase() !== 'enumeration') {
        return jsonResp(
          { error: `Поле ${toUpperFieldName(fieldCode)} не является списком (enumeration)` },
          400,
          corsHeaders,
        );
      }

      const { duplicate, enumPayload } = buildNextEnumPayload(cfg.enum, value);
      let alreadyExists = Boolean(duplicate);

      if (!alreadyExists) {
        await callBitrixWebhook(
          webhookBase,
          'userfieldconfig.update',
          {
            moduleId: 'crm',
            id: cfg.id,
            field: {
              userTypeId: 'enumeration',
              enum: enumPayload,
            },
          },
          fetchImpl,
        );
      }

      const crmRes = await callBitrixWebhook(
        webhookBase,
        'crm.item.fields',
        { entityTypeId },
        fetchImpl,
      );
      const fields = (crmRes && crmRes.fields) || crmRes || {};
      const targetDef =
        fields[fieldCode] ||
        Object.values(fields).find(
          (f) => toUpperFieldName((f && f.upperName) || '') === toUpperFieldName(fieldCode),
        );
      const items = (targetDef && Array.isArray(targetDef.items) && targetDef.items) || [];
      const lowerVal = value.toLowerCase();
      const matchedItems = items.filter(
        (it) =>
          String((it && it.VALUE) || '')
            .trim()
            .replace(/\s+/g, ' ')
            .toLowerCase() === lowerVal,
      );
      const createdItem = matchedItems.length
        ? matchedItems[matchedItems.length - 1]
        : duplicate;

      const latestShared = await readKvShared(env, kvKey);
      const bindSectionId = String((body && body.bindToSectionId) || '').trim();
      if (bindSectionId && createdItem && createdItem.ID) {
        const currentForSection = latestShared.listDependencies[bindSectionId] || [];
        const idStr = String(createdItem.ID);
        if (body.forceBind || currentForSection.length > 0) {
          if (!currentForSection.includes(idStr)) {
            latestShared.listDependencies[bindSectionId] = [...currentForSection, idStr];
            latestShared.updatedAt = Date.now();
            await writeKvShared(env, kvKey, latestShared);
          }
        }
      }

      return jsonResp(
        {
          ok: true,
          alreadyExists,
          fieldCode,
          item: createdItem || { ID: '', VALUE: value },
          fieldItems: items,
          fields,
          shared: latestShared,
        },
        200,
        corsHeaders,
      );
    } catch (e) {
      return jsonResp(
        { error: `Ошибка Bitrix24 CRM: ${e.message}` },
        e.status && e.status >= 400 ? e.status : 502,
        corsHeaders,
      );
    }
  }

  if (action === 'delete_enum') {
    if (!auth.isAdmin) {
      return jsonResp(
        { error: 'Удаление пунктов справочника доступно только администратору' },
        403,
        corsHeaders,
      );
    }
    if (!webhookBase) {
      return jsonResp(
        {
          error: 'На сервере Worker не задан секрет BITRIX_WEBHOOK_URL.',
          code: 'WEBHOOK_NOT_CONFIGURED',
        },
        503,
        corsHeaders,
      );
    }
    const fieldCode = String((body && body.fieldCode) || '').trim();
    const itemId = String((body && body.itemId) || '').trim();
    const kind = body && body.kind === 'section' ? 'section' : 'direction';
    if (!fieldCode || !itemId) {
      return jsonResp({ error: 'Не указаны fieldCode и itemId для удаления' }, 400, corsHeaders);
    }
    if (!/^(?:ufCrm\d+_|UF_CRM_\d+_)/i.test(fieldCode)) {
      return jsonResp({ error: 'Недопустимый код поля CRM' }, 400, corsHeaders);
    }
    try {
      const cfg = await findFieldConfig(webhookBase, fieldCode, fetchImpl);
      if (!cfg || !cfg.id) {
        return jsonResp(
          { error: `Не найдена конфигурация поля ${toUpperFieldName(fieldCode)} в CRM` },
          404,
          corsHeaders,
        );
      }
      if (cfg.userTypeId && String(cfg.userTypeId).toLowerCase() !== 'enumeration') {
        return jsonResp(
          { error: `Поле ${toUpperFieldName(fieldCode)} не является списком (enumeration)` },
          400,
          corsHeaders,
        );
      }
      const { removed, enumPayload } = buildFilteredEnumPayload(cfg.enum, itemId);
      if (!removed) {
        return jsonResp({ error: 'Пункт не найден в списке CRM' }, 404, corsHeaders);
      }
      if (enumPayload.length === 0) {
        return jsonResp(
          { error: 'Нельзя удалить последний оставшийся пункт списка в CRM' },
          400,
          corsHeaders,
        );
      }
      await callBitrixWebhook(
        webhookBase,
        'userfieldconfig.update',
        {
          moduleId: 'crm',
          id: cfg.id,
          field: {
            userTypeId: 'enumeration',
            enum: enumPayload,
          },
        },
        fetchImpl,
      );
      const crmRes = await callBitrixWebhook(
        webhookBase,
        'crm.item.fields',
        { entityTypeId },
        fetchImpl,
      );
      const fields = (crmRes && crmRes.fields) || crmRes || {};
      const shared = await readKvShared(env, kvKey);
      if (kind === 'section') {
        delete shared.listDependencies[itemId];
      } else {
        Object.keys(shared.listDependencies).forEach((secId) => {
          shared.listDependencies[secId] = (shared.listDependencies[secId] || []).filter(
            (id) => String(id) !== itemId,
          );
        });
      }
      shared.updatedAt = Date.now();
      await writeKvShared(env, kvKey, shared);
      return jsonResp({ ok: true, removed, fields, shared }, 200, corsHeaders);
    } catch (e) {
      return jsonResp(
        { error: `Ошибка удаления в Bitrix24 CRM: ${e.message}` },
        e.status && e.status >= 400 ? e.status : 502,
        corsHeaders,
      );
    }
  }

  return jsonResp({ error: 'Неизвестное действие /crm/catalog' }, 400, corsHeaders);
}
