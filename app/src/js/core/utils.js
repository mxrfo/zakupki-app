// js/core/utils.js — Утилиты и хелперы

function sanitizeErrorText(value) {
  return String(value || '')
    .replace(
      /((?:access[_-]?token|refresh[_-]?token|token|auth|password|secret|client[_-]?secret|api[_-]?key)\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s&,;]+)/gi,
      '$1[REDACTED]',
    )
    .replace(/https?:\/\/[^\s"'<>]+/gi, (match) =>
      match.includes('/rest/') ? '[REDACTED_URL]' : match,
    )
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]');
}

// Надёжное получение текста ошибки из ответа BX24.
function getApiErrorMessage(res) {
  if (!res || typeof res.error !== 'function') return 'Неизвестная ошибка';
  const err = res.error();
  if (!err) return 'Неизвестная ошибка';

  let nestedError = null;
  if (err.ex && typeof err.ex === 'object') nestedError = err.ex;
  else if (typeof err.getError === 'function') {
    try {
      nestedError = err.getError();
    } catch (e) {}
  }
  const nested = nestedError && typeof nestedError === 'object' ? nestedError : {};
  const nestedString = typeof nestedError === 'string' ? nestedError : '';
  const rawCode =
    (nested.error != null && nested.error !== '' ? String(nested.error) : '') ||
    (nested.code != null && nested.code !== '' ? String(nested.code) : '') ||
    (nested.error_code != null ? String(nested.error_code) : '') ||
    (nestedString ? nestedString : '') ||
    (err.error != null && err.error !== '' ? String(err.error) : '') ||
    (err.code != null && err.code !== '' ? String(err.code) : '');
  const desc =
    nested.error_description ||
    nested.errorDescription ||
    nested.description ||
    err.error_description ||
    err.errorDescription ||
    err.description ||
    '';
  const exception =
    nested.errorException ||
    nested.error_exception ||
    nested.exception ||
    err.errorException ||
    err.error_exception ||
    err.exception ||
    '';
  let msg = rawCode ? rawCode + ': ' + desc : desc || '';
  if (exception) msg += (msg ? ' | ' : '') + exception;

  if (!msg) {
    let formatted = '';
    if (typeof err.toString === 'function') {
      try {
        formatted = String(err.toString() || '');
      } catch (e) {}
    }
    if (
      formatted &&
      formatted !== '[object Object]' &&
      !/^undefined:/.test(formatted) &&
      formatted.trim() !== 'Без кода и описания'
    )
      msg = formatted;
    else if (err.status) msg = 'HTTP ' + String(err.status);
    else msg = 'Без кода и описания';
  }

  return sanitizeErrorText(msg.trim());
}

// Экранирование HTML для безопасного вывода
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

// Проверка безопасности URL (защита от javascript: и data:)
function isSafeHttpUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(String(url).trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

// Логирование действий в консоль и UI (исправлен ID контейнера)
function logAction(message, type = 'info') {
  const safeMessage = sanitizeErrorText(message);
  const timestamp = new Date().toLocaleTimeString('ru-RU');
  console.log(
    `[${timestamp}] ${type === 'error' ? '❌' : type === 'success' ? '✅' : 'ℹ️'} ${safeMessage}`,
  );
  const logContainer = document.getElementById('logs-container');
  if (logContainer) {
    const div = document.createElement('div');
    div.className = `log-line log-${type}`;
    div.setAttribute('data-log-level', String(type || 'info'));
    div.innerHTML = `<span class="log-time">[${timestamp}]</span> ${escapeHtml(safeMessage)}`;
    logContainer.appendChild(div);
    logContainer.scrollTop = logContainer.scrollHeight;
    while (logContainer.children.length > 500) {
      logContainer.removeChild(logContainer.firstChild);
    }
    syncLogPanelMeta();
  }
}

// Показ всплывающего уведомления (toast)
let _toastTimer = null;
function showToast(message, type = 'info') {
  let toast = document.getElementById('app-toast') || document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.style.cssText =
      'position:fixed;bottom:20px;right:20px;padding:12px 20px;border-radius:8px;color:#fff;font-weight:500;z-index:10001;opacity:0;transition:opacity 0.3s;box-shadow:0 4px 12px rgba(0,0,0,0.15);';
    document.body.appendChild(toast);
  }
  const kind = String(type || 'info').trim() || 'info';
  toast.textContent = message;
  toast.className = `toast show toast--${kind} ${kind}`;
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    _toastTimer = null;
    toast.classList.remove('show');
  }, 3500);
}

