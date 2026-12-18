# Поэтапные комментарии с редактированием, историей, сворачиванием и фиксом 2D-карточки — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить поэтапные комментарии с редактированием автором и сохранением истории правок в JSON-поле CRM `commentHistory`, сворачивание длинных комментариев, унификацию блока комментария в 2D-карточке и детальном просмотре (строго на SVG-иконках), а также исправить центрирование и маску одиночной 2D-карточки.

**Architecture:** Чистый UMD-модуль `app/src/js/core/comment-history.js` инкапсулирует схему `version: 1`, UTF-8-бюджет `56000` байт, определение текущего комментария, legacy/external-миграцию, проверку прав автора и декодирование HTML-сущностей. UI-модуль `app/src/js/ui/comments.js` рендерит единый блок для `view.js` и `render.js`, управляет сворачиванием, inline-добавлением/редактированием, свежим чтением `crm.item.get` перед записью и модальным окном `#modal-comment-history`.

**Tech Stack:** Vanilla JavaScript (глобальные скрипты в `app/src/index.html`), CSS (`app/src/css/`), Node.js built-in test runner (`node --test`), Prettier / ESLint / Stylelint.

**Spec:** `docs/superpowers/specs/2026-12-18-stage-comments-history-design.md`

## Global Constraints

- Ноль эмодзи в UI, кнопках, заголовках и toast-уведомлениях — только inline SVG через `NovaIcons` (Lucide 24×24, stroke 2).
- Vanilla JS без новых зависимостей; безопасная работа с DOM (`escapeHtml` / `textContent`), защита от XSS при декодировании HTML-сущностей.
- Не придумывать код CRM-поля: `DEFAULT_MAPPING.commentHistory = ''`; не автосоздавать поля в Битрикс24.
- Без настроенного поля `commentHistory` унифицированный вид, сворачивание и декодирование сущностей работают по `actualFields.comment`, а попытка добавить/отредактировать через UI показывает понятный toast.
- JSON-бюджет строго **`56000` байт в UTF-8** (под лимит MySQL `TEXT` 65 535 байт с учётом кириллицы).
- `commentHistory` не очищается при откате стадии (`rollbackClearKeysForStage`).
- Порядок подключения скриптов обновляется в `app/src/index.html`, стили — через `@import` в `app/src/css/styles.css`.

## Review Focus

1. **Повреждённый или не-JSON текст в поле `commentHistory`** (например, ручная правка в Б24) — не должен ронять рендер; `readCommentHistory` возвращает безопасный fallback и не теряет `actualFields.comment` (тест в Task 1).
2. **Внешняя правка `ufCrm17_COMM` против правки старого этапа в истории** — правка комментария прошлого этапа не трогает `ufCrm17_COMM` и `syncedComment` и не вызывает ложное «воскрешение» старого текста; настоящая внешняя правка `ufCrm17_COMM` определяется через расхождение с `syncedComment` и сохраняется как legacy при следующей записи (тест в Task 1).
3. **XSS через HTML-сущности (`&lt;script&gt;`, `&#60;img onerror=1&#62;`) и `&#91;...&#93;`** — декодирование в `decodeHtmlEntities` + `cleanText` превращает `&#91;` в `[`, но вывод через `escapeHtml` гарантирует отсутствие неэкранированного HTML (тесты в Task 1 и Task 4).
4. **Переполнение кириллицей (> 56 000 байт UTF-8 при < 56 000 символов)** — обрезка в `serializeCommentHistory` опирается на байты UTF-8, сначала урезает старые `revisions`, потом старые `entries`, и никогда не удаляет самую свежую запись (тест в Task 1).
5. **Клик по кнопкам комментария на 2D-карточке и `Escape` в inline-редакторе поверх `#modal-view`** — кнопки комментария на карточке останавливают всплытие (не открывают `#modal-view`), а `Escape` в textarea закрывает только inline-редактор, не закрывая шторку/модалку (тест в Task 4).

