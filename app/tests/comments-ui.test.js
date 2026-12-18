const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

const EMOJI_RE = /\p{Extended_Pictographic}/u;

function createUiSandbox(opts = {}) {
  const iconsSrc = read('src', 'js', 'ui', 'nova-port', 'icons.js');
  const ch = require('../src/js/core/comment-history.js');
  const commentsSrc = read('src', 'js', 'ui', 'comments.js');

  const toasts = [];
  const logs = [];
  const calls = [];
  const openedModals = [];
  const listeners = { click: [], keydown: [] };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Promise,
    Map,
    Set,
    CommentHistory: ch,
    ENTITY_TYPE_ID: 1072,
    actualFields: opts.actualFields || { comment: 'COMM', commentHistory: 'HIST' },
    fieldDefs: opts.fieldDefs || {
      COMM: { title: 'Комментарий' },
      HIST: { title: 'История комментариев' },
    },
    currentUser:
      opts.currentUser !== undefined
        ? opts.currentUser
        : { ID: '175', NAME: 'Артем', LAST_NAME: 'Гвардин' },
    userNames: opts.userNames || { 175: 'Артем Гвардин', 200: 'Ксения Шумилкина' },
    spStages: opts.spStages || {
      ST5: { id: 'ST5', name: 'Загрузка счёта' },
      ST6: { id: 'ST6', name: 'Обработка входящего счёта' },
    },
    items: opts.items || [],
    escapeHtml: (str) =>
      String(str == null ? '' : str).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      ),
    showToast: (msg, type) => toasts.push({ msg, type }),
    logAction: (msg, type) => logs.push({ msg, type }),
    openModal: (id) => openedModals.push(id),
    closeModal: () => {},
    getNovaStageMeta: (item) => ({
      code: item && item.stageId === 'ST5' ? 'ST-05' : 'ST-06',
      color: '#7c3aed',
      label:
        (opts.spStages &&
          opts.spStages[item && item.stageId] &&
          opts.spStages[item && item.stageId].name) ||
        'Этап',
    }),
    bx24CallWithTimeout: (method, params, cb) => {
      calls.push({ method, params });
      if (typeof opts.bx24Handler === 'function') {
        opts.bx24Handler(method, params, cb);
        return;
      }
      if (method === 'crm.item.get') {
        const found =
          opts.freshItem || (opts.items || []).find((i) => String(i.id) === String(params.id));
        cb({ error: () => false, data: () => ({ item: found || {} }) }, null);
      } else if (method === 'crm.item.update') {
        cb({ error: () => false, data: () => ({}) }, null);
      }
    },
    getApiErrorMessage: () => 'API error',
    document: {
      readyState: 'complete',
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (type, fn, capture) => {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push({ fn, capture: Boolean(capture) });
      },
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(iconsSrc, sandbox);
  vm.runInContext(commentsSrc, sandbox);
  return {
    ui: sandbox.window.PurchaseCommentsUI,
    ch,
    toasts,
    logs,
    calls,
    openedModals,
    listeners,
    sandbox,
    commentsSrc,
  };
}

