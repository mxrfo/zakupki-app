// js/ui/modals/executor.js — Модалка выбора исполнителя

// ✅ Promise-обёртка над BX24.callMethod для async/await
function bx24Call(method, params) {
  return new Promise(function (resolve, reject) {
    let settled = false;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      reject(new Error('Таймаут запроса Битрикс24'));
    }, 30000);
    BX24.callMethod(method, params, function (res) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (res && res.error()) reject(new Error(getApiErrorMessage(res)));
      else resolve(res);
    });
  });
}

function openExecutorModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;

  const taskId = item[actualFields.taskVyborSotr];
  if (!taskId || !String(taskId).match(/^\d+$/)) {
    showToast('Задача на выбор исполнителя не найдена', 'error');
    return;
  }

  const mgrRaw = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrRaw) ? mgrRaw : mgrRaw ? [mgrRaw] : [];
  const hasValidManager = mgrIds.some(function (m) {
    return parseInt(m, 10) > 0;
  });
  if (hasValidManager) {
    showToast('Исполнитель уже выбран. Откройте карточку закупки.', 'info');
    openViewModal(id);
    return;
  }

  document.getElementById('executor-id').value = id;
  document.getElementById('executor-task-id').value = taskId;
  document.getElementById('executor-title').innerText = 'Выбор исполнителя — закупка №' + id;
  document.getElementById('executor-desc').value = getShortDesc(item);

  let deptId = '';
  const deptVal = item[actualFields.dept];
  if (deptVal) deptId = String(Array.isArray(deptVal) ? deptVal[0] : deptVal);

  const sel = document.getElementById('executor-to');
  sel.innerHTML = '';
  const optEmpty = document.createElement('option');
  optEmpty.value = '';
  optEmpty.textContent = '-- Выберите сотрудника из отдела --';
  sel.appendChild(optEmpty);

  const addedIds = new Set();
  let added = 0;

  // ✅ XSS-fix: опции создаются через createElement/textContent
  allUsers.forEach((u) => {
    if (String(u.ACTIVE) === 'N') return;
    const depts = Array.isArray(u.UF_DEPARTMENT)
      ? u.UF_DEPARTMENT
      : u.UF_DEPARTMENT
        ? [u.UF_DEPARTMENT]
        : [];
    const inDept = deptId ? depts.some((d) => String(d) === deptId) : false;
    const isSelf = String(u.ID) === String(currentUser.ID);
    if (inDept || isSelf) {
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent =
        (u.LAST_NAME || '') +
        ' ' +
        (u.NAME || '') +
        (isSelf ? ' (я)' : '') +
        (isUserUnavailable(u.ID) ? ' (недоступен)' : '');
      sel.appendChild(opt);
      addedIds.add(String(u.ID));
      added++;
    }
  });
  if (added === 0) {
    allUsers.forEach((u) => {
      if (String(u.ACTIVE) === 'N') return;
      const isSelf = String(u.ID) === String(currentUser.ID);
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent =
        (u.LAST_NAME || '') +
        ' ' +
        (u.NAME || '') +
        (isSelf ? ' (я)' : '') +
        (isUserUnavailable(u.ID) ? ' (недоступен)' : '');
      sel.appendChild(opt);
      addedIds.add(String(u.ID));
    });
  }
  if (currentUser && currentUser.ID && !addedIds.has(String(currentUser.ID))) {
    const cu = allUsers.find((u) => String(u.ID) === String(currentUser.ID));
    const opt = document.createElement('option');
    opt.value = String(currentUser.ID);
    opt.textContent =
      (cu ? cu.LAST_NAME + ' ' + cu.NAME : userNames[currentUser.ID] || 'Я') + ' (я)';
    sel.appendChild(opt);
  }
  document.getElementById('modal-executor').style.display = 'flex';
}