// Очистка текста от HTML-тегов, декодирование сущностей и нормализация пробелов
function cleanText(text) {
  if (!text) return '';
  const stripped = String(text).replace(/<[^>]*>/g, '');
  const decoded =
    typeof CommentHistory !== 'undefined' && typeof CommentHistory.decodeHtmlEntities === 'function'
      ? CommentHistory.decodeHtmlEntities(stripped)
      : stripped
          .replace(/&nbsp;/gi, ' ')
          .replace(/&quot;/gi, '"')
          .replace(/&apos;|&#39;/gi, "'")
          .replace(/&lt;/gi, '<')
          .replace(/&gt;/gi, '>')
          .replace(/&amp;/gi, '&')
          .replace(/&#(\d+);/g, (m, n) => {
            const c = parseInt(n, 10);
            return c >= 32 && c <= 0x10ffff ? String.fromCodePoint(c) : m;
          });
  return decoded.replace(/\s+/g, ' ').trim();
}

// Подсчёт общей суммы (товары + доставка)
function calculateTotalAmount(item) {
  if (!item) return 0;
  const productField = actualFields.amountProduct;
  const deliveryField = actualFields.amountDelivery;
  const productMinor =
    typeof ZakupkiPureUtils !== 'undefined'
      ? ZakupkiPureUtils.parseAmountMinor(item[productField])
      : 0;
  const deliveryMinor =
    typeof ZakupkiPureUtils !== 'undefined'
      ? ZakupkiPureUtils.parseAmountMinor(item[deliveryField])
      : 0;
  const product = Number.isFinite(Number(productMinor)) ? Number(productMinor) : 0;
  const delivery = Number.isFinite(Number(deliveryMinor)) ? Number(deliveryMinor) : 0;
  return (product + delivery) / 100;
}

// Форматирование денег
function formatMoney(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) return '0 ₽';
  return (
    Number(amount).toLocaleString('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }) + ' ₽'
  );
}

// Получение отображаемого значения поля (списки, отделы)
function getDisplayValue(item, fieldCode, type) {
  if (!fieldCode || !item || item[fieldCode] === undefined || item[fieldCode] === null) return '—';
  const raw = item[fieldCode];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val) return '—';
  if (type === 'dept') {
    const short = settings.deptShortNames[String(val)];
    if (short) return short;
    const dept = departments.find((d) => String(d.ID) === String(val));
    return dept ? dept.NAME : String(val);
  }
  const def = fieldDefs[fieldCode];
  if (def && def.items && def.items.length) {
    const found = def.items.find((i) => String(i.ID) === String(val));
    if (found) return found.VALUE;
  }
  return String(val);
}

// ── Дедлайн: пороги и внешний вид бейджа (настройки админки) ──────────────

