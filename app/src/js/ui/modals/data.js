// js/ui/modals/data.js — Модалка сбора данных и расчёта

function openDataModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const stage = spStages[item.stageId];
  const stName = stage ? stage.name.toLowerCase().replace(/ё/g, 'е') : '';
  const isAdminUI = currentRole === 'admin';
  const isMgrUI = isAdminUI || currentRole === 'manager';
  const allowSbor = stName.includes('сбор данных') || stName.includes('корректировк');
  const allowApprovalEdit =
    stName.includes('согласование') && !stName.includes('обработка') && isMgrUI;
  if (!allowSbor && !allowApprovalEdit) {
    showToast('Данные уже отправлены дальше — редактирование недоступно', 'info');
    return;
  }
  document.getElementById('form-data').reset();
  document.getElementById('data-id').value = id;
  document.getElementById('data-modal-title-inner').innerText = cleanText(item.title) || 'Закупка';
  document.getElementById('data-modal-desc').innerText = getShortDesc(item);
  const stageCode = typeof getNovaStageCode === 'function' ? getNovaStageCode(item) : '';
  const badgeEl = document.getElementById('data-modal-badge');
  if (badgeEl) badgeEl.innerText = '№' + id + (stageCode ? ' · ' + stageCode : '');
  const hintEl = document.getElementById('data-modal-hint');
  if (hintEl) {
    hintEl.innerText = allowApprovalEdit
      ? 'Проверьте суммы и позиции перед сохранением изменений'
      : stName.includes('корректировк')
        ? 'Исправьте суммы и позиции и отправьте на повторное согласование'
        : 'Укажите цены и поставщиков, проверьте итог перед отправкой';
  }
  const totalLabelEl = document.getElementById('data-kpi-total-label');
  if (totalLabelEl) {
    totalLabelEl.innerText =
      stName.includes('корректировк') || allowApprovalEdit
        ? 'Итого с доставкой'
        : 'Итого к согласованию';
  }
  document.getElementById('data-amount-product').value =
    parseAmount(item[actualFields.amountProduct]) || '';
  document.getElementById('data-amount-delivery').value =
    parseAmount(item[actualFields.amountDelivery]) || '';
  const tbody = document.getElementById('data-detail-tbody');
  tbody.innerHTML = '';
  if (tbody.dataset) tbody.dataset.currentPos = '0';
  const dataSearchEl = document.getElementById('data-pos-search');
  if (dataSearchEl) dataSearchEl.value = '';
  const dataDetailsEl = document.getElementById('data-details');
  if (dataDetailsEl) dataDetailsEl.open = true;
  const names = item[actualFields.detailName] || [];
  const purposes = item[actualFields.detailPurpose] || [];
  const prices = item[actualFields.detailPrice] || [];
  const qtys = item[actualFields.detailQty] || [];
  const links = item[actualFields.detailLink] || [];
  const suppliers = item[actualFields.detailSupplier] || [];
  const articles = actualFields.detailArticle ? item[actualFields.detailArticle] || [] : [];
  const notes = actualFields.detailNote ? item[actualFields.detailNote] || [] : [];
  const arrN = Array.isArray(names) ? names : names ? [names] : [];
  const arrP = Array.isArray(purposes) ? purposes : purposes ? [purposes] : [];
  const arrPr = Array.isArray(prices) ? prices : prices ? [prices] : [];
  const arrQ = Array.isArray(qtys) ? qtys : qtys ? [qtys] : [];
  const arrL = Array.isArray(links) ? links : links ? [links] : [];
  const arrS = Array.isArray(suppliers) ? suppliers : suppliers ? [suppliers] : [];
  const arrArt = Array.isArray(articles) ? articles : articles ? [articles] : [];
  const arrNote = Array.isArray(notes) ? notes : notes ? [notes] : [];
  // ✅ FIX: maxLen должен учитывать все массивы, чтобы не потерять данные (например, цену без имени)
  const maxLen = Math.max(
    arrN.length,
    arrP.length,
    arrPr.length,
    arrQ.length,
    arrL.length,
    arrS.length,
    arrArt.length,
    arrNote.length,
    1,
  );
  const hasDetailData = [arrN, arrP, arrPr, arrQ, arrL, arrS, arrArt, arrNote].some(function (arr) {
    return arr.some(function (v) {
      return v !== undefined && v !== null && String(v).trim() !== '';
    });
  });
  // Показываем только заполненные строки; при пустой детализации — одну стартовую.
  const rowsToScan = hasDetailData ? maxLen : 1;
  let rowNo = 0;
  for (let i = 0; i < rowsToScan; i++) {
    const nameRaw = arrN[i] === undefined || arrN[i] === null ? '' : String(arrN[i]).trim();
    const purposeRaw = arrP[i] === undefined || arrP[i] === null ? '' : String(arrP[i]).trim();
    const priceRaw = arrPr[i] === undefined || arrPr[i] === null ? '' : String(arrPr[i]).trim();
    const qtyRaw = arrQ[i] === undefined || arrQ[i] === null ? '' : String(arrQ[i]).trim();
    const linkRaw = arrL[i] === undefined || arrL[i] === null ? '' : String(arrL[i]).trim();
    const supplierRaw = arrS[i] === undefined || arrS[i] === null ? '' : String(arrS[i]).trim();
    const articleRaw =
      arrArt[i] === undefined || arrArt[i] === null ? '' : String(arrArt[i]).trim();
    const noteRaw =
      arrNote[i] === undefined || arrNote[i] === null ? '' : String(arrNote[i]).trim();
    if (
      hasDetailData &&
      !nameRaw &&
      !purposeRaw &&
      !priceRaw &&
      !qtyRaw &&
      !linkRaw &&
      !supplierRaw &&
      !articleRaw &&
      !noteRaw
    ) {
      continue;
    }
    rowNo++;
    const isLegacyTable = tbody.tagName === 'TBODY';
    const card = document.createElement(isLegacyTable ? 'tr' : 'details');
    if (!isLegacyTable) {
      card.className = 'pos-card data-pos-card';
      card.open = true;
      if (typeof window.updateDataToggleAllBtnState === 'function') {
        card.addEventListener('toggle', window.updateDataToggleAllBtnState);
      }
    }
    const pres = window.parseDataAmountInput(priceRaw);
    const qres = window.parseDataAmountInput(qtyRaw);
    const totalOk = pres.ok && qres.ok;
    const totalVal = totalOk ? (pres.value || 0) * (qres.value || 0) : null;
    const priceVal = !pres.ok ? priceRaw : pres.ok && pres.value !== null ? String(pres.value) : '';
    const qtyVal = !qres.ok ? qtyRaw : qres.ok && qres.value !== null ? String(qres.value) : '';
    // ✅ FIX: XSS — экранирование всех полей перед вставкой в innerHTML
    card.innerHTML = window.dataDetailRowHtml({
      index: rowNo,
      name: arrN[i] || '',
      purpose: arrP[i] || '',
      price: priceVal,
      qty: qtyVal,
      total: totalVal !== null && totalVal > 0 ? totalVal : '',
      supplier: arrS[i] || '',
      article: arrArt[i] || '',
      note: arrNote[i] || '',
      link: arrL[i] || '',
    });
    // Ссылку в строке рисует собственный link-cell; декоратор ai-parser не нужен.
    card.dataset.aiDecorated = '1';
    tbody.appendChild(card);
  }
  if (typeof window.updateDataToggleAllBtnState === 'function') {
    window.updateDataToggleAllBtnState();
  }
  if (typeof window.bindDataPosActiveObserver === 'function') {
    window.bindDataPosActiveObserver();
  }
  if (typeof window.syncPositionScopeView === 'function') {
    window.syncPositionScopeView('data');
  } else if (typeof window.setActiveDataPosCard === 'function') {
    const firstCard = tbody.querySelector('.data-pos-card');
    window.setActiveDataPosCard(firstCard || null);
  }
  // Σ строк синхронизируется с data-amount-product; сводка обновляется.
  // Если детализации нет (только пустая строка) — сохраняем уже подставленную сумму.
  if (hasDetailData) {
    window.syncDataDetailTotals();
  } else {
    window.refreshDataSumSummary();
  }
  const modalTitle = document.querySelector('#modal-data .modal-header h2');
  const submitBtn = document.querySelector('#form-data button[type="submit"]');
  const draftBtn = document.getElementById('data-btn-save-draft');
  if (draftBtn) draftBtn.disabled = false;
  if (allowApprovalEdit) {
    if (modalTitle) modalTitle.innerText = 'Редактирование данных (согласование)';
    if (submitBtn) {
      submitBtn.innerText = 'Сохранить изменения';
      submitBtn.className = 'btn nova-rainbow-hover';
    }
    if (draftBtn) draftBtn.innerText = 'Сохранить черновик';
  } else if (stName.includes('корректировк')) {
    if (modalTitle) modalTitle.innerText = 'Корректировка данных';
    if (submitBtn) {
      submitBtn.innerText = 'Отправить на согласование';
      submitBtn.className = 'btn nova-rainbow-hover';
    }
    if (draftBtn) draftBtn.innerText = 'Сохранить';
  } else {
    if (modalTitle) modalTitle.innerText = 'Сбор данных и расчёт';
    if (submitBtn) {
      submitBtn.innerText = 'Отправить на согласование';
      submitBtn.className = 'btn nova-rainbow-hover';
    }
    if (draftBtn) draftBtn.innerText = 'Сохранить';
  }
  const modal = document.querySelector('#modal-data .modal');
  if (modal) modal.style.setProperty('--data-stage-color', stage ? stage.color : '#64748b');
  if (typeof window.updateCaptureBridgeStatus === 'function') window.updateCaptureBridgeStatus();
  document.getElementById('modal-data').style.display = 'flex';
  setTimeout(function () {
    if (document.getElementById('data-detail-table')) initResizableTable('data-detail-table');
    if (typeof window.autoGrowDataName === 'function') {
      const nameEls = document.querySelectorAll('#data-detail-tbody .data-det-name');
      if (nameEls && typeof nameEls.forEach === 'function') {
        nameEls.forEach(function (el) {
          window.autoGrowDataName(el);
        });
      }
    }
  }, 50);
}