test('comments.js не содержит эмодзи и рендерит единый .pm-comment для 2D-карточки и деталей', () => {
  const histJson = JSON.stringify({
    version: 1,
    syncedComment: 'Короткий комментарий',
    entries: [
      {
        id: 'c_old',
        stageId: 'ST5',
        stageCode: 'ST-05',
        stageName: 'Загрузка счёта',
        authorId: '200',
        authorName: 'Ксения Шумилкина',
        text: 'Прошлый этап',
        createdAt: '2026-12-17T08:00:00.000Z',
        updatedAt: '2026-12-17T08:00:00.000Z',
        revisions: [],
      },
      {
        id: 'c_cur',
        stageId: 'ST6',
        stageCode: 'ST-06',
        stageName: 'Обработка входящего счёта',
        authorId: '175',
        authorName: 'Артем Гвардин',
        text: 'Короткий комментарий',
        createdAt: '2026-12-18T09:00:00.000Z',
        updatedAt: '2026-12-18T09:00:00.000Z',
        revisions: [],
      },
    ],
  });
  const item = { id: 2165, stageId: 'ST6', COMM: 'Короткий комментарий', HIST: histJson };
  const { ui, commentsSrc } = createUiSandbox({ items: [item] });

  assert.equal(EMOJI_RE.test(commentsSrc), false, 'В comments.js не должно быть эмодзи');

  const cardHtml = ui.renderCommentBlock(item, {
    context: 'card',
    stageColor: '#7c3aed',
    stageCode: 'ST-06',
    stageName: 'Обработка входящего счёта',
  });
  const viewHtml = ui.renderCommentBlock(item, {
    context: 'view',
    stageColor: '#7c3aed',
    stageCode: 'ST-06',
    stageName: 'Обработка входящего счёта',
  });

  assert.equal(EMOJI_RE.test(cardHtml), false);
  assert.equal(EMOJI_RE.test(viewHtml), false);
  assert.ok(cardHtml.includes('pm-comment'));
  assert.ok(!cardHtml.includes('nova-card__comment'));
  assert.ok(cardHtml.includes('data-comment-history="2165"'));
  assert.ok(cardHtml.includes('data-comment-edit="c_cur"'));
  assert.ok(
    !cardHtml.includes('data-comment-add="2165"'),
    'На 2D-карточке не должно быть кнопки добавления',
  );
  assert.ok(
    viewHtml.includes('data-comment-add="2165"'),
    'В детальном просмотре должна быть кнопка добавления',
  );
  assert.ok(cardHtml.includes('<svg'), 'Иконки должны быть SVG');
});

test('длинный комментарий по умолчанию свёрнут, чужой автор не видит edit, пустой этап в card/view', () => {
  const longText = 'Очень длинный текст комментария для проверки сворачивания. '.repeat(4);
  const histJson = JSON.stringify({
    version: 1,
    syncedComment: longText.trim(),
    entries: [
      {
        id: 'c_foreign',
        stageId: 'ST6',
        stageCode: 'ST-06',
        stageName: 'Обработка',
        authorId: '200',
        authorName: 'Ксения Шумилкина',
        text: longText.trim(),
        createdAt: '2026-12-18T09:00:00.000Z',
        updatedAt: '2026-12-18T09:00:00.000Z',
        revisions: [],
      },
    ],
  });
  const itemLong = { id: 10, stageId: 'ST6', COMM: longText.trim(), HIST: histJson };
  const itemEmpty = { id: 11, stageId: 'ST6', COMM: '', HIST: '' };
  const itemPastOnly = {
    id: 12,
    stageId: 'ST6',
    COMM: 'Только прошлый',
    HIST: JSON.stringify({
      version: 1,
      syncedComment: 'Только прошлый',
      entries: [
        {
          id: 'c_p1',
          stageId: 'ST5',
          stageCode: 'ST-05',
          stageName: 'Загрузка счёта',
          authorId: '175',
          authorName: 'Артем Гвардин',
          text: 'Только прошлый',
          createdAt: '2026-12-17T09:00:00.000Z',
          updatedAt: '2026-12-17T09:00:00.000Z',
          revisions: [],
        },
      ],
    }),
  };

  const { ui } = createUiSandbox({ items: [itemLong, itemEmpty, itemPastOnly] });

  const longCardHtml = ui.renderCommentBlock(itemLong, {
    context: 'card',
    stageColor: '#7c3aed',
    stageCode: 'ST-06',
  });
  assert.ok(longCardHtml.includes('is-collapsed'));
  assert.ok(longCardHtml.includes('aria-expanded="false"'));
  assert.ok(
    !longCardHtml.includes('data-comment-edit='),
    'Чужой автор не должен видеть кнопку правки',
  );

  // Пустая закупка: на 2D-карточке ничего, в деталях — кнопка «Добавить комментарий»
  assert.equal(
    ui.renderCommentBlock(itemEmpty, {
      context: 'card',
      stageColor: '#7c3aed',
      stageCode: 'ST-06',
    }),
    '',
  );
  const emptyViewHtml = ui.renderCommentBlock(itemEmpty, {
    context: 'view',
    stageColor: '#7c3aed',
    stageCode: 'ST-06',
  });
  assert.ok(emptyViewHtml.includes('data-comment-add="11"'));

  // Только прошлые этапы: и на 2D-карточке, и в деталях есть ссылка на историю
  const pastCardHtml = ui.renderCommentBlock(itemPastOnly, {
    context: 'card',
    stageColor: '#7c3aed',
    stageCode: 'ST-06',
  });
  assert.ok(pastCardHtml.includes('data-comment-history="12"'));
});

