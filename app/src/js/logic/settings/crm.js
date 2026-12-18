// js/logic/settings/crm.js — Вкладка "Поля CRM"

function renderFieldsStatus() {
  const container = document.getElementById('fields-status-container');
  if (!container) return;
  container.innerHTML = '';
  settings.mapping = settings.mapping || {};
  const required = [
    'manager',
    'deptHead',
    'approver',
    'taskVyborSotr',
    'taskSbor',
    'taskZagruz',
    'delegateHistory',
    'combinedDir',
    'postponeDate',
    'detailSupplier',
    'section',
    'direction',
    'creator',
    'comment',
    'fileInvoice',
    'deadlineZakup',
    'deadlinePay',
    'needOtherSuppliers',
    'supplierComparison',
  ];
  const optional = ['contractConcluded', 'deliveryDate', 'deliveryPlace', 'commentHistory'];

  // Сводка вместо отдельного длинного списка: сам статус ✓/✗ показан в строке маппинга ниже.
  const countMapped = (keys) =>
    keys.reduce((acc, key) => {
      const code = settings.mapping[key];
      return acc + (code && fieldDefs[code] ? 1 : 0);
    }, 0);

  const summary = document.createElement('div');
  summary.className = 'crm-status-summary';
  [
    ['Обязательные', required],
    ['Необязательные', optional],
  ].forEach(([label, keys]) => {
    const mapped = countMapped(keys);
    const badge = document.createElement('span');
    badge.className = 'fs-badge ' + (mapped === keys.length ? 'ok' : 'missing');
    badge.textContent = label + ' ' + mapped + '/' + keys.length;
    badge.setAttribute(
      'aria-label',
      label + ' поля: сопоставлено ' + mapped + ' из ' + keys.length,
    );
    summary.appendChild(badge);
  });
  container.appendChild(summary);
}

function autoMapFields() {
  const titleMap = {
    shortDesc: ['что нужно закупить', 'кратко'],
    amountProduct: ['сумма закупки', 'сумма товаров'],
    amountDelivery: ['доставка'],
    deadlineZakup: ['крайний срок закупки'],
    paymentDate: ['дата оплаты'],
    deliveryDate: ['дата доставки', 'срок доставки'],
    deliveryPlace: ['адрес доставки', 'место доставки'],
    deadlinePay: ['крайний срок оплаты'],
    section: ['раздел направления', 'раздел расхода'],
    direction: ['направление расхода'],
    combinedDir: ['раздел+направление', 'раздел + направление'],
    fileInvoice: ['копия сч', 'счёт'],
    comment: ['комментарий'],
    commentHistory: ['история комментариев', 'comment_history', 'commenthistory'],
    postponeDate: ['дата отложения'],
    manager: ['менеджер отдела', 'исполнитель'],
    deptHead: ['руководитель отдела'],
    approver: ['согласующий'],
    detailSupplier: ['поставщик', 'supplier'],
    creator: ['кто создал', 'создал запрос', 'автор запроса'],
  };
  let changed = 0;
  for (const key in titleMap) {
    const needles = titleMap[key];
    const found = Object.keys(fieldDefs).find((code) => {
      const t = (fieldDefs[code].title || '').toLowerCase().replace(/ё/g, 'е');
      return needles.some((n) => t.includes(n));
    });
    if (found && settings.mapping[key] !== found) {
      settings.mapping[key] = found;
      changed++;
    }
  }
  logAction('Автонастройка: ' + changed + ' полей', 'info');
  showToast('Автонастройка: ' + changed + ' полей. Сохраните.', 'success');
  renderMappingSettings();
  renderFieldsStatus();
}

const CRM_FIELD_GROUPS = [
  {
    id: 'main',
    title: 'Основные поля',
    fields: [
      { key: 'shortDesc', label: 'Что закупить (Кратко)' },
      { key: 'amountProduct', label: 'Сумма товаров' },
      { key: 'amountDelivery', label: 'Сумма доставки' },
      { key: 'deadlineZakup', label: 'Крайний срок закупки' },
      { key: 'paymentDate', label: 'Дата оплаты' },
      { key: 'deadlinePay', label: 'Крайний срок оплаты' },
      { key: 'section', label: 'Раздел' },
      { key: 'direction', label: 'Направление' },
      { key: 'combinedDir', label: 'Раздел+Направление' },
      { key: 'fileInvoice', label: 'Копия счета' },
      { key: 'comment', label: 'Комментарий' },
      { key: 'postponeDate', label: 'Дата отложения' },
    ],
  },
  {
    id: 'details',
    title: 'Детализация позиций',
    fields: [
      { key: 'detailName', label: 'Детализация: Наименование' },
      { key: 'detailPurpose', label: 'Детализация: Цель' },
      { key: 'detailSupplier', label: 'Детализация: Поставщик' },
      { key: 'detailPrice', label: 'Детализация: Цена' },
      { key: 'detailQty', label: 'Детализация: Количество' },
      { key: 'detailLink', label: 'Детализация: Ссылка' },
    ],
  },
  {
    id: 'people',
    title: 'Участники',
    fields: [
      { key: 'manager', label: 'Менеджер отдела' },
      { key: 'deptHead', label: 'Руководитель отдела' },
      { key: 'approver', label: 'Согласующий' },
      { key: 'creator', label: 'Кто создал запрос' },
    ],
  },
  {
    id: 'delivery',
    title: 'Доставка и поставщики',
    fields: [
      { key: 'deliveryDate', label: 'Дата / срок доставки' },
      { key: 'deliveryPlace', label: 'Адрес / место доставки' },
      { key: 'needOtherSuppliers', label: 'Нужно рассмотреть других поставщиков' },
      { key: 'supplierComparison', label: 'Сравнение поставщиков (JSON)' },
      { key: 'contractConcluded', label: 'Договор заключён' },
    ],
  },
  {
    id: 'tech',
    title: 'Технические поля и история',
    fields: [
      { key: 'taskVyborSotr', label: '[Тех] ID задачи выбора сотрудника' },
      { key: 'taskSbor', label: '[Тех] ID задачи сбора' },
      { key: 'taskZagruz', label: '[Тех] ID задачи загрузки' },
      { key: 'delegateHistory', label: '[Тех] История делегирований' },
      { key: 'commentHistory', label: '[Тех] История комментариев (JSON)' },
      { key: 'approvedAmount', label: '[Тех] Согласованная сумма' },
      { key: 'approvedInvoice', label: '[Тех] Согласованный счёт' },
    ],
  },
];