function parseDeadlineDate(dateStr) {
  if (!dateStr) return null;
  const rawDate = String(dateStr);
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
  const d = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

// Дней до дедлайна (0 = сегодня, отрицательные = просрочено), null для пустой/битой даты.
function getDeadlineDaysLeft(dateStr) {
  const d = parseDeadlineDate(dateStr);
  if (!d) return null;
  const now = new Date();
  const dueDay = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((dueDay - today) / 86400000);
}

function deadlineThreshold(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function getDeadlineThresholds() {
  const cfg = typeof settings === 'object' && settings ? settings : {};
  const redDays = deadlineThreshold(cfg.deadlineRedDays, 3);
  const yellowDays = deadlineThreshold(cfg.deadlineYellowDays, 7);
  // Жёлтый порог не может быть раньше красного, иначе светофор теряет смысл.
  return { redDays: redDays, yellowDays: Math.max(redDays, yellowDays) };
}

// overdue → critical (красный порог) → warning (жёлтый порог) → none.
function getDeadlineTone(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return 'none';
  const t = getDeadlineThresholds();
  if (daysLeft < 0) return 'overdue';
  if (daysLeft <= t.redDays) return 'critical';
  if (daysLeft <= t.yellowDays) return 'warning';
  return 'none';
}

function sanitizeCssColor(value, fallback) {
  const raw = String(value || '').trim();
  const safe =
    /^#[0-9a-f]{3,8}$/i.test(raw) ||
    /^(rgb|rgba|hsl|hsla)\(\s*[\d.,%\s/]+\)$/i.test(raw) ||
    /^[a-z]{3,20}$/i.test(raw);
  return safe ? raw : fallback;
}

function deadlineTagText(daysLeft) {
  const cfg = typeof settings === 'object' && settings ? settings : {};
  if (daysLeft < 0) return String(cfg.deadlineTagOverdue || 'Просрочено');
  if (daysLeft === 0) return String(cfg.deadlineTagToday || 'Сегодня');
  if (daysLeft === 1) return String(cfg.deadlineTagTomorrow || 'Завтра');
  return String(cfg.deadlineTagDays || '{n} дн.').replace(/\{n\}/g, String(daysLeft));
}

function getDeadlineToneColor(tone) {
  const cfg = typeof settings === 'object' && settings ? settings : {};
  if (tone === 'overdue' || tone === 'critical') {
    return sanitizeCssColor(cfg.deadlineCriticalColor, '#d62828');
  }
  return sanitizeCssColor(cfg.deadlineWarningColor, '#ff6d00');
}

function getDeadlineIconSvg() {
  return '<svg class="deadline-badge__icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>';
}

// Сроки выводятся капсулой только вблизи дедлайна или после его наступления.
function getDeadlineDisplay(dateStr, withStatus = true) {
  if (!dateStr) return '—';
  const d = parseDeadlineDate(dateStr);
  if (!d) return '—';
  const dateText = escapeHtml(d.toLocaleDateString('ru-RU'));
  if (!withStatus) return dateText;

  const daysLeft = getDeadlineDaysLeft(dateStr);
  const tone = getDeadlineTone(daysLeft);
  if (tone === 'none') return dateText;

  const cfg = typeof settings === 'object' && settings ? settings : {};
  if (tone === 'warning' && cfg.deadlineBadgeHideWarning === true) return dateText;

  const color = getDeadlineToneColor(tone);
  const tag = escapeHtml(deadlineTagText(daysLeft));
  const icon = cfg.deadlineBadgeShowIcon === false ? '' : getDeadlineIconSvg();
  const dateHtml =
    cfg.deadlineBadgeShowDate === false
      ? ''
      : `<span class="deadline-badge__date">${dateText}</span>`;
  const mods =
    (cfg.deadlineBadgeStyle === 'filled' ? ' deadline-badge--filled' : '') +
    (cfg.deadlineBadgeTintDate === true ? ' deadline-badge--tinted' : '');
  const cls =
    (tone === 'overdue'
      ? 'deadline-badge deadline-badge--overdue'
      : 'deadline-badge deadline-badge--soon') + mods;
  const aria = tone === 'overdue' ? `Просрочено: ${dateText}` : `Срок ${dateText}: ${tag}`;
  return `<span class="${cls}" style="--deadline-tone: ${color}" aria-label="${aria}">${icon}${dateHtml}<span class="deadline-badge__tag">${tag}</span></span>`;
}

// Извлечение информации о файле
function getFileInfo(item, fileFieldCode) {
  if (!fileFieldCode || !item || !item[fileFieldCode]) return null;
  const raw = item[fileFieldCode];
  const arr = Array.isArray(raw) ? raw : [raw];
  const file = arr.find((f) => f && (f.url || f.downloadUrl || f.id));
  if (!file) return null;
  const url = file.url || file.downloadUrl || '';
  const name = file.name || file.originalName || 'Файл';
  // urlMachine — REST-ссылка с токеном приложения: её можно читать из JS (просмотр счёта).
  return { url, name, urlMachine: file.urlMachine || '', id: file.id || '' };
}

// Парсинг числовых значений (поддержка форматов 12.345,67 и 12,345.67)
function parseAmount(v) {
  if (typeof ZakupkiPureUtils !== 'undefined') {
    const minor = ZakupkiPureUtils.parseAmountMinor(v);
    return minor === '' ? '' : minor / 100;
  }
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) v = v[0];
  if (typeof v === 'number') return isFinite(v) ? v : '';
  let s = String(v).replace(/\s/g, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    s = s.replace(',', '.');
  }
  s = s.replace(/[^\d.-]/g, '');
  const num = parseFloat(s);
  return isFinite(num) ? num : '';
}

// Формирование тела уведомления для бота
function buildBody(item, opts) {
  opts = opts || {};
  const lines = [];
  lines.push('[B]Срок:[/B] ' + formatDeadline(item[actualFields.deadlineZakup]));
  const dir = resolveCombinedDir(item);
  if (dir) lines.push('[B]Раздел/Направление:[/B] ' + dir);
  lines.push('[B]Что нужно закупить (Кратко):[/B] ' + getShortDesc(item));
  if (opts.manager) {
    const m = getMgrInfo(item);
    if (m.id) lines.push('[B]Менеджер:[/B] ' + m.name + ' (' + m.dept + ')');
  }
  if (opts.creator) {
    const c = getCreatorInfo(item);
    lines.push('[B]Кто создал запрос:[/B] ' + c.name + ' (' + c.dept + ')');
  }
  if (opts.sum) {
    const product = parseAmount(item[actualFields.amountProduct]) || 0;
    const delivery = parseAmount(item[actualFields.amountDelivery]) || 0;
    const total = product + delivery;
    if (opts.sumSplit) {
      lines.push('[B]Сумма (без доставки):[/B] ' + product.toLocaleString('ru-RU') + ' ₽');
      lines.push('[B]Сумма за доставку:[/B] ' + delivery.toLocaleString('ru-RU') + ' ₽');
      lines.push('[B]ИТОГО:[/B] ' + total.toLocaleString('ru-RU') + ' ₽');
    } else if (total) {
      lines.push('[B]Сумма:[/B] ' + total.toLocaleString('ru-RU') + ' ₽');
    }
  }
  if (opts.comment) {
    const c = item[actualFields.comment] ? cleanText(item[actualFields.comment]) : '';
    if (c) lines.push('[B]Комментарий:[/B] ' + c);
  }
  if (opts.file) {
    const f = getFileInfo(item, actualFields.fileInvoice);
    if (f && f.url && isSafeHttpUrl(f.url)) {
      lines.push('[B]Файл для скачки:[/B] [URL=' + f.url + ']' + escapeHtml(f.name) + '[/URL]');
    }
  }
  return lines.join('\n');
}

function syncLogPanelMeta() {
  const logContainer = document.getElementById('logs-container');
  const countEl = document.getElementById('logs-count');
  const filterEl = document.getElementById('logs-level-filter');
  if (!logContainer) return;
  const level = filterEl ? String(filterEl.value || 'all') : 'all';
  let visible = 0;
  const total = logContainer.children.length;
  for (let i = 0; i < total; i += 1) {
    const row = logContainer.children[i];
    const rowLevel = row.getAttribute('data-log-level') || 'info';
    const match = level === 'all' || rowLevel === level;
    row.hidden = !match;
    if (match) visible += 1;
  }
  if (countEl) {
    countEl.textContent = level === 'all' ? `${total} записей` : `${visible} из ${total}`;
  }
}

function filterLogPanel() {
  syncLogPanelMeta();
}

async function copyLogsToClipboard() {
  const logContainer = document.getElementById('logs-container');
  if (!logContainer) return;
  const lines = [];
  for (let i = 0; i < logContainer.children.length; i += 1) {
    const row = logContainer.children[i];
    if (!row.hidden) lines.push((row.textContent || '').trim());
  }
  const text = lines.join('\n');
  if (!text) {
    showToast('Нет записей для копирования', 'info');
    return;
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast(`Скопировано записей: ${lines.length}`, 'success');
  } catch {
    showToast('Не удалось скопировать логи', 'error');
  }
}

// Очистка панели логов (вызывается из index.html по клику кнопки "Очистить")
function clearLogPanel() {
  const logContainer = document.getElementById('logs-container');
  const countEl = document.getElementById('logs-count');
  if (logContainer) {
    logContainer.innerHTML = '';
  }
  if (countEl) {
    countEl.textContent = '0 записей';
  }
  logAction('Лог очищен', 'info');
}

function isDraftPurchase(item) {
  if (!item || !item.xmlId) return false;
  return /(?:^|_)DRAFT(?:_|$)/i.test(String(item.xmlId));
}

// Экспорт в глобальную область
window.isDraftPurchase = isDraftPurchase;
window.getApiErrorMessage = getApiErrorMessage;
window.escapeHtml = escapeHtml;
window.isSafeHttpUrl = isSafeHttpUrl;
window.logAction = logAction;
window.showToast = showToast;
window.cleanText = cleanText;
window.calculateTotalAmount = calculateTotalAmount;
window.formatMoney = formatMoney;
window.getDisplayValue = getDisplayValue;
window.getDeadlineDisplay = getDeadlineDisplay;
window.getDeadlineDaysLeft = getDeadlineDaysLeft;
window.getDeadlineTone = getDeadlineTone;
window.getDeadlineThresholds = getDeadlineThresholds;
window.deadlineTagText = deadlineTagText;
window.getDeadlineToneColor = getDeadlineToneColor;
window.getDeadlineIconSvg = getDeadlineIconSvg;
window.getFileInfo = getFileInfo;
window.parseAmount = parseAmount;
window.buildBody = buildBody;
window.clearLogPanel = clearLogPanel;
window.filterLogPanel = filterLogPanel;
window.copyLogsToClipboard = copyLogsToClipboard;