---

### Task 1: Чистый модуль `comment-history.js` и декодирование HTML-сущностей в `utils.js`

**Files:**
- Create: `app/src/js/core/comment-history.js`
- Modify: `app/src/js/core/utils.js:137-145`
- Modify: `app/src/index.html:2679-2685`
- Test: `app/tests/comment-history.test.js`

**Interfaces:**
- Consumes: none (standalone UMD module).
- Produces: `window.CommentHistory` (и `module.exports` для Node):
  - `MAX_HISTORY_BYTES = 56000`
  - `LONG_COMMENT_CHAR_LIMIT = 140`
  - `LONG_COMMENT_LINE_LIMIT = 2`
  - `decodeHtmlEntities(text) -> string`
  - `cleanCommentText(text) -> string`
  - `utf8ByteLength(str) -> number`
  - `isLongComment(text) -> boolean`
  - `canEditCommentEntry(entry, currentUser) -> boolean`
  - `readCommentHistory(raw) -> { ok: boolean, value: { version: 1, syncedComment: string, entries: Array }, error: string | null }`
  - `serializeCommentHistory(state, maxBytes?) -> string`
  - `resolvePurchaseComments(item, opts) -> { current: Entry | null, history: Array<Entry>, allEntries: Array<Entry>, hasExternalLegacy: boolean, historyCount: number, hasAny: boolean }`
  - `appendStageComment(rawHistory, legacyPlainText, payload) -> { history, entry, serialized, syncedComment }`
  - `editCommentEntry(rawHistory, entryId, newText, editor, currentStageId) -> { ok: boolean, error?: string, changed: boolean, history?, entry?, serialized?, shouldSyncPlainComment: boolean, syncedComment?: string }`

- [ ] **Step 1: Написать падающие unit-тесты в `app/tests/comment-history.test.js`**

Покрыть все ключевые сценарии и 4 пункта Review Focus:
- `decodeHtmlEntities` декодирует `&#91;Импорт из chat60273&#93;`, `&quot;`, `&amp;`, `&nbsp;`, hex `&#x5B;`, и безопасно пропускает невалидные/запредельные коды (`&#99999999;`).
- `cleanCommentText` убирает HTML-теги, декодирует сущности, сохраняет одиночные и двойные переносы строк `\n`, схлопывает 3+ пустых строк.
- `cleanText` из `utils.js` тоже декодирует `&#91;...&#93;` и сохраняет защиту от XSS при последующем `escapeHtml`.
- `readCommentHistory` корректно парсит валидный JSON v1 и возвращает `{ ok: false, value: { version: 1, syncedComment: '', entries: [] } }` на мусоре/не-JSON без исключения.
- `resolvePurchaseComments`:
  - выбирает самую свежую запись с `entry.stageId === item.stageId` как `current`, остальные — в `history` (от нового к старому);
  - на пустой истории и непустом `ufCrm17_COMM` возвращает read-only legacy `current` (`isLegacy: true`);
  - на непустой истории, когда `ufCrm17_COMM` равен `syncedComment`, не создаёт дубликат даже если на текущем этапе комментария нет;
  - на непустой истории, когда `ufCrm17_COMM` изменён извне (`!== syncedComment`), показывает внешний текст как `current` (`isLegacy: true`, `hasExternalLegacy: true`), сохраняя остальные записи в `history`.
- `appendStageComment`:
  - при пустой истории и непустом `legacyPlainText` сначала добавляет `action: 'legacy'` запись, затем новую запись, и обновляет `syncedComment`;
  - при повторном входе на тот же этап добавляет новую запись, оставляя прошлую в `entries`.
