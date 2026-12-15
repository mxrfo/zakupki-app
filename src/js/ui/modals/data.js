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
  const names = item[actualFields.detailName] || [];
  const purposes = item[actualFields.detailPurpose] || [];
  const prices = item[actualFields.detailPrice] || [];
  const qtys = item[actualFields.detailQty] || [];
  const links = item[actualFields.detailLink] || [];
  const suppliers = item[actualFields.detailSupplier] || [];
  const arrN = Array.isArray(names) ? names : names ? [names] : [];
  const arrP = Array.isArray(purposes) ? purposes : purposes ? [purposes] : [];
  const arrPr = Array.isArray(prices) ? prices : prices ? [prices] : [];
  const arrQ = Array.isArray(qtys) ? qtys : qtys ? [qtys] : [];
  const arrL = Array.isArray(links) ? links : links ? [links] : [];
  const arrS = Array.isArray(suppliers) ? suppliers : suppliers ? [suppliers] : [];
  // ✅ FIX: maxLen должен учитывать все массивы, чтобы не потерять данные (например, цену без имени)
  const maxLen = Math.max(
    arrN.length,
    arrP.length,
    arrPr.length,
    arrQ.length,
    arrL.length,
    arrS.length,
    1,
  );
  const hasDetailData = [arrN, arrP, arrPr, arrQ, arrL, arrS].some(function (arr) {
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
    if (
      hasDetailData &&
      !nameRaw &&
      !purposeRaw &&
      !priceRaw &&
      !qtyRaw &&
      !linkRaw &&
      !supplierRaw
    ) {
      continue;
    }
    rowNo++;
    const tr = document.createElement('tr');
    const pres = window.parseDataAmountInput(priceRaw);
    const qres = window.parseDataAmountInput(qtyRaw);
    const totalOk = pres.ok && qres.ok;
    const totalVal = totalOk ? (pres.value || 0) * (qres.value || 0) : null;
    const priceVal = !pres.ok ? priceRaw : pres.ok && pres.value !== null ? String(pres.value) : '';
    const qtyVal = !qres.ok ? qtyRaw : qres.ok && qres.value !== null ? String(qres.value) : '';
    // ✅ FIX: XSS — экранирование всех полей перед вставкой в innerHTML
    tr.innerHTML = window.dataDetailRowHtml({
      index: rowNo,
      name: arrN[i] || '',
      purpose: arrP[i] || '',
      price: priceVal,
      qty: qtyVal,
      total: totalVal !== null && totalVal > 0 ? totalVal : '',
      supplier: arrS[i] || '',
      link: arrL[i] || '',
    });
    // Ссылку в строке рисует собственный link-cell; декоратор ai-parser не нужен.
    tr.dataset.aiDecorated = '1';
    tbody.appendChild(tr);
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
  if (allowApprovalEdit) {
    if (modalTitle) modalTitle.innerText = 'Редактирование данных (согласование)';
    if (submitBtn) {
      submitBtn.innerText = 'Сохранить изменения';
      submitBtn.className = 'btn btn-primary';
    }
  } else if (stName.includes('корректировк')) {
    if (modalTitle) modalTitle.innerText = 'Корректировка данных';
    if (submitBtn) {
      submitBtn.innerText = 'Отправить на согласование';
      submitBtn.className = 'btn btn-primary';
    }
  } else {
    if (modalTitle) modalTitle.innerText = 'Сбор данных и расчёт';
    if (submitBtn) {
      submitBtn.innerText = 'Отправить на согласование';
      submitBtn.className = 'btn btn-primary';
    }
  }
  const modal = document.querySelector('#modal-data .modal');
  if (modal) modal.style.setProperty('--data-stage-color', stage ? stage.color : '#64748b');
  document.getElementById('modal-data').style.display = 'flex';
  setTimeout(function () {
    initResizableTable('data-detail-table');
  }, 50);
}

function focusDataAmountProduct() {
  const el = document.getElementById('data-amount-product');
  if (el && typeof el.focus === 'function') el.focus();
}

window.openDataModal = openDataModal;
window.focusDataAmountProduct = focusDataAmountProduct;
