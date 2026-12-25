// js/ui/render.js — Рендер карточек и таблицы

let tablePage = 0;
const TABLE_PAGE_SIZE = 8;

// ── Правила вкладок и кнопок ──────────────────────────
// Helpers намеренно чистые: работают только через ctx и не читают глобальный
// state, потому что тесты запускают их в vm-песочнице (tests/tab-visibility.test.js).
// ctx: { currentUser, currentRole, spStages, settings, departments, actualFields, tab }.

function itemVisibleInTab(tab, item, ctx) {
  const context = ctx || {};
  const user = context.currentUser || {};
  const actual = context.actualFields || {};
  const settingsRef = context.settings || {};
  if (!item) return false;
  // createdBy может быть техническим пользователем: реального заказчика
  // приложение берёт из маппинга actualFields.creator (см. getCreatorInfo).
  const creatorValue = actual.creator ? item[actual.creator] : null;
  const creatorIds = Array.isArray(creatorValue)
    ? creatorValue
    : creatorValue
      ? [creatorValue]
      : [];
  const isCreator =
    String(item.createdBy) === String(user.ID) ||
    creatorIds.some((id) => String(id) === String(user.ID));
  if (tab === 'my_requests') return isCreator;

  const stage = context.spStages ? context.spStages[item.stageId] : null;
  if (!stage) return false;

  const stageName = String(stage.name || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const role = context.currentRole || '';
  const isAdmin = role === 'admin';
  const isEcon = role === 'econ';
  const isHead = role === 'head';
  const isManager = role === 'manager';
  const hasNeedle = (needles) => needles.some((needle) => stageName.includes(needle));

  let deptIds = Array.isArray(user.UF_DEPARTMENT)
    ? user.UF_DEPARTMENT
    : user.UF_DEPARTMENT
      ? [user.UF_DEPARTMENT]
      : [];
  deptIds = deptIds.map(String);
  if (isHead && context.simulatedHeadDeptId) deptIds = [String(context.simulatedHeadDeptId)];
  if (deptIds.length === 0) {
    Object.keys(settingsRef.deptHeads || {}).forEach((key) => {
      if (String(settingsRef.deptHeads[key]) === String(user.ID)) deptIds.push(String(key));
    });
    Object.keys(settingsRef.deptManagers || {}).forEach((key) => {
      if (String(settingsRef.deptManagers[key]) === String(user.ID)) deptIds.push(String(key));
    });
  }
  if (deptIds.length === 0 && (isAdmin || isEcon) && Array.isArray(settingsRef.visibleDepts)) {
    deptIds = settingsRef.visibleDepts.map(String);
  }

  const rawDept = actual.dept ? item[actual.dept] : null;
  const firstDept = Array.isArray(rawDept) ? rawDept[0] : rawDept;
  const itemDeptId = firstDept === undefined || firstDept === null ? '' : String(firstDept);
  const ownsDept = Boolean(itemDeptId) && deptIds.includes(itemDeptId);
  const isDeptHead =
    Boolean(itemDeptId) &&
    (String((settingsRef.deptHeads || {})[itemDeptId]) === String(user.ID) ||
      (context.departments || []).some(
        (dept) => String(dept.ID) === itemDeptId && String(dept.UF_HEAD) === String(user.ID),
      ));
  const isCreationStage = stageName.includes('создание');
  const taskVyborRaw = actual.taskVyborSotr ? item[actual.taskVyborSotr] : null;
  const hasTaskVybor = Boolean(taskVyborRaw && String(taskVyborRaw).match(/^\d+$/));
  const mgrValueRaw = actual.manager ? item[actual.manager] : null;
  const mgrIdsAll = Array.isArray(mgrValueRaw) ? mgrValueRaw : mgrValueRaw ? [mgrValueRaw] : [];
  const hasAssignedMgr = mgrIdsAll.some((id) => parseInt(id, 10) > 0);
  const isDirectlyAssignedManager = mgrIdsAll.some((id) => String(id) === String(user.ID));
  const isSentToWorkAwaitingExecutor = isCreationStage && hasTaskVybor && !hasAssignedMgr;
  const isAssignedManager = (() => {
    if (isDirectlyAssignedManager) return true;
    if (String((settingsRef.deptManagers || {})[itemDeptId]) === String(user.ID)) return true;
    return isDeptHead;
  })();

  const paymentConfirmed = actual.paymentDate
    ? Boolean(String(item[actual.paymentDate] || '').trim())
    : false;
  // На стадии получения заказа оплата уже состоялась по смыслу процесса, а поле
  // «Дата оплаты» может быть не заполнено: действие «Подтвердить оплату» двигает
  // только стадию. Без этого менеджер не видит заказ во «Входящих».
  const isReceiptOrderStage =
    (stageName.includes('ожидани') && stageName.includes('получ')) ||
    (stageName.includes('получени') && stageName.includes('заказ'));
  const paymentSettled = paymentConfirmed || isReceiptOrderStage;

  const hasSupplierComparisonForEcon = (() => {
    if (!stageName.includes('корректировк')) return false;
    if (actual.needOtherSuppliers) {
      const isTruthyFlag = (val) => {
        if (val === true || val === 1) return true;
        if (Array.isArray(val)) return val.some(isTruthyFlag);
        const norm = String(val === undefined || val === null ? '' : val)
          .trim()
          .toLowerCase();
        return norm === 'y' || norm === '1' || norm === 'true';
      };
      if (!isTruthyFlag(item[actual.needOtherSuppliers])) return false;
    }
    const scField = actual.supplierComparison;
    if (!scField) return false;
    let raw = item[scField];
    while (Array.isArray(raw)) {
      raw = raw.find((entry) => entry !== '' && entry !== null && entry !== undefined);
    }
    if (!raw) return false;
    let parsed = raw;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return false;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return false;
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    return parsed.status === 'sent' || parsed.status === 'selected';
  })();

  if (tab === 'all') {
    if (stageName.includes('создание')) return false;
    if (isAdmin || isEcon) return true;
    return ownsDept;
  }

  if (tab === 'inbox') {
    if (isCreationStage) {
      if (!isSentToWorkAwaitingExecutor) return false;
      const allowSelfClaim = settingsRef.allowSelfClaim !== false;
      if (isAdmin) return true;
      if (isHead) return ownsDept || isDeptHead;
      if (!allowSelfClaim) return false;
      if (isManager || role === 'employee') return ownsDept || isAssignedManager;
      if (isEcon) return ownsDept;
      return false;
    }
    if (isAdmin) return true;
    if (isEcon) {
      return (
        stageName.includes('согласование условий') ||
        stageName.includes('обработка входящего счета') ||
        stageName.includes('обработка входного счета') ||
        hasSupplierComparisonForEcon
      );
    }
    if (isHead) {
      return (
        (ownsDept || isDeptHead) &&
        hasNeedle([
          'согласование',
          'корректировк',
          'сбор данных',
          'загрузка',
          'обработка',
          'ожидание',
          'получение',
        ])
      );
    }
    if (isManager || (role === 'employee' && isDirectlyAssignedManager)) {
      if (
        !hasNeedle([
          'сбор данных',
          'согласование',
          'загрузка',
          'обработка',
          'корректировк',
          'достав',
          'ожидан',
          'получени',
        ])
      ) {
        return false;
      }
      if (hasNeedle(['достав', 'ожидан', 'получени'])) {
        return (
          paymentSettled && (isManager ? ownsDept || isAssignedManager : isDirectlyAssignedManager)
        );
      }
      return isManager ? ownsDept || isAssignedManager : isDirectlyAssignedManager;
    }
    return false;
  }

  return false;
}

function purchaseActionFlags(item, ctx) {
  const context = ctx || {};
  const target = item || {};
  const user = context.currentUser || {};
  const actual = context.actualFields || {};
  const stage = context.spStages ? context.spStages[target.stageId] : null;
  const stageName = String((stage && stage.name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');

  const role = context.currentRole || '';
  const tab = typeof context.tab === 'string' ? context.tab : '';
  const isAdmin = role === 'admin';
  const isEcon = role === 'econ';
  const isHead = role === 'head';
  const isManager = role === 'manager';
  const isEconRole = isAdmin || isEcon;
  // createdBy может быть техническим пользователем: реального заказчика
  // приложение берёт из маппинга actualFields.creator (см. getCreatorInfo).
  const creatorValue = actual.creator ? target[actual.creator] : null;
  const creatorIds = Array.isArray(creatorValue)
    ? creatorValue
    : creatorValue
      ? [creatorValue]
      : [];
  const isCreator =
    String(target.createdBy) === String(user.ID) ||
    creatorIds.some((id) => String(id) === String(user.ID));

  const isCreation = stageName.includes('создание');
  const isCollection = stageName.includes('сбор данных');
  const isTermsApproval = stageName.includes('согласование') && !stageName.includes('обработка');
  const isInvoiceUpload = stageName.includes('загрузка');
  const isInvoiceProcessing =
    stageName.includes('обработка входящего счета') ||
    stageName.includes('обработка входного счета');
  const isDeliveryStage =
    stageName.includes('достав') ||
    (stageName.includes('ожидани') && stageName.includes('получ')) ||
    (stageName.includes('получени') && stageName.includes('заказ'));

  const paymentConfirmed = actual.paymentDate
    ? Boolean(String(target[actual.paymentDate] || '').trim())
    : false;
  // На стадии получения заказа оплата уже состоялась по смыслу процесса, а поле
  // «Дата оплаты» может быть не заполнено: действие «Подтвердить оплату» двигает
  // только стадию. Иначе менеджер никогда не назначит доставку, а создатель не
  // подтвердит получение.
  const isReceiptOrderStage =
    (stageName.includes('ожидани') && stageName.includes('получ')) ||
    (stageName.includes('получени') && stageName.includes('заказ'));
  const paymentSettled = paymentConfirmed || isReceiptOrderStage;

  const deliveryDate = actual.deliveryDate ? target[actual.deliveryDate] : null;
  const deliveryPlace = actual.deliveryPlace ? target[actual.deliveryPlace] : null;
  const deliveryPlaceRaw = Array.isArray(deliveryPlace)
    ? deliveryPlace.filter(Boolean).join(', ')
    : String(deliveryPlace || '');
  const deliveryPlaceClean = deliveryPlaceRaw.replace(/\s*\[Доставлено\]\s*/gi, ' ').trim();
  const deliveryAssigned =
    Boolean(String(deliveryDate || '').trim()) && Boolean(deliveryPlaceClean);
  const deliveryArrivedRaw = actual.deliveryArrived ? target[actual.deliveryArrived] : null;
  const deliveryArrived =
    deliveryAssigned &&
    (deliveryArrivedRaw === true ||
      deliveryArrivedRaw === 'Y' ||
      deliveryArrivedRaw === '1' ||
      deliveryArrivedRaw === 1 ||
      /\[Доставлено\]/i.test(deliveryPlaceRaw));

  const settingsRef = context.settings || {};
  let userDeptIds = Array.isArray(user.UF_DEPARTMENT)
    ? user.UF_DEPARTMENT
    : user.UF_DEPARTMENT
      ? [user.UF_DEPARTMENT]
      : [];
  userDeptIds = userDeptIds.map(String);
  if (isHead && context.simulatedHeadDeptId) userDeptIds = [String(context.simulatedHeadDeptId)];
  if (userDeptIds.length === 0) {
    Object.keys(settingsRef.deptHeads || {}).forEach((key) => {
      if (String(settingsRef.deptHeads[key]) === String(user.ID)) userDeptIds.push(String(key));
    });
    Object.keys(settingsRef.deptManagers || {}).forEach((key) => {
      if (String(settingsRef.deptManagers[key]) === String(user.ID)) userDeptIds.push(String(key));
    });
  }
  const rawDept = actual.dept ? target[actual.dept] : null;
  const firstDept = Array.isArray(rawDept) ? rawDept[0] : rawDept;
  const itemDeptId = firstDept === undefined || firstDept === null ? '' : String(firstDept);
  const ownsDept = Boolean(itemDeptId) && userDeptIds.includes(itemDeptId);
  const isDeptHead =
    Boolean(itemDeptId) &&
    ((isHead && ownsDept) ||
      String((settingsRef.deptHeads || {})[itemDeptId]) === String(user.ID) ||
      (context.departments || []).some(
        (dept) => String(dept.ID) === itemDeptId && String(dept.UF_HEAD) === String(user.ID),
      ));

  const taskId = actual.taskVyborSotr ? target[actual.taskVyborSotr] : null;
  const hasTaskVybor = Boolean(taskId && String(taskId).match(/^\d+$/));
  const managerValue = actual.manager ? target[actual.manager] : null;
  const managerIds = Array.isArray(managerValue)
    ? managerValue
    : managerValue
      ? [managerValue]
      : [];
  const hasAssignedManager = managerIds.some((id) => parseInt(id, 10) > 0);
  const isDirectlyAssignedManager = managerIds.some((id) => String(id) === String(user.ID));
  const isSelfAssignedManager = role === 'employee' && isDirectlyAssignedManager;
  const hasBeenSentToWork = Boolean(hasTaskVybor || hasAssignedManager);
  const sentToWorkPending = isCreation && hasBeenSentToWork;
  const isAwaitingExecutor = isCreation && hasTaskVybor && !hasAssignedManager;
  const isDraft =
    typeof isDraftPurchase === 'function'
      ? isDraftPurchase(target)
      : /(?:^|_)DRAFT(?:_|$)/i.test(String(target.xmlId || ''));

  // manager в «Все» не получает менеджерских кнопок; head получает их именно в «Все».
  // В «Мои запросы» workflow-кнопки (заполнить, исправить, сравнить, счёт,
  // согласование, доставка) остаются только админу: остальные работают с ними
  // во «Входящих», а в «Моих» видят лишь действия создателя.
  const workflowAllowed =
    isAdmin ||
    ((isManager || isSelfAssignedManager) && tab !== 'all' && tab !== 'my_requests') ||
    ((isHead || isEcon) && tab !== 'my_requests');
  const canFillData =
    isAdmin ||
    ((isManager || isSelfAssignedManager) && tab !== 'all') ||
    (isHead && (tab === 'all' || tab === ''));
  const canUploadInvoice =
    isAdmin || ((isManager || isSelfAssignedManager) && tab !== 'all') || isHead;
  const canManageDelivery =
    workflowAllowed &&
    (isAdmin || ((isManager || isSelfAssignedManager) && tab !== 'all') || isHead) &&
    isDeliveryStage &&
    paymentSettled;

  const allowSelfClaim = settingsRef.allowSelfClaim !== false;
  return {
    sendToWork:
      isCreator &&
      isCreation &&
      (tab === '' || tab === 'my_requests') &&
      !hasBeenSentToWork &&
      !isDraft,
    sentToWorkPending,
    takeInWork:
      allowSelfClaim &&
      isAwaitingExecutor &&
      tab !== 'my_requests' &&
      tab !== 'all' &&
      (isAdmin || ownsDept || isDeptHead),
    assignExecutor:
      isAwaitingExecutor && tab !== 'my_requests' && tab !== 'all' && (isAdmin || isDeptHead),
    isSelfAssignedManager,
    isDraft,
    confirmReceipt:
      (isCreator || isAdmin) && deliveryAssigned && deliveryArrived && isDeliveryStage,
    fillData: workflowAllowed && canFillData && isCollection,
    uploadInvoice: workflowAllowed && canUploadInvoice && isInvoiceUpload,
    approveTerms: workflowAllowed && isEconRole && isTermsApproval,
    processInvoice: workflowAllowed && isEconRole && isInvoiceProcessing,
    manageDelivery: canManageDelivery && !deliveryArrived,
    markDeliveryArrived: canManageDelivery && deliveryAssigned && !deliveryArrived,
    cancelDelivery: canManageDelivery && deliveryAssigned && !deliveryArrived,
    // Кнопка подтверждения не показывается создателю, пока менеджер не отметит,
    // что доставка фактически прибыла.
    receiptPending: isCreator && isDeliveryStage && (!deliveryAssigned || !deliveryArrived),
    correctData:
      workflowAllowed &&
      (isAdmin || isManager || isSelfAssignedManager || isHead) &&
      stageName.includes('корректировк'),
    compareSuppliers:
      workflowAllowed &&
      (isManager || isSelfAssignedManager || isEconRole) &&
      stageName.includes('корректировк'),
    deliveryAssigned,
    deliveryArrived,
  };
}

function buildDeliveryUpdate(item, delivery, ctx) {
  const context = ctx || {};
  const actual = context.actualFields || {};
  const payload = delivery || {};
  // Объект создаём конструктором из принимающего realm: helper запускается в vm,
  // а тест сравнивает результат через assert.deepEqual (strict, сверяет прототипы).
  const fields =
    payload && payload.constructor && payload.constructor !== Array
      ? new payload.constructor()
      : {};
  const termKey = actual.deliveryDate;
  const placeKey = actual.deliveryPlace;

  if (
    termKey &&
    String(payload.term === undefined || payload.term === null ? '' : payload.term).trim()
  ) {
    fields[termKey] = payload.term;
  }
  if (
    placeKey &&
    String(payload.place === undefined || payload.place === null ? '' : payload.place).trim()
  ) {
    fields[placeKey] = payload.place;
  }

  // Никогда не двигаем стадию: модалка доставки пишет только срок и место.
  return fields;
}

function buildRulesContext(tab) {
  return {
    currentUser,
    currentRole,
    spStages,
    settings,
    departments,
    actualFields,
    tab: typeof tab === 'string' ? tab : activeTab,
    simulatedHeadDeptId: typeof simulatedHeadDeptId !== 'undefined' ? simulatedHeadDeptId : '',
  };
}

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

function isSupplierComparisonRequested(item) {
  if (!item || !actualFields || !actualFields.needOtherSuppliers) return false;
  const value = item[actualFields.needOtherSuppliers];
  const checker =
    window.SupplierComparison && window.SupplierComparison.isSupplierComparisonRequested;
  if (typeof checker === 'function') return checker(value);
  if (value === true || value === 1) return true;
  if (value === false || value === 0 || value === null || value === undefined || value === '')
    return false;
  if (Array.isArray(value))
    return value.some(
      (entry) =>
        String(entry).trim().toLowerCase() === 'y' ||
        String(entry) === '1' ||
        String(entry).trim().toLowerCase() === 'true',
    );
  return ['y', '1', 'true'].includes(String(value).trim().toLowerCase());
}

function readSupplierComparisonForRender(item) {
  if (
    !item ||
    !actualFields ||
    !actualFields.supplierComparison ||
    !item[actualFields.supplierComparison]
  ) {
    return null;
  }
  const sc = window.SupplierComparison;
  if (!sc || !sc.readSupplierComparison) return null;
  const raw = sc.normalizeCrmValue
    ? sc.normalizeCrmValue(item[actualFields.supplierComparison])
    : item[actualFields.supplierComparison];
  const result = sc.readSupplierComparison(raw);
  return result && result.ok ? result.value : null;
}

function hasSavedSupplierComparison(item) {
  if (
    !item ||
    !actualFields ||
    !actualFields.supplierComparison ||
    !item[actualFields.supplierComparison]
  ) {
    return false;
  }
  const sc = window.SupplierComparison;
  const raw =
    sc && sc.normalizeCrmValue
      ? sc.normalizeCrmValue(item[actualFields.supplierComparison])
      : item[actualFields.supplierComparison];
  if (typeof raw === 'string' && !raw.trim()) return false;
  if (Array.isArray(raw) && !raw.length) return false;
  // Malformed saved data still exposes View so the user gets an explicit error.
  return true;
}

function novaBtnIcon(name, extraClass) {
  if (typeof window === 'undefined' || !window.NovaIcons) return '';
  return window.NovaIcons.icon(name, 14, extraClass || 'ico');
}

// Единый пункт меню «…» (иконка NovaIcons + подпись) для 2D-карточки, таблицы и 3D-дока —
// визуально и по иконкам совпадает с .pm-menu__item в drawer (view.js).
function renderAdminMenuItem(iconName, label, onclick, variant) {
  const toneClass = variant === 'danger' ? ' is-danger' : variant === 'info' ? ' is-info' : '';
  const safeLabel = escapeHtml(label);
  return `<button type="button" class="pm-menu__item${toneClass}" role="menuitem" title="${safeLabel}" aria-label="${safeLabel}" onclick="${onclick}">${novaBtnIcon(iconName)}<span>${safeLabel}</span></button>`;
}

// В 2D (карточка и таблица) доступ только к edit/select: просмотр
// сохранённого сравнения здесь не рендерим, он живёт в buildPurchaseActions.
function renderSupplierComparisonActions(item, safeId, isEconUI, isMgrUI) {
  if (!isSupplierComparisonRequested(item)) return '';
  let buttons = '';
  const comparison = readSupplierComparisonForRender(item);
  if (isMgrUI) {
    buttons += `<button type="button" class="btn btn-sm btn-info purchase-card__btn--info" title="Сравнить поставщиков" onclick="event.stopPropagation(); openSupplierComparison(${safeId}, 'edit')">${novaBtnIcon('arrow-down-up', 'purchase-card__btn-icon--info')}<span>Сравнить поставщиков</span></button>`;
  }
  if (
    isEconUI &&
    comparison &&
    (comparison.status === 'sent' || comparison.status === 'selected')
  ) {
    buttons += `<button type="button" class="btn btn-sm btn-success purchase-card__btn--approve" title="Выбрать поставщиков" onclick="event.stopPropagation(); openSupplierComparisonSelection(${safeId})">${novaBtnIcon('check', 'purchase-card__btn-icon--approve')}<span>Выбрать поставщиков</span></button>`;
  }
  return buttons;
}

let _surfaceTransitionTimer = 0;

function activeWorkspaceSurface() {
  const stage = document.getElementById('nova-stage');
  const container = document.getElementById('app-container');
  const isThreeD =
    currentView === 'grid' &&
    !document.body.classList.contains('nova-2d-view') &&
    !document.body.classList.contains('nova-table-view') &&
    !document.body.classList.contains('nova-empty');
  return isThreeD && stage ? stage : container;
}

function animateSurfaceTransition(kind, applyFn, instant) {
  const enterClass = kind === 'view' ? 'is-view-entering' : 'is-tab-entering';
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  clearTimeout(_surfaceTransitionTimer);
  const stage = document.getElementById('nova-stage');
  const container = document.getElementById('app-container');
  [stage, container].forEach((el) => {
    if (el) el.classList.remove('is-surface-leaving', 'is-view-entering', 'is-tab-entering');
  });

  const finish = () => {
    applyFn();
    const target = activeWorkspaceSurface();
    if (!target || reduced) return;
    target.classList.remove('is-surface-leaving', 'is-view-entering', 'is-tab-entering');
    void target.offsetWidth;
    target.classList.add(enterClass);
    const cleanup = () => target.classList.remove(enterClass);
    target.addEventListener('animationend', cleanup, { once: true });
    setTimeout(cleanup, 320);
  };

  if (instant || reduced) {
    finish();
    return;
  }

  const leaving = activeWorkspaceSurface();
  if (leaving) leaving.classList.add('is-surface-leaving');
  _surfaceTransitionTimer = window.setTimeout(() => {
    if (leaving) leaving.classList.remove('is-surface-leaving');
    finish();
  }, 115);
}

const VALID_MAIN_TABS = new Set(['my_requests', 'inbox', 'all']);

function syncActiveTabUI(tab) {
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tab);
  });
  document.querySelectorAll('.mobile-nav-btn, .tab-chip').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tab);
  });
}

