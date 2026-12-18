const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

function loadCommentHistory() {
  return require('../src/js/core/comment-history.js');
}

function loadUtilsWithCommentHistory() {
  const ch = loadCommentHistory();
  const utilsSrc = read('src', 'js', 'core', 'utils.js');
  const sandbox = {
    console,
    URL,
    CommentHistory: ch,
    actualFields: {},
    document: { getElementById: () => null },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(utilsSrc, sandbox);
  return sandbox;
}

test('decodeHtmlEntities декодирует &#91;...&#93;, именованные и hex сущности безопасно', () => {
  const ch = loadCommentHistory();
  assert.equal(
    ch.decodeHtmlEntities(
      '&#91;Импорт из chat60273&#93; &quot;Тест&quot; &amp; &#x5B;OK&#x5D;&nbsp;1',
    ),
    '[Импорт из chat60273] "Тест" & [OK] 1',
  );
  // Запредельные кодовые точки не должны падать
  assert.equal(ch.decodeHtmlEntities('A&#99999999;B&#x110000;C'), 'A&#99999999;B&#x110000;C');
});

test('cleanCommentText и cleanText убирают HTML-теги, декодируют сущности и безопасны с escapeHtml', () => {
  const ch = loadCommentHistory();
  const utils = loadUtilsWithCommentHistory();

  assert.equal(
    ch.cleanCommentText('<b>&#91;Импорт&#93;</b>\r\nстрока 2\n\n\n\nстрока 3'),
    '[Импорт]\nстрока 2\n\nстрока 3',
  );
  assert.equal(
    utils.cleanText('&#91;Импорт из chat60273&#93;  <b>текст</b>'),
    '[Импорт из chat60273] текст',
  );

  // XSS-вектор: сущности декодируются после удаления тегов, а escapeHtml экранирует < и >
  const xssDecoded = ch.cleanCommentText(
    '&lt;script&gt;alert(1)&lt;/script&gt;&#60;img onerror=1&#62;',
  );
  assert.equal(xssDecoded, '<script>alert(1)</script><img onerror=1>');
  const safeHtml = utils.escapeHtml(xssDecoded);
  assert.ok(!safeHtml.includes('<script>'));
  assert.ok(!safeHtml.includes('<img'));
  assert.equal(safeHtml, '&lt;script&gt;alert(1)&lt;/script&gt;&lt;img onerror=1&gt;');
});

test('readCommentHistory парсит валидный JSON v1 и безопасно обрабатывает повреждённый текст', () => {
  const ch = loadCommentHistory();
  const valid = JSON.stringify({
    version: 1,
    syncedComment: 'Привет',
    entries: [
      {
        id: 'c_1',
        stageId: 'ST6',
        stageCode: 'ST-06',
        stageName: 'Обработка',
        action: 'manual',
        authorId: '175',
        authorName: 'Артем',
        text: 'Привет',
        createdAt: '2026-12-18T10:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
        revisions: [],
      },
    ],
  });
  const parsed = ch.readCommentHistory(valid);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.syncedComment, 'Привет');
  assert.equal(parsed.value.entries.length, 1);

  const broken = ch.readCommentHistory('{not valid json!!!');
  assert.equal(broken.ok, false);
  assert.deepEqual(broken.value, { version: 1, syncedComment: '', entries: [] });
});