- `editCommentEntry`:
  - отклоняет пустой текст (`ok: false`), при неизменном тексте возвращает `changed: false` без создания ревизии;
  - при правке добавляет прежний `entry.text` в `entry.revisions`, обновляет `text` и `updatedAt`;
  - если правится активная запись текущего этапа -> `shouldSyncPlainComment: true` и обновляет `syncedComment`;
  - если правится запись прошлого этапа -> `shouldSyncPlainComment: false` и НЕ меняет `syncedComment` (повторный `resolvePurchaseComments` со старым `ufCrm17_COMM` не создаёт ложный legacy-дубликат!).
- `canEditCommentEntry`: `true` только если `currentUser.ID` совпадает с `entry.authorId` и `!entry.isLegacy`.
- `isLongComment`: `true` при `> 140` символах или `> 2` строках, `false` для коротких.
- `serializeCommentHistory`: проверяет бюджет в **байтах UTF-8** на кириллице (`utf8ByteLength(serialized) <= 56000`), сначала подрезает старые `revisions`, потом старые `entries`, сохраняя последнюю запись целой.

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `node --test app/tests/comment-history.test.js`
Expected: FAIL (`Cannot find module '../src/js/core/comment-history.js'`).

- [ ] **Step 3: Реализовать `app/src/js/core/comment-history.js`, обновить `cleanText` в `app/src/js/core/utils.js` и подключить скрипт в `app/src/index.html`**

- В `app/src/js/core/comment-history.js` реализовать UMD-экспорт (`window.CommentHistory` и `module.exports`).
- В `app/src/js/core/utils.js` в `cleanText(text)` после `.replace(/<[^>]*>/g, '')` вызывать `decodeHtmlEntities` (через `window.CommentHistory.decodeHtmlEntities` с локальным fallback, чтобы `utils.js` оставался автономным в тестах).
- В `app/src/index.html` подключить `<script src="src/js/core/comment-history.js" defer></script>` сразу после `pure-utils.js` и до `utils.js`.

- [ ] **Step 4: Запустить тесты и убедиться, что все проходят**

Run: `node --test app/tests/comment-history.test.js`
Expected: PASS (0 failures).

- [ ] **Step 5: Проверить существующие тесты на регрессии**

Run: `cd app && npm test`
Expected: PASS.

---

### Task 2: Маппинг CRM-поля `commentHistory` и SVG-иконка `history`

**Files:**
- Modify: `app/src/js/core/config.js:40-46`
- Modify: `app/src/js/core/init.js:150-175` и `app/src/js/core/init.js:840-855`
- Modify: `app/src/js/logic/settings/crm.js:25-35` и `app/src/js/logic/settings/crm.js:125-140`
- Modify: `app/src/js/ui/nova-port/icons.js:90-100`
- Test: `app/tests/comment-history.test.js`

**Interfaces:**
- Consumes: существующая структура `DEFAULT_MAPPING`, `settings.mapping`, `NovaIcons`.
- Produces:
  - `DEFAULT_MAPPING.commentHistory = ''`
  - `actualFields.commentHistory` (из маппинга или автопоиска по `['история комментариев', 'comment_history', 'commenthistory']`)
  - `NovaIcons.icon('history', size, extraClass)` — inline SVG иконка Lucide `history` (без эмодзи).

- [ ] **Step 1: Добавить падающие тесты в `app/tests/comment-history.test.js`**

Проверить:
- `config.js` содержит `commentHistory: ''` в `DEFAULT_MAPPING`.
- `crm.js` включает `commentHistory` в `optional` и в `fieldsToMap` (`[Тех] История комментариев (JSON)`).
- `init.js` инициализирует ключ `commentHistory` в `applyActualFieldsFromMapping` и `autoMapInitFields`.
- `pure-utils.js` `rollbackClearKeysForStage(1)` НЕ содержит `'commentHistory'`.
- `NovaIcons.icon('history', 14)` возвращает валидный `<svg ...>` и не содержит эмодзи.

- [ ] **Step 2: Запустить тест и убедиться, что новые проверки падают**