function switchTab(tab, instant) {
  if (!VALID_MAIN_TABS.has(tab)) return;
  if (activeTab === tab && !instant) {
    syncActiveTabUI(activeTab);
    return;
  }
  activeTab = tab;
  syncActiveTabUI(tab);
  animateSurfaceTransition(
    'tab',
    () => {
      tablePage = 0;
      updateScreenTitle();
      render();
    },
    Boolean(instant),
  );
}

function updateScreenTitle() {
  const title = document.getElementById('app-screen-title');
  if (!title) return;
  const tabTitles = {
    my_requests: 'Мои запросы',
    inbox: 'Входящие',
    all: 'Все запросы',
  };
  const label = tabTitles[activeTab] || 'Закупки';
  title.textContent = label;
}

let _searchDebounceTimer = null;
function onSearchChange(val) {
  clearTimeout(_searchDebounceTimer);
  _searchDebounceTimer = setTimeout(() => {
    searchQuery = String(val || '')
      .toLowerCase()
      .trim();
    tablePage = 0;
    render();
  }, 300);
}

function changeSort(val) {
  currentSort = val || 'default';
  try {
    localStorage.setItem('purchase_sort_1088', currentSort);
  } catch (e) {}
  tablePage = 0;
  syncSortControl();
  render();
}