// parseDataDraftAmount — разбор суммы для черновика: пусто допустимо, ошибки — отдельно.
function parseDataDraftAmount(raw) {
  const s = raw === undefined || raw === null ? '' : String(raw).trim();
  if (s === '') return { ok: true, value: null, error: null };
  const parsed = typeof parseAmount === 'function' ? parseAmount(s) : Number(s);
  if (!Number.isFinite(parsed)) return { ok: false, value: null, error: 'nan' };
  if (parsed < 0) return { ok: false, value: null, error: 'negative' };
  return { ok: true, value: parsed, error: null };
}

// buildDataDraftFields — поля crm.item.update как в submitData, но без stageId:
// сохранение прогресса не переводит закупку на следующую стадию.
function buildDataDraftFields(payload) {
  const p = payload || {};
  const rows = Array.isArray(p.rows) ? p.rows : [];
  const amountProduct = parseDataDraftAmount(p.amountProductRaw);
  const amountDelivery = parseDataDraftAmount(p.amountDeliveryRaw);
  const arrNames = [],
    arrPurposes = [],
    arrPrices = [],
    arrQtys = [],
    arrLinks = [],
    arrSuppliers = [],
    arrArticles = [],
    arrNotes = [];
  let hasDetails = false;
  rows.forEach(function (row) {
    const r = row || {};
    const n = String(r.name || '').trim();
    const purpose = String(r.purpose || '').trim();
    const pr = String(r.price || '').trim();
    const q = String(r.qty || '').trim();
    const l = String(r.link || '').trim();
    const s = String(r.supplier || '').trim();
    const art = String(r.article || '').trim();
    const note = String(r.note || '').trim();
    if (n || purpose || pr || q || l || s || art || note) {
      const parsedPrice = parseDataDraftAmount(pr);
      const safePrice = parsedPrice.ok && parsedPrice.value !== null ? parsedPrice.value : 0;
      arrNames.push(n);
      arrPurposes.push(purpose);
      arrPrices.push(pr !== '' ? safePrice + '|RUB' : '0|RUB');
      arrQtys.push(q);
      arrLinks.push(l);
      arrSuppliers.push(s);
      if (actualFields.detailArticle) arrArticles.push(art);
      if (actualFields.detailNote) arrNotes.push(note);
      hasDetails = true;
    }
  });
  const fields = {};
  fields[actualFields.amountProduct] = amountProduct.value || 0;
  if (amountDelivery.value !== null) fields[actualFields.amountDelivery] = amountDelivery.value;
  const supplierField = actualFields.detailSupplier;
  const canSaveSupplier = !!(
    supplierField &&
    typeof fieldDefs !== 'undefined' &&
    fieldDefs[supplierField]
  );
  const articleField = actualFields.detailArticle;
  const canSaveArticle = !!(
    articleField &&
    typeof fieldDefs !== 'undefined' &&
    fieldDefs[articleField]
  );
  const noteField = actualFields.detailNote;
  const canSaveNote = !!(noteField && typeof fieldDefs !== 'undefined' && fieldDefs[noteField]);
  if (hasDetails) {
    fields[actualFields.detailName] = arrNames;
    fields[actualFields.detailPurpose] = arrPurposes;
    fields[actualFields.detailPrice] = arrPrices;
    fields[actualFields.detailQty] = arrQtys;
    fields[actualFields.detailLink] = arrLinks;
    if (canSaveSupplier) fields[supplierField] = arrSuppliers;
    if (canSaveArticle && arrArticles.length) fields[articleField] = arrArticles;
    if (canSaveNote && arrNotes.length) fields[noteField] = arrNotes;
  } else {
    fields[actualFields.detailName] = [];
    fields[actualFields.detailPurpose] = [];
    fields[actualFields.detailPrice] = [];
    fields[actualFields.detailQty] = [];
    fields[actualFields.detailLink] = [];
    if (canSaveSupplier) fields[supplierField] = [];
    if (canSaveArticle) fields[articleField] = [];
    if (canSaveNote) fields[noteField] = [];
  }
  return fields;
}

