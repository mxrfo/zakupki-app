// js/actions.js — Действия: согласование, отклонение, доработка, откат, отправка в работу

function saveApprovedInvoices() {
  try {
    localStorage.setItem('approved_invoices_1088', JSON.stringify(approvedInvoices));
  } catch (e) {
    console.warn('Ошибка сохранения approved_invoices_1088:', e);
  }
}

function saveApprovedAmounts() {
  try {
    localStorage.setItem('approved_amounts_1088', JSON.stringify(approvedAmounts));
  } catch (e) {
    console.warn('Ошибка сохранения approved_amounts_1088:', e);
  }
}

function getStageIdByName(keyword) {
  var search = keyword.toLowerCase().replace(/ё/g, 'е');
  // Синонимы для каждой ключевой стадии (все значения — в нижнем регистре, «ё» → «е»)
  var synonyms = {
    создание: ['создание', 'новая', 'начало'],
    'сбор данных': ['сбор данных', 'сбор', 'заполнение'],
    согласование: ['согласование', 'утверждение', 'рассмотрение'],
    корректировк: ['корректировк', 'доработк', 'правка', 'изменен'],
    загрузка: ['загрузка', 'загрузк', 'загруж', 'upload'],
    обработка: ['обработка', 'обработк', 'processing'],
    ожидание: ['ожидание', 'ожидан', 'pending', 'ожидает'],
    получение: ['получение', 'получен', 'received'],
    отмен: ['отмен', 'провал', 'cancel', 'rejected', 'отклонен'],
    успех: ['успех', 'заверш', 'выполн', 'success', 'done', 'completed', 'оплачен'],
    исполн: ['исполн', 'исполнен', 'выполн', 'executed', 'finished'],
  };
  var stage = spStagesSorted.find(function (s) {
    var n = s.name.toLowerCase().replace(/ё/g, 'е');
    if (n === search) return true;
    var syns = synonyms[search] || [search];
    return syns.some(function (syn) {
      return n.includes(syn);
    });
  });
  if (stage) return stage.id;
  // Fallback: прямой поиск по подстроке (на случай нестандартного названия)
  stage = spStagesSorted.find(function (s) {
    return s.name.toLowerCase().replace(/ё/g, 'е').includes(search);
  });
  return stage ? stage.id : null;
}

function getNextStageId(currentStageId) {
  var currentIndex = spStagesSorted.findIndex(function (s) {
    return s.id === currentStageId;
  });
  if (currentIndex === -1) return null;
  for (var i = currentIndex + 1; i < spStagesSorted.length; i++) {
    var stName = spStagesSorted[i].name.toLowerCase().replace(/ё/g, 'е');
    if (!stName.includes('успех') && !stName.includes('провал') && !stName.includes('отмен'))
      return spStagesSorted[i].id;
  }
  return null;
}

async function readFreshPurchaseForRework(id) {
  let result;
  try {
    result = await new Promise((resolve, reject) => {
      try {
        BX24.callMethod(
          'crm.item.get',
          { entityTypeId: ENTITY_TYPE_ID, id: parseInt(id, 10) },
          resolve,
        );
      } catch (err) {
        reject(err);
      }
    });
  } catch (err) {
    throw new Error(`Ошибка чтения актуальной закупки: ${err.message || err}`);
  }
  if (!result || (typeof result.error === 'function' ? result.error() : result.error)) {
    const message = result ? getApiErrorMessage(result) : 'пустой ответ';
    throw new Error(`Конфликт / ошибка чтения актуальной закупки: ${message}`);
  }
  const data = typeof result.data === 'function' ? result.data() : result.data;
  const purchase = data && (data.item || data);
  if (!purchase || typeof purchase !== 'object') throw new Error('Актуальная закупка не получена');
  return purchase;
}

function sameReworkValue(a, b) {
  const canon = (value) => {
    const sc = typeof window !== 'undefined' ? window.SupplierComparison : null;
    const normalized = sc && sc.normalizeCrmValue ? sc.normalizeCrmValue(value) : value;
    return JSON.stringify(normalized == null ? null : normalized);
  };
  return canon(a) === canon(b);
}