test('buildActionCommentFields делает свежее чтение, fallback при ошибке и деградирует без commentHistory', async () => {
  const existingHist = JSON.stringify({
    version: 1,
    syncedComment: 'Свежий с сервера',
    entries: [
      {
        id: 'c_srv',
        stageId: 'ST5',
        stageCode: 'ST-05',
        stageName: 'Загрузка счёта',
        authorId: '200',
        authorName: 'Ксения Шумилкина',
        text: 'Свежий с сервера',
        createdAt: '2026-12-18T08:00:00.000Z',
        updatedAt: '2026-12-18T08:00:00.000Z',
        revisions: [],
      },
    ],
  });
  const cachedItem = { id: 55, stageId: 'ST5', COMM: 'Устаревший', HIST: '' };
  const freshItem = { id: 55, stageId: 'ST5', COMM: 'Свежий с сервера', HIST: existingHist };

  const { ui, calls, ch } = createUiSandbox({ items: [cachedItem], freshItem });
  const fields = await ui.buildActionCommentFields(cachedItem, 'На шестой этап', {
    targetStageId: 'ST6',
    action: 'approve_invoice',
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'crm.item.get');
  assert.equal(fields.COMM, 'На шестой этап');
  const parsed = ch.readCommentHistory(fields.HIST).value;
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.entries[0].id, 'c_srv');
  assert.equal(parsed.entries[1].stageId, 'ST6');

  // При ошибке чтения crm.item.get — fallback на кэш без падения
  const { ui: uiFail, logs } = createUiSandbox({
    items: [cachedItem],
    bx24Handler: (_m, _p, cb) => cb({ error: () => true }, null),
  });
  const fallbackFields = await uiFail.buildActionCommentFields(cachedItem, 'Коммент', {
    targetStageId: 'ST6',
    action: 'approve_invoice',
  });
  assert.equal(fallbackFields.COMM, 'Коммент');
  assert.ok(fallbackFields.HIST);
  assert.ok(logs.length > 0);

  // Без настроенного commentHistory возвращается только COMM
  const { ui: uiNoField, toasts } = createUiSandbox({
    items: [cachedItem],
    actualFields: { comment: 'COMM', commentHistory: '' },
    fieldDefs: { COMM: { title: 'Комментарий' } },
  });
  const plainFields = await uiNoField.buildActionCommentFields(cachedItem, 'Просто текст', {
    targetStageId: 'ST6',
    action: 'approve_invoice',
  });
  assert.deepEqual({ ...plainFields }, { COMM: 'Просто текст' });

  // saveNewStageComment без commentHistory показывает toast и не пишет
  const saved = await uiNoField.saveNewStageComment(55, 'Новый');
  assert.equal(saved, false);
  assert.ok(toasts.some((t) => /История комментариев/i.test(t.msg)));
});

test('index.html размещает #modal-comment-history после #modal-view и подключает comments.js до render.js/view.js', () => {
  const html = read('src', 'index.html');
  const css = read('src', 'css', 'styles.css');
  const viewModalIdx = html.indexOf('id="modal-view"');
  const histModalIdx = html.indexOf('id="modal-comment-history"');
  assert.ok(
    viewModalIdx > 0 && histModalIdx > viewModalIdx,
    '#modal-comment-history должен быть после #modal-view',
  );

  const chScriptIdx = html.indexOf('src="src/js/core/comment-history.js"');
  const uiScriptIdx = html.indexOf('src="src/js/ui/comments.js"');
  const renderScriptIdx = html.indexOf('src="src/js/ui/render.js"');
  const viewScriptIdx = html.indexOf('src/js/ui/modals/view.js"');
  assert.ok(chScriptIdx > 0 && uiScriptIdx > chScriptIdx);
  assert.ok(uiScriptIdx < renderScriptIdx && uiScriptIdx < viewScriptIdx);
  assert.ok(css.includes('@import "comments.css";'));
});

