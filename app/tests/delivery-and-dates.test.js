const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const WIZARD_SRC = fs.readFileSync(path.join(root, 'src/js/ui/forms/wizard.js'), 'utf8');
const UPLOAD_SRC = fs.readFileSync(path.join(root, 'src/js/ui/modals/upload.js'), 'utf8');
const ACTION_SRC = fs.readFileSync(path.join(root, 'src/js/ui/modals/action.js'), 'utf8');
const ACTIONS_SRC = fs.readFileSync(path.join(root, 'src/js/logic/actions.js'), 'utf8');
const DELIVERY_SRC = fs.readFileSync(path.join(root, 'src/js/ui/modals/delivery.js'), 'utf8');
const RENDER_SRC = fs.readFileSync(path.join(root, 'src/js/ui/render.js'), 'utf8');
const DATA_SRC = fs.readFileSync(path.join(root, 'src/js/ui/nova-port/data.js'), 'utf8');
const SCENE_SRC = fs.readFileSync(path.join(root, 'src/js/ui/nova-port/scene3d.js'), 'utf8');
const VIEW_SRC = fs.readFileSync(path.join(root, 'src/js/ui/modals/view.js'), 'utf8');
const NOTIFY_SRC = fs.readFileSync(path.join(root, 'src/js/api/notifications.js'), 'utf8');
const GROUP_SRC = fs.readFileSync(path.join(root, 'src/js/api/group-status.js'), 'utf8');
const URL_SRC = fs.readFileSync(path.join(root, 'src/js/api/url-handler.js'), 'utf8');
const INDEX_HTML = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');