Run: `node --test app/tests/comment-history.test.js`
Expected: FAIL на проверках `commentHistory` / `NovaIcons.icon('history')`.

- [ ] **Step 3: Внести правки в `config.js`, `init.js`, `crm.js`, `icons.js`**

- В `config.js`: добавить `commentHistory: ''` в `DEFAULT_MAPPING`.
- В `crm.js`: добавить `'commentHistory'` в `optional` и `{ key: 'commentHistory', label: '[Тех] История комментариев (JSON)' }` в `fieldsToMap` (плюс в `autoMapFields.titleMap`: `commentHistory: ['история комментариев', 'comment_history', 'commenthistory']`).
- В `init.js`: добавить `'commentHistory'` в `applyActualFieldsFromMapping` и `searchTerms` в `autoMapInitFields`.
- В `icons.js`: добавить в `PATHS`:
  `history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'`

- [ ] **Step 4: Запустить тесты**

Run: `node --test app/tests/comment-history.test.js`
Expected: PASS.

---

### Task 3: Единый UI-компонент комментариев, модалка истории и CRM-хелпер записи (`comments.js` + `comments.css`)

**Files:**
- Create: `app/src/js/ui/comments.js`
- Create: `app/src/css/comments.css`
- Modify: `app/src/css/styles.css:15-21`
- Modify: `app/src/index.html` (добавить разметку `#modal-comment-history` после `#modal-view` и `<script src="src/js/ui/comments.js" defer></script>` до `render.js` и `view.js`)
- Test: `app/tests/comments-ui.test.js`

**Interfaces:**
- Consumes: `CommentHistory` (Task 1), `NovaIcons` (Task 2), `escapeHtml`, `openModal`/`closeModal`, `bx24CallWithTimeout`, `showToast`, `logAction`, `spStages`, `userNames`, `currentUser`, `actualFields`, `fieldDefs`, `items`, `ENTITY_TYPE_ID`.
- Produces: `window.PurchaseCommentsUI`:
  - `renderCommentBlock(item, opts)` where `opts = { context: 'view' | 'card', stageColor, stageCode, stageName }` -> HTML string
  - `buildActionCommentFields(item, commentText, opts)` where `opts = { targetStageId, action, latestItem }` -> `Promise<Record<string, string>>` (делает свежее чтение `crm.item.get`, если `latestItem` не передан и `actualFields.commentHistory` настроено; при ошибке чтения логирует warning и использует кэш `item`)
  - `openCommentHistoryModal(purchaseId)`
  - `saveNewStageComment(purchaseId, text)` -> `Promise<boolean>`
  - `saveEditedComment(purchaseId, entryId, text)` -> `Promise<boolean>`
  - `isCommentCollapsed(context, purchaseId, text)` / `toggleCommentCollapse(context, purchaseId)`
  - `refreshCommentViews(purchaseId)` (обновляет открытую шторку `#modal-view` и карточку в DOM без потери позиции)

- [ ] **Step 1: Написать падающие тесты в `app/tests/comments-ui.test.js`**

