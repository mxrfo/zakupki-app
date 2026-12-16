// js/ui/forms/positions.js — Карточки позиций закупки

const ICON_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const ICON_OPEN_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
const ICON_PENCIL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
function renderEmptyState() {
  const container = document.getElementById('purchase-items-container');
  if (!container) return;
  updateToggleAllBtnState();
  if (container.querySelector('.pos-card')) {
    const es = container.querySelector('.pos-empty');
    if (es) es.remove();
    return;
  }
  if (container.querySelector('.pos-empty')) return;
  const div = document.createElement('div');
  div.className = 'pos-empty';
  div.innerHTML =
    '<b>Детализация необязательна</b>Можно сохранить запрос без позиций, либо добавить их вручную или «Выбрать из прошлых».';
  container.appendChild(div);
}

function removeDetailRow(btn) {
  const card = btn.closest('.pos-card');
  if (card) card.remove();
  updatePositionNumbers();
  updateToggleAllBtnState();
  calculateAllTotals();
  renderEmptyState();
  maybeAutoFillShortDesc();
}

function updateToggleAllBtnState() {
  const btn = document.getElementById('btn-toggle-all-positions');
  const container = document.getElementById('purchase-items-container');
  if (!btn || !container) return;

  const cards = Array.from(container.querySelectorAll('.pos-card'));
  const collapsed = container.classList.contains('is-collapsed');
  btn.hidden = cards.length < 2;
  const label = collapsed ? 'Развернуть все' : 'Свернуть все';
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.classList.toggle('is-collapsed', collapsed);
}

function toggleAllPositions() {
  const container = document.getElementById('purchase-items-container');
  if (!container) return;

  const cards = Array.from(container.querySelectorAll('.pos-card'));
  if (cards.length === 0) {
    updateToggleAllBtnState();
    return;
  }

  const collapse = !container.classList.contains('is-collapsed');
  container.classList.toggle('is-collapsed', collapse);
  cards.forEach(function (card) {
    card.open = !collapse;
  });
  updateToggleAllBtnState();
  if (collapse) {
    container.scrollTo({ top: 0, behavior: 'auto' });
    container.dataset.currentPos = '0';
    const label = document.getElementById('position-nav-label');
    if (label) label.textContent = '1 / ' + cards.length;
  }
}

function updatePositionNumbers() {
  document.querySelectorAll('#purchase-items-container .pos-card').forEach(function (card, idx) {
    const num = card.querySelector('.pos-num');
    if (num) num.textContent = 'Позиция ' + (idx + 1);
  });
}

function updateLinkBtnState(card) {
  if (!card) return;
  const linkEl = card.querySelector('.det-link') || card.querySelector('.data-det-link');
  const url = linkEl ? String(linkEl.value || '').trim() : '';
  const has = !!url;
  card.querySelectorAll('.btn-icon-link').forEach(function (iconBtn) {
    iconBtn.disabled = !has;
    iconBtn.dataset.url = url;
    iconBtn.classList.toggle('has-link', has);
    iconBtn.title = has ? 'Открыть ссылку' : 'Ссылка не добавлена';
    iconBtn.setAttribute('aria-label', iconBtn.title);
  });
  const cell = card.querySelector('.link-cell');
  if (cell) {
    cell.classList.toggle('has-link', has);
    const domain = cell.querySelector('.link-cell__domain');
    if (domain) {
      const domainText = domain.querySelector
        ? domain.querySelector('.link-cell__domain-text')
        : null;
      (domainText || domain).textContent = dataLinkDomain(url);
      domain.title = url;
      if (domain.dataset) domain.dataset.url = url;
      if ('disabled' in domain) domain.disabled = !has;
    }
    // С URL — только иконка карандаша; без URL — компактная кнопка «+ Ссылка».
    const editTxt = cell.querySelector('.link-cell__edit .bl-txt');
    if (editTxt) editTxt.textContent = has ? '' : '+ Ссылка';
    const editBtn = cell.querySelector('.link-cell__edit');
    if (editBtn && typeof editBtn.setAttribute === 'function') {
      const editLabel = has ? 'Изменить ссылку' : '+ Ссылка';
      editBtn.setAttribute('aria-label', editLabel);
      editBtn.title = editLabel;
    }
  }
}

