import {
  formatLastCapture,
  removeCaptureFromBasket,
  formatClipboardPayload,
  detectBrowserInfo,
} from './lib.js';

const ext =
  typeof globalThis.browser !== 'undefined' && globalThis.browser?.runtime
    ? globalThis.browser
    : globalThis.chrome;

const browserInfo = detectBrowserInfo(typeof navigator !== 'undefined' ? navigator.userAgent : '');

const captureBtn = document.getElementById('capture-now');
const captureStatusEl = document.getElementById('relay-capture-status');
const basketTitleEl = document.getElementById('basket-title');
const basketListEl = document.getElementById('basket-list');
const copyBasketBtn = document.getElementById('copy-basket');
const clearBasketBtn = document.getElementById('clear-basket');
const basketCopyStatusEl = document.getElementById('basket-copy-status');
const hotkeyStatusEl = document.getElementById('hotkey-status');
const hotkeyHintEl = document.getElementById('hotkey-hint');
const lastCaptureEl = document.getElementById('last-capture-status');
const openShortcutsBtn = document.getElementById('open-shortcuts');
const hotkeyOpenStatusEl = document.getElementById('hotkey-open-status');

let currentBasket = [];

function showMessage(el, message, kind) {
  if (!el) return;
  el.textContent = message;
  if (kind) el.dataset.kind = kind;
  else delete el.dataset.kind;
}

async function copyText(text) {
  const value = String(text || '');
  if (!value) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_e) {
      // fall through to execCommand fallback
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (_e) {
    return false;
  }
}

function renderBasket(basket) {
  currentBasket = Array.isArray(basket) ? basket : [];
  if (basketTitleEl) {
    basketTitleEl.textContent = `Корзина захватов (${currentBasket.length})`;
  }
  if (copyBasketBtn) {
    copyBasketBtn.disabled = currentBasket.length === 0;
    copyBasketBtn.textContent =
      currentBasket.length > 0
        ? `Скопировать для заявки (${currentBasket.length})`
        : 'Скопировать для заявки';
  }
  if (clearBasketBtn) {
    clearBasketBtn.disabled = currentBasket.length === 0;
  }
  if (!basketListEl) return;
  basketListEl.innerHTML = '';

  if (currentBasket.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'basket-empty';
    empty.textContent =
      'Список пуст. Откройте товар на сайте и нажмите Ctrl+Shift+L или кнопку выше.';
    basketListEl.appendChild(empty);
    return;
  }

  for (const item of currentBasket) {
    const product = item && item.product ? item.product : {};
    const row = document.createElement('div');
    row.className = 'basket-item';

    const body = document.createElement('div');
    body.className = 'basket-item__body';

    const nameEl = document.createElement('div');
    nameEl.className = 'basket-item__name';
    nameEl.textContent = product.name || item.sourceUrl || 'Товар';
    nameEl.title = product.name || item.sourceUrl || '';

    const metaParts = [];
    if (typeof product.price === 'number' && Number.isFinite(product.price)) {
      metaParts.push(`${product.price} ₽`);
    }
    if (product.marketplace) metaParts.push(product.marketplace);
    if (product.supplier && product.supplier !== product.marketplace) {
      metaParts.push(product.supplier);
    }

    const metaEl = document.createElement('div');
    metaEl.className = 'basket-item__meta';
    metaEl.textContent = metaParts.join(' · ') || item.sourceUrl || '';

    body.appendChild(nameEl);
    body.appendChild(metaEl);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'basket-item__remove';
    removeBtn.title = 'Удалить из корзины';
    removeBtn.setAttribute('aria-label', 'Удалить из корзины');
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => {
      void removeBasketItem(item.id);
    });

    row.appendChild(body);
    row.appendChild(removeBtn);
    basketListEl.appendChild(row);
  }
}

async function loadBasket() {
  try {
    const data = await ext.storage.local.get(['captureBasket']);
    renderBasket(Array.isArray(data?.captureBasket) ? data.captureBasket : []);
  } catch (_e) {
    renderBasket([]);
  }
}

async function removeBasketItem(id) {
  const next = removeCaptureFromBasket(currentBasket, id);
  try {
    await ext.storage.local.set({ captureBasket: next });
    renderBasket(next);
    if (next.length > 0) {
      const copied = await copyText(formatClipboardPayload(next));
      showMessage(
        basketCopyStatusEl,
        copied ? `Обновлённый список (${next.length}) скопирован.` : 'Удалено.',
        copied ? 'ok' : '',
      );
    } else {
      showMessage(basketCopyStatusEl, 'Корзина очищена.', '');
    }
  } catch (_e) {
    showMessage(basketCopyStatusEl, 'Не удалось обновить список.', 'error');
  }
}

async function copyBasketToClipboard() {
  const payload = formatClipboardPayload(currentBasket);
  if (!payload) {
    showMessage(basketCopyStatusEl, 'Сначала захватите хотя бы один товар.', 'error');
    return;
  }
  const ok = await copyText(payload);
  if (ok) {
    showMessage(
      basketCopyStatusEl,
      `Скопировано (${currentBasket.length} поз.)! Откройте заявку в Битрикс24 и нажмите Ctrl+V.`,
      'ok',
    );
  } else {
    showMessage(basketCopyStatusEl, 'Не удалось скопировать в буфер обмена.', 'error');
  }
}

