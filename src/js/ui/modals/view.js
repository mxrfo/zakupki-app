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

  let posRows = '';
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
    const calc =
      rowQty > 0 || rowPrice > 0
        ? `${escapeHtml(String(qtys[i] || '0'))} шт. × ${rowPrice.toFixed(2)} ₽`
        : '';
    const metaBits = [
      calc ? `<span>${calc}</span>` : '',
      safePurpose ? `<span>${safePurpose}</span>` : '',
      safeSupplier ? `<span>${safeSupplier}</span>` : '',
      safeArticle ? `<span>арт. ${safeArticle}</span>` : '',
      safeNote ? `<span>${safeNote}</span>` : '',
      safeLink
        ? `<a class="pm-pos__link" href="${safeLink}" target="_blank" rel="noopener noreferrer">ссылка ↗</a>`
        : '',
    ]
      .filter(Boolean)
      .join('');
    posRows += `<div class="pm-pos">
      <div class="pm-pos__main">
        <span class="pm-pos__name">${safeName || 'Без наименования'}</span>
        ${rowTotal > 0 ? `<span class="pm-pos__sum">${rowTotal.toFixed(2)} ₽</span>` : ''}
      </div>
      ${metaBits ? `<div class="pm-pos__meta">${metaBits}</div>` : ''}
    </div>`;
  }

  let html = `<div class="purchase-modal__content">
${isPostponed ? `<div class="purchase-modal__postponed">Отложено до: ${safePostponeDateStr}</div>` : ''}
<section class="pm-summary" aria-label="Ключевые показатели закупки">
  <div class="pm-summary__cell">
    <span class="pm-summary__label">Крайний срок</span>
    <strong class="pm-summary__deadline${isOverdue ? ' is-overdue' : ''}">${deadlineDisplay}</strong>
    ${isOverdue ? '<em class="pm-badge pm-badge--danger">Истёк</em>' : ''}
  </div>
  <div class="pm-summary__cell pm-summary__cell--right">
    <span class="pm-summary__label">Сумма закупки</span>
    <strong class="pm-summary__total">${escapeHtml(formatMoney(totalAmount))}</strong>
    <span class="pm-summary__sub"><span>Товары ${escapeHtml(formatMoney(productAmount))}</span><span>Доставка ${escapeHtml(formatMoney(deliveryAmount))}</span></span>
  </div>
</section>

<section class="pm-buy" aria-label="Что нужно закупить и детализация">
  <div class="pm-buy__head">
    <h3 class="pm-buy__title">Что нужно закупить</h3>
  </div>
  <p class="pm-buy__desc">${escapeHtml(shortDesc || '—')}</p>
  <p class="pm-buy__sub">${escapeHtml(sectionValue)} · ${escapeHtml(directionValue)}</p>
  <div class="pm-buy__details">
    <div class="pm-buy__details-head">
      <span>Детализация · ${positionCount} поз.</span>
      <span class="pm-buy__details-actions">
        ${canEditCalc ? `<button class="purchase-modal__details-btn purchase-modal__details-btn--primary" type="button" onclick="openDataModal(${parseInt(item.id, 10)})">Редактировать расчёт</button><span class="purchase-modal__section-actions-divider" aria-hidden="true"></span>` : ''}
        <button class="purchase-modal__details-btn" type="button" data-details-collapse aria-expanded="true">Свернуть</button>
      </span>
    </div>
    <div class="pm-pos-list" data-details-body>
      ${hasDetails ? posRows : `<p class="purchase-modal__empty">Детализация позиций не заполнена менеджером.</p>`}
    </div>
  </div>
</section>

<section class="pm-secondary" aria-label="Дополнительные сведения">
  <dl class="pm-secondary__grid">
    <div class="pm-secondary__item"><dt>Дата создания</dt><dd>${createdDate}</dd></div>
    <div class="pm-secondary__item"><dt>Заказчик</dt><dd>${escapeHtml(creatorName)}${creatorDept && creatorDept !== '—' ? `<small>${escapeHtml(creatorDept)}</small>` : ''}</dd></div>
    <div class="pm-secondary__item"><dt>Менеджер</dt><dd>${escapeHtml(managerName)}</dd></div>
    <div class="pm-secondary__item"><dt>Согласующий</dt><dd>${escapeHtml(approverName)}</dd></div>
  </dl>
  ${econComment ? `<div class="pm-secondary__note"><b>Комментарий · ${commentAuthorName}</b><p>${econComment}</p></div>` : ''}
  ${hist ? `<div class="pm-secondary__note"><b>История делегирований</b><p>${escapeHtml(hist)}</p></div>` : ''}
  ${
    stageMatrix
      ? `<details class="pm-secondary__stages"><summary>Стадии воронки · ${stageInfo ? stageInfo.code : ''}</summary><div class="pm-matrix__grid">${stageMatrix}</div></details>`
      : ''
  }
</section>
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
  const viewOverlay = document.getElementById('modal-view');
  if (typeof openModal === 'function') {
    const alreadyOpen = viewOverlay && viewOverlay.style.display === 'flex';
    openModal('modal-view', alreadyOpen ? viewOverlay._opener : document.activeElement);
  } else if (viewOverlay) {
    viewOverlay.style.display = 'flex';
  }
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
  const meta =
    typeof getNovaStageMeta === 'function'
      ? getNovaStageMeta(item)
      : { color: '#B0B2B5', text: '#141414' };
  const icon = (name) => (window.NovaIcons ? window.NovaIcons.icon(name, 14) : '');
  const approveBtn = scope.querySelector(
    '.purchase-card__action--approve, .table-action-icon--approve',
  );
  const questionBtn = scope.querySelector(
    '.purchase-card__action--question, .table-action-icon--question',
  );
  const rejectBtn = scope.querySelector(
    '.purchase-card__action--reject, .table-action-icon--reject',
  );
  const buttons = [];
  if (approveBtn) {
    buttons.push(
      `<button class="drawer-action drawer-action--approve" type="button" onclick="viewRunCardAction('approve', ${item.id})">${icon('check')}<span>Согласовать</span></button>`,
    );
  }
  if (questionBtn) {
    buttons.push(
      `<button class="drawer-action drawer-action--rework" type="button" style="--stage-color:${meta.color};--stage-text:${meta.text}" onclick="viewRunCardAction('question', ${item.id})">${icon('rotate-ccw')}<span>Доработка</span></button>`,
    );
  }
  if (rejectBtn) {
    buttons.push(
      `<button class="drawer-action drawer-action--reject" type="button" onclick="viewRunCardAction('reject', ${item.id})">${icon('x')}<span>Отказ</span></button>`,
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
  if (kind === 'approve') {
    target = scope.querySelector('.purchase-card__action--approve, .table-action-icon--approve');
  } else if (kind === 'question') {
    target = scope.querySelector('.purchase-card__action--question, .table-action-icon--question');
  } else if (kind === 'reject') {
    target = scope.querySelector('.purchase-card__action--reject, .table-action-icon--reject');
  } else if (kind === 'edit') {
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