// dataLinkDomain — короткое имя сайта для ячейки ссылки.
function dataLinkDomain(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    if (typeof URL === 'function') {
      const parsed = new URL(raw);
      const host = String(parsed.hostname || '').replace(/^www\./i, '');
      if (host) return host;
    }
  } catch (e) {
    // невалидный URL — разбираем строкой ниже
  }
  return raw
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split(/[/?#]/)[0];
}

function addDetailRow(data) {
  data = data || {};
  const container = document.getElementById('purchase-items-container');
  const es = container.querySelector('.pos-empty');
  if (es) es.remove();

  const details = document.createElement('details');
  details.className = 'pos-card';
  details.open = true;
  details.addEventListener('toggle', updateToggleAllBtnState);

  const nameVal = data.name || '';
  const linkVal = data.link || '';
  const qtyVal = data.qty || '';
  const priceVal = data.price || '';
  const supplierVal = data.supplier || '';
  const articleVal = data.article || '';
  const purposeVal = data.purpose || '';
  const noteVal = data.note || '';

  const totalVal = parseFloat(priceVal) * parseFloat(qtyVal) || 0;
  const totalTxt = totalVal > 0 ? totalVal.toFixed(2) + ' ₽' : '0.00 ₽';

  const hasExtra = !!(supplierVal || articleVal || noteVal);

  const chipRow = function (label, values) {
    if (!values.length) return '';
    return (
      '<div class="chip-row" hidden>' +
      `<span class="chip-hint">${label}</span>` +
      values
        .map(function (p) {
          return `<span class="chip" data-val="${escapeHtml(p)}" onmousedown="event.preventDefault()" onclick="applyChip(this)">${escapeHtml(p)}</span>`;
        })
        .join('') +
      '</div>'
    );
  };
  const purposeChips = chipRow('Частые варианты', _topPurposes);
  const supplierChips = chipRow('Частые поставщики', _topSuppliers);

  details.innerHTML = `
    <summary class="pos-head">
      <span class="pos-chev"></span>
      <span class="pos-num">Позиция</span>
      <span class="pos-preview ${nameVal ? '' : 'empty'}">${escapeHtml(nameVal || 'Без названия')}</span>
      <span class="pos-total">${totalTxt}</span>
      <button type="button" class="pos-del" title="Удалить позицию" onclick="event.preventDefault(); event.stopPropagation(); removeDetailRow(this);">&times;</button>
    </summary>
    <div class="pos-body">
      <div class="pos-main">
        <div class="form-group pg-name">
          <label>Наименование</label>
          <input type="text" class="det-name" value="${escapeHtml(nameVal)}" placeholder="Что закупаем"
            oninput="onDetNameInput(this)" onblur="smartParseItemLine(this); hideSuggestions();" onpaste="handleItemsPaste(event)">
        </div>
        <div class="form-group pg-purpose">
          <label>Цель</label>
          <input type="text" class="det-purpose" value="${escapeHtml(purposeVal)}" placeholder="" oninput="syncChipRow(this)" onfocus="syncChipRow(this)" onblur="scheduleChipRowSync(this)">
          ${purposeChips}
        </div>
        <div class="form-group pg-price">
          <label>Цена с НДС</label>
          <div class="unit-input">
            <input type="number" class="det-price" step="0.01" placeholder="0.00" value="${escapeHtml(String(priceVal))}" oninput="calculateRowTotal(this)">
            <span class="unit">₽</span>
          </div>
        </div>
        <div class="form-group pg-qty">
          <label>Кол-во</label>
          <div class="unit-input">
            <input type="number" class="det-qty" step="1" placeholder="0" value="${escapeHtml(String(qtyVal))}" oninput="calculateRowTotal(this)">
            <span class="unit">шт.</span>
          </div>
        </div>
        <div class="form-group pg-link">
          <label>Ссылка</label>
          <input type="url" class="det-link" value="${escapeHtml(linkVal)}" placeholder="https://..." oninput="updateLinkBtnState(this.closest('.pos-card'))">
        </div>
        <div class="pg-link-open">
          <button type="button" class="btn-icon-link ${linkVal ? 'has-link' : ''}" title="${linkVal ? 'Открыть ссылку' : 'Ссылка не добавлена'}" aria-label="${linkVal ? 'Открыть ссылку' : 'Ссылка не добавлена'}" data-url="${escapeHtml(linkVal)}"
            onclick="openLink(this)" ${linkVal ? '' : 'disabled'}
            >
            ${ICON_OPEN_LINK}
          </button>
        </div>
      </div>
      <details class="pos-extra"${hasExtra ? ' open' : ''}>
        <summary>Поставщик, артикул, примечание</summary>
        <div class="pos-grid">
          <div class="form-group pg-supplier">
            <label>Поставщик</label>
            <input type="text" class="det-supplier" value="${escapeHtml(supplierVal)}" placeholder="Например: Ozon" oninput="syncChipRow(this)" onfocus="syncChipRow(this)" onblur="scheduleChipRowSync(this)">
            ${supplierChips}
          </div>
          <div class="form-group pg-article">
            <label>Артикул</label>
            <input type="text" class="det-article" value="${escapeHtml(articleVal)}" placeholder="">
          </div>
          <div class="form-group pg-note">
            <label>Примечание</label>
            <input type="text" class="det-note" value="${escapeHtml(noteVal)}" placeholder="">
          </div>
        </div>
      </details>
    </div>`;

  container.appendChild(details);
  container.classList.remove('is-collapsed');
  container.dataset.currentPos = String(container.querySelectorAll('.pos-card').length - 1);
  updatePositionNumbers();
  updateToggleAllBtnState();
  renderEmptyState();
}

// Чипы-подсказки показываем только у активного поля с введённым значением.
function syncChipRow(input) {
  if (!input) return;
  const group = input.closest('.form-group');
  const row = group && group.querySelector('.chip-row');
  if (!row) return;
  const active = typeof document !== 'undefined' && document.activeElement === input;
  row.hidden = !(active && String(input.value || '').trim());
}

function scheduleChipRowSync(input) {
  setTimeout(function () {
    syncChipRow(input);
  }, 0);
}

function calculateRowTotal(input) {
  const card = input.closest('.pos-card');
  const price = parseFloat(card.querySelector('.det-price').value) || 0;
  const qty = parseFloat(card.querySelector('.det-qty').value) || 0;
  const total = price * qty;
  const txt = total > 0 ? total.toFixed(2) + ' ₽' : '0.00 ₽';
  const head = card.querySelector('.pos-total');
  if (head) head.textContent = txt;
  const readout = card.querySelector('.det-total');
  if (readout) readout.textContent = txt;
  calculateAllTotals();
}

function calculateAllTotals() {
  let sum = 0;
  document.querySelectorAll('.pos-card').forEach(function (card) {
    const price = parseFloat(card.querySelector('.det-price').value) || 0;
    const qty = parseFloat(card.querySelector('.det-qty').value) || 0;
    sum += price * qty;
  });
  const amountInput = document.getElementById('create-amount-product');
  amountInput.value = sum > 0 ? sum.toFixed(2) : '';
  updateHeaderSum();
  if (createStep === 3) renderCreateSummary();
}

function updateHeaderSum() {
  const el = document.getElementById('create-header-sum');
  if (!el) return;
  const sum = parseFloat(document.getElementById('create-amount-product').value) || 0;
  el.innerText =
    typeof formatMoney === 'function'
      ? formatMoney(sum)
      : sum.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
  el.classList.toggle('hidden', sum <= 0);
}

// formatDataRowTotal — сумма строки: пусто/ноль не показываем, тысячи с пробелом.
function formatDataRowTotal(amount) {
  if (amount === undefined || amount === null || amount === '') return '';
  const n =
    typeof amount === 'number'
      ? amount
      : Number(String(amount).replace(/\s+/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return '';
  return formatDataMoneyValue(n);
}

// dataDetailRowHtml — единая разметка строки детализации (ST-02 / ST-04).
function dataDetailRowHtml(values) {
  const v = values || {};
  const esc =
    typeof escapeHtml === 'function'
      ? escapeHtml
      : function (val) {
          return val === undefined || val === null ? '' : String(val);
        };
  const total = formatDataRowTotal(v.total);
  const index = v.index === undefined || v.index === null ? '' : String(v.index);
  const link = v.link === undefined || v.link === null ? '' : String(v.link).trim();
  const hasLink = link !== '';
  const domain = dataLinkDomain(link);
  const editLabel = hasLink ? 'Изменить ссылку' : '+ Ссылка';
  return (
    `<td class="col-index"><span class="data-row-index">${esc(index)}</span></td>` +
    `<td class="col-name"><textarea rows="1" class="data-det-name" placeholder="Наименование" oninput="autoGrowDataName(this)">${esc(v.name || '')}</textarea></td>` +
    `<td class="col-purpose"><input type="text" class="data-det-purpose" placeholder="Для чего закупается" value="${esc(v.purpose || '')}"></td>` +
    `<td class="col-price"><span class="cell-unit"><input type="number" class="data-det-price" step="0.01" min="0" placeholder="0" value="${esc(v.price || '')}" oninput="calculateDataRowTotal(this)"><i>₽</i></span></td>` +
    `<td class="col-qty"><span class="cell-unit"><input type="number" class="data-det-qty" step="1" min="0" placeholder="0" value="${esc(v.qty || '')}" oninput="calculateDataRowTotal(this)"><i>шт.</i></span></td>` +
    `<td class="col-total"><span class="cell-unit"><output class="data-det-total" aria-label="Сумма по позиции">${esc(total)}</output><i>₽</i></span></td>` +
    `<td class="col-supplier"><input type="text" class="data-det-supplier" placeholder="Поставщик / сайт" value="${esc(v.supplier || '')}"></td>` +
    `<td class="col-link">` +
    `<input type="url" class="data-det-link link-hidden" aria-label="Ссылка на позицию" value="${esc(link)}">` +
    `<div class="link-cell${hasLink ? ' has-link' : ''}">` +
    `<button type="button" class="link-cell__domain" title="${esc(link)}" aria-label="${hasLink ? 'Открыть ссылку: ' + esc(domain) : 'Ссылка не добавлена'}" data-url="${esc(link)}" onclick="openLink(this)"${hasLink ? '' : ' disabled'}><span class="link-cell__domain-text">${esc(domain)}</span><span class="link-cell__arrow" aria-hidden="true">↗</span></button>` +
    `<button type="button" class="btn-link-action link-cell__edit" title="${esc(editLabel)}" aria-label="${esc(editLabel)}" onclick="openAiParseModal(this)"><span class="link-cell__edit-icon" aria-hidden="true">${ICON_PENCIL}</span><span class="bl-txt">${hasLink ? '' : '+ Ссылка'}</span></button>` +
    `</div>` +
    `</td>` +
    `<td class="col-actions"><button type="button" class="btn-remove-row" title="Удалить строку" aria-label="Удалить строку" onclick="removeDataRow(this);">&times;</button></td>`
  );
}

// autoGrowDataName — наименование в 2+ строки вместо горизонтальной прокрутки input.
function autoGrowDataName(input) {
  if (!input || !input.style) return;
  input.style.height = 'auto';
  if (typeof input.scrollHeight === 'number') input.style.height = input.scrollHeight + 'px';
}

function addDataDetailRow() {
  const tr = document.createElement('tr');
  tr.innerHTML = dataDetailRowHtml({ index: getDataDetailRows().length + 1 });
  // Ссылку в строке рисует собственный link-cell; декоратор ai-parser не нужен.
  tr.dataset.aiDecorated = '1';
  const tbody = document.getElementById('data-detail-tbody');
  if (tbody) tbody.appendChild(tr);
  syncDataDetailTotals();
}

function renumberDataDetailRows() {
  getDataDetailRows().forEach(function (tr, i) {
    const el = tr.querySelector ? tr.querySelector('.data-row-index') : null;
    if (el) el.textContent = String(i + 1);
  });
}

// pluralizeRu — русское склонение существительного по числу.
function pluralizeRu(count, one, few, many) {
  const n = Math.abs(Math.trunc(Number(count) || 0));
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function formatPositionCount(count) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  return n + ' ' + pluralizeRu(n, 'позиция', 'позиции', 'позиций');
}

// Строка считается заполненной, если в ней есть любое пользовательское значение.
const DATA_DETAIL_VALUE_SELECTORS = [
  '.data-det-name',
  '.data-det-purpose',
  '.data-det-price',
  '.data-det-qty',
  '.data-det-supplier',
  '.data-det-link',
];

function isDataDetailRowFilled(tr) {
  if (!tr || !tr.querySelector) return false;
  return DATA_DETAIL_VALUE_SELECTORS.some(function (sel) {
    const el = tr.querySelector(sel);
    return !!(el && String(el.value || '').trim());
  });
}

function countFilledDataPositions(rows) {
  const list = Array.isArray(rows) ? rows : getDataDetailRows();
  return list.reduce(function (acc, tr) {
    return acc + (isDataDetailRowFilled(tr) ? 1 : 0);
  }, 0);
}

// formatDataMoneyValue — число без валюты для крупных KPI-значений.
function formatDataMoneyValue(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

// parseDataAmountInput — строгий разбор числового поля через parseAmount.
// Пустое значение — допустимо (null), нечисловое или отрицательное — ошибка.
function parseDataAmountInput(value) {
  if (value === undefined || value === null) return { ok: true, value: null };
  const s = String(value).trim();
  if (s === '') return { ok: true, value: null };
  const parsed = parseAmount(s);
  if (!Number.isFinite(parsed)) return { ok: false, value: null };
  if (parsed < 0) return { ok: false, value: null };
  return { ok: true, value: parsed };
}

// computeDataRowTotal — total строки = price × qty; некорректные значения не дают 0.
function computeDataRowTotal(priceRaw, qtyRaw) {
  const p = parseDataAmountInput(priceRaw);
  if (!p.ok) return { ok: false };
  const q = parseDataAmountInput(qtyRaw);
  if (!q.ok) return { ok: false };
  return { ok: true, total: (p.value || 0) * (q.value || 0) };
}

function getDataDetailRows() {
  const tbody = document.getElementById('data-detail-tbody');
  if (!tbody || !tbody.querySelectorAll) return [];
  return Array.prototype.slice.call(tbody.querySelectorAll('tr'));
}

// syncDataDetailTotals — Σ строк -> data-amount-product, сводка в #data-sum-summary.
// Если в строках нет ни одного введённого price/qty, сумму товара не перезаписываем
// (сохраняем вручную введённое/сохранённое значение), но сводку обновляем.
function syncDataDetailTotals() {
  const rows = getDataDetailRows();
  let sum = 0;
  let count = rows.length;
  let allValid = true;
  let hasAnyValue = false;
  rows.forEach(function (tr) {
    const priceEl = tr.querySelector('.data-det-price');
    const qtyEl = tr.querySelector('.data-det-qty');
    const totalEl = tr.querySelector('.data-det-total');
    const priceRaw = priceEl ? String(priceEl.value || '').trim() : '';
    const qtyRaw = qtyEl ? String(qtyEl.value || '').trim() : '';
    if (priceRaw !== '' || qtyRaw !== '') hasAnyValue = true;
    const res = computeDataRowTotal(priceRaw, qtyRaw);
    if (!res.ok) {
      allValid = false;
      if (totalEl) totalEl.value = '';
      return;
    }
    if (res.total > 0) sum += res.total;
    if (totalEl) totalEl.value = formatDataRowTotal(res.total);
  });
  if (allValid && hasAnyValue) {
    const amountInput = document.getElementById('data-amount-product');
    // Единый формат с итогом строки/KPI: без trailing «.00» (250, а не 250.00).
    if (amountInput) amountInput.value = sum > 0 ? String(Number(sum.toFixed(2))) : '';
  }
  updateDataSumSummary(count);
}

function updateDataSumSummary(count) {
  const amountEl = document.getElementById('data-amount-product');
  let sumWithout = 0;
  if (amountEl) {
    const v = parseDataAmountInput(String(amountEl.value || '').trim());
    if (v.ok && v.value !== null) sumWithout = v.value;
  }
  let delivery = 0;
  const deliveryEl = document.getElementById('data-amount-delivery');
  if (deliveryEl) {
    const v = parseDataAmountInput(String(deliveryEl.value || '').trim());
    if (v.ok && v.value !== null) delivery = v.value;
  }
  const totalWith = sumWithout + delivery;
  const filled = countFilledDataPositions();
  const el = document.getElementById('data-sum-summary');
  const fmt =
    typeof formatMoney === 'function'
      ? formatMoney
      : function (n) {
          return n + ' ₽';
        };
  if (el) {
    const text =
      formatPositionCount(count) +
      ' · Σ без доставки: ' +
      fmt(sumWithout) +
      ' · итог с доставкой: ' +
      fmt(totalWith);
    if (el.innerText !== undefined) el.innerText = text;
    else if (el.textContent !== undefined) el.textContent = text;
  }
  const setText = function (id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  };
  setText('data-kpi-total', formatDataMoneyValue(totalWith));
  setText('data-kpi-count', formatPositionCount(filled));
  setText('data-modal-sub', 'Заполнено: ' + formatPositionCount(filled));
  setText('data-details-count-inline', '· ' + formatPositionCount(filled));
  setText('data-footer-count', String(filled));
  setText('data-footer-total', fmt(totalWith));

  const submitBtn =
    typeof document.querySelector === 'function'
      ? document.querySelector('#form-data button[type="submit"]')
      : null;
  if (submitBtn && submitBtn.dataset) {
    const rows = getDataDetailRows();
    const ready =
      sumWithout > 0 &&
      filled > 0 &&
      rows.every(function (tr) {
        if (!isDataDetailRowFilled(tr)) return true;
        const nameEl = tr.querySelector ? tr.querySelector('.data-det-name') : null;
        return !!(nameEl && String(nameEl.value || '').trim());
      });
    submitBtn.dataset.ready = ready ? 'true' : 'false';
  }
}

function refreshDataSumSummary() {
  updateDataSumSummary(getDataDetailRows().length);
}

function calculateDataRowTotal(input) {
  const tr = input && input.closest ? input.closest('tr') : null;
  if (!tr) return;
  const priceEl = tr.querySelector('.data-det-price');
  const qtyEl = tr.querySelector('.data-det-qty');
  const totalEl = tr.querySelector('.data-det-total');
  const priceRaw = priceEl ? String(priceEl.value || '').trim() : '';
  const qtyRaw = qtyEl ? String(qtyEl.value || '').trim() : '';
  const res = computeDataRowTotal(priceRaw, qtyRaw);
  if (!res.ok) {
    if (totalEl) totalEl.value = '';
    return;
  }
  if (totalEl) totalEl.value = formatDataRowTotal(res.total);
  syncDataDetailTotals();
}

function removeDataRow(btn) {
  const tr = btn && btn.closest ? btn.closest('tr') : null;
  if (!tr) return;
  if (typeof confirm === 'function' && !confirm('Удалить строку?')) return;
  if (typeof tr.remove === 'function') tr.remove();
  renumberDataDetailRows();
  // Пустая детализация всегда оставляет одну стартовую строку.
  if (!getDataDetailRows().length) addDataDetailRow();
  else syncDataDetailTotals();
}

function updateFileName(input) {
  const display = document.getElementById('file-name-display');
  if (!display) return;
  if (input.files && input.files.length) {
    display.innerText = '✅ Выбран: ' + input.files[0].name;
    display.style.color = '#10b981';
  } else {
    display.innerText = 'Нажмите, чтобы выбрать файл';
    display.style.color = '#0f172a';
  }
}

function openLink(btn) {
  // 🆕 Проверка: если кнопка disabled или URL пустой — ничего не делаем
  if (btn.disabled) return;
  const url = btn.dataset.url;
  if (!url || !url.trim()) return;
  window.open(url, '_blank', 'noopener');
}

function initResizableTable(tableId) {
  const table = document.getElementById(tableId);
  if (!table) return;
  const ths = table.querySelectorAll('thead th');
  ths.forEach(function (th, idx) {
    if (idx === ths.length - 1) return;
    if (th.querySelector('.resize-handle')) return;
    const handle = document.createElement('div');
    handle.className = 'resize-handle';
    th.appendChild(handle);
    handle.addEventListener('mousedown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      handle.classList.add('active');
      const startX = e.pageX,
        startWidth = th.offsetWidth;
      function onMove(ev) {
        th.style.width = Math.max(60, startWidth + (ev.pageX - startX)) + 'px';
      }
      function onUp() {
        handle.classList.remove('active');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  });
}

window.renderEmptyState = renderEmptyState;
window.removeDetailRow = removeDetailRow;
window.updatePositionNumbers = updatePositionNumbers;
window.updateToggleAllBtnState = updateToggleAllBtnState;
window.toggleAllPositions = toggleAllPositions;
window.updateLinkBtnState = updateLinkBtnState;
window.addDetailRow = addDetailRow;
window.calculateRowTotal = calculateRowTotal;
window.calculateAllTotals = calculateAllTotals;
window.updateHeaderSum = updateHeaderSum;
window.addDataDetailRow = addDataDetailRow;
window.dataDetailRowHtml = dataDetailRowHtml;
window.autoGrowDataName = autoGrowDataName;
window.pluralizeRu = pluralizeRu;
window.formatPositionCount = formatPositionCount;
window.isDataDetailRowFilled = isDataDetailRowFilled;
window.countFilledDataPositions = countFilledDataPositions;
window.formatDataMoneyValue = formatDataMoneyValue;
window.formatDataRowTotal = formatDataRowTotal;
window.dataLinkDomain = dataLinkDomain;
window.calculateDataRowTotal = calculateDataRowTotal;
window.syncDataDetailTotals = syncDataDetailTotals;
window.updateDataSumSummary = updateDataSumSummary;
window.refreshDataSumSummary = refreshDataSumSummary;
window.getDataDetailRows = getDataDetailRows;
window.removeDataRow = removeDataRow;
window.parseDataAmountInput = parseDataAmountInput;
window.computeDataRowTotal = computeDataRowTotal;
window.updateFileName = updateFileName;
window.openLink = openLink;
window.initResizableTable = initResizableTable;