async function clearBasket() {
  try {
    await ext.storage.local.set({ captureBasket: [] });
    renderBasket([]);
    showMessage(basketCopyStatusEl, 'Корзина очищена.', '');
  } catch (_e) {
    showMessage(basketCopyStatusEl, 'Не удалось очистить корзину.', 'error');
  }
}

async function loadHotkey() {
  const defaultHint = browserInfo.isFirefox
    ? 'В Firefox хоткей меняется в about:addons → значок шестерёнки → «Управление горячими клавишами расширений».'
    : `Изменить можно в ${browserInfo.shortcutsUrl}.`;
  try {
    if (!ext?.commands?.getAll) {
      hotkeyStatusEl.textContent = 'Горячая клавиша: недоступна в этом браузере.';
      hotkeyHintEl.textContent = defaultHint;
      return;
    }
    const commands = await ext.commands.getAll();
    const cmd = Array.isArray(commands)
      ? commands.find((c) => c && c.name === 'capture-product')
      : null;
    const shortcut = cmd && typeof cmd.shortcut === 'string' ? cmd.shortcut.trim() : '';
    if (shortcut) {
      hotkeyStatusEl.textContent = `Горячая клавиша: ${shortcut}`;
      hotkeyHintEl.textContent = defaultHint;
      return;
    }
    hotkeyStatusEl.textContent = `Хоткей не назначен (${browserInfo.name})`;
    hotkeyHintEl.textContent = defaultHint;
  } catch (_e) {
    hotkeyStatusEl.textContent = 'Не удалось проверить горячую клавишу.';
    hotkeyHintEl.textContent = defaultHint;
  }
}

async function loadLastCapture() {
  try {
    const data = await ext.storage.local.get(['lastCapture']);
    const text = formatLastCapture(data?.lastCapture);
    lastCaptureEl.textContent = text || 'Пока нет попыток захвата.';
  } catch (_e) {
    lastCaptureEl.textContent = 'Не удалось прочитать последний результат.';
  }
}

async function captureNow() {
  captureBtn.disabled = true;
  showMessage(captureStatusEl, 'Разбираю страницу…', '');
  try {
    const response = await ext.runtime.sendMessage({ type: 'capture-now' });
    if (!response || typeof response !== 'object') {
      showMessage(captureStatusEl, 'Нет ответа от расширения.', 'error');
      await loadLastCapture();
      return;
    }
    await loadBasket();
    if (response.ok) {
      const payload = formatClipboardPayload(currentBasket);
      const copiedInPopup = payload ? await copyText(payload) : false;
      const msg = copiedInPopup
        ? `${response.name || 'Товар'} добавлен и скопирован (${currentBasket.length} поз.) — нажмите Ctrl+V в Битрикс24`
        : response.message || 'Захвачено.';
      showMessage(captureStatusEl, msg, 'ok');
      showMessage(basketCopyStatusEl, '', '');
    } else {
      showMessage(captureStatusEl, response.message || 'Не удалось захватить страницу.', 'error');
    }
    await loadLastCapture();
  } catch (_e) {
    showMessage(captureStatusEl, 'Не удалось запустить захват. Проверьте расширение.', 'error');
    await loadLastCapture();
  } finally {
    captureBtn.disabled = false;
  }
}

async function openShortcutsPage() {
  if (browserInfo.isFirefox) {
    const copied = await copyText('about:addons');
    showMessage(
      hotkeyOpenStatusEl,
      copied
        ? 'Адрес about:addons скопирован — вставьте в адресную строку → шестерёнка → Управление горячими клавишами.'
        : 'Откройте about:addons → шестерёнка → Управление горячими клавишами расширений.',
      'ok',
    );
    return;
  }
  const candidates =
    browserInfo.id === 'yandex'
      ? [browserInfo.shortcutsUrl, 'chrome://extensions/shortcuts']
      : [browserInfo.shortcutsUrl];
  for (const url of candidates) {
    try {
      if (ext?.tabs && typeof ext.tabs.create === 'function') {
        await ext.tabs.create({ url });
        showMessage(hotkeyOpenStatusEl, `Открыто: ${url}`, 'ok');
        return;
      }
    } catch (_e) {
      // try next or fall back to clipboard
    }
  }
  const copied = await copyText(browserInfo.shortcutsUrl);
  showMessage(
    hotkeyOpenStatusEl,
    copied
      ? `Адрес ${browserInfo.shortcutsUrl} скопирован — вставьте в адресную строку браузера.`
      : `Откройте ${browserInfo.shortcutsUrl} вручную.`,
    copied ? 'ok' : 'error',
  );
}

if (openShortcutsBtn) {
  openShortcutsBtn.addEventListener('click', () => {
    void openShortcutsPage();
  });
}
if (copyBasketBtn) {
  copyBasketBtn.addEventListener('click', () => {
    void copyBasketToClipboard();
  });
}
if (clearBasketBtn) {
  clearBasketBtn.addEventListener('click', () => {
    void clearBasket();
  });
}
captureBtn.addEventListener('click', () => {
  void captureNow();
});

void loadBasket();
void loadHotkey();
void loadLastCapture();
