// js/ui/forms/suggestions.js — Автоподсказки из кэша закупок

let _itemSuggestions = null;
let _topPurposes = [];
let _topSuppliers = [];

function buildItemSuggestions() {
  if (_itemSuggestions) return _itemSuggestions;
  const map = new Map();
  (items || []).forEach(function (it) {
    const names = Array.isArray(it[actualFields.detailName])
      ? it[actualFields.detailName]
      : it[actualFields.detailName]
        ? [it[actualFields.detailName]]
        : [];
    const purposes = Array.isArray(it[actualFields.detailPurpose])
      ? it[actualFields.detailPurpose]
      : it[actualFields.detailPurpose]
        ? [it[actualFields.detailPurpose]]
        : [];
    const prices = Array.isArray(it[actualFields.detailPrice])
      ? it[actualFields.detailPrice]
      : it[actualFields.detailPrice]
        ? [it[actualFields.detailPrice]]
        : [];
    const qtys = Array.isArray(it[actualFields.detailQty])
      ? it[actualFields.detailQty]
      : it[actualFields.detailQty]
        ? [it[actualFields.detailQty]]
        : [];
    const links = Array.isArray(it[actualFields.detailLink])
      ? it[actualFields.detailLink]
      : it[actualFields.detailLink]
        ? [it[actualFields.detailLink]]
        : [];
    const sups = actualFields.detailSupplier
      ? Array.isArray(it[actualFields.detailSupplier])
        ? it[actualFields.detailSupplier]
        : it[actualFields.detailSupplier]
          ? [it[actualFields.detailSupplier]]
          : []
      : [];
    names.forEach(function (nm, i) {
      const key = (nm || '').trim().toLowerCase();
      if (!key) return;
      const price = parseAmount(prices[i]) || 0;
      const qty = parseAmount(qtys[i]) || 0;
      const sup = (sups[i] || '').trim();
      const pur = (purposes[i] || '').trim();
      const lnk = (links[i] || '').trim();
      if (!map.has(key)) {
        map.set(key, {
          name: nm.trim(),
          price: price,
          qty: qty,
          supplier: sup,
          purpose: pur,
          link: lnk,
          count: 1,
        });
      } else {
        const rec = map.get(key);
        rec.count++;
        if (price > 0) rec.price = price;
        if (qty > 0) rec.qty = qty;
        if (sup) rec.supplier = sup;
        if (pur) rec.purpose = pur;
        if (lnk) rec.link = lnk;
      }
    });
  });
  _itemSuggestions = Array.from(map.values()).sort((a, b) => b.count - a.count);
  const pc = new Map(),
    sc = new Map();
  _itemSuggestions.forEach(function (r) {
    if (r.purpose) pc.set(r.purpose, (pc.get(r.purpose) || 0) + r.count);
    if (r.supplier) sc.set(r.supplier, (sc.get(r.supplier) || 0) + r.count);
  });
  _topPurposes = Array.from(pc.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map((e) => e[0]);
  _topSuppliers = Array.from(sc.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map((e) => e[0]);
  return _itemSuggestions;
}

// ✅ FIX: полная инвалидация кэша + сброс DOM-элемента подсказок
function invalidateSuggestions() {
  _itemSuggestions = null;
  _topPurposes = [];
  _topSuppliers = [];
  // Сбрасываем DOM-элемент, чтобы при следующем открытии он пересоздался чистым
  if (_suggestEl) {
    _suggestEl._list = null;
    _suggestEl._input = null;
    _suggestEl.classList.remove('open');
  }
}

let _suggestEl = null;
let _suggestHandlersBound = false;
let _mousedownHandler = null;
let _keydownHandler = null;
// ✅ FIX (аудит #10): scroll-обработчик — закрывает dropdown при скролле ЛЮБОГО контейнера
// (main-content, modal-body, сама страница). Иначе position: fixed + getBoundingClientRect
// «отрывают» dropdown от поля при прокрутке.
let _scrollHandler = null;

function ensureSuggestEl() {
  if (_suggestEl) return _suggestEl;
  _suggestEl = document.createElement('div');
  _suggestEl.className = 'suggest-dropdown';
  document.body.appendChild(_suggestEl);
  if (!_suggestHandlersBound) {
    _suggestHandlersBound = true;
    // ✅ FIX: сохраняем ссылки на хендлеры для отвязки
    _mousedownHandler = function (e) {
      const item = e.target.closest('.suggest-item');
      if (!item || !_suggestEl || !_suggestEl.classList.contains('open')) return;
      e.preventDefault();
      const idx = +item.dataset.idx;
      selectSuggestion(idx);
    };
    _keydownHandler = function (e) {
      if (!_suggestEl || !_suggestEl.classList.contains('open')) return;
      if (document.activeElement !== _suggestEl._input) return;
      const nodes = _suggestEl.querySelectorAll('.suggest-item');
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideSuggestions();
        return;
      }
      let active = typeof _suggestEl._active === 'number' ? _suggestEl._active : -1;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!nodes.length) return;
        e.preventDefault();
        e.stopPropagation();
        active =
          e.key === 'ArrowDown' ? Math.min(nodes.length - 1, active + 1) : Math.max(0, active - 1);
        _suggestEl._active = active;
        nodes.forEach(function (el, i) {
          el.classList.toggle('is-active', i === active);
        });
        if (nodes[active] && nodes[active].scrollIntoView) {
          nodes[active].scrollIntoView({ block: 'nearest' });
        }
        return;
      }
      if (e.key === 'Enter' && active >= 0 && nodes[active]) {
        e.preventDefault();
        e.stopPropagation();
        selectSuggestion(active);
      }
    };
    // ✅ FIX: при любом скролле (capture=true) — закрываем dropdown.
    // Позиционирование position:fixed не пересчитывается на scroll,
    // поэтому корректнее просто скрыть подсказку, а не тащить её за полем.
    _scrollHandler = function () {
      if (_suggestEl && _suggestEl.classList.contains('open')) {
        hideSuggestions();
      }
    };
    document.addEventListener('mousedown', _mousedownHandler);
    document.addEventListener('keydown', _keydownHandler, true);
    document.addEventListener('scroll', _scrollHandler, true);
  }
  return _suggestEl;
}

