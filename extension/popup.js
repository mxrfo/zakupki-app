import {
  WORKER_ORIGIN,
  normalizeOrigin,
  normalizeCode,
  isValidCode,
  formatLastCapture,
} from './lib.js';

const input = document.getElementById('relay-code-input');
const saveBtn = document.getElementById('relay-code-save');
const statusEl = document.getElementById('relay-code-status');
const captureBtn = document.getElementById('capture-now');
const captureStatusEl = document.getElementById('relay-capture-status');
const hotkeyStatusEl = document.getElementById('hotkey-status');
const hotkeyHintEl = document.getElementById('hotkey-hint');
const lastCaptureEl = document.getElementById('last-capture-status');
const collectorLinkEl = document.getElementById('open-collector-link');

async function syncCollectorLink() {
  if (!collectorLinkEl) return;
  try {
    const data = await chrome.storage.local.get(['activeWorkerOrigin']);
    const origin = normalizeOrigin(data?.activeWorkerOrigin) || WORKER_ORIGIN;
    collectorLinkEl.href = `${origin}/collector`;
  } catch (_e) {
    collectorLinkEl.href = `${WORKER_ORIGIN}/collector`;
  }
}

function showStatus(message, kind) {
  statusEl.textContent = message;
  if (kind) {
    statusEl.dataset.kind = kind;
  } else {
    delete statusEl.dataset.kind;
  }
}

function showCaptureStatus(message, kind) {
  captureStatusEl.textContent = message;
  if (kind) {
    captureStatusEl.dataset.kind = kind;
  } else {
    delete captureStatusEl.dataset.kind;
  }
}

function setInputValue(code) {
  input.value = code;
}

async function loadCode() {
  try {
    const data = await chrome.storage.local.get(['relayCode']);
    const code = normalizeCode(data?.relayCode);
    if (code && isValidCode(code)) {
      setInputValue(code);
      showStatus('Код сохранён.', 'ok');
      return;
    }
    if (code) {
      setInputValue(code);
      showStatus('Сохранённый код некорректен. Введите код из приложения.', 'error');
      return;
    }
    showStatus('Введите код из приложения.', '');
  } catch (_e) {
    showStatus('Не удалось прочитать сохранённый код.', 'error');
  }
}

async function saveCode() {
  const code = normalizeCode(input.value);
  setInputValue(code);

  if (!isValidCode(code)) {
    showStatus('Код должен содержать 8 символов (буквы и цифры без 0, 1, I, O).', 'error');
    return;
  }

  saveBtn.disabled = true;
  try {
    await chrome.storage.local.set({ relayCode: code });
  } catch (_e) {
    showStatus('Не удалось сохранить код. Проверьте настройки браузера.', 'error');
    saveBtn.disabled = false;
    return;
  }

  try {
    const data = await chrome.storage.local.get(['relayCode']);
    const saved = normalizeCode(data?.relayCode);
    if (saved !== code) {
      showStatus('Код не сохранился. Попробуйте ещё раз.', 'error');
      saveBtn.disabled = false;
      return;
    }
  } catch (_e) {
    showStatus('Код сохранён, но проверить его не удалось.', 'error');
    saveBtn.disabled = false;
    return;
  }

  showStatus('Код сохранён.', 'ok');
  saveBtn.disabled = false;
}

async function loadHotkey() {
  try {
    if (!chrome.commands?.getAll) {
      hotkeyStatusEl.textContent = 'Горячая клавиша: недоступна в этом браузере.';
      return;
    }
    const commands = await chrome.commands.getAll();
    const cmd = Array.isArray(commands)
      ? commands.find((c) => c && c.name === 'capture-product')
      : null;
    const shortcut = cmd && typeof cmd.shortcut === 'string' ? cmd.shortcut.trim() : '';
    if (shortcut) {
      hotkeyStatusEl.textContent = `Горячая клавиша: ${shortcut}`;
      hotkeyHintEl.textContent = 'Изменить можно в chrome://extensions/shortcuts.';
      return;
    }
    hotkeyStatusEl.textContent = 'Хоткей не назначен — задай в chrome://extensions/shortcuts';
    hotkeyHintEl.textContent =
      'Открой chrome://extensions/shortcuts, найди Zakupki Capture и назначь клавишу. Пока хоткей не назначен, используй кнопку «Захватить страницу».';
  } catch (_e) {
    hotkeyStatusEl.textContent = 'Не удалось проверить горячую клавишу.';
  }
}

async function loadLastCapture() {
  try {
    const data = await chrome.storage.local.get(['lastCapture']);
    const text = formatLastCapture(data?.lastCapture);
    lastCaptureEl.textContent = text || 'Пока нет попыток захвата.';
  } catch (_e) {
    lastCaptureEl.textContent = 'Не удалось прочитать последний результат.';
  }
}

async function captureNow() {
  captureBtn.disabled = true;
  showCaptureStatus('Захватываю текущую страницу…', '');
  try {
    const response = await chrome.runtime.sendMessage({ type: 'capture-now' });
    if (!response || typeof response !== 'object') {
      showCaptureStatus('Нет ответа от расширения. Проверьте ошибки расширения.', 'error');
      await loadLastCapture();
      return;
    }
    if (response.ok) {
      const msg =
        typeof response.message === 'string' && response.message.trim()
          ? response.message.trim()
          : 'Захвачено.';
      showCaptureStatus(msg, 'ok');
    } else {
      const msg =
        typeof response.message === 'string' && response.message.trim()
          ? response.message.trim()
          : 'Не удалось захватить страницу.';
      showCaptureStatus(msg, 'error');
    }
    await loadLastCapture();
  } catch (_e) {
    showCaptureStatus('Не удалось запустить захват. Проверьте расширение.', 'error');
    await loadLastCapture();
  } finally {
    captureBtn.disabled = false;
  }
}

const openShortcutsBtn = document.getElementById('open-shortcuts');
const hotkeyOpenStatusEl = document.getElementById('hotkey-open-status');

function showHotkeyOpenStatus(message, kind) {
  if (!hotkeyOpenStatusEl) return;
  hotkeyOpenStatusEl.textContent = message;
  if (kind) hotkeyOpenStatusEl.dataset.kind = kind;
  else delete hotkeyOpenStatusEl.dataset.kind;
}

async function openShortcutsPage() {
  try {
    if (!chrome.tabs || typeof chrome.tabs.create !== 'function') {
      throw new Error('tabs.create unavailable');
    }
    await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    showHotkeyOpenStatus('Открыта страница настройки хоткеев.', 'ok');
  } catch (_e) {
    showHotkeyOpenStatus(
      'Не удалось открыть автоматически. Откройте chrome://extensions/shortcuts вручную.',
      'error',
    );
  }
}

if (openShortcutsBtn) {
  openShortcutsBtn.addEventListener('click', () => {
    void openShortcutsPage();
  });
}

saveBtn.addEventListener('click', () => {
  void saveCode();
});

captureBtn.addEventListener('click', () => {
  void captureNow();
});

input.addEventListener('input', () => {
  const normalized = normalizeCode(input.value);
  if (input.value !== normalized) {
    const pos = input.selectionStart;
    input.value = normalized;
    if (typeof pos === 'number') {
      input.setSelectionRange(pos, pos);
    }
  }
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    void saveCode();
  }
});

void loadCode();
void loadHotkey();
void loadLastCapture();
void syncCollectorLink();
try {
  void chrome.runtime.sendMessage({ type: 'popup-opened' });
} catch (_e) {
  /* non-fatal */
}
