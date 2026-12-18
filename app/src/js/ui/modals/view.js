// js/ui/modals/view.js — Выдвижная панель просмотра закупки (Nova)

/* global openEditModal, purchaseActionFlags, buildRulesContext, isDataAlreadySent, isSupplierComparisonRequested, hasSavedSupplierComparison, readSupplierComparisonForRender, isInvoiceApproved */

const VIEW_POS_PER_PAGE = 5;
let viewPosPage = 0;
let viewPosRowsCache = [];
let viewPosItemId = '';

function viewIcon(name, size) {
  return window.NovaIcons ? window.NovaIcons.icon(name, size || 14) : '';
}

function formatViewDate(value) {
  if (!value) return '—';
  const raw = String(value);
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('ru-RU');
}

function viewUrlDomain(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const host = String(parsed.hostname || '').replace(/^www\./i, '');
    if (host) return host;
  } catch {
    // невалидный URL — разбираем строкой ниже
  }
  return (
    raw
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split(/[/?#]/)[0] || ''
  );
}

function viewInvoiceFileMeta(info, url) {
  let urlName = '';
  try {
    urlName = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '');
  } catch {
    urlName =
      String(url || '')
        .split(/[?#]/)[0]
        .split('/')
        .filter(Boolean)
        .pop() || '';
  }
  const infoName = cleanText(info && info.name);
  const safeUrlName = /^(ajax|index)\.php$/i.test(urlName) ? '' : urlName;
  const name = (!infoName || infoName === 'Файл' ? safeUrlName : infoName) || 'Прикреплённый файл';
  const extMatch =
    /\.([A-Za-z0-9]{1,10})$/.exec(name) || /\.([A-Za-z0-9]{1,10})$/.exec(safeUrlName);
  return { name, ext: extMatch ? extMatch[1].toUpperCase() : '' };
}

function formatViewDept(raw) {
  const value = typeof cleanText === 'function' ? cleanText(raw) : String(raw || '').trim();
  if (!value || value === '—') return '';
  if (/^\d+$/.test(value)) return `Отдел #${value}`;
  return value;
}

function ensureViewLiveRegion() {
  let live = document.getElementById('view-live');
  if (!live) {
    const host =
      document.getElementById('view-modal-content') || document.getElementById('modal-view');
    if (!host) return null;
    live = document.createElement('div');
    live.id = 'view-live';
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    host.appendChild(live);
  }
  return live;
}

let viewMenuBound = false;

function closeViewMenu() {
  const menu = document.getElementById('view-menu');
  const list = document.getElementById('view-menu-list');
  const trigger = document.getElementById('view-menu-trigger');
  if (menu) menu.classList.remove('is-open');
  if (list) list.hidden = true;
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function closeViewModal() {
  closeViewMenu();
  if (typeof closeModal === 'function') closeModal('modal-view');
}

window.closeViewModal = closeViewModal;

function bindViewMenu() {
  if (viewMenuBound) return;
  const trigger = document.getElementById('view-menu-trigger');
  const list = document.getElementById('view-menu-list');
  const menu = document.getElementById('view-menu');
  if (!trigger || !list || !menu) return;
  viewMenuBound = true;

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    const willOpen = list.hidden;
    list.hidden = !willOpen;
    trigger.setAttribute('aria-expanded', String(willOpen));
    menu.classList.toggle('is-open', willOpen);
    if (willOpen) {
      const first = list.querySelector('button');
      if (first) first.focus();
    }
  });

  document.addEventListener('click', (event) => {
    if (menu.contains(event.target)) return;
    closeViewMenu();
  });

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || list.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      closeViewMenu();
      trigger.focus();
    },
    true,
  );

  list.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = Array.from(list.querySelectorAll('button'));
    if (!buttons.length) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement);
    const next =
      event.key === 'ArrowDown'
        ? (current + 1) % buttons.length
        : (current - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
  });
}