test('resolvePurchaseComments выбирает текущий этап, историю, legacy и внешние правки', () => {
  const ch = loadCommentHistory();
  const stageMeta = (id) =>
    ({
      ST5: { code: 'ST-05', name: 'Загрузка счёта' },
      ST6: { code: 'ST-06', name: 'Обработка счёта' },
    })[id] || { code: 'ST-01', name: 'Этап' };

  // 1. Старая закупка без commentHistory -> legacy read-only
  const legacyItem = {
    id: 2165,
    stageId: 'ST6',
    updatedBy: 175,
    updatedTime: '2026-12-17T10:00:00.000Z',
    COMM: '&#91;Импорт&#93; Старый текст',
    HIST: '',
  };
  const legacyRes = ch.resolvePurchaseComments(legacyItem, {
    commentField: 'COMM',
    historyField: 'HIST',
    userNames: { 175: 'Артем Гвардин' },
    getStageMeta: stageMeta,
  });
  assert.equal(legacyRes.current.isLegacy, true);
  assert.equal(legacyRes.current.text, '[Импорт] Старый текст');
  assert.equal(legacyRes.history.length, 0);
  assert.equal(ch.canEditCommentEntry(legacyRes.current, { ID: 175 }), false);

  // 2. Есть запись на ST5 и на ST6, сейчас этап ST6
  const histJson = JSON.stringify({
    version: 1,
    syncedComment: 'На шестом этапе',
    entries: [
      {
        id: 'c_1',
        stageId: 'ST5',
        stageCode: 'ST-05',
        stageName: 'Загрузка счёта',
        authorId: '10',
        authorName: 'Иван',
        text: 'На пятом этапе',
        createdAt: '2026-12-17T08:00:00.000Z',
        updatedAt: '2026-12-17T08:00:00.000Z',
        revisions: [],
      },
      {
        id: 'c_2',
        stageId: 'ST6',
        stageCode: 'ST-06',
        stageName: 'Обработка счёта',
        authorId: '175',
        authorName: 'Артем Гвардин',
        text: 'На шестом этапе',
        createdAt: '2026-12-18T08:00:00.000Z',
        updatedAt: '2026-12-18T08:00:00.000Z',
        revisions: [],
      },
    ],
  });
  const activeRes = ch.resolvePurchaseComments(
    { id: 1, stageId: 'ST6', COMM: 'На шестом этапе', HIST: histJson },
    { commentField: 'COMM', historyField: 'HIST', userNames: {}, getStageMeta: stageMeta },
  );
  assert.equal(activeRes.current.id, 'c_2');
  assert.equal(activeRes.history.length, 1);
  assert.equal(activeRes.history[0].id, 'c_1');
  assert.equal(activeRes.hasExternalLegacy, false);

  // 3. Внешняя правка ufCrm17_COMM отличается от syncedComment -> показываем как legacy current
  const externalRes = ch.resolvePurchaseComments(
    { id: 1, stageId: 'ST6', COMM: 'Правлено вручную в Б24', HIST: histJson },
    { commentField: 'COMM', historyField: 'HIST', userNames: {}, getStageMeta: stageMeta },
  );
  assert.equal(externalRes.hasExternalLegacy, true);
  assert.equal(externalRes.current.isLegacy, true);
  assert.equal(externalRes.current.text, 'Правлено вручную в Б24');
  assert.equal(externalRes.history.length, 2);
});

test('appendStageComment сохраняет legacy-комментарий при первой записи и не затирает повторный этап', () => {
  const ch = loadCommentHistory();
  const first = ch.appendStageComment('', '&#91;Импорт&#93; Первый', {
    stageId: 'ST6',
    stageCode: 'ST-06',
    stageName: 'Обработка счёта',
    action: 'manual',
    authorId: '175',
    authorName: 'Артем Гвардин',
    text: 'Новый комментарий',
    now: '2026-12-18T10:00:00.000Z',
    legacyMeta: {
      stageId: 'ST6',
      stageCode: 'ST-06',
      stageName: 'Обработка счёта',
      authorId: '223',
      authorName: 'Илья Лукин',
      createdAt: '2026-12-16T10:00:00.000Z',
    },
  });
  assert.equal(first.history.entries.length, 2);
  assert.equal(first.history.entries[0].action, 'legacy');
  assert.equal(first.history.entries[0].text, '[Импорт] Первый');
  assert.equal(first.history.entries[1].text, 'Новый комментарий');
  assert.equal(first.syncedComment, 'Новый комментарий');

  // Повторный комментарий на том же этапе ST6 добавляет новую запись, прошлую не стирает
  const second = ch.appendStageComment(first.serialized, 'Новый комментарий', {
    stageId: 'ST6',
    stageCode: 'ST-06',
    stageName: 'Обработка счёта',
    action: 'send_to_rework',
    authorId: '10',
    authorName: 'Экономист',
    text: 'Доработать повторно',
    now: '2026-12-18T11:00:00.000Z',
  });
  assert.equal(second.history.entries.length, 3);
  assert.equal(second.history.entries[2].text, 'Доработать повторно');
});