async function submitAction(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const form = e && e.currentTarget;
  const actionModal = form && form.closest('.modal-overlay');
  if (!form || !actionModal) {
    showToast('Не удалось определить форму действия', 'error');
    return;
  }

  if (form.dataset && form.dataset.submitting === '1') return;
  const actionSubmitBtn = form.querySelector('button[type="submit"]');
  const lockActionForm = () => {
    if (form.dataset) form.dataset.submitting = '1';
    if (actionSubmitBtn) actionSubmitBtn.disabled = true;
  };
  const unlockActionForm = () => {
    if (form.dataset) delete form.dataset.submitting;
    if (actionSubmitBtn) actionSubmitBtn.disabled = false;
  };

  const actionModalId = actionModal.id;
  const id = parseInt(form.querySelector('[data-action-id]').value, 10);
  const type = form.querySelector('[data-action-type]').value;
  const comment = form.querySelector('[data-action-comment]').value;
  const postponeInput = form.querySelector('[data-postpone-date]');
  const postponeDate = postponeInput ? postponeInput.value : '';

  if (
    postponeDate &&
    typeof window.isPastDateISO === 'function' &&
    window.isPastDateISO(postponeDate)
  ) {
    if (postponeInput) {
      postponeInput.classList.add('field-error');
      postponeInput.focus();
    }
    showToast('Нельзя указать дату в прошлом', 'error');
    return;
  }

  if (!id) {
    showToast('Некорректный ID закупки', 'error');
    return;
  }

  let targetStageId = null;
  const fields = {};

  logAction(`Инициализация действия: ${type} для закупки ID ${id}`, 'info');

  // ── Снятие отложки ──
  if (type === 'remove_postpone') {
    // ✅ проверка fieldDefs[postponeDate] перед использованием
    const pf = actualFields.postponeDate;
    if (!pf || !fieldDefs[pf]) {
      logAction('Поле отложения не найдено в CRM', 'error');
      showToast(
        'Поле «Дата отложения» не найдено в CRM — обратитесь к администратору (проверьте маппинг postponeDate)',
        'error',
      );
      return;
    }
    fields[pf] = null;
    lockActionForm();
    const itemForPostpone = items.find((i) => i.id == id) || { id };
    if (comment && String(comment).trim()) {
      if (
        typeof window !== 'undefined' &&
        window.PurchaseCommentsUI &&
        typeof window.PurchaseCommentsUI.buildActionCommentFields === 'function'
      ) {
        const commentFields = await window.PurchaseCommentsUI.buildActionCommentFields(
          itemForPostpone,
          comment,
          { targetStageId: itemForPostpone.stageId, action: 'remove_postpone' },
        );
        Object.assign(fields, commentFields);
      } else if (actualFields.comment && fieldDefs[actualFields.comment]) {
        fields[actualFields.comment] = comment;
      }
    }
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        unlockActionForm();
        if (res.error()) {
          const err = getApiErrorMessage(res);
          logAction('Ошибка снятия отложки: ' + err, 'error');
          showToast('Ошибка снятия отложки: ' + err, 'error');
        } else {
          showToast('Отложка снята');
          closeModal(actionModalId);
          loadAllData();
        }
      },
    );
    return;
  }

  // ── Подтверждение прибытия доставки (менеджер) ──
  if (type === 'mark_delivery_arrived') {
    closeModal(actionModalId);
    if (typeof window.executeMarkDeliveryArrived === 'function') {
      window.executeMarkDeliveryArrived(id, comment);
    }
    return;
  }

  // ── Отправка в работу (создание задачи для руководителя) ──
  if (type === 'send_to_work') {
    if (sendToWorkInProgress[id]) return;
    const item = items.find((i) => i.id == id);
    if (!item) {
      showToast('Закупка не найдена', 'error');
      return;
    }
    if (typeof isDraftPurchase === 'function' && isDraftPurchase(item)) {
      showToast(
        'Нельзя отправить черновик в работу — сначала завершите 3-й этап сохранения',
        'error',
      );
      return;
    }

    const existingTaskId = item[actualFields.taskVyborSotr];
    if (existingTaskId && String(existingTaskId).match(/^\d+$/)) {
      showToast(`Задача уже создана (ID: ${existingTaskId})`, 'info');
      closeModal(actionModalId);
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.dataset.originalText = submitBtn.innerText;
      submitBtn.innerText = 'Создание...';
    }
    sendToWorkInProgress[id] = true;

    const resetWorkState = () => {
      sendToWorkInProgress[id] = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerText = submitBtn.dataset.originalText || 'Отправить';
      }
    };

    const shortDescText = cleanText(item[actualFields.shortDesc]) || item.title;
    let headId = null;
    if (isTestMode && currentUser) {
      headId = parseInt(currentUser.ID, 10);
    } else {
      const deptId = String(
        Array.isArray(item[actualFields.dept])
          ? item[actualFields.dept][0]
          : item[actualFields.dept] || '',
      );
      headId = settings.deptHeads[deptId] ? parseInt(settings.deptHeads[deptId], 10) : null;
      if (!headId) {
        const b24Dept = departments.find((d) => String(d.ID) === deptId);
        if (b24Dept && b24Dept.UF_HEAD) headId = parseInt(b24Dept.UF_HEAD, 10);
      }
      if (!headId) {
        const existingHead = item[actualFields.deptHead];
        // ✅ обработка null для UF-поля
        const arr = Array.isArray(existingHead) ? existingHead : existingHead ? [existingHead] : [];
        if (arr.length) headId = parseInt(arr[0], 10);
      }
      if (!headId && currentUser) headId = parseInt(currentUser.ID, 10);
      // ✅ проверка fieldDefs перед записью
      if (headId && actualFields.deptHead && fieldDefs[actualFields.deptHead]) {
        fields[actualFields.deptHead] = [String(headId)];
      }
    }

    if (comment && String(comment).trim()) {
      if (
        typeof window !== 'undefined' &&
        window.PurchaseCommentsUI &&
        typeof window.PurchaseCommentsUI.buildActionCommentFields === 'function'
      ) {
        const commentFields = await window.PurchaseCommentsUI.buildActionCommentFields(
          item,
          comment,
          { targetStageId: item.stageId, action: 'send_to_work' },
        );
        Object.assign(fields, commentFields);
      } else if (actualFields.comment && fieldDefs[actualFields.comment]) {
        fields[actualFields.comment] = comment;
      }
    }

    const headIdNum = parseInt(headId, 10);
    if (!headIdNum) {
      showToast('Не определён руководитель отдела', 'error');
      resetWorkState();
      return;
    }

    const proceedToTask = () => {
      const adminUserId = parseInt(settings.systemUserId, 10) || 1;
      const taskPayload = {
        TITLE: '[🛒] Утверждение исполняющего сотрудника по закупке',
        RESPONSIBLE_ID: headIdNum,
        CREATED_BY: adminUserId,
        DESCRIPTION: `Задача:
1. Выбрать в качестве СОИСПОЛНИТЕЛЯ сотрудника, который будет выполнять сбор данных и расчёт примерной стоимости закупки
2. Завершить задачу
Необходимо закупить:
${shortDescText}`,
        STATUS: 2,
        ADD_IN_REPORT: 'Y',
      };
      if (item[actualFields.deadlineZakup]) {
        const d = new Date(item[actualFields.deadlineZakup]);
        if (!isNaN(d.getTime())) {
          d.setDate(d.getDate() - 1);
          taskPayload.DEADLINE = d.toISOString();
        }
      }

      BX24.callMethod('tasks.task.add', { fields: taskPayload }, (taskRes) => {
        if (taskRes.error()) {
          showToast('Ошибка создания задачи: ' + getApiErrorMessage(taskRes), 'error');
          resetWorkState();
          return;
        }
        const taskId = taskRes.data().task.id;
        logAction(`Задача для руководителя создана (ID: ${taskId})`, 'success');
        try {
          notifySelectExecutor(headIdNum, item, taskId, comment);
        } catch (err) {
          logAction('Ошибка уведомления руководителю: ' + err.message, 'error');
        }

        const finish = (success) => {
          sendToWorkInProgress[id] = false;
          showToast(
            success === false ? 'Задача отменена из-за ошибки CRM' : 'Задача создана',
            success === false ? 'error' : 'success',
          );
          closeModal(actionModalId);
          loadAllData();
        };

        if (actualFields.taskVyborSotr && fieldDefs[actualFields.taskVyborSotr]) {
          BX24.callMethod(
            'crm.item.update',
            {
              entityTypeId: ENTITY_TYPE_ID,
              id: id,
              fields: { [actualFields.taskVyborSotr]: String(taskId) },
            },
            (saveRes) => {
              if (saveRes.error()) {
                logAction('Ошибка сохранения ID задачи: ' + getApiErrorMessage(saveRes), 'error');
                BX24.callMethod('tasks.task.delete', { taskId: taskId }, function (rollbackRes) {
                  if (rollbackRes.error())
                    logAction('Не удалось откатить созданную задачу ' + taskId, 'error');
                  else logAction('Созданная задача ' + taskId + ' откатана', 'success');
                });
              } else {
                item[actualFields.taskVyborSotr] = String(taskId);
              }
              finish(saveRes.error() ? false : true);
            },
          );
        } else {
          finish();
        }
      });
    };

    if (Object.keys(fields).length === 0) {
      proceedToTask();
      return;
    }

    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        if (res.error()) {
          showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
          resetWorkState();
          return;
        }
        try {
          Object.keys(fields).forEach(function (k) {
            item[k] = fields[k];
          });
        } catch (err) {}
        proceedToTask();
      },
    );
    return;
  }

  // ── Остальные действия ──
  const item = items.find((i) => i.id == id);
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  if (type === 'send_to_rework') {
    if (!comment || !comment.trim()) {
      showToast('Для отправки на доработку обязательно укажите комментарий', 'error');
      return;
    }
    targetStageId = getStageIdByName('корректировк') || getStageIdByName('доработк');
    if (!targetStageId) {
      showToast(
        'Не найдена стадия "Корректировка"/"Доработка". Добавьте её в справочник статусов.',
        'error',
      );
      return;
    }
    fields.stageId = targetStageId;
    if (actualFields.comment && fieldDefs[actualFields.comment]) {
      fields[actualFields.comment] = comment;
    }

    const needOtherSuppliersNode = form.querySelector('[data-need-other-suppliers]');
    const needOtherSuppliers = !!(needOtherSuppliersNode && needOtherSuppliersNode.checked);
    const supplierComparisonField =
      actualFields.supplierComparison && fieldDefs[actualFields.supplierComparison]
        ? actualFields.supplierComparison
        : '';
    let reworkFields;
    lockActionForm();
    try {
      const latestItem = await readFreshPurchaseForRework(id);
      if (latestItem.stageId !== item.stageId) {
        throw new Error('Конфликт: стадия закупки уже изменена; доработка не отправлена');
      }
      const commentField =
        actualFields.comment && fieldDefs[actualFields.comment] ? actualFields.comment : '';
      const needOtherSuppliersField =
        actualFields.needOtherSuppliers && fieldDefs[actualFields.needOtherSuppliers]
          ? actualFields.needOtherSuppliers
          : '';
      if (commentField && !sameReworkValue(latestItem[commentField], item[commentField])) {
        throw new Error('Конфликт: комментарий закупки был изменён другим пользователем');
      }
      if (
        needOtherSuppliersField &&
        !sameReworkValue(latestItem[needOtherSuppliersField], item[needOtherSuppliersField])
      ) {
        throw new Error('Конфликт: флаг рассмотрения поставщиков был изменён');
      }
      if (
        supplierComparisonField &&
        !sameReworkValue(latestItem[supplierComparisonField], item[supplierComparisonField])
      ) {
        throw new Error('Конфликт: сравнение поставщиков было изменено; обновите страницу');
      }
      const reworkPlan =
        typeof ZakupkiPureUtils !== 'undefined' && ZakupkiPureUtils.buildStageRollbackFields
          ? ZakupkiPureUtils.buildStageRollbackFields(item, targetStageId, 'корректировка', {
              actualFields,
              fieldDefs,
              spStagesSorted,
              excludeKeys: {
                needOtherSuppliers: true,
                supplierComparison: true,
                contractConcluded: true,
              },
            })
          : null;
      reworkFields = window.SupplierComparison.buildReworkCrmFields(fields, {
        checked: needOtherSuppliers,
        purchaseId: id,
        requestedBy: currentUser ? String(currentUser.ID) : null,
        requestedAt: new Date().toISOString(),
        economistComment: comment,
        actualFields,
        fieldDefs,
        currentRaw: supplierComparisonField ? latestItem[supplierComparisonField] || '' : '',
      });
      if (reworkPlan && reworkPlan.fields) {
        Object.keys(reworkPlan.fields).forEach((key) => {
          if (key !== 'stageId' && reworkFields[key] === undefined) {
            reworkFields[key] = reworkPlan.fields[key];
          }
        });
      }
      if (
        typeof window !== 'undefined' &&
        window.PurchaseCommentsUI &&
        typeof window.PurchaseCommentsUI.buildActionCommentFields === 'function'
      ) {
        const commentFields = await window.PurchaseCommentsUI.buildActionCommentFields(
          item,
          comment,
          { targetStageId, action: 'send_to_rework', latestItem },
        );
        Object.assign(reworkFields, commentFields);
      }
    } catch (err) {
      unlockActionForm();
      showToast(err.message || 'Не удалось подготовить запрос на сравнение поставщиков', 'error');
      return;
    }

    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: reworkFields },
      (res) => {
        unlockActionForm();
        if (!res || res.error()) {
          const error = res ? getApiErrorMessage(res) : 'Пустой ответ Bitrix24';
          showToast('Ошибка: ' + error, 'error');
        } else {
          showToast('Отправлено на доработку', 'success');
          try {
            const mgrArr = Array.isArray(item[actualFields.manager])
              ? item[actualFields.manager]
              : item[actualFields.manager]
                ? [item[actualFields.manager]]
                : [];
            const mgrId = mgrArr.length > 0 ? parseInt(mgrArr[0], 10) : null;
            if (mgrId) notifyReworkNeeded(mgrId, item, comment, { needOtherSuppliers });
            item.stageId = targetStageId;
            Object.keys(reworkFields).forEach((key) => {
              if (key !== 'stageId') item[key] = reworkFields[key];
            });
            if (approvedAmounts[id] !== undefined) {
              delete approvedAmounts[id];
              saveApprovedAmounts();
            }
            if (approvedInvoices[id] !== undefined) {
              delete approvedInvoices[id];
              saveApprovedInvoices();
            }
            if (comment && actualFields.comment) item[actualFields.comment] = comment;
            groupStatusNotify(item, 'rework');
          } catch (err) {
            logAction(
              'Ошибка локального обновления / уведомления после доработки: ' + err.message,
              'error',
            );
          }
          closeModal(actionModalId);
          loadAllData();
        }
      },
    );
    return;
  }

  if (type === 'approve_terms') {
    targetStageId = getStageIdByName('загрузка');
  } else if (type === 'reject_terms') {
    targetStageId = getStageIdByName('отмен') || getStageIdByName('провал');
  } else if (type === 'approve_invoice') {
    if (actualFields.approvedInvoice && fieldDefs[actualFields.approvedInvoice]) {
      fields[actualFields.approvedInvoice] = 'Y';
    }
    targetStageId = getStageIdByName('обработка') || item.stageId;
  } else if (type === 'reject_invoice') {
    targetStageId = getStageIdByName('отмен') || getStageIdByName('провал');
  } else if (type === 'confirm_payment') {
    targetStageId =
      getStageIdByName('получение') || getStageIdByName('ожидание') || getStageIdByName('успех');
  } else if (type === 'confirm_receipt') {
    targetStageId =
      getStageIdByName('исполн') || getStageIdByName('успех') || getStageIdByName('заверш');
  }

  if (!targetStageId) {
    showToast('Критическая ошибка: не найдена стадия для перехода.', 'error');
    return;
  }

  fields.stageId = targetStageId;
  lockActionForm();
  // ✅ проверка fieldDefs перед записью + сохранение поэтапной истории комментариев
  if (comment && String(comment).trim()) {
    if (
      typeof window !== 'undefined' &&
      window.PurchaseCommentsUI &&
      typeof window.PurchaseCommentsUI.buildActionCommentFields === 'function'
    ) {
      const commentFields = await window.PurchaseCommentsUI.buildActionCommentFields(
        item,
        comment,
        { targetStageId, action: type },
      );
      Object.assign(fields, commentFields);
    } else if (actualFields.comment && fieldDefs[actualFields.comment]) {
      fields[actualFields.comment] = comment;
    }
  }
  if (postponeDate && actualFields.postponeDate && fieldDefs[actualFields.postponeDate]) {
    fields[actualFields.postponeDate] = postponeDate;
  }

  if (type === 'approve_terms') {
    if (currentUser && actualFields.approver && fieldDefs[actualFields.approver]) {
      fields[actualFields.approver] = [String(currentUser.ID)];
    }
    const amt = calculateTotalAmount(item);
    if (actualFields.approvedAmount && fieldDefs[actualFields.approvedAmount]) {
      fields[actualFields.approvedAmount] = String(
        ZakupkiPureUtils ? ZakupkiPureUtils.parseAmountMinor(amt) : Math.round(amt * 100),
      );
    }
  }

  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
    (res) => {
      unlockActionForm();
      if (res.error()) {
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      } else {
        showToast('Статус обновлен', 'success');
        try {
          item.stageId = targetStageId;
          if (comment && actualFields.comment && fields[actualFields.comment] !== undefined) {
            item[actualFields.comment] = fields[actualFields.comment];
          }
          if (actualFields.commentHistory && fields[actualFields.commentHistory] !== undefined) {
            item[actualFields.commentHistory] = fields[actualFields.commentHistory];
          }
          if (type === 'approve_invoice') {
            approvedInvoices[id] = true;
            saveApprovedInvoices();
            if (actualFields.approvedInvoice) item[actualFields.approvedInvoice] = 'Y';
          }
          if (type === 'approve_terms') {
            const approvedAmount = calculateTotalAmount(item);
            approvedAmounts[id] = approvedAmount;
            saveApprovedAmounts();
            if (actualFields.approvedAmount)
              item[actualFields.approvedAmount] = String(
                ZakupkiPureUtils.parseAmountMinor(approvedAmount),
              );
          }
        } catch (err) {}

        if (type === 'approve_terms' || type === 'reject_terms') {
          try {
            const mgrArr = Array.isArray(item[actualFields.manager])
              ? item[actualFields.manager]
              : item[actualFields.manager]
                ? [item[actualFields.manager]]
                : [];
            const mgrId = mgrArr.length > 0 ? parseInt(mgrArr[0], 10) : null;
            if (mgrId) notifyAfterDecision(mgrId, item, type === 'approve_terms');
          } catch (err) {}
          try {
            groupStatusNotify(item, type === 'approve_terms' ? 'approved' : 'rejected');
          } catch (err) {}
        }
        if (type === 'approve_invoice') {
          try {
            notifyInvoiceEvent(item, 'approved');
          } catch (err) {}
        }
        if (type === 'confirm_payment') {
          try {
            notifyInvoiceEvent(item, 'paid');
          } catch (err) {}
          try {
            groupStatusNotify(item, 'invoice_paid');
          } catch (err) {}
        }
        if (type === 'reject_invoice') {
          try {
            notifyInvoiceEvent(item, 'rejected');
          } catch (err) {}
        }
        if (type === 'confirm_receipt') {
          try {
            if (typeof window.notifyPurchaseCompleted === 'function') {
              window.notifyPurchaseCompleted(item, { comment });
            }
          } catch (err) {}
          try {
            groupStatusNotify(item, 'completed', 'group_completed_' + item.id);
          } catch (err) {}
        }

        closeModal(actionModalId);
        loadAllData();
      }
    },
  );
}

