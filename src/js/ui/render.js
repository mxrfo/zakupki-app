// js/ui/render.js — Рендер карточек и таблицы

function getManagedDeptIds() {
  let d = (currentUser && currentUser.UF_DEPARTMENT) || [];
  if (!Array.isArray(d)) d = d ? [d] : [];
  let ids = d.map(String);
  if (currentRole === 'head' && simulatedHeadDeptId) ids = [simulatedHeadDeptId];
  return ids;
}

function getUserDeptIds() {
  let d = (currentUser && currentUser.UF_DEPARTMENT) || [];
  if (!Array.isArray(d)) d = d ? [d] : [];
  let ids = d.map(String);
  if (ids.length === 0) {
    Object.keys(settings.deptHeads || {}).forEach((k) => {
      if (String(settings.deptHeads[k]) === String(currentUser.ID)) ids.push(String(k));
    });
    Object.keys(settings.deptManagers || {}).forEach((k) => {
      if (String(settings.deptManagers[k]) === String(currentUser.ID)) ids.push(String(k));
    });
  }
  if (
    ids.length === 0 &&
    (currentRole === 'admin' || currentRole === 'econ') &&
    settings.visibleDepts &&
    settings.visibleDepts.length
  )
    ids = settings.visibleDepts.map(String);
  return ids;
}

function isDeptHeadForItem(item) {
  if (currentRole === 'admin') return true;
  const deptVal = item[actualFields.dept];
  const deptId = Array.isArray(deptVal) ? deptVal[0] : deptVal;
  if (!deptId) return false;
  if (currentRole === 'head' && getManagedDeptIds().includes(String(deptId))) return true;
  if (settings.deptHeads[deptId] === String(currentUser.ID)) return true;
  const deptObj = departments.find((d) => String(d.ID) === String(deptId));
  if (deptObj && String(deptObj.UF_HEAD) === String(currentUser.ID)) return true;
  return false;
}

function isDataAlreadySent(item, stName) {
  return (
    stName.includes('загрузка') ||
    stName.includes('обработка') ||
    stName.includes('ожидание') ||
    stName.includes('получение') ||
    stName.includes('исполн') ||
    stName.includes('успех')
  );
}

function isInvoiceApproved(item) {
  if (actualFields.approvedInvoice && item[actualFields.approvedInvoice]) {
    return ['Y', 'y', 'true', '1', true].includes(item[actualFields.approvedInvoice]);
  }
  return Boolean(approvedInvoices[item.id]);
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  const activeBtn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
  if (activeBtn) activeBtn.classList.add('active');
  document.querySelectorAll('.mobile-nav-btn').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tab);
  });
  updateScreenTitle();
  render();
}

function updateScreenTitle() {
  const title = document.getElementById('app-screen-title');
  if (!title) return;
  const tabTitles = {
    my_requests: 'Мои запросы',
    inbox: 'Входящие',
    all: 'Все закупки',
  };
  const label = tabTitles[activeTab] || 'Закупки';
  title.textContent = `${label} — ${currentView === 'table' ? 'Таблица' : 'Карточки'}`;
}

let _searchDebounceTimer = null;
function onSearchChange(val) {
  clearTimeout(_searchDebounceTimer);
  _searchDebounceTimer = setTimeout(() => {
    searchQuery = String(val || '')
      .toLowerCase()
      .trim();
    render();
  }, 300);
}

function changeSort(val) {
  currentSort = val;
  render();
}

function switchView(view) {
  currentView = view;
  const gridBtn = document.getElementById('view-btn-grid');
  const tableBtn = document.getElementById('view-btn-table');
  if (gridBtn) gridBtn.classList.toggle('active', view === 'grid');
  if (tableBtn) tableBtn.classList.toggle('active', view === 'table');
  updateScreenTitle();
  render();
}