// ✅ async/await + try/finally (кнопка всегда разблокируется)
async function submitExecutor(e) {
  e.preventDefault();

  const id = parseInt(document.getElementById('executor-id').value, 10);
  const taskId = parseInt(document.getElementById('executor-task-id').value, 10);
  const toUserId = parseInt(document.getElementById('executor-to').value, 10);

  // ✅ FIX (аудит #12): валидация id и taskId (могли стать NaN при гонке с закрытием)
  if (!id) {
    showToast('Некорректный ID закупки', 'error');
    return;
  }
  if (!taskId) {
    showToast('Задача на выбор исполнителя не найдена', 'error');
    return;
  }
  if (!toUserId) {
    showToast('Выберите сотрудника', 'error');
    return;
  }
  if (isUserUnavailable(toUserId)) {
    showToast('Сотрудник недоступен (отсутствие)', 'error');
    return;
  }

  const btn = document.getElementById('btn-executor-save');
  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Утверждение...';
  }

  const item = items.find((i) => i.id === id);
  logAction('Утверждение исполнителя ' + toUserId + ' для закупки ' + id, 'info');

  try {
    const fresh = await bx24Call('crm.item.get', { entityTypeId: ENTITY_TYPE_ID, id: id });
    const freshItem = fresh && fresh.data ? fresh.data().item : null;
    if (freshItem) {
      const mgr = freshItem[actualFields.manager];
      const mgrIds = Array.isArray(mgr) ? mgr : mgr ? [mgr] : [];
      if (mgrIds.length > 0) throw new Error('Исполнитель уже был назначен другой сессией');
    }

    // 1. Закрываем задачу на выбор исполнителя
    try {
      await bx24Call('tasks.task.update', {
        taskId: taskId,
        fields: { ACCOMPLICES: [toUserId], STATUS: 5 },
      });
      logAction('Задача закрыта, соисполнитель назначен', 'success');
    } catch (err) {
      logAction('Ошибка обновления задачи: ' + err.message, 'error');
      throw err;
    }

    // 2. Записываем менеджера и переводим стадию
    const sborStageId = getStageIdByName('сбор данных');
    const updFields = {};
    updFields[actualFields.manager] = [String(toUserId)];
    if (sborStageId) updFields.stageId = sborStageId;

    try {
      await bx24Call('crm.item.update', {
        entityTypeId: ENTITY_TYPE_ID,
        id: id,
        fields: updFields,
      });
    } catch (crmError) {
      try {
        await bx24Call('tasks.task.update', {
          taskId: taskId,
          fields: { STATUS: 2, ACCOMPLICES: [] },
        });
      } catch (rollbackError) {}
      throw crmError;
    }

    if (item) {
      item[actualFields.manager] = [String(toUserId)];
      if (sborStageId) item.stageId = sborStageId;
    }

    closeModal('modal-executor');
    showToast('Исполнитель утверждён: ' + (userNames[toUserId] || toUserId), 'success');

    // 3. Групповой статус
    try {
      if (item) groupStatusNotify(item, 'assigned', 'group_assigned_' + item.id + '_' + toUserId);
    } catch (err) {
      logAction('Ошибка группового статуса: ' + err.message, 'error');
    }

    // 4. Создание задачи сбора данных (если ещё нет)
    try {
      if (item && !item[actualFields.taskSbor]) {
        const shortDescText = getShortDesc(item);
        const headId = resolveDeptHeadId(item, true);
        const taskPayload = {
          TITLE: '[🛒] Сбор данных и расчет по закупке',
          RESPONSIBLE_ID: toUserId,
          CREATED_BY: parseInt(systemUserId) || 1,
          DESCRIPTION: 'Необходимо собрать данные по закупке "' + shortDescText + '".',
          STATUS: 2,
          ADD_IN_REPORT: 'Y',
        };
        if (headId) taskPayload.OBSERVERS = [headId];

        const tr2 = await bx24Call('tasks.task.add', { fields: taskPayload });
        const newTaskId = tr2.data().task.id;
        notifyCollectData(toUserId, item);
        try {
          await bx24Call('crm.item.update', {
            entityTypeId: ENTITY_TYPE_ID,
            id: id,
            fields: { [actualFields.taskSbor]: String(newTaskId) },
          });
        } catch (crmError) {
          try {
            await bx24Call('tasks.task.delete', { taskId: newTaskId });
          } catch (rollbackError) {}
          throw crmError;
        }
        loadAllData();
      } else {
        if (item) notifyCollectData(toUserId, item);
        loadAllData();
      }
    } catch (err) {
      logAction('Ошибка уведомления менеджера: ' + err.message, 'error');
      loadAllData();
    }
  } catch (err) {
    logAction('Ошибка утверждения исполнителя: ' + err.message, 'error');
    showToast('Ошибка: ' + err.message, 'error');
  } finally {
    // ✅ Кнопка всегда разблокируется
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Утвердить';
    }
  }
}

