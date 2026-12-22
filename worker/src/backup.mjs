/**
 * Автоматическое еженедельное резервное копирование позиций закупок:
 * хранение копий в KV (ротация до MAX_BACKUPS), уведомление через бота
 * портала Битрикс24 по расписанию (cron).
 */

import { parseExtraHosts, isAllowedInvoiceHost } from './invoice-file.mjs';
import { verifyBitrixCaller } from './auth.mjs';
import { normalizePortalHost, validateWebhookUrl } from './crm-catalog.mjs';

export const MAX_BACKUPS = 5;
const SCHEDULED_MAX_PAGES = 50;
const BITRIX_REST_TIMEOUT_MS = 15000;
const BACKUP_FORMAT = 'zakupki-backup';
const BACKUP_FORMAT_VERSION = 1;

// ---------- ключи KV ----------

export function buildBackupKvKey(portalHost, entityTypeId, backupId) {
  const host = normalizePortalHost(portalHost) || 'default';
  const eid = Number(entityTypeId) > 0 ? Math.floor(Number(entityTypeId)) : 1072;
  return `backup:v1:${host}:${eid}:${backupId}`;
}

export function buildBackupIndexKey(portalHost, entityTypeId) {
  const host = normalizePortalHost(portalHost) || 'default';
  const eid = Number(entityTypeId) > 0 ? Math.floor(Number(entityTypeId)) : 1072;
  return `backup:v1:${host}:${eid}:index`;
}

export function buildBackupConfigKey(portalHost, entityTypeId) {
  const host = normalizePortalHost(portalHost) || 'default';
  const eid = Number(entityTypeId) > 0 ? Math.floor(Number(entityTypeId)) : 1072;
  return `backup:v1:${host}:${eid}:config`;
}

// ---------- нормализация / валидация ----------

export function normalizeBackupConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const recipient = String(src.recipientUserId ?? '').trim();
  const botId = String(src.botId ?? '').trim();
  const dialogId = String(src.dialogId ?? '').trim();
  const entityTypeIdNum = Number(src.entityTypeId);
  const out = {
    enabled: Boolean(src.enabled),
    recipientUserId: /^\d+$/.test(recipient) ? recipient : '',
    botId: /^\d+$/.test(botId) ? botId : '',
    dialogId,
  };
  if (entityTypeIdNum > 0) out.entityTypeId = Math.floor(entityTypeIdNum);
  if (Number(src.updatedAt) > 0) out.updatedAt = Number(src.updatedAt);
  return out;
}

export function validateBackupPayload(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['backup must be an object'] };
  }
  if (raw.format !== BACKUP_FORMAT) errors.push(`format must be "${BACKUP_FORMAT}"`);
  if (raw.formatVersion !== BACKUP_FORMAT_VERSION) {
    errors.push(`formatVersion must be ${BACKUP_FORMAT_VERSION}`);
  }
  const eid = Number(raw.entityTypeId);
  if (!Number.isInteger(eid) || eid <= 0) errors.push('entityTypeId must be a positive integer');
  if (!Array.isArray(raw.items)) errors.push('items must be an array');
  if (raw.settings !== undefined && (raw.settings === null || typeof raw.settings !== 'object' || Array.isArray(raw.settings))) {
    errors.push('settings must be an object when present');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Чистая функция ротации: slots отсортированы от новых к старым по createdAt,
 * оставляем max самых свежих, остальные — на удаление.
 */
export function pruneBackupSlots(slots, max) {
  const limit = Number(max) > 0 ? Math.floor(Number(max)) : MAX_BACKUPS;
  const list = Array.isArray(slots)
    ? slots.filter((s) => s && typeof s === 'object' && s.id != null)
    : [];
  const ordered = list
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const ca = Date.parse(a.s.createdAt) || Number(a.s.createdAt) || 0;
      const cb = Date.parse(b.s.createdAt) || Number(b.s.createdAt) || 0;
      if (ca !== cb) return cb - ca;
      return a.i - b.i;
    })
    .map((x) => x.s);
  const kept = ordered.slice(0, limit);
  const removed = ordered.slice(limit);
  return { kept, removed };
}