function rollbackItem(id) {
  if (!confirm('Вернуть закупку на предыдущую стадию?')) return;
  const item = items.find((i) => i.id === id);
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  const currentStage = spStages[item.stageId];
  const stName = currentStage
    ? String(currentStage.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
    : '';
  let prevStageId = null;

  if (stName.includes('отмен') || stName.includes('провал')) {
    prevStageId = getStageIdByName('сбор данных') || getStageIdByName('создание');
  } else {
    const currentIndex = spStagesSorted.findIndex((s) => s.id === item.stageId);
    if (currentIndex <= 0) {
      showToast('Это первая стадия', 'error');
      return;
    }
    for (let i = currentIndex - 1; i >= 0; i--) {
      const prevStName = String(spStagesSorted[i].name || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      if (
        !prevStName.includes('успех') &&
        !prevStName.includes('провал') &&
        !prevStName.includes('отмен')
      ) {
        prevStageId = spStagesSorted[i].id;
        break;
      }
    }
  }

  if (!prevStageId) {
    showToast('Не найдена предыдущая рабочая стадия для возврата.', 'error');
    return;
  }

  const prevStageObj = spStages[prevStageId];
  const prevStageName = prevStageObj ? prevStageObj.name || '' : '';
  const plan =
    typeof ZakupkiPureUtils !== 'undefined' && ZakupkiPureUtils.buildStageRollbackFields
      ? ZakupkiPureUtils.buildStageRollbackFields(item, prevStageId, prevStageName, {
          actualFields,
          fieldDefs,
          spStagesSorted,
        })
      : {
          targetRank: 0,
          fields: { stageId: prevStageId },
          clearedKeys: [],
          clearedCodes: [],
          clearApprovedInvoice: false,
          clearApprovedAmount: false,
        };

  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: parseInt(id, 10), fields: plan.fields },
    (res) => {
      if (res.error()) showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      else {
        try {
          item.stageId = prevStageId;
          plan.clearedCodes.forEach((code) => {
            item[code] = plan.fields[code];
          });
          if (plan.clearApprovedInvoice && approvedInvoices[id] !== undefined) {
            delete approvedInvoices[id];
            saveApprovedInvoices();
          }
          if (plan.clearApprovedAmount && approvedAmounts[id] !== undefined) {
            delete approvedAmounts[id];
            saveApprovedAmounts();
          }
          if (plan.clearedKeys.length) {
            logAction(
              `Откат ID ${id}: очищены поля стадии (${plan.clearedKeys.join(', ')})`,
              'info',
            );
          }
        } catch (err) {}
        showToast('Стадия откачена');
        loadAllData();
      }
    },
  );
}