const takeInWorkInProgress = {};

// Самостоятельное взятие заявки в работу сотрудником отдела (без уведомлений)
async function takePurchaseInWork(id) {
  const safeId = parseInt(id, 10);
  if (!safeId) {
    showToast('Некорректный ID закупки', 'error');
    return false;
  }
  const s = typeof settings !== 'undefined' && settings ? settings : {};
  if (s.allowSelfClaim === false) {
    showToast('Самостоятельное взятие заявок отключено в настройках', 'warning');
    return false;
  }
  if (takeInWorkInProgress[safeId]) return false;

  const uid =
    typeof currentUser !== 'undefined' && currentUser && currentUser.ID
      ? parseInt(currentUser.ID, 10)
      : 0;
  if (!uid) {
    showToast('Не удалось определить текущего сотрудника', 'error');
    return false;
  }

  takeInWorkInProgress[safeId] = true;
  const item = items.find((i) => Number(i.id) === safeId);
  logAction(
    'Самостоятельное взятие закупки №' + safeId + ' в работу (сотрудник ' + uid + ')',
    'info',
  );

  try {
    const fresh = await bx24Call('crm.item.get', { entityTypeId: ENTITY_TYPE_ID, id: safeId });
    const freshItem = fresh && fresh.data ? fresh.data().item : null;
    if (freshItem) {
      const mgr = actualFields.manager ? freshItem[actualFields.manager] : null;
      const mgrIds = Array.isArray(mgr) ? mgr : mgr ? [mgr] : [];
      const assignedId = mgrIds.find((m) => parseInt(m, 10) > 0);
      if (assignedId) {
        const who = (typeof userNames !== 'undefined' && userNames[assignedId]) || '#' + assignedId;
        showToast('Исполнитель уже назначен: ' + who, 'info');
        loadAllData();
        return false;
      }
      if (freshItem.stageId && typeof spStages !== 'undefined' && spStages[freshItem.stageId]) {
        const freshStageName = String(spStages[freshItem.stageId].name || '')
          .toLowerCase()
          .replace(/ё/g, 'е');
        if (!freshStageName.includes('создан')) {
          showToast('Закупка уже переведена на следующий этап', 'info');
          loadAllData();
          return false;
        }
      }
    }

    const sborStageId = getStageIdByName('сбор данных');
    const updFields = {};
    if (actualFields.manager) updFields[actualFields.manager] = [String(uid)];
    if (sborStageId) updFields.stageId = sborStageId;

    await bx24Call('crm.item.update', {
      entityTypeId: ENTITY_TYPE_ID,
      id: safeId,
      fields: updFields,
    });

    if (item) {
      if (actualFields.manager) item[actualFields.manager] = [String(uid)];
      if (sborStageId) item.stageId = sborStageId;
    }

    // Best-effort закрытие задачи выбора исполнителя (если у сотрудника нет прав закрыть чужую задачу — не откатываем)
    const rawTaskId =
      (freshItem && actualFields.taskVyborSotr && freshItem[actualFields.taskVyborSotr]) ||
      (item && actualFields.taskVyborSotr && item[actualFields.taskVyborSotr]);
    const taskId = rawTaskId && String(rawTaskId).match(/^\d+$/) ? parseInt(rawTaskId, 10) : 0;
    if (taskId && s.selfClaimCloseHeadTask !== false) {
      try {
        await bx24Call('tasks.task.update', {
          taskId: taskId,
          fields: { ACCOMPLICES: [uid], STATUS: 5 },
        });
        logAction(
          'Задача выбора исполнителя #' + taskId + ' закрыта при взятии в работу',
          'success',
        );
      } catch (taskErr) {
        logAction(
          'Не удалось закрыть задачу выбора исполнителя #' + taskId + ': ' + taskErr.message,
          'warning',
        );
      }
    }

    if (
      s.selfClaimCreateSborTask === true &&
      item &&
      actualFields.taskSbor &&
      !item[actualFields.taskSbor]
    ) {
      try {
        const shortDescText = typeof getShortDesc === 'function' ? getShortDesc(item) : '';
        const headId = typeof resolveDeptHeadId === 'function' ? resolveDeptHeadId(item, true) : 0;
        const taskPayload = {
          TITLE: '[Закупка] Сбор данных и расчет по закупке',
          RESPONSIBLE_ID: uid,
          CREATED_BY: parseInt(systemUserId, 10) || 1,
          DESCRIPTION: 'Необходимо собрать данные по закупке "' + shortDescText + '".',
          STATUS: 2,
          ADD_IN_REPORT: 'Y',
        };
        if (headId) taskPayload.OBSERVERS = [headId];
        const tr2 = await bx24Call('tasks.task.add', { fields: taskPayload });
        const newTaskId = tr2 && tr2.data ? tr2.data().task.id : 0;
        if (newTaskId) {
          try {
            await bx24Call('crm.item.update', {
              entityTypeId: ENTITY_TYPE_ID,
              id: safeId,
              fields: { [actualFields.taskSbor]: String(newTaskId) },
            });
            item[actualFields.taskSbor] = String(newTaskId);
          } catch (bindErr) {
            try {
              await bx24Call('tasks.task.delete', { taskId: newTaskId });
            } catch (delErr) {
              logAction(
                'Не удалось откатить задачу #' + newTaskId + ': ' + delErr.message,
                'warning',
              );
            }
            throw bindErr;
          }
        }
      } catch (sborErr) {
        logAction('Не удалось создать задачу сбора: ' + sborErr.message, 'warning');
      }
    }

    if (s.selfClaimNotifyGroup === true && item && typeof groupStatusNotify === 'function') {
      try {
        groupStatusNotify(item, 'assigned', 'group_assigned_' + safeId + '_' + uid);
      } catch (notifyErr) {
        logAction('Ошибка группового статуса при взятии: ' + notifyErr.message, 'warning');
      }
    }

    showToast('Закупка №' + safeId + ' взята в работу', 'success');
    const viewModal =
      typeof document !== 'undefined' ? document.getElementById('modal-view') : null;
    if (
      viewModal &&
      viewModal.style.display === 'flex' &&
      typeof openViewModal === 'function' &&
      String(typeof activePurchaseId !== 'undefined' ? activePurchaseId : '') === String(safeId)
    ) {
      openViewModal(safeId);
    }
    loadAllData();
    return true;
  } catch (err) {
    logAction('Ошибка взятия закупки в работу: ' + err.message, 'error');
    showToast('Ошибка: ' + err.message, 'error');
    return false;
  } finally {
    delete takeInWorkInProgress[safeId];
  }
}

window.openExecutorModal = openExecutorModal;
window.submitExecutor = submitExecutor;
window.takePurchaseInWork = takePurchaseInWork;
