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
      .join(', ') || 'Не назначен';
  const deptName = getDisplayValue(item, actualFields.dept, 'dept');
  const sectionName = getDisplayValue(item, actualFields.section, 'enum');
  const directionName = getDisplayValue(item, actualFields.direction, 'enum');
  const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup], false);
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
  const headerTitle =
    departmentForTitle && departmentForTitle !== '—'
      ? `Закупка №${item.id} · ${departmentForTitle}`
      : `Закупка №${item.id}`;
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

  const stageNameLower = String((spStages[item.stageId] && spStages[item.stageId].name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const isTerminal =
    typeof isTerminalStage === 'function' ? isTerminalStage(stageNameLower) : false;
  const deadlineRaw = item[actualFields.deadlineZakup];
  let deadlineDaysLeft = null;
  if (deadlineRaw && !isTerminal) {
    const rawDate = String(deadlineRaw);
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
    const parsedDue = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(deadlineRaw);
    if (!Number.isNaN(parsedDue.getTime())) {
      const now = new Date();
      const dueDay = Date.UTC(parsedDue.getFullYear(), parsedDue.getMonth(), parsedDue.getDate());
      const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      deadlineDaysLeft = Math.round((dueDay - today) / 86400000);
    }
  }
  const isOverdue = deadlineDaysLeft !== null && deadlineDaysLeft < 0;
  const isSoon = deadlineDaysLeft !== null && deadlineDaysLeft >= 0 && deadlineDaysLeft <= 3;
  const deadlineBadge = isOverdue
    ? '<em class="pm-badge pm-badge--danger">Просрочено</em>'
    : isSoon
      ? `<em class="pm-badge pm-badge--soon">${deadlineDaysLeft === 0 ? 'Сегодня' : deadlineDaysLeft === 1 ? 'Завтра' : `Осталось ${deadlineDaysLeft} дн.`}</em>`
      : '';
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
        ? `${escapeHtml(String(qtys[i] || '0'))} шт. × ${escapeHtml(formatMoney(rowPrice))}`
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
        ${rowTotal > 0 ? `<span class="pm-pos__sum">${escapeHtml(formatMoney(rowTotal))}</span>` : ''}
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
    ${deadlineBadge}
  </div>
  <div class="pm-summary__cell pm-summary__cell--right">
    <span class="pm-summary__label">Сумма закупки</span>
    <strong class="pm-summary__total">${escapeHtml(formatMoney(totalAmount))}</strong>
    <span class="pm-summary__sub"><span>Товары ${escapeHtml(formatMoney(productAmount))}</span><span>Доставка ${escapeHtml(formatMoney(deliveryAmount))}</span></span>
  </div>
</section>

${
  econComment
    ? `<section class="pm-comment" aria-label="Комментарий">
  <div class="pm-comment__head"><span>Комментарий</span><span>${commentAuthorName}</span></div>
  <p class="pm-comment__text">${econComment}</p>
</section>`
    : ''
}

<section class="pm-buy" aria-label="Что нужно закупить и детализация">
  <div class="pm-buy__head">
    <h3 class="pm-buy__title">Что нужно закупить</h3>
  </div>
  <p class="pm-buy__desc">${escapeHtml(shortDesc || '—')}</p>
  <div class="pm-buy__taxonomy" aria-label="Раздел и направление">
    <div class="pm-buy__tax-item">
      <span class="pm-buy__tax-label">Раздел</span>
      <strong class="pm-buy__tax-value">${escapeHtml(sectionValue)}</strong>
    </div>
    <div class="pm-buy__tax-item">
      <span class="pm-buy__tax-label">Направление</span>
      <strong class="pm-buy__tax-value">${escapeHtml(directionValue)}</strong>
    </div>
  </div>
  <div class="pm-buy__details">
    <div class="pm-buy__details-head">
      <span>Детализация · ${positionCount} поз.</span>
      <span class="pm-buy__details-actions">
        ${canEditCalc ? `<button class="purchase-modal__details-btn purchase-modal__details-btn--primary" type="button" onclick="openDataModal(${parseInt(item.id, 10)})">Редактировать расчёт</button><span class="purchase-modal__section-actions-divider" aria-hidden="true"></span>` : ''}
        <button class="purchase-modal__details-btn" type="button" data-details-collapse aria-expanded="true">Свернуть</button>
      </span>
    </div>
    <div class="pm-pos-collapse" data-details-collapse-wrap>
      <div class="pm-pos-list" data-details-body>
        ${hasDetails ? posRows : `<p class="purchase-modal__empty">Детализация позиций не заполнена менеджером.</p>`}
      </div>
    </div>
  </div>
</section>

<section class="pm-participants" aria-label="Заказчик и менеджер">
  <div class="pm-participants__item">
    <span class="pm-participants__label">Заказчик</span>
    <strong class="pm-participants__name">${escapeHtml(creatorName)}</strong>
    ${creatorDept && creatorDept !== '—' ? `<small class="pm-participants__sub">${escapeHtml(creatorDept)}</small>` : ''}
  </div>
  <div class="pm-participants__item">
    <span class="pm-participants__label">Менеджер</span>
    <strong class="pm-participants__name">${escapeHtml(managerName)}</strong>
  </div>
</section>

<section class="pm-secondary" aria-label="Дополнительные сведения">
  <dl class="pm-secondary__grid">
    <div class="pm-secondary__item"><dt>Дата создания</dt><dd>${createdDate}</dd></div>
    <div class="pm-secondary__item"><dt>Согласующий</dt><dd>${escapeHtml(approverName)}</dd></div>
  </dl>
  ${hist ? `<div class="pm-secondary__note"><b>История делегирований</b><p>${escapeHtml(hist)}</p></div>` : ''}
  ${
    stageMatrix
      ? `<details class="pm-secondary__stages"><summary>Стадии воронки · ${stageInfo ? stageInfo.code : ''}</summary><div class="pm-matrix__grid">${stageMatrix}</div></details>`
      : ''
  }
</section>
</div>`;
  document.getElementById('view-body').innerHTML = html;

  const detailsCollapseWrap = document.querySelector('#view-body [data-details-collapse-wrap]');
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
      if (detailsCollapseWrap && detailsCollapseWrap.classList.contains('is-collapsed')) {
        detailsCollapseWrap.classList.remove('is-collapsed');
        if (detailsCollapse) {
          detailsCollapse.textContent = 'Свернуть';
          detailsCollapse.setAttribute('aria-expanded', 'true');
        }
      }
    });
  }
  if (detailsCollapse && detailsBody) {
    detailsCollapse.addEventListener('click', () => {
      const targetWrap = detailsCollapseWrap || detailsBody;
      const collapsed = detailsCollapseWrap
        ? !detailsCollapseWrap.classList.contains('is-collapsed')
        : !detailsBody.hidden;
      if (detailsCollapseWrap) {
        detailsCollapseWrap.classList.toggle('is-collapsed', collapsed);
        detailsBody.setAttribute('aria-hidden', String(collapsed));
      } else {
        targetWrap.hidden = collapsed;
      }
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
  const progressCount =
    window.NovaData && typeof window.NovaData.getStageProgress === 'function'
      ? window.NovaData.getStageProgress(item)
      : Math.max(1, Math.min(8, stageCodeNum));
  const isCancelledStage = /отмен|провал/.test(stageKey);
  const progressEl = document.getElementById('view-stage-progress');
  if (progressEl) {
    progressEl.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8]
      .map(
        (n) =>
          `<span class="${!isCancelledStage && n <= progressCount ? 'is-filled' : ''}${isCancelledStage ? ' is-cancelled' : ''}"></span>`,
      )
      .join('');
  }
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
  let isTableScope = false;
  if (!scope) {
    scope = document.querySelector(`#app-container tr[data-id="${item.id}"]`);
    isTableScope = !!scope;
  }
  const meta =
    typeof getNovaStageMeta === 'function'
      ? getNovaStageMeta(item)
      : { color: '#B0B2B5', text: '#141414' };
  const icon = (name) => (window.NovaIcons ? window.NovaIcons.icon(name, 14) : '');
  const targets = [];
  const buttons = [];
  let hasInvoiceAction = false;

  const sourceEls = scope
    ? Array.from(
        scope.querySelectorAll(
          isTableScope
            ? '.row-actions > button, .row-actions > a'
            : '.purchase-card__actions-main button, .purchase-card__actions-main a',
        ),
      ).filter((el) => !el.disabled && !el.classList.contains('purchase-card__details-btn'))
    : [];

  sourceEls.forEach((el) => {
    const rawLabel = (
      el.textContent ||
      el.getAttribute('title') ||
      el.getAttribute('aria-label') ||
      ''
    ).trim();
    if (!rawLabel) return;
    const lower = rawLabel.toLowerCase();
    let tone = 'info';
    let iconName = 'arrow-right';
    let displayLabel = rawLabel;

    if (
      el.classList.contains('purchase-card__action--download') ||
      el.classList.contains('table-action-icon--download') ||
      el.tagName === 'A' ||
      /скачат|счет|счёт/.test(lower)
    ) {
      tone = 'download';
      iconName = 'download';
      hasInvoiceAction = true;
    } else if (
      el.classList.contains('purchase-card__action--question') ||
      el.classList.contains('table-action-icon--question') ||
      el.classList.contains('purchase-card__btn--rework') ||
      /доработ|исправ/.test(lower)
    ) {
      tone = 'rework';
      iconName = 'rotate-ccw';
      if (/на доработ/.test(lower)) displayLabel = 'Доработка';
    } else if (
      el.classList.contains('purchase-card__action--reject') ||
      el.classList.contains('table-action-icon--reject') ||
      el.classList.contains('purchase-card__btn--danger') ||
      /откл|отказ|удал/.test(lower)
    ) {
      tone = 'reject';
      iconName = 'x';
      if (/отклонить$/.test(lower)) displayLabel = 'Отказ';
    } else if (/оплат/.test(lower)) {
      tone = 'approve';
      iconName = 'credit-card';
    } else if (
      el.classList.contains('purchase-card__action--approve') ||
      el.classList.contains('table-action-icon--approve') ||
      el.classList.contains('purchase-card__btn--approve') ||
      /соглас|утверд|выбрат/.test(lower)
    ) {
      tone = 'approve';
      iconName = 'check';
    } else if (
      el.classList.contains('purchase-card__btn--stage') ||
      el.classList.contains('table-action-icon--stage') ||
      /загруз|заполн|подтверд/.test(lower)
    ) {
      tone = 'stage';
      iconName = /загруз/.test(lower) ? 'upload' : /заполн/.test(lower) ? 'edit' : 'package-check';
    } else if (/сравн/.test(lower)) {
      tone = 'info';
      iconName = 'arrow-down-up';
    } else if (/делег/.test(lower)) {
      tone = 'info';
      iconName = 'send';
    } else if (/измен.*дан/.test(lower)) {
      tone = 'info';
      iconName = 'edit';
    } else if (/в работу/.test(lower)) {
      tone = 'info';
      iconName = 'arrow-right';
    }

    const styleAttr =
      tone === 'rework' || tone === 'stage'
        ? ` style="--stage-color:${meta.color};--stage-text:${meta.text}"`
        : '';

    if (el.tagName === 'A' && el.getAttribute('href')) {
      buttons.push(
        `<a class="drawer-action drawer-action--${tone}" href="${escapeHtml(el.getAttribute('href'))}" target="_blank" rel="noopener noreferrer">${icon(iconName)}<span>${escapeHtml(displayLabel)}</span></a>`,
      );
    } else {
      const targetIdx = targets.length;
      targets.push(el);
      buttons.push(
        `<button class="drawer-action drawer-action--${tone}" type="button" data-view-target="${targetIdx}"${styleAttr}>${icon(iconName)}<span>${escapeHtml(displayLabel)}</span></button>`,
      );
    }
  });

  const canSeeInvoice = !(activeTab === 'all' && currentRole !== 'admin' && currentRole !== 'econ');
  const invoiceInfo = getFileInfo(item, actualFields.fileInvoice);
  if (
    !hasInvoiceAction &&
    canSeeInvoice &&
    invoiceInfo &&
    invoiceInfo.url &&
    isSafeHttpUrl(invoiceInfo.url)
  ) {
    buttons.push(
      `<a class="drawer-action drawer-action--download" href="${escapeHtml(invoiceInfo.url)}" target="_blank" rel="noopener noreferrer" title="Открыть счёт">${icon('download')}<span>Счёт</span></a>`,
    );
  }

  box.innerHTML = buttons.join('');
  box.querySelectorAll('[data-view-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = targets[Number(btn.getAttribute('data-view-target'))];
      if (!target) return;
      closeModal('modal-view');
      target.click();
    });
  });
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
  const canStep = slides.length > 1 && idx >= 0;
  if (prev) prev.disabled = !canStep;
  if (next) next.disabled = !canStep;
}

function viewShiftPurchase(dir) {
  const slides = Array.from(document.querySelectorAll('#app-container .carousel__item'));
  if (!slides.length) return;
  const idx = slides.findIndex((s) => String(s.dataset.id) === String(activePurchaseId));
  if (idx < 0) return;
  const target = (idx + dir + slides.length) % slides.length;
  if (target === idx) return;
  const container = document.getElementById('app-container');
  if (container && typeof container._novaStep === 'function' && Math.abs(dir) === 1) {
    container._novaStep(dir);
  } else {
    const dots = document.querySelectorAll('#app-container .carousel-dot');
    if (dots[target]) dots[target].click();
  }
  openViewModal(Number(slides[target].dataset.id));
}

window.openViewModal = openViewModal;
window.viewShiftPurchase = viewShiftPurchase;
window.viewRunCardAction = viewRunCardAction;