// Откат отправки в работу (только стадия «Создание»): снимает отметку
// «отправлено» (ID задачи выбора сотрудника и назначенного менеджера) и
// удаляет созданную задачу руководителю. После этого создатель снова видит
// кнопки редактирования/удаления и «В работу».
function rollbackSendToWork(id) {
  const item = items.find((i) => i.id == id);
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }
  const stage = spStages[item.stageId];
  const stName = stage
    ? String(stage.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
    : '';
  if (!stName.includes('создание')) {
    showToast('Откат отправки доступен только на стадии создания', 'error');
    return;
  }
  const taskIdRaw = actualFields.taskVyborSotr ? item[actualFields.taskVyborSotr] : null;
  const taskId = taskIdRaw && String(taskIdRaw).match(/^\d+$/) ? parseInt(taskIdRaw, 10) : null;
  const confirmed = confirm(
    taskId
      ? `Откатить отправку в работу? Задача ${taskId} будет удалена, а закупка вернётся в состояние «не отправлена».`
      : 'Откатить отправку в работу? Закупка вернётся в состояние «не отправлена».',
  );
  if (!confirmed) return;

  const fields = {};
  if (actualFields.taskVyborSotr && fieldDefs[actualFields.taskVyborSotr]) {
    fields[actualFields.taskVyborSotr] = null;
  }
  if (actualFields.manager && fieldDefs[actualFields.manager]) {
    fields[actualFields.manager] = null;
  }
  if (!Object.keys(fields).length) {
    showToast('Поля отправки не найдены в CRM — проверьте маппинг taskVyborSotr/manager', 'error');
    return;
  }

  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: parseInt(id, 10), fields: fields },
    (res) => {
      if (res.error()) {
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
        return;
      }
      if (taskId) {
        BX24.callMethod('tasks.task.delete', { taskId: taskId }, (taskRes) => {
          if (taskRes.error()) {
            logAction(
              'Не удалось удалить задачу ' +
                taskId +
                ' при откате отправки: ' +
                getApiErrorMessage(taskRes),
              'error',
            );
          } else {
            logAction('Задача ' + taskId + ' удалена при откате отправки в работу', 'success');
          }
        });
      }
      showToast('Отправка в работу откачена');
      loadAllData();
    },
  );
}