function syncSortControl() {
  if (typeof document === 'undefined') return;
  const sel = document.getElementById('sort-select');
  if (!sel || typeof currentSort === 'undefined') return;
  if (sel.value !== currentSort) sel.value = currentSort;
}

function getItemDeadlineTime(item) {
  const field =
    typeof actualFields !== 'undefined' && actualFields ? actualFields.deadlineZakup : '';
  const raw = field && item ? item[field] : '';
  if (!raw) return Infinity;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : Infinity;
}

function getItemCreatedTime(item) {
  if (!item) return 0;
  const raw = item.createdTime || item.begindate || '';
  const ts = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(ts) ? ts : Number(item.id) || 0;
}

function getItemStageOrder(item) {
  if (!item) return 99;
  if (
    typeof window !== 'undefined' &&
    window.NovaData &&
    typeof window.NovaData.getNovaStageMeta === 'function'
  ) {
    const meta = window.NovaData.getNovaStageMeta(item);
    const m = /^ST-0*(\d+)/i.exec(String((meta && meta.code) || ''));
    if (m) return Number(m[1]);
  }
  if (typeof spStagesSorted !== 'undefined' && Array.isArray(spStagesSorted)) {
    const idx = spStagesSorted.findIndex((s) => s && String(s.id) === String(item.stageId));
    if (idx >= 0) return idx + 1;
  }
  return 99;
}

function sortPurchasesList(list, sortKey) {
  const key = sortKey || 'default';
  const order = typeof customOrder !== 'undefined' && Array.isArray(customOrder) ? customOrder : [];
  const stagesMap = typeof spStages !== 'undefined' ? spStages : null;
  list.sort((a, b) => {
    if (key === 'urgent') {
      const closedA = isClosedPurchase(a, stagesMap) ? 1 : 0;
      const closedB = isClosedPurchase(b, stagesMap) ? 1 : 0;
      if (closedA !== closedB) return closedA - closedB;
      const dA = getItemDeadlineTime(a);
      const dB = getItemDeadlineTime(b);
      if (dA !== dB) return dA - dB;
      const stDiff = getItemStageOrder(a) - getItemStageOrder(b);
      if (stDiff !== 0) return stDiff;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    }
    if (key === 'deadline_asc') {
      const closedA = isClosedPurchase(a, stagesMap) ? 1 : 0;
      const closedB = isClosedPurchase(b, stagesMap) ? 1 : 0;
      if (closedA !== closedB) return closedA - closedB;
      const dA = getItemDeadlineTime(a);
      const dB = getItemDeadlineTime(b);
      if (dA !== dB) return dA - dB;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    }
    if (key === 'deadline_desc') {
      const dA = getItemDeadlineTime(a);
      const dB = getItemDeadlineTime(b);
      const vA = dA === Infinity ? -Infinity : dA;
      const vB = dB === Infinity ? -Infinity : dB;
      if (vA !== vB) return vB - vA;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    }
    if (key === 'stage_asc') {
      const diff = getItemStageOrder(a) - getItemStageOrder(b);
      return diff !== 0 ? diff : (Number(b.id) || 0) - (Number(a.id) || 0);
    }
    if (key === 'stage_desc') {
      const closedA = isClosedPurchase(a, stagesMap) ? 1 : 0;
      const closedB = isClosedPurchase(b, stagesMap) ? 1 : 0;
      if (closedA !== closedB) return closedA - closedB;
      const diff = getItemStageOrder(b) - getItemStageOrder(a);
      return diff !== 0 ? diff : (Number(b.id) || 0) - (Number(a.id) || 0);
    }
    if (key === 'date_desc') {
      const diff = getItemCreatedTime(b) - getItemCreatedTime(a);
      return diff !== 0 ? diff : (Number(b.id) || 0) - (Number(a.id) || 0);
    }
    if (key === 'date_asc') {
      const diff = getItemCreatedTime(a) - getItemCreatedTime(b);
      return diff !== 0 ? diff : (Number(a.id) || 0) - (Number(b.id) || 0);
    }
    if (key === 'amount_desc') return calculateTotalAmount(b) - calculateTotalAmount(a);
    if (key === 'amount_asc') return calculateTotalAmount(a) - calculateTotalAmount(b);
    const idxA = order.indexOf(a.id);
    const idxB = order.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  });
  return list;
}

function getAdaptiveTablePageSize() {
  if (typeof TABLE_PAGE_SIZE === 'number' && TABLE_PAGE_SIZE > 0 && TABLE_PAGE_SIZE !== 8) {
    return TABLE_PAGE_SIZE;
  }
  const configured =
    typeof settings !== 'undefined' && settings ? parseInt(settings.tablePageSize, 10) : NaN;
  if (Number.isFinite(configured) && configured >= 5 && configured <= 50) {
    return configured;
  }
  return 10;
}

let _lastRenderedTablePageSize = 0;
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  let _tableResizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(_tableResizeTimer);
    _tableResizeTimer = setTimeout(() => {
      if (typeof currentView !== 'undefined' && currentView !== 'table') return;
      const nextSize = getAdaptiveTablePageSize();
      if (_lastRenderedTablePageSize && nextSize !== _lastRenderedTablePageSize) {
        if (typeof render === 'function') render();
      }
    }, 180);
  });
}