function filterMappingSettings() {
  const container = document.getElementById('mapping-container');
  if (!container) return;
  const searchEl = document.getElementById('crm-mapping-search');
  const onlyMissingEl = document.getElementById('crm-mapping-only-missing');
  const query = String((searchEl && searchEl.value) || '')
    .trim()
    .toLowerCase();
  const onlyMissing = Boolean(onlyMissingEl && onlyMissingEl.checked);

  container.querySelectorAll('.crm-map-group').forEach((group) => {
    let visibleInGroup = 0;
    group.querySelectorAll('.map-item').forEach((row) => {
      const hay = String(row.getAttribute('data-search') || '').toLowerCase();
      const missing = row.getAttribute('data-missing') === '1';
      const show = (!query || hay.includes(query)) && (!onlyMissing || missing);
      row.hidden = !show;
      if (show) visibleInGroup += 1;
    });
    group.hidden = visibleInGroup === 0;
  });
}

function renderMappingSettings() {
  const container = document.getElementById('mapping-container');
  if (!container) return;
  container.innerHTML = '';
  settings.mapping = settings.mapping || {};
  // ✅ FIX: DocumentFragment + createElement/textContent вместо innerHTML (XSS)
  const fragment = document.createDocumentFragment();
  const skipCodes = [
    'id',
    'xmlId',
    'createdTime',
    'updatedTime',
    'createdBy',
    'updatedBy',
    'opened',
    'webformId',
    'assignedById',
    'categoryId',
    'previousStageId',
    'movedTime',
    'movedBy',
  ];

  CRM_FIELD_GROUPS.forEach((group) => {
    const section = document.createElement('div');
    section.className = 'crm-map-group';

    const title = document.createElement('div');
    title.className = 'crm-map-group__title';
    title.textContent = group.title;
    section.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'crm-map-group__grid';

    group.fields.forEach((f) => {
      const item = document.createElement('div');
      item.className = 'map-item';
      const exists = Boolean(settings.mapping[f.key] && fieldDefs[settings.mapping[f.key]]);
      item.setAttribute('data-missing', exists ? '0' : '1');
      item.setAttribute('data-search', `${f.label} ${f.key} ${settings.mapping[f.key] || ''}`);

      const label = document.createElement('label');
      label.className = 'map-label';
      const labelText = document.createElement('span');
      labelText.className = 'map-label__text';
      labelText.textContent = f.label;
      labelText.title = f.label;
      const status = document.createElement('span');
      status.className = 'map-label__status ' + (exists ? 'ok' : 'bad');
      status.textContent = exists ? '✓' : '✗';
      status.title = exists ? 'Поле найдено в CRM' : 'Поле не найдено в CRM';
      label.append(labelText, status);

      const select = document.createElement('select');
      select.className = 'map-select';
      select.setAttribute('data-key', f.key);

      const optEmpty = document.createElement('option');
      optEmpty.value = '';
      optEmpty.textContent = '-- Не выбрано --';
      select.appendChild(optEmpty);

      Object.keys(fieldDefs).forEach((code) => {
        if (skipCodes.includes(code)) return;
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = fieldDefs[code].title + ' (' + code + ')';
        if (settings.mapping[f.key] === code) opt.selected = true;
        select.appendChild(opt);
      });

      select.addEventListener('change', () => {
        const okNow = Boolean(select.value && fieldDefs[select.value]);
        status.className = 'map-label__status ' + (okNow ? 'ok' : 'bad');
        status.textContent = okNow ? '✓' : '✗';
        item.setAttribute('data-missing', okNow ? '0' : '1');
      });

      item.appendChild(label);
      item.appendChild(select);
      grid.appendChild(item);
    });

    section.appendChild(grid);
    fragment.appendChild(section);
  });
  container.appendChild(fragment);
  filterMappingSettings();
}

window.renderFieldsStatus = renderFieldsStatus;
window.autoMapFields = autoMapFields;
window.renderMappingSettings = renderMappingSettings;
window.filterMappingSettings = filterMappingSettings;
