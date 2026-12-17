// js/api/notifications.js — Индивидуальные уведомления через бота

function notifySelectExecutor(userId, item, taskId, comment) {
  userId = parseInt(userId);
  if (!userId || !item) return;
  const title = buildTitle('Необходимо выбрать исполнителя', item);
  let message =
    greetUser(userId) + '\n' + buildBody(item, { creator: true, sum: true, comment: true });
  if (comment && String(comment).trim() && message.indexOf('[B]Комментарий:[/B]') === -1) {
    message += '\n[B]Комментарий:[/B] ' + cleanText(comment);
  }
  const domain = getPortalDomain();
  const taskLink = taskId
    ? domain
      ? domain + '/company/personal/user/' + userId + '/tasks/task/view/' + taskId + '/'
      : ''
    : '';
  const links = [
    {
      text: '👤 Выбрать исполнителя',
      url: buildAppLink('select_executor', item.id, 'my_requests'),
    },
    taskLink ? { text: '✅ Открыть задачу', url: taskLink } : null,
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'my_requests') },
  ].filter(function (l) {
    return l && l.url;
  });
  sendBotNotification(userId, title, message, links, null, 'select_executor_' + item.id);
}

function notifyCollectData(userId, item) {
  userId = parseInt(userId);
  if (!userId || !item) return;
  const title = buildTitle('Необходимо собрать данные и рассчитать стоимость', item);
  const message =
    greetUser(userId) + '\n' + buildBody(item, { creator: true, sum: true, comment: true });
  const links = [
    { text: '📝 Заполнить данные', url: buildAppLink('fill', item.id, 'inbox') },
  ].filter((l) => l.url);
  sendBotNotification(userId, title, message, links, null, 'collect_' + item.id);
}

function notifyApprovalNeeded(headId, item, cb) {
  headId = parseInt(headId);
  if (!headId || !item) {
    logAction('notifyApprovalNeeded: headId не определён', 'error');
    if (typeof cb === 'function') cb(false);
    return;
  }
  const title = buildTitle('Согласование условий', item);
  const message =
    greetUser(headId) +
    '\n' +
    buildBody(item, { manager: true, creator: true, sum: true, sumSplit: true, comment: true });
  const links = [
    { text: '✅ Согласовать', url: buildAppLink('approve', item.id, 'inbox') },
    { text: '🔧 На доработку', url: buildAppLink('rework', item.id, 'inbox') },
    { text: '❌ Отклонить', url: buildAppLink('reject', item.id, 'inbox') },
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
  ].filter((l) => l.url);
  notifyUserViaBot(headId, title, message, links, cb || null, 'approval_' + item.id);
}

function notifyReworkNeeded(managerId, item, reworkComment, options) {
  managerId = parseInt(managerId);
  if (!managerId || !item) return;
  const needOtherSuppliers = !!(options && options.needOtherSuppliers);
  const title = buildTitle('Необходимо корректировать данные', item);
  const body = buildBody(item, {});
  const message =
    greetUser(managerId) +
    '\n' +
    body +
    (reworkComment ? '\n[B]Комментарий:[/B] ' + reworkComment : '') +
    (needOtherSuppliers ? '\n[B]Нужно рассмотреть других поставщиков[/B]' : '');
  const links = [
    { text: '🔧 Исправить данные', url: buildAppLink('fill', item.id, 'inbox') },
    needOtherSuppliers
      ? {
          text: '🔍 Сравнить поставщиков',
          url: buildAppLink('supplier_comparison_edit', item.id, 'inbox'),
        }
      : null,
  ].filter((l) => l && l.url);
  notifyUserViaBot(managerId, title, message, links, null, 'rework_' + item.id);
}

function notifySupplierComparisonReady(userId, item, managerId, cb, dedupeSuffix) {
  userId = parseInt(userId, 10);
  if (!userId || !item) return;
  managerId = parseInt(managerId, 10) || null;
  const title = buildTitle('Таблица сравнения поставщиков', item);
  const message =
    greetUser(userId) +
    '\n' +
    buildBody(item, {}) +
    '\n[B]Менеджер подготовил сравнение поставщиков.[/B]' +
    (managerId ? ' Менеджер ID: ' + managerId + '.' : '') +
    '\nВыберите поставщика по каждой позиции; после выбора закупка будет отправлена на повторное согласование.';
  const links = [
    {
      text: '🔍 Выбрать поставщика',
      url: buildAppLink('supplier_comparison_select', item.id, 'inbox'),
    },
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
  ].filter((link) => link && link.url);
  const dedupeBase =
    'supplier_comparison_' + item.id + (dedupeSuffix ? '_' + String(dedupeSuffix) : '');
  notifyUserViaBot(userId, title, message, links, cb || null, dedupeBase);
}