function render() {
  const container = document.getElementById('app-container');
  if (!container) return;
  container.innerHTML = '';
  if (activeTab === 'settings') return;
  if (!currentUser || !currentUser.ID) return;
  const isAdminUI = currentRole === 'admin';
  const isEconUI = isAdminUI || currentRole === 'econ';
  const isMgrUI = isAdminUI || currentRole === 'manager';
  const isHeadUI = isAdminUI || currentRole === 'head';
  let funnelItems = items.filter((i) => String(i.categoryId) === String(currentCategoryId));
  if (isTestMode) {
    funnelItems = funnelItems.filter(
      (i) =>
        String(i.createdBy) === String(currentUser.ID) &&
        i.xmlId &&
        String(i.xmlId).startsWith('TEST_APP_'),
    );
  }
  let filtered = [];
  if (activeTab === 'my_requests') {
    filtered = funnelItems.filter((i) => String(i.createdBy) === String(currentUser.ID));
  } else if (activeTab === 'inbox') {
    filtered = funnelItems.filter((i) => {
      const st = spStages[i.stageId];
      if (!st) return false;
      const stName = String(st.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      if (stName.includes('создание')) return false;
      if (isAdminUI) return true;
      if (
        isEconUI &&
        (stName.includes('согласование') ||
          stName.includes('обработка') ||
          stName.includes('ожидание'))
      )
        return true;
      const deptId = String(
        Array.isArray(i[actualFields.dept]) ? i[actualFields.dept][0] : i[actualFields.dept] || '',
      );
      if (
        isHeadUI &&
        getManagedDeptIds().includes(deptId) &&
        (stName.includes('согласование') ||
          stName.includes('корректировк') ||
          stName.includes('сбор данных') ||
          stName.includes('загрузка') ||
          stName.includes('обработка') ||
          stName.includes('ожидание') ||
          stName.includes('получение'))
      )
        return true;
      if (
        isMgrUI &&
        (stName.includes('сбор данных') ||
          stName.includes('загрузка') ||
          stName.includes('согласование') ||
          stName.includes('корректировк'))
      ) {
        const mgrVal = i[actualFields.manager];
        const mgrIds = Array.isArray(mgrVal) ? mgrVal : mgrVal ? [mgrVal] : [];
        if (mgrIds.some((id) => String(id) === String(currentUser.ID))) return true;
        if (settings.deptManagers[deptId] === String(currentUser.ID)) return true;
        if (settings.deptHeads[deptId] === String(currentUser.ID)) return true;
        const deptObj = departments.find((d) => String(d.ID) === String(deptId));
        if (deptObj && String(deptObj.UF_HEAD) === String(currentUser.ID)) return true;
        return false;
      }
      return false;
    });
  } else if (activeTab === 'all') {
    if (isAdminUI || isEconUI) {
      filtered = funnelItems;
    } else {
      const userDeptIds = getUserDeptIds();
      filtered = funnelItems.filter((i) => {
        const deptVal = i[actualFields.dept];
        const deptId = Array.isArray(deptVal) ? deptVal[0] : deptVal;
        return deptId && userDeptIds.includes(String(deptId));
      });
    }
  }
  if (searchQuery) {
    filtered = filtered.filter((i) => {
      const shortTitle = String(i[actualFields.shortDesc] || i.title || '').toLowerCase();
      const creator = String(userNames[i.createdBy] || '').toLowerCase();
      const deptName = String(getDisplayValue(i, actualFields.dept, 'dept') || '').toLowerCase();
      return (
        shortTitle.includes(searchQuery) ||
        creator.includes(searchQuery) ||
        deptName.includes(searchQuery)
      );
    });
  }
  if (currentSort !== 'default') {
    filtered.sort((a, b) => {
      if (currentSort === 'deadline_asc') {
        const dateA = a[actualFields.deadlineZakup]
          ? new Date(a[actualFields.deadlineZakup]).getTime()
          : Infinity;
        const dateB = b[actualFields.deadlineZakup]
          ? new Date(b[actualFields.deadlineZakup]).getTime()
          : Infinity;
        return (isNaN(dateA) ? Infinity : dateA) - (isNaN(dateB) ? Infinity : dateB);
      }
      if (currentSort === 'date_desc')
        return (new Date(b.createdTime).getTime() || 0) - (new Date(a.createdTime).getTime() || 0);
      if (currentSort === 'amount_desc') return calculateTotalAmount(b) - calculateTotalAmount(a);
      if (currentSort === 'amount_asc') return calculateTotalAmount(a) - calculateTotalAmount(b);
      return 0;
    });
  } else {
    filtered.sort((a, b) => {
      const idxA = customOrder.indexOf(a.id);
      const idxB = customOrder.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return b.id - a.id;
    });
  }
  if (filtered.length === 0) {
    container.innerHTML = `
			<div class="empty-state">
				<div class="empty-state-icon" aria-hidden="true">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
						<polyline points="14 2 14 8 20 8"/>
						<line x1="16" y1="13" x2="8" y2="13"/>
						<line x1="16" y1="17" x2="8" y2="17"/>
						<polyline points="10 9 9 9 8 9"/>
					</svg>
				</div>
				<h3 class="empty-state-title">${searchQuery ? 'По запросу ничего не найдено' : 'Пока нет закупок'}</h3>
				<p class="empty-state-desc">${searchQuery ? 'Попробуйте изменить поисковый запрос.' : 'Создайте первый запрос на закупку — он появится здесь.'}</p>
				${
          searchQuery
            ? ''
            : `<button class="btn btn-primary" type="button" onclick="openCreateModal()">
					<svg class="btn-icon-left" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
					Создать запрос
				</button>`
        }
			</div>`;
    return;
  }
  if (currentView === 'grid') {
    container.className = 'purchase-carousel';
    container.innerHTML = `
      <div class="carousel">
        <button class="carousel-arrow carousel-arrow--prev" type="button" aria-label="Предыдущая закупка">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
        </button>
        <div class="carousel__viewport" role="region" aria-label="Список закупок" tabindex="0">
          <div class="carousel__track"></div>
        </div>
        <div class="carousel__dots" role="tablist" aria-label="Выбор закупки">
          <div class="carousel__dots-track"></div>
        </div>
        <button class="carousel-arrow carousel-arrow--next" type="button" aria-label="Следующая закупка">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
        </button>
      </div>
      <p class="carousel__empty" hidden>По вашему запросу ничего не найдено</p>`;
    const track = container.querySelector('.carousel__track');
    renderGrid(track, filtered, isAdminUI, isEconUI, isMgrUI);
    initializePurchaseCarousel(container);
  } else {
    container.className = 'table-view';
    renderTable(container, filtered, isAdminUI, isEconUI, isMgrUI);
  }
  if (purchaseListHasMore) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className =
      currentView === 'grid' ? 'btn btn-secondary btn-load-more' : 'btn btn-secondary';
    more.textContent = 'Показать ещё';
    more.addEventListener('click', loadMorePurchases);
    container.appendChild(more);
  }
}

