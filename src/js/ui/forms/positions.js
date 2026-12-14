// js/ui/forms/positions.js — Карточки позиций закупки

const ICON_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const ICON_OPEN_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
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
  const has = linkEl && String(linkEl.value || '').trim();
  const iconBtn = card.querySelector('.btn-icon-link');
  if (iconBtn) {
    iconBtn.disabled = !has;
    iconBtn.dataset.url = has ? String(linkEl.value).trim() : '';
    iconBtn.classList.toggle('has-link', !!has);
    iconBtn.title = has ? 'Открыть ссылку' : 'Ссылка не добавлена';
    iconBtn.setAttribute('aria-label', iconBtn.title);
  }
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

  const purposeChips = _topPurposes.length
    ? '<div class="chip-row"><span class="chip-hint">Частые варианты</span>' +
      _topPurposes
        .map(function (p) {
          return `<span class="chip" data-val="${escapeHtml(p)}" onclick="applyChip(this)">${escapeHtml(p)}</span>`;
        })
        .join('') +
      '</div>'
    : '';

  const supplierChips = _topSuppliers.length
    ? '<div class="chip-row"><span class="chip-hint">Частые поставщики</span>' +
      _topSuppliers
        .map(function (p) {
          return `<span class="chip" data-val="${escapeHtml(p)}" onclick="applyChip(this)">${escapeHtml(p)}</span>`;
        })
        .join('') +
      '</div>'
    : '';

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
          <input type="text" class="det-purpose" value="${escapeHtml(purposeVal)}" placeholder="">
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
            <input type="text" class="det-supplier" value="${escapeHtml(supplierVal)}" placeholder="Например: Ozon">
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

function addDataDetailRow() {
  const tr = document.createElement('tr');
  tr.innerHTML =
    `<td><input type="text" class="data-det-name"></td>` +
    `<td><input type="text" class="data-det-purpose"></td>` +
    `<td><span class="cell-unit"><input type="number" class="data-det-price" step="0.01" min="0" oninput="calculateDataRowTotal(this)"><i>₽</i></span></td>` +
    `<td><span class="cell-unit"><input type="number" class="data-det-qty" step="1" min="0" oninput="calculateDataRowTotal(this)"><i>шт.</i></span></td>` +
    `<td><span class="cell-unit"><input type="text" class="data-det-total" readonly><i>₽</i></span></td>` +
    `<td><input type="text" class="data-det-supplier"></td>` +
    `<td><input type="url" class="data-det-link"></td>` +
    `<td class="text-center" style="text-align:center;"><button type="button" class="btn-remove-row" title="Удалить строку" aria-label="Удалить строку" onclick="removeDataRow(this);">&times;</button></td>`;
  const tbody = document.getElementById('data-detail-tbody');
  if (tbody) tbody.appendChild(tr);
  syncDataDetailTotals();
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
    if (totalEl) totalEl.value = res.total > 0 ? res.total.toFixed(2) : '';
  });
  if (allValid && hasAnyValue) {
    const amountInput = document.getElementById('data-amount-product');
    if (amountInput) amountInput.value = sum > 0 ? sum.toFixed(2) : '';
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
  const el = document.getElementById('data-sum-summary');
  if (!el) return;
  const fmt =
    typeof formatMoney === 'function'
      ? formatMoney
      : function (n) {
          return n + ' ₽';
        };
  const label = count === 1 ? 'позиция' : count > 1 ? 'позиции' : 'позиций';
  const text =
    count +
    ' ' +
    label +
    ' · Σ без доставки: ' +
    fmt(sumWithout) +
    ' · итог с доставкой: ' +
    fmt(totalWith);
  if (el.innerText !== undefined) el.innerText = text;
  else if (el.textContent !== undefined) el.textContent = text;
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
  if (totalEl) totalEl.value = res.total > 0 ? res.total.toFixed(2) : '';
  syncDataDetailTotals();
}

function removeDataRow(btn) {
  const tr = btn && btn.closest ? btn.closest('tr') : null;
  if (!tr) return;
  if (typeof confirm === 'function' && !confirm('Удалить строку?')) return;
  if (typeof tr.remove === 'function') tr.remove();
  syncDataDetailTotals();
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