function notifyAfterDecision(managerId, item, approved) {
  managerId = parseInt(managerId);
  if (!managerId || !item) return;
  if (approved) {
    const title = buildTitle('Условия согласованы', item);
    const message = greetUser(managerId) + '\n' + buildBody(item, { sum: true, sumSplit: true });
    const links = [
      { text: '📄 Загрузить счёт', url: buildAppLink('upload', item.id, 'inbox') },
    ].filter((l) => l.url);
    notifyUserViaBot(managerId, title, message, links, null, 'decision_' + item.id + '_ok');
  } else {
    const title = buildTitle('Закупка отклонена', item);
    const message = greetUser(managerId) + '\n' + buildBody(item, { comment: true });
    const links = [
      { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
    ].filter((l) => l.url);
    notifyUserViaBot(managerId, title, message, links, null, 'decision_' + item.id + '_no');
  }
}

// ✅ FIX: dedupeBase теперь стабильный (item.id + stageId), а не Date.now() — дедуп снова работает
function notifyDataChangedOnApproval(econId, item) {
  econId = parseInt(econId);
  if (!econId || !item) return;
  const title = buildTitle('Изменены данные на этапе согласования', item);
  const message =
    greetUser(econId) +
    '\n' +
    buildBody(item, { manager: true, creator: true, sum: true, sumSplit: true, comment: true });
  const links = [
    { text: '✅ Согласовать', url: buildAppLink('approve', item.id, 'inbox') },
    { text: '🔧 На доработку', url: buildAppLink('rework', item.id, 'inbox') },
    { text: '❌ Отклонить', url: buildAppLink('reject', item.id, 'inbox') },
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
  ].filter((l) => l.url);
  notifyUserViaBot(
    econId,
    title,
    message,
    links,
    null,
    'data_changed_' + item.id + '_' + (item.stageId || ''),
  );
}

function notifyInvoiceUploaded(econId, item) {
  econId = parseInt(econId);
  if (!econId || !item) return;
  const title = buildTitle('Загружен счёт на оплату', item);
  const message =
    greetUser(econId) + '\n' + buildBody(item, { sum: true, sumSplit: true, file: true });
  const links = [
    { text: '✅ Утвердить счёт', url: buildAppLink('approve_invoice', item.id, 'inbox') },
    { text: '❌ Отклонить счёт', url: buildAppLink('reject_invoice', item.id, 'inbox') },
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
  ].filter((l) => l.url);
  notifyUserViaBot(econId, title, message, links, null, 'inv_upload_' + item.id);
}

function getDeliveryManagerIds(item) {
  if (!item) return [];
  const raw = actualFields.manager ? item[actualFields.manager] : null;
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const ids = arr.map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id) && id > 0);
  if (ids.length) return [...new Set(ids)];
  const headId = resolveDeptHeadId(item, true);
  return headId ? [parseInt(headId, 10)] : [];
}

function getDeliveryCreatorId(item) {
  if (!item) return null;
  if (typeof getCreatorInfo === 'function') {
    const info = getCreatorInfo(item);
    const cid = info && parseInt(info.id, 10);
    if (Number.isFinite(cid) && cid > 0) return cid;
  }
  const fallback = parseInt(item.createdBy, 10);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
}