// ✅ FIX: очистка хендлеров при уходе со страницы
function cleanupSuggestions() {
  if (_mousedownHandler) {
    document.removeEventListener('mousedown', _mousedownHandler);
    _mousedownHandler = null;
  }
  if (_keydownHandler) {
    document.removeEventListener('keydown', _keydownHandler, true);
    _keydownHandler = null;
  }
  if (_scrollHandler) {
    document.removeEventListener('scroll', _scrollHandler, true);
    _scrollHandler = null;
  }
  if (_suggestEl && _suggestEl.parentNode) {
    _suggestEl.parentNode.removeChild(_suggestEl);
  }
  _suggestEl = null;
  _suggestHandlersBound = false;
}
window.addEventListener('beforeunload', cleanupSuggestions);

function onDetNameInput(input) {
  const card = input.closest('.pos-card');
  if (!card) return;
  const pv = card.querySelector('.pos-preview');
  const v = input.value.trim();
  if (pv) {
    pv.textContent = v || 'Без названия';
    pv.classList.toggle('empty', !v);
  }
  calculateRowTotal(input);
  maybeAutoFillShortDesc();
  // ✅ FIX: не показываем подсказки во время массовой вставки
  if (!_batchPaste) {
    showSuggestions(input);
  }
}

function showSuggestions(input) {
  const dd = ensureSuggestEl();
  dd._input = input;
  const q = input.value.trim().toLowerCase();
  if (q.length < 2) {
    dd.classList.remove('open');
    return;
  }
  // Ранжирование: совпадение с начала названия, затем с начала слова, затем вхождение.
  const list = buildItemSuggestions()
    .map(function (r) {
      const name = r.name.toLowerCase();
      const idx = name.indexOf(q);
      if (idx === -1) return null;
      const boundary = idx === 0 || /[\s(/,.-]/.test(name.charAt(idx - 1));
      return { r: r, rank: idx === 0 ? 0 : boundary ? 1 : 2 };
    })
    .filter(Boolean)
    .sort(function (a, b) {
      return a.rank - b.rank || b.r.count - a.r.count;
    })
    .slice(0, 8)
    .map(function (e) {
      return e.r;
    });
  if (!list.length) {
    dd.classList.remove('open');
    return;
  }
  dd._active = -1;
  const rect = input.getBoundingClientRect();
  dd.style.position = 'fixed';
  dd.style.top = rect.bottom + 4 + 'px';
  dd.style.left = rect.left + 'px';
  dd.style.width = rect.width + 'px';
  dd.innerHTML = list
    .map(function (r, idx) {
      return (
        '<div class="suggest-item" data-idx="' +
        idx +
        '">' +
        '<div class="suggest-name">' +
        escapeHtml(r.name) +
        '</div>' +
        '<div class="suggest-meta">' +
        (r.price > 0 ? '<span class="s-price">' + r.price.toFixed(2) + ' ₽</span>' : '') +
        (r.supplier ? ' · ' + escapeHtml(r.supplier) : '') +
        (r.count > 1 ? ' · брали ' + r.count + ' раз' : '') +
        '</div></div>'
      );
    })
    .join('');
  dd.classList.add('open');
  // ✅ FIX: сохраняем список для mousedown-хендлера
  dd._list = list;
}

// ✅ FIX: очистка _list при скрытии
function hideSuggestions() {
  if (_suggestEl) {
    _suggestEl.classList.remove('open');
    _suggestEl._list = null;
    _suggestEl._input = null;
  }
}

function selectSuggestion(idx) {
  if (!_suggestEl || !_suggestEl._list) return;
  const rec = _suggestEl._list[idx];
  const input = _suggestEl._input;
  const card = input && input.closest('.pos-card');
  if (rec && card) fillCardFromSuggestion(card, rec);
  hideSuggestions();
}

function fillCardFromSuggestion(card, rec) {
  if (!rec || !card) return;
  const set = (sel, val) => {
    const el = card.querySelector(sel);
    if (el && val !== undefined && val !== null && String(val).trim() !== '') {
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  set('.det-name', rec.name);
  if (rec.price > 0) set('.det-price', rec.price);
  if (rec.qty > 0) set('.det-qty', rec.qty);
  if (rec.supplier) set('.det-supplier', rec.supplier);
  if (rec.purpose) set('.det-purpose', rec.purpose);
  if (rec.link) {
    set('.det-link', rec.link);
    if (typeof window.updateLinkBtnState === 'function') window.updateLinkBtnState(card);
  }
  // ✅ После заполнения из подсказки — обновляем .filled
  if (typeof updateFilledState === 'function') updateFilledState(card);
}

function applyChip(chip) {
  if (window.event) {
    try {
      window.event.preventDefault();
      window.event.stopPropagation();
    } catch (_) {}
  }
  const val = chip.getAttribute('data-val');
  if (val === null) return;
  const group = chip.closest('.form-group');
  let input = null;
  if (group) {
    if (group.classList.contains('pg-supplier')) input = group.querySelector('.det-supplier');
    else if (group.classList.contains('pg-purpose')) input = group.querySelector('.det-purpose');
    else input = group.querySelector('input');
  }
  if (input) {
    input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus();
  }
}

window.buildItemSuggestions = buildItemSuggestions;
window.invalidateSuggestions = invalidateSuggestions;
window.onDetNameInput = onDetNameInput;
window.hideSuggestions = hideSuggestions;
window.applyChip = applyChip;
