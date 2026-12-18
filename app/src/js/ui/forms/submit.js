// js/ui/forms/submit.js — Отправка форм на сервер (create, data, edit-amount, upload)

function submitCreateRequest(e) {
  e.preventDefault();
  const activeStep =
    typeof window.getCreateStep === 'function'
      ? Number(window.getCreateStep())
      : typeof createStep !== 'undefined'
        ? Number(createStep)
        : 3;
  const isDraftSave = activeStep < 3;
  if (!validateCreateStep(1)) {
    goCreateStep(1, 'back');
    return;
  }
  if (!isDraftSave && typeof validateCreateStep === 'function' && !validateCreateStep(2)) {
    goCreateStep(2, 'back');
    return;
  }
  const btn = document.getElementById('btn-save-create');
  if (btn.disabled) return;
  btn.disabled = true;
  btn.innerText = isDraftSave ? 'Сохранение черновика...' : 'Создание...';
  logAction(isDraftSave ? 'Сохранение черновика закупки...' : 'Начало создания запроса...', 'info');

  const editId = document.getElementById('edit-item-id').value;
  const deadline = document.getElementById('create-deadline').value;
  const deptId = document.getElementById('create-dept').value;
  const rawShortDesc = (document.getElementById('create-short-desc').value || '').trim();
  const amountProduct = document.getElementById('create-amount-product').value;
  const section = document.getElementById('create-section').value;
  const direction = document.getElementById('create-direction').value;
  const secText =
    document.getElementById('create-section').options[
      document.getElementById('create-section').selectedIndex
    ]?.text || '';
  const dirText =
    document.getElementById('create-direction').options[
      document.getElementById('create-direction').selectedIndex
    ]?.text || '';
  let combinedText = '';
  if (secText && dirText) combinedText = `${secText} / ${dirText}`;
  else if (secText) combinedText = secText;

  const cards = document.querySelectorAll('.pos-card');
  const arrNames = [],
    arrPurposes = [],
    arrPrices = [],
    arrQtys = [],
    arrLinks = [],
    arrSuppliers = [],
    arrArticles = [],
    arrNotes = [];
  let hasDetails = false;
  cards.forEach((card) => {
    const n = card.querySelector('.det-name').value.trim();
    const l = card.querySelector('.det-link').value.trim();
    const q = card.querySelector('.det-qty').value.trim();
    const pr = card.querySelector('.det-price').value.trim();
    const s = card.querySelector('.det-supplier').value.trim();
    const art = card.querySelector('.det-article')
      ? card.querySelector('.det-article').value.trim()
      : '';
    const p = card.querySelector('.det-purpose').value.trim();
    const note = card.querySelector('.det-note')
      ? card.querySelector('.det-note').value.trim()
      : '';
    if (n || l || q || pr || s || art || p || note) {
      arrNames.push(n);
      arrLinks.push(l);
      arrQtys.push(q);
      // ✅ FIX: нормализация цены через parseAmount + isFinite
      const parsedPrice = parseAmount(pr);
      const safePrice = Number.isFinite(parsedPrice) ? parsedPrice : 0;
      arrPrices.push(pr !== '' ? `${safePrice}|RUB` : '0|RUB');
      arrSuppliers.push(s);
      if (actualFields.detailArticle) arrArticles.push(art);
      if (actualFields.detailNote) arrNotes.push(note);
      arrPurposes.push(p);
      hasDetails = true;
    }
  });

  const shortDept =
    settings.deptShortNames[deptId] || departments.find((d) => d.ID == deptId)?.NAME || 'Отдел';
  const dateStr = new Date().toLocaleDateString('ru-RU');
  const firstItemName = arrNames.find((n) => Boolean(n && n.trim())) || '';
  const shortDesc = rawShortDesc || firstItemName || combinedText || `Закупка от ${dateStr}`;
  const fields = {
    categoryId: currentCategoryId,
    [actualFields.shortDesc]: shortDesc,
    [actualFields.deadlineZakup]: deadline,
    [actualFields.dept]: deptId,
    [actualFields.creator]: currentUser.ID,
    // ✅ FIX: нормализация суммы через parseAmount + isFinite
    [actualFields.amountProduct]: amountProduct
      ? Number.isFinite(parseAmount(amountProduct))
        ? parseAmount(amountProduct)
        : 0
      : 0,
  };
  if (section) fields[actualFields.section] = section;
  if (direction) fields[actualFields.direction] = direction;
  if (actualFields.combinedDir && combinedText) fields[actualFields.combinedDir] = combinedText;
  if (hasDetails) {
    fields[actualFields.detailName] = arrNames;
    fields[actualFields.detailPurpose] = arrPurposes;
    fields[actualFields.detailPrice] = arrPrices;
    fields[actualFields.detailQty] = arrQtys;
    fields[actualFields.detailLink] = arrLinks;
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = arrSuppliers;
    if (actualFields.detailArticle && arrArticles.length)
      fields[actualFields.detailArticle] = arrArticles;
    if (actualFields.detailNote && arrNotes.length) fields[actualFields.detailNote] = arrNotes;
  } else {
    fields[actualFields.detailName] = [];
    fields[actualFields.detailPurpose] = [];
    fields[actualFields.detailPrice] = [];
    fields[actualFields.detailQty] = [];
    fields[actualFields.detailLink] = [];
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = [];
  }

  const restoreBtn = () => {
    btn.disabled = false;
    btn.innerText = isDraftSave ? 'Сохранить черновик' : 'Сохранить';
  };

  const buildXmlId = (existingXml) => {
    const cleanXml = String(existingXml || '')
      .replace(/(?:^|_)DRAFT(?=_|$)/gi, '')
      .replace(/^_+|_+$/g, '');
    const fallbackBase =
      (isTestMode ? 'TEST_APP_' : 'APP_PURCHASE_') +
      Date.now() +
      '_' +
      Math.random().toString(36).slice(2, 8);
    const base = cleanXml || fallbackBase;
    return isDraftSave ? `${base}_DRAFT` : base;
  };

  const callB24 = (method, params, onDone) => {
    if (typeof BX24 === 'undefined' || !BX24 || typeof BX24.callMethod !== 'function') {
      restoreBtn();
      logAction('Ошибка: BX24 не инициализирован', 'error');
      showToast('Нет связи с Битрикс24. Обновите страницу.', 'error');
      return;
    }
    try {
      if (typeof bx24CallWithTimeout === 'function') {
        bx24CallWithTimeout(method, params, (res, timeoutErr) => {
          if (timeoutErr || !res) {
            onDone(null, timeoutErr || 'empty');
            return;
          }
          onDone(res, null);
        });
      } else {
        BX24.callMethod(method, params, (res) => onDone(res, null));
      }
    } catch (err) {
      onDone(null, err && err.message ? err.message : 'exception');
    }
  };

  if (editId) {
    const oldItem = items.find((i) => i.id == editId);
    const createdDate = oldItem
      ? new Date(oldItem.createdTime).toLocaleDateString('ru-RU')
      : dateStr;
    fields.title = `Закупка №${editId} отделом ${shortDept} от ${createdDate}`;
    fields.xmlId = buildXmlId(oldItem && oldItem.xmlId);
    callB24(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: editId, fields: fields },
      (res, err) => {
        if (err || !res || (typeof res.error === 'function' && res.error())) {
          const msg = err ? 'таймаут или ошибка связи с Битрикс24' : getApiErrorMessage(res);
          logAction('Ошибка редактирования: ' + msg, 'error');
          showToast('Ошибка: ' + msg, 'error');
          restoreBtn();
        } else {
          logAction(isDraftSave ? 'Черновик закупки сохранён' : 'Закупка обновлена', 'success');
          showToast(
            isDraftSave
              ? 'Черновик сохранён (чтобы отправить в работу, пройдите 3-й этап)'
              : 'Закупка обновлена',
            'success',
          );
          closeModal('modal-create');
          invalidateSuggestions();
          restoreBtn();
          loadAllData();
        }
      },
    );
  } else {
    fields.title = `Закупка отделом ${shortDept} от ${dateStr}`;
    // ✅ FIX: xmlId с рандомом для защиты от коллизий при параллельном создании и флагом черновика
    fields.xmlId = buildXmlId('');

    const captureIdsToClear = [];
    try {
      const capRows = document.querySelectorAll('#purchase-items-container [data-capture-id]');
      for (let ci = 0; ci < capRows.length; ci++) {
        const row = capRows[ci];
        let cid = '';
        if (row && row.dataset && row.dataset.captureId) cid = String(row.dataset.captureId);
        else if (row && typeof row.getAttribute === 'function')
          cid = String(row.getAttribute('data-capture-id') || '');
        cid = cid.trim();
        if (cid) captureIdsToClear.push(cid);
      }
    } catch (eCap) {
      // ignore capture id collection failure
    }
    window.__captureIdsToClear = captureIdsToClear.slice();

    callB24('crm.item.add', { entityTypeId: ENTITY_TYPE_ID, fields: fields }, (res, err) => {
      if (err || !res || (typeof res.error === 'function' && res.error())) {
        const msg = err ? 'таймаут или ошибка связи с Битрикс24' : getApiErrorMessage(res);
        logAction('Ошибка создания: ' + msg, 'error');
        showToast('Ошибка: ' + msg, 'error');
        restoreBtn();
      } else {
        const data = typeof res.data === 'function' ? res.data() : null;
        const newId = data && data.item ? data.item.id : data && data.id;
        if (!newId) {
          logAction('Ошибка создания: сервер не вернул ID заявки', 'error');
          showToast('Ошибка: не удалось получить номер созданной заявки', 'error');
          restoreBtn();
          return;
        }
        const finalTitle = `Закупка №${newId} отделом ${shortDept} от ${dateStr}`;
        try {
          if (typeof window.finalizeSubmittedCaptures === 'function') {
            window.finalizeSubmittedCaptures(captureIdsToClear);
          } else if (typeof window.clearCaptureIds === 'function') {
            window.clearCaptureIds(captureIdsToClear);
          } else if (typeof window.clearAppliedCaptures === 'function') {
            window.clearAppliedCaptures();
          }
        } catch (eClear) {
          // ignore clear failure; do not block create flow
        }
        callB24(
          'crm.item.update',
          { entityTypeId: ENTITY_TYPE_ID, id: newId, fields: { title: finalTitle } },
          () => {
            restoreBtn();
            logAction(
              (isDraftSave ? 'Черновик создан ID: ' : 'Запрос создан ID: ') + newId,
              'success',
            );
            showToast(
              isDraftSave
                ? 'Черновик сохранён (чтобы отправить в работу, пройдите 3-й этап)'
                : 'Запрос создан',
              'success',
            );
            closeModal('modal-create');
            invalidateSuggestions();
            loadAllData();
            if (isTestMode && currentScenario !== 'none') {
              setTimeout(() => {
                const createdItem = items.find((i) => i.id === newId);
                if (createdItem) runScenarioAfterCreate(newId);
              }, 1500);
            }
          },
        );
      }
    });
  }
}

