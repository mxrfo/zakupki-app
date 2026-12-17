// js/ui/modals/past.js — Модалка "Выбрать из прошлых закупок"

let _pastModalTarget = 'create';

function openPastItemsModal(target) {
  _pastModalTarget = target === 'data' ? 'data' : 'create';
  buildItemSuggestions();
  const search = document.getElementById('past-search');
  if (search) search.value = '';
  renderPastItems();
  document.getElementById('modal-past').style.display = 'flex';
}

function renderPastItems() {
  const list = document.getElementById('past-list');
  if (!list) return;
  const search = document.getElementById('past-search');
  const q = ((search && search.value) || '').trim().toLowerCase();
  const all = buildItemSuggestions();
  const filtered = q
    ? all.filter(function (r) {
        return (
          r.name.toLowerCase().indexOf(q) !== -1 ||
          (r.supplier || '').toLowerCase().indexOf(q) !== -1
        );
      })
    : all;

  if (!filtered.length) {
    list.innerHTML = `<div class="past-empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>
      </svg>
      <b>Ничего не найдено</b>
      <span>${
        q
          ? 'Измените поисковый запрос.'
          : 'Добавьте первую позицию вручную — она появится в истории после сохранения.'
      }</span>
    </div>`;
    list._filtered = [];
    updatePastSelected();
    return;
  }

  list.innerHTML = filtered
    .map(function (r, idx) {
      return `<label class="past-row">
      <input type="checkbox" class="past-check" data-idx="${idx}">
      <span class="past-info">
        <span class="past-name">${escapeHtml(r.name)}</span>
        <span class="past-meta">
          ${r.price > 0 ? `<span class="p-price">${r.price.toFixed(2)} ₽</span>` : ''}
          ${r.qty ? `<span>${escapeHtml(String(r.qty))} шт.</span>` : ''}
          ${r.supplier ? `<span>${escapeHtml(r.supplier)}</span>` : ''}
          ${r.purpose ? `<span>${escapeHtml(r.purpose)}</span>` : ''}
        </span>
      </span>
      <span class="past-count" title="Сколько раз встречалась в истории">${r.count}×</span>
    </label>`;
    })
    .join('');
  list._filtered = filtered;
  updatePastSelected();
}

function updatePastSelected() {
  const list = document.getElementById('past-list');
  const checks = list ? list.querySelectorAll('.past-check:checked') : [];
  const selected = document.getElementById('past-selected');
  if (selected) selected.textContent = checks.length ? checks.length + ' выбрано' : '0 выбрано';
  const add = document.getElementById('btn-past-add');
  if (add) add.disabled = checks.length === 0;
  const total = document.getElementById('past-total');
  if (total) total.textContent = (list && list._filtered ? list._filtered.length : 0) + ' поз.';
}

function clearPastSearch() {
  const search = document.getElementById('past-search');
  if (!search) return;
  search.value = '';
  renderPastItems();
  search.focus();
}

function addSelectedPastItems() {
  const list = document.getElementById('past-list');
  const checks = list.querySelectorAll('.past-check:checked');
  if (!checks.length) return showToast('Выберите хотя бы одну позицию', 'error');
  checks.forEach(function (ch) {
    const rec = list._filtered[+ch.dataset.idx];
    const rowData = {
      name: rec.name,
      link: rec.link || '',
      qty: rec.qty || '',
      price: rec.price || '',
      supplier: rec.supplier || '',
      purpose: rec.purpose || '',
    };
    if (_pastModalTarget === 'data' && typeof window.addDataDetailRow === 'function') {
      window.addDataDetailRow(rowData);
    } else {
      addDetailRow(rowData);
    }
  });
  closeModal('modal-past');
  showToast('Добавлено позиций: ' + checks.length, 'success');
  if (_pastModalTarget === 'data' && typeof window.syncDataDetailTotals === 'function') {
    window.syncDataDetailTotals();
  } else {
    calculateAllTotals();
    maybeAutoFillShortDesc();
  }
}

document.addEventListener('change', function (event) {
  if (event.target && event.target.classList && event.target.classList.contains('past-check')) {
    updatePastSelected();
  }
});

window.openPastItemsModal = openPastItemsModal;
window.renderPastItems = renderPastItems;
window.addSelectedPastItems = addSelectedPastItems;
window.clearPastSearch = clearPastSearch;