function renderViewMenu(item) {
  const list = document.getElementById('view-menu-list');
  const menu = document.getElementById('view-menu');
  if (!list || !menu) return;

  const isAdmin = currentRole === 'admin';
  const isCreator = Boolean(currentUser) && String(item.createdBy) === String(currentUser.ID);
  const stage = spStages[item.stageId];
  const stName = String((stage && stage.name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const mgrRaw = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrRaw) ? mgrRaw : mgrRaw ? [mgrRaw] : [];
  const terminal = typeof isTerminalStage === 'function' ? isTerminalStage(stName) : false;
  const sentToWork =
    typeof hasBeenSentToWork === 'function' ? hasBeenSentToWork(item, stName) : mgrIds.length > 0;
  const creatorManage = isCreator && stName.includes('создание') && !sentToWork;
  const postponeRaw = item[actualFields.postponeDate];
  const isPostponed = Boolean(postponeRaw) && new Date(postponeRaw) > new Date();
  const canDelegate =
    (isAdmin ||
      (typeof window.isDeptHeadForItem === 'function' && window.isDeptHeadForItem(item))) &&
    mgrIds.length > 0 &&
    !terminal;

  const entries = [];
  if (isAdmin || creatorManage)
    entries.push({ action: 'edit', label: 'Редактировать', icon: 'edit' });
  if (isAdmin && stName.includes('создание') && sentToWork)
    entries.push({
      action: 'rollback_send',
      label: 'Откатить отправку в работу',
      icon: 'undo-2',
    });
  else if (isAdmin && !stName.includes('создание'))
    entries.push({ action: 'rollback', label: 'Откатить стадию', icon: 'undo-2' });
  if (isAdmin)
    entries.push({ action: 'change_stage', label: 'Сменить стадию', icon: 'arrow-right' });
  if (canDelegate) entries.push({ action: 'delegate', label: 'Делегировать', icon: 'send' });
  if (isAdmin && isPostponed)
    entries.push({ action: 'unpostpone', label: 'Снять отложку', icon: 'clock' });
  if (isAdmin || creatorManage)
    entries.push({ action: 'delete', label: 'Удалить', icon: 'trash', danger: true });

  list.innerHTML = entries
    .map(
      (entry) =>
        `<button class="pm-menu__item${entry.danger ? ' is-danger' : ''}" type="button" role="menuitem" data-view-menu-action="${entry.action}">${viewIcon(entry.icon)}<span>${entry.label}</span></button>`,
    )
    .join('');
  menu.hidden = entries.length === 0;
  closeViewMenu();

  list.querySelectorAll('[data-view-menu-action]').forEach((button) => {
    button.addEventListener('click', () => {
      runViewMenuAction(button.getAttribute('data-view-menu-action'), item);
    });
  });
}

function runViewMenuAction(action, item) {
  const safeId = parseInt(item.id, 10);
  closeViewMenu();

  if (action === 'delete') {
    if (!confirm('Удалить закупку и все связанные данные?')) return;
    deletePurchaseWithCleanup(safeId, (ok) => {
      if (ok) {
        showToast('Закупка удалена', 'success');
        closeViewModal();
      } else {
        showToast('Ошибка при удалении', 'error');
      }
    });
    return;
  }

  closeViewModal();
  if (action === 'edit') openEditModal(safeId);
  else if (action === 'rollback_send') rollbackSendToWork(safeId);
  else if (action === 'rollback') rollbackItem(safeId);
  else if (action === 'change_stage') openStageModal(safeId);
  else if (action === 'delegate') openDelegateModal(safeId);
  else if (action === 'unpostpone') openActionModal(safeId, 'remove_postpone');
}

function syncViewFooter() {
  const footer = document.querySelector('#modal-view .purchase-modal__footer');
  if (!footer) return;
  const files = document.getElementById('view-files');
  const actions = document.getElementById('view-actions');
  const prev = document.getElementById('view-nav-prev');
  const next = document.getElementById('view-nav-next');
  const hasFiles = Boolean(files && files.innerHTML.trim());
  const hasActions = Boolean(actions && actions.innerHTML.trim());
  const hasNav = Boolean((prev && !prev.disabled) || (next && !next.disabled));
  footer.hidden = !hasFiles && !hasActions && !hasNav;
}

function renderViewFiles(item, opts) {
  const box = document.getElementById('view-files');
  if (!box) return;
  box.innerHTML = '';

  const canSeeInvoice = !(activeTab === 'all' && currentRole !== 'admin' && currentRole !== 'econ');
  if (!canSeeInvoice) {
    syncViewFooter();
    return;
  }

  const info = getFileInfo(item, actualFields.fileInvoice);
  if (!info) {
    const stageCodeNum = opts && opts.stageCodeNum ? Number(opts.stageCodeNum) : 0;
    const isCancelledStage = Boolean(opts && opts.isCancelledStage);
    if (stageCodeNum >= 5 && !isCancelledStage) {
      box.innerHTML = `<div class="pm-file pm-file--empty">
        <span class="pm-file__icon" aria-hidden="true">${viewIcon('receipt', 15)}</span>
        <span class="pm-file__meta">
          <span class="pm-file__title">Счёт на оплату</span>
          <span class="pm-file__name">Счёт не прикреплён</span>
        </span>
      </div>`;
    }
    syncViewFooter();
    return;
  }

  const safeUrl = info.url && isSafeHttpUrl(info.url) ? info.url : '';
  const meta = viewInvoiceFileMeta(info, safeUrl || String(info.url || ''));
  const url = escapeHtml(safeUrl);
  const name = escapeHtml(meta.name);
  const typeBadge = meta.ext ? `<span class="pm-file__type">${escapeHtml(meta.ext)}</span>` : '';
  box.innerHTML = `<div class="pm-file">
    <span class="pm-file__icon" aria-hidden="true">${viewIcon('receipt', 15)}</span>
    <span class="pm-file__meta">
      <span class="pm-file__title">Счёт на оплату</span>
      <span class="pm-file__name-row">
        <span class="pm-file__name" title="${name}">${name}</span>
        ${typeBadge}
      </span>
    </span>
    ${
      safeUrl
        ? `<a class="pm-file__link" href="${url}" data-invoice-preview="${escapeHtml(String(item.id))}" target="_blank" rel="noopener noreferrer">Просмотр</a>
    <a class="pm-file__download" href="${url}" download="${name}" target="_blank" rel="noopener noreferrer">${viewIcon('download', 12)}<span>Скачать</span></a>`
        : ''
    }
  </div>`;
  syncViewFooter();
}

// Действия футера строятся единой моделью NovaData.buildPurchaseActions
// (тот же набор, порядок и тона, что в 3D-доке scene3d.js): инлайн-слоты
// главное → сравнение → доработка → отказ → счёт, остальное — в «…».
// «Детали» здесь нет: drawer и есть детали, его слот — только в доке.

let drawerOverflowBound = false;

function closeDrawerOverflow() {
  const menu = document.getElementById('drawer-overflow-menu');
  const list = document.getElementById('drawer-overflow-list');
  const trigger = document.getElementById('drawer-overflow-trigger');
  if (menu) menu.classList.remove('is-open');
  if (list) list.hidden = true;
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function bindDrawerOverflow() {
  if (drawerOverflowBound) return;
  const box = document.getElementById('view-actions');
  if (!box) return;
  drawerOverflowBound = true;

  box.addEventListener('click', (event) => {
    const trigger = event.target.closest('#drawer-overflow-trigger');
    if (trigger) {
      const list = document.getElementById('drawer-overflow-list');
      const menu = document.getElementById('drawer-overflow-menu');
      if (!list || !menu) return;
      const willOpen = list.hidden;
      list.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', String(willOpen));
      menu.classList.toggle('is-open', willOpen);
      if (willOpen) {
        const first = list.querySelector('button:not([disabled])');
        if (first) first.focus();
      }
      return;
    }
    if (event.target.closest('#drawer-overflow-list')) closeDrawerOverflow();
  });

  document.addEventListener('click', (event) => {
    const menu = document.getElementById('drawer-overflow-menu');
    if (menu && !menu.contains(event.target)) closeDrawerOverflow();
  });

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      const list = document.getElementById('drawer-overflow-list');
      if (!list || list.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      closeDrawerOverflow();
      const trigger = document.getElementById('drawer-overflow-trigger');
      if (trigger) trigger.focus();
    },
    true,
  );
}

const DRAWER_OVERFLOW_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>';

function renderViewActions(item) {
  const box = document.getElementById('view-actions');
  if (!box) return;

  const flags =
    typeof purchaseActionFlags === 'function' && typeof buildRulesContext === 'function'
      ? purchaseActionFlags(item, buildRulesContext(activeTab))
      : {};
  const stage = spStages[item.stageId];
  const stName = String((stage && stage.name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const dataSent =
    typeof isDataAlreadySent === 'function' ? isDataAlreadySent(item, stName) : false;
  const meta =
    typeof getNovaStageMeta === 'function' ? getNovaStageMeta(item) : { color: '#B0B2B5' };
  const stageColor = /^#[0-9a-f]{3,8}$/i.test(String(meta.color || ''))
    ? meta.color
    : 'var(--st-01)';
  const comparison =
    typeof readSupplierComparisonForRender === 'function'
      ? readSupplierComparisonForRender(item)
      : null;
  const nova = window.NovaData || {};
  const actions =
    typeof nova.buildPurchaseActions === 'function'
      ? nova.buildPurchaseActions(item, {
          flags,
          role: currentRole,
          dataSent,
          invoiceApproved:
            typeof isInvoiceApproved === 'function' ? isInvoiceApproved(item) : false,
          comparisonRequested:
            typeof isSupplierComparisonRequested === 'function' &&
            isSupplierComparisonRequested(item),
          comparisonSaved:
            typeof hasSavedSupplierComparison === 'function' && hasSavedSupplierComparison(item),
          comparisonStatus: comparison ? comparison.status : '',
          // В drawer счёт уже выведен отдельным блоком #view-files с «Открыть» и «Скачать».
          invoiceUrl: '',
        })
      : [];
  const split =
    typeof nova.splitPurchaseActions === 'function'
      ? nova.splitPurchaseActions(actions)
      : { primaryKey: '', inline: actions, overflow: [] };

  const buttonHtml = (action) =>
    `<button class="drawer-action drawer-action--${action.tone}${
      action.key === split.primaryKey ? ' drawer-action--primary' : ''
    }" type="button" data-action-key="${escapeHtml(action.key)}"${
      action.title ? ` title="${escapeHtml(action.title)}"` : ''
    }${
      action.tone === 'stage' || action.tone === 'stage-quiet'
        ? ` style="--stage-color:${escapeHtml(stageColor)}"`
        : ''
    }${action.disabled ? ' disabled' : ''}${
      action.disabled || !action.onclick ? '' : ` onclick="${action.onclick}"`
    }>${viewIcon(action.icon)}<span>${escapeHtml(action.label)}</span></button>`;

  const overflowHtml = split.overflow.length
    ? `<div class="purchase-modal__menu drawer-actions__menu" id="drawer-overflow-menu"><button class="purchase-modal__menu-trigger drawer-actions__trigger" id="drawer-overflow-trigger" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="drawer-overflow-list" aria-label="Дополнительные действия" title="Дополнительные действия">${DRAWER_OVERFLOW_ICON}</button><div class="purchase-modal__menu-list drawer-actions__list" id="drawer-overflow-list" role="menu" hidden>${split.overflow
        .map(
          (action) =>
            `<button class="pm-menu__item" type="button" role="menuitem" data-action-key="${escapeHtml(action.key)}"${
              action.disabled || !action.onclick ? ' disabled' : ` onclick="${action.onclick}"`
            }>${viewIcon(action.icon)}<span>${escapeHtml(action.label)}</span></button>`,
        )
        .join('')}</div></div>`
    : '';

  box.innerHTML = split.inline.map(buttonHtml).join('') + overflowHtml;
  bindDrawerOverflow();
  closeDrawerOverflow();
  syncViewFooter();
}

function renderStageRoute(item, stageInfo) {
  const list =
    typeof spStagesSorted !== 'undefined' && Array.isArray(spStagesSorted) ? spStagesSorted : [];
  if (!list.length) return '';

  const foundIdx = list.findIndex((stage) => String(stage.id) === String(item.stageId));
  const currentIdx =
    foundIdx >= 0 ? foundIdx : stageInfo && stageInfo.order ? stageInfo.order - 1 : -1;

  const currentStageName = String((spStages[item.stageId] && spStages[item.stageId].name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const routeCancelled = /отмен|провал/.test(currentStageName);

  const rows = list
    .map((stage, index) => {
      const meta =
        window.NovaData && window.NovaData.metaForStage
          ? window.NovaData.metaForStage(stage.id)
          : { code: 'ST-0' + Math.min(9, index + 1), color: '#B0B2B5', label: stage.name || '' };
      const name = cleanText(stage.name || meta.label || '');
      const isCancelBranch = /отмен|провал/i.test(name) || meta.code === 'ST-09';
      const isSuccessBranch = /исполн|выполн|заверш|успех/i.test(name) || meta.code === 'ST-08';
      const isCurrent = String(stage.id) === String(item.stageId);
      // Взаимоисключающие ветки завершения: при штатном пути не показываем «Отменён»,
      // при отмене — не показываем «Исполнен».
      if (!routeCancelled && isCancelBranch && !isCurrent) return '';
      if (routeCancelled && isSuccessBranch && !isCurrent) return '';
      const isPassed = !routeCancelled && currentIdx >= 0 && index < currentIdx;
      const color = /^#[0-9a-f]{3,8}$/i.test(String(meta.color || ''))
        ? meta.color
        : 'var(--st-01)';
      const rowClass = [
        'pm-route__item',
        isPassed ? 'is-passed' : '',
        isCurrent ? 'is-current' : '',
        isCancelBranch ? 'pm-route__item--cancel' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const statusText = isCurrent ? 'Текущая' : isPassed ? '✓' : '';
      return `<li class="${rowClass}" style="--stage-color:${escapeHtml(color)}">
        <span class="pm-route__dot" aria-hidden="true"></span>
        <span class="pm-route__code">${escapeHtml(meta.code || '')}</span>
        <span class="pm-route__name">${escapeHtml(name)}</span>
        ${statusText ? `<span class="pm-route__status" aria-hidden="true">${statusText}</span>` : ''}
      </li>`;
    })
    .filter(Boolean)
    .join('');

  return `<details class="pm-route">
    <summary class="pm-route__summary">
      <span class="pm-route__chev" aria-hidden="true"></span>
      <span>Маршрут стадий · ${escapeHtml(stageInfo && stageInfo.code ? stageInfo.code : '')}</span>
    </summary>
    <ol class="pm-route__list">${rows}</ol>
  </details>`;
}

function openViewModal(id) {
  const item = items.find((i) => String(i.id) === String(id));
  if (!item) {
    const message = 'Закупка не найдена';
    if (typeof showToast === 'function') showToast(message, 'error');
    const live = ensureViewLiveRegion();
    if (live) live.textContent = message;
    const viewOverlay = document.getElementById('modal-view');
    const viewBody = document.getElementById('view-body');
    if (viewOverlay && viewBody && viewOverlay.style.display === 'flex') {
      viewBody.innerHTML = `<p class="pm-empty__text" role="alert">${message}</p>`;
    }
    return;
  }

  bindViewMenu();
  closeViewMenu();
  activePurchaseId = Number(item.id);
  document.querySelectorAll('#app-container tr[data-id]').forEach((row) => {
    row.classList.toggle('is-selected', String(row.dataset.id) === String(item.id));
  });
  const viewContainer = document.getElementById('app-container');
  const viewSlides = viewContainer
    ? Array.from(viewContainer.querySelectorAll('.carousel__item'))
    : [];
  if (viewSlides.length && typeof viewContainer._novaGoTo === 'function') {
    const targetSlideIdx = viewSlides.findIndex(
      (slide) => String(slide.dataset.id) === String(item.id),
    );
    if (targetSlideIdx >= 0 && !viewSlides[targetSlideIdx].classList.contains('is-active')) {
      viewContainer._novaGoTo(targetSlideIdx, 'auto');
      if (
        typeof currentView !== 'undefined' &&
        currentView === 'grid' &&
        window.NovaScene3D &&
        typeof window.NovaScene3D.sync === 'function'
      ) {
        window.NovaScene3D.sync();
      }
    }
  }
  if (String(viewPosItemId) !== String(item.id)) {
    viewPosPage = 0;
    viewPosItemId = String(item.id);
  }

  const viewOverlay = document.getElementById('modal-view');
  const wasOpen = Boolean(viewOverlay && viewOverlay.style.display === 'flex');
  const safeId = parseInt(item.id, 10);

  const shortDesc = getShortDesc(item);
  const creator = getCreatorInfo(item);
  const creatorDept = cleanText(creator.dept);
  const creatorName = cleanText(creator.name);
  const creatorId = creator.id || item.createdBy || '';
  let creatorDisplay = creatorName;
  if (!creatorDisplay || creatorDisplay === '—' || /^\d+$/.test(creatorDisplay)) {
    creatorDisplay = creatorId ? `Пользователь #${creatorId}` : '—';
  }
  const creatorDeptDisplay = formatViewDept(creatorDept);
  const deptName = getDisplayValue(item, actualFields.dept, 'dept');
  const deptLabel = formatViewDept(creatorDept && creatorDept !== '—' ? creatorDept : deptName);
  const headerTitle = deptLabel ? `Закупка №${item.id} · ${deptLabel}` : `Закупка №${item.id}`;

  const stage = spStages[item.stageId];
  const stageName = (stage && cleanText(stage.name)) || 'Неизвестный статус';
  const stageNameLower = String(stageName).toLowerCase().replace(/ё/g, 'е');
  const stageInfo = typeof getNovaStageMeta === 'function' ? getNovaStageMeta(item) : null;
  const stageCode = stageInfo && stageInfo.code ? stageInfo.code : 'ST-01';
  const stageCodeNum = parseInt(stageCode.replace('ST-', ''), 10) || 1;
  const isTerminal =
    typeof isTerminalStage === 'function' ? isTerminalStage(stageNameLower) : false;
  const isCancelledStage = /отмен|провал/.test(stageNameLower);
  const progressCount = isCancelledStage ? 0 : Math.max(1, Math.min(8, stageCodeNum));
  const stepText = isCancelledStage ? 'ОТМЕНА' : `${progressCount}/8`;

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
    typeof getPurchaseCardStatus === 'function' ? getPurchaseCardStatus(stageNameLower) : 'other';
  const stageColor =
    stageInfo && /^#[0-9a-f]{3,8}$/i.test(String(stageInfo.color || ''))
      ? String(stageInfo.color)
      : statusAccents[statusKey] ||
        (stage && /^#[0-9a-f]{6}$/i.test(String(stage.color || ''))
          ? String(stage.color)
          : 'var(--st-01)');

  const created = new Date(item.createdTime);
  const createdDate = Number.isNaN(created.getTime()) ? '—' : created.toLocaleDateString('ru-RU');

  const postponeRaw = item[actualFields.postponeDate];
  const isPostponed = Boolean(postponeRaw) && new Date(postponeRaw) > new Date();
  const postponeDateText = isPostponed ? formatViewDate(postponeRaw) : '';

  const totalAmount = calculateTotalAmount(item);
  const productAmount = parseAmount(item[actualFields.amountProduct]) || 0;
  const deliveryAmount = parseAmount(item[actualFields.amountDelivery]) || 0;
  const approvedRaw = actualFields.approvedAmount ? item[actualFields.approvedAmount] : undefined;
  const savedRaw =
    approvedRaw !== undefined && approvedRaw !== null && approvedRaw !== ''
      ? Number(approvedRaw) / 100
      : typeof approvedAmounts !== 'undefined'
        ? approvedAmounts[item.id]
        : undefined;
  const savedAmount =
    savedRaw === undefined || savedRaw === null || Number.isNaN(Number(savedRaw))
      ? undefined
      : Number(savedRaw);
  const isAmountChanged = savedAmount !== undefined && Math.abs(savedAmount - totalAmount) > 0.009;

  const deadlineRaw = item[actualFields.deadlineZakup];
  const deadlineDaysLeft =
    deadlineRaw && !isTerminal && typeof getDeadlineDaysLeft === 'function'
      ? getDeadlineDaysLeft(deadlineRaw)
      : null;
  const deadlineTone =
    typeof getDeadlineTone === 'function' ? getDeadlineTone(deadlineDaysLeft) : 'none';
  const isOverdue = deadlineTone === 'overdue';
  const isSoon = deadlineTone === 'critical' || deadlineTone === 'warning';
  const deadlineToneColor =
    deadlineTone !== 'none' && typeof getDeadlineToneColor === 'function'
      ? getDeadlineToneColor(deadlineTone)
      : '';
  const deadlineToneStyle = deadlineToneColor
    ? ` style="--deadline-tone: ${deadlineToneColor}"`
    : '';
  const deadlineToneClass = deadlineTone === 'none' ? '' : ' pm-kpi__cell--urgent';
  const deadlineDateText = formatViewDate(deadlineRaw);
  // Основной путь — getDeadlineDisplay: он сам отдаёт бейдж по порогам из настроек.
  let deadlineValueHtml = escapeHtml(deadlineDateText);
  let deadlineBadgeHtml = '';
  if (!isTerminal && typeof getDeadlineDisplay === 'function') {
    deadlineValueHtml = getDeadlineDisplay(deadlineRaw);
  } else if (deadlineDaysLeft !== null) {
    const toneColor =
      typeof getDeadlineToneColor === 'function' ? getDeadlineToneColor(deadlineTone) : '';
    const toneStyle = toneColor ? ` style="--deadline-tone: ${toneColor}"` : '';
    const tag = typeof deadlineTagText === 'function' ? deadlineTagText(deadlineDaysLeft) : '';
    if (isOverdue) {
      deadlineBadgeHtml = `<span class="pm-badge pm-badge--danger"${toneStyle}>${escapeHtml(tag)}</span>`;
    } else if (isSoon) {
      deadlineBadgeHtml = `<span class="pm-badge pm-badge--soon"${toneStyle}>${escapeHtml(tag)}</span>`;
    } else {
      deadlineBadgeHtml = `<span class="pm-badge pm-badge--muted">Осталось ${deadlineDaysLeft} дн.</span>`;
    }
  }

  const sectionName = getDisplayValue(item, actualFields.section, 'enum');
  const directionName = getDisplayValue(item, actualFields.direction, 'enum');
  const combinedDir = cleanText(resolveCombinedDir(item) || '');
  const combinedParts = combinedDir.split(/\s*\/\s*/, 2);
  const sectionValue = sectionName && sectionName !== '—' ? sectionName : combinedParts[0] || '—';
  const directionValue =
    directionName && directionName !== '—' ? directionName : combinedParts[1] || '—';
  const taxonomyParts = [sectionValue, directionValue].filter((v) => v && v !== '—');
  const taxonomyLine = taxonomyParts.join(' / ');

  const mgrRaw = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrRaw) ? mgrRaw : mgrRaw ? [mgrRaw] : [];
  const managerDisplay =
    mgrIds
      .map((m) => userNames[m] || `Пользователь #${m}`)
      .filter(Boolean)
      .join(', ') || 'Не назначен';

  const approverRaw = item[actualFields.approver];
  const approverIds = Array.isArray(approverRaw) ? approverRaw : approverRaw ? [approverRaw] : [];
  const approverDisplay =
    approverIds
      .map((a) => userNames[a] || `Пользователь #${a}`)
      .filter(Boolean)
      .join(', ') || 'Не назначен';
  const isManagerEmpty = managerDisplay === 'Не назначен';
  const isApproverEmpty = approverDisplay === 'Не назначен';

  const deliveryDateRaw = actualFields.deliveryDate ? item[actualFields.deliveryDate] : '';
  const deliveryPlaceRaw = actualFields.deliveryPlace ? item[actualFields.deliveryPlace] : '';
  const deliveryDateText = cleanText(deliveryDateRaw);
  const deliveryPlaceFull = cleanText(deliveryPlaceRaw);
  const deliveryPlaceText = deliveryPlaceFull.replace(/\s*\[Доставлено\]\s*/gi, ' ').trim();
  const deliveryAssigned = Boolean(deliveryDateText) && Boolean(deliveryPlaceText);
  const deliveryArrivedField = actualFields.deliveryArrived
    ? item[actualFields.deliveryArrived]
    : null;
  const deliveryArrived =
    deliveryAssigned &&
    (deliveryArrivedField === true ||
      deliveryArrivedField === 'Y' ||
      deliveryArrivedField === '1' ||
      deliveryArrivedField === 1 ||
      /\[Доставлено\]/i.test(deliveryPlaceFull));
  const hasDeliveryInfo = Boolean(deliveryDateText || deliveryPlaceText);
  const deliveryDateParsed = deliveryDateText ? formatViewDate(deliveryDateText) : '';
  const deliveryDateDisplay = deliveryDateParsed === '—' ? deliveryDateText : deliveryDateParsed;

  const historyRaw = actualFields.delegateHistory ? item[actualFields.delegateHistory] : '';
  const historyText = historyRaw ? String(historyRaw) : '';

  const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);
  const names = asArray(item[actualFields.detailName]);
  const purposes = asArray(item[actualFields.detailPurpose]);
  const prices = asArray(item[actualFields.detailPrice]);
  const qtys = asArray(item[actualFields.detailQty]);
  const links = asArray(item[actualFields.detailLink]);
  const suppliers = asArray(item[actualFields.detailSupplier]);
  const articles = actualFields.detailArticle ? asArray(item[actualFields.detailArticle]) : [];
  const notes = actualFields.detailNote ? asArray(item[actualFields.detailNote]) : [];
  const sourceCount = Math.max(
    names.length,
    purposes.length,
    prices.length,
    qtys.length,
    links.length,
    suppliers.length,
    articles.length,
    notes.length,
  );

  const positionRows = [];
  for (let i = 0; i < sourceCount; i += 1) {
    const name = cleanText(names[i]);
    const purpose = cleanText(purposes[i]);
    const supplier = cleanText(suppliers[i]);
    const article = cleanText(articles[i]);
    const note = cleanText(notes[i]);
    const rawLink = String(links[i] || '').trim();
    const link = rawLink && isSafeHttpUrl(rawLink) ? rawLink : '';
    const price = parseAmount(prices[i]) || 0;
    const qty = parseAmount(qtys[i]) || 0;
    // Строка без имени и без цены/количества — не позиция: не считаем её в счётчик и пагинацию.
    if (!name && !price && !qty) continue;
    positionRows.push({
      name,
      purpose,
      supplier,
      article,
      note,
      link,
      price,
      qty,
      qtyText: cleanText(qtys[i]) || String(qty),
      total: price * qty,
    });
  }
  const positionCount = positionRows.length;
  const positionsTotalAmount = positionRows.reduce((sum, row) => sum + row.total, 0);

  viewPosRowsCache = positionRows.map((row, index) => {
    const calc =
      row.qty > 0 || row.price > 0
        ? `${escapeHtml(row.qtyText)} шт. × ${escapeHtml(formatMoney(row.price))}`
        : '';
    const linkDomain = row.link ? viewUrlDomain(row.link) : '';
    const supplierBit = row.link
      ? `<a class="pm-pos__link" href="${escapeHtml(row.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkDomain || row.supplier || 'ссылка')} ↗</a>`
      : row.supplier
        ? `<span>${escapeHtml(row.supplier)}</span>`
        : '';
    const metaBits = [
      calc ? `<span>${calc}</span>` : '',
      row.purpose ? `<span>${escapeHtml(row.purpose)}</span>` : '',
      supplierBit,
      row.article ? `<span>арт. ${escapeHtml(row.article)}</span>` : '',
      row.note ? `<span>${escapeHtml(row.note)}</span>` : '',
    ].filter(Boolean);
    return `<li class="pm-pos">
        <div class="pm-pos__main">
          <span class="pm-pos__index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <span class="pm-pos__name">${escapeHtml(row.name) || 'Без наименования'}</span>
          ${
            row.total > 0
              ? `<span class="pm-pos__sum">${escapeHtml(formatMoney(row.total))}</span>`
              : `<span class="pm-pos__sum pm-pos__sum--missing">Сумма не указана</span>`
          }
        </div>
        ${metaBits.length ? `<div class="pm-pos__meta">${metaBits.join('')}</div>` : ''}
      </li>`;
  });

  const viewPosPageCount = Math.max(1, Math.ceil(viewPosRowsCache.length / VIEW_POS_PER_PAGE));
  if (viewPosPage > viewPosPageCount - 1) viewPosPage = viewPosPageCount - 1;
  const posRows = viewPosRowsCache
    .slice(viewPosPage * VIEW_POS_PER_PAGE, (viewPosPage + 1) * VIEW_POS_PER_PAGE)
    .join('');

  const isAdminView = currentRole === 'admin';
  const isSelfMgrView =
    currentRole === 'employee' &&
    Boolean(
      currentUser && currentUser.ID && mgrIds.some((m) => String(m) === String(currentUser.ID)),
    );
  const isMgrView = currentRole === 'manager' || isSelfMgrView;
  const isHeadView = currentRole === 'head';
  const isApprovalCalcStage =
    stageNameLower.includes('согласование') && !stageNameLower.includes('обработка');
  const canEditCalc = isApprovalCalcStage
    ? isAdminView || (isMgrView && activeTab === 'inbox')
    : /сбор данных|корректировк/.test(stageNameLower) &&
      (isAdminView ||
        (isMgrView && activeTab === 'inbox') ||
        (isHeadView && activeTab !== 'my_requests'));
  const hasPositions = positionCount > 0;

  const kpiHtml = `<section class="pm-kpi-wrap" aria-label="Срок и сумма закупки">
    <div class="pm-kpi">
      <div class="pm-kpi__cell pm-kpi__cell--deadline${deadlineToneClass}"${deadlineToneStyle}>
        <span class="pm-kpi__label">Крайний срок</span>
        <strong class="pm-kpi__value pm-kpi__value--deadline">${deadlineValueHtml}</strong>
        ${deadlineBadgeHtml}
      </div>
      <div class="pm-kpi__cell">
        <span class="pm-kpi__label">Сумма закупки</span>
        <strong class="pm-kpi__value pm-kpi__value--money">${escapeHtml(formatMoney(totalAmount))}</strong>
        <span class="pm-kpi__sub">
          <span class="pm-kpi__sub-line">Товары: ${escapeHtml(formatMoney(productAmount))}</span>
          <span class="pm-kpi__sub-line">Доставка: ${escapeHtml(formatMoney(deliveryAmount))}</span>
        </span>
      </div>
    </div>
    ${
      hasDeliveryInfo
        ? `<div class="pm-delivery-bar${deliveryArrived ? ' is-arrived' : ''}">
            <div class="pm-delivery-bar__head">
              ${viewIcon(deliveryArrived ? 'package-check' : 'truck')}
              <span class="pm-delivery-bar__status">${deliveryArrived ? 'Доставка прибыла' : deliveryAssigned ? 'Доставка назначена' : 'Доставка'}</span>
              ${deliveryDateDisplay ? `<span class="pm-delivery-bar__date">${escapeHtml(deliveryDateDisplay)}</span>` : ''}
            </div>
            ${deliveryPlaceText ? `<div class="pm-delivery-bar__place">${escapeHtml(deliveryPlaceText)}</div>` : ''}
          </div>`
        : ''
    }
    ${
      isAmountChanged
        ? `<p class="pm-hero__warning">${viewIcon('alert-triangle')}<span>Сумма изменена: ${escapeHtml(formatMoney(savedAmount))} → ${escapeHtml(formatMoney(totalAmount))}</span></p>`
        : ''
    }
  </section>`;

  const heroHtml = `<section class="pm-hero" aria-label="Ключевая информация закупки">
    <div class="pm-hero__top">
      <p class="pm-eyebrow">Что нужно закупить</p>
      ${taxonomyLine ? `<span class="pm-hero__taxonomy">${escapeHtml(taxonomyLine)}</span>` : ''}
    </div>
    <h3 class="pm-hero__title">${escapeHtml(shortDesc || '—')}</h3>
  </section>`;

  const isSentToWorkPending =
    stageNameLower.includes('создание') &&
    (typeof hasBeenSentToWork === 'function'
      ? hasBeenSentToWork(item, stageNameLower)
      : Boolean(
          actualFields.taskVyborSotr &&
          item[actualFields.taskVyborSotr] &&
          String(item[actualFields.taskVyborSotr]).match(/^\d+$/),
        ));
  const attentionBits = [];
  if (isSentToWorkPending) {
    attentionBits.push(
      `<span class="pm-postponed pm-sent-badge">${viewIcon('send')}<span>Отправлено в работу · ожидает исполнителя</span></span>`,
    );
  }
  if (isPostponed) {
    attentionBits.push(
      `<span class="pm-postponed">${viewIcon('clock')}<span>Отложено до ${escapeHtml(postponeDateText)}</span></span>`,
    );
  }
  if (isCancelledStage) {
    attentionBits.push(
      `<span class="pm-postponed pm-postponed--cancelled">${viewIcon('circle-x')}<span>Закупка отменена</span></span>`,
    );
  }
  const viewCommentHtml =
    typeof window !== 'undefined' &&
    window.PurchaseCommentsUI &&
    typeof window.PurchaseCommentsUI.renderCommentBlock === 'function'
      ? window.PurchaseCommentsUI.renderCommentBlock(item, {
          context: 'view',
          stageColor,
          stageCode,
          stageName,
        })
      : '';
  if (viewCommentHtml) {
    attentionBits.push(viewCommentHtml);
  }
  const attentionHtml = attentionBits.length
    ? `<section class="pm-attention" aria-label="Требует внимания">${attentionBits.join('')}</section>`
    : '';

  const emptyHtml = `<div class="pm-empty">
    <p class="pm-empty__text">Позиции ещё не заполнены. Здесь появится построчная детализация, когда менеджер добавит расчёт.</p>
    ${
      canEditCalc
        ? `<button class="pm-empty__action" type="button" onclick="openDataModal(${safeId})">${viewIcon('edit')}<span>Заполнить расчёт</span></button>`
        : ''
    }
  </div>`;

  const detailsHtml = `<section class="pm-section pm-details" aria-label="Детализация позиций">
    <div class="pm-section__head">
      <span class="pm-section__title">Детализация · ${positionCount} поз.</span>
      <span class="pm-section__actions">
        ${
          viewPosPageCount > 1
            ? `<span class="pm-pos-pager" aria-label="Страницы детализации">
                <button class="pm-pos-pager__btn" type="button" data-pos-page="-1" aria-label="Предыдущие позиции" ${viewPosPage === 0 ? 'disabled' : ''}>‹</button>
                <span class="pm-pos-pager__info" aria-live="polite">${viewPosPage + 1} / ${viewPosPageCount}</span>
                <button class="pm-pos-pager__btn" type="button" data-pos-page="1" aria-label="Следующие позиции" ${viewPosPage >= viewPosPageCount - 1 ? 'disabled' : ''}>›</button>
              </span>`
            : ''
        }
        ${canEditCalc ? `<button class="pm-calc-edit" type="button" title="Изменить расчёт" aria-label="Изменить расчёт" onclick="openDataModal(${safeId})">${viewIcon('edit', 12)}<span>Изменить</span></button>` : ''}
        ${hasPositions ? `<button class="pm-link-btn" type="button" data-details-collapse aria-expanded="true" aria-controls="pm-positions-list">Свернуть</button>` : ''}
      </span>
    </div>
    ${
      hasPositions
        ? `<div class="pm-pos-collapse" id="pm-positions-list" data-details-collapse-wrap>
            <div class="pm-pos-collapse__inner">
              <ul class="pm-pos-list" data-details-body>${posRows}</ul>
              <div class="pm-pos-total">${viewPosPageCount > 1 ? `Итого по всем ${positionCount} поз.:` : 'Итого по позициям:'} <span class="pm-pos-total__sum">${escapeHtml(formatMoney(positionsTotalAmount))}</span></div>
            </div>
          </div>`
        : emptyHtml
    }
  </section>`;

  const auditPreviewParts = [creatorDisplay];
  if (!isManagerEmpty) auditPreviewParts.push(managerDisplay);
  const auditPreview = auditPreviewParts.filter((part) => part && part !== '—').join(' → ');

  const auditHtml = `<section class="pm-section pm-audit" aria-label="Участники и аудит">
    <details class="pm-more pm-audit__more">
    <summary class="pm-audit__summary">
      <span class="pm-audit__chev" aria-hidden="true"></span>
      <span>Участники и даты</span>
      ${auditPreview ? `<span class="pm-audit__preview">${escapeHtml(auditPreview)}</span>` : ''}
    </summary>
    <dl class="pm-audit__grid">
      <div class="pm-audit__cell">
        <dt class="pm-audit__label">Заказчик</dt>
        <dd class="pm-audit__value">${escapeHtml(creatorDisplay)}</dd>
        ${creatorDeptDisplay ? `<dd class="pm-audit__sub">${escapeHtml(creatorDeptDisplay)}</dd>` : ''}
      </div>
      <div class="pm-audit__cell">
        <dt class="pm-audit__label">Менеджер</dt>
        <dd class="pm-audit__value${isManagerEmpty ? ' pm-audit__value--empty' : ''}">${escapeHtml(managerDisplay)}</dd>
      </div>
      <div class="pm-audit__cell">
        <dt class="pm-audit__label">Согласующий</dt>
        <dd class="pm-audit__value${isApproverEmpty ? ' pm-audit__value--empty' : ''}">${escapeHtml(approverDisplay)}</dd>
      </div>
      <div class="pm-audit__cell">
        <dt class="pm-audit__label">Дата создания</dt>
        <dd class="pm-audit__value">${escapeHtml(createdDate)}</dd>
      </div>
    </dl>
    </details>
    ${
      historyText
        ? `<div class="pm-history">
            <span class="pm-history__label">История делегирований</span>
            <p class="pm-history__text">${escapeHtml(historyText)}</p>
          </div>`
        : ''
    }
    ${renderStageRoute(item, stageInfo)}
  </section>`;

  const html = `<div class="purchase-modal__content">${kpiHtml}${attentionHtml}${heroHtml}${detailsHtml}${auditHtml}</div>`;

  const viewBody = document.getElementById('view-body');
  if (viewBody) {
    viewBody.innerHTML = html;
    if (wasOpen) {
      viewBody.classList.remove('is-refreshing');
      void viewBody.offsetWidth;
      viewBody.classList.add('is-refreshing');
    }
  }

  const detailsCollapse = document.querySelector('#view-body [data-details-collapse]');
  const detailsWrap = document.querySelector('#view-body [data-details-collapse-wrap]');
  const detailsBody = document.querySelector('#view-body [data-details-body]');
  if (detailsCollapse && detailsWrap && detailsBody) {
    detailsCollapse.addEventListener('click', () => {
      const collapsed = !detailsWrap.classList.contains('is-collapsed');
      detailsWrap.classList.toggle('is-collapsed', collapsed);
      detailsCollapse.setAttribute('aria-expanded', String(!collapsed));
      detailsCollapse.textContent = collapsed ? 'Развернуть' : 'Свернуть';
      detailsBody.setAttribute('aria-hidden', String(collapsed));
      if ('inert' in detailsBody) detailsBody.inert = collapsed;
    });
  }

  const posListEl = document.querySelector('#view-body [data-details-body]');
  const posPageButtons = document.querySelectorAll('#view-body [data-pos-page]');
  if (posPageButtons.length) {
    posPageButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const pages = Math.max(1, Math.ceil(viewPosRowsCache.length / VIEW_POS_PER_PAGE));
        viewPosPage = Math.max(
          0,
          Math.min(pages - 1, viewPosPage + Number(btn.getAttribute('data-pos-page'))),
        );
        if (posListEl) {
          posListEl.innerHTML = viewPosRowsCache
            .slice(viewPosPage * VIEW_POS_PER_PAGE, (viewPosPage + 1) * VIEW_POS_PER_PAGE)
            .join('');
        }
        const info = document.querySelector('#view-body .pm-pos-pager__info');
        if (info) info.textContent = `${viewPosPage + 1} / ${pages}`;
        document.querySelectorAll('#view-body [data-pos-page]').forEach((b) => {
          const dir = Number(b.getAttribute('data-pos-page'));
          b.disabled = dir < 0 ? viewPosPage === 0 : viewPosPage >= pages - 1;
        });
      });
    });
  }

  const titleEl = document.getElementById('view-title');
  if (titleEl) titleEl.textContent = headerTitle;
  const statusEl = document.getElementById('view-status');
  if (statusEl) statusEl.textContent = `${stageCode} · ${stageName}`;
  const stepEl = document.getElementById('view-stage-step');
  if (stepEl) stepEl.textContent = stepText;

  const progressEl = document.getElementById('view-stage-progress');
  if (progressEl) {
    progressEl.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8]
      .map(
        (n) =>
          `<span class="${isCancelledStage ? 'is-cancelled' : n <= progressCount ? 'is-filled' : ''}" aria-hidden="true"></span>`,
      )
      .join('');
    progressEl.removeAttribute('aria-hidden');
    progressEl.setAttribute('role', 'progressbar');
    progressEl.setAttribute('aria-valuemin', '0');
    progressEl.setAttribute('aria-valuemax', '8');
    progressEl.setAttribute('aria-valuenow', String(progressCount));
    progressEl.setAttribute(
      'aria-valuetext',
      isCancelledStage ? 'Отменено' : `${stageCode} · ${stageName}`,
    );
    progressEl.setAttribute('aria-label', `Прогресс по стадиям: ${stageName}`);
  }

  const dialog = document.getElementById('view-modal-content');
  if (dialog) dialog.style.setProperty('--purchase-modal-accent', stageColor);

  const liveRegion = ensureViewLiveRegion();
  if (liveRegion) liveRegion.textContent = `${headerTitle}. ${stageName}`;

  renderViewMenu(item);
  renderViewFiles(item, { stageCodeNum, isCancelledStage });
  renderViewActions(item);
  updateViewNav(item);
  syncViewFooter();

  if (viewOverlay) {
    viewOverlay.onclick = (event) => {
      if (event.target === viewOverlay) closeViewModal();
    };
  }

  if (typeof openModal === 'function') {
    if (wasOpen) {
      if (viewOverlay) {
        viewOverlay.style.display = 'flex';
        if (typeof syncModalLock === 'function') syncModalLock();
      }
    } else {
      openModal('modal-view', document.activeElement);
    }
  } else if (viewOverlay) {
    viewOverlay.style.display = 'flex';
  }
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