Проверить:
- `renderCommentBlock` для `context: 'card'` и `context: 'view'` использует единую структуру `.pm-comment` (без `.nova-card__comment`), без единого эмодзи (проверка regex `/\p{Extended_Pictographic}/u` на всём рендере и исходнике `comments.js`!).
- Длинный комментарий (> 140 символов или > 2 строк) по умолчанию рендерится с классом `.is-collapsed` и кнопкой «Развернуть» (`aria-expanded="false"`), короткий — развёрнутым (`aria-expanded="true"`).
- Мини-иконка истории (SVG `history` + счётчик) отображается при наличии прошлых этапов или правок у текущего комментария; при отсутствии истории и правок — скрыта.
- Кнопка редактирования (SVG `edit`) видна только автору (`entry.authorId === currentUser.ID`) и скрыта для чужого автора и для `isLegacy`.
- Кнопка добавления (SVG `plus` / «Добавить комментарий») отображается только при `context: 'view'`, и отсутствует в `context: 'card'`.
- Если на текущем этапе комментария нет, но есть прошлые: в `card` рендерится компактная строка с кнопкой истории; в `view` — строка с историей и кнопкой «Добавить»; если нет ни комментария, ни истории — в `card` пустая строка `''`, в `view` — компактная кнопка «Добавить комментарий».
- Все интерактивные элементы внутри блока на 2D-карточке не пропускают клик к `.purchase-card__surface` (`stopPropagation` в делегированном обработчике); `Escape` в активном inline-редакторе отменяет форму и вызывает `stopPropagation()`, не закрывая модалку.
- `buildActionCommentFields`: при настроенном `commentHistory` читает свежую карточку через `crm.item.get` (или использует переданный `latestItem`), объединяет новую запись с существующими (привязка к `targetStageId`), возвращает оба поля (`comment` и `commentHistory`); при ошибке `crm.item.get` не падает и делает fallback на кэшированный `item`; без настроенного `commentHistory` возвращает только `actualFields.comment`.
- `saveNewStageComment` / `saveEditedComment` без настроенного `commentHistory` показывают toast с подсказкой о настройке и не вызывают `crm.item.update`.
- В `app/src/index.html` `#modal-comment-history` расположен ПОСЛЕ `#modal-view`, а `comments.js` подключён после `comment-history.js` и до `render.js` и `view.js`.

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `node --test app/tests/comments-ui.test.js`
Expected: FAIL (`Cannot find module` / `PurchaseCommentsUI is undefined`).

- [ ] **Step 3: Реализовать `app/src/js/ui/comments.js`, `app/src/css/comments.css`, подключить в `styles.css` и `index.html`**

- `comments.js`:
  - Реализовать `renderCommentBlock`, `renderHistoryModalContent`, `openCommentHistoryModal`, `buildActionCommentFields`, `saveNewStageComment`, `saveEditedComment`, делегирование кликов (`document.addEventListener('click', ...)`), клавиатуру (`Ctrl+Enter` сохранить, `Escape` в capture/local для отмены inline-редактора с `stopPropagation()`).
  - При успешном сохранении обновлять `item[actualFields.commentHistory]` (и `item[actualFields.comment]`, если `shouldSyncPlainComment`), перерисовывать 2D-карточку, открытый `#modal-view` и открытый `#modal-comment-history` (если он открыт).
  - Никаких эмодзи ни в разметке, ни в сообщениях!
- `comments.css`:
  - Единые стили `.pm-comment` (нейтральный `var(--surface)`, тонкая рамка `var(--line)`, полоска `3px` слева цветом `--comment-accent`, адаптивные отступы внутри `.nova-card` и `.purchase-modal__content`), `.pm-comment--collapsed .pm-comment__text` (`-webkit-line-clamp: 2`), `.pm-comment__icon-btn` (компактные 24×24 кнопки со значками 13–14px), `.pm-comment__editor`, и стили `#modal-comment-history` (`z-index` выше `#modal-view`, хронологическая лента записей, блок `<details class="pm-comment-revisions">` для правок).
- `styles.css`: добавить `@import "comments.css";`.
- `index.html`: добавить разметку `#modal-comment-history` после `#modal-view` и `<script src="src/js/ui/comments.js" defer></script>` до `render.js` и `view.js`.

- [ ] **Step 4: Запустить тесты**

Run: `node --test app/tests/comments-ui.test.js`
Expected: PASS.

---

### Task 4: Интеграция записи истории комментариев в действия этапов (`actions.js` и `delivery.js`)

**Files:**
- Modify: `app/src/js/logic/actions.js:140-560`
- Modify: `app/src/js/ui/modals/delivery.js:807-865`
- Test: `app/tests/comment-actions.test.js`

