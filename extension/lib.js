export const WORKER_ORIGIN = 'https://zakupki-proxy.artemgvardin1.workers.dev';
export const WORKER_ORIGINS = [
  'https://zakupki-proxy.artemgvardin1.workers.dev',
  'https://zakupki-proxy.pages.dev',
];
export const MAX_HTML_BYTES = 3 * 1024 * 1024;
export const BASKET_LIMIT = 20;
export const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

/**
 * Normalizes a mirror URL to its http(s) origin string, or returns '' if invalid.
 */
export function normalizeOrigin(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return '';
    if (url.username || url.password) return '';
    return url.origin;
  } catch (_e) {
    return '';
  }
}

/**
 * Returns deduplicated Worker origins starting with preferredOrigin when valid.
 */
export function resolveWorkerOrigins(preferredOrigin) {
  const list = [];
  const push = (candidate) => {
    const origin = normalizeOrigin(candidate);
    if (origin && !list.includes(origin)) list.push(origin);
  };
  push(preferredOrigin);
  WORKER_ORIGINS.forEach(push);
  return list;
}

const ERROR_TITLES = {
  'no-code': 'Введите код приложения в расширении',
  'no-page': 'Откройте страницу товара',
  parse: 'Не удалось разобрать страницу',
  push: 'Не удалось отправить захват',
  network: 'Нет связи с сервером',
  storage: 'Не удалось сохранить код',
};

const ERROR_COLORS = {
  'no-code': '#d97706',
  'no-page': '#d97706',
  parse: '#dc2626',
  push: '#dc2626',
  network: '#dc2626',
  storage: '#dc2626',
};

export function normalizeCode(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toUpperCase();
}

export function isValidCode(value) {
  return CODE_RE.test(normalizeCode(value));
}

export function extractRelayCodeFromUrl(urlString) {
  try {
    const url = new URL(String(urlString || ''), 'https://example.test');
    const fromQuery = url.searchParams.get('code');
    if (fromQuery) return normalizeCode(fromQuery);
    const hash = url.hash ? url.hash.replace(/^#/, '') : '';
    if (!hash) return '';
    const hashParams = new URLSearchParams(hash);
    const fromHash = hashParams.get('code');
    if (fromHash) return normalizeCode(fromHash);
    if (!hash.includes('=')) return normalizeCode(hash);
    return '';
  } catch (_e) {
    return '';
  }
}

export function capHtml(html, max = MAX_HTML_BYTES) {
  const src = typeof html === 'string' ? html : '';
  if (src.length <= max) {
    return { html: src, truncated: false };
  }
  return { html: src.slice(0, max), truncated: true };
}

export function buildCapture({ url, product, id, ts } = {}) {
  const sourceUrl = typeof url === 'string' ? url.trim() : '';
  const captureId = typeof id === 'string' ? id.trim() : '';
  const captureTs = typeof ts === 'number' && Number.isFinite(ts) && ts > 0 ? ts : 0;
  if (!sourceUrl || !captureId || !captureTs) return null;
  if (!product || typeof product !== 'object' || Array.isArray(product)) return null;
  return {
    id: captureId,
    ts: captureTs,
    sourceUrl,
    product,
  };
}

function pickErrorMessage(body, fallback) {
  let msg = fallback;
  if (body && typeof body === 'object') {
    if (typeof body.error === 'string' && body.error.trim()) msg = body.error.trim();
    else if (typeof body.message === 'string' && body.message.trim()) msg = body.message.trim();
  } else if (typeof body === 'string' && body.trim()) {
    msg = body.trim();
  }
  if (msg.length > 140) return msg.slice(0, 140);
  return msg;
}

function isOkStatus(status) {
  return typeof status === 'number' && status >= 200 && status < 300;
}

function isEmptyProduct(product) {
  if (!product || typeof product !== 'object' || Array.isArray(product)) return true;
  return Object.keys(product).length === 0;
}

export function parseProductResponse(status, body) {
  if (!isOkStatus(status)) {
    return { ok: false, product: null, error: pickErrorMessage(body, `Ошибка ${status}`) };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, product: null, error: 'Пустой ответ сервера' };
  }
  if (body.success === false || body.ok === false) {
    return {
      ok: false,
      product: null,
      error: pickErrorMessage(body, 'Не удалось разобрать страницу'),
    };
  }
  const product = body.product;
  if (isEmptyProduct(product)) {
    return { ok: false, product: null, error: 'Товар не найден в ответе' };
  }
  return { ok: true, product, error: '' };
}

export function parsePushResponse(status, body) {
  if (!isOkStatus(status)) {
    return { ok: false, queued: 0, error: pickErrorMessage(body, `Ошибка ${status}`) };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, queued: 0, error: 'Пустой ответ сервера' };
  }
  if (body.ok !== true) {
    return { ok: false, queued: 0, error: pickErrorMessage(body, 'Не удалось отправить захват') };
  }
  const queued =
    typeof body.queued === 'number' && Number.isFinite(body.queued) && body.queued >= 0
      ? body.queued
      : 0;
  return { ok: true, queued, error: '' };
}

