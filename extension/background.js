import {
  WORKER_ORIGIN,
  resolveWorkerOrigins,
  MAX_HTML_BYTES,
  normalizeCode,
  isValidCode,
  capHtml,
  buildCapture,
  parseProductResponse,
  parsePushResponse,
  badgeForError,
  formatToastText,
} from './lib.js';

const COMMAND_CAPTURE = 'capture-product';
const BADGE_CLEAR_MS = 6000;
const FETCH_TIMEOUT_MS = 10000;
const TOAST_MS = 5000;

let clearTimer = null;
let captureInFlight = false;

function scheduleBadgeClear() {
  if (clearTimer) {
    clearTimeout(clearTimer);
  }
  clearTimer = setTimeout(() => {
    clearTimer = null;
    void chrome.action.setBadgeText({ text: '' });
    void chrome.action.setTitle({ title: 'Zakupki Capture' });
  }, BADGE_CLEAR_MS);
}

async function showBadge(text, title, color) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: color || '#6b7280' });
    await chrome.action.setBadgeText({ text: text || '' });
    await chrome.action.setTitle({ title: title || 'Zakupki Capture' });
  } catch (_e) {
    // Badge update failure is non-fatal.
  }
}

async function showError(kind, detail) {
  const badge = badgeForError(kind);
  const title = detail ? `${badge.title}: ${detail}` : badge.title;
  await showBadge(badge.text, title, badge.color);
  scheduleBadgeClear();
  return title;
}

async function showSuccess(productName, queued, truncated) {
  const name = typeof productName === 'string' && productName.trim() ? productName.trim() : 'Товар';
  const shortName = name.length > 40 ? `${name.slice(0, 40)}…` : name;
  const q =
    typeof queued === 'number' && Number.isFinite(queued) && queued >= 0 ? Math.floor(queued) : 0;
  const suffix = truncated ? ' · HTML обрезан' : '';
  const title = `${shortName} · в очереди: ${q}${suffix}`;
  await showBadge('✓', title, '#16a34a');
  scheduleBadgeClear();
  return { title, name: shortName, queued: q, truncated: !!truncated };
}

function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

async function getActiveHttpTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = Array.isArray(tabs) ? tabs[0] : null;
  if (!tab || typeof tab.id !== 'number') return { ok: false, reason: 'no-page' };
  if (!isHttpUrl(tab.url)) return { ok: false, reason: 'no-page' };
  return { ok: true, tab };
}

async function readRelayCode() {
  const data = await chrome.storage.local.get(['relayCode']);
  const code = normalizeCode(data?.relayCode);
  return isValidCode(code) ? code : '';
}

async function getOrCreateInstallId() {
  try {
    const data = await chrome.storage.local.get(['installId']);
    const existing = typeof data?.installId === 'string' ? data.installId.trim() : '';
    if (existing && existing.length >= 8 && existing.length <= 64) return existing;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'inst_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    await chrome.storage.local.set({ installId: id });
    return id;
  } catch (_e) {
    return '';
  }
}

async function readActiveOrigin() {
  try {
    const data = await chrome.storage.local.get(['activeWorkerOrigin']);
    return typeof data?.activeWorkerOrigin === 'string' ? data.activeWorkerOrigin : '';
  } catch (_e) {
    return '';
  }
}

async function saveActiveOrigin(origin) {
  try {
    await chrome.storage.local.set({ activeWorkerOrigin: origin });
  } catch (_e) {
    // Non-fatal.
  }
}

async function sendExtensionHeartbeat() {
  try {
    const code = await readRelayCode();
    if (!code) return;
    const installId = await getOrCreateInstallId();
    if (!installId) return;
    const version = chrome?.runtime?.getManifest?.().version || '';
    if (!version) return;
    await postJson('/relay/extension', {
      code,
      installId,
      version: String(version).slice(0, 32),
    });
  } catch (_e) {
    // non-fatal
  }
}

function capturePage() {
  return {
    url: location.href,
    html: document.documentElement.outerHTML,
  };
}

