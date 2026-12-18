import {
  BASKET_LIMIT,
  buildCapture,
  addCaptureToBasket,
  formatClipboardPayload,
  badgeForError,
  formatToastText,
  formatLocalToastText,
} from './lib.js';
import { collectPageSnapshotInTab, parseProductFromSnapshot } from './parser.js';

const ext = typeof globalThis.browser !== 'undefined' && globalThis.browser?.runtime
  ? globalThis.browser
  : globalThis.chrome;

const COMMAND_CAPTURE = 'capture-product';
const BADGE_CLEAR_MS = 6000;
const TOAST_MS = 5000;

let clearTimer = null;
let captureInFlight = false;

function scheduleBadgeClear() {
  if (clearTimer) {
    clearTimeout(clearTimer);
  }
  clearTimer = setTimeout(() => {
    clearTimer = null;
    if (ext?.action) {
      void ext.action.setBadgeText({ text: '' });
      void ext.action.setTitle({ title: 'Zakupki Capture' });
    }
  }, BADGE_CLEAR_MS);
}

async function showBadge(text, title, color) {
  try {
    await ext.action.setBadgeBackgroundColor({ color: color || '#6b7280' });
    await ext.action.setBadgeText({ text: text || '' });
    await ext.action.setTitle({ title: title || 'Zakupki Capture' });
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

function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

async function getActiveHttpTab() {
  const tabs = await ext.tabs.query({ active: true, currentWindow: true });
  const tab = Array.isArray(tabs) ? tabs[0] : null;
  if (!tab || typeof tab.id !== 'number') return { ok: false, reason: 'no-page' };
  if (!isHttpUrl(tab.url)) return { ok: false, reason: 'no-page' };
  return { ok: true, tab };
}

async function injectPageSnapshot(tabId) {
  const results = await ext.scripting.executeScript({
    target: { tabId },
    func: collectPageSnapshotInTab,
  });
  const first = Array.isArray(results) ? results[0] : null;
  const result = first?.result;
  if (!result || typeof result.url !== 'string') {
    return { ok: false, error: 'Не удалось прочитать страницу' };
  }
  return { ok: true, data: result };
}

function copyTextInPage(text) {
  const value = typeof text === 'string' ? text : '';
  if (!value) return Promise.resolve(false);
  const fallbackCopy = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      (document.body || document.documentElement).appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      if (ta.parentNode) ta.parentNode.removeChild(ta);
      return !!ok;
    } catch (_e) {
      return false;
    }
  };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(value).then(
      () => true,
      () => fallbackCopy(),
    );
  }
  return Promise.resolve(fallbackCopy());
}

async function copyPayloadInTab(tabId, payload) {
  if (typeof tabId !== 'number' || !payload) return false;
  try {
    const results = await ext.scripting.executeScript({
      target: { tabId },
      func: copyTextInPage,
      args: [payload],
    });
    const first = Array.isArray(results) ? results[0] : null;
    return first?.result === true;
  } catch (_e) {
    return false;
  }
}

async function readCaptureBasket() {
  try {
    const data = await ext.storage.local.get(['captureBasket']);
    return Array.isArray(data?.captureBasket) ? data.captureBasket : [];
  } catch (_e) {
    return [];
  }
}

async function saveCaptureBasket(basket) {
  await ext.storage.local.set({ captureBasket: basket });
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

async function showPageToast(tabId, result, customMessage) {
  if (typeof tabId !== 'number') return;
  try {
    await ext.scripting.executeScript({
      target: { tabId },
      func: toastInPage,
      args: [
        {
          ok: result?.ok === true,
          message: customMessage || formatToastText(result),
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
    await ext.storage.local.set({ lastCapture: entry });
  } catch (_e) {
    // Non-fatal.
  }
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
    await showPageToast(tabId, result, result.toastMessage || result.message);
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

    let snapshot;
    try {
      const injected = await injectPageSnapshot(tabId);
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
      snapshot = injected.data;
    } catch (_e) {
      const msg = 'Не удалось прочитать страницу';
      await showBadge('!', msg, '#dc2626');
      scheduleBadgeClear();
      return await finalizeResult(tabId, { ok: false, reason: 'inject', error: msg, message: msg });
    }

    const product = parseProductFromSnapshot(snapshot);
    if (!product || (!product.name && product.price == null)) {
      const msg = 'Не удалось найти товар на странице';
      await showBadge('!', msg, '#dc2626');
      scheduleBadgeClear();
      return await finalizeResult(tabId, { ok: false, reason: 'parse', error: msg, message: msg });
    }

    const captureId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `cap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const capture = buildCapture({
      url: snapshot.url,
      product,
      id: captureId,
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

    let nextBasket;
    try {
      const currentBasket = await readCaptureBasket();
      nextBasket = addCaptureToBasket(currentBasket, capture, BASKET_LIMIT);
      await saveCaptureBasket(nextBasket);
    } catch (_e) {
      const title = await showError('storage', 'Не удалось сохранить товар в список');
      return await finalizeResult(tabId, {
        ok: false,
        reason: 'storage',
        error: title,
        message: title,
      });
    }

    const payload = formatClipboardPayload(nextBasket);
    const copied = await copyPayloadInTab(tabId, payload);

    const productName = product.name || 'Товар';
    const shortName = productName.length > 40 ? `${productName.slice(0, 40)}…` : productName;
    const toastMessage = formatLocalToastText({
      ok: true,
      name: productName,
      price: product.price,
      count: nextBasket.length,
      copied,
    });
    const badgeTitle = `${shortName} · в корзине: ${nextBasket.length}`;
    await showBadge(String(nextBasket.length), badgeTitle, '#16a34a');
    scheduleBadgeClear();

    return await finalizeResult(tabId, {
      ok: true,
      count: nextBasket.length,
      copied,
      name: shortName,
      price: product.price,
      message: copied
        ? `${shortName} · в корзине: ${nextBasket.length} (скопировано)`
        : `${shortName} · в корзине: ${nextBasket.length}`,
      toastMessage,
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

if (ext?.commands?.onCommand?.addListener) {
  ext.commands.onCommand.addListener((command) => {
    if (command !== COMMAND_CAPTURE) return;
    void captureActiveTab();
  });
}

if (ext?.runtime?.onMessage?.addListener) {
  ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'capture-now') return false;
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
