// js/ui/modals/action.js — Модалки действий

const actionModalConfigs = {
  send_to_work: {
    title: 'Отправить в работу',
    label: 'Комментарий (покажется в чате руководителю)',
    submitLabel: 'Отправить',
    submitClass: 'btn-primary',
  },
  approve_terms: {
    title: 'Согласовать условия',
    label: 'Комментарий (увидят менеджеры)',
    submitLabel: 'Согласовать',
    submitClass: 'btn-success',
    postpone: true,
    family: 'terms-approval',
  },
  send_to_rework: {
    title: 'Отправить на доработку',
    label: 'Комментарий — что исправить (обязательно)',
    submitLabel: 'Отправить на доработку',
    submitClass: 'btn-warning',
    family: 'rework',
  },
  reject_terms: {
    title: 'Отклонить условия',
    label: 'Причина отказа',
    submitLabel: 'Отклонить',
    submitClass: 'btn-danger',
  },
  approve_invoice: {
    title: 'Утвердить счет',
    label: 'Комментарий',
    submitLabel: 'Утвердить',
    submitClass: 'btn-success',
    family: 'financial-approval',
  },
  reject_invoice: {
    title: 'Отклонить счет',
    label: 'Причина отказа',
    submitLabel: 'Отклонить',
    submitClass: 'btn-danger',
    family: 'financial-rejection',
  },
  confirm_payment: {
    title: 'Подтвердить оплату',
    label: 'Комментарий',
    submitLabel: 'Оплачено',
    submitClass: 'btn-success',
    family: 'financial-approval',
  },
  confirm_receipt: {
    title: 'Подтвердить получение',
    label: 'Комментарий',
    submitLabel: 'Подтвердить',
    submitClass: 'nova-rainbow-hover',
  },
  mark_delivery_arrived: {
    title: 'Подтвердить прибытие доставки',
    label: 'Комментарий (необязательно)',
    submitLabel: 'Доставка пришла',
    submitClass: 'nova-rainbow-hover',
  },
  remove_postpone: {
    title: 'Снять отложенную дату',
    label: 'Комментарий (необязательно)',
    submitLabel: 'Снять',
    submitClass: 'btn-primary',
  },
};

function createActionModal(type) {
  const template = document.getElementById('action-modal-template');
  if (!template) {
    throw new Error('Не найден шаблон модального окна действий');
  }

  const modal = template.content.firstElementChild.cloneNode(true);
  const modalId = `modal-action-${type.replace(/_/g, '-')}`;
  modal.id = modalId;
  modal.dataset.actionType = type;
  if (actionModalConfigs[type].family) {
    modal.dataset.actionFamily = actionModalConfigs[type].family;
  }

  const title = modal.querySelector('[data-action-title]');
  const form = modal.querySelector('[data-action-form]');
  const actionId = modal.querySelector('[data-action-id]');
  const actionType = modal.querySelector('[data-action-type]');
  const comment = modal.querySelector('[data-action-comment]');
  const commentLabel = modal.querySelector('[data-comment-label]');
  const postponeGroup = modal.querySelector('[data-postpone-group]');
  const postponeDate = modal.querySelector('[data-postpone-date]');
  const postponeLabel = modal.querySelector('[data-postpone-label]');
  const needOtherSuppliers = modal.querySelector('[data-need-other-suppliers]');
  const titleId = `${modalId}-title`;

  title.id = titleId;
  title.textContent = actionModalConfigs[type].title;
  modal.setAttribute('aria-labelledby', titleId);
  form.id = `${modalId}-form`;
  actionId.id = `${modalId}-item-id`;
  actionType.id = `${modalId}-action-type`;
  comment.id = `${modalId}-comment`;
  commentLabel.htmlFor = comment.id;
  postponeDate.id = `${modalId}-postpone-date`;
  postponeLabel.htmlFor = postponeDate.id;
  postponeGroup.hidden = !actionModalConfigs[type].postpone;
  if (needOtherSuppliers) needOtherSuppliers.id = `${modalId}-need-other-suppliers`;

  modal.querySelector('[data-action-close]').addEventListener('click', () => closeModal(modalId));
  document.body.appendChild(modal);
  return modal;
}

Object.keys(actionModalConfigs).forEach(createActionModal);