function extractFunction(src, name) {
  const signature = `function ${name}(`;
  const start = src.indexOf(signature);
  assert.notEqual(start, -1, `function ${name} not found`);
  const bodyStart = src.indexOf('{', start);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

test('isPastDateISO отклоняет прошлые даты и пропускает сегодняшнюю и будущие', () => {
  const ctx = {};
  const snippet = [
    extractFunction(WIZARD_SRC, 'getTodayISO'),
    extractFunction(WIZARD_SRC, 'isPastDateISO'),
  ].join('\n');
  vm.runInNewContext(snippet, ctx);

  const today = ctx.getTodayISO();
  assert.equal(ctx.isPastDateISO(today), false);
  assert.equal(ctx.isPastDateISO('2000-01-01'), true);
  assert.equal(ctx.isPastDateISO('2099-12-31'), false);
  assert.equal(ctx.isPastDateISO(''), false);
  assert.equal(ctx.isPastDateISO('bad'), false);
});

test('все модалки с полями дат вешают attachDatePicker и проверяют isPastDateISO', () => {
  assert.match(UPLOAD_SRC, /attachDatePicker\(uploadDeadline\)/);
  assert.match(UPLOAD_SRC, /isPastDateISO\(deadline\)/);
  assert.match(ACTION_SRC, /attachDatePicker\(postponeInput\)/);
  assert.match(ACTIONS_SRC, /isPastDateISO\(postponeDate\)/);
  assert.match(DELIVERY_SRC, /attachDatePicker\(termInput\)/);
  assert.match(DELIVERY_SRC, /isPastDateISO\(term\)/);
});

test('кнопка подтверждения получения полностью скрыта до прибытия доставки во всех видах', () => {
  assert.equal(RENDER_SRC.includes('Ожидает доставки'), false);
  assert.equal(RENDER_SRC.includes('Сначала назначьте доставку'), false);
  assert.equal(RENDER_SRC.includes('purchase-card__pill--delivery'), false);
  assert.equal(DATA_SRC.includes('Сначала назначьте доставку'), false);
  assert.doesNotMatch(RENDER_SRC, /if\s*\(\s*actionFlags\.receiptPending\s*\)/);
  assert.doesNotMatch(DATA_SRC, /flags\.receiptPending/);
  assert.match(RENDER_SRC, /actionFlags\.markDeliveryArrived/);
  assert.match(RENDER_SRC, /manageDelivery:\s*canManageDelivery\s*&&\s*!deliveryArrived/);
  assert.match(
    RENDER_SRC,
    /purchase-card__btn--stage" onclick="event\.stopPropagation\(\); openActionModal\(\$\{safeId\}, 'confirm_receipt'\)"/,
  );
  assert.match(
    RENDER_SRC,
    /purchase-card__btn--stage" onclick="event\.stopPropagation\(\); markDeliveryArrived\(\$\{safeId\}\)"/,
  );
  assert.match(DELIVERY_SRC, /Доставка уже прибыла — изменение недоступно/);
  assert.match(
    DATA_SRC,
    /'mark_delivery_arrived',\s*'Доставка пришла',\s*'package-check',\s*'stage'/,
  );
});

test('доставка: прибытие, отмена и автоматический перенос при задержке на +2 дня', () => {
  const ctx = {};
  const snippet = [
    "const DELIVERY_ARRIVED_TAG = '[Доставлено]';",
    'const DELIVERY_DELAY_SHIFT_DAYS = 2;',
    extractFunction(DELIVERY_SRC, 'deliveryDateToInput'),
    extractFunction(DELIVERY_SRC, 'deliveryValueToText'),
    extractFunction(DELIVERY_SRC, 'stripDeliveryMarkers'),
    extractFunction(DELIVERY_SRC, 'isDeliveryArrivedItem'),
    extractFunction(DELIVERY_SRC, 'addDaysISO'),
    extractFunction(DELIVERY_SRC, 'buildDeliveryArrivedUpdate'),
    extractFunction(DELIVERY_SRC, 'buildDeliveryCancelUpdate'),
    extractFunction(DELIVERY_SRC, 'computeDelayedDeliveryUpdate'),
  ].join('\n');
  vm.runInNewContext(snippet, ctx);

  const fieldsMap = { deliveryDate: 'D_DATE', deliveryPlace: 'D_PLACE' };
  const inTransit = { id: 101, D_DATE: '2026-12-15', D_PLACE: 'Склад Москва' };

  // Просроченная доставка на стадии получения переносится на +2 дня от сегодня
  const delay = ctx.computeDelayedDeliveryUpdate(
    inTransit,
    '2026-12-17',
    fieldsMap,
    'Получение заказа',
  );
  assert.ok(delay);
  assert.equal(delay.prevTerm, '2026-12-15');
  assert.equal(delay.newTerm, '2026-12-19');
  assert.equal(delay.fields.D_DATE, '2026-12-19');

  // Если дата доставки сегодня или в будущем — переноса нет
  assert.equal(
    ctx.computeDelayedDeliveryUpdate(
      { id: 102, D_DATE: '2026-12-17', D_PLACE: 'Склад' },
      '2026-12-17',
      fieldsMap,
      'Получение заказа',
    ),
    null,
  );
  // Если доставка уже прибыла — переноса нет
  assert.equal(
    ctx.computeDelayedDeliveryUpdate(
      { id: 103, D_DATE: '2026-12-10', D_PLACE: 'Склад [Доставлено]' },
      '2026-12-17',
      fieldsMap,
      'Получение заказа',
    ),
    null,
  );
  // На другой стадии переноса нет
  assert.equal(
    ctx.computeDelayedDeliveryUpdate(inTransit, '2026-12-17', fieldsMap, 'Согласование условий'),
    null,
  );

  // Отметка «Доставка пришла»
  const arrivedUpd = ctx.buildDeliveryArrivedUpdate(inTransit, { actualFields: fieldsMap });
  assert.equal(arrivedUpd.D_PLACE, 'Склад Москва [Доставлено]');
  assert.equal(ctx.stripDeliveryMarkers(arrivedUpd.D_PLACE), 'Склад Москва');
  assert.equal(
    ctx.isDeliveryArrivedItem({ D_DATE: '2026-12-15', D_PLACE: arrivedUpd.D_PLACE }, fieldsMap),
    true,
  );

  // Отмена доставки очищает дату и место
  const cancelUpd = ctx.buildDeliveryCancelUpdate(inTransit, { actualFields: fieldsMap });
  assert.equal(cancelUpd.D_DATE, '');
  assert.equal(cancelUpd.D_PLACE, '');
  assert.match(INDEX_HTML, /id="delivery-cancel-btn"/);
  assert.match(INDEX_HTML, /id="delivery-arrived-btn"/);
});

test('уведомления Битрикс24: после оплаты менеджеру идёт Назначить доставку, а Подтвердить получение — создателю после прибытия', () => {
  const sent = [];
  const ctx = {
    window: {},
    actualFields: { manager: 'MGR' },
    resolveDeptHeadId: () => 50,
    getCreatorInfo: () => ({ id: 20, name: 'Создатель' }),
    buildTitle: (kind, item) => `${kind} #${item.id}`,
    buildBody: () => 'body',
    greetUser: (uid) => `hi ${uid}`,
    cleanText: (v) => String(v || '').trim(),
    formatDeadline: (v) => String(v || ''),
    buildAppLink: (action, id, tab) => `app://${action}/${id}/${tab}`,
    notifyUserViaBot: (uid, title, message, links, cb, dedupe) => {
      sent.push({ uid, title, message, links, dedupe });
    },
  };
  vm.runInNewContext(NOTIFY_SRC, ctx);

  const item = { id: 77, createdBy: 20, MGR: [10] };

  // 1. После оплаты: менеджер (10) получает Назначить доставку, создатель (20) — без Подтвердить получение
  ctx.notifyInvoiceEvent(item, 'paid');
  const mgrPaid = sent.find((m) => m.uid === 10);
  const creatorPaid = sent.find((m) => m.uid === 20);
  assert.ok(mgrPaid, 'менеджер должен получить уведомление об оплате');
  assert.ok(
    mgrPaid.links.some((l) => l.url === 'app://manage_delivery/77/inbox'),
    'у менеджера должна быть кнопка Назначить доставку',
  );
  assert.equal(
    mgrPaid.links.some((l) => l.url.includes('confirm_receipt')),
    false,
    'после оплаты не должно быть кнопки Подтвердить получение',
  );
  assert.ok(creatorPaid, 'создатель должен получить инфо-уведомление об оплате');
  assert.equal(
    creatorPaid.links.some((l) => l.url.includes('confirm_receipt')),
    false,
    'создатель не получает кнопку Подтвердить получение сразу после оплаты',
  );

  // 2. При задержке: уведомления менеджеру и создателю о переносе на 2 дня
  sent.length = 0;
  ctx.notifyDeliveryDelayed(item, {
    prevTerm: '2026-12-15',
    newTerm: '2026-12-19',
    place: 'Склад',
  });
  assert.equal(sent.length, 2);
  assert.ok(sent.some((m) => m.uid === 10 && m.message.includes('19.12.2026')));
  assert.ok(sent.some((m) => m.uid === 20 && m.message.includes('19.12.2026')));

  // 3. Когда доставка пришла: создатель получает кнопку Подтвердить получение
  sent.length = 0;
  ctx.notifyDeliveryArrived(item, { term: '2026-12-19', place: 'Склад [Доставлено]' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].uid, 20);
  assert.ok(sent[0].links.some((l) => l.url === 'app://confirm_receipt/77/my_requests'));
  assert.equal(sent[0].message.includes('[Доставлено]'), false);

  // 4. Deep-link manage_delivery обрабатывается в url-handler.js
  assert.match(URL_SRC, /action === 'manage_delivery'/);
});

test('дата и статус доставки отображаются во всех 4 видах', () => {
  const tableCss = fs.readFileSync(path.join(root, 'src/css/table.css'), 'utf8');
  assert.match(RENDER_SRC, /class="nova-card__delivery/);
  assert.match(RENDER_SRC, /class="cell-deadline__delivery/);
  assert.match(tableCss, /\.cell-deadline__date\s*\{[^}]*display:\s*block/);
  assert.match(tableCss, /\.cell-deadline__delivery\s*\{[^}]*display:\s*flex/);
  assert.match(SCENE_SRC, /ДОСТАВКА НАЗНАЧЕНА/);
  assert.match(SCENE_SRC, /ДОСТАВКА ПРИБЫЛА/);
  assert.match(SCENE_SRC, /item\[fields\.deliveryDate\]/);
  assert.match(VIEW_SRC, /class="pm-delivery-bar/);
  assert.match(ACTION_SRC, /mark_delivery_arrived:\s*\{/);
  assert.match(ACTION_SRC, /confirm_receipt:\s*\{[\s\S]*?submitClass:\s*'nova-rainbow-hover'/);
  assert.match(DELIVERY_SRC, /openActionModal\(item\.id,\s*'mark_delivery_arrived'\)/);
  assert.match(ACTIONS_SRC, /if \(type === 'mark_delivery_arrived'\)/);
  assert.match(
    RENDER_SRC,
    /activeTab === 'inbox' &&\s*(?:isMgrUI|canActAsMgrTable) &&\s*!isAdminUI &&\s*stName\.includes\('согласование'\)/,
  );
  assert.match(INDEX_HTML, /id="data-btn-save-draft"\s+class="btn data-modal__btn-draft"/);
  const modalsCss = fs.readFileSync(path.join(root, 'src/css/modals.css'), 'utf8');
  assert.match(
    modalsCss,
    /\.data-modal__btn-draft:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--ink\)/,
  );
});

test('групповой чат получает уведомления по доставке и завершению закупки', () => {
  const sent = [];
  const ctx = {
    window: {},
    actualFields: {
      deadlineZakup: 'DEADLINE',
      deliveryDate: 'D_DATE',
      deliveryPlace: 'D_PLACE',
      amountProduct: 'AMT_P',
      amountDelivery: 'AMT_D',
    },
    formatDeadline: (v) => String(v || ''),
    cleanText: (v) => String(v || '').trim(),
    resolveCombinedDir: () => 'Ремонт / Оборудование',
    getShortDesc: () => 'Профиль',
    getMgrInfo: () => ({ id: 10, name: 'Менеджер', dept: 'ИТ' }),
    getCreatorInfo: () => ({ id: 20, name: 'Создатель', dept: 'ИТ' }),
    resolveDeptHeadId: () => 50,
    parseAmount: (v) => Number(v) || 0,
    buildTitle: (kind, item) => `${kind} #${item.id}`,
    greetUser: (uid) => `Привет ${uid}`,
    logAction: () => {},
    notifyGroupStatus: (title, message, userIds, cb, dd) => {
      sent.push({ title, message, userIds, dd });
    },
  };
  vm.runInNewContext(GROUP_SRC, ctx);

  const item = {
    id: 88,
    stageId: 'ST-07',
    D_DATE: '2026-12-20',
    D_PLACE: 'Склад Москва [Доставлено]',
    AMT_P: 1000,
    AMT_D: 200,
  };

  ctx.groupStatusNotify(item, 'delivery_scheduled', 'dd1', null, {
    term: '2026-12-20',
    place: 'Склад Москва',
  });
  ctx.groupStatusNotify(item, 'delivery_delayed', 'dd2', null, {
    prevTerm: '2026-12-18',
    term: '2026-12-20',
    place: 'Склад Москва',
  });
  ctx.groupStatusNotify(item, 'delivery_cancelled', 'dd3', null, {
    reason: 'Проблемы в логистике',
  });
  ctx.groupStatusNotify(item, 'delivery_arrived', 'dd4', null, {
    term: '2026-12-20',
    place: 'Склад Москва [Доставлено]',
  });
  ctx.groupStatusNotify(item, 'completed', 'dd5');

  assert.equal(sent.length, 5);
  assert.match(sent[0].title, /Доставка назначена/);
  assert.match(sent[0].message, /20\.12\.2026/);
  assert.match(sent[0].message, /Склад Москва/);
  assert.match(sent[1].title, /Задержка доставки/);
  assert.match(sent[1].message, /18\.12\.2026/);
  assert.match(sent[1].message, /20\.12\.2026/);
  assert.match(sent[2].title, /Доставка отменена/);
  assert.match(sent[2].message, /Проблемы в логистике/);
  assert.match(sent[3].title, /Доставка прибыла/);
  assert.equal(sent[3].message.includes('[Доставлено]'), false);
  assert.match(sent[4].title, /Закупка завершена/);

  assert.match(DELIVERY_SRC, /groupStatusNotify\([\s\S]*delivery_scheduled/);
  assert.match(DELIVERY_SRC, /groupStatusNotify\([\s\S]*delivery_arrived/);
  assert.match(DELIVERY_SRC, /groupStatusNotify\([\s\S]*delivery_cancelled/);
  assert.match(DELIVERY_SRC, /groupStatusNotify\([\s\S]*delivery_delayed/);
  assert.match(
    ACTIONS_SRC,
    /if \(type === 'confirm_receipt'\)[\s\S]*groupStatusNotify\(item, 'completed'/,
  );
  assert.match(
    ACTIONS_SRC,
    /if \(type === 'confirm_receipt'\)[\s\S]*notifyPurchaseCompleted\(item/,
  );
});

test('личные уведомления о завершении, 8/8 на Исполнен, ветка Отменён и акценты сравнения/дедлайна', () => {
  const sent = [];
  const ctx = {
    window: {},
    actualFields: { manager: 'MGR' },
    resolveDeptHeadId: () => 50,
    getCreatorInfo: () => ({ id: 20, name: 'Создатель' }),
    buildTitle: (kind, item) => `${kind} #${item.id}`,
    buildBody: () => 'body',
    greetUser: (uid) => `hi ${uid}`,
    cleanText: (v) => String(v || '').trim(),
    formatDeadline: (v) => String(v || ''),
    buildAppLink: (action, id, tab) => `app://${action}/${id}/${tab}`,
    notifyUserViaBot: (uid, title, message, links, cb, dedupe) => {
      sent.push({ uid, title, message, links, dedupe });
    },
  };
  vm.runInNewContext(NOTIFY_SRC, ctx);
  ctx.notifyPurchaseCompleted({ id: 99, createdBy: 20, MGR: [10] }, { comment: 'Всё получено' });
  assert.deepEqual(
    sent.map((m) => m.uid).sort((a, b) => a - b),
    [10, 20, 50],
  );
  assert.ok(sent.every((m) => m.title.includes('Закупка завершена')));
  assert.ok(sent.every((m) => m.message.includes('Всё получено')));

  const novaCtx = {
    window: {},
    spStagesSorted: [
      { id: '1', name: 'Создание запроса', sort: 1 },
      { id: '2', name: 'Сбор данных', sort: 2 },
      { id: '3', name: 'Согласование условий', sort: 3 },
      { id: '4', name: 'Корректировка данных', sort: 4 },
      { id: '5', name: 'Загрузка счёта', sort: 5 },
      { id: '6', name: 'Обработка входящего счёта', sort: 6 },
      { id: '7', name: 'Получение заказа', sort: 7 },
      { id: '8', name: 'Исполнен', sort: 8 },
      { id: '9', name: 'Отменён', sort: 9 },
    ],
    spStages: {
      8: { name: 'Исполнен', color: '#00d900' },
      9: { name: 'Отменён', color: '#ff0000' },
    },
  };
  vm.runInNewContext(DATA_SRC, novaCtx);
  assert.equal(novaCtx.window.NovaData.getStageProgress({ stageId: '8' }), 8);
  assert.equal(novaCtx.window.NovaData.getStageProgress({ stageId: '9' }), 8);

  const novaCss = fs.readFileSync(path.join(root, 'src/css/nova.css'), 'utf8');
  assert.match(
    novaCss,
    /\.deadline-badge--soon \.deadline-badge__tag\s*\{[^}]*background:\s*color-mix\(in oklch, var\(--deadline-tone\)/,
  );
  const scCss = fs.readFileSync(path.join(root, 'src/css/supplier-comparison.css'), 'utf8');
  assert.match(scCss, /--sc-selected:\s*var\(--ink\);/);
  assert.match(scCss, /\.sc-tab\.is-active\s*\{[^}]*color:\s*var\(--sc-selected\)/);
  assert.match(
    scCss,
    /\.sc-view-btn\[aria-pressed="true"\]\s*\{[^}]*background:\s*var\(--sc-selected\)/,
  );
  assert.match(VIEW_SRC, /if \(!routeCancelled && isCancelBranch && !isCurrent\) return '';/);
  assert.match(VIEW_SRC, /if \(routeCancelled && isSuccessBranch && !isCurrent\) return '';/);
});

test('модалка доставки: кнопка nova-rainbow-hover, без подсказок и рабочие helpers карты', () => {
  assert.equal(INDEX_HTML.includes('Дата, к которой ожидается поставка.'), false);
  assert.equal(
    INDEX_HTML.includes('Адрес или площадка, куда менеджер должен организовать доставку.'),
    false,
  );
  assert.match(INDEX_HTML, /class="btn nova-rainbow-hover">Сохранить доставку<\/button>/);
  assert.match(INDEX_HTML, /id="delivery-place"/);
  assert.match(INDEX_HTML, /id="delivery-map-viewport"/);

  const ctx = {};
  const snippet = [
    'const DELIVERY_MAP_TILE_SIZE = 256;',
    extractFunction(DELIVERY_SRC, 'deliveryLatLonToWorld'),
    extractFunction(DELIVERY_SRC, 'deliveryWorldToLatLon'),
    extractFunction(DELIVERY_SRC, 'parseCoordsFromPlaceText'),
    extractFunction(DELIVERY_SRC, 'formatNominatimAddress'),
  ].join('\n');
  vm.runInNewContext(snippet, ctx);

  const world = ctx.deliveryLatLonToWorld(55.7558, 37.6173, 14);
  const back = ctx.deliveryWorldToLatLon(world.x, world.y, 14);
  assert.ok(Math.abs(back.lat - 55.7558) < 1e-6);
  assert.ok(Math.abs(back.lon - 37.6173) < 1e-6);

  const parsedCoords = ctx.parseCoordsFromPlaceText('55.755826, 37.617300');
  assert.equal(parsedCoords.lat, 55.755826);
  assert.equal(parsedCoords.lon, 37.6173);
  assert.equal(ctx.parseCoordsFromPlaceText('Склад №3'), null);
  assert.equal(
    ctx.formatNominatimAddress({
      address: { city: 'Москва', road: 'Тверская улица', house_number: '7' },
    }),
    'Москва, Тверская улица, д. 7',
  );
});
