// js/api/group-status.js — Групповые статусные уведомления

function formatGroupDeliveryDate(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  const text = String(raw || '').trim();
  if (!text) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  return typeof formatDeadline === 'function' ? formatDeadline(text) : text;
}

function cleanGroupDeliveryPlace(value) {
  const raw = Array.isArray(value) ? value.filter(Boolean).join(', ') : String(value || '');
  return raw.replace(/\s*\[Доставлено\]\s*/gi, ' ').trim();
}

function buildGroupBody(item, opts, extra) {
  opts = opts || {};
  extra = extra || {};
  const lines = [];
  if (opts.deadline) lines.push('[B]Срок:[/B] ' + formatDeadline(item[actualFields.deadlineZakup]));
  if (opts.prevDeliveryDate && extra.prevTerm) {
    lines.push('[B]Прежний срок доставки:[/B] ' + formatGroupDeliveryDate(extra.prevTerm));
  }
  if (opts.deliveryDate) {
    const rawDelDate =
      extra.term || (actualFields.deliveryDate ? item[actualFields.deliveryDate] : '');
    const fmtDelDate = formatGroupDeliveryDate(rawDelDate);
    if (fmtDelDate) lines.push('[B]Срок доставки:[/B] ' + fmtDelDate);
  }
  if (opts.deliveryPlace) {
    const rawDelPlace =
      extra.place || (actualFields.deliveryPlace ? item[actualFields.deliveryPlace] : '');
    const cleanPlace = cleanGroupDeliveryPlace(rawDelPlace);
    if (cleanPlace) lines.push('[B]Место доставки:[/B] ' + cleanPlace);
  }
  if (opts.reason && extra.reason) {
    const cleanReason =
      typeof cleanText === 'function' ? cleanText(extra.reason) : String(extra.reason).trim();
    if (cleanReason) lines.push('[B]Причина:[/B] ' + cleanReason);
  }
  if (opts.dir) {
    const dir = resolveCombinedDir(item);
    if (dir) lines.push('[B]Раздел/Направление:[/B] ' + dir);
  }
  if (opts.shortDesc) lines.push('[B]Что нужно закупить (Кратко):[/B] ' + getShortDesc(item));
  if (opts.manager) {
    const m = getMgrInfo(item);
    if (m.id)
      lines.push(
        '[B]Менеджер:[/B] ' + m.name + (m.dept && m.dept !== '—' ? ' (' + m.dept + ')' : ''),
      );
  }
  if (opts.creator) {
    const c = getCreatorInfo(item);
    lines.push(
      '[B]Кто создал запрос:[/B] ' + c.name + (c.dept && c.dept !== '—' ? ' (' + c.dept + ')' : ''),
    );
  }
  const product = parseAmount(item[actualFields.amountProduct]) || 0;
  const delivery = parseAmount(item[actualFields.amountDelivery]) || 0;
  const total = product + delivery;
  if (opts.sumTotal)
    lines.push('[B]Сумма (с доставкой):[/B] ' + total.toLocaleString('ru-RU') + ' ₽');
  if (opts.sumBreakdown) {
    lines.push('[B]Сумма (без доставки):[/B] ' + product.toLocaleString('ru-RU') + ' ₽');
    lines.push('[B]Сумма за доставку:[/B] ' + delivery.toLocaleString('ru-RU') + ' ₽');
    lines.push('[B]ИТОГО:[/B] ' + total.toLocaleString('ru-RU') + ' ₽');
  }
  return lines.join('\n');
}

const GROUP_STATUS_KINDS = {
  assigned: {
    title: 'Передано в обработку',
    body: { deadline: true, dir: true, shortDesc: true, manager: true },
  },
  sent_to_approval: {
    title: 'Отправлено на согласование',
    body: {
      deadline: true,
      dir: true,
      shortDesc: true,
      manager: true,
      creator: true,
      sumTotal: true,
    },
  },
  approved: { title: 'Согласовано', body: { shortDesc: true, manager: true, creator: true } },
  rejected: { title: 'Отклонено', body: { shortDesc: true, manager: true, creator: true } },
  rework: {
    title: 'Отправлено на корректировки',
    body: { shortDesc: true, manager: true, creator: true },
  },
  invoice_received: {
    title: 'Счёт на оплату получен, отправлен на утверждение и оплату',
    body: { deadline: true, dir: true, shortDesc: true, sumBreakdown: true },
  },
  invoice_paid: {
    title: 'Счёт оплачен',
    body: { deadline: true, dir: true, shortDesc: true, sumTotal: true },
  },
  delivery_scheduled: {
    title: 'Доставка назначена',
    body: {
      deliveryDate: true,
      deliveryPlace: true,
      shortDesc: true,
      manager: true,
      creator: true,
    },
  },
  delivery_updated: {
    title: 'Изменены параметры доставки',
    body: {
      deliveryDate: true,
      deliveryPlace: true,
      shortDesc: true,
      manager: true,
      creator: true,
    },
  },
  delivery_delayed: {
    title: 'Задержка доставки — срок перенесён на 2 дня',
    body: {
      prevDeliveryDate: true,
      deliveryDate: true,
      deliveryPlace: true,
      shortDesc: true,
      manager: true,
      creator: true,
    },
  },
  delivery_cancelled: {
    title: 'Доставка отменена',
    body: { reason: true, shortDesc: true, manager: true, creator: true },
  },
  delivery_arrived: {
    title: 'Доставка прибыла',
    body: {
      deliveryDate: true,
      deliveryPlace: true,
      shortDesc: true,
      manager: true,
      creator: true,
    },
  },
  completed: {
    title: 'Закупка завершена',
    body: { shortDesc: true, sumTotal: true, manager: true, creator: true },
  },
};

function groupStatusNotify(item, kind, dedupeBase, cb, extra) {
  if (!item || !kind) {
    if (typeof cb === 'function') cb(false);
    return;
  }
  const s = typeof settings !== 'undefined' && settings ? settings : {};
  if (
    s.notificationsSilentMode === true ||
    s.groupNotificationsEnabled === false ||
    (s.groupStatusEnabledKinds && s.groupStatusEnabledKinds[kind] === false)
  ) {
    if (typeof logAction === 'function') {
      logAction('Групповой статус "' + kind + '" отключён в настройках', 'info');
    }
    if (typeof cb === 'function') cb(true);
    return;
  }
  const conf = GROUP_STATUS_KINDS[kind];
  if (!conf) {
    if (typeof cb === 'function') cb(false);
    return;
  }
  try {
    const title = buildTitle(conf.title, item);
    const c = getCreatorInfo(item);
    const message = (c.id ? greetUser(c.id) + '\n\n' : '') + buildGroupBody(item, conf.body, extra);
    const userIds = [];
    if (c.id) userIds.push(parseInt(c.id));
    const m = getMgrInfo(item);
    if (m.id) userIds.push(parseInt(m.id));
    const h = resolveDeptHeadId(item, true);
    if (h) userIds.push(parseInt(h));
    const dd =
      dedupeBase ||
      'group_' +
        kind +
        '_' +
        item.id +
        '_' +
        (item.stageId || '') +
        '_' +
        (kind === 'assigned' ? m.id || '' : '');
    notifyGroupStatus(title, message, userIds, typeof cb === 'function' ? cb : null, dd);
  } catch (e) {
    logAction('Ошибка группового статуса "' + kind + '": ' + e.message, 'error');
    if (typeof cb === 'function') cb(false);
  }
}

window.buildGroupBody = buildGroupBody;
window.GROUP_STATUS_KINDS = GROUP_STATUS_KINDS;
window.groupStatusNotify = groupStatusNotify;