function collectDataModalRows() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') {
    return [];
  }
  const nodes = document.querySelectorAll(
    '#data-detail-tbody .data-pos-card, #data-detail-tbody tr',
  );
  const read = function (tr, sel) {
    const el = tr && tr.querySelector ? tr.querySelector(sel) : null;
    return el ? String(el.value || '').trim() : '';
  };
  return Array.prototype.map.call(nodes || [], function (tr) {
    return {
      name: read(tr, '.data-det-name'),
      purpose: read(tr, '.data-det-purpose'),
      price: read(tr, '.data-det-price'),
      qty: read(tr, '.data-det-qty'),
      link: read(tr, '.data-det-link'),
      supplier: read(tr, '.data-det-supplier'),
      article: read(tr, '.data-det-article'),
      note: read(tr, '.data-det-note'),
    };
  });
}

// saveDataDraft — «Сохранить»: тот же crm.item.update, что и submitData,
// но без stageId, без обязательных полей и без уведомлений об отправке.
// Частично заполненные строки допустимы; блокируются только нечисловые/отрицательные суммы.
function saveDataDraft(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const rawOf = function (elementId) {
    const el = document.getElementById(elementId);
    return el ? String(el.value || '').trim() : '';
  };
  const id = rawOf('data-id');
  if (!id) {
    if (typeof showToast === 'function') showToast('Не выбрана закупка для сохранения', 'error');
    return;
  }
  const amountProductRaw = rawOf('data-amount-product');
  const amountDeliveryRaw = rawOf('data-amount-delivery');
  const productCheck = parseDataDraftAmount(amountProductRaw);
  if (!productCheck.ok && typeof showToast === 'function') {
    showToast(
      productCheck.error === 'negative'
        ? 'Сумма товаров не может быть отрицательной'
        : 'Сумма товаров должна быть числом',
      'error',
    );
    return;
  }
  const deliveryCheck = parseDataDraftAmount(amountDeliveryRaw);
  if (!deliveryCheck.ok && typeof showToast === 'function') {
    showToast(
      deliveryCheck.error === 'negative'
        ? 'Сумма доставки не может быть отрицательной'
        : 'Сумма доставки должна быть числом',
      'error',
    );
    return;
  }
  const rows = collectDataModalRows();
  let filledIndex = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (
      !r.name &&
      !r.purpose &&
      !r.price &&
      !r.qty &&
      !r.link &&
      !r.supplier &&
      !r.article &&
      !r.note
    )
      continue;
    filledIndex++;
    const priceCheck = parseDataDraftAmount(r.price);
    if (!priceCheck.ok) {
      if (typeof showToast === 'function') {
        showToast(
          'Строка ' +
            filledIndex +
            ': ' +
            (priceCheck.error === 'negative'
              ? 'цена не может быть отрицательной'
              : 'цена должна быть числом'),
          'error',
        );
      }
      return;
    }
    const qtyCheck = parseDataDraftAmount(r.qty);
    if (!qtyCheck.ok) {
      if (typeof showToast === 'function') {
        showToast(
          'Строка ' +
            filledIndex +
            ': ' +
            (qtyCheck.error === 'negative'
              ? 'количество не может быть отрицательным'
              : 'количество должно быть числом'),
          'error',
        );
      }
      return;
    }
  }
  if (typeof BX24 === 'undefined' || !BX24 || typeof BX24.callMethod !== 'function') {
    if (typeof showToast === 'function') showToast('Ошибка: Bitrix24 недоступен', 'error');
    return;
  }
  const fields = buildDataDraftFields({
    amountProductRaw: amountProductRaw,
    amountDeliveryRaw: amountDeliveryRaw,
    rows: rows,
  });
  const draftBtn = document.getElementById('data-btn-save-draft');
  if (draftBtn) draftBtn.disabled = true;
  const restoreDraftBtn = function () {
    if (draftBtn) draftBtn.disabled = false;
  };
  if (typeof logAction === 'function') logAction('Сохранение прогресса расчёта...', 'info');
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
    function (res) {
      restoreDraftBtn();
      if (res && typeof res.error === 'function' && res.error()) {
        const errMsg =
          typeof getApiErrorMessage === 'function' ? getApiErrorMessage(res) : 'ошибка сохранения';
        if (typeof logAction === 'function')
          logAction('Ошибка сохранения прогресса: ' + errMsg, 'error');
        if (typeof showToast === 'function') showToast('Ошибка: ' + errMsg, 'error');
        return;
      }
      // Локально обновляем только суммы: stageId не трогаем, стадия остаётся текущей.
      if (typeof items !== 'undefined' && Array.isArray(items)) {
        const item = items.find(function (i) {
          return String(i.id) === String(id);
        });
        if (item) {
          item[actualFields.amountProduct] = productCheck.value || 0;
          if (deliveryCheck.value !== null) item[actualFields.amountDelivery] = deliveryCheck.value;
        }
      }
      if (typeof logAction === 'function') logAction('Прогресс расчёта сохранён', 'success');
      try {
        if (typeof document.querySelectorAll === 'function') {
          const capNodes = document.querySelectorAll('#data-detail-tbody [data-capture-id]');
          const capIds = Array.prototype.map
            .call(capNodes || [], function (node) {
              return node && node.dataset && node.dataset.captureId
                ? String(node.dataset.captureId).trim()
                : '';
            })
            .filter(Boolean);
          if (capIds.length && typeof window.clearCaptureIds === 'function') {
            window.clearCaptureIds(capIds);
          }
        }
      } catch (eCap) {}
      if (typeof showToast === 'function')
        showToast('Прогресс сохранён без отправки на согласование');
      if (typeof closeModal === 'function') closeModal('modal-data');
      if (typeof invalidateSuggestions === 'function') invalidateSuggestions();
      if (typeof loadAllData === 'function') loadAllData();
    },
  );
}

function focusDataAmountProduct() {
  const el = document.getElementById('data-amount-product');
  if (el && typeof el.focus === 'function') el.focus();
}

window.openDataModal = openDataModal;
window.focusDataAmountProduct = focusDataAmountProduct;
window.saveDataDraft = saveDataDraft;
window.buildDataDraftFields = buildDataDraftFields;
window.collectDataModalRows = collectDataModalRows;
window.parseDataDraftAmount = parseDataDraftAmount;