function formatDeliveryDateForNotify(value) {
  const raw = String(value || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  if (typeof formatDeadline === 'function') return formatDeadline(raw);
  return raw || '—';
}

function cleanDeliveryPlaceForNotify(value) {
  return String(value || '')
    .replace(/\s*\[Доставлено\]\s*/gi, ' ')
    .trim();
}

function notifyInvoiceEvent(item, kind) {
  if (!item) return;
  const mgrIds = getDeliveryManagerIds(item);
  const creatorId = getDeliveryCreatorId(item);

  if (kind === 'paid') {
    const mgrTitle = buildTitle('Счёт оплачен — назначьте доставку', item);
    const mgrBody =
      buildBody(item, { sum: true, sumSplit: true, file: true }) +
      '\nУкажите срок и место доставки для закупки.';
    const mgrLinks = [
      { text: '🚚 Назначить доставку', url: buildAppLink('manage_delivery', item.id, 'inbox') },
      { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
    ].filter((l) => l.url);
    mgrIds.forEach(function (uid) {
      notifyUserViaBot(
        uid,
        mgrTitle,
        greetUser(uid) + '\n' + mgrBody,
        mgrLinks,
        null,
        'invoice_paid_mgr_' + item.id,
      );
    });

    if (creatorId && !mgrIds.includes(creatorId)) {
      const creatorTitle = buildTitle('Счёт на оплату оплачен', item);
      const creatorBody =
        buildBody(item, { sum: true, sumSplit: true }) +
        '\nМенеджер организует и назначит доставку.';
      const creatorLinks = [
        {
          text: '📋 Открыть закупку №' + item.id,
          url: buildAppLink('view', item.id, 'my_requests'),
        },
      ].filter((l) => l.url);
      notifyUserViaBot(
        creatorId,
        creatorTitle,
        greetUser(creatorId) + '\n' + creatorBody,
        creatorLinks,
        null,
        'invoice_paid_creator_' + item.id,
      );
    }
    return;
  }

  const map = {
    approved: {
      kind: 'Счёт на оплату утверждён',
      to: mgrIds,
      links: [
        { text: '💳 Подтвердить оплату', url: buildAppLink('confirm_payment', item.id, 'inbox') },
        { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
      ],
      body: { sum: true, sumSplit: true, file: true },
    },
    rejected: {
      kind: 'Счёт на оплату отклонён',
      to: mgrIds,
      links: [
        { text: '🔧 Исправить данные', url: buildAppLink('fill', item.id, 'inbox') },
        { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
      ],
      body: { comment: true },
    },
  };
  const info = map[kind];
  if (!info) return;
  const title = buildTitle(info.kind, item);
  const message = buildBody(item, info.body);
  const recipients = [...new Set((info.to || []).filter(Boolean))];
  recipients.forEach(function (uid) {
    notifyUserViaBot(
      uid,
      title,
      greetUser(uid) + '\n' + message,
      info.links,
      null,
      'invoice_' + kind + '_' + item.id,
    );
  });
}

function notifyDeliveryScheduled(item, details) {
  if (!item) return;
  const creatorId = getDeliveryCreatorId(item);
  if (!creatorId) return;
  const info = details || {};
  const termText = formatDeliveryDateForNotify(info.term);
  const placeText = cleanDeliveryPlaceForNotify(info.place);
  const title = buildTitle(
    info.isUpdate ? 'Изменены параметры доставки' : 'Доставка назначена',
    item,
  );
  const message =
    greetUser(creatorId) +
    '\n' +
    buildBody(item, {}) +
    '\n[B]Срок доставки:[/B] ' +
    termText +
    (placeText ? '\n[B]Место доставки:[/B] ' + placeText : '') +
    '\nКогда заказ поступит, менеджер отметит прибытие доставки и станет доступно подтверждение получения.';
  const links = [
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'my_requests') },
  ].filter((l) => l.url);
  notifyUserViaBot(
    creatorId,
    title,
    message,
    links,
    null,
    'delivery_sched_' + item.id + '_' + String(info.term || ''),
  );
}

function notifyDeliveryDelayed(item, details) {
  if (!item) return;
  const info = details || {};
  const prevText = formatDeliveryDateForNotify(info.prevTerm);
  const newText = formatDeliveryDateForNotify(info.newTerm);
  const placeText = cleanDeliveryPlaceForNotify(info.place);
  const mgrIds = getDeliveryManagerIds(item);
  const creatorId = getDeliveryCreatorId(item);

  const mgrTitle = buildTitle('Задержка доставки — срок перенесён на 2 дня', item);
  const mgrBody =
    buildBody(item, {}) +
    '\n[B]Прежний срок:[/B] ' +
    prevText +
    '\n[B]Новый срок доставки:[/B] ' +
    newText +
    (placeText ? '\n[B]Место доставки:[/B] ' + placeText : '') +
    '\nЕсли заказ уже поступил, отметьте прибытие доставки в приложении.';
  const mgrLinks = [
    { text: '📦 Доставка пришла', url: buildAppLink('mark_delivery_arrived', item.id, 'inbox') },
    { text: '🚚 Изменить доставку', url: buildAppLink('manage_delivery', item.id, 'inbox') },
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
  ].filter((l) => l.url);
  mgrIds.forEach(function (uid) {
    notifyUserViaBot(
      uid,
      mgrTitle,
      greetUser(uid) + '\n' + mgrBody,
      mgrLinks,
      null,
      'delivery_delay_mgr_' + item.id + '_' + String(info.newTerm || ''),
    );
  });

  if (creatorId && !mgrIds.includes(creatorId)) {
    const creatorTitle = buildTitle('Задержка доставки — срок перенесён на 2 дня', item);
    const creatorBody =
      buildBody(item, {}) +
      '\n[B]Прежний срок:[/B] ' +
      prevText +
      '\n[B]Новый срок доставки:[/B] ' +
      newText +
      (placeText ? '\n[B]Место доставки:[/B] ' + placeText : '');
    const creatorLinks = [
      { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'my_requests') },
    ].filter((l) => l.url);
    notifyUserViaBot(
      creatorId,
      creatorTitle,
      greetUser(creatorId) + '\n' + creatorBody,
      creatorLinks,
      null,
      'delivery_delay_creator_' + item.id + '_' + String(info.newTerm || ''),
    );
  }
}

function notifyDeliveryCancelled(item, details) {
  if (!item) return;
  const info = details || {};
  const reason = cleanText(info.reason || '');
  const mgrIds = getDeliveryManagerIds(item);
  const creatorId = getDeliveryCreatorId(item);
  const stamp = Math.floor(Date.now() / 60000);

  if (creatorId) {
    const title = buildTitle('Доставка отменена', item);
    const body =
      buildBody(item, {}) +
      (reason ? '\n[B]Причина:[/B] ' + reason : '') +
      '\nМенеджер согласует и назначит новую доставку.';
    const links = [
      { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'my_requests') },
    ].filter((l) => l.url);
    notifyUserViaBot(
      creatorId,
      title,
      greetUser(creatorId) + '\n' + body,
      links,
      null,
      'delivery_cancel_creator_' + item.id + '_' + stamp,
    );
  }

  mgrIds.forEach(function (uid) {
    const title = buildTitle('Доставка отменена — назначьте новую', item);
    const body =
      buildBody(item, {}) +
      (reason ? '\n[B]Причина:[/B] ' + reason : '') +
      '\nУкажите новый срок и место доставки после решения вопроса с логистикой.';
    const links = [
      { text: '🚚 Назначить доставку', url: buildAppLink('manage_delivery', item.id, 'inbox') },
      { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
    ].filter((l) => l.url);
    notifyUserViaBot(
      uid,
      title,
      greetUser(uid) + '\n' + body,
      links,
      null,
      'delivery_cancel_mgr_' + item.id + '_' + stamp,
    );
  });
}

function notifyDeliveryArrived(item, details) {
  if (!item) return;
  const creatorId = getDeliveryCreatorId(item);
  if (!creatorId) return;
  const info = details || {};
  const placeText = cleanDeliveryPlaceForNotify(info.place);
  const title = buildTitle('Доставка прибыла — подтвердите получение', item);
  const message =
    greetUser(creatorId) +
    '\n' +
    buildBody(item, {}) +
    (placeText ? '\n[B]Место получения:[/B] ' + placeText : '') +
    '\nЗаказ поступил. Проверьте его и подтвердите получение в приложении.';
  const links = [
    {
      text: '📦 Подтвердить получение',
      url: buildAppLink('confirm_receipt', item.id, 'my_requests'),
    },
    { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'my_requests') },
  ].filter((l) => l.url);
  notifyUserViaBot(
    creatorId,
    title,
    message,
    links,
    null,
    'delivery_arrived_' + item.id + '_' + String(info.term || ''),
  );
}