function isInvoiceProcessingStage(stName) {
  return (
    stName.includes('обработка входящего счета') || stName.includes('обработка входного счета')
  );
}

function getPurchaseCardStatus(stName) {
  if (stName.includes('создание')) return 'created';
  if (isInvoiceProcessingStage(stName)) return 'invoice-proc';
  if (stName.includes('загрузка')) return 'invoice-in';
  if (stName.includes('сбор данных')) return 'collect';
  if (stName.includes('корректировк')) return 'correction';
  if (isReceiptStage(stName)) return 'delivery';
  if (stName.includes('согласование')) return 'approval';
  if (stName.includes('успех') || stName.includes('исполн') || stName.includes('выполн'))
    return 'done';
  if (stName.includes('провал') || stName.includes('отмен')) return 'cancelled';
  return 'other';
}

function isReceiptStage(stName) {
  return (
    stName.includes('достав') ||
    (stName.includes('ожидани') && stName.includes('получ')) ||
    (stName.includes('получени') && stName.includes('заказ'))
  );
}

function initializePurchaseCarousel(container) {
  const viewport = container.querySelector('.carousel__viewport');
  const track = container.querySelector('.carousel__track');
  const dots = container.querySelector('.carousel__dots');
  const dotsTrack = container.querySelector('.carousel__dots-track');
  const previous = container.querySelector('.carousel-arrow--prev');
  const next = container.querySelector('.carousel-arrow--next');
  const empty = container.querySelector('.carousel__empty');
  const slides = Array.from(track.children);

  empty.hidden = slides.length > 0;
  viewport.hidden = slides.length === 0;
  dots.hidden = slides.length < 2;
  previous.hidden = slides.length < 2;
  next.hidden = slides.length < 2;
  if (!slides.length) {
    previous.disabled = true;
    next.disabled = true;
    return;
  }

  const dotNodes = slides.map((slide, index) => {
    const dot = document.createElement('button');
    dot.className = 'carousel-dot';
    dot.type = 'button';
    dot.setAttribute('role', 'tab');
    dot.setAttribute('aria-label', `Закупка ${index + 1} из ${slides.length}`);
    dot.addEventListener('click', () => goTo(index));
    dotsTrack.appendChild(dot);
    return dot;
  });
  let activeIndex = Math.max(
    0,
    slides.findIndex((slide) => Number(slide.dataset.id) === Number(activePurchaseId)),
  );
  let programmaticUntil = 0;
  let scrollFrame = 0;
  let lastWheelAt = 0;

  function syncDots() {
    const total = dotNodes.length;
    const windowSize = Math.min(7, total);
    const start = Math.max(0, Math.min(activeIndex - 3, total - windowSize));
    const end = start + windowSize;
    const windowWidth = dots.clientWidth;
    const first = dotNodes[start];
    const last = dotNodes[end - 1];
    const minOffset = first.offsetLeft + first.offsetWidth / 2 - windowWidth / 2;
    const maxOffset = last.offsetLeft + last.offsetWidth / 2 - windowWidth / 2;
    const active = dotNodes[activeIndex];
    const centered = active.offsetLeft + active.offsetWidth / 2 - windowWidth / 2;
    const offset = Math.max(minOffset, Math.min(centered, maxOffset));
    dotsTrack.style.transform = `translateX(${-offset}px)`;

    dotNodes.forEach((dot, index) => {
      dot.style.setProperty('--dist', String(Math.abs(index - activeIndex)));
      dot.tabIndex = index === activeIndex ? 0 : -1;
      dot.setAttribute('aria-hidden', String(index < start || index >= end));
      if (index === activeIndex) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
  }

  function setActive(index) {
    activeIndex = Math.max(0, Math.min(index, slides.length - 1));
    activePurchaseId = Number(slides[activeIndex].dataset.id);
    slides.forEach((slide, slideIndex) => {
      const isActive = slideIndex === activeIndex;
      slide.classList.toggle('is-active', isActive);
      slide.inert = !isActive;
      slide.setAttribute('aria-hidden', String(!isActive));
    });
    syncDots();
    previous.disabled = activeIndex === 0;
    next.disabled = activeIndex === slides.length - 1;
  }

  function goTo(index, behavior) {
    const targetIndex = Math.max(0, Math.min(index, slides.length - 1));
    const slide = slides[targetIndex];
    const scrollBehavior =
      behavior ||
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
    programmaticUntil = performance.now() + (scrollBehavior === 'smooth' ? 700 : 60);
    const left = slide.offsetLeft + slide.offsetWidth / 2 - viewport.clientWidth / 2;
    viewport.scrollTo({ left, behavior: scrollBehavior });
    setActive(targetIndex);
  }

  slides.forEach((slide) => {
    const card = slide.querySelector('.purchase-card');
    const surface = card.querySelector('.purchase-card__surface');
    surface.addEventListener('click', (event) => {
      if (!slide.classList.contains('is-active')) return;
      const selection = window.getSelection();
      if (selection && selection.toString().trim()) return;
      event.stopPropagation();
      openViewModal(Number(card.dataset.id));
    });
    card.addEventListener('keydown', (event) => {
      if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      openViewModal(Number(card.dataset.id));
    });

    const railHit = card.querySelector('.purchase-card__rail-hit');
    if (railHit) {
      railHit.addEventListener('click', (event) => {
        event.stopPropagation();
        card.classList.toggle('is-rail-open');
      });
      railHit.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        card.classList.toggle('is-rail-open');
      });
    }
  });

  previous.addEventListener('click', () => goTo(activeIndex - 1));
  next.addEventListener('click', () => goTo(activeIndex + 1));
  viewport.addEventListener('scroll', () => {
    if (performance.now() < programmaticUntil || scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      const center = viewport.scrollLeft + viewport.clientWidth / 2;
      let closestIndex = 0;
      let closestDistance = Infinity;
      slides.forEach((slide, index) => {
        const distance = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - center);
        if (distance < closestDistance) {
          closestIndex = index;
          closestDistance = distance;
        }
      });
      if (closestIndex !== activeIndex) setActive(closestIndex);
    });
  });
  viewport.addEventListener(
    'wheel',
    (event) => {
      const delta = event.deltaY || event.deltaX;
      if (Math.abs(delta) < 1) return;
      event.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt < 350) return;
      lastWheelAt = now;
      goTo(activeIndex + (delta > 0 ? 1 : -1));
    },
    { passive: false },
  );
  container.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      container.querySelectorAll('.purchase-card.is-rail-open').forEach((card) => {
        card.classList.remove('is-rail-open');
      });
      return;
    }
    if (event.target.matches('input, select, textarea, [contenteditable="true"]')) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const targetIndex = Math.max(0, activeIndex - 1);
      goTo(targetIndex);
      if (event.target.closest('.carousel-dot')) dotNodes[targetIndex].focus();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      const targetIndex = Math.min(slides.length - 1, activeIndex + 1);
      goTo(targetIndex);
      if (event.target.closest('.carousel-dot')) dotNodes[targetIndex].focus();
    }
  });
  setActive(activeIndex);
  requestAnimationFrame(() => {
    goTo(activeIndex, 'auto');
    requestAnimationFrame(() => dotsTrack.classList.add('is-animated'));
  });
}