test('клик внутри блока комментария на 2D-карточке и Escape в inline-редакторе останавливают всплытие', () => {
  const { listeners } = createUiSandbox();
  const clickHandler = listeners.click[0].fn;
  const keydownEntry = listeners.keydown[0];
  assert.equal(keydownEntry.capture, true, 'Escape должен перехватываться в capture-фазе');

  let clickStopped = false;
  clickHandler({
    target: {
      closest: (sel) => (sel === '[data-comment-box][data-comment-context="card"]' ? {} : null),
    },
    stopPropagation: () => {
      clickStopped = true;
    },
    preventDefault: () => {},
  });
  assert.equal(
    clickStopped,
    true,
    'Клик внутри комментария 2D-карточки не должен открывать карточку',
  );

  let escStopped = false;
  let escPrevented = false;
  let editorClosed = false;
  const fakeSlot = { innerHTML: 'x', hidden: false };
  const fakeBody = { hidden: true };
  const fakeBox = {
    querySelector: (s) => (s === '[data-comment-editor-slot]' ? fakeSlot : fakeBody),
    classList: {
      remove: (cls) => {
        if (cls === 'is-editing') editorClosed = true;
      },
    },
  };
  const fakeEditor = {
    closest: (s) => (s === '[data-comment-box]' ? fakeBox : null),
  };
  keydownEntry.fn({
    key: 'Escape',
    target: { closest: (s) => (s === '[data-comment-editor]' ? fakeEditor : null) },
    preventDefault: () => {
      escPrevented = true;
    },
    stopPropagation: () => {
      escStopped = true;
    },
  });
  assert.equal(escStopped, true);
  assert.equal(escPrevented, true);
  assert.equal(editorClosed, true);
  assert.equal(fakeSlot.hidden, true);
  assert.equal(fakeBody.hidden, false);
});

