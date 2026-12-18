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
  syncPositionScopeView('create');
}

function updateToggleAllBtnState() {
  const btn = document.getElementById('btn-toggle-all-positions');
  const container = document.getElementById('purchase-items-container');
  if (!btn || !container) return;

  // В режиме одной активной карточки кнопка массового сворачивания не нужна.
  btn.hidden = true;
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
  const trimmedLink = String(linkVal || '').trim();
  const hasLink = !!trimmedLink;
  const linkDomain = dataLinkDomain(trimmedLink);
  const editLinkLabel = hasLink ? 'Изменить ссылку' : '+ Ссылка';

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
          <input type="url" class="det-link link-hidden" aria-label="Ссылка на позицию" value="${escapeHtml(trimmedLink)}" oninput="updateLinkBtnState(this.closest('.pos-card'))">
          <div class="link-cell${hasLink ? ' has-link' : ''}">
            <button type="button" class="link-cell__domain" title="${escapeHtml(trimmedLink)}" aria-label="${hasLink ? 'Открыть ссылку: ' + escapeHtml(linkDomain) : 'Ссылка не добавлена'}" data-url="${escapeHtml(trimmedLink)}" onclick="openLink(this)"${hasLink ? '' : ' disabled'}><span class="link-cell__domain-text">${escapeHtml(linkDomain)}</span><span class="link-cell__arrow" aria-hidden="true">↗</span></button>
            <button type="button" class="btn-link-action link-cell__edit" title="${escapeHtml(editLinkLabel)}" aria-label="${escapeHtml(editLinkLabel)}" onclick="openAiParseModal(this)"><span class="link-cell__edit-icon" aria-hidden="true">${ICON_PENCIL}</span><span class="bl-txt">${hasLink ? '' : '+ Ссылка'}</span></button>
          </div>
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

  details.dataset.aiDecorated = '1';
  container.appendChild(details);
  container.classList.remove('is-collapsed');
  const searchEl = document.getElementById('create-pos-search');
  if (searchEl && searchEl.value) searchEl.value = '';
  container.dataset.currentPos = String(container.querySelectorAll('.pos-card').length - 1);
  updatePositionNumbers();
  updateToggleAllBtnState();
  renderEmptyState();
  syncPositionScopeView('create');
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

// dataDetailRowHtml — единая разметка карточки позиции в #modal-data (ST-02 / ST-04).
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
  const name = v.name === undefined || v.name === null ? '' : String(v.name);
  const supplier = v.supplier === undefined || v.supplier === null ? '' : String(v.supplier);
  const article = v.article === undefined || v.article === null ? '' : String(v.article);
  const note = v.note === undefined || v.note === null ? '' : String(v.note);
  const hasExtra = !!(supplier.trim() || article.trim() || note.trim());
  const link = v.link === undefined || v.link === null ? '' : String(v.link).trim();
  const hasLink = link !== '';
  const domain = dataLinkDomain(link);
  const editLabel = hasLink ? 'Изменить ссылку' : '+ Ссылка';
  return (
    `<summary class="pos-head">` +
    `<span class="pos-chev"></span>` +
    `<span class="pos-num">Позиция <span class="data-row-index">${esc(index)}</span></span>` +
    `<span class="pos-preview ${name.trim() ? '' : 'empty'}">${esc(name.trim() || 'Без названия')}</span>` +
    `<span class="pos-total-unit"><output class="pos-total data-det-total" aria-label="Сумма по позиции">${esc(total)}</output><i aria-hidden="true">₽</i></span>` +
    `<button type="button" class="pos-del btn-remove-row" title="Удалить строку" aria-label="Удалить строку" onclick="event.preventDefault(); event.stopPropagation(); removeDataRow(this);">&times;</button>` +
    `</summary>` +
    `<div class="pos-body">` +
    `<div class="pos-main data-pos-main">` +
    `<div class="form-group pg-name">` +
    `<label>Наименование <span class="data-kpi__req">*</span></label>` +
    `<textarea rows="1" class="data-det-name" placeholder="Что закупаем" oninput="autoGrowDataName(this)" onblur="if(typeof smartParseItemLine==='function')smartParseItemLine(this)" onpaste="if(typeof handleItemsPaste==='function')handleItemsPaste(event)">${esc(name)}</textarea>` +
    `</div>` +
    `<div class="form-group pg-purpose">` +
    `<label>Цель</label>` +
    `<input type="text" class="data-det-purpose" placeholder="Для чего закупается" value="${esc(v.purpose || '')}">` +
    `</div>` +
    `<div class="form-group pg-price">` +
    `<label>Цена с НДС</label>` +
    `<div class="unit-input">` +
    `<input type="number" class="data-det-price" step="0.01" min="0" placeholder="0" value="${esc(v.price || '')}" oninput="calculateDataRowTotal(this)">` +
    `<span class="unit">₽</span>` +
    `</div>` +
    `</div>` +
    `<div class="form-group pg-qty">` +
    `<label>Кол-во</label>` +
    `<div class="unit-input">` +
    `<input type="number" class="data-det-qty" step="1" min="0" placeholder="0" value="${esc(v.qty || '')}" oninput="calculateDataRowTotal(this)">` +
    `<span class="unit">шт.</span>` +
    `</div>` +
    `</div>` +
    `<div class="form-group pg-link">` +
    `<label>Ссылка</label>` +
    `<input type="url" class="data-det-link link-hidden" aria-label="Ссылка на позицию" value="${esc(link)}">` +
    `<div class="link-cell${hasLink ? ' has-link' : ''}">` +
    `<button type="button" class="link-cell__domain" title="${esc(link)}" aria-label="${hasLink ? 'Открыть ссылку: ' + esc(domain) : 'Ссылка не добавлена'}" data-url="${esc(link)}" onclick="openLink(this)"${hasLink ? '' : ' disabled'}><span class="link-cell__domain-text">${esc(domain)}</span><span class="link-cell__arrow" aria-hidden="true">↗</span></button>` +
    `<button type="button" class="btn-link-action link-cell__edit" title="${esc(editLabel)}" aria-label="${esc(editLabel)}" onclick="openAiParseModal(this)"><span class="link-cell__edit-icon" aria-hidden="true">${ICON_PENCIL}</span><span class="bl-txt">${hasLink ? '' : '+ Ссылка'}</span></button>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `<details class="pos-extra"${hasExtra ? ' open' : ''}>` +
    `<summary>Поставщик, артикул, примечание</summary>` +
    `<div class="pos-grid">` +
    `<div class="form-group pg-supplier">` +
    `<label>Поставщик</label>` +
    `<input type="text" class="data-det-supplier" placeholder="Например: Ozon" value="${esc(supplier)}">` +
    `</div>` +
    `<div class="form-group pg-article">` +
    `<label>Артикул</label>` +
    `<input type="text" class="data-det-article" placeholder="" value="${esc(article)}">` +
    `</div>` +
    `<div class="form-group pg-note">` +
    `<label>Примечание</label>` +
    `<input type="text" class="data-det-note" placeholder="" value="${esc(note)}">` +
    `</div>` +
    `</div>` +
    `</details>` +
    `</div>`
  );
}

// autoGrowDataName — наименование в 2+ строки + синхронизация превью карточки позиции.
function autoGrowDataName(input) {
  if (!input || !input.style) return;
  input.style.height = 'auto';
  if (typeof input.scrollHeight === 'number') input.style.height = input.scrollHeight + 'px';
  const card = input.closest ? input.closest('.data-pos-card') : null;
  if (card) {
    const pv = card.querySelector('.pos-preview');
    if (pv) {
      const text = String(input.value || '').trim();
      pv.textContent = text || 'Без названия';
      pv.classList.toggle('empty', !text);
    }
  }
}

function updateDataToggleAllBtnState() {
  const btn = document.getElementById('data-btn-toggle-all');
  if (!btn) return;
  // В режиме одной активной карточки кнопка массового сворачивания скрыта.
  btn.hidden = true;
}

function toggleAllDataPositions() {
  const tbody = document.getElementById('data-detail-tbody');
  if (!tbody || !tbody.querySelectorAll) return;
  const cards = Array.from(tbody.querySelectorAll('.data-pos-card'));
  if (!cards.length) {
    updateDataToggleAllBtnState();
    return;
  }
  const allClosed = cards.every((c) => !c.open);
  cards.forEach(function (c) {
    c.open = allClosed;
  });
  updateDataToggleAllBtnState();
}

function setActiveDataPosCard(card) {
  const tbody = document.getElementById('data-detail-tbody');
  if (!tbody || !tbody.querySelectorAll) return;
  const cards = Array.from(tbody.querySelectorAll('.data-pos-card'));
  if (cards.length < 2) {
    if (tbody.classList) tbody.classList.remove('has-active');
    cards.forEach(function (c) {
      if (c.classList) c.classList.toggle('is-active', c === card);
    });
    return;
  }
  let hasActive = false;
  cards.forEach(function (c) {
    const active = c === card;
    if (c.classList) c.classList.toggle('is-active', active);
    if (active) hasActive = true;
  });
  if (tbody.classList) tbody.classList.toggle('has-active', hasActive);
}

function bindDataPosActiveObserver() {
  const tbody = document.getElementById('data-detail-tbody');
  if (!tbody || !tbody.dataset || tbody.dataset.activeBound === '1') return;
  tbody.dataset.activeBound = '1';
  const activateFromEvent = function (ev) {
    const card = ev && ev.target && ev.target.closest ? ev.target.closest('.data-pos-card') : null;
    if (card) setActiveDataPosCard(card);
  };
  if (typeof tbody.addEventListener === 'function') {
    tbody.addEventListener('focusin', activateFromEvent);
    tbody.addEventListener('click', activateFromEvent);
  }
}

function addDataDetailRow(data) {
  const d = data || {};
  const tbody = document.getElementById('data-detail-tbody');
  const isLegacyTable = !!(tbody && tbody.tagName === 'TBODY');
  const card = document.createElement(isLegacyTable ? 'tr' : 'details');
  if (!isLegacyTable) {
    card.className = 'pos-card data-pos-card';
    card.open = true;
    card.addEventListener('toggle', updateDataToggleAllBtnState);
  }
  const pres = parseDataAmountInput(d.price);
  const qres = parseDataAmountInput(d.qty);
  const totalVal =
    pres.ok && qres.ok && pres.value !== null && qres.value !== null
      ? pres.value * qres.value
      : null;
  card.innerHTML = dataDetailRowHtml({
    index: getDataDetailRows().length + 1,
    name: d.name || '',
    purpose: d.purpose || '',
    price: d.price !== undefined && d.price !== null ? String(d.price) : '',
    qty: d.qty !== undefined && d.qty !== null ? String(d.qty) : '',
    total: totalVal !== null && totalVal > 0 ? totalVal : '',
    supplier: d.supplier || '',
    article: d.article || '',
    note: d.note || '',
    link: d.link || '',
  });
  // Ссылку в строке рисует собственный link-cell; декоратор ai-parser не нужен.
  card.dataset.aiDecorated = '1';
  if (tbody) tbody.appendChild(card);
  bindDataPosActiveObserver();
  const dataSearchEl =
    typeof document !== 'undefined' && document.getElementById
      ? document.getElementById('data-pos-search')
      : null;
  if (dataSearchEl && dataSearchEl.value) dataSearchEl.value = '';
  if (tbody && tbody.dataset && tbody.querySelectorAll) {
    tbody.dataset.currentPos = String(
      Math.max(0, tbody.querySelectorAll('.data-pos-card').length - 1),
    );
  }
  const nameEl = card.querySelector ? card.querySelector('.data-det-name') : null;
  if (nameEl) autoGrowDataName(nameEl);
  syncDataDetailTotals();
  updateDataToggleAllBtnState();
  if (!isLegacyTable) {
    syncPositionScopeView('data');
    setActiveDataPosCard(card);
    if (nameEl) autoGrowDataName(nameEl);
    if (!d.name && nameEl && typeof nameEl.focus === 'function') {
      nameEl.focus();
    }
  }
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
  '.data-det-article',
  '.data-det-note',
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
  const cards = tbody.querySelectorAll('.data-pos-card, tr');
  return Array.prototype.slice.call(cards);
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
  const tr = input && input.closest ? input.closest('.data-pos-card, tr') : null;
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
  const tr = btn && btn.closest ? btn.closest('.data-pos-card, tr') : null;
  if (!tr) return;
  if (typeof confirm === 'function' && !confirm('Удалить позицию?')) return;
  if (typeof tr.remove === 'function') tr.remove();
  renumberDataDetailRows();
  // Пустая детализация всегда оставляет одну стартовую позицию.
  if (!getDataDetailRows().length) addDataDetailRow();
  else {
    syncDataDetailTotals();
    syncPositionScopeView('data');
    const tbody =
      typeof document !== 'undefined' && document.getElementById
        ? document.getElementById('data-detail-tbody')
        : null;
    const activeCard =
      tbody && tbody.querySelector
        ? tbody.querySelector('.data-pos-card.is-current') || tbody.querySelector('.data-pos-card')
        : null;
    if (activeCard) setActiveDataPosCard(activeCard);
  }
  updateDataToggleAllBtnState();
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
  const isAllowed =
    typeof isSafeHttpUrl === 'function'
      ? isSafeHttpUrl(url)
      : /^https?:\/\//i.test(String(url).trim());
  if (!isAllowed) {
    if (typeof showToast === 'function') {
      showToast('Некорректная или небезопасная ссылка', 'error');
    }
    return;
  }
  window.open(url.trim(), '_blank', 'noopener');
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

// ── Единый поиск, пагинация 1-карточки и большая таблица позиций ──

const POS_SCOPES = {
  create: {
    containerId: 'purchase-items-container',
    cardSelector: '.pos-card',
    navId: 'position-nav',
    labelId: 'position-nav-label',
    searchId: 'create-pos-search',
    clearId: 'create-pos-search-clear',
    countId: 'create-pos-search-count',
    allBtnId: 'btn-create-all-positions',
    searchKeys: ['name', 'purpose', 'supplier', 'article', 'note', 'link'],
    fields: {
      name: '.det-name',
      purpose: '.det-purpose',
      price: '.det-price',
      qty: '.det-qty',
      supplier: '.det-supplier',
      article: '.det-article',
      note: '.det-note',
      link: '.det-link',
    },
  },
  data: {
    containerId: 'data-detail-tbody',
    cardSelector: '.data-pos-card',
    navId: 'data-position-nav',
    labelId: 'data-position-nav-label',
    searchId: 'data-pos-search',
    clearId: 'data-pos-search-clear',
    countId: 'data-pos-search-count',
    allBtnId: 'btn-data-all-positions',
    searchKeys: ['name', 'purpose', 'supplier', 'article', 'note', 'link'],
    fields: {
      name: '.data-det-name',
      purpose: '.data-det-purpose',
      price: '.data-det-price',
      qty: '.data-det-qty',
      supplier: '.data-det-supplier',
      article: '.data-det-article',
      note: '.data-det-note',
      link: '.data-det-link',
    },
  },
};

function getPosScopeConfig(scopeKey) {
  return POS_SCOPES[scopeKey === 'data' ? 'data' : 'create'];
}

function readCardField(card, selector) {
  const el = card && card.querySelector ? card.querySelector(selector) : null;
  return el ? String(el.value || '') : '';
}

function posMatchesQuery(card, scopeKey, query, index) {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return true;
  const scope = getPosScopeConfig(scopeKey);
  if (('позиция ' + (index + 1)).indexOf(q) !== -1) return true;
  return scope.searchKeys.some(function (key) {
    const val = readCardField(card, scope.fields[key]);
    return val.toLowerCase().indexOf(q) !== -1;
  });
}

function updateSearchEmptyNotice(container, scopeKey, query, hasCards, hasMatches) {
  if (!container || !container.querySelector) return;
  let emptyEl = container.querySelector('.pos-search-empty');
  if (!query || !hasCards || hasMatches) {
    if (emptyEl && typeof emptyEl.remove === 'function') emptyEl.remove();
    return;
  }
  if (!emptyEl && typeof document.createElement === 'function') {
    emptyEl = document.createElement('div');
    emptyEl.className = 'pos-search-empty';
    container.appendChild(emptyEl);
  }
  if (!emptyEl) return;
  const esc =
    typeof escapeHtml === 'function'
      ? escapeHtml
      : function (s) {
          return String(s || '');
        };
  emptyEl.innerHTML =
    '<span>Позиции по запросу «' +
    esc(query) +
    '» не найдены</span>' +
    '<button type="button" class="btn btn-sm" onclick="clearPosSearch(\'' +
    (scopeKey === 'data' ? 'data' : 'create') +
    '\')">Сбросить поиск</button>';
}

function syncPositionScopeView(scopeKey) {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const key = scopeKey === 'data' ? 'data' : 'create';
  const scope = getPosScopeConfig(key);
  const container = document.getElementById(scope.containerId);
  if (!container || !container.querySelectorAll) return;

  const cards = Array.prototype.slice.call(container.querySelectorAll(scope.cardSelector));
  const searchEl = document.getElementById(scope.searchId);
  const clearEl = document.getElementById(scope.clearId);
  const countEl = document.getElementById(scope.countId);
  const query = searchEl ? String(searchEl.value || '').trim() : '';

  if (clearEl) clearEl.hidden = !query;

  const matched = [];
  cards.forEach(function (card, idx) {
    if (posMatchesQuery(card, key, query, idx)) matched.push(idx);
  });

  if (countEl) {
    countEl.hidden = !query;
    countEl.textContent = query ? matched.length + '/' + cards.length : '';
  }
  if (searchEl && searchEl.style) {
    searchEl.style.paddingRight = query ? '56px' : '';
  }

  let currentIdx = Number((container.dataset && container.dataset.currentPos) || 0);
  if (!Number.isFinite(currentIdx) || currentIdx < 0) currentIdx = 0;
  if (currentIdx >= cards.length) currentIdx = Math.max(0, cards.length - 1);
  if (matched.length && matched.indexOf(currentIdx) === -1) {
    currentIdx = matched[0];
  }
  if (container.dataset) container.dataset.currentPos = String(currentIdx);

  const hasMatch = matched.length > 0;
  cards.forEach(function (card, idx) {
    const active = hasMatch && idx === currentIdx;
    if (card.classList) card.classList.toggle('is-current', active);
    if (key === 'data' && card.classList) card.classList.toggle('is-active', active);
    if (active && key === 'data') {
      const nameEl = card.querySelector ? card.querySelector('.data-det-name') : null;
      if (nameEl) autoGrowDataName(nameEl);
    }
  });

  updateSearchEmptyNotice(container, key, query, cards.length > 0, hasMatch);

  const nav = document.getElementById(scope.navId);
  const label = document.getElementById(scope.labelId);
  if (nav) nav.hidden = matched.length < 2;
  if (label) {
    const matchPos = matched.indexOf(currentIdx);
    label.textContent = hasMatch ? matchPos + 1 + ' / ' + matched.length : '0 / 0';
  }
}

function stepPositionScope(scopeKey, direction) {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const key = scopeKey === 'data' ? 'data' : 'create';
  const scope = getPosScopeConfig(key);
  const container = document.getElementById(scope.containerId);
  if (!container || !container.querySelectorAll) return;

  const cards = Array.prototype.slice.call(container.querySelectorAll(scope.cardSelector));
  if (!cards.length) return;
  const searchEl = document.getElementById(scope.searchId);
  const query = searchEl ? String(searchEl.value || '').trim() : '';
  const matched = [];
  cards.forEach(function (card, idx) {
    if (posMatchesQuery(card, key, query, idx)) matched.push(idx);
  });
  if (!matched.length) return;

  const currentIdx = Number((container.dataset && container.dataset.currentPos) || 0);
  const curPos = matched.indexOf(currentIdx);
  const basePos = curPos === -1 ? 0 : curPos;
  const nextPos = (basePos + direction + matched.length) % matched.length;
  const nextIdx = matched[nextPos];

  if (container.dataset) container.dataset.currentPos = String(nextIdx);
  const card = cards[nextIdx];
  if (card && card.tagName === 'DETAILS') card.open = true;
  syncPositionScopeView(key);
}

function onPosSearchInput(scopeKey) {
  syncPositionScopeView(scopeKey);
}

function clearPosSearch(scopeKey) {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const key = scopeKey === 'data' ? 'data' : 'create';
  const scope = getPosScopeConfig(key);
  const searchEl = document.getElementById(scope.searchId);
  if (searchEl) {
    searchEl.value = '';
    if (typeof searchEl.focus === 'function') searchEl.focus();
  }
  syncPositionScopeView(key);
}

function focusPositionCard(scopeKey, index) {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const key = scopeKey === 'data' ? 'data' : 'create';
  const scope = getPosScopeConfig(key);
  const container = document.getElementById(scope.containerId);
  if (!container || !container.querySelectorAll) return;
  const cards = Array.prototype.slice.call(container.querySelectorAll(scope.cardSelector));
  if (!cards.length) return;
  const searchEl = document.getElementById(scope.searchId);
  if (searchEl) searchEl.value = '';
  const clamped = Math.max(0, Math.min(index, cards.length - 1));
  if (container.dataset) container.dataset.currentPos = String(clamped);
  const card = cards[clamped];
  if (card && card.tagName === 'DETAILS') card.open = true;
  syncPositionScopeView(key);
}

let _positionsTableScope = 'create';

function computeTableCardSum(card, scope) {
  const p = parseDataAmountInput(readCardField(card, scope.fields.price));
  const q = parseDataAmountInput(readCardField(card, scope.fields.qty));
  if (!p.ok || !q.ok) return null;
  return (p.value || 0) * (q.value || 0);
}

function formatTableMoney(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ₽';
}

function updatePositionsTableHeaderTotals(cards, scopeKey) {
  const scope = getPosScopeConfig(scopeKey);
  let total = 0;
  let filled = 0;
  cards.forEach(function (card) {
    const s = computeTableCardSum(card, scope);
    if (s !== null && s > 0) total += s;
    const hasVal = scope.searchKeys.some(function (k) {
      return readCardField(card, scope.fields[k]).trim() !== '';
    });
    if (
      hasVal ||
      readCardField(card, scope.fields.price).trim() !== '' ||
      readCardField(card, scope.fields.qty).trim() !== ''
    ) {
      filled += 1;
    }
  });
  const sumEl = document.getElementById('positions-table-sum');
  if (sumEl) {
    sumEl.textContent =
      total > 0 ? total.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽' : '0 ₽';
  }
  const subEl = document.getElementById('positions-table-sub');
  if (subEl) {
    subEl.textContent =
      (scopeKey === 'data' ? 'Заполнение и корректировка' : 'Создание и редактирование') +
      ' · заполнено ' +
      filled +
      ' из ' +
      cards.length;
  }
}

function syncTableInputToCard(card, scopeKey, fieldKey, val, sumCell, allCards) {
  const scope = getPosScopeConfig(scopeKey);
  const target = card && card.querySelector ? card.querySelector(scope.fields[fieldKey]) : null;
  if (target) target.value = val;

  if (fieldKey === 'name') {
    const pv = card && card.querySelector ? card.querySelector('.pos-preview') : null;
    const trimmed = String(val || '').trim();
    if (pv) {
      pv.textContent = trimmed || 'Без названия';
      if (pv.classList) pv.classList.toggle('empty', !trimmed);
    }
    if (scopeKey === 'create' && typeof window.maybeAutoFillShortDesc === 'function') {
      window.maybeAutoFillShortDesc();
    } else if (scopeKey === 'data' && target) {
      autoGrowDataName(target);
      syncDataDetailTotals();
    }
  } else if (fieldKey === 'price' || fieldKey === 'qty') {
    if (scopeKey === 'create' && target) calculateRowTotal(target);
    else if (scopeKey === 'data' && target) calculateDataRowTotal(target);
    if (sumCell) {
      sumCell.textContent = formatTableMoney(computeTableCardSum(card, scope));
    }
  } else if (fieldKey === 'link') {
    updateLinkBtnState(card);
    if (scopeKey === 'data') syncDataDetailTotals();
  } else if (scopeKey === 'data') {
    syncDataDetailTotals();
  }

  updatePositionsTableHeaderTotals(allCards, scopeKey);
}

function openPositionsTableModal(scopeKey) {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  _positionsTableScope = scopeKey === 'data' ? 'data' : 'create';
  const search = document.getElementById('positions-table-search');
  if (search) search.value = '';
  renderPositionsTableModal();
  const modal = document.getElementById('modal-positions-table');
  if (modal) modal.style.display = 'flex';
}

function clearPositionsTableSearch() {
  const search = document.getElementById('positions-table-search');
  if (!search) return;
  search.value = '';
  renderPositionsTableModal();
  if (typeof search.focus === 'function') search.focus();
}

function refreshPositionsTableIfOpen() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const modal = document.getElementById('modal-positions-table');
  if (modal && modal.style && modal.style.display === 'flex') {
    renderPositionsTableModal();
  }
}

function addPositionFromTableModal() {
  const search = document.getElementById('positions-table-search');
  if (search) search.value = '';
  if (_positionsTableScope === 'data') addDataDetailRow();
  else addDetailRow();
  renderPositionsTableModal();
  const tbody = document.getElementById('positions-big-tbody');
  if (!tbody || !tbody.querySelectorAll) return;
  const rows = tbody.querySelectorAll('tr');
  const lastRow = rows[rows.length - 1];
  const nameInput = lastRow && lastRow.querySelector ? lastRow.querySelector('.pt-name') : null;
  if (nameInput && typeof nameInput.focus === 'function') nameInput.focus();
}

function renderPositionsTableModal() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const key = _positionsTableScope === 'data' ? 'data' : 'create';
  const scope = getPosScopeConfig(key);
  const container = document.getElementById(scope.containerId);
  const thead = document.getElementById('positions-big-thead');
  const tbody = document.getElementById('positions-big-tbody');
  if (!container || !thead || !tbody) return;

  const isCreate = key === 'create';
  const cards = Array.prototype.slice.call(container.querySelectorAll(scope.cardSelector));
  const searchEl = document.getElementById('positions-table-search');
  const clearEl = document.getElementById('positions-table-search-clear');
  const countEl = document.getElementById('positions-table-filter-count');
  const query = searchEl ? String(searchEl.value || '').trim() : '';
  if (clearEl) clearEl.hidden = !query;

  const esc =
    typeof escapeHtml === 'function'
      ? escapeHtml
      : function (v) {
          return v === undefined || v === null ? '' : String(v);
        };

  thead.innerHTML =
    '<tr>' +
    '<th style="width:48px">№</th>' +
    '<th style="min-width:220px">Наименование' +
    (isCreate ? '' : ' *') +
    '</th>' +
    '<th style="min-width:150px">Цель</th>' +
    '<th style="width:120px">Цена с НДС</th>' +
    '<th style="width:92px">Кол-во</th>' +
    '<th style="width:110px; text-align:right">Сумма</th>' +
    '<th style="min-width:140px">Поставщик</th>' +
    '<th style="width:120px">Артикул</th>' +
    '<th style="min-width:140px">Примечание</th>' +
    '<th style="min-width:210px">Ссылка</th>' +
    '<th style="width:68px; text-align:right">Действ.</th>' +
    '</tr>';

  tbody.innerHTML = '';
  const visible = [];
  cards.forEach(function (card, idx) {
    if (posMatchesQuery(card, key, query, idx)) visible.push({ card: card, idx: idx });
  });

  if (countEl) {
    countEl.textContent = query
      ? visible.length + ' из ' + cards.length + ' поз.'
      : formatPositionCount(cards.length);
  }
  updatePositionsTableHeaderTotals(cards, key);

  if (!visible.length) {
    const emptyTr = document.createElement('tr');
    emptyTr.innerHTML =
      '<td colspan="11" class="positions-big-table__empty">' +
      (cards.length
        ? 'Ничего не найдено по запросу «' + esc(query) + '».'
        : 'Пока нет добавленных позиций. Нажмите «Добавить позицию» выше.') +
      '</td>';
    tbody.appendChild(emptyTr);
    return;
  }

  visible.forEach(function (entry) {
    const card = entry.card;
    const idx = entry.idx;
    const tr = document.createElement('tr');
    const sumVal = computeTableCardSum(card, scope);
    const linkVal = readCardField(card, scope.fields.link).trim();

    tr.innerHTML =
      '<td class="positions-big-table__num"><button type="button" class="positions-big-table__jump" title="Открыть в карточке">' +
      (idx + 1) +
      '</button></td>' +
      '<td><input type="text" class="pt-name" value="' +
      esc(readCardField(card, scope.fields.name)) +
      '" placeholder="Что закупаем"></td>' +
      '<td><input type="text" class="pt-purpose" value="' +
      esc(readCardField(card, scope.fields.purpose)) +
      '" placeholder="Для чего закупается"></td>' +
      '<td><input type="number" class="pt-price" step="0.01" min="0" value="' +
      esc(readCardField(card, scope.fields.price)) +
      '" placeholder="0"></td>' +
      '<td><input type="number" class="pt-qty" step="1" min="0" value="' +
      esc(readCardField(card, scope.fields.qty)) +
      '" placeholder="0"></td>' +
      '<td class="positions-big-table__sum pt-sum">' +
      esc(formatTableMoney(sumVal)) +
      '</td>' +
      '<td><input type="text" class="pt-supplier" value="' +
      esc(readCardField(card, scope.fields.supplier)) +
      '" placeholder="Поставщик"></td>' +
      '<td><input type="text" class="pt-article" value="' +
      esc(readCardField(card, scope.fields.article)) +
      '" placeholder="Артикул"></td>' +
      '<td><input type="text" class="pt-note" value="' +
      esc(readCardField(card, scope.fields.note)) +
      '" placeholder="Примечание"></td>' +
      '<td><div class="positions-big-table__link-wrap">' +
      '<input type="url" class="pt-link" value="' +
      esc(linkVal) +
      '" placeholder="https://...">' +
      '<button type="button" class="btn-icon-link pt-open-link ' +
      (linkVal ? 'has-link' : '') +
      '" title="' +
      (linkVal ? 'Открыть ссылку' : 'Ссылка не добавлена') +
      '" data-url="' +
      esc(linkVal) +
      '" ' +
      (linkVal ? '' : 'disabled') +
      '>' +
      ICON_OPEN_LINK +
      '</button>' +
      '<button type="button" class="capture-icon-btn pt-ai-link" title="Ссылка / ИИ-разбор">' +
      ICON_PENCIL +
      '</button>' +
      '</div></td>' +
      '<td class="positions-big-table__actions"><button type="button" class="btn-remove-row pt-del" title="Удалить позицию">&times;</button></td>';

    const sumCell = tr.querySelector('.pt-sum');
    const bindField = function (cls, fieldKey) {
      const inp = tr.querySelector(cls);
      if (!inp) return;
      inp.addEventListener('input', function () {
        syncTableInputToCard(card, key, fieldKey, inp.value, sumCell, cards);
        if (fieldKey === 'link') {
          const ob = tr.querySelector('.pt-open-link');
          const trimmed = String(inp.value || '').trim();
          if (ob) {
            ob.disabled = !trimmed;
            ob.dataset.url = trimmed;
            ob.classList.toggle('has-link', !!trimmed);
            ob.title = trimmed ? 'Открыть ссылку' : 'Ссылка не добавлена';
          }
        }
      });
    };

    bindField('.pt-name', 'name');
    bindField('.pt-purpose', 'purpose');
    bindField('.pt-price', 'price');
    bindField('.pt-qty', 'qty');
    bindField('.pt-supplier', 'supplier');
    bindField('.pt-article', 'article');
    bindField('.pt-note', 'note');
    bindField('.pt-link', 'link');

    const jumpBtn = tr.querySelector('.positions-big-table__jump');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        focusPositionCard(key, idx);
        if (typeof window.closeModal === 'function') window.closeModal('modal-positions-table');
      });
    }

    const openLinkBtn = tr.querySelector('.pt-open-link');
    if (openLinkBtn) {
      openLinkBtn.addEventListener('click', function () {
        openLink(openLinkBtn);
      });
    }

    const aiBtn = tr.querySelector('.pt-ai-link');
    if (aiBtn) {
      aiBtn.addEventListener('click', function () {
        if (typeof window.openAiParseModal === 'function') window.openAiParseModal(card);
      });
    }

    const delBtn = tr.querySelector('.pt-del');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        if (key === 'data') {
          const origDel = card.querySelector('.pos-del');
          if (origDel) removeDataRow(origDel);
        } else {
          const origDel = card.querySelector('.pos-del');
          if (origDel) removeDetailRow(origDel);
        }
        renderPositionsTableModal();
      });
    }

    tbody.appendChild(tr);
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
window.updateDataToggleAllBtnState = updateDataToggleAllBtnState;
window.toggleAllDataPositions = toggleAllDataPositions;
window.setActiveDataPosCard = setActiveDataPosCard;
window.bindDataPosActiveObserver = bindDataPosActiveObserver;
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
window.posMatchesQuery = posMatchesQuery;
window.syncPositionScopeView = syncPositionScopeView;
window.stepPositionScope = stepPositionScope;
window.onPosSearchInput = onPosSearchInput;
window.clearPosSearch = clearPosSearch;
window.focusPositionCard = focusPositionCard;
window.openPositionsTableModal = openPositionsTableModal;
window.renderPositionsTableModal = renderPositionsTableModal;
window.clearPositionsTableSearch = clearPositionsTableSearch;
window.addPositionFromTableModal = addPositionFromTableModal;
window.refreshPositionsTableIfOpen = refreshPositionsTableIfOpen;