function isClosedPurchase(item, stagesMap) {
  if (!item) return false;
  const stages = stagesMap || (typeof spStages !== 'undefined' ? spStages : null);
  const stage = stages && item.stageId ? stages[item.stageId] : null;
  const stName = String((stage && stage.name) || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  if (stName) return isTerminalStage(stName);
  return /:(SUCCESS|FAIL)$/i.test(String(item.stageId || ''));
}

function syncHideClosedControl() {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('hide-closed-btn');
  if (!btn) return;
  const showClosed = typeof hideClosedPurchases !== 'undefined' && !hideClosedPurchases;
  btn.classList.toggle('is-active', showClosed);
  btn.setAttribute('aria-pressed', showClosed ? 'true' : 'false');
}

function toggleHideClosed(forceHideState) {
  hideClosedPurchases = typeof forceHideState === 'boolean' ? forceHideState : !hideClosedPurchases;
  try {
    localStorage.setItem('purchase_show_closed_1088', hideClosedPurchases ? '0' : '1');
  } catch (e) {}
  tablePage = 0;
  syncHideClosedControl();
  render();
}

window.resetTablePage = function () {
  tablePage = 0;
};

let syncTablePageToActive = false;

function switchView(view) {
  if (currentView === view) return;
  if (view === 'table') syncTablePageToActive = true;
  const threeDBtn = document.getElementById('view-btn-3d');
  const twoDBtn = document.getElementById('view-btn-2d');
  const tableBtn = document.getElementById('view-btn-table');
  if (threeDBtn) threeDBtn.classList.toggle('active', view === 'grid');
  if (twoDBtn) twoDBtn.classList.toggle('active', view === '2d');
  if (tableBtn) tableBtn.classList.toggle('active', view === 'table');
  animateSurfaceTransition('view', () => {
    currentView = view;
    document.body.classList.toggle('nova-table-view', view === 'table');
    document.body.classList.toggle('nova-2d-view', view === '2d');
    updateScreenTitle();
    render();
    if (view === 'grid' && window.NovaScene3D) {
      if (typeof window.NovaScene3D.resize === 'function') window.NovaScene3D.resize();
      if (typeof window.NovaScene3D.sync === 'function') window.NovaScene3D.sync();
    }
  });
}

function render() {
  const container = document.getElementById('app-container');
  if (!container) return;
  container.innerHTML = '';
  if (!VALID_MAIN_TABS.has(activeTab)) {
    activeTab = 'my_requests';
  }
  syncActiveTabUI(activeTab);
  syncHideClosedControl();
  syncSortControl();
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
  if (activeTab === 'my_requests' || activeTab === 'inbox' || activeTab === 'all') {
    const rulesCtx = buildRulesContext(activeTab);
    filtered = funnelItems.filter((i) => itemVisibleInTab(activeTab, i, rulesCtx));
  }
  if (searchQuery) {
    const idNeedle = searchQuery.replace(/^№\s*/i, '');
    filtered = filtered.filter((i) => {
      const idMatch =
        idNeedle &&
        String(i.id || '')
          .toLowerCase()
          .includes(idNeedle);
      const shortTitle = String(i[actualFields.shortDesc] || i.title || '').toLowerCase();
      const creator = String(userNames[i.createdBy] || '').toLowerCase();
      const deptName = String(getDisplayValue(i, actualFields.dept, 'dept') || '').toLowerCase();
      return (
        idMatch ||
        shortTitle.includes(searchQuery) ||
        creator.includes(searchQuery) ||
        deptName.includes(searchQuery)
      );
    });
  }
  if (typeof novaStageFilter !== 'undefined' && novaStageFilter) {
    filtered = filtered.filter((i) => getNovaStageCode(i) === novaStageFilter);
  }
  if (typeof hideClosedPurchases !== 'undefined' && hideClosedPurchases) {
    filtered = filtered.filter((i) => !isClosedPurchase(i, spStages));
  }
  sortPurchasesList(filtered, typeof currentSort !== 'undefined' ? currentSort : 'default');
  if (typeof window !== 'undefined') {
    window._novaFilteredIds = filtered.map((i) => String(i.id));
  }
  if (filtered.length === 0) {
    document.body.classList.add('nova-empty');
    const hasFilters =
      !!searchQuery || (typeof novaStageFilter !== 'undefined' && !!novaStageFilter);
    const isTable = currentView === 'table';
    container.className = isTable ? 'table-view is-empty' : 'purchase-carousel is-empty';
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
				<h2 class="empty-state-title">${hasFilters ? (isTable ? 'Записи не найдены' : 'Карточки не найдены') : 'Пока нет закупок'}</h2>
				<p class="empty-state-desc">${hasFilters ? 'Попробуйте сбросить фильтр по стадии или изменить поисковый запрос.' : 'Создайте первый запрос на закупку — он появится здесь.'}</p>
				${
          hasFilters
            ? `<button class="btn" type="button" onclick="resetPurchaseFilters()">${novaBtnIcon('rotate-ccw', 'btn-icon-left')}Сбросить фильтры</button>`
            : `<button class="btn btn-primary" type="button" onclick="openCreateModal()">
					<svg class="btn-icon-left" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
					Создать запрос
				</button>`
        }
			</div>`;
    return;
  }
  document.body.classList.remove('nova-empty');
  if (currentView === 'table') {
    container.className = 'table-view';
    renderTable(container, filtered, isAdminUI, isEconUI, isMgrUI);
  } else {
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
  }
  if (purchaseListHasMore) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className =
      currentView === 'table' ? 'btn btn-secondary' : 'btn btn-secondary btn-load-more';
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
  const carousel = container.querySelector('.carousel');
  const viewport = container.querySelector('.carousel__viewport');
  const track = container.querySelector('.carousel__track');
  const dots = container.querySelector('.carousel__dots');
  const dotsTrack = container.querySelector('.carousel__dots-track');
  const previous = container.querySelector('.carousel-arrow--prev');
  const next = container.querySelector('.carousel-arrow--next');
  const empty = container.querySelector('.carousel__empty');
  const slides = Array.from(track.children);
  const total = slides.length;

  if (carousel) carousel.classList.toggle('is-single', total === 1);
  empty.hidden = total > 0;
  viewport.hidden = total === 0;
  dots.hidden = total < 2;
  previous.hidden = total < 2;
  next.hidden = total < 2;
  if (!total) {
    previous.disabled = true;
    next.disabled = true;
    return;
  }

  let leftCount = 0;
  let rightCount = 0;
  let displaySlides = slides.slice();

  const dotNodes = slides.map((slide, index) => {
    const dot = document.createElement('button');
    dot.className = 'carousel-dot';
    dot.type = 'button';
    dot.setAttribute('role', 'tab');
    dot.setAttribute('aria-label', `Закупка ${index + 1} из ${total}`);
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
  let snapTimer = 0;
  let glideRaf = 0;
  let lastWheelAt = 0;

  function centerLeftFor(el) {
    return el.offsetLeft + el.offsetWidth / 2 - viewport.clientWidth / 2;
  }

  function stopGlide() {
    if (glideRaf) {
      window.cancelAnimationFrame(glideRaf);
      glideRaf = 0;
    }
  }

  function snapSilently(realIdx) {
    if (!viewport.clientWidth) return;
    const slide = slides[realIdx];
    if (!slide) return;
    programmaticUntil = performance.now() + 240;
    track.classList.add('is-snapping');
    viewport.style.scrollSnapType = 'none';
    displaySlides.forEach((el) => {
      if (el.classList.contains('carousel__clone')) el.classList.remove('is-active');
    });
    viewport.scrollLeft = centerLeftFor(slide);
    requestAnimationFrame(() => {
      viewport.style.scrollSnapType = '';
      requestAnimationFrame(() => track.classList.remove('is-snapping'));
    });
  }

  function syncDots() {
    const windowSize = Math.min(7, total);
    const start = Math.max(0, Math.min(activeIndex - 3, total - windowSize));
    const end = start + windowSize;
    const windowWidth = dots.clientWidth;
    // clientWidth включает горизонтальные padding контейнера, а offsetLeft точек
    // отсчитывается от контентной области дорожки — иначе группа точек уезжает вправо.
    const dotsStyles = window.getComputedStyle(dots);
    const dotsPadding =
      (parseFloat(dotsStyles.paddingLeft) || 0) + (parseFloat(dotsStyles.paddingRight) || 0);
    const visibleWidth = Math.max(0, windowWidth - dotsPadding);
    const first = dotNodes[start];
    const last = dotNodes[end - 1];
    const minOffset = first.offsetLeft + first.offsetWidth / 2 - visibleWidth / 2;
    const maxOffset = last.offsetLeft + last.offsetWidth / 2 - visibleWidth / 2;
    const active = dotNodes[activeIndex];
    const centered = active.offsetLeft + active.offsetWidth / 2 - visibleWidth / 2;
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

  function setActive(index, activeCloneIdx = -1) {
    activeIndex = Math.max(0, Math.min(index, total - 1));
    activePurchaseId = Number(slides[activeIndex].dataset.id);
    slides.forEach((slide, slideIndex) => {
      const isActive = slideIndex === activeIndex;
      slide.classList.toggle('is-active', isActive);
      slide.inert = !isActive;
      slide.setAttribute('aria-hidden', String(!isActive));
    });
    displaySlides.forEach((el, displayIdx) => {
      if (el.classList.contains('carousel__clone')) {
        el.classList.toggle('is-active', displayIdx === activeCloneIdx);
      }
    });
    syncDots();
    previous.disabled = total < 2;
    next.disabled = total < 2;
  }

  function scrollToDisplay(displayIdx, realIdx, behavior) {
    clearTimeout(snapTimer);
    stopGlide();
    const targetEl = displaySlides[displayIdx];
    const isClone = displayIdx < leftCount || displayIdx >= leftCount + total;
    setActive(realIdx, isClone ? displayIdx : -1);
    if (!targetEl || !viewport.clientWidth) return;
    const scrollBehavior =
      behavior ||
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
    const targetLeft = centerLeftFor(targetEl);
    if (scrollBehavior === 'auto') {
      programmaticUntil = performance.now() + 240;
      if (isClone) {
        snapSilently(realIdx);
        return;
      }
      viewport.style.scrollSnapType = 'none';
      viewport.scrollLeft = targetLeft;
      requestAnimationFrame(() => {
        viewport.style.scrollSnapType = '';
      });
      return;
    }
    const startLeft = viewport.scrollLeft;
    const deltaLeft = targetLeft - startLeft;
    if (Math.abs(deltaLeft) < 1) {
      if (isClone) snapSilently(realIdx);
      return;
    }
    const duration = Math.min(480, Math.max(320, Math.abs(deltaLeft) * 0.45));
    const startTime = performance.now();
    programmaticUntil = startTime + duration + 100;
    viewport.style.scrollSnapType = 'none';
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      viewport.scrollLeft = startLeft + deltaLeft * easeOutCubic(t);
      if (t < 1) {
        programmaticUntil = performance.now() + 80;
        glideRaf = window.requestAnimationFrame(step);
        return;
      }
      glideRaf = 0;
      programmaticUntil = performance.now() + 60;
      if (isClone) {
        snapSilently(realIdx);
      } else {
        viewport.style.scrollSnapType = '';
      }
    };
    glideRaf = window.requestAnimationFrame(step);
  }

  function goTo(index, behavior) {
    const targetIndex = Math.max(0, Math.min(index, total - 1));
    scrollToDisplay(leftCount + targetIndex, targetIndex, behavior);
  }

  function stepCarousel(dir) {
    if (total < 2) return;
    const nextReal = (activeIndex + dir + total) % total;
    if (!viewport.clientWidth) {
      setActive(nextReal);
      return;
    }
    scrollToDisplay(leftCount + activeIndex + dir, nextReal);
  }

  if (total >= 2) {
    leftCount = Math.min(2, total);
    rightCount = Math.min(2, total);
    const buildClone = (realIdx) => {
      const clone = slides[realIdx].cloneNode(true);
      clone.className = 'carousel__clone';
      clone.dataset.cloneIndex = String(realIdx);
      clone.setAttribute('aria-hidden', 'true');
      clone.querySelectorAll('a, button, input, select, textarea').forEach((el) => {
        el.tabIndex = -1;
        el.removeAttribute('onclick');
      });
      const card = clone.querySelector('.purchase-card');
      if (card) card.tabIndex = -1;
      clone.addEventListener(
        'click',
        (event) => {
          event.preventDefault();
          event.stopPropagation();
          const pos = displaySlides.indexOf(clone);
          if (pos !== -1) scrollToDisplay(pos, realIdx);
        },
        true,
      );
      return clone;
    };
    const leftFrag = document.createDocumentFragment();
    for (let k = leftCount; k >= 1; k -= 1) {
      const idx = (((0 - k) % total) + total) % total;
      leftFrag.appendChild(buildClone(idx));
    }
    track.insertBefore(leftFrag, slides[0]);
    const rightFrag = document.createDocumentFragment();
    for (let k = 1; k <= rightCount; k += 1) {
      const idx = (total - 1 + k) % total;
      rightFrag.appendChild(buildClone(idx));
    }
    track.appendChild(rightFrag);
    displaySlides = Array.from(track.children);
  }

  slides.forEach((slide, slideIdx) => {
    const card = slide.querySelector('.purchase-card');
    const surface = card.querySelector('.purchase-card__surface');
    slide.addEventListener(
      'click',
      (event) => {
        if (slide.classList.contains('is-active')) return;
        event.preventDefault();
        event.stopPropagation();
        goTo(slideIdx);
      },
      true,
    );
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

  container._novaStep = stepCarousel;
  container._novaGoTo = goTo;

  previous.addEventListener('click', () => stepCarousel(-1));
  next.addEventListener('click', () => stepCarousel(1));
  viewport.addEventListener('scroll', () => {
    // В 3D-режиме 2D-карусель скрыта (visibility: hidden; height: 0) — случайный
    // scroll на скрытом viewport не должен сбрасывать активную закупку.
    if (document.body && !document.body.classList.contains('nova-2d-view')) return;
    // Пока идёт программный скролл, продлеваем защиту: в фоновой вкладке
    // smooth-scroll может занять больше 500 мс и «перещёлкнуть» соседний слайд.
    if (performance.now() < programmaticUntil) {
      programmaticUntil = performance.now() + 120;
      return;
    }
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      const center = viewport.scrollLeft + viewport.clientWidth / 2;
      let closestDisplay = 0;
      let closestDistance = Infinity;
      displaySlides.forEach((el, index) => {
        const distance = Math.abs(el.offsetLeft + el.offsetWidth / 2 - center);
        if (distance < closestDistance) {
          closestDisplay = index;
          closestDistance = distance;
        }
      });
      const isClone = closestDisplay < leftCount || closestDisplay >= leftCount + total;
      const realIdx = isClone
        ? Number(displaySlides[closestDisplay].dataset.cloneIndex || 0)
        : closestDisplay - leftCount;
      if (realIdx !== activeIndex) setActive(realIdx);
      clearTimeout(snapTimer);
      if (isClone) {
        snapTimer = window.setTimeout(() => snapSilently(realIdx), 160);
      }
    });
  });
  viewport.addEventListener(
    'wheel',
    (event) => {
      const delta = event.deltaY || event.deltaX;
      if (Math.abs(delta) < 1) return;
      event.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt < 280) return;
      lastWheelAt = now;
      stepCarousel(delta > 0 ? 1 : -1);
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
      stepCarousel(-1);
      if (event.target.closest('.carousel-dot')) dotNodes[activeIndex].focus();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepCarousel(1);
      if (event.target.closest('.carousel-dot')) dotNodes[activeIndex].focus();
    }
  });
  programmaticUntil = performance.now() + 300;
  setActive(activeIndex);
  requestAnimationFrame(() => {
    goTo(activeIndex, 'auto');
    if (window.NovaApp && typeof window.NovaApp.renderCarouselChrome === 'function') {
      window.NovaApp.renderCarouselChrome();
    }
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
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
  reject:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  download:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
};

function purchaseCardActionButton(item, type, title, action, label, iconName) {
  const safeId = parseInt(item.id, 10);
  const iconHtml = (iconName && novaBtnIcon(iconName)) || PURCHASE_ACTION_ICONS[type] || '';
  const visibleLabel = label || title;
  return `<button type="button" class="purchase-card__action purchase-card__action--${type}" title="${title}" aria-label="${title}" onclick="event.stopPropagation(); openActionModal(${safeId}, '${action}')">${iconHtml}<span>${escapeHtml(visibleLabel)}</span></button>`;
}

function tableActionButton(item, type, title, action, iconName) {
  const safeId = parseInt(item.id, 10);
  const iconHtml = (iconName && novaBtnIcon(iconName)) || PURCHASE_ACTION_ICONS[type] || '';
  return `<button type="button" class="table-action-icon table-action-icon--${type}" title="${title}" aria-label="${title}" onclick="event.stopPropagation(); openActionModal(${safeId}, '${action}')">${iconHtml}</button>`;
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
    tableActionButton(item, 'approve', title, action, isApproved ? 'credit-card' : 'check') +
    tableActionButton(item, 'reject', 'Отклонить счёт', 'reject_invoice')
  );
}

function approvalButtonsCard(item) {
  return (
    purchaseCardActionButton(item, 'approve', 'Согласовать', 'approve_terms', 'Согласовать') +
    purchaseCardActionButton(item, 'question', 'На доработку', 'send_to_rework', 'Доработка') +
    purchaseCardActionButton(item, 'reject', 'Отклонить', 'reject_terms', 'Отказ')
  );
}

function invoiceButtonsCard(item) {
  const isApproved = isInvoiceApproved(item);
  const action = isApproved ? 'confirm_payment' : 'approve_invoice';
  const title = isApproved ? 'Подтвердить оплату' : 'Утвердить счёт';

  return (
    purchaseCardActionButton(
      item,
      'approve',
      title,
      action,
      title,
      isApproved ? 'credit-card' : 'check',
    ) + purchaseCardActionButton(item, 'reject', 'Отклонить счёт', 'reject_invoice', 'Отклонить')
  );
}

const CLOCK_ICON = `<svg class="icon-clock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" title="Отложено"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
const ALERT_TRIANGLE_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

function formatDeliveryBadgeDate(raw) {
  const rawValue = Array.isArray(raw) ? raw[0] : raw;
  const text = String(rawValue || '').trim();
  if (!text) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? text : parsed.toLocaleDateString('ru-RU');
}

function getDeliverySummaryMeta(item) {
  if (!item || typeof actualFields === 'undefined' || !actualFields) {
    return { assigned: false, arrived: false, dateText: '', placeText: '' };
  }
  const rawDate = actualFields.deliveryDate ? item[actualFields.deliveryDate] : '';
  const rawPlace = actualFields.deliveryPlace ? item[actualFields.deliveryPlace] : '';
  const placeStr = Array.isArray(rawPlace)
    ? rawPlace.filter(Boolean).join(', ')
    : String(rawPlace || '');
  const placeText = placeStr.replace(/\s*\[Доставлено\]\s*/gi, ' ').trim();
  const dateText = formatDeliveryBadgeDate(rawDate);
  const assigned = Boolean(dateText) && Boolean(placeText);
  const arrivedRaw = actualFields.deliveryArrived ? item[actualFields.deliveryArrived] : null;
  const arrived =
    assigned &&
    (arrivedRaw === true ||
      arrivedRaw === 'Y' ||
      arrivedRaw === '1' ||
      arrivedRaw === 1 ||
      /\[Доставлено\]/i.test(placeStr));
  return { assigned, arrived, dateText, placeText };
}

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
      const actionFlags = purchaseActionFlags(item, buildRulesContext(activeTab));
      const isCreator = String(item.createdBy) === String(currentUser.ID);
      const stageMeta = typeof getNovaStageMeta === 'function' ? getNovaStageMeta(item) : null;
      const stageColor = stageMeta
        ? stageMeta.color
        : /^#[0-9a-fA-F]{3,8}$/.test(String(stage.color || ''))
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
      const showCreatorManage =
        isCreator && stName.includes('создание') && !hasBeenSentToWork(item, stName);
      let buttonsHtml = '';
      if (actionFlags.takeInWork) {
        buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage" onclick="event.stopPropagation(); takePurchaseInWork(${safeId})" title="Назначить себя исполнителем и перевести на сбор данных">${novaBtnIcon('hand', 'purchase-card__btn-icon--stage')}<span>Взять в работу</span></button>`;
      }
      if (actionFlags.assignExecutor) {
        buttonsHtml += `<button type="button" class="btn purchase-card__btn--info" onclick="event.stopPropagation(); openExecutorModal(${safeId})" title="Выбрать сотрудника отдела">${novaBtnIcon('user', 'purchase-card__btn-icon--info')}<span>Назначить исполнителя</span></button>`;
      }
      if (actionFlags.sendToWork) {
        buttonsHtml += `<button type="button" class="btn purchase-card__btn--info" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_work')" title="Отправить в работу">${novaBtnIcon('arrow-right', 'purchase-card__btn-icon--info')}<span>В работу</span></button>`;
      } else if (
        actionFlags.isDraft &&
        isCreator &&
        stName.includes('создание') &&
        !hasBeenSentToWork(item, stName)
      ) {
        buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage-soft" onclick="event.stopPropagation(); openEditModal(${safeId})" title="Черновик: продолжите оформление и нажмите «Сохранить» на 3-м шаге, чтобы отправить заявку в работу">${novaBtnIcon('edit', 'purchase-card__btn-icon--stage-soft')}<span>Черновик</span></button>`;
      }
      if (actionFlags.confirmReceipt) {
        buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_receipt')" title="Подтвердить получение">${novaBtnIcon('package-check', 'purchase-card__btn-icon--stage')}<span>Подтвердить получение</span></button>`;
      }
      const canActAsMgrCard = isMgrUI || Boolean(actionFlags.isSelfAssignedManager);
      if (canActAsMgrCard || isEconUI || isHeadUI) {
        if (actionFlags.fillData && !dataSent) {
          buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage-soft" onclick="event.stopPropagation(); openDataModal(${safeId})">${novaBtnIcon('edit', 'purchase-card__btn-icon--stage-soft')}<span>Заполнить</span></button>`;
        }
        if (actionFlags.correctData && !dataSent) {
          buttonsHtml += `<button type="button" class="btn purchase-card__btn--rework" onclick="event.stopPropagation(); openDataModal(${safeId})">${novaBtnIcon('rotate-ccw', 'purchase-card__btn-icon--rework')}<span>Исправить данные</span></button>`;
        }
        if (actionFlags.compareSuppliers) {
          buttonsHtml += renderSupplierComparisonActions(item, safeId, isEconUI, canActAsMgrCard);
        }
        if (actionFlags.uploadInvoice) {
          buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage-soft" onclick="event.stopPropagation(); openUploadModal(${safeId})">${novaBtnIcon('upload', 'purchase-card__btn-icon--stage-soft')}<span>Загрузить счёт</span></button>`;
        }
        if (actionFlags.approveTerms) {
          buttonsHtml += approvalButtonsCard(item);
        }
        if (actionFlags.processInvoice) {
          buttonsHtml += invoiceButtonsCard(item);
        }
        if (actionFlags.markDeliveryArrived) {
          buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage" onclick="event.stopPropagation(); markDeliveryArrived(${safeId})" title="Отметить, что доставка пришла">${novaBtnIcon('package-check', 'purchase-card__btn-icon--stage')}<span>Доставка пришла</span></button>`;
        }
        if (actionFlags.manageDelivery) {
          buttonsHtml += `<button type="button" class="btn purchase-card__btn--stage-soft" onclick="event.stopPropagation(); openDeliveryModal(${safeId})">${novaBtnIcon('truck', 'purchase-card__btn-icon--stage-soft')}<span>${actionFlags.deliveryAssigned ? 'Изменить доставку' : 'Назначить доставку'}</span></button>`;
        }
      }
      if (canDelegate && hasMgr && !isTerminalStage(stName) && !hasCompactCardActions) {
        buttonsHtml += `<button type="button" class="btn btn-sm" onclick="event.stopPropagation(); openDelegateModal(${safeId})">${novaBtnIcon('send')}<span>Делегировать</span></button>`;
      }
      const hasApprovalDataEdit =
        activeTab === 'inbox' &&
        isMgrUI &&
        stName.includes('согласование') &&
        !stName.includes('обработка');
      const hasApprovalDelegate =
        canDelegate && hasMgr && !isTerminalStage(stName) && hasCompactCardActions;
      let adminActionsHtml = '';
      if (isAdminUI || showCreatorManage) {
        adminActionsHtml += renderAdminMenuItem(
          'edit',
          'Редактировать',
          `event.stopPropagation(); openEditModal(${safeId})`,
        );
      }
      if (isAdminUI) {
        if (stName.includes('создание') && hasBeenSentToWork(item, stName))
          adminActionsHtml += renderAdminMenuItem(
            'undo-2',
            'Откатить отправку в работу',
            `event.stopPropagation(); rollbackSendToWork(${safeId})`,
          );
        else if (!stName.includes('создание'))
          adminActionsHtml += renderAdminMenuItem(
            'undo-2',
            'Откатить стадию',
            `event.stopPropagation(); rollbackItem(${safeId})`,
          );
        adminActionsHtml += renderAdminMenuItem(
          'arrow-right',
          'Сменить стадию',
          `event.stopPropagation(); openStageModal(${safeId})`,
        );
        if (hasMgr && !isTerminalStage(stName))
          adminActionsHtml += renderAdminMenuItem(
            'send',
            'Делегировать',
            `event.stopPropagation(); openDelegateModal(${safeId})`,
          );
        if (isPostponed)
          adminActionsHtml += renderAdminMenuItem(
            'clock',
            'Снять отложку',
            `event.stopPropagation(); openActionModal(${safeId}, 'remove_postpone')`,
          );
      }
      if (hasApprovalDataEdit && !isAdminUI) {
        adminActionsHtml += renderAdminMenuItem(
          'edit',
          'Изменить данные',
          `event.stopPropagation(); openDataModal(${safeId})`,
          'info',
        );
      }
      if (hasApprovalDelegate) {
        adminActionsHtml += renderAdminMenuItem(
          'send',
          'Делегировать',
          `event.stopPropagation(); openDelegateModal(${safeId})`,
        );
      }
      if (isAdminUI || showCreatorManage) {
        adminActionsHtml += renderAdminMenuItem(
          'trash',
          'Удалить',
          `event.stopPropagation(); deleteItem(${safeId}, event)`,
          'danger',
        );
      }
      const deadlineDisplay = getDeadlineDisplay(
        item[actualFields.deadlineZakup],
        !isTerminalStage(stName),
      );
      const amountText = formatMoney(currentTotalAmount);
      const amount = escapeHtml(amountText);
      const shortDesc = escapeHtml(getShortDesc(item));
      const fileInfo = getFileInfo(item, actualFields.fileInvoice);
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
      card.style.setProperty('--pc-stage-color', stageColor);
      card.style.setProperty('--pc-stage-text', stageMeta ? stageMeta.text : '#ffffff');
      const isFullView = activeTab === 'inbox';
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
      const sectionRaw = getDisplayValue(item, actualFields.section, 'enum') || '';
      const directionRaw = getDisplayValue(item, actualFields.direction, 'enum') || '';
      const sectionName = escapeHtml(sectionRaw || '—');
      // «1320Р» — код направления, а не денежная сумма: Р здесь не рубль.
      const directionName = escapeHtml(directionRaw || '—');
      const shortDept = escapeHtml(getDeptShort(item));
      const createdDate = new Date(item.createdTime);
      const headingDate = isNaN(createdDate.getTime())
        ? '—'
        : escapeHtml(createdDate.toLocaleDateString('ru-RU'));
      // Скачать счёт — кнопка с ховер-инверсией в чёрный
      if (showInvoice && cardStatus === 'invoice-proc') {
        buttonsHtml += `<a class="purchase-card__action purchase-card__action--download" href="${escapeHtml(fileInfo.url)}" target="_blank" rel="noopener noreferrer" title="Скачать счёт" aria-label="Скачать счёт" onclick="event.stopPropagation()">${PURCHASE_ACTION_ICONS.download}<span>Скачать счёт</span></a>`;
      }
      const stageCode = typeof getNovaStageCode === 'function' ? getNovaStageCode(item) : 'ST-01';
      const stageShort = String(stage.name || '')
        .toUpperCase()
        .slice(0, 26);
      const creatorRawName =
        typeof getCreatorInfo === 'function' ? getCreatorInfo(item).name || '—' : '—';
      const creatorName = /^\d+$/.test(String(creatorRawName))
        ? `Пользователь #${creatorRawName}`
        : creatorRawName;
      const managerName =
        typeof getMgrInfo === 'function' ? getMgrInfo(item).name || 'Не назначен' : 'Не назначен';
      const productAmount = parseAmount(item[actualFields.amountProduct]) || 0;
      const deliveryAmount = parseAmount(item[actualFields.amountDelivery]) || 0;
      const productText = escapeHtml(formatMoney(productAmount));
      const deliveryText = escapeHtml(formatMoney(deliveryAmount));
      const amountSub =
        currentTotalAmount > 0 && productAmount + deliveryAmount === 0
          ? 'Расчёт по позициям (доставка не указана)'
          : `Товар ${productText} · Дост. ${deliveryText}`;
      const managerInfo = typeof getMgrInfo === 'function' ? getMgrInfo(item) : {};
      const managerAssigned = !!(managerInfo && managerInfo.id);
      const managerLabel = managerAssigned ? managerName : 'Не назначен';
      const isOverdueCard =
        !isTerminalStage(stName) &&
        Boolean(item[actualFields.deadlineZakup]) &&
        new Date(item[actualFields.deadlineZakup]).getTime() < nowMs;
      const pipColor = cardStatus === 'cancelled' ? 'rgba(255,0,0,0.35)' : 'rgba(20,20,20,0.1)';
      const stageOrder = Math.max(
        0,
        Math.min(8, Number(String(stageCode).replace(/\D/g, '')) || 0),
      );
      const stageProgressLabel = cardStatus === 'cancelled' ? 'Отменена' : `${stageOrder} / 8`;
      let pips = '';
      for (let p = 1; p <= 8; p++) {
        const pipBg = cardStatus !== 'cancelled' && p <= stageOrder ? stageColor : pipColor;
        pips += `<span class="${cardStatus !== 'cancelled' && p === stageOrder ? 'is-current' : ''}" style="background-color:${pipBg}"></span>`;
      }
      const adminMenuHtml = adminActionsHtml
        ? `<div class="purchase-card__actions-admin"><div class="row-menu"><button type="button" class="purchase-card__more-btn row-menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Дополнительные действия" title="Дополнительные действия" onclick="event.stopPropagation()"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button><div class="row-menu__list" role="menu" hidden>${adminActionsHtml}</div></div></div>`
        : '';
      const deliveryMeta = getDeliverySummaryMeta(item);
      const deliveryRowHtml = deliveryMeta.assigned
        ? `<div class="nova-card__delivery${deliveryMeta.arrived ? ' is-arrived' : ''}" title="${escapeHtml(`${deliveryMeta.arrived ? 'Доставка прибыла' : 'Доставка назначена'}: ${deliveryMeta.dateText} · ${deliveryMeta.placeText}`)}"><span class="nova-card__delivery-main">${novaBtnIcon(deliveryMeta.arrived ? 'package-check' : 'truck')}<span>${deliveryMeta.arrived ? 'Доставка прибыла' : 'Доставка назначена'} · ${escapeHtml(deliveryMeta.dateText)}</span></span><span class="nova-card__delivery-place">${escapeHtml(deliveryMeta.placeText)}</span></div>`
        : '';
      const cardCommentHtml =
        typeof window !== 'undefined' &&
        window.PurchaseCommentsUI &&
        typeof window.PurchaseCommentsUI.renderCommentBlock === 'function'
          ? window.PurchaseCommentsUI.renderCommentBlock(item, {
              context: 'card',
              stageColor,
              stageCode,
              stageName: stage.name || '',
            })
          : '';
      card.innerHTML = `
        <button class="purchase-card__surface" type="button" aria-label="Открыть детали закупки №${safeId}"></button>
        <div class="nova-card nova-card--${actionClass}" data-status="${cardStatus}">
          <div class="nova-card__stripe" style="background-color:${stageColor}"></div>
          <div class="nova-card__body">
            <div class="nova-card__head">
              <div class="nova-card__head-left">
                <div class="nova-card__number">ЗАКУПКА №${safeId}</div>
                <div class="nova-card__sub">${shortDept} · от ${headingDate}</div>
              </div>
              <div class="nova-card__head-right">
                <div class="nova-card__stage-chip"><span class="nova-card__swatch" style="background-color:${stageColor}"></span>${stageCode} · ${escapeHtml(stageShort)}</div>
                ${actionFlags.sentToWorkPending ? `<div class="nova-card__sent-badge" title="Заявка отправлена в работу и ожидает исполнителя">${novaBtnIcon('send')}<span>Отправлено в работу</span></div>` : ''}
              </div>
            </div>
            <div class="nova-card__metrics">
              <div>
                <div class="nova-card__label">Крайний срок</div>
                <div class="nova-card__deadline${isOverdueCard ? ' is-overdue' : ''}">${deadlineDisplay}</div>
                <div class="nova-card__metric-sub">${isPostponed ? 'Отложено' : ''}</div>
              </div>
              <div class="nova-card__metric-right">
                <div class="nova-card__label">Итоговая сумма</div>
                <div class="nova-card__amount-value">${amount}</div>
                <div class="nova-card__metric-sub">${amountSub}</div>
              </div>
            </div>
            <div class="nova-card__section-head">
              <div class="nova-card__section-title">Что нужно закупить</div>
              ${sectionRaw || directionRaw ? `<div class="nova-card__meta-chips">${sectionRaw ? `<span class="nova-card__meta-chip">${sectionName}</span>` : ''}${directionRaw ? `<span class="nova-card__meta-chip">${directionName}</span>` : ''}</div>` : ''}
            </div>
            <div class="nova-card__desc">${shortDesc}</div>
            ${showInvoice && fileInfo && fileInfo.url ? `<a class="nova-card__invoice" href="${escapeHtml(fileInfo.url)}" data-invoice-preview="${safeId}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Счёт: ${escapeHtml(fileInfo.name || '')}<span>Просмотр</span></a>` : ''}
            ${deliveryRowHtml}
            <div class="nova-card__stage-block">
              <div class="nova-card__stage-head">
                <span>Прогресс стадии</span>
                <span>${stageProgressLabel}</span>
              </div>
              <div class="nova-card__timeline">${pips}</div>
            </div>
            <div class="nova-card__people"><span>Заказчик: ${escapeHtml(creatorName)}</span><span class="${managerAssigned ? '' : 'is-muted'}">Менеджер: ${escapeHtml(managerLabel)}</span></div>
          </div>
          ${actionClass ? `<div class="purchase-card__actions purchase-card__actions--${actionClass}${actionClass === 'approval' ? ' purchase-card__approval-actions' : ''}"><div class="purchase-card__actions-main">${buttonsHtml}</div>${adminMenuHtml}<div class="purchase-card__actions-details"><button class="btn purchase-card__details-btn" type="button" onclick="event.stopPropagation(); openViewModal(${safeId})">${novaBtnIcon('panel-right')}<span>Детали</span></button></div></div>` : ''}
          ${cardCommentHtml}
          ${isFullView && isAmountChanged ? `<div class="purchase-card__warning">${ALERT_TRIANGLE_ICON}<span>Сумма изменена: <b>${escapeHtml(formatMoney(savedAmount))}</b> <span class="purchase-card__warning-arrow">→</span> <b>${escapeHtml(formatMoney(currentTotalAmount))}</b></span></div>` : ''}
        </div>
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

function compactTableActions(html) {
  if (!html || typeof document === 'undefined') return html || '';
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  let out = '';
  Array.prototype.forEach.call(wrap.children, function (el) {
    // Информационные вставки (span-плашки) не превращаем в кнопки-иконки:
    // иначе плашка «Черновик» рендерится как бессмысленная зелёная галочка.
    if (el.tagName !== 'BUTTON' && el.tagName !== 'A') {
      out += el.outerHTML;
      return;
    }
    const label =
      (el.textContent || '').trim() ||
      el.getAttribute('title') ||
      el.getAttribute('aria-label') ||
      'Действие';
    const l = label.toLowerCase();
    let icon = 'check';
    let tone = 'approve';
    if (/доработ|исправ/.test(l)) {
      icon = 'rotate-ccw';
      tone = 'question';
    } else if (/отклон|отказ|удал/.test(l)) {
      icon = /удал/.test(l) ? 'trash' : 'x';
      tone = 'reject';
    } else if (/оплат/.test(l)) {
      icon = 'credit-card';
      tone = 'approve';
    } else if (/выбрат/.test(l)) {
      icon = 'check';
      tone = 'approve';
    } else if (/взять в работу/.test(l)) {
      icon = 'hand';
      tone = 'stage';
    } else if (/назначить исполнител/.test(l)) {
      icon = 'user';
      tone = 'info';
    } else if (/в работу/.test(l)) {
      icon = 'arrow-right';
      tone = 'info';
    } else if (/подтверд/.test(l)) {
      icon = 'package-check';
      tone = 'stage';
    } else if (/утверд|соглас/.test(l)) {
      icon = 'check';
      tone = 'approve';
    } else if (/загруз/.test(l)) {
      icon = 'upload';
      tone = 'stage';
    } else if (/пришл|прибыл/.test(l)) {
      icon = 'package-check';
      tone = 'stage';
    } else if (/доставк/.test(l)) {
      icon = 'truck';
      tone = 'stage';
    } else if (/скачат|download/.test(l)) {
      icon = 'download';
      tone = 'download';
    } else if (/счет|счёт/.test(l)) {
      icon = 'receipt';
      tone = 'download';
    } else if (/заполн/.test(l)) {
      icon = 'edit';
      tone = 'stage';
    } else if (/измен.*дан/.test(l)) {
      icon = 'edit';
      tone = 'info';
    } else if (/сравн/.test(l)) {
      icon = 'arrow-down-up';
      tone = 'info';
    } else if (/просмотр/.test(l)) {
      icon = 'file-text';
      tone = 'details';
    } else if (/делег/.test(l)) {
      icon = 'send';
      tone = 'edit';
    } else if (/откат|верн/.test(l)) {
      icon = 'undo-2';
      tone = 'edit';
    } else if (/редакт|измен/.test(l)) {
      icon = 'edit';
      tone = 'edit';
    }
    let attrs = '';
    for (let i = 0; i < el.attributes.length; i += 1) {
      const a = el.attributes[i];
      if (
        a.name === 'class' ||
        a.name === 'style' ||
        a.name === 'title' ||
        a.name === 'aria-label'
      ) {
        continue;
      }
      attrs += ' ' + a.name + '="' + String(a.value).replace(/"/g, '&quot;') + '"';
    }
    const inner = window.NovaIcons ? window.NovaIcons.icon(icon, 14) : '';
    const cls = `table-action-icon table-action-icon--${tone}`;
    const tooltip = el.getAttribute('title') || label;
    const ariaLabel = el.getAttribute('aria-label') || tooltip;
    const title = ` title="${escapeHtml(tooltip)}" aria-label="${escapeHtml(ariaLabel)}"`;
    if (el.tagName === 'A') {
      out += `<a class="${cls}"${attrs}${title}>${inner}</a>`;
    } else {
      out += `<button type="button" class="${cls}"${attrs}${title}>${inner}</button>`;
    }
  });
  return out;
}

function getUserDeptShortName(userId) {
  if (!userId) return '';
  const shortNames = (typeof settings !== 'undefined' && settings && settings.deptShortNames) || {};
  const list =
    typeof window !== 'undefined' &&
    Array.isArray(window.allUsersDirectory) &&
    window.allUsersDirectory.length
      ? window.allUsersDirectory
      : typeof allUsers !== 'undefined' && Array.isArray(allUsers)
        ? allUsers
        : [];
  let user = list.find((u) => u && String(u.ID) === String(userId));
  if (
    !user &&
    typeof currentUser !== 'undefined' &&
    currentUser &&
    String(currentUser.ID) === String(userId)
  ) {
    user = currentUser;
  }
  const rawDepts = user && user.UF_DEPARTMENT;
  const deptIds = Array.isArray(rawDepts) ? rawDepts : rawDepts ? [rawDepts] : [];
  const deptList =
    typeof departments !== 'undefined' && Array.isArray(departments) ? departments : [];
  for (let i = 0; i < deptIds.length; i += 1) {
    let curId = String(deptIds[i]);
    const visited = new Set();
    while (curId && !visited.has(curId)) {
      visited.add(curId);
      const sn = shortNames[curId];
      if (sn && String(sn).trim()) return String(sn).trim();
      const deptObj = deptList.find((d) => d && String(d.ID) === curId);
      curId = deptObj && deptObj.PARENT ? String(deptObj.PARENT) : '';
    }
  }
  return '';
}

function getItemConfiguredDeptShort(item) {
  const shortNames = (typeof settings !== 'undefined' && settings && settings.deptShortNames) || {};
  const raw = item && actualFields && actualFields.dept ? item[actualFields.dept] : '';
  const deptId = String(Array.isArray(raw) ? raw[0] || '' : raw || '');
  const sn = deptId ? shortNames[deptId] : '';
  return sn && String(sn).trim() ? String(sn).trim() : '';
}

function formatParticipantWithDept(name, userId, fallbackDeptShort) {
  const safeName = escapeHtml(name || '—');
  const deptShort = getUserDeptShortName(userId) || fallbackDeptShort || '';
  if (!deptShort) return safeName;
  return `${safeName} <span class="cell-people__dept">(${escapeHtml(deptShort)})</span>`;
}

function renderTable(container, filtered) {
  const isAdminUI = currentRole === 'admin';
  const isEconUI = isAdminUI || currentRole === 'econ';
  const isMgrUI = isAdminUI || currentRole === 'manager';
  const isHeadUI = isAdminUI || currentRole === 'head';
  const nowMs = Date.now();

  const totalRows = filtered.length;
  const pageSize = getAdaptiveTablePageSize();
  _lastRenderedTablePageSize = pageSize;
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
  if (
    typeof syncTablePageToActive !== 'undefined' &&
    syncTablePageToActive &&
    typeof activePurchaseId !== 'undefined' &&
    activePurchaseId !== null
  ) {
    const activeIdx = filtered.findIndex((i) => String(i.id) === String(activePurchaseId));
    if (activeIdx >= 0) {
      tablePage = Math.floor(activeIdx / pageSize);
    }
  }
  if (typeof syncTablePageToActive !== 'undefined') {
    syncTablePageToActive = false;
  }
  if (tablePage >= pageCount) tablePage = pageCount - 1;
  if (tablePage < 0) tablePage = 0;
  const pageStart = tablePage * pageSize;
  const pageItems = filtered.slice(pageStart, pageStart + pageSize);

  const sortState =
    typeof currentSort !== 'undefined' ? String(currentSort || 'default') : 'default';
  const sortHeaderAttrs = (col, extraClass) => {
    const isSorted =
      (col === 'date' && (sortState === 'date_asc' || sortState === 'date_desc')) ||
      (col === 'amount' && (sortState === 'amount_asc' || sortState === 'amount_desc')) ||
      (col === 'deadline' &&
        (sortState === 'deadline_asc' ||
          sortState === 'deadline_desc' ||
          sortState === 'urgent')) ||
      (col === 'stage' && (sortState === 'stage_asc' || sortState === 'stage_desc'));
    const dir = isSorted ? (sortState.endsWith('_desc') ? 'desc' : 'asc') : 'none';
    const cls = [extraClass || '', 'is-sortable', isSorted ? 'is-sorted' : '']
      .filter(Boolean)
      .join(' ');
    const ariaSort = isSorted ? (dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `class="${cls}" data-sort-col="${col}" data-sort-dir="${dir}" aria-sort="${ariaSort}" role="button" tabindex="0" title="Сортировать по колонке"`;
  };

  let html = `<div class="table-scroll thin-scroll"><table class="data-table"><thead><tr>
    <th ${sortHeaderAttrs('date')}>Закупка</th>
    <th>Что нужно закупить</th>
    <th ${sortHeaderAttrs('amount', 'is-right')}>Сумма закупки</th>
    <th ${sortHeaderAttrs('deadline')}>Срок закупки</th>
    <th ${sortHeaderAttrs('stage')}>Стадия</th>
    <th class="is-right">Действие</th>
    <th class="col-participants">Участники</th>
  </tr></thead><tbody>`;

  pageItems.forEach((item, index) => {
    const safeId = parseInt(item.id, 10);
    const stage = spStages[item.stageId] || { name: 'Неизвестно', color: '#64748b' };
    const stName = String(stage.name || '')
      .toLowerCase()
      .replace(/ё/g, 'е');
    const actionFlags = purchaseActionFlags(item, buildRulesContext(activeTab));
    const stageMeta =
      typeof getNovaStageMeta === 'function'
        ? getNovaStageMeta(item)
        : { code: 'ST-01', color: stage.color, label: stage.name };
    const stageColor = stageMeta.color;
    const isCreator = String(item.createdBy) === String(currentUser.ID);
    const currentTotalAmount = Number(calculateTotalAmount(item)) || 0;
    const deliveryAmount = parseAmount(item[actualFields.amountDelivery]) || 0;
    const deadlineDisplay = getDeadlineDisplay(
      item[actualFields.deadlineZakup],
      !isTerminalStage(stName),
    );
    const createdDate = new Date(item.createdTime);
    const createdDateDisplay = isNaN(createdDate.getTime())
      ? '—'
      : createdDate.toLocaleDateString('ru-RU');
    const creatorInfo = getCreatorInfo(item);
    const itemDeptShort = getItemConfiguredDeptShort(item);
    const creatorHtml = formatParticipantWithDept(creatorInfo.name || '—', creatorInfo.id, '');
    const managerRaw = item[actualFields.manager];
    const managerIds = Array.isArray(managerRaw) ? managerRaw : managerRaw ? [managerRaw] : [];
    const samePerson = managerIds.length === 1 && String(managerIds[0]) === String(creatorInfo.id);
    const managerHtml = managerIds.length
      ? managerIds
          .map((id) => formatParticipantWithDept(userNames[id] || id, id, itemDeptShort))
          .join(', ')
      : escapeHtml('Не назначен');
    const combinedDir = cleanText(resolveCombinedDir(item) || '');
    const combinedDirParts = combinedDir.split(/\s*\/\s*/, 2);
    const sectionValue = getDisplayValue(item, actualFields.section, 'enum');
    const directionValue = getDisplayValue(item, actualFields.direction, 'enum');
    const sectionText =
      sectionValue && sectionValue !== '—' ? sectionValue : cleanText(combinedDirParts[0] || '');
    const directionText =
      directionValue && directionValue !== '—'
        ? directionValue
        : cleanText(combinedDirParts[1] || '');
    const dirLineHtml =
      sectionText || directionText
        ? `<div class="cell-buy__dir">${sectionText ? `<span>${escapeHtml(sectionText)}</span>` : ''}${sectionText && directionText ? '<span aria-hidden="true">·</span>' : ''}${directionText ? `<span>${escapeHtml(directionText)}</span>` : ''}</div>`
        : '';
    const description = escapeHtml(getShortDesc(item) || '—');
    const invoiceInfo = getFileInfo(item, actualFields.fileInvoice);
    const invoiceChip = invoiceInfo
      ? invoiceInfo.url && isSafeHttpUrl(invoiceInfo.url)
        ? `<a class="row-invoice" href="${escapeHtml(invoiceInfo.url)}" data-invoice-preview="${safeId}" target="_blank" rel="noopener noreferrer" title="Просмотреть счёт" onclick="event.stopPropagation()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><span>${escapeHtml(invoiceInfo.name)}</span></a>`
        : `<span class="row-invoice"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><span>${escapeHtml(invoiceInfo.name)}</span></span>`
      : '';
    const canDelegate = !isAdminUI && isDeptHeadForItem(item);
    const postponeDate = item[actualFields.postponeDate];
    const postponeMs = postponeDate ? new Date(postponeDate).getTime() : NaN;
    const isPostponed = !isNaN(postponeMs) && postponeMs > nowMs;
    const dataSent = isDataAlreadySent(item, stName);
    // Просрочка считается по дням, как и бейдж срока: иначе заявка со сроком
    // «сегодня» одновременно помечалась и «СЕГОДНЯ», и красным «Просрочено».
    const deadlineDaysLeftT =
      typeof getDeadlineDaysLeft === 'function'
        ? getDeadlineDaysLeft(item[actualFields.deadlineZakup])
        : null;
    const overdueActive = deadlineDaysLeftT !== null && deadlineDaysLeftT < 0;

    let buttonsHtml = '';
    if (actionFlags.takeInWork) {
      buttonsHtml += `<button class="btn btn-sm" title="Взять в работу" onclick="event.stopPropagation(); takePurchaseInWork(${safeId})">Взять в работу</button>`;
    }
    if (actionFlags.assignExecutor) {
      buttonsHtml += `<button class="btn btn-sm" title="Назначить исполнителя" onclick="event.stopPropagation(); openExecutorModal(${safeId})">Назначить исполнителя</button>`;
    }
    if (isCreator && stName.includes('создание') && !hasBeenSentToWork(item, stName)) {
      if (actionFlags.sendToWork) {
        buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_work')">В работу</button>`;
      }
      buttonsHtml += `<button class="action-icon-btn" title="Редактировать" aria-label="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      buttonsHtml += `<button class="action-icon-btn delete" title="Удалить" aria-label="Удалить" onclick="event.stopPropagation(); deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
    }
    if (actionFlags.confirmReceipt) {
      buttonsHtml += `<button class="btn btn-sm" title="Подтвердить получение" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_receipt')">Подтвердить получение</button>`;
    }
    const canActAsMgrTable = isMgrUI || Boolean(actionFlags.isSelfAssignedManager);
    if (canActAsMgrTable || isEconUI || isHeadUI) {
      if (actionFlags.fillData && !dataSent) {
        buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openDataModal(${safeId})">Заполнить</button>`;
      }
      if (actionFlags.correctData && !dataSent) {
        buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openDataModal(${safeId})">Исправить данные</button>`;
      }
      if (actionFlags.compareSuppliers) {
        buttonsHtml += renderSupplierComparisonActions(item, safeId, isEconUI, canActAsMgrTable);
      }
      if (
        activeTab === 'inbox' &&
        canActAsMgrTable &&
        !isAdminUI &&
        stName.includes('согласование') &&
        !stName.includes('обработка')
      ) {
        buttonsHtml += `<button type="button" class="table-action-icon table-action-icon--info" title="Изменить данные" aria-label="Изменить данные" onclick="event.stopPropagation(); openDataModal(${safeId})"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      }
      if (actionFlags.uploadInvoice) {
        buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openUploadModal(${safeId})">Загрузить счет</button>`;
      }
      if (actionFlags.approveTerms) {
        buttonsHtml += approvalButtonsTable(item);
      }
      if (actionFlags.processInvoice) {
        buttonsHtml += invoiceButtonsTable(item);
        if (invoiceInfo && invoiceInfo.url && isSafeHttpUrl(invoiceInfo.url)) {
          buttonsHtml += `<a class="table-action-icon table-action-icon--download" href="${escapeHtml(invoiceInfo.url)}" target="_blank" rel="noopener noreferrer" title="Скачать счёт" aria-label="Скачать счёт" onclick="event.stopPropagation()">${PURCHASE_ACTION_ICONS.download}</a>`;
        }
      }
      if (actionFlags.markDeliveryArrived) {
        buttonsHtml += `<button class="btn btn-sm" title="Доставка пришла" onclick="event.stopPropagation(); markDeliveryArrived(${safeId})">Доставка пришла</button>`;
      }
      if (actionFlags.manageDelivery) {
        buttonsHtml += `<button class="btn btn-sm" title="${actionFlags.deliveryAssigned ? 'Изменить доставку' : 'Назначить доставку'}" onclick="event.stopPropagation(); openDeliveryModal(${safeId})">${actionFlags.deliveryAssigned ? 'Изменить доставку' : 'Назначить доставку'}</button>`;
      }
    }
    const mgrValT = item[actualFields.manager];
    const hasMgrT = Array.isArray(mgrValT) ? mgrValT.length > 0 : !!mgrValT;
    if (canDelegate && hasMgrT && !isTerminalStage(stName)) {
      buttonsHtml += `<button class="btn btn-sm" onclick="event.stopPropagation(); openDelegateModal(${safeId})">Делегировать</button>`;
    }
    let adminHtml = '';
    if (isAdminUI) {
      adminHtml += renderAdminMenuItem(
        'edit',
        'Редактировать',
        `event.stopPropagation(); openEditModal(${safeId})`,
      );
      if (stName.includes('создание') && hasBeenSentToWork(item, stName)) {
        adminHtml += renderAdminMenuItem(
          'undo-2',
          'Откатить отправку в работу',
          `event.stopPropagation(); rollbackSendToWork(${safeId})`,
        );
      } else if (!stName.includes('создание')) {
        adminHtml += renderAdminMenuItem(
          'undo-2',
          'Откатить стадию',
          `event.stopPropagation(); rollbackItem(${safeId})`,
        );
      }
      adminHtml += renderAdminMenuItem(
        'arrow-right',
        'Сменить стадию',
        `event.stopPropagation(); openStageModal(${safeId})`,
      );
      if (hasMgrT && !isTerminalStage(stName)) {
        adminHtml += renderAdminMenuItem(
          'send',
          'Делегировать',
          `event.stopPropagation(); openDelegateModal(${safeId})`,
        );
      }
      if (isPostponed) {
        adminHtml += renderAdminMenuItem(
          'clock',
          'Снять отложку',
          `event.stopPropagation(); openActionModal(${safeId}, 'remove_postpone')`,
        );
      }
      adminHtml += renderAdminMenuItem(
        'trash',
        'Удалить',
        `event.stopPropagation(); deleteItem(${safeId}, event)`,
        'danger',
      );
    }

    const progress =
      window.NovaData && window.NovaData.getStageProgress
        ? window.NovaData.getStageProgress(item)
        : 1;
    const cancelled = /отмен|провал/i.test(String(stage.name || ''));
    let pips = '';
    for (let p = 0; p < 8; p += 1) {
      if (cancelled) {
        pips += '<span style="background:rgba(255,0,0,0.35)"></span>';
      } else if (p < progress - 1) {
        pips += `<span class="is-passed" style="background:${stageColor}"></span>`;
      } else if (p === progress - 1) {
        pips += `<span class="is-current" style="background:${stageColor}"></span>`;
      } else {
        pips += '<span style="background:rgba(20,20,20,0.1)"></span>';
      }
    }
    const selected =
      typeof activePurchaseId !== 'undefined' && String(activePurchaseId) === String(safeId);

    const rowDetailsOrMenuHtml = adminHtml
      ? `<div class="row-menu">
            <button type="button" class="table-action-icon row-menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Дополнительные действия" title="Дополнительные действия">
              <svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
            </button>
            <div class="row-menu__list" role="menu" hidden>
              ${renderAdminMenuItem('panel-right', 'Открыть детали', `event.stopPropagation(); openViewModal(${safeId})`)}
              ${adminHtml}
            </div>
          </div>`
      : `<button type="button" class="table-action-icon table-action-icon--details" title="Открыть детали" aria-label="Открыть детали" onclick="event.stopPropagation(); openViewModal(${safeId})">${novaBtnIcon('panel-right')}</button>`;

    const rawDelDateT = actualFields.deliveryDate ? item[actualFields.deliveryDate] : '';
    const rawDelPlaceT = actualFields.deliveryPlace ? item[actualFields.deliveryPlace] : '';
    const delPlaceStrT = Array.isArray(rawDelPlaceT)
      ? rawDelPlaceT.filter(Boolean).join(', ')
      : String(rawDelPlaceT || '');
    const delPlaceCleanT = delPlaceStrT.replace(/\s*\[Доставлено\]\s*/gi, ' ').trim();
    const delDateRawT = String(
      Array.isArray(rawDelDateT) ? rawDelDateT[0] : rawDelDateT || '',
    ).trim();
    const delDateMatchT = /^(\d{4})-(\d{2})-(\d{2})/.exec(delDateRawT);
    const delDateParsedT = delDateMatchT
      ? `${delDateMatchT[3]}.${delDateMatchT[2]}.${delDateMatchT[1]}`
      : delDateRawT;
    const delAssignedT = Boolean(delDateParsedT) && Boolean(delPlaceCleanT);
    const delArrivedRawT = actualFields.deliveryArrived ? item[actualFields.deliveryArrived] : null;
    const delArrivedT =
      delAssignedT &&
      (delArrivedRawT === true ||
        delArrivedRawT === 'Y' ||
        delArrivedRawT === '1' ||
        delArrivedRawT === 1 ||
        /\[Доставлено\]/i.test(delPlaceStrT));
    const tableDeliverySub = delAssignedT
      ? `<div class="cell-deadline__delivery${delArrivedT ? ' is-arrived' : ''}" title="${escapeHtml(`${delArrivedT ? 'Доставка прибыла' : 'Доставка назначена'}: ${delDateParsedT} · ${delPlaceCleanT}`)}">${novaBtnIcon(delArrivedT ? 'package-check' : 'truck')}<span>${delArrivedT ? 'прибыла' : 'дост.'} ${escapeHtml(delDateParsedT)}</span></div>`
      : '';

    const overdueDaysCount =
      overdueActive && !isTerminalStage(stName) ? Math.abs(deadlineDaysLeftT) : 0;
    const rowClasses = [];
    if (selected) rowClasses.push('is-selected');
    if (overdueDaysCount > 0) rowClasses.push('is-overdue');
    const hasOverdueBadge = String(deadlineDisplay).includes('deadline-badge--overdue');
    const tableDeadlineHtml =
      overdueDaysCount > 0 && hasOverdueBadge
        ? String(deadlineDisplay).replace(
            /(<span class="deadline-badge__tag">)[\s\S]*?(<\/span>)/,
            `$1проср. ${overdueDaysCount} дн.$2`,
          )
        : deadlineDisplay;
    const overdueSubHtml =
      overdueDaysCount > 0 && !hasOverdueBadge
        ? `<div class="cell-deadline__tag" title="Просрочено на ${overdueDaysCount} дн.">Просрочено · ${overdueDaysCount} дн.</div>`
        : '';
    const peopleHtml = samePerson
      ? `<div class="cell-people__name" title="Автор и исполнитель">${creatorHtml}</div>`
      : `<div class="cell-people__name" title="Автор запроса">${creatorHtml}</div><div class="cell-people__mgr" title="Исполнитель">${managerHtml}</div>`;

    html += `<tr data-id="${safeId}" class="${rowClasses.join(' ')}" style="--stage-color:${stageColor};--stage-text:${stageMeta.text}" tabindex="0" onclick="openViewModal(${safeId})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openViewModal(${safeId})}">
      <td class="cell-number" data-label="Закупка">
        <div class="cell-number__row"><span class="cell-stage-square" style="background:${stageColor}"></span><span class="cell-number__id">№${safeId}</span></div>
        <div class="cell-number__date">${createdDateDisplay}</div>
      </td>
      <td class="cell-buy" data-label="Что нужно закупить">
        ${dirLineHtml}
        <div class="cell-buy__desc">${description}</div>
        ${invoiceChip}
      </td>
      <td class="cell-amount" data-label="Сумма закупки">
        <div class="cell-amount__value${currentTotalAmount <= 0 ? ' is-zero' : ''}">${escapeHtml(formatMoney(currentTotalAmount))}</div>
        ${deliveryAmount > 0 ? `<div class="cell-amount__delivery">дост. ${escapeHtml(formatMoney(deliveryAmount))}</div>` : ''}
      </td>
      <td class="cell-deadline" data-label="Срок закупки">
        <span class="cell-deadline__date${overdueActive ? ' is-overdue' : ''}">${tableDeadlineHtml}</span>
        ${overdueSubHtml}
        ${tableDeliverySub}
      </td>
      <td class="cell-stage" data-label="Стадия">
        <div class="cell-stage__row"><span class="cell-stage__code">${stageMeta.code}</span><span class="cell-stage__name" title="${escapeHtml(stage.name || '')}">${escapeHtml(stage.name || '')}</span></div>
        <div class="stage-pips" aria-hidden="true">${pips}</div>
        ${actionFlags.sentToWorkPending ? `<div class="cell-stage__sent-badge" title="Заявка отправлена в работу и ожидает исполнителя">${novaBtnIcon('send')}<span>Отправлено в работу</span></div>` : ''}
      </td>
      <td class="cell-actions" data-label="Действие" onclick="event.stopPropagation()">
        <div class="row-actions">
          ${compactTableActions(buttonsHtml)}
          ${rowDetailsOrMenuHtml}
        </div>
      </td>
      <td class="cell-people col-participants" data-label="Участники">
        ${peopleHtml}
      </td>
    </tr>`;
  });

  html += `</tbody></table></div>`;

  const from = totalRows ? pageStart + 1 : 0;
  const to = Math.min(pageStart + pageSize, totalRows);
  let pageButtons = `<button type="button" class="table-page" data-page="prev" ${tablePage === 0 ? 'disabled' : ''} aria-label="Предыдущая страница">◀</button>`;
  tablePageNumbers(tablePage, pageCount).forEach((p) => {
    if (p === '…') {
      pageButtons += '<span class="table-page table-page--ellipsis" aria-hidden="true">…</span>';
      return;
    }
    pageButtons += `<button type="button" class="table-page${p === tablePage ? ' is-active' : ''}" data-page="${p}" ${p === tablePage ? 'aria-current="page"' : ''}>${p + 1}</button>`;
  });
  pageButtons += `<button type="button" class="table-page" data-page="next" ${tablePage === pageCount - 1 ? 'disabled' : ''} aria-label="Следующая страница">▶</button>`;
  html += `<div class="table-pagination"><span class="table-pagination__info">Показано ${from}–${to} из ${totalRows}</span><div class="table-pagination__pages">${pageButtons}</div></div>`;

  container.innerHTML = html;
  container.querySelectorAll('th[data-sort-col]').forEach((th) => {
    const triggerSort = () => {
      if (typeof changeSort !== 'function') return;
      const col = th.getAttribute('data-sort-col');
      const curDir = th.getAttribute('data-sort-dir');
      let nextSort = 'default';
      if (col === 'deadline') nextSort = curDir === 'asc' ? 'deadline_desc' : 'deadline_asc';
      else if (col === 'amount') nextSort = curDir === 'desc' ? 'amount_asc' : 'amount_desc';
      else if (col === 'stage') nextSort = curDir === 'asc' ? 'stage_desc' : 'stage_asc';
      else if (col === 'date') nextSort = curDir === 'desc' ? 'date_asc' : 'date_desc';
      changeSort(nextSort);
    };
    th.addEventListener('click', triggerSort);
    th.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        triggerSort();
      }
    });
  });
  container.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.getAttribute('data-page');
      if (value === 'prev') tablePage = Math.max(0, tablePage - 1);
      else if (value === 'next') tablePage = Math.min(pageCount - 1, tablePage + 1);
      else tablePage = Number(value);
      render();
    });
  });
}

function tablePageNumbers(current, count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const set = new Set([0, count - 1, current - 1, current, current + 1]);
  const arr = Array.from(set)
    .filter((n) => n >= 0 && n < count)
    .sort((a, b) => a - b);
  const out = [];
  arr.forEach((n, i) => {
    if (i && n - arr[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}