test('render.js и view.js используют единый PurchaseCommentsUI.renderCommentBlock без .nova-card__comment', () => {
  const renderSrc = read('src', 'js', 'ui', 'render.js');
  const viewSrc = read('src', 'js', 'ui', 'modals', 'view.js');
  const cardsCss = read('src', 'css', 'cards.css');

  assert.doesNotMatch(renderSrc, /nova-card__comment/);
  assert.doesNotMatch(cardsCss, /\.nova-card__comment\b/);
  assert.match(renderSrc, /PurchaseCommentsUI\.renderCommentBlock\(/);
  assert.match(viewSrc, /PurchaseCommentsUI\.renderCommentBlock\(/);
  // Комментарий на 2D-карточке не ограничен вкладкой inbox (isFullView)
  assert.doesNotMatch(renderSrc, /isFullView\s*&&\s*cardCommentHtml/);
});

test('2D-карусель с одной записью ставит класс .is-single, центрирует карточку и отключает mask-image', () => {
  const renderSrc = read('src', 'js', 'ui', 'render.js');
  const cardsCss = read('src', 'css', 'cards.css');

  assert.match(renderSrc, /classList\.toggle\(\s*'is-single'\s*,\s*total === 1\s*\)/);
  assert.match(
    cardsCss,
    /\.carousel\.is-single\s+\.carousel__track\s*\{[^}]*justify-content:\s*center/,
  );
  assert.match(
    cardsCss,
    /\.carousel\.is-single\s+\.carousel__viewport\s*\{[^}]*mask-image:\s*none/,
  );
});

test('Review #1: refreshCommentViews обновляет ВСЕ совпадающие 2D-карточки (включая реальную после .carousel__clone)', () => {
  const item = {
    id: 42,
    stageId: 'ST6',
    COMM: 'Очень длинный текст комментария для проверки перерисовки всех карточек и клонов. '
      .repeat(3)
      .trim(),
    HIST: '',
  };
  const updatedBoxes = [];
  const makeCard = (isClone) => {
    const box = {
      outerHTML: '',
      _html: '',
    };
    Object.defineProperty(box, 'outerHTML', {
      get: () => box._html,
      set: (val) => {
        box._html = val;
        updatedBoxes.push({ isClone, val });
      },
    });
    const fakeBtn = { tabIndex: 0 };
    const novaCard = {
      querySelector: (sel) => {
        if (sel === '[data-comment-box][data-comment-context="card"]') return box;
        return null;
      },
      querySelectorAll: (sel) => (sel.includes('button') ? [fakeBtn] : []),
    };
    return {
      isClone,
      fakeBtn,
      closest: (sel) => (sel === '.carousel__clone' && isClone ? {} : null),
      querySelector: (sel) => (sel === '.nova-card' ? novaCard : null),
    };
  };

  const cloneCard = makeCard(true);
  const realCard = makeCard(false);
  const { ui, sandbox } = createUiSandbox({ items: [item] });
  sandbox.document.querySelector = () => cloneCard;
  sandbox.document.querySelectorAll = (sel) =>
    sel === '.purchase-card[data-id="42"]' ? [cloneCard, realCard] : [];

  ui.toggleCommentCollapse('card', 42, item.COMM);
  ui.refreshCommentViews(42);

  assert.equal(updatedBoxes.length, 2, 'Должны обновиться и клон, и реальная карточка');
  assert.equal(updatedBoxes[1].isClone, false);
  assert.ok(!updatedBoxes[1].val.includes('is-collapsed'), 'Реальная карточка должна развернуться');
  assert.equal(
    cloneCard.fakeBtn.tabIndex,
    -1,
    'Кнопки внутри клона должны оставаться tabIndex = -1',
  );
});

test('Review #2: сохранение правки в #modal-comment-history сбрасывает режим редактирования до перерисовки модалки', async () => {
  const ch = require('../src/js/core/comment-history.js');
  const hist = ch.appendStageComment('', '', {
    stageId: 'ST5',
    stageCode: 'ST-05',
    stageName: 'Загрузка счёта',
    action: 'manual',
    authorId: '175',
    authorName: 'Артем Гвардин',
    text: 'До правки',
    now: '2026-12-18T08:00:00.000Z',
  });
  const item = { id: 88, stageId: 'ST6', COMM: 'До правки', HIST: hist.serialized };
  const bodyEl = { innerHTML: '', querySelector: () => null };
  const histModalEl = { style: { display: 'flex' } };

  const { ui, sandbox, listeners } = createUiSandbox({ items: [item], freshItem: { ...item } });
  sandbox.document.getElementById = (id) => {
    if (id === 'comment-history-body') return bodyEl;
    if (id === 'modal-comment-history') return histModalEl;
    return null;
  };

  // Открываем историю и переводим запись в режим редактирования
  ui.openCommentHistoryModal(88);
  listeners.click[0].fn({
    target: {
      closest: (sel) =>
        sel === '[data-history-edit]' ? { getAttribute: () => hist.entry.id } : null,
    },
    preventDefault: () => {},
    stopPropagation: () => {},
  });
  assert.ok(
    bodyEl.innerHTML.includes('data-comment-editor'),
    'Модалка должна перейти в режим редактирования',
  );

  // Сохраняем правку — модалка должна сразу выйти из режима редактирования
  const ok = await ui.saveEditedComment(88, hist.entry.id, 'После правки');
  assert.equal(ok, true);
  assert.ok(
    !bodyEl.innerHTML.includes('data-comment-editor'),
    'После сохранения #modal-comment-history не должен оставаться в режиме редактирования',
  );
  assert.ok(bodyEl.innerHTML.includes('После правки'));
});

test('Review #5: SVG-иконка закрытия в #modal-comment-history имеет видимый stroke', () => {
  const html = read('src', 'index.html');
  const start = html.indexOf('id="modal-comment-history"');
  const end = html.indexOf('id="modal-invoice-preview"');
  const block = html.slice(start, end);
  assert.match(block, /<svg[^>]*stroke="currentColor"[^>]*>/);
});