test('editCommentEntry проверяет права, пишет revisions и не вызывает ложную внешнюю правку при правке старого этапа', () => {
  const ch = loadCommentHistory();
  const step1 = ch.appendStageComment('', '', {
    stageId: 'ST5',
    stageCode: 'ST-05',
    stageName: 'Загрузка счёта',
    action: 'approve_terms',
    authorId: '175',
    authorName: 'Артем Гвардин',
    text: 'Комментарий на ST-05',
    now: '2026-12-17T10:00:00.000Z',
  });

  // Закупка перешла на ST6 без нового комментария -> COMM по-прежнему "Комментарий на ST-05"
  const st5EntryId = step1.entry.id;

  // Пустой текст отклоняется
  const emptyEdit = ch.editCommentEntry(
    step1.serialized,
    st5EntryId,
    '   ',
    { ID: 175, name: 'Артем Гвардин' },
    'ST6',
  );
  assert.equal(emptyEdit.ok, false);

  // Чужой пользователь не может править
  const foreignEdit = ch.editCommentEntry(
    step1.serialized,
    st5EntryId,
    'Чужая правка',
    { ID: 999, name: 'Чужой' },
    'ST6',
  );
  assert.equal(foreignEdit.ok, false);

  // Текст без изменений -> changed: false
  const sameEdit = ch.editCommentEntry(
    step1.serialized,
    st5EntryId,
    'Комментарий на ST-05',
    { ID: 175, name: 'Артем Гвардин' },
    'ST6',
  );
  assert.equal(sameEdit.ok, true);
  assert.equal(sameEdit.changed, false);

  // Автор правит прошлый этап ST5, находясь на ST6 -> shouldSyncPlainComment === false, syncedComment не меняется
  const pastEdit = ch.editCommentEntry(
    step1.serialized,
    st5EntryId,
    'Исправленный ST-05',
    { ID: 175, name: 'Артем Гвардин' },
    'ST6',
    '2026-12-18T12:00:00.000Z',
  );
  assert.equal(pastEdit.ok, true);
  assert.equal(pastEdit.changed, true);
  assert.equal(pastEdit.shouldSyncPlainComment, false);
  assert.equal(pastEdit.history.syncedComment, 'Комментарий на ST-05');
  assert.equal(pastEdit.entry.text, 'Исправленный ST-05');
  assert.equal(pastEdit.entry.revisions.length, 1);
  assert.equal(pastEdit.entry.revisions[0].text, 'Комментарий на ST-05');

  // Проверка отсутствия ложного legacy-дубликата при чтении на ST6 со старым COMM!
  const resolved = ch.resolvePurchaseComments(
    { id: 1, stageId: 'ST6', COMM: 'Комментарий на ST-05', HIST: pastEdit.serialized },
    {
      commentField: 'COMM',
      historyField: 'HIST',
      userNames: {},
      getStageMeta: () => ({ code: 'ST-06', name: 'Обработка' }),
    },
  );
  assert.equal(resolved.hasExternalLegacy, false);
  assert.equal(resolved.current, null);
  assert.equal(resolved.history.length, 1);
  assert.equal(resolved.history[0].text, 'Исправленный ST-05');

  // Правка активного комментария текущего этапа (ST5) -> shouldSyncPlainComment === true
  const curEdit = ch.editCommentEntry(
    pastEdit.serialized,
    st5EntryId,
    'Ещё правка ST-05',
    { ID: 175, name: 'Артем Гвардин' },
    'ST5',
    '2026-12-18T12:05:00.000Z',
  );
  assert.equal(curEdit.ok, true);
  assert.equal(curEdit.shouldSyncPlainComment, true);
  assert.equal(curEdit.syncedComment, 'Ещё правка ST-05');
  assert.equal(curEdit.entry.revisions.length, 2);
});

test('isLongComment и canEditCommentEntry работают по правилам спецификации', () => {
  const ch = loadCommentHistory();
  assert.equal(ch.isLongComment('Короткий комментарий'), false);
  assert.equal(ch.isLongComment('Строка 1\nСтрока 2'), false);
  assert.equal(ch.isLongComment('Строка 1\nСтрока 2\nСтрока 3'), true);
  assert.equal(ch.isLongComment('А'.repeat(141)), true);
  assert.equal(ch.isLongComment('А'.repeat(140)), false);

  assert.equal(ch.canEditCommentEntry({ authorId: '175', isLegacy: false }, { ID: 175 }), true);
  assert.equal(ch.canEditCommentEntry({ authorId: '175', isLegacy: false }, { ID: '175' }), true);
  assert.equal(ch.canEditCommentEntry({ authorId: '175', isLegacy: false }, { ID: 200 }), false);
  assert.equal(ch.canEditCommentEntry({ authorId: '175', isLegacy: true }, { ID: 175 }), false);
  assert.equal(ch.canEditCommentEntry({ authorId: '', isLegacy: false }, { ID: 175 }), false);
});