function submitData(e) {
  e.preventDefault();
  // Валидация сумм: parseAmount + сумма >= 0.
  const amountProductRaw = document.getElementById('data-amount-product').value.trim();
  if (amountProductRaw !== '' && !Number.isFinite(parseAmount(amountProductRaw))) {
    showToast('Сумма товаров должна быть числом', 'error');
    return;
  }
  if (amountProductRaw !== '' && parseAmount(amountProductRaw) < 0) {
    showToast('Сумма товаров не может быть отрицательной', 'error');
    return;
  }
  const amountDeliveryRaw = document.getElementById('data-amount-delivery').value.trim();
  if (amountDeliveryRaw !== '' && !Number.isFinite(parseAmount(amountDeliveryRaw))) {
    showToast('Сумма доставки должна быть числом', 'error');
    return;
  }
  if (amountDeliveryRaw !== '' && parseAmount(amountDeliveryRaw) < 0) {
    showToast('Сумма доставки не может быть отрицательной', 'error');
    return;
  }
  // Валидация строк: обязательное наименование, числовые price/qty.
  const rows = document.querySelectorAll(
    '#data-detail-tbody .data-pos-card, #data-detail-tbody tr',
  );
  for (let i = 0; i < rows.length; i++) {
    const tr = rows[i];
    const nameInput = tr.querySelector('.data-det-name');
    if (!nameInput || !nameInput.value.trim()) {
      showToast('Строка ' + (i + 1) + ': укажите наименование', 'error');
      return;
    }
    const priceRaw = tr.querySelector('.data-det-price').value.trim();
    if (priceRaw !== '') {
      const p = parseAmount(priceRaw);
      if (!Number.isFinite(p)) {
        showToast('Строка ' + (i + 1) + ': цена должна быть числом', 'error');
        return;
      }
      if (p < 0) {
        showToast('Строка ' + (i + 1) + ': цена не может быть отрицательной', 'error');
        return;
      }
    }
    const qtyRaw = tr.querySelector('.data-det-qty').value.trim();
    if (qtyRaw !== '') {
      const q = parseAmount(qtyRaw);
      if (!Number.isFinite(q)) {
        showToast('Строка ' + (i + 1) + ': количество должно быть числом', 'error');
        return;
      }
      if (q < 0) {
        showToast('Строка ' + (i + 1) + ': количество не может быть отрицательным', 'error');
        return;
      }
    }
  }
  const id = document.getElementById('data-id').value;
  const amountProduct = document.getElementById('data-amount-product').value;
  const amountDelivery = document.getElementById('data-amount-delivery').value;
  const arrNames = [],
    arrPurposes = [],
    arrPrices = [],
    arrQtys = [],
    arrLinks = [],
    arrSuppliers = [],
    arrArticles = [],
    arrNotes = [];
  let hasDetails = false;
  rows.forEach((tr) => {
    const n = tr.querySelector('.data-det-name').value.trim();
    const p = tr.querySelector('.data-det-purpose').value.trim();
    const pr = tr.querySelector('.data-det-price').value.trim();
    const q = tr.querySelector('.data-det-qty').value.trim();
    const l = tr.querySelector('.data-det-link').value.trim();
    const s = tr.querySelector('.data-det-supplier').value.trim();
    const artEl = tr.querySelector('.data-det-article');
    const noteEl = tr.querySelector('.data-det-note');
    const art = artEl ? artEl.value.trim() : '';
    const note = noteEl ? noteEl.value.trim() : '';
    if (n || p || q || l || pr || s || art || note) {
      arrNames.push(n);
      arrPurposes.push(p);
      // ✅ FIX: нормализация цены через parseAmount + isFinite
      const parsedPrice = parseAmount(pr);
      const safePrice = Number.isFinite(parsedPrice) ? parsedPrice : 0;
      arrPrices.push(pr !== '' ? `${safePrice}|RUB` : '0|RUB');
      arrQtys.push(q);
      arrLinks.push(l);
      arrSuppliers.push(s);
      if (actualFields.detailArticle) arrArticles.push(art);
      if (actualFields.detailNote) arrNotes.push(note);
      hasDetails = true;
    }
  });

  const targetStageId = getStageIdByName('согласование');
  const fields = {
    // ✅ FIX: нормализация суммы через parseAmount + isFinite
    [actualFields.amountProduct]: amountProduct
      ? Number.isFinite(parseAmount(amountProduct))
        ? parseAmount(amountProduct)
        : 0
      : 0,
  };
  if (amountDelivery) {
    const parsedDelivery = parseAmount(amountDelivery);
    fields[actualFields.amountDelivery] = Number.isFinite(parsedDelivery) ? parsedDelivery : 0;
  }
  if (hasDetails) {
    fields[actualFields.detailName] = arrNames;
    fields[actualFields.detailPurpose] = arrPurposes;
    fields[actualFields.detailPrice] = arrPrices;
    fields[actualFields.detailQty] = arrQtys;
    fields[actualFields.detailLink] = arrLinks;
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = arrSuppliers;
    if (actualFields.detailArticle && fieldDefs[actualFields.detailArticle] && arrArticles.length)
      fields[actualFields.detailArticle] = arrArticles;
    if (actualFields.detailNote && fieldDefs[actualFields.detailNote] && arrNotes.length)
      fields[actualFields.detailNote] = arrNotes;
  } else {
    fields[actualFields.detailName] = [];
    fields[actualFields.detailPurpose] = [];
    fields[actualFields.detailPrice] = [];
    fields[actualFields.detailQty] = [];
    fields[actualFields.detailLink] = [];
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = [];
    if (actualFields.detailArticle && fieldDefs[actualFields.detailArticle])
      fields[actualFields.detailArticle] = [];
    if (actualFields.detailNote && fieldDefs[actualFields.detailNote])
      fields[actualFields.detailNote] = [];
  }

  const curItem = items.find((i) => i.id == id);
  const curStage = curItem ? spStages[curItem.stageId] : null;
  const curName = curStage ? curStage.name.toLowerCase().replace(/ё/g, 'е') : '';
  const onApproval = curName.includes('согласование') && !curName.includes('обработка');
  if (!onApproval && targetStageId) fields.stageId = targetStageId;

  logAction('Сохранение данных расчета...', 'info');
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
    (res) => {
      if (res.error()) {
        logAction('Ошибка сохранения: ' + getApiErrorMessage(res), 'error');
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      } else {
        logAction('Данные сохранены', 'success');
        const item = items.find((i) => i.id == id);
        if (!onApproval) {
          const taskSborId = item ? item[actualFields.taskSbor] : null;
          if (taskSborId && String(taskSborId).match(/^\d+$/)) {
            BX24.callMethod(
              'tasks.task.update',
              { taskId: parseInt(taskSborId), fields: { STATUS: 5 } },
              (trRes) => {
                if (trRes.error())
                  logAction(
                    'Ошибка завершения задачи сбора: ' + getApiErrorMessage(trRes),
                    'error',
                  );
                else logAction('Задача сбора завершена', 'success');
              },
            );
          }
        }
        try {
          if (item) {
            // ✅ FIX: нормализация сумм при обновлении локального объекта
            const parsedProd = parseAmount(amountProduct);
            item[actualFields.amountProduct] = Number.isFinite(parsedProd) ? parsedProd : 0;
            if (amountDelivery) {
              const parsedDel = parseAmount(amountDelivery);
              item[actualFields.amountDelivery] = Number.isFinite(parsedDel) ? parsedDel : 0;
            }
            if (!onApproval && targetStageId) item.stageId = targetStageId;
            const headId = resolveDeptHeadId(item, true);
            if (headId) {
              if (onApproval) {
                logAction(`Уведомление об изменении данных → ID ${headId}`, 'info');
                notifyDataChangedOnApproval(headId, item);
              } else {
                logAction(`Уведомление о согласовании → ID ${headId}`, 'info');
                notifyApprovalNeeded(headId, item);
                groupStatusNotify(item, 'sent_to_approval');
              }
            } else logAction('Не удалось определить руководителя', 'error');
          }
        } catch (e) {
          logAction('Ошибка уведомления: ' + e.message, 'error');
        }
        showToast('Данные сохранены');
        try {
          const capIds = Array.prototype.map
            .call(rows || [], function (node) {
              return node && node.dataset && node.dataset.captureId
                ? String(node.dataset.captureId).trim()
                : '';
            })
            .filter(Boolean);
          if (capIds.length && typeof window.clearCaptureIds === 'function') {
            window.clearCaptureIds(capIds);
          }
        } catch (eCap) {}
        closeModal('modal-data');
        invalidateSuggestions();
        loadAllData();
      }
    },
  );
}

window.submitCreateRequest = submitCreateRequest;
window.submitData = submitData;