// ---------- внутренние хелперы ----------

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
      const err = new Error(
        String((data && (data.error_description || data.error)) || `Bitrix24 HTTP ${res.status}`),
      );
      err.status = res.status;
      err.bitrixError = data && data.error;
      throw err;
    }
    return data ? data.result : null;
  } finally {
    clearTimeout(timer);
  }
}

function byteLengthOf(value) {
  const text = JSON.stringify(value);
  try {
    return new TextEncoder().encode(text).length;
  } catch (e) {
    return text.length;
  }
}

function newBackupId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `b-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Записывает копию в KV с ротацией до MAX_BACKUPS. */
async function storeBackupWithRotation(env, portalHost, entityTypeId, payload) {
  const kv = env && env.CAPTURES;
  if (!kv || typeof kv.put !== 'function') throw new Error('storage-missing');
  const eid = Number(entityTypeId) > 0 ? Math.floor(Number(entityTypeId)) : 1072;
  const id = newBackupId();
  const indexKey = buildBackupIndexKey(portalHost, eid);
  const bodyKey = buildBackupKvKey(portalHost, eid, id);

  const bodyJson = JSON.stringify(payload);
  await kv.put(bodyKey, bodyJson);

  let prev = [];
  try {
    const raw = await kv.get(indexKey, 'json');
    if (Array.isArray(raw)) prev = raw;
  } catch (e) {
    prev = [];
  }

  const slot = {
    id,
    createdAt: payload.createdAt || new Date().toISOString(),
    source: payload.source || 'manual',
    sizeBytes: byteLengthOf(payload),
    itemCount: Array.isArray(payload.items) ? payload.items.length : 0,
  };
  const next = [slot, ...prev];
  const { kept, removed } = pruneBackupSlots(next, MAX_BACKUPS);
  for (const r of removed) {
    try {
      await kv.delete(buildBackupKvKey(portalHost, eid, r.id));
    } catch (e) {
      // удаление устаревшей копии не критично
    }
  }
  await kv.put(indexKey, JSON.stringify(kept));
  return { slot, slots: kept, pruned: removed.map((r) => r.id) };
}

async function readConfig(env, portalHost, entityTypeId) {
  if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
    return normalizeBackupConfig(null);
  }
  try {
    const raw = await env.CAPTURES.get(buildBackupConfigKey(portalHost, entityTypeId), 'json');
    return normalizeBackupConfig(raw);
  } catch (e) {
    return normalizeBackupConfig(null);
  }
}

// ---------- HTTP-обработчик /backup ----------

const ADMIN_ACTIONS = new Set(['create', 'list', 'download', 'delete', 'save_config']);

export async function handleBackup(request, env, corsHeaders, fetchImpl = fetch) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return jsonResp({ error: 'Invalid JSON' }, 400, corsHeaders);
  }

  const action = String((body && body.action) || '').trim();
  if (!action) return jsonResp({ error: 'Не указано действие' }, 400, corsHeaders);

  const entityTypeId = Number(body && body.entityTypeId) > 0 ? Math.floor(Number(body.entityTypeId)) : 1072;
  const extraHosts = parseExtraHosts(env && env.PORTAL_HOSTS);
  const webhookBase = validateWebhookUrl(env && env.BITRIX_WEBHOOK_URL, extraHosts);

  const caller = await verifyBitrixCaller(request, env, {
    allowCatalogToken: true,
    checkAdminFlag: true,
    body,
    fetchImpl,
  });
  if (!caller.ok) return jsonResp({ error: caller.error }, caller.status, corsHeaders);

  const bodyPortal = normalizePortalHost(body && body.portalHost);
  if (caller.portalHost && bodyPortal && caller.portalHost !== bodyPortal) {
    return jsonResp({ error: 'Домен портала не совпадает с текущей сессией' }, 403, corsHeaders);
  }
  const effectiveHost =
    bodyPortal ||
    caller.portalHost ||
    (webhookBase ? new URL(webhookBase).hostname.toLowerCase() : 'default');

  if (ADMIN_ACTIONS.has(action) && !caller.isAdmin) {
    return jsonResp({ error: 'Действие доступно только администратору' }, 403, corsHeaders);
  }

  const indexKey = buildBackupIndexKey(effectiveHost, entityTypeId);
  const configKey = buildBackupConfigKey(effectiveHost, entityTypeId);

  try {
    if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function' || typeof env.CAPTURES.put !== 'function') {
      return jsonResp({ error: 'Backup storage not configured' }, 500, corsHeaders);
    }

    if (action === 'create') {
      const check = validateBackupPayload(body && body.backup);
      if (!check.ok) {
        return jsonResp({ error: 'Некорректная копия', errors: check.errors }, 400, corsHeaders);
      }
      const payload = { ...body.backup };
      if (!payload.portalHost) payload.portalHost = effectiveHost;
      const stored = await storeBackupWithRotation(env, effectiveHost, entityTypeId, payload);
      return jsonResp(
        { ok: true, slot: stored.slot, slots: stored.slots, pruned: stored.pruned },
        200,
        corsHeaders,
      );
    }

    if (action === 'list') {
      const raw = await env.CAPTURES.get(indexKey, 'json');
      const config = await readConfig(env, effectiveHost, entityTypeId);
      return jsonResp(
        { ok: true, slots: Array.isArray(raw) ? raw : [], config, maxBackups: MAX_BACKUPS },
        200,
        corsHeaders,
      );
    }

    if (action === 'download' || action === 'delete') {
      const id = String((body && body.id) || '').trim();
      if (!id) return jsonResp({ error: 'Не указан id копии' }, 400, corsHeaders);
      const bodyKey = buildBackupKvKey(effectiveHost, entityTypeId, id);
      if (action === 'download') {
        const backup = await env.CAPTURES.get(bodyKey, 'json');
        if (!backup) return jsonResp({ error: 'Копия не найдена' }, 404, corsHeaders);
        return jsonResp({ ok: true, backup }, 200, corsHeaders);
      }
      const raw = await env.CAPTURES.get(indexKey, 'json');
      const slots = Array.isArray(raw) ? raw : [];
      const remaining = slots.filter((s) => !(s && String(s.id) === id));
      if (remaining.length === slots.length && !slots.some((s) => s && String(s.id) === id)) {
        return jsonResp({ error: 'Копия не найдена' }, 404, corsHeaders);
      }
      await env.CAPTURES.delete(bodyKey);
      if (remaining.length) await env.CAPTURES.put(indexKey, JSON.stringify(remaining));
      else await env.CAPTURES.delete(indexKey);
      return jsonResp({ ok: true, slots: remaining }, 200, corsHeaders);
    }

    if (action === 'get_config') {
      const config = await readConfig(env, effectiveHost, entityTypeId);
      return jsonResp({ ok: true, config, maxBackups: MAX_BACKUPS }, 200, corsHeaders);
    }

    if (action === 'save_config') {
      const next = normalizeBackupConfig({
        ...(body && body.config),
        updatedAt: Date.now(),
      });
      if (next.enabled && !next.recipientUserId) {
        return jsonResp(
          { error: 'recipientUserId обязателен при включённых уведомлениях' },
          400,
          corsHeaders,
        );
      }
      await env.CAPTURES.put(configKey, JSON.stringify(next));
      return jsonResp({ ok: true, config: next }, 200, corsHeaders);
    }

    return jsonResp({ error: 'Неизвестное действие /backup' }, 400, corsHeaders);
  } catch (err) {
    console.error('Backup storage error');
    return jsonResp({ error: 'Backup storage error' }, 500, corsHeaders);
  }
}

// ---------- scheduled (cron) ----------

async function fetchAllCrmItems(webhookBase, entityTypeId, fetchImpl) {
  const items = [];
  let start = 0;
  for (let page = 0; page < SCHEDULED_MAX_PAGES; page++) {
    const result = await callBitrixWebhook(
      webhookBase,
      'crm.item.list',
      {
        entityTypeId,
        select: ['*', 'UF_*'],
        start,
      },
      fetchImpl,
    );
    const batch = (result && Array.isArray(result.items) && result.items) || [];
    items.push(...batch);
    if (batch.length === 0 || result == null || result.next == null) break;
    start = Number(result.next);
    if (!Number.isFinite(start) || start <= 0) break;
  }
  return items;
}

function buildNotifyMessage(slot, itemCount) {
  const date = String(slot.createdAt || new Date().toISOString()).slice(0, 10);
  return [
    '✅ Автоматическая копия закупок создана.',
    `Дата: ${date}`,
    `Позиций: ${itemCount}`,
    `Идентификатор копии: ${slot.id}`,
    'Копия доступна администратору во вкладке «Backup» приложения «Закупки».',
    'Для скачивания нужен вход в Битрикс24 — публичных ссылок нет.',
  ].join('\n');
}

async function notifyRecipient(webhookBase, config, slot, itemCount, fetchImpl) {
  // Основной путь: чат-бот портала (imbot.v2.*). Если бот не настроен
  // или вызовы падают — фолбэк im.notify через вебхук.
  if (config.botId) {
    try {
      let dialogId = config.dialogId || '';
      if (!dialogId) {
        const chatRes = await callBitrixWebhook(
          webhookBase,
          'imbot.v2.Chat.add',
          { botId: config.botId, fields: { userIds: [Number(config.recipientUserId)] } },
          fetchImpl,
        );
        dialogId = String((chatRes && (chatRes.dialogId ?? chatRes.chatId)) ?? '');
      }
      if (dialogId) {
        await callBitrixWebhook(
          webhookBase,
          'imbot.v2.Chat.Message.send',
          {
            botId: config.botId,
            dialogId,
            fields: { message: buildNotifyMessage(slot, itemCount) },
          },
          fetchImpl,
        );
        return true;
      }
    } catch (e) {
      console.error('imbot notify failed, fallback to im.notify');
    }
  }
  await callBitrixWebhook(
    webhookBase,
    'im.notify',
    {
      USER_ID: config.recipientUserId,
      MESSAGE: buildNotifyMessage(slot, itemCount),
    },
    fetchImpl,
  );
  return true;
}

export async function runScheduledBackup(env, fetchImpl = fetch) {
  try {
    const extraHosts = parseExtraHosts(env && env.PORTAL_HOSTS);
    const webhookBase = validateWebhookUrl(env && env.BITRIX_WEBHOOK_URL, extraHosts);
    if (!webhookBase) {
      console.log('Scheduled backup skipped: BITRIX_WEBHOOK_URL not configured');
      return { skipped: 'no-webhook' };
    }
    const portalHost = new URL(webhookBase).hostname.toLowerCase();

    const config = await readConfig(env, portalHost, 0);
    if (!config.enabled || !config.recipientUserId) {
      return { skipped: 'disabled' };
    }

    const entityTypeId = config.entityTypeId || 1072;
    const items = await fetchAllCrmItems(webhookBase, entityTypeId, fetchImpl);

    const payload = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      source: 'scheduled',
      portalHost,
      entityTypeId,
      categoryId: null,
      settings: {},
      items,
      counts: { items: items.length },
    };

    const stored = await storeBackupWithRotation(env, portalHost, entityTypeId, payload);

    let notified = false;
    let notifyError = null;
    try {
      notified = await notifyRecipient(webhookBase, config, stored.slot, items.length, fetchImpl);
    } catch (e) {
      notifyError = e.message;
      console.error('Backup notify failed: ' + e.message);
    }

    return { stored: [stored.slot.id], notified, error: notifyError || undefined };
  } catch (err) {
    console.error('Scheduled backup failed: ' + err.message);
    return { stored: [], notified: false, error: err.message };
  }
}
