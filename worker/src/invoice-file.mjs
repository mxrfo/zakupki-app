/**
 * Прокси входящего счёта: Worker скачивает файл с портала Битрикс24 по REST-ссылке
 * (urlMachine) и отдаёт байты в браузер с CORS, чтобы приложение могло показать
 * PDF/картинку без скачивания. Только https и только хосты Битрикс24 (защита от SSRF).
 */

import { verifyBitrixCaller } from './auth.mjs';

export const INVOICE_MAX_BYTES = 15 * 1024 * 1024;
export const INVOICE_MAX_REDIRECTS = 3;
export const INVOICE_FETCH_TIMEOUT_MS = 20000;

const BITRIX_HOST_RE =
  /(^|\.)bitrix24\.(ru|com|by|kz|eu|de|es|fr|it|pl|ua|in|br|cn|id|la|mx|vn|net|su|tr|uk|com\.br|com\.tr|co\.uk|com\.vn)$/i;

const ALLOWED_PATH_PREFIXES = ['/rest/', '/bitrix/'];

const SAFE_CONTENT_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/bmp',
]);

export function parseExtraHosts(value) {
  return String(value || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedInvoiceHost(hostname, extraHosts) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  if (BITRIX_HOST_RE.test(host)) return true;
  return Array.isArray(extraHosts) && extraHosts.includes(host);
}

/** Возвращает URL, если ссылка допустима для проксирования, иначе null. */
export function validateInvoiceUrl(raw, extraHosts) {
  let parsed;
  try {
    parsed = new URL(String(raw || ''));
  } catch (e) {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;
  if (!isAllowedInvoiceHost(parsed.hostname, extraHosts)) return null;
  if (!ALLOWED_PATH_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix))) return null;
  return parsed;
}

export function safeContentType(value) {
  const type = String(value || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return SAFE_CONTENT_TYPES.has(type) ? type : 'application/octet-stream';
}

function failure(status, message, corsHeaders) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
  });
}

async function fetchFollowingBitrixRedirects(startUrl, extraHosts, fetchImpl) {
  let current = startUrl;
  for (let hop = 0; hop <= INVOICE_MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), INVOICE_FETCH_TIMEOUT_MS);
    let res;
    try {
      res = await fetchImpl(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: { Accept: '*/*' },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      const next = location ? validateInvoiceUrl(new URL(location, current).toString(), extraHosts) : null;
      if (!next) return { error: 'redirect' };
      current = next;
      continue;
    }
    return { res };
  }
  return { error: 'redirect' };
}

export async function handleInvoiceFile(request, env, corsHeaders, fetchImpl = fetch) {
  const caller = await verifyBitrixCaller(request, env, { allowCatalogToken: true, fetchImpl });
  if (!caller.ok) return failure(caller.status, caller.error, corsHeaders);

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return failure(400, 'Invalid JSON', corsHeaders);
  }
  const extraHosts = parseExtraHosts(env && env.PORTAL_HOSTS);
  const target = validateInvoiceUrl(body && body.url, extraHosts);
  if (!target) return failure(400, 'Недопустимая ссылка на файл', corsHeaders);
  if (caller.portalHost && target.hostname.toLowerCase() !== caller.portalHost) {
    return failure(403, 'Домен файла не совпадает с текущим порталом', corsHeaders);
  }

  let result;
  try {
    result = await fetchFollowingBitrixRedirects(target, extraHosts, fetchImpl);
  } catch (e) {
    return failure(504, 'Портал Битрикс24 не ответил вовремя', corsHeaders);
  }
  if (result.error) return failure(502, 'Портал Битрикс24 вернул недопустимый редирект', corsHeaders);

  const upstream = result.res;
  if (upstream.status === 401 || upstream.status === 403) {
    return failure(403, 'Битрикс24 отказал в доступе к файлу (возможно, токен устарел)', corsHeaders);
  }
  if (upstream.status === 404) return failure(404, 'Файл не найден на портале', corsHeaders);
  if (!upstream.ok) return failure(502, 'Битрикс24 вернул ошибку ' + upstream.status, corsHeaders);

  const upstreamType = String(upstream.headers.get('content-type') || '').toLowerCase();
  if (upstreamType.includes('json')) {
    return failure(502, 'Битрикс24 вернул ошибку вместо файла', corsHeaders);
  }
  const declared = Number(upstream.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > INVOICE_MAX_BYTES) {
    return failure(413, 'Файл слишком большой для просмотра', corsHeaders);
  }
  let payload;
  if (upstream.body && typeof upstream.body.getReader === 'function') {
    const reader = upstream.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || !value.byteLength) continue;
        total += value.byteLength;
        if (total > INVOICE_MAX_BYTES) {
          try {
            await reader.cancel();
          } catch (e) {}
          return failure(413, 'Файл слишком большой для просмотра', corsHeaders);
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch (e) {}
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    payload = merged.buffer;
  } else {
    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength > INVOICE_MAX_BYTES) {
      return failure(413, 'Файл слишком большой для просмотра', corsHeaders);
    }
    payload = bytes;
  }

  return new Response(payload, {
    status: 200,
    headers: {
      'Content-Type': safeContentType(upstreamType),
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}