function isTerminalStage(stName) {
  return (
    stName.includes('успех') ||
    stName.includes('провал') ||
    stName.includes('отмен') ||
    stName.includes('исполн') ||
    stName.includes('выполн') ||
    stName.includes('заверш')
  );
}

function hasBeenSentToWork(item, stName) {
  const taskId = item[actualFields.taskVyborSotr];
  const hasTask = taskId && String(taskId).match(/^\d+$/);
  const mgrVal = item[actualFields.manager];
  const hasManager = Array.isArray(mgrVal) ? mgrVal.length > 0 : !!mgrVal;
  return !!(hasTask || hasManager);
}

const PURCHASE_ACTION_ICONS = {
  approve:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  question:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5"/><path d="M12 17h.01"/></svg>',
  reject:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
};

function purchaseCardActionButton(item, type, title, action) {
  const safeId = parseInt(item.id, 10);
  return `<button type="button" class="purchase-card__action purchase-card__action--${type}" title="${title}" aria-label="${title}" onclick="event.stopPropagation(); openActionModal(${safeId}, '${action}')">${PURCHASE_ACTION_ICONS[type]}</button>`;
}

function tableActionButton(item, type, title, action) {
  const safeId = parseInt(item.id, 10);
  return `<button type="button" class="table-action-icon table-action-icon--${type}" title="${title}" aria-label="${title}" onclick="event.stopPropagation(); openActionModal(${safeId}, '${action}')">${PURCHASE_ACTION_ICONS[type]}</button>`;
}

function approvalButtonsTable(item) {
  return (
    tableActionButton(item, 'approve', 'Согласовать', 'approve_terms') +
    tableActionButton(item, 'question', 'На доработку', 'send_to_rework') +
    tableActionButton(item, 'reject', 'Отклонить', 'reject_terms')
  );
}

function invoiceButtonsTable(item) {
  const isApproved = isInvoiceApproved(item);
  const action = isApproved ? 'confirm_payment' : 'approve_invoice';
  const title = isApproved ? 'Подтвердить оплату' : 'Утвердить счёт';
  return (
    tableActionButton(item, 'approve', title, action) +
    tableActionButton(item, 'reject', 'Отклонить счёт', 'reject_invoice')
  );
}

function approvalButtonsCard(item) {
  return (
    purchaseCardActionButton(item, 'approve', 'Согласовать', 'approve_terms') +
    purchaseCardActionButton(item, 'question', 'На доработку', 'send_to_rework') +
    purchaseCardActionButton(item, 'reject', 'Отклонить', 'reject_terms')
  );
}

function invoiceButtonsCard(item) {
  const isApproved = isInvoiceApproved(item);
  const action = isApproved ? 'confirm_payment' : 'approve_invoice';
  const title = isApproved ? 'Подтвердить оплату' : 'Утвердить счёт';

  return (
    purchaseCardActionButton(item, 'approve', title, action) +
    purchaseCardActionButton(item, 'reject', 'Отклонить счёт', 'reject_invoice')
  );
}

