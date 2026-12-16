// js/ui/modals/delivery.js — модалка назначения доставки (срок + место)

function deliveryDateToInput(value) {
  const rawValue = Array.isArray(value) ? value[0] : value;
  if (rawValue === undefined || rawValue === null) return '';
  const raw = String(rawValue).trim();
  if (!raw) return '';
  const datePart = raw.split('T')[0].split(' ')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
  const stamp = /^\d+$/.test(raw) ? Number(raw) : raw;
  const parsed = new Date(stamp);
  if (isNaN(parsed.getTime())) return '';
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${parsed.getFullYear()}-${month}-${day}`;
}

function deliveryValueToText(value) {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) {
    return value
      .map((entry) => deliveryValueToText(entry))
      .filter((entry) => entry)
      .join(', ');
  }
  return String(value);
}

function openDeliveryModal(id) {
  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  const dateKey = actualFields.deliveryDate;
  const placeKey = actualFields.deliveryPlace;
  if (!dateKey && !placeKey) {
    showToast('Не настроены поля CRM «Дата доставки» и «Место доставки»', 'error');
    return;
  }

  const form = document.getElementById('form-delivery');
  if (form) form.reset();

  const idInput = document.getElementById('delivery-id');
  if (idInput) idInput.value = String(id);

  const termInput = document.getElementById('delivery-term');
  if (termInput) termInput.value = dateKey ? deliveryDateToInput(item[dateKey]) : '';

  const placeInput = document.getElementById('delivery-place');
  if (placeInput) placeInput.value = placeKey ? deliveryValueToText(item[placeKey]) : '';

  const summary = document.getElementById('delivery-modal-summary');
  if (summary) summary.textContent = `Закупка №${id}`;

  const desc = document.getElementById('delivery-modal-desc');
  if (desc) {
    desc.textContent =
      (typeof getShortDesc === 'function' && getShortDesc(item)) || 'Срок и место доставки';
  }

  openModal('modal-delivery');
}

function submitDelivery(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const idInput = document.getElementById('delivery-id');
  const termInput = document.getElementById('delivery-term');
  const placeInput = document.getElementById('delivery-place');
  const id = idInput ? idInput.value : '';
  const term = termInput ? termInput.value : '';
  const place = placeInput ? placeInput.value.trim() : '';

  if (!term) {
    showToast('Укажите срок доставки', 'error');
    if (termInput) termInput.focus();
    return;
  }
  if (!place) {
    showToast('Укажите место доставки', 'error');
    if (placeInput) placeInput.focus();
    return;
  }

  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  // Только поля доставки: stageId сюда не попадает (см. buildDeliveryUpdate).
  const fields = buildDeliveryUpdate(item, { term, place }, { actualFields });
  if (!Object.keys(fields).length) {
    showToast('Поля доставки не настроены в CRM', 'error');
    return;
  }

  logAction('Сохранение доставки...', 'info');
  BX24.callMethod('crm.item.update', { entityTypeId: ENTITY_TYPE_ID, id: id, fields }, (res) => {
    if (res.error()) {
      logAction('Ошибка сохранения доставки: ' + getApiErrorMessage(res), 'error');
      showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      return;
    }

    Object.keys(fields).forEach((key) => {
      item[key] = fields[key];
    });
    closeModal('modal-delivery');
    logAction('Доставка назначена', 'success');
    showToast('Доставка назначена', 'success');
    render();
    if (currentView === 'grid' && window.NovaScene3D) {
      if (typeof window.NovaScene3D.sync === 'function') window.NovaScene3D.sync();
    }
  });
}

window.openDeliveryModal = openDeliveryModal;
window.submitDelivery = submitDelivery;