**Interfaces:**
- Consumes: `window.PurchaseCommentsUI.buildActionCommentFields(item, commentText, opts)`.
- Produces: все 10 действий с комментариями (`remove_postpone`, `send_to_work`, `send_to_rework`, `approve_terms`, `reject_terms`, `approve_invoice`, `reject_invoice`, `confirm_payment`, `confirm_receipt`, `mark_delivery_arrived`) при непустом комментарии сохраняют и `actualFields.comment`, и `actualFields.commentHistory` (привязка: к `targetStageId` при переходе стадии, к `item.stageId` при действии на текущей стадии).

- [ ] **Step 1: Написать падающие тесты в `app/tests/comment-actions.test.js`**

Проверить через `vm` (по образцу `invoice-preview.test.js`):
- `send_to_rework`: использует уже загруженный `latestItem`, добавляет запись в `commentHistory` с `stageId = targetStageId` (стадия «Корректировка») и `action = 'send_to_rework'`, синхронизирует `actualFields.comment`.
- `approve_terms`: добавляет запись в `commentHistory` с `stageId = targetStageId` (стадия «Загрузка счёта»), сохраняет предыдущие записи из свежего `crm.item.get`.
- `remove_postpone` и `send_to_work`: при непустом комментарии привязывают запись к текущей `item.stageId`.
- `executeMarkDeliveryArrived` в `delivery.js`: при непустом комментарии сохраняет `commentHistory` с `item.stageId` и `action = 'mark_delivery_arrived'`; при пустом комментарии `commentHistory` не трогает.

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `node --test app/tests/comment-actions.test.js`
Expected: FAIL (в `crm.item.update` не передаётся `commentHistory`).

- [ ] **Step 3: Подключить `buildActionCommentFields` в `actions.js` и `delivery.js`**

- В `actions.js`:
  - Для `remove_postpone`, `send_to_work` и основного перехода (`approve_terms`, `reject_terms`, `approve_invoice`, `reject_invoice`, `confirm_payment`, `confirm_receipt`): если `comment && comment.trim()`, вызвать `await window.PurchaseCommentsUI.buildActionCommentFields(item, comment, { targetStageId, action: type })` и смержить поля в `fields` (с блокировкой submit-кнопки на время запроса, если её ещё нет).
  - Для `send_to_rework`: передать `{ targetStageId, action: 'send_to_rework', latestItem }` в `buildActionCommentFields` и включить результат в `reworkFields` (и обновить локальный `item` после успеха).
- В `delivery.js`:
  - В `executeMarkDeliveryArrived`: если `cleanComment`, сделать async-шаг `buildActionCommentFields(item, cleanComment, { targetStageId: item.stageId, action: 'mark_delivery_arrived' })` перед `crm.item.update`.

- [ ] **Step 4: Запустить тесты**

Run: `node --test app/tests/comment-actions.test.js`
Expected: PASS.

---

### Task 5: Унификация комментария в `view.js` и `render.js` + фикс одиночной 2D-карточки

**Files:**
- Modify: `app/src/js/ui/modals/view.js:605-612` и `app/src/js/ui/modals/view.js:870-890`
- Modify: `app/src/js/ui/render.js:955-975` и `app/src/js/ui/render.js:1580-1736`
- Modify: `app/src/css/cards.css:32-55`, `app/src/css/cards.css:918-930`, `app/src/css/cards.css:1470-1580`
- Modify: `app/src/css/drawer.css:635-678` (убрать дублирующиеся правила `.pm-comment*`, перенесённые в `comments.css`)
- Test: `app/tests/comments-ui.test.js` (добавить проверки интеграции `view.js`, `render.js` и одиночной 2D-карточки)