function openActionModal(id, type) {
  const config = actionModalConfigs[type];
  if (!config) {
    logAction(`Неизвестный тип действия: ${type}`, 'error');
    showToast('Неизвестный тип действия', 'error');
    return;
  }
  if (type === 'send_to_work' && typeof items !== 'undefined' && Array.isArray(items)) {
    const targetItem = items.find((i) => i.id == id);
    if (targetItem && typeof isDraftPurchase === 'function' && isDraftPurchase(targetItem)) {
      showToast(
        'Нельзя отправить черновик в работу — сначала завершите 3-й этап сохранения',
        'error',
      );
      return;
    }
  }

  const modalId = `modal-action-${type.replace(/_/g, '-')}`;
  const modal = document.getElementById(modalId);
  const form = modal.querySelector('[data-action-form]');
  const commentLabel = modal.querySelector('[data-comment-label]');
  form.reset();
  form.querySelector('[data-action-id]').value = id;
  form.querySelector('[data-action-type]').value = type;
  const postponeInput = form.querySelector('[data-postpone-date]');
  if (postponeInput) {
    postponeInput.classList.remove('field-error');
    if (typeof window.attachDatePicker === 'function') window.attachDatePicker(postponeInput);
  }
  const needOtherSuppliersGroup = modal.querySelector('[data-need-other-suppliers-group]');
  if (needOtherSuppliersGroup) needOtherSuppliersGroup.hidden = type !== 'send_to_rework';
  const needOtherSuppliers = modal.querySelector('[data-need-other-suppliers]');
  if (needOtherSuppliers) needOtherSuppliers.checked = false;
  modal.querySelector('[data-action-title]').textContent = config.title;
  if (type === 'mark_delivery_arrived') {
    const item = items.find((entry) => String(entry.id) === String(id));
    const rawPlace =
      item && actualFields.deliveryPlace
        ? String(item[actualFields.deliveryPlace] || '')
            .replace(/\s*\[Доставлено\]\s*/gi, ' ')
            .trim()
        : '';
    const rawDate =
      item && actualFields.deliveryDate
        ? String(item[actualFields.deliveryDate] || '').split('T')[0]
        : '';
    const mDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
    const fmtDate = mDate ? `${mDate[3]}.${mDate[2]}.${mDate[1]}` : rawDate;
    const summaryParts = [fmtDate, rawPlace].filter(Boolean);
    commentLabel.textContent = summaryParts.length
      ? `Доставка (${summaryParts.join(' · ')}). После подтверждения заказчик сможет отметить получение. Комментарий (необязательно):`
      : config.label;
  } else {
    commentLabel.textContent = config.label;
  }

  const footer = form.querySelector('[data-action-footer]');
  footer.replaceChildren();

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'btn';
  cancelButton.textContent = 'Отмена';
  cancelButton.addEventListener('click', () => closeModal(modalId));
  footer.appendChild(cancelButton);

  if (type === 'send_to_work') {
    const item = items.find((entry) => entry.id == id);
    const existingTaskId = item ? item[actualFields.taskVyborSotr] : null;
    if (existingTaskId && String(existingTaskId).match(/^\d+$/)) {
      modal.querySelector('[data-action-title]').textContent = 'Задача уже создана';
      commentLabel.textContent = 'Задача на утверждение исполнителя уже существует';
      const taskButton = document.createElement('button');
      taskButton.type = 'button';
      taskButton.className = 'btn btn-primary';
      taskButton.disabled = true;
      taskButton.textContent = `Задача ID ${existingTaskId}`;
      footer.appendChild(taskButton);
      openModal(modalId);
      return;
    }
  }

  const submitButton = document.createElement('button');
  submitButton.type = 'submit';
  submitButton.className = `btn ${config.submitClass}`;
  submitButton.textContent = config.submitLabel;
  if (window.NovaIcons) {
    const iconName = /approve|confirm_payment/.test(type)
      ? 'check'
      : /mark_delivery_arrived|confirm_receipt/.test(type)
        ? 'package-check'
        : /rework/.test(type)
          ? 'rotate-ccw'
          : /reject/.test(type)
            ? 'x'
            : 'send';
    submitButton.insertAdjacentHTML('afterbegin', window.NovaIcons.icon(iconName, 14));
  }
  if (type === 'send_to_rework' && window.NovaData) {
    const targetItem = items.find((entry) => String(entry.id) === String(id));
    const meta = targetItem ? window.NovaData.getNovaStageMeta(targetItem) : null;
    if (meta) submitButton.style.setProperty('--stage-color', meta.color);
  }
  footer.appendChild(submitButton);

  openModal(modalId);
}

window.openActionModal = openActionModal;