function notifyPurchaseCompleted(item, details) {
  if (!item) return;
  const info = details || {};
  const comment = cleanText(info.comment || '');
  const creatorId = getDeliveryCreatorId(item);
  const mgrIds = getDeliveryManagerIds(item);
  const headId = resolveDeptHeadId(item, true);
  const recipients = [
    ...new Set(
      [creatorId, ...mgrIds, headId ? parseInt(headId, 10) : null].filter(
        (uid) => Number.isFinite(uid) && uid > 0,
      ),
    ),
  ];
  const title = buildTitle('Закупка завершена (исполнена)', item);
  const body =
    buildBody(item, { creator: true, manager: true, sum: true }) +
    (comment ? '\n[B]Комментарий при получении:[/B] ' + comment : '');
  recipients.forEach(function (uid) {
    const targetTab = uid === creatorId ? 'my_requests' : 'all';
    const links = [
      { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, targetTab) },
    ].filter((l) => l.url);
    notifyUserViaBot(
      uid,
      title,
      greetUser(uid) + '\n' + body,
      links,
      null,
      'purchase_completed_' + item.id + '_' + uid,
    );
  });
}

window.notifySelectExecutor = notifySelectExecutor;
window.notifyCollectData = notifyCollectData;
window.notifyApprovalNeeded = notifyApprovalNeeded;
window.notifyReworkNeeded = notifyReworkNeeded;
window.notifySupplierComparisonReady = notifySupplierComparisonReady;
window.notifyAfterDecision = notifyAfterDecision;
window.notifyDataChangedOnApproval = notifyDataChangedOnApproval;
window.notifyInvoiceUploaded = notifyInvoiceUploaded;
window.notifyInvoiceEvent = notifyInvoiceEvent;
window.notifyDeliveryScheduled = notifyDeliveryScheduled;
window.notifyDeliveryDelayed = notifyDeliveryDelayed;
window.notifyDeliveryCancelled = notifyDeliveryCancelled;
window.notifyDeliveryArrived = notifyDeliveryArrived;
window.notifyPurchaseCompleted = notifyPurchaseCompleted;