**Interfaces:**
- Consumes: `window.PurchaseCommentsUI.renderCommentBlock(item, opts)` (Task 3).
- Produces:
  - Детальный просмотр (`view.js`) и 2D-карточка (`render.js`) используют один и тот же `PurchaseCommentsUI.renderCommentBlock`.
  - В 2D-карточке комментарий показывается на всех вкладках (`my_requests`, `inbox`, `all`), а не только при `activeTab === 'inbox'`.
  - При `total === 1` в `initializePurchaseCarousel` контейнер `.carousel` получает класс `is-single`; в `cards.css` `.carousel.is-single .carousel__track` центрирует карточку (`justify-content: center`), а `.carousel.is-single .carousel__viewport` отключает `-webkit-mask-image` / `mask-image`.

- [ ] **Step 1: Написать падающие тесты в `app/tests/comments-ui.test.js`**

Проверить:
- `render.js` больше не рендерит `.nova-card__comment` и не ограничивает показ комментария условием `isFullView` (`activeTab === 'inbox'`), а вызывает `PurchaseCommentsUI.renderCommentBlock(item, { context: 'card', ... })`.
- `view.js` вызывает `PurchaseCommentsUI.renderCommentBlock(item, { context: 'view', ... })` вместо ручного `<div class="pm-comment">` с `item.updatedBy`.
- `initializePurchaseCarousel` при `total === 1` добавляет класс `is-single` на `.carousel` (и снимает при `total !== 1`).
- `cards.css` содержит правила для `.carousel.is-single .carousel__track` (`justify-content: center`) и `.carousel.is-single .carousel__viewport` (`mask-image: none`).

- [ ] **Step 2: Запустить тест и убедиться, что новые проверки падают**

Run: `node --test app/tests/comments-ui.test.js`
Expected: FAIL.

- [ ] **Step 3: Обновить `view.js`, `render.js`, `cards.css`, `drawer.css`**

- В `view.js`: заменить ручную сборку `.pm-comment` вызовом `PurchaseCommentsUI.renderCommentBlock(item, { context: 'view', stageColor, stageCode, stageName })` (если возвращается непустая строка, добавлять в `attentionBits`).
- В `render.js`:
  - В `initializePurchaseCarousel`: найти `const carousel = container.querySelector('.carousel')` и выставить `if (carousel) carousel.classList.toggle('is-single', total === 1)`.
  - В `renderGrid`: убрать `const econComment = ...` и `<div class="nova-card__comment">`; вызывать `PurchaseCommentsUI.renderCommentBlock(item, { context: 'card', stageColor, stageCode, stageName: stage.name || '' })` без условия `isFullView`.
- В `cards.css`:
  - Удалить устаревшие правила `.nova-card__comment` (включая медиа-запросы).
  - Добавить правила `.carousel.is-single .carousel__track { justify-content: center; }` и `.carousel.is-single .carousel__viewport { -webkit-mask-image: none; mask-image: none; }` (в том числе после `@media (min-width: 768px)` или с достаточной специфичностью, чтобы перекрыть `mask-image` на десктопе!).
- В `drawer.css`: убрать перенесённые в `comments.css` базовые правила `.pm-comment*`, чтобы не было дублирования и конфликтов каскада.

- [ ] **Step 4: Запустить все тесты и проверить существующие тесты drawer/cards**

Run: `node --test app/tests/comments-ui.test.js app/tests/drawer-polish.test.js app/tests/tab-visibility.test.js`
Expected: PASS.

---

### Task 6: Финальная проверка качества, форматирования и сборки

**Files:**
- Verify: все изменённые файлы в `app/`

- [ ] **Step 1: Прогнать форматирование (если нужно) и полный набор проверок**

Run: `npm test`
Expected: PASS (app + worker + extension).

- [ ] **Step 2: Прогнать Prettier + ESLint + Stylelint**

Run: `cd app && npm run check`
Expected: exit code 0 (0 errors, 0 warnings).

- [ ] **Step 3: Собрать продакшен-артефакты**

Run: `npm run build`
Expected: exit code 0, обновлены `app/dist/index.html` и архив сборки.