test('serializeCommentHistory соблюдает лимит 56000 байт UTF-8 на кириллице и сохраняет свежую запись', () => {
  const ch = loadCommentHistory();
  const bigCyrillic = 'КириллическийТекст'.repeat(250); // ~9000 байт в UTF-8
  const entries = [];
  for (let i = 0; i < 10; i += 1) {
    entries.push({
      id: `c_${i}`,
      stageId: `ST${i}`,
      stageCode: `ST-0${i}`,
      stageName: 'Этап',
      action: 'manual',
      authorId: '175',
      authorName: 'Артем',
      text: `Запись ${i}: ${bigCyrillic}`,
      createdAt: `2026-12-18T0${i}:00:00.000Z`,
      updatedAt: `2026-12-18T0${i}:00:00.000Z`,
      revisions: [
        {
          text: `Старая версия ${i}: ${bigCyrillic}`,
          editedAt: `2026-12-18T0${i}:05:00.000Z`,
          editedBy: '175',
          editedByName: 'Артем',
        },
      ],
    });
  }
  const serialized = ch.serializeCommentHistory({ version: 1, syncedComment: 'ok', entries });
  assert.ok(ch.utf8ByteLength(serialized) <= ch.MAX_HISTORY_BYTES);
  const parsed = ch.readCommentHistory(serialized);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.value.entries.length >= 1);
  assert.equal(parsed.value.entries[parsed.value.entries.length - 1].id, 'c_9');
});

test('CRM mapping содержит необязательное поле commentHistory и оно не чистится при откате стадии', () => {
  const configSrc = read('src', 'js', 'core', 'config.js');
  const crmSrc = read('src', 'js', 'logic', 'settings', 'crm.js');
  const initSrc = read('src', 'js', 'core', 'init.js');
  const pureUtils = require('../src/js/core/pure-utils.js');

  assert.match(configSrc, /commentHistory:\s*''/);
  assert.match(crmSrc, /optional\s*=\s*\[[^\]]*'commentHistory'/);
  assert.match(crmSrc, /key:\s*'commentHistory'[^}]*История комментариев/);
  assert.match(initSrc, /'commentHistory'/);
  assert.ok(!pureUtils.rollbackClearKeysForStage(1).includes('commentHistory'));
  assert.ok(!pureUtils.rollbackClearKeysForStage(6).includes('commentHistory'));
});

test('NovaIcons содержит SVG-иконку history без эмодзи', () => {
  const iconsSrc = read('src', 'js', 'ui', 'nova-port', 'icons.js');
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(iconsSrc, sandbox);

  const svg = sandbox.window.NovaIcons.icon('history', 14);
  assert.match(svg, /^<svg\b[^>]*width="14"[^>]*height="14"[^>]*>.*<\/svg>$/);
  assert.equal(/\p{Extended_Pictographic}/u.test(svg), false);
});

test('Review #3: readCommentHistory и resolvePurchaseComments разворачивают UF-массив Bitrix24', () => {
  const ch = loadCommentHistory();
  const payload = JSON.stringify({
    version: 1,
    syncedComment: 'Из массива',
    entries: [
      {
        id: 'c_arr',
        stageId: 'ST6',
        stageCode: 'ST-06',
        stageName: 'Обработка',
        authorId: '175',
        authorName: 'Артем',
        text: 'Из массива',
        createdAt: '2026-12-18T10:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
        revisions: [],
      },
    ],
  });

  const parsed = ch.readCommentHistory([payload]);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.entries.length, 1);
  assert.equal(parsed.value.entries[0].id, 'c_arr');

  const resolved = ch.resolvePurchaseComments(
    { id: 1, stageId: 'ST6', COMM: ['Из массива'], HIST: [payload] },
    {
      commentField: 'COMM',
      historyField: 'HIST',
      userNames: {},
      getStageMeta: () => ({ code: 'ST-06', name: 'Обработка' }),
    },
  );
  assert.equal(resolved.current.id, 'c_arr');
  assert.equal(resolved.hasExternalLegacy, false);
});

test('Review #4: правка записи в истории при наличии внешней правки ufCrm17_COMM не затирает внешнюю правку', () => {
  const ch = loadCommentHistory();
  const step1 = ch.appendStageComment('', '', {
    stageId: 'ST5',
    stageCode: 'ST-05',
    stageName: 'Загрузка счёта',
    action: 'manual',
    authorId: '175',
    authorName: 'Артем Гвардин',
    text: 'Старый текст',
    now: '2026-12-17T10:00:00.000Z',
  });

  // Извне в Б24 изменили ufCrm17_COMM на 'Внешняя правка Б24' (на той же стадии ST5!)
  const edited = ch.editCommentEntry(
    step1.serialized,
    step1.entry.id,
    'Поправил в истории',
    { ID: 175, name: 'Артем Гвардин' },
    'ST5',
    '2026-12-18T12:00:00.000Z',
    'Внешняя правка Б24',
  );
  assert.equal(edited.ok, true);
  assert.equal(edited.changed, true);
  assert.equal(
    edited.shouldSyncPlainComment,
    false,
    'При активной внешней правке ufCrm17_COMM не должен перезаписываться',
  );
  assert.equal(edited.history.syncedComment, 'Старый текст');
});
