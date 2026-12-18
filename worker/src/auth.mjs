import { isAllowedInvoiceHost, parseExtraHosts } from './invoice-file.mjs';

const AUTH_VERIFY_TIMEOUT_MS = 6000;
const AUTH_CACHE_TTL_MS = 60 * 1000;
const AUTH_CACHE_MAX_ENTRIES = 200;

const _verifiedSessionCache = new Map();

export function timingSafeEqualStr(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  const len = Math.max(s1.length, s2.length);
  let diff = s1.length ^ s2.length;
  for (let i = 0; i < len; i++) {
    diff |= (s1.charCodeAt(i) || 0) ^ (s2.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function normalizeAuthHost(raw) {
  const text = String(raw || '').trim().toLowerCase();
  if (!text) return '';
  try {
    const u = text.includes('://') ? new URL(text) : new URL(`https://${text}`);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (u.port && u.port !== '443') return '';
    return u.hostname.toLowerCase();
  } catch (e) {
    return '';
  }
}

function getPinnedHosts(env) {
  const configured = parseExtraHosts(env && env.PORTAL_HOSTS);
  if (configured.length > 0) return configured;
  const rawWebhook = String((env && env.BITRIX_WEBHOOK_URL) || '').trim();
  if (rawWebhook) {
    try {
      const u = new URL(rawWebhook);
      if (u.protocol === 'https:' && u.hostname) {
        return [u.hostname.toLowerCase()];
      }
    } catch (e) {}
  }
  return [];
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function callBitrixUserEndpoint(domain, method, token, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_VERIFY_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`https://${domain}/rest/${method}.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth: token }),
      redirect: 'manual',
      signal: controller.signal,
    });
    let payload = null;
    try {
      payload = await res.json();
    } catch (e) {
      payload = null;
    }
    return { res, payload };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyBitrixCaller(request, env, options = {}) {
  const {
    requireAdmin = false,
    allowCatalogToken = false,
    body = null,
    fetchImpl = fetch,
  } = options;

  const catalogSecret = String((env && env.CRM_CATALOG_TOKEN) || '').trim();
  const headerCatalogToken = String(
    (request && request.headers && request.headers.get('X-Catalog-Token')) || '',
  ).trim();
  const bodyCatalogToken = String((body && body.authToken) || '').trim();
  const providedCatalogToken = headerCatalogToken || bodyCatalogToken;

  if (allowCatalogToken && catalogSecret && providedCatalogToken) {
    if (!timingSafeEqualStr(providedCatalogToken, catalogSecret)) {
      return { ok: false, status: 401, error: 'Неверный токен доступа' };
    }
    const pinned = getPinnedHosts(env);
    return {
      ok: true,
      method: 'catalog_token',
      isAdmin: true,
      portalHost: pinned[0] || '',
      userId: 'catalog-token',
    };
  }

  const rawDomain =
    (request && request.headers && request.headers.get('X-Bitrix-Domain')) || '';
  const rawAuth =
    (request && request.headers && request.headers.get('X-Bitrix-Auth')) || '';
  const domain = normalizeAuthHost(rawDomain);
  const token = String(rawAuth || '').trim();

  if (!domain || !token) {
    return {
      ok: false,
      status: 401,
      error: 'Требуется авторизация портала Битрикс24',
    };
  }

  const extraHosts = parseExtraHosts(env && env.PORTAL_HOSTS);
  if (!isAllowedInvoiceHost(domain, extraHosts)) {
    return {
      ok: false,
      status: 403,
      error: 'Недопустимый домен портала Битрикс24',
    };
  }

  const pinnedHosts = getPinnedHosts(env);
  if (pinnedHosts.length > 0 && !pinnedHosts.includes(domain)) {
    return {
      ok: false,
      status: 403,
      error: 'Доступ с этого портала Битрикс24 запрещён',
    };
  }

  const canUseCache = fetchImpl === fetch && typeof crypto !== 'undefined' && crypto.subtle;
  let cacheKey = '';
  if (canUseCache) {
    cacheKey = await sha256Hex(`${domain}\n${token}\n${requireAdmin ? 'admin' : 'user'}`);
    const cached = _verifiedSessionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      if (requireAdmin && !cached.value.isAdmin) {
        return {
          ok: false,
          status: 403,
          error: 'Требуются права администратора портала Битрикс24',
        };
      }
      return cached.value;
    }
    if (cached) _verifiedSessionCache.delete(cacheKey);
  }

  let userCall;
  try {
    userCall = await callBitrixUserEndpoint(domain, 'user.current', token, fetchImpl);
  } catch (e) {
    return {
      ok: false,
      status: 502,
      error: 'Не удалось проверить сессию в Битрикс24',
    };
  }

  if (!userCall.res.ok || !userCall.payload || userCall.payload.error || !userCall.payload.result) {
    return {
      ok: false,
      status: 401,
      error: 'Сессия Битрикс24 недействительна или истекла',
    };
  }

  const user = userCall.payload.result;
  if (!user || !user.ID || user.ACTIVE === false) {
    return {
      ok: false,
      status: 401,
      error: 'Пользователь Битрикс24 неактивен или не найден',
    };
  }

  let isAdmin = false;
  if (requireAdmin || options.checkAdminFlag) {
    let adminCall;
    try {
      adminCall = await callBitrixUserEndpoint(domain, 'user.admin', token, fetchImpl);
    } catch (e) {
      return {
        ok: false,
        status: 502,
        error: 'Не удалось проверить права администратора в Битрикс24',
      };
    }
    isAdmin = Boolean(adminCall.res.ok && adminCall.payload && adminCall.payload.result === true);
    if (requireAdmin && !isAdmin) {
      return {
        ok: false,
        status: 403,
        error: 'Требуются права администратора портала Битрикс24',
      };
    }
  }

  const verified = {
    ok: true,
    method: 'bitrix_session',
    portalHost: domain,
    userId: String(user.ID),
    isAdmin,
  };

  if (canUseCache && cacheKey) {
    if (_verifiedSessionCache.size >= AUTH_CACHE_MAX_ENTRIES) {
      const oldestKey = _verifiedSessionCache.keys().next().value;
      if (oldestKey) _verifiedSessionCache.delete(oldestKey);
    }
    _verifiedSessionCache.set(cacheKey, {
      value: verified,
      expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
    });
  }

  return verified;
}

export function clearAuthCacheForTests() {
  _verifiedSessionCache.clear();
}