function ensureStageDialogLightDismiss(dialog) {
  if (!dialog || dialog._lightDismissBound || 'closedBy' in HTMLDialogElement.prototype) return;
  dialog._lightDismissBound = true;
  const outside = (ev) => {
    const r = dialog.getBoundingClientRect();
    return (
      ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom
    );
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (ev) => {
    pressedOutside = outside(ev);
  });
  dialog.addEventListener('pointerup', (ev) => {
    if (pressedOutside && outside(ev)) dialog.close();
  });
}

function openStageModal(id) {
  const isRealAdmin =
    typeof actualRoles === 'undefined' || !actualRoles || actualRoles.isAdmin === true;
  if (!isRealAdmin || currentRole !== 'admin') {
    showToast('Доступно только администратору', 'error');
    return;
  }
  const item = items.find((i) => String(i.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }
  const dialog = document.getElementById('modal-stage');
  const titleEl = document.getElementById('stage-modal-title');
  const idEl = document.getElementById('stage-modal-id');
  const selectEl = document.getElementById('stage-modal-select');
  if (!dialog || !selectEl || !idEl) return;

  idEl.value = String(item.id);
  if (titleEl) titleEl.textContent = 'Сменить стадию — закупка №' + item.id;

  selectEl.innerHTML = '';
  const list =
    Array.isArray(spStagesSorted) && spStagesSorted.length
      ? spStagesSorted
      : Object.keys(spStages || {}).map((sid) => ({
          id: sid,
          name: (spStages[sid] && spStages[sid].name) || sid,
        }));

  list.forEach((st) => {
    if (!st || !st.id) return;
    const opt = document.createElement('option');
    opt.value = String(st.id);
    const isCurrent = String(st.id) === String(item.stageId);
    opt.textContent = (st.name || st.id) + (isCurrent ? ' (текущая)' : '');
    if (isCurrent) opt.selected = true;
    selectEl.appendChild(opt);
  });

  ensureStageDialogLightDismiss(dialog);
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

function closeStageModal() {
  const dialog = document.getElementById('modal-stage');
  if (!dialog) return;
  if (typeof dialog.close === 'function') {
    if (dialog.open) dialog.close();
  } else {
    dialog.removeAttribute('open');
  }
}

function changePurchaseStageSilent(id, targetStageId, done) {
  const isRealAdmin =
    typeof actualRoles === 'undefined' || !actualRoles || actualRoles.isAdmin === true;
  if (!isRealAdmin || currentRole !== 'admin') {
    showToast('Доступно только администратору', 'error');
    if (typeof done === 'function') done(false);
    return;
  }
  const item = items.find((i) => String(i.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    if (typeof done === 'function') done(false);
    return;
  }
  const nextStageId = String(targetStageId || '').trim();
  const stageObj = spStages && spStages[nextStageId];
  if (!nextStageId || !stageObj) {
    showToast('Выберите корректную стадию', 'error');
    if (typeof done === 'function') done(false);
    return;
  }
  if (String(item.stageId) === nextStageId) {
    showToast('Стадия не изменилась', 'info');
    if (typeof done === 'function') done(true);
    return;
  }

  BX24.callMethod(
    'crm.item.update',
    {
      entityTypeId: ENTITY_TYPE_ID,
      id: parseInt(id, 10),
      fields: { stageId: nextStageId },
    },
    (res) => {
      if (res && typeof res.error === 'function' && res.error()) {
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
        if (typeof done === 'function') done(false);
        return;
      }
      item.stageId = nextStageId;
      if (typeof reconcileStageCachesWithItems === 'function') {
        try {
          reconcileStageCachesWithItems([item]);
        } catch (err) {}
      }
      const targetName = stageObj.name || nextStageId;
      logAction(
        `Админ перевёл закупку ID ${id} на стадию «${targetName}» (без уведомлений)`,
        'info',
      );
      showToast('Стадия изменена: ' + targetName, 'success');
      if (typeof done === 'function') done(true);
      if (typeof loadAllData === 'function') loadAllData();
    },
  );
}

function submitStageChange(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const idEl = document.getElementById('stage-modal-id');
  const selectEl = document.getElementById('stage-modal-select');
  const btn = document.getElementById('btn-stage-save');
  const id = idEl ? idEl.value : '';
  const targetStageId = selectEl ? selectEl.value : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Перевод...';
  }
  changePurchaseStageSilent(id, targetStageId, (ok) => {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Перевести';
    }
    if (ok) closeStageModal();
  });
}

window.submitAction = submitAction;
window.rollbackItem = rollbackItem;
window.rollbackSendToWork = rollbackSendToWork;
window.openStageModal = openStageModal;
window.closeStageModal = closeStageModal;
window.submitStageChange = submitStageChange;
window.changePurchaseStageSilent = changePurchaseStageSilent;
window.saveApprovedInvoices = saveApprovedInvoices;
window.saveApprovedAmounts = saveApprovedAmounts;
window.getStageIdByName = getStageIdByName;
window.getNextStageId = getNextStageId;