const CLOCK_ICON = `<svg class="icon-clock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" title="Отложено"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
const ALERT_TRIANGLE_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

function renderGrid(container, filtered, isAdminUI, isEconUI, isMgrUI) {
  const isHeadUI = isAdminUI || currentRole === 'head';
  const fragment = document.createDocumentFragment();
  const nowMs = Date.now();
  filtered.forEach((item, index) => {
    try {
      const safeId = parseInt(item.id, 10);
      const stage = spStages[item.stageId] || { name: 'Неизвестно', color: '#64748b' };
      const stName = String(stage.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      const isCreator = String(item.createdBy) === String(currentUser.ID);
      const stageColor = /^#[0-9a-fA-F]{3,8}$/.test(String(stage.color || ''))
        ? stage.color
        : '#64748b';
      const postponeDate = item[actualFields.postponeDate];
      const postponeMs = postponeDate ? new Date(postponeDate).getTime() : NaN;
      const isPostponed = !isNaN(postponeMs) && postponeMs > nowMs;
      const currentTotalAmount = Number(calculateTotalAmount(item)) || 0;
      const crmApprovedAmount = actualFields.approvedAmount && item[actualFields.approvedAmount];
      const savedAmountRaw =
        crmApprovedAmount !== undefined && crmApprovedAmount !== null && crmApprovedAmount !== ''
          ? Number(crmApprovedAmount) / 100
          : approvedAmounts[item.id];
      const savedAmount = savedAmountRaw !== undefined ? Number(savedAmountRaw) : undefined;
      const isAmountChanged =
        savedAmount !== undefined &&
        !isNaN(savedAmount) &&
        Math.abs(savedAmount - currentTotalAmount) > 0.009;
      const dataSent = isDataAlreadySent(item, stName);
      const canDelegate = !isAdminUI && isDeptHeadForItem(item);
      const mgrVal2 = item[actualFields.manager];
      const hasMgr = Array.isArray(mgrVal2) ? mgrVal2.length > 0 : !!mgrVal2;
      const hasCompactCardActions =
        stName.includes('согласование условий') || isInvoiceProcessingStage(stName);
      let buttonsHtml = '';
      if (isCreator && stName.includes('создание') && !hasBeenSentToWork(item, stName)) {
        buttonsHtml += `<button class="btn btn-primary btn-full" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_work')" title="Отправить в работу">В работу</button>`;
        buttonsHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
        buttonsHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="event.stopPropagation(); deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
      } else if (isCreator && stName.includes('создание') && hasBeenSentToWork(item, stName)) {
        buttonsHtml += `<span class="purchase-card__pill purchase-card__pill--disabled" role="status">Отправлено в работу</span>`;
      }
      if (isCreator && isReceiptStage(stName)) {
        buttonsHtml += `<button class="btn btn-primary btn-full" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_receipt')" title="Подтвердить получение">Подтвердить</button>`;
      }
      if (activeTab === 'inbox') {
        if (isMgrUI && stName.includes('сбор данных') && !dataSent) {
          buttonsHtml += `<button class="btn btn-full btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})">Заполнить</button>`;
        }
        if ((isMgrUI || isHeadUI) && stName.includes('корректировк') && !dataSent) {
          buttonsHtml += `<button class="btn btn-full btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})">Исправить данные</button>`;
        }
        if (isMgrUI && stName.includes('загрузка')) {
          buttonsHtml += `<button class="btn btn-full btn-dark" onclick="event.stopPropagation(); openUploadModal(${safeId})">Загрузить счет</button>`;
        }
        if (isEconUI && stName.includes('согласование условий')) {
          buttonsHtml += approvalButtonsCard(item);
        }
        if (isEconUI && isInvoiceProcessingStage(stName)) {
          buttonsHtml += invoiceButtonsCard(item);
        }
      }
      if (canDelegate && hasMgr && !isTerminalStage(stName) && !hasCompactCardActions) {
        buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openDelegateModal(${safeId})">Делегировать</button>`;
      }
      const hasApprovalDataEdit =
        activeTab === 'inbox' &&
        isMgrUI &&
        stName.includes('согласование') &&
        !stName.includes('обработка');
      const hasApprovalDelegate =
        canDelegate && hasMgr && !isTerminalStage(stName) && hasCompactCardActions;
      let adminActionsHtml = '';
      if (isAdminUI) {
        adminActionsHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
        if (isPostponed)
          adminActionsHtml += `<button class="action-icon-btn" title="Снять отложку" onclick="event.stopPropagation(); openActionModal(${safeId}, 'remove_postpone')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/><line x1="4" y1="4" x2="20" y2="20"/></svg></button>`;
        if (!stName.includes('создание'))
          adminActionsHtml += `<button class="action-icon-btn" title="Откатить" onclick="event.stopPropagation(); rollbackItem(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg></button>`;
        if (hasMgr && !isTerminalStage(stName))
          adminActionsHtml += `<button class="action-icon-btn" title="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
        adminActionsHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
      }
      if (hasApprovalDataEdit) {
        adminActionsHtml += `<button class="action-icon-btn" title="Изменить данные" aria-label="Изменить данные" onclick="event.stopPropagation(); openDataModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      }
      if (hasApprovalDelegate) {
        adminActionsHtml += `<button class="action-icon-btn" title="Делегировать" aria-label="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
      }
      const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup]);
      const amount = escapeHtml(formatMoney(currentTotalAmount));
      const shortDesc = escapeHtml(getShortDesc(item));
      const fileInfo = getFileInfo(item, actualFields.fileInvoice);
      const econComment = escapeHtml(cleanText(item[actualFields.comment]));
      const creatorDept = escapeHtml(userDepts[item.createdBy] || '—');
      const isInvoiceStageOrLater =
        stName.includes('загрузка') ||
        stName.includes('обработка') ||
        stName.includes('ожидание') ||
        stName.includes('получение') ||
        stName.includes('исполнено') ||
        stName.includes('успех');
      const canSeeInvoice = !(
        activeTab === 'all' &&
        currentRole !== 'admin' &&
        currentRole !== 'econ'
      );
      const showInvoice = !!(
        fileInfo &&
        isSafeHttpUrl(fileInfo.url) &&
        isInvoiceStageOrLater &&
        canSeeInvoice
      );
      const cardStatus = getPurchaseCardStatus(stName);
      const slide = document.createElement('div');
      slide.className = 'carousel__item';
      slide.dataset.id = safeId;
      slide.setAttribute('role', 'group');
      slide.setAttribute('aria-roledescription', 'слайд');
      slide.setAttribute('aria-label', `${index + 1} из ${filtered.length}`);
      const card = document.createElement('article');
      card.className = 'purchase-card';
      card.dataset.id = safeId;
      card.dataset.status = cardStatus;
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', `Закупка №${safeId}: ${stage.name || 'Неизвестно'}`);
      if (cardStatus === 'other') card.style.setProperty('--pc-stage-color', stageColor);
      const isFullView = activeTab === 'inbox';
      const safeFileName = showInvoice
        ? escapeHtml(
            fileInfo.name.length > 15 ? fileInfo.name.substring(0, 12) + '...' : fileInfo.name,
          )
        : '—';
      const safeFileUrl = showInvoice ? escapeHtml(fileInfo.url) : '';
      const safeStageName = escapeHtml(stage.name || 'Неизвестно');
      const actionClass =
        {
          created: 'created',
          approval: 'approval',
          'invoice-in': 'upload',
          'invoice-proc': 'invoice-proc',
          collect: 'collect',
          correction: 'correction',
          delivery: 'delivery',
          other: 'other',
        }[cardStatus] || 'other';
      const sectionName = escapeHtml(getDisplayValue(item, actualFields.section, 'enum') || '—');
      const directionName = escapeHtml(
        getDisplayValue(item, actualFields.direction, 'enum') || '—',
      );
      const shortDept = escapeHtml(getDeptShort(item));
      const createdDate = new Date(item.createdTime);
      const headingDate = isNaN(createdDate.getTime())
        ? '—'
        : escapeHtml(createdDate.toLocaleDateString('ru-RU'));
      const invoiceHtml =
        showInvoice && cardStatus === 'invoice-proc'
          ? `<a class="purchase-card__invoice-link" href="${safeFileUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"><span>Счёт</span><span>${safeFileName}</span></a>`
          : '';
      const ownerHtml =
        isFullView && currentRole !== 'manager'
          ? `<div class="purchase-card__owner"><span class="purchase-card__owner-label">Заказчик</span><span class="purchase-card__owner-value">${creatorDept}</span></div>`
          : '';
      const invoiceMetaHtml =
        ownerHtml && invoiceHtml
          ? `<div class="purchase-card__invoice-meta">${ownerHtml}${invoiceHtml}</div>`
          : `${ownerHtml}${invoiceHtml}`;
      card.innerHTML = `
        ${isAdminUI || hasApprovalDataEdit || hasApprovalDelegate ? `<button class="purchase-card__rail-hit" type="button" aria-label="Показать дополнительные действия"></button><nav class="purchase-card__side-panel" aria-label="Дополнительные действия">${adminActionsHtml}</nav>` : ''}
        <div class="purchase-card__surface"></div>
        <div class="purchase-card__amount"><span class="purchase-card__amount-label">Сумма</span><span class="purchase-card__amount-value">${amount}</span></div>
        <h2 class="purchase-card__heading">ЗАКУПКА №${safeId}<br>${shortDept} ОТ<br>${headingDate}</h2>
        <div class="purchase-card__status">${safeStageName}${isPostponed ? ` ${CLOCK_ICON}` : ''}</div>
        <section class="purchase-card__details" aria-label="Раздел и направление">
          <div class="purchase-card__detail-column"><span class="purchase-card__detail-label">Раздел</span><span class="purchase-card__detail-value">${sectionName}</span></div>
          <span class="purchase-card__detail-divider" aria-hidden="true"></span>
          <div class="purchase-card__detail-column"><span class="purchase-card__detail-label">Направление</span><span class="purchase-card__detail-value">${directionName}</span></div>
        </section>
        <div class="purchase-card__deadline"><span class="purchase-card__hourglass" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg></span><span><span class="purchase-card__deadline-label">Срок</span><span class="purchase-card__deadline-value">${deadlineDisplay}</span></span></div>
        ${invoiceMetaHtml}
        <div class="purchase-card__equipment">${shortDesc}</div>
        ${buttonsHtml && actionClass ? `<div class="purchase-card__actions purchase-card__actions--${actionClass}${actionClass === 'approval' ? ' purchase-card__approval-actions' : ''}">${buttonsHtml}</div>` : ''}
        ${isFullView && econComment ? `<div class="purchase-card__comment">${econComment}</div>` : ''}
        ${isFullView && isAmountChanged ? `<div class="purchase-card__warning">${ALERT_TRIANGLE_ICON} Сумма изменена: ${escapeHtml(formatMoney(savedAmount))} → ${escapeHtml(formatMoney(currentTotalAmount))}</div>` : ''}
      `;
      slide.appendChild(card);
      fragment.appendChild(slide);
    } catch (err) {
      console.error('Ошибка рендера:', err, item);
      logAction(`Ошибка рендера ID ${item && item.id}: ${err.message}`, 'error');
    }
  });
  container.appendChild(fragment);
}

function renderTable(container, filtered, isAdminUI, isEconUI, isMgrUI) {
  const isHeadUI = isAdminUI || currentRole === 'head';
  const nowMs = Date.now();
  const tableRole =
    currentRole === 'admin'
      ? 'admin'
      : currentRole === 'econ'
        ? 'economist'
        : currentRole === 'manager' || currentRole === 'head'
          ? 'manager'
          : 'creator';
  const roleColumns = {
    admin: [
      ['name', 'Название'],
      ['status', 'Статус'],
      ['creator', 'Заказчик / Отдел'],
      ['executor', 'Исполнитель'],
      ['amount', 'Сумма'],
      ['deadline', 'Срок'],
      ['direction', 'Раздел / направление'],
      ['actions', 'Действия'],
      ['admin', 'Админ'],
    ],
    economist: [
      ['name', 'Название'],
      ['direction', 'Раздел / направление'],
      ['description', 'Что нужно закупить'],
      ['amount', 'Сумма закупки'],
      ['actions', 'Действие'],
      ['deadline', 'Срок закупки'],
      ['status', 'Стадия'],
      ['invoice', 'Копия счёта'],
      ['paymentDeadline', 'Срок оплаты'],
    ],
    creator: [
      ['name', 'Название'],
      ['creator', 'Кем создан'],
      ['manager', 'Менеджер'],
      ['actions', 'Действие'],
      ['status', 'Стадия'],
      ['description', 'Что нужно закупить'],
      ['paymentDate', 'Дата оплаты'],
      ['deadline', 'Срок закупки'],
    ],
    manager: [
      ['name', 'Название'],
      ['creator', 'Кто создал запрос'],
      ['manager', 'Менеджер'],
      ['status', 'Стадия'],
      ['description', 'Что нужно закупить'],
      ['paymentDate', 'Дата оплаты'],
      ['paymentDeadline', 'Крайний срок оплаты'],
      ['actions', 'Действие'],
    ],
  };
  const columns = roleColumns[tableRole];
  const headerHtml = columns
    .map(([key, label]) => {
      const className =
        key === 'actions'
          ? ' class="actions-cell col-actions"'
          : key === 'admin'
            ? ' class="actions-cell col-admin"'
            : ` class="col-${key}"`;
      return `<th${className}>${label}</th>`;
    })
    .join('');
  container.dataset.role = tableRole;
  let html = `<table class="data-table data-table--${tableRole}"><thead><tr>${headerHtml}</tr></thead><tbody>`;
  filtered.forEach((item, index) => {
    const safeId = parseInt(item.id, 10);
    const stage = spStages[item.stageId] || { name: 'Неизвестно', color: '#64748b' };
    const stName = String(stage.name || '')
      .toLowerCase()
      .replace(/ё/g, 'е');
    const isCreator = String(item.createdBy) === String(currentUser.ID);
    const stageColor = /^#[0-9a-fA-F]{3,8}$/.test(String(stage.color || ''))
      ? stage.color
      : '#64748b';
    const currentTotalAmount = Number(calculateTotalAmount(item)) || 0;
    const deptName = escapeHtml(getDisplayValue(item, actualFields.dept, 'dept'));
    const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup]);
    const createdDateDisplay = getDeadlineDisplay(item.createdTime, false);
    const creatorInfo = getCreatorInfo(item);
    const creatorName = escapeHtml(creatorInfo.name || '—');
    const creatorDept = escapeHtml(creatorInfo.dept || userDepts[item.createdBy] || '—');
    const managerRaw = item[actualFields.manager];
    const managerIds = Array.isArray(managerRaw) ? managerRaw : managerRaw ? [managerRaw] : [];
    const managerName = escapeHtml(managerIds.map((id) => userNames[id] || id).join(', ') || '—');
    const econCommentRaw = cleanText(item[actualFields.comment]);
    const econComment = escapeHtml(econCommentRaw);
    const dataSent = isDataAlreadySent(item, stName);
    const combinedDir = cleanText(resolveCombinedDir(item) || '');
    const combinedDirParts = combinedDir.split(/\s*\/\s*/, 2);
    const sectionValue = getDisplayValue(item, actualFields.section, 'enum');
    const directionValue = getDisplayValue(item, actualFields.direction, 'enum');
    const sectionText =
      sectionValue && sectionValue !== '—' ? sectionValue : combinedDirParts[0] || '—';
    const directionText =
      directionValue && directionValue !== '—' ? directionValue : combinedDirParts[1] || '—';
    const sectionDirectionText = `<div class="table-direction"><span class="table-direction__section">Раздел · ${escapeHtml(sectionText)}</span><strong class="table-direction__value">${escapeHtml(directionText)}</strong></div>`;
    const description = escapeHtml(getShortDesc(item) || '—');
    const paymentDateDisplay = getDeadlineDisplay(item[actualFields.paymentDate], false);
    const paymentDeadlineDisplay = getDeadlineDisplay(item[actualFields.deadlinePay]);
    const invoiceInfo = getFileInfo(item, actualFields.fileInvoice);
    const invoiceCell = invoiceInfo
      ? invoiceInfo.url && isSafeHttpUrl(invoiceInfo.url)
        ? `<a class="table-file-link" href="${escapeHtml(invoiceInfo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(invoiceInfo.name)}</a>`
        : escapeHtml(invoiceInfo.name)
      : '—';
    const canDelegate = !isAdminUI && isDeptHeadForItem(item);
    const postponeDate = item[actualFields.postponeDate];
    const postponeMs = postponeDate ? new Date(postponeDate).getTime() : NaN;
    const isPostponed = !isNaN(postponeMs) && postponeMs > nowMs;
    let buttonsHtml = '';
    if (isCreator && stName.includes('создание') && !hasBeenSentToWork(item, stName)) {
      buttonsHtml += `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_work')">В работу</button>`;
      buttonsHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      buttonsHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="event.stopPropagation(); deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
    } else if (isCreator && stName.includes('создание') && hasBeenSentToWork(item, stName)) {
      buttonsHtml += `<button class="btn btn-sm btn-disabled-state" disabled>✓ Отправлено</button>`;
    }
    if (isCreator && isReceiptStage(stName)) {
      buttonsHtml += `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_receipt')">Подтвердить</button>`;
    }
    if (activeTab === 'inbox') {
      if (isMgrUI && stName.includes('сбор данных') && !dataSent) {
        buttonsHtml += `<button class="btn btn-sm btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})">Заполнить</button>`;
      }
      if ((isMgrUI || isHeadUI) && stName.includes('корректировк') && !dataSent) {
        buttonsHtml += `<button class="btn btn-sm btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})">Исправить данные</button>`;
      }
      if (isMgrUI && stName.includes('согласование') && !stName.includes('обработка')) {
        buttonsHtml += `<button type="button" class="table-action-icon table-action-icon--edit" title="Изменить данные" aria-label="Изменить данные" onclick="event.stopPropagation(); openDataModal(${safeId})"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      }
      if (isMgrUI && stName.includes('загрузка')) {
        buttonsHtml += `<button class="btn btn-sm btn-dark" onclick="event.stopPropagation(); openUploadModal(${safeId})">Загрузить счет</button>`;
      }
      if (isEconUI && stName.includes('согласование условий')) {
        buttonsHtml += approvalButtonsTable(item);
      }
      if (isEconUI && isInvoiceProcessingStage(stName)) {
        buttonsHtml += invoiceButtonsTable(item);
        if (invoiceInfo && invoiceInfo.url && isSafeHttpUrl(invoiceInfo.url)) {
          buttonsHtml += `<a class="table-action-download" href="${escapeHtml(invoiceInfo.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Скачать счёт</a>`;
        }
      }
    }
    const mgrValT = item[actualFields.manager];
    const hasMgrT = Array.isArray(mgrValT) ? mgrValT.length > 0 : !!mgrValT;
    if (canDelegate && hasMgrT && !isTerminalStage(stName)) {
      buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openDelegateModal(${safeId})">Делегировать</button>`;
    }
    let adminHtml = '';
    if (isAdminUI) {
      adminHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      if (!stName.includes('создание'))
        adminHtml += `<button class="action-icon-btn" title="Откатить" onclick="event.stopPropagation(); rollbackItem(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg></button>`;
      if (hasMgrT && !isTerminalStage(stName))
        adminHtml += `<button class="action-icon-btn" title="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
      adminHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
    }
    const commentIcon = econCommentRaw
      ? `<span class="comment-icon" title="${econComment}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg></span>`
      : '';
    const clockIcon = isPostponed ? CLOCK_ICON : '';
    const safeStageName = escapeHtml(stage.name || 'Неизвестно');
    const stageCell = `<span class="note-badge" style="background:${stageColor}">${safeStageName}</span>`;
    const cells = {
      name: `<td class="col-name"><div class="clickable-title table-purchase-name" onclick="openViewModal(${safeId})"><span class="table-purchase-number">Закупка №${safeId}</span><span class="table-purchase-date">от ${createdDateDisplay}</span>${commentIcon || clockIcon ? `<span class="table-purchase-icons">${commentIcon}${clockIcon}</span>` : ''}</div></td>`,
      status: `<td class="col-status">${stageCell}</td>`,
      creator: `<td class="col-creator"><div class="text-bold">${creatorName}</div><div class="text-muted-small">${creatorDept}</div></td>`,
      executor: `<td class="col-executor">${deptName}</td>`,
      manager: `<td class="col-manager">${managerName}</td>`,
      amount: `<td class="col-amount"><span class="table-amount-pill">${escapeHtml(formatMoney(currentTotalAmount))}</span></td>`,
      deadline: `<td class="col-deadline">${deadlineDisplay}</td>`,
      paymentDate: `<td class="col-payment-date">${paymentDateDisplay}</td>`,
      paymentDeadline: `<td class="col-payment-deadline">${paymentDeadlineDisplay}</td>`,
      direction: `<td class="col-direction">${sectionDirectionText}</td>`,
      description: `<td class="col-description">${description}</td>`,
      invoice: `<td class="col-invoice">${invoiceCell}</td>`,
      actions: `<td class="actions-cell col-actions"><div class="btn-group table-action-group">${buttonsHtml || '<span class="text-muted-small">—</span>'}</div></td>`,
      admin: `<td class="actions-cell col-admin"><div class="btn-group">${adminHtml}</div></td>`,
    };
    html += `<tr style="--i:${index}">${columns
      .map(([key, label]) => cells[key].replace('<td ', `<td data-label="${escapeHtml(label)}" `))
      .join('')}</tr>`;
  });
  html += `</tbody></table>`;
  container.innerHTML = html;
}