export function badgeForError(kind) {
  const key = typeof kind === 'string' && ERROR_TITLES[kind] ? kind : 'parse';
  return {
    text: '!',
    title: ERROR_TITLES[key] || 'Ошибка',
    color: ERROR_COLORS[key] || '#dc2626',
  };
}

export function formatToastText(result) {
  const r = result && typeof result === 'object' ? result : {};
  if (r.ok) {
    const nameRaw = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Товар';
    const name = nameRaw.length > 60 ? `${nameRaw.slice(0, 60)}…` : nameRaw;
    const q =
      typeof r.queued === 'number' && Number.isFinite(r.queued) && r.queued >= 0
        ? Math.floor(r.queued)
        : 0;
    return `Захвачено: ${name} · в очереди: ${q}`;
  }
  const errRaw = typeof r.error === 'string' && r.error.trim() ? r.error.trim() : 'ошибка';
  const err = errRaw.length > 120 ? `${errRaw.slice(0, 120)}…` : errRaw;
  return `Захват: ${err}`;
}

export function formatLastCapture(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const ts = typeof entry.ts === 'number' && Number.isFinite(entry.ts) ? entry.ts : 0;
  const ok = entry.ok === true;
  const message = typeof entry.message === 'string' ? entry.message.trim() : '';
  if (!ts && !message) return '';
  let time = '';
  if (ts) {
    try {
      time = new Date(ts).toLocaleString('ru-RU');
    } catch (_e) {
      time = '';
    }
  }
  const status = ok ? 'OK' : 'Ошибка';
  const parts = [time, status, message].filter(Boolean);
  return parts.join(' · ');
}

export function addCaptureToBasket(basket, capture, limit = BASKET_LIMIT) {
  const list = Array.isArray(basket) ? basket.filter((x) => x && typeof x === 'object') : [];
  if (!capture || typeof capture !== 'object' || !capture.id || !capture.sourceUrl) {
    return list.slice(0, limit);
  }
  const normalizedUrl = String(capture.sourceUrl).trim();
  const filtered = list.filter(
    (item) => item.id !== capture.id && String(item.sourceUrl || '').trim() !== normalizedUrl,
  );
  return [capture, ...filtered].slice(0, limit);
}

export function removeCaptureFromBasket(basket, id) {
  const list = Array.isArray(basket) ? basket : [];
  const target = typeof id === 'string' ? id.trim() : '';
  if (!target) return list.slice();
  return list.filter((item) => item && item.id !== target);
}

export function formatClipboardPayload(basket) {
  const list = Array.isArray(basket)
    ? basket.filter((item) => item && typeof item === 'object' && item.product)
    : [];
  if (list.length === 0) return '';
  return JSON.stringify({
    zakupkiCapture: 1,
    items: list,
  });
}

export function formatLocalToastText(result) {
  const r = result && typeof result === 'object' ? result : {};
  if (r.ok) {
    const nameRaw = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Товар';
    const name = nameRaw.length > 52 ? `${nameRaw.slice(0, 52)}…` : nameRaw;
    const price =
      typeof r.price === 'number' && Number.isFinite(r.price) && r.price > 0
        ? ` · ${r.price} ₽`
        : '';
    const count =
      typeof r.count === 'number' && Number.isFinite(r.count) && r.count > 0
        ? Math.floor(r.count)
        : 1;
    const tail = r.copied
      ? 'Скопировано — Ctrl+V в Битрикс24'
      : 'Откройте расширение → Скопировать';
    return `Захвачено: ${name}${price}\nВ корзине: ${count} · ${tail}`;
  }
  const errRaw = typeof r.error === 'string' && r.error.trim() ? r.error.trim() : 'ошибка';
  const err = errRaw.length > 120 ? `${errRaw.slice(0, 120)}…` : errRaw;
  return `Захват: ${err}`;
}

export function detectBrowserInfo(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  if (/YaBrowser\//i.test(ua)) {
    return {
      id: 'yandex',
      name: 'Яндекс Браузер',
      extensionsUrl: 'browser://extensions',
      shortcutsUrl: 'browser://extensions/shortcuts',
      isFirefox: false,
    };
  }
  if (/OPR\/|Opera/i.test(ua)) {
    return {
      id: 'opera',
      name: 'Opera',
      extensionsUrl: 'opera://extensions',
      shortcutsUrl: 'opera://extensions/configureCommands',
      isFirefox: false,
    };
  }
  if (/Edg\//i.test(ua)) {
    return {
      id: 'edge',
      name: 'Microsoft Edge',
      extensionsUrl: 'edge://extensions',
      shortcutsUrl: 'edge://extensions/shortcuts',
      isFirefox: false,
    };
  }
  if (/Firefox\//i.test(ua)) {
    return {
      id: 'firefox',
      name: 'Firefox',
      extensionsUrl: 'about:debugging#/runtime/this-firefox',
      shortcutsUrl: 'about:addons',
      isFirefox: true,
    };
  }
  return {
    id: 'chrome',
    name: 'Chrome',
    extensionsUrl: 'chrome://extensions',
    shortcutsUrl: 'chrome://extensions/shortcuts',
    isFirefox: false,
  };
}