function viewNavEntries() {
  const slides = Array.from(document.querySelectorAll('#app-container .carousel__item'));
  if (slides.length) {
    return slides.map((slide) => Number(slide.dataset.id)).filter((n) => !Number.isNaN(n));
  }
  return Array.from(document.querySelectorAll('#app-container tr[data-id]'))
    .map((row) => Number(row.dataset.id))
    .filter((n) => !Number.isNaN(n));
}

function updateViewNav(item) {
  const staleCounter =
    document.getElementById('view-nav-counter') ||
    document.querySelector('.purchase-modal__nav-counter');
  if (staleCounter) staleCounter.remove();
  const entries = viewNavEntries();
  const canStep =
    entries.length > 1 && entries.some((entryId) => String(entryId) === String(item.id));
  const prev = document.getElementById('view-nav-prev');
  const next = document.getElementById('view-nav-next');
  if (prev) prev.disabled = !canStep;
  if (next) next.disabled = !canStep;
}

function viewShiftPurchase(dir) {
  const entries = viewNavEntries();
  if (entries.length < 2) return;
  const idx = entries.findIndex((entryId) => String(entryId) === String(activePurchaseId));
  if (idx < 0) return;
  const targetIdx = (idx + dir + entries.length) % entries.length;
  const slides = document.querySelectorAll('#app-container .carousel__item');
  if (slides.length) {
    const container = document.getElementById('app-container');
    if (container && typeof container._novaStep === 'function' && Math.abs(dir) === 1) {
      container._novaStep(dir);
    } else {
      const dots = document.querySelectorAll('#app-container .carousel-dot');
      if (dots[targetIdx]) dots[targetIdx].click();
    }
  }
  openViewModal(entries[targetIdx]);
}

window.openViewModal = openViewModal;
window.viewShiftPurchase = viewShiftPurchase;
window.viewRunCardAction = viewRunCardAction;