async function injectCapture(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: capturePage,
  });
  const first = Array.isArray(results) ? results[0] : null;
  const result = first?.result;
  if (!result || typeof result.url !== 'string' || typeof result.html !== 'string') {
    return { ok: false, error: 'Не удалось прочитать страницу' };
  }
  return { ok: true, data: result };
}

function toastInPage(payload) {
  try {
    const msg = typeof payload?.message === 'string' ? payload.message : 'Захват';
    const ok = payload?.ok === true;
    const ms =
      typeof payload?.timeoutMs === 'number' && payload.timeoutMs > 0 ? payload.timeoutMs : 5000;
    const id = '__zakupki_capture_toast__';
    const existing = document.getElementById(id);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    const el = document.createElement('div');
    el.id = id;
    el.textContent = msg;
    el.style.position = 'fixed';
    el.style.right = '16px';
    el.style.bottom = '16px';
    el.style.zIndex = '2147483647';
    el.style.maxWidth = '360px';
    el.style.padding = '12px 14px';
    el.style.borderRadius = '10px';
    el.style.background = ok ? '#166534' : '#b91c1c';
    el.style.color = '#fff';
    el.style.font = '13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    el.style.boxShadow = '0 6px 20px rgba(0,0,0,0.25)';
    el.style.whiteSpace = 'pre-wrap';
    el.style.pointerEvents = 'none';
    (document.body || document.documentElement).appendChild(el);
    setTimeout(() => {
      try {
        if (el.parentNode) el.parentNode.removeChild(el);
      } catch (_e) {
        // ignore
      }
    }, ms);
  } catch (_e) {
    // ignore toast errors
  }
}

async function showPageToast(tabId, result) {
  if (typeof tabId !== 'number') return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: toastInPage,
      args: [
        {
          ok: result?.ok === true,
          message: formatToastText(result),
          timeoutMs: TOAST_MS,
        },
      ],
    });
  } catch (_e) {
    // Injection failed (restricted page) — badge remains.
  }
}

async function saveLastCapture(entry) {
  try {
    await chrome.storage.local.set({ lastCapture: entry });
  } catch (_e) {
    // Non-fatal; popup will just not show last result.
  }
}

