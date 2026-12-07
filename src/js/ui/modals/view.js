// js/ui/modals/view.js — Модалка просмотра закупки

function openViewModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const shortDesc = getShortDesc(item);
  const c = getCreatorInfo(item);
  const creatorDept = cleanText(c.dept);
  const creatorName = cleanText(c.name);
  const mgrVal = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrVal) ? mgrVal : mgrVal ? [mgrVal] : [];
  const managerName =
    mgrIds
      .map((m) => userNames[m])
      .filter(Boolean)
      .join(', ') || '—';
  const deptName = getDisplayValue(item, actualFields.dept, 'dept');
  const sectionName = getDisplayValue(item, actualFields.section, 'enum');
  const directionName = getDisplayValue(item, actualFields.direction, 'enum');
  const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup]);
  const createdDateValue = new Date(item.createdTime);
  const createdDate = Number.isNaN(createdDateValue.getTime())
    ? '—'
    : createdDateValue.toLocaleDateString('ru-RU');
  const econComment = escapeHtml(cleanText(item[actualFields.comment]));
  const commentAuthorName = escapeHtml(userNames[item.updatedBy] || 'Система');
  const postponeDate = item[actualFields.postponeDate];
  const isPostponed = postponeDate && new Date(postponeDate) > new Date();
  const safePostponeDateStr = isPostponed
    ? escapeHtml(new Date(postponeDate).toLocaleDateString('ru-RU'))
    : '';
  const totalAmount = calculateTotalAmount(item);
  const productAmount = parseAmount(item[actualFields.amountProduct]) || 0;
  const deliveryAmount = parseAmount(item[actualFields.amountDelivery]) || 0;
  const combinedDirText = cleanText(resolveCombinedDir(item) || '');
  const departmentForTitle =
    (creatorDept && creatorDept !== '—' ? creatorDept : deptName || '—')
      .trim()
      .replace(/^отдел(?:ом)?\s+/i, '')
      .trim() || '—';
  const headerTitle = `Закупка №${item.id} отделом ${departmentForTitle} от ${createdDate}`;
  const canSeeInvoice = !(activeTab === 'all' && currentRole !== 'admin' && currentRole !== 'econ');

  const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);
  const names = asArray(item[actualFields.detailName]);
  const purposes = asArray(item[actualFields.detailPurpose]);
  const prices = asArray(item[actualFields.detailPrice]);
  const qtys = asArray(item[actualFields.detailQty]);
  const links = asArray(item[actualFields.detailLink]);
  const suppliers = asArray(item[actualFields.detailSupplier]);
  const articles = actualFields.detailArticle ? asArray(item[actualFields.detailArticle]) : [];
  const notes = actualFields.detailNote ? asArray(item[actualFields.detailNote]) : [];
  const positionCount = Math.max(
    names.length,
    purposes.length,
    prices.length,
    qtys.length,
    links.length,
    suppliers.length,
    articles.length,
    notes.length,
  );
  const hasDetails = names.some((name) => cleanText(name));
  const combinedDirParts = combinedDirText.split(/\s*\/\s*/, 2);
  const sectionValue =
    sectionName && sectionName !== '—' ? sectionName : combinedDirParts[0] || '—';
  const directionValue =
    directionName && directionName !== '—' ? directionName : combinedDirParts[1] || '—';
  let html = `<div class="purchase-modal__content">
${isPostponed ? `<div class="purchase-modal__postponed">Отложено до: ${safePostponeDateStr}</div>` : ''}
<section class="purchase-modal__metadata" aria-label="Информация о закупке">
  <div class="purchase-modal__surface purchase-modal__surface--ink">
    <div class="purchase-modal__meta-item"><span>Раздел</span><strong>${escapeHtml(sectionValue)}</strong></div>
    <div class="purchase-modal__meta-item"><span>Направление</span><strong>${escapeHtml(directionValue)}</strong></div>
  </div>
  <div class="purchase-modal__surface purchase-modal__surface--light purchase-modal__dates">
    <div class="purchase-modal__meta-item"><span>Дата создания</span><strong>${escapeHtml(createdDate)}</strong></div>
    <div class="purchase-modal__meta-item"><span>Крайний срок</span><strong>${deadlineDisplay}</strong></div>
  </div>
  <div class="purchase-modal__surface purchase-modal__surface--light purchase-modal__people">
    <div class="purchase-modal__meta-item"><span>Заказчик</span><strong>${escapeHtml(creatorName)}${creatorDept && creatorDept !== '—' ? ` <small>(${escapeHtml(creatorDept)})</small>` : ''}</strong></div>
    ${currentRole !== 'manager' ? `<div class="purchase-modal__meta-item"><span>Исполнитель</span><strong>${escapeHtml(deptName || '—')}</strong></div>` : ''}
    ${managerName !== '—' ? `<div class="purchase-modal__meta-item"><span>Менеджер</span><strong>${escapeHtml(managerName)}</strong></div>` : ''}
  </div>
</section>
<section class="purchase-modal__summary">
  <h3>Что нужно закупить (кратко)</h3>
  <p>${escapeHtml(shortDesc || '—')}</p>
</section>`;

  if (hasDetails) {
    html += `<section class="purchase-modal__section">
  <div class="purchase-modal__section-heading">
    <h3>Детализация (${positionCount} позиций)</h3>
    <button class="purchase-modal__extra-toggle" type="button" aria-pressed="false">Показать доп. колонки</button>
  </div>
  <div class="purchase-modal__table-wrap">
    <table class="purchase-modal__table">
      <thead><tr>
        <th>Наименование</th>
        <th>Цель</th>
        <th class="pm-num">Цена за 1 шт.<sub>без доставки</sub></th>
        <th class="pm-num">Кол-во</th>
        <th class="pm-num">Всего</th>
        <th>Ссылка</th>
        <th class="purchase-modal__extra-column">Поставщик</th>
        <th class="purchase-modal__extra-column">Артикул</th>
        <th class="purchase-modal__extra-column">Примечание</th>
      </tr></thead><tbody>`;
    for (let i = 0; i < positionCount; i++) {
      const rowPrice = parseAmount(prices[i]) || 0;
      const rowQty = parseAmount(qtys[i]) || 0;
      const rowTotal = rowPrice * rowQty;
      const safeName = escapeHtml(names[i] || '');
      const safePurpose = escapeHtml(purposes[i] || '');
      const safeSupplier = escapeHtml(suppliers[i] || '');
      const safeArticle = escapeHtml(articles[i] || '');
      const safeNote = escapeHtml(notes[i] || '');
      const rawLink = links[i] || '';
      const safeLink = rawLink && isSafeHttpUrl(rawLink) ? escapeHtml(rawLink) : '';
      const compactDetails = [
        safeSupplier ? `Поставщик: ${safeSupplier}` : '',
        safeArticle ? `Арт: ${safeArticle}` : '',
        safeNote ? `Прим: ${safeNote}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      html += `<tr>
        <td class="purchase-modal__name-cell"><strong>${safeName || '—'}</strong>${compactDetails ? `<span class="purchase-modal__compact-meta">${compactDetails}</span>` : ''}</td>
        <td>${safePurpose}</td>
        <td class="pm-num">${rowPrice > 0 ? rowPrice.toFixed(2) : ''}</td>
        <td class="pm-num">${escapeHtml(String(qtys[i] || ''))}</td>
        <td class="pm-num">${rowTotal > 0 ? rowTotal.toFixed(2) : ''}</td>
        <td>${safeLink ? `<a class="purchase-modal__link" href="${safeLink}" target="_blank" rel="noopener noreferrer">Открыть</a>` : ''}</td>
        <td class="purchase-modal__extra-column">${safeSupplier}</td>
        <td class="purchase-modal__extra-column">${safeArticle}</td>
        <td class="purchase-modal__extra-column">${safeNote}</td>
      </tr>`;
    }
    html += `</tbody></table>
  </div>
</section>`;
  } else {
    html += `<section class="purchase-modal__section"><h3>Детализация</h3><p class="purchase-modal__empty">Детализация не заполнена.</p></section>`;
  }

  const fileInfo = getFileInfo(item, actualFields.fileInvoice);
  document.getElementById('view-totals').innerHTML = `
  <div class="purchase-modal__total-item"><span>Сумма товаров</span><strong>${escapeHtml(formatMoney(productAmount))}</strong></div>
  <div class="purchase-modal__total-item"><span>Сумма доставки</span><strong>${escapeHtml(formatMoney(deliveryAmount))}</strong></div>
  <div class="purchase-modal__total-item purchase-modal__total-item--grand"><span>Итого</span><strong>${escapeHtml(formatMoney(totalAmount))}</strong></div>`;
  if (fileInfo && fileInfo.url && isSafeHttpUrl(fileInfo.url) && canSeeInvoice) {
    document.getElementById('view-files').innerHTML =
      `<a class="purchase-modal__file-chip" href="${escapeHtml(fileInfo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(fileInfo.name)}</a>`;
  } else {
    document.getElementById('view-files').innerHTML = '';
  }
  html += `</div>`;
  if (econComment) {
    html += `<div class="purchase-modal__note"><b>Комментарий (${commentAuthorName}):</b> ${econComment}</div>`;
  }
  const histField = actualFields.delegateHistory;
  const hist = histField && item[histField] ? String(item[histField]) : '';
  if (hist) {
    html += `<div class="purchase-modal__note"><b>История делегирований:</b><div>${escapeHtml(hist)}</div></div>`;
  }
  document.getElementById('view-body').innerHTML = html;

  const toggleButton = document.querySelector('#view-body .purchase-modal__extra-toggle');
  const tableWrap = document.querySelector('#view-body .purchase-modal__table-wrap');
  if (toggleButton && tableWrap) {
    toggleButton.addEventListener('click', () => {
      const expanded = toggleButton.getAttribute('aria-pressed') !== 'true';
      tableWrap.classList.toggle('is-extra', expanded);
      toggleButton.setAttribute('aria-pressed', String(expanded));
      toggleButton.textContent = expanded ? 'Скрыть доп. колонки' : 'Показать доп. колонки';
      if (expanded) tableWrap.scrollLeft = 0;
    });
  }

  const stage = spStages[item.stageId];
  const stageName = (stage && cleanText(stage.name)) || 'Неизвестный статус';
  const stageColor =
    stage && /^#[0-9a-f]{6}$/i.test(String(stage.color || '')) ? String(stage.color) : '#E3EEFF';
  document.getElementById('view-title').textContent = headerTitle;
  document.getElementById('view-status').textContent = stageName;
  document
    .getElementById('view-modal-content')
    .style.setProperty('--purchase-modal-accent', stageColor);
  document.getElementById('modal-view').style.display = 'flex';
}

window.openViewModal = openViewModal;
