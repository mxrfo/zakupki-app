// js/ui/modals/view.js — Модалка просмотра закупки

function openViewModal(id) {
  const item = items.find((i) => String(i.id) === String(id));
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
  const pluralRu = (n, one, few, many) => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  };
  const positionsLabel = `${positionCount} ${pluralRu(positionCount, 'позиция', 'позиции', 'позиций')}`;
  const combinedDirParts = combinedDirText.split(/\s*\/\s*/, 2);
  const sectionValue =
    sectionName && sectionName !== '—' ? sectionName : combinedDirParts[0] || '—';
  const directionValue =
    directionName && directionName !== '—' ? directionName : combinedDirParts[1] || '—';
  const stageInfo = typeof getNovaStageMeta === 'function' ? getNovaStageMeta(item) : null;
  const stageCodeNum = stageInfo ? parseInt(stageInfo.code.replace('ST-', ''), 10) || 1 : 1;
  const stageBlock = `<div class="purchase-modal__stage-block">
    <div class="purchase-modal__stage-head">
      <span class="purchase-modal__stage-swatch" style="background:${stageInfo ? stageInfo.color : '#B0B2B5'}"></span>
      <span class="purchase-modal__stage-code">${stageInfo ? stageInfo.code : 'ST-01'}</span>
      <span class="purchase-modal__stage-name">${stageInfo ? escapeHtml(stageInfo.label) : ''}</span>
    </div>
    <div class="purchase-modal__progress" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8]
      .map((n) => `<span class="${n <= stageCodeNum ? 'is-filled' : ''}"></span>`)
      .join('')}</div>
  </div>`;

  const deadlineRaw = item[actualFields.deadlineZakup];
  const isOverdue = !!deadlineRaw && new Date(deadlineRaw).getTime() < Date.now();
  const stageNameLower = String((spStages[item.stageId] && spStages[item.stageId].name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const canEditCalc = /сбор данных|согласование|корректировк/.test(stageNameLower);
  const histField = actualFields.delegateHistory;
  const hist = histField && item[histField] ? String(item[histField]) : '';
  const approverRaw = item[actualFields.approver];
  const approverIds = Array.isArray(approverRaw) ? approverRaw : approverRaw ? [approverRaw] : [];
  const approverName =
    approverIds
      .map((a) => userNames[a] || a)
      .filter(Boolean)
      .join(', ') || '—';
  const canDelegate =
    typeof window.isDeptHeadForItem === 'function' && window.isDeptHeadForItem(item);

  const stageMatrix =
    typeof spStagesSorted !== 'undefined' && Array.isArray(spStagesSorted)
      ? spStagesSorted
          .map((s, i) => {
            const m =
              window.NovaData && window.NovaData.metaForStage
                ? window.NovaData.metaForStage(s.id)
                : { code: 'ST-0' + Math.min(9, i + 1), color: '#B0B2B5' };
            const currentIdx = spStagesSorted.findIndex(
              (x) => String(x.id) === String(item.stageId),
            );
            const isCurrent = String(s.id) === String(item.stageId);
            const isPassed = currentIdx >= 0 && i <= currentIdx;
            return `<div class="pm-matrix__cell${isCurrent ? ' is-current' : ''}${isPassed ? ' is-passed' : ''}">
              <span class="pm-matrix__dot" style="background:${m.color}"></span>
              <b>${m.code}</b>
              <em>${escapeHtml(s.name || '')}</em>
            </div>`;
          })
          .join('')
      : '';

  let html = `<div class="purchase-modal__content">
${isPostponed ? `<div class="purchase-modal__postponed">Отложено до: ${safePostponeDateStr}</div>` : ''}
<section class="pm-hero" aria-label="Информация о закупке">
  ${stageBlock}
  <div class="pm-hero__grid">
    <div class="pm-hero__cell">
      <span class="pm-hero__label">Крайний срок</span>
      <strong class="pm-hero__deadline${isOverdue ? ' is-overdue' : ''}">${deadlineDisplay}</strong>
      ${isOverdue ? '<em class="pm-badge pm-badge--danger">Истёк</em>' : ''}
    </div>
    <div class="pm-hero__cell pm-hero__cell--right">
      <span class="pm-hero__label">Итого</span>
      <strong class="pm-hero__total">${escapeHtml(formatMoney(totalAmount))}</strong>
    </div>
  </div>
  <div class="pm-hero__money">
    <span>Товары <b>${escapeHtml(formatMoney(productAmount))}</b></span>
    <span>Доставка <b>${escapeHtml(formatMoney(deliveryAmount))}</b></span>
  </div>
</section>
<section class="pm-block pm-block--strong">
  <h3 class="pm-block__title">Что нужно закупить</h3>
  <p class="pm-block__desc">${escapeHtml(shortDesc || '—')}</p>
  <p class="pm-block__sub">${escapeHtml(sectionValue)} · ${escapeHtml(directionValue)}</p>
</section>
${
  econComment
    ? `<section class="pm-comment"><span class="pm-comment__author">Комментарий · ${commentAuthorName}</span><p>${econComment}</p></section>`
    : ''
}
<section class="pm-meta" aria-label="Реквизиты закупки">
  <div class="pm-meta__item"><span>Дата создания</span><strong>${createdDate}</strong></div>
  <div class="pm-meta__item"><span>Крайний срок</span><strong>${deadlineDisplay}</strong></div>
  <div class="pm-meta__item"><span>Заказчик</span><strong>${escapeHtml(creatorName)}${creatorDept && creatorDept !== '—' ? `<small>${escapeHtml(creatorDept)}</small>` : ''}</strong></div>
  <div class="pm-meta__item"><span>Менеджер</span><strong>${escapeHtml(managerName)}</strong></div>
  <div class="pm-meta__item"><span>Раздел</span><strong>${escapeHtml(sectionValue)}</strong></div>
  <div class="pm-meta__item"><span>Направление</span><strong>${escapeHtml(directionValue)}</strong></div>
</section>`;

  if (hasDetails) {
    let tableRows = '';
    let cardsHtml = '';
    const field = (label, value) =>
      `<div class="purchase-modal__detail-field"><dt>${label}</dt><dd>${value || '—'}</dd></div>`;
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
      const linkCell = safeLink
        ? `<a class="purchase-modal__link" href="${safeLink}" target="_blank" rel="noopener noreferrer">Открыть</a>`
        : '';
      tableRows += `<tr>
        <td class="purchase-modal__name-cell"><strong>${safeName || '—'}</strong></td>
        <td class="pm-num">${rowPrice > 0 ? rowPrice.toFixed(2) : '—'}</td>
        <td class="pm-num">${escapeHtml(String(qtys[i] || '—'))}</td>
        <td class="pm-num">${rowTotal > 0 ? rowTotal.toFixed(2) : '—'}</td>
        <td>${linkCell}</td>
      </tr>`;
      const mainFields = [
        field('Цель', safePurpose),
        field('Цена за 1 шт.', rowPrice > 0 ? rowPrice.toFixed(2) : ''),
        field('Кол-во', escapeHtml(String(qtys[i] || ''))),
        field('Всего', rowTotal > 0 ? rowTotal.toFixed(2) : ''),
      ].join('');
      const extraFields = [
        field('Поставщик', safeSupplier),
        field('Артикул', safeArticle),
        field('Примечание', safeNote),
        field('Ссылка', linkCell),
      ].join('');
      cardsHtml += `<article class="purchase-modal__detail-card">
        <h4 class="purchase-modal__detail-card-title">${safeName || 'Без наименования'}</h4>
        <dl class="purchase-modal__detail-fields">${mainFields}</dl>
        <dl class="purchase-modal__detail-fields purchase-modal__detail-fields--extra">${extraFields}</dl>
      </article>`;
    }
    html += `<section class="purchase-modal__section">
  <div class="purchase-modal__section-heading">
    <h3>Детализация · ${positionCount} поз.</h3>
    <div class="purchase-modal__section-actions">
      ${canEditCalc ? `<button class="purchase-modal__details-btn purchase-modal__details-btn--primary" type="button" onclick="openDataModal(${parseInt(item.id, 10)})">Редактировать расчёт</button><span class="purchase-modal__section-actions-divider" aria-hidden="true"></span>` : ''}
      <button class="purchase-modal__details-btn" type="button" data-details-collapse aria-expanded="true">Свернуть</button>
      <span class="purchase-modal__section-actions-divider" aria-hidden="true"></span>
      <button class="purchase-modal__details-btn purchase-modal__details-btn--primary" type="button" data-details-toggle aria-pressed="false">Показать доп. колонки</button>
    </div>
  </div>
  <div class="purchase-modal__details" data-details-body>
    <div class="purchase-modal__table-wrap" data-details-table>
      <table class="purchase-modal__table">
        <thead><tr>
          <th>Наименование</th>
          <th class="pm-num">Цена за 1 шт.<sub>без доставки</sub></th>
          <th class="pm-num">Кол-во</th>
          <th class="pm-num">Всего</th>
          <th>Ссылка</th>
        </tr></thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
    <div class="purchase-modal__detail-cards" data-details-cards hidden>${cardsHtml}</div>
  </div>
</section>`;
  } else {
    html += `<section class="purchase-modal__section"><h3>Детализация</h3><p class="purchase-modal__empty">Детализация позиций не заполнена менеджером.</p></section>`;
  }

  const fileInfo = getFileInfo(item, actualFields.fileInvoice);
  document.getElementById('view-totals').innerHTML = '';
  if (fileInfo && fileInfo.url && isSafeHttpUrl(fileInfo.url) && canSeeInvoice) {
    document.getElementById('view-files').innerHTML =
      `<a class="purchase-modal__file-chip" href="${escapeHtml(fileInfo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(fileInfo.name)}</a>`;
  } else {
    document.getElementById('view-files').innerHTML = '';
  }

  html += `<section class="pm-people">
    <div class="pm-people__head">
      <h3>Участники процесса</h3>
      ${canDelegate ? `<button class="btn btn-sm" type="button" onclick="openDelegateModal(${parseInt(item.id, 10)})">Делег.</button>` : ''}
    </div>
    <div class="pm-people__grid">
      <div><span>Заказчик</span><strong>${escapeHtml(creatorName)}</strong>${creatorDept && creatorDept !== '—' ? `<small>${escapeHtml(creatorDept)}</small>` : ''}</div>
      <div><span>Менеджер</span><strong>${escapeHtml(managerName)}</strong></div>
      <div><span>Согласующий</span><strong>${escapeHtml(approverName)}</strong></div>
    </div>
    ${hist ? `<div class="pm-history"><span>История делегирований</span><p>${escapeHtml(hist)}</p></div>` : ''}
  </section>
  ${
    stageMatrix
      ? `<section class="pm-matrix"><h3>Матрица стадий</h3><div class="pm-matrix__grid">${stageMatrix}</div></section>`
      : ''
  }
</div>`;
  document.getElementById('view-body').innerHTML = html;

  const detailsBody = document.querySelector('#view-body [data-details-body]');
  const detailsToggle = document.querySelector('#view-body [data-details-toggle]');
  const detailsCollapse = document.querySelector('#view-body [data-details-collapse]');
  const detailsTable = document.querySelector('#view-body [data-details-table]');
  const detailsCards = document.querySelector('#view-body [data-details-cards]');
  if (detailsToggle && detailsTable && detailsCards) {
    detailsToggle.addEventListener('click', () => {
      const showCards = detailsToggle.getAttribute('aria-pressed') !== 'true';
      detailsToggle.setAttribute('aria-pressed', String(showCards));
      detailsToggle.textContent = showCards ? 'Скрыть доп. колонки' : 'Показать доп. колонки';
      detailsTable.hidden = showCards;
      detailsCards.hidden = !showCards;
      if (detailsBody && detailsBody.hidden) {
        detailsBody.hidden = false;
        if (detailsCollapse) {
          detailsCollapse.textContent = 'Свернуть';
          detailsCollapse.setAttribute('aria-expanded', 'true');
        }
      }
    });
  }
  if (detailsCollapse && detailsBody) {
    detailsCollapse.addEventListener('click', () => {
      const collapsed = !detailsBody.hidden;
      detailsBody.hidden = collapsed;
      detailsCollapse.textContent = collapsed ? 'Развернуть' : 'Свернуть';
      detailsCollapse.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  const stage = spStages[item.stageId];
  const stageName = (stage && cleanText(stage.name)) || 'Неизвестный статус';
  // Цвет акцента модалки берём из той же палитры статусов, что и у карточек,
  // чтобы один и тот же этап выглядел одинаково везде (CRM-цвет стадии
  // может не совпадать с дизайн-палитрой).
  const stageKey = String(stageName).toLowerCase().replace(/ё/g, 'е');
  const statusAccents = {
    created: 'var(--st-created)',
    approval: 'var(--st-approval)',
    'invoice-in': 'var(--st-invoice-in)',
    'invoice-proc': 'var(--st-invoice-proc)',
    collect: 'var(--st-collect)',
    correction: 'var(--st-correction)',
    delivery: 'var(--st-delivery)',
    done: 'var(--st-done)',
    cancelled: 'var(--st-cancelled)',
  };
  const statusKey =
    typeof getPurchaseCardStatus === 'function' ? getPurchaseCardStatus(stageKey) : 'other';
  const stageColor =
    statusAccents[statusKey] ||
    (stage && /^#[0-9a-f]{6}$/i.test(String(stage.color || '')) ? String(stage.color) : '#E3EEFF');
  document.getElementById('view-title').textContent = headerTitle;
  document.getElementById('view-status').textContent = stageName;
  document
    .getElementById('view-modal-content')
    .style.setProperty('--purchase-modal-accent', stageColor);
  updateViewNav(item);
  renderViewActions(item);
  document.getElementById('modal-view').style.display = 'flex';
}

function renderViewActions(item) {
  const box = document.getElementById('view-actions');
  if (!box) return;
  let scope = document.querySelector(
    `#app-container .carousel__item[data-id="${item.id}"] .purchase-card`,
  );
  if (!scope) scope = document.querySelector(`#app-container tr[data-id="${item.id}"]`);
  if (!scope) {
    box.innerHTML = '';
    return;
  }
  const buttons = [];
  const actions = Array.from(
    scope.querySelectorAll(
      '.purchase-card__actions button, .purchase-card__actions a, .purchase-card__action, .table-action-group button, .table-action-group a',
    ),
  ).filter((b) => !b.disabled && !b.classList.contains('purchase-card__details-btn'));
  const main = actions.find((b) => !b.classList.contains('delete'));
  let mainLabel = '';
  if (main) {
    mainLabel =
      (main.textContent || '').trim() ||
      main.getAttribute('title') ||
      main.getAttribute('aria-label') ||
      'Действие';
    buttons.push(
      `<button class="purchase-modal__action-btn purchase-modal__action-btn--primary" type="button" onclick="viewRunCardAction('main', ${item.id})">${escapeHtml(mainLabel)}</button>`,
    );
  }
  if (
    mainLabel !== 'Редактировать' &&
    (scope.querySelector('.action-icon-btn[title="Редактировать"]') ||
      scope.querySelector('.table-action-icon--edit'))
  ) {
    buttons.push(
      `<button class="purchase-modal__action-btn" type="button" onclick="viewRunCardAction('edit', ${item.id})">Редактировать</button>`,
    );
  }
  if (scope.querySelector('.action-icon-btn.delete')) {
    buttons.push(
      `<button class="purchase-modal__action-btn purchase-modal__action-btn--danger" type="button" onclick="viewRunCardAction('delete', ${item.id})">Удалить</button>`,
    );
  }
  box.innerHTML = buttons.join('');
}

function viewRunCardAction(kind, id) {
  let scope = document.querySelector(
    `#app-container .carousel__item[data-id="${id}"] .purchase-card`,
  );
  if (!scope) scope = document.querySelector(`#app-container tr[data-id="${id}"]`);
  if (!scope) return;
  let target = null;
  if (kind === 'edit') {
    target =
      scope.querySelector('.action-icon-btn[title="Редактировать"]') ||
      scope.querySelector('.table-action-icon--edit');
  } else if (kind === 'delete') {
    target = scope.querySelector('.action-icon-btn.delete');
  } else {
    target = Array.from(
      scope.querySelectorAll(
        '.purchase-card__actions button, .purchase-card__actions a, .purchase-card__action, .table-action-group button, .table-action-group a',
      ),
    )
      .filter((b) => !b.disabled && !b.classList.contains('purchase-card__details-btn'))
      .find((b) => !b.classList.contains('delete'));
  }
  if (!target) return;
  closeModal('modal-view');
  target.click();
}

function updateViewNav(item) {
  const slides = Array.from(document.querySelectorAll('#app-container .carousel__item'));
  const idx = slides.findIndex((s) => String(s.dataset.id) === String(item.id));
  const prev = document.getElementById('view-nav-prev');
  const next = document.getElementById('view-nav-next');
  if (prev) prev.disabled = idx <= 0;
  if (next) next.disabled = idx < 0 || idx >= slides.length - 1;
}

function viewShiftPurchase(dir) {
  const slides = Array.from(document.querySelectorAll('#app-container .carousel__item'));
  if (!slides.length) return;
  const idx = slides.findIndex((s) => String(s.dataset.id) === String(activePurchaseId));
  const target = Math.max(0, Math.min(slides.length - 1, idx + dir));
  if (target === idx) return;
  const dots = document.querySelectorAll('#app-container .carousel-dot');
  if (dots[target]) dots[target].click();
  openViewModal(Number(slides[target].dataset.id));
}

window.openViewModal = openViewModal;
window.viewShiftPurchase = viewShiftPurchase;
window.viewRunCardAction = viewRunCardAction;