async function postJsonToOrigin(origin, path, payload, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          try {
            controller.abort();
          } catch (_e) {
            // ignore
          }
        }, timeoutMs)
      : null;
  try {
    const response = await fetch(`${origin}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined,
    });
    let body = null;
    try {
      body = await response.json();
    } catch (_e) {
      body = null;
    }
    return { status: response.status, body };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function postJson(path, payload, timeoutMs = FETCH_TIMEOUT_MS) {
  const preferred = await readActiveOrigin();
  const origins = resolveWorkerOrigins(preferred);
  let lastError = null;
  let lastResponse = null;
  for (const origin of origins) {
    try {
      const res = await postJsonToOrigin(origin, path, payload, timeoutMs);
      if (res.status < 500) {
        if (origin !== preferred) void saveActiveOrigin(origin);
        return res;
      }
      lastResponse = res;
    } catch (err) {
      lastError = err;
    }
  }
  if (lastResponse) return lastResponse;
  throw lastError || new Error(`All Worker origins failed (${WORKER_ORIGIN})`);
}

function shortMessage(text, max = 160) {
  const s = typeof text === 'string' && text.trim() ? text.trim() : 'Ошибка';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

async function finalizeResult(tabId, result) {
  const entry = {
    ts: Date.now(),
    ok: result.ok === true,
    message: shortMessage(result.message || (result.ok ? 'Захвачено' : 'Ошибка')),
  };
  await saveLastCapture(entry);
  if (typeof tabId === 'number') {
    await showPageToast(tabId, result);
  }
  return { ...result, message: entry.message, ts: entry.ts };
}

export async function captureActiveTab() {
  if (captureInFlight) {
    const result = {
      ok: false,
      reason: 'in-flight',
      error: 'Захват уже выполняется',
      message: 'Захват уже выполняется',
    };
    await showBadge('…', 'Захват уже выполняется', '#6b7280');
    scheduleBadgeClear();
    // No tab toast here (we don't know tab) — but try to get it.
    try {
      const tabResult = await getActiveHttpTab();
      return await finalizeResult(tabResult.ok ? tabResult.tab.id : undefined, result);
    } catch (_e) {
      await saveLastCapture({ ts: Date.now(), ok: false, message: result.message });
      return result;
    }
  }
  captureInFlight = true;
  let tabId;
  try {
    const tabResult = await getActiveHttpTab();
    if (!tabResult.ok) {
      const title = await showError(tabResult.reason);
      return await finalizeResult(undefined, {
        ok: false,
        reason: tabResult.reason,
        error: title,
        message: title,
      });
    }
    tabId = tabResult.tab.id;

    let code = '';
    try {
      code = await readRelayCode();
    } catch (_e) {
      const title = await showError('storage', 'Не удалось прочитать код');
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'storage',
        error: title,
        message: title,
      });
    }
    if (!code) {
      const title = await showError('no-code');
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'no-code',
        error: title,
        message: title,
      });
    }

    let page;
    try {
      const injected = await injectCapture(tabId);
      if (!injected.ok) {
        const msg = shortMessage(injected.error || 'Не удалось прочитать страницу');
        await showBadge('!', msg, '#dc2626');
        scheduleBadgeClear();
        return await finalizeResult(tabId, {
          ok: false,
          reason: 'inject',
          error: msg,
          message: msg,
        });
      }
      page = injected.data;
    } catch (_e) {
      const msg = 'Не удалось прочитать страницу';
      await showBadge('!', msg, '#dc2626');
      scheduleBadgeClear();
      return await finalizeResult(tabId, { ok: false, reason: 'inject', error: msg, message: msg });
    }

    const capped = capHtml(page.html, MAX_HTML_BYTES);
    const parseInput = { url: page.url, html: capped.html };

    let parseRes;
    try {
      parseRes = await postJson('/parse', parseInput);
    } catch (_e) {
      const title = await showError('network');
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'network',
        error: title,
        message: title,
      });
    }

    const parsed = parseProductResponse(parseRes.status, parseRes.body);
    if (!parsed.ok) {
      const msg = shortMessage(parsed.error || 'Не удалось разобрать страницу');
      await showBadge('!', msg, '#dc2626');
      scheduleBadgeClear();
      return await finalizeResult(tabId, { ok: false, reason: 'parse', error: msg, message: msg });
    }

    const capture = buildCapture({
      url: page.url,
      product: parsed.product,
      id: crypto.randomUUID(),
      ts: Date.now(),
    });
    if (!capture) {
      const title = await showError('parse', 'Не удалось собрать захват');
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'capture',
        error: title,
        message: title,
      });
    }

    let pushRes;
    try {
      pushRes = await postJson('/relay/push', { code, capture });
    } catch (_e) {
      const title = await showError('network');
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'network',
        error: title,
        message: title,
      });
    }

    const pushed = parsePushResponse(pushRes.status, pushRes.body);
    if (!pushed.ok) {
      const title = await showError('push', pushed.error);
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'push',
        error: title,
        message: title,
      });
    }

    const productName = parsed.product?.name;
    const success = await showSuccess(productName, pushed.queued, capped.truncated);
    void sendExtensionHeartbeat();
    return await finalizeResult(tabId, {
      ok: true,
      queued: pushed.queued,
      name: success.name,
      message: formatToastText({ ok: true, name: success.name, queued: pushed.queued }),
    });
  } catch (_e) {
    const title = await showError('parse', 'Неожиданная ошибка');
    return await finalizeResult(tabId, {
      ok: false,
      reason: 'unexpected',
      error: title,
      message: title,
    });
  } finally {
    captureInFlight = false;
  }
}

if (typeof chrome !== 'undefined' && chrome.commands?.onCommand?.addListener) {
  chrome.commands.onCommand.addListener((command) => {
    if (command !== COMMAND_CAPTURE) return;
    void captureActiveTab();
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message) return false;
    if (message.type === 'popup-opened') {
      void sendExtensionHeartbeat();
      return false;
    }
    if (message.type !== 'capture-now') return false;
    captureActiveTab()
      .then((result) => {
        sendResponse(result);
      })
      .catch((e) => {
        sendResponse({ ok: false, message: e?.message ? shortMessage(e.message) : 'Ошибка' });
      });
    return true;
  });
}
