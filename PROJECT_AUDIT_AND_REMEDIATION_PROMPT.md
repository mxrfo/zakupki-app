# ПРОМТ-ДОКУМЕНТ: Аудит и профессиональная доработка проекта «zakupki-app»

**Версия проекта:** 7.0.0  
**Платформа:** Локальное приложение Битрикс24 (Vanilla JS, HTML, CSS)  
**Статус:** Только аудит. Изменения в код проекта НЕ вносились.  
**Цель документа:** Единый источник информации о структуре, содержимом файлах, найденных ошибках и профессиональном промте для их исправления.

---

## 1. Описание проекта

Локальное веб-приложение «АЛЬТЕРНАТИВА · Закупки» для управления закупками внутри Битрикс24. Работает поверх REST API Битрикс24 через BXJS24, использует CRM-сущности (universal items), чат-бота уведомлений (imbot.v2) и локальный кэш метаданных в `localStorage`.

**Технологический стек:**
- Vanilla JavaScript (без фреймворка), HTML5, CSS3
- BXJS24 — SDK локальных приложений Битрикс24
- REST API: `crm.item.*`, `user.get`, `imbot.*`, `tasks.task.*`, `department.get`, `placement.*` и др.
- Сборка: Node.js + esbuild + archiver (`scripts/build.js`)
- Линтинг: ESLint + Stylelint
- Хранение настроек: `app.option.set/get` + `localStorage` (бэкап)


## 2. Структура проекта (файловая система)

```
c:\Users\gvardin\Downloads\zakupki-app\
├── .gitignore
├── .stylelintrc.json
├── eslint.config.mjs
├── package.json
├── package-lock.json
├── README.md
├── used-classes.txt
├── PROJECT_AUDIT_AND_REMEDIATION_PROMPT.md  (этот файл)
│
├── scripts/
│   └── build.js              # Сборка dist/index.html и ZIP-архива релиза
│
├── src/
│   ├── index.html            # Точка входа приложения (все модалки, верстка, подключение скриптов)
│   │
│   ├── css/                  (19 файлов стилей)
│   │   ├── admin.css
│   │   ├── ai.css
│   │   ├── animations.css
│   │   ├── badges.css
│   │   ├── buttons.css
│   │   ├── cards.css
│   │   ├── forms.css
│   │   ├── layout.css
│   │   ├── mobile.css
│   │   ├── modals.css
│   │   ├── reset.css
│   │   ├── styles.css        (главный, инлайнится через @import в сборке)
│   │   ├── suggest.css
│   │   ├── table.css
│   │   ├── toasts.css
│   │   ├── tokens.css
│   │   ├── typography.css
│   │   └── utilities.css
│   │
│   └── js/
│       ├── core/
│       │   ├── config.js     # Константы, ID сущностей, маппинги полей CRM, настройки по умолчанию
│       │   ├── state.js      # Глобальное состояние (items, users, departments, roles и т.д.)
│       │   ├── utils.js      # Утилиты: escapeHtml, parseAmount, formatMoney, getApiErrorMessage и др.
│       │   └── init.js       # Инициализация: BX24.init, загрузка настроек, метаданных, авто-маппинг, модалки пользователя
│       │
│       ├── api/
│       │   ├── absence.js    # Проверка отсутствий сотрудников (UF_ABSENCE, доп. поле)
│       │   ├── bot.js        # Чат-бот уведомлений (imbot.v2): регистрация, чаты, отправка, дедуп
│       │   ├── cache.js      # Работа с localStorage кэшем метаданных
│       │   ├── core.js       # BX24 утилиты: getPortalDomain, buildAppLink, formatDeadline, resolveDeptHeadId и др.
│       │   ├── delegate.js   # Делегирование закупки между сотрудниками
│       │   ├── group-status.js # Групповые статусные уведомления в общий чат
│       │   ├── notifications.js # Индивидуальные уведомления (согласование, доработка, счёт и др.)
│       │   ├── scenarios.js  # Тестовые сценарии (загрузка, согласование, сбор данных)
│       │   ├── sync.js       # Синхронизация менеджеров, загрузка данных (loadAllData), удаление, автообновление
│       │   └── url-handler.js # Обработка URL-параметров при открытии приложения
│       │
│       ├── logic/
│       │   ├── actions.js    # Действия: согласование, отклонение, доработка, откат, отправка в работу
│       │   ├── roles.js      # Роли и права доступа (admin, econ, head, manager, employee)
│       │   └── settings/     # Панель настроек администратора
│       │       ├── core.js   # Ядро настроек (вкладки, сохранение, safeInt)
│       │       ├── bot.js    # Вкладка «Чат-бот» (статус, тест, сброс)
│       │       ├── crm.js    # Вкладка «Поля CRM» (статус полей, авто-маппинг, создание полей)
│       │       ├── deps.js   # Вкладка «Связи списков» (раздел → направление)
│       │       ├── roles.js  # Вкладка «Роли отделов» (руководитель, менеджер, экономисты)
│       │       └── absence.js# Вкладка «Отсутствия» (список недоступных сотрудников)
│       │
│       ├── ui/
│       │   ├── dragdrop.js   # Drag & Drop для карточек закупок
│       │   ├── render.js     # Рендер карточек и таблицы закупок (grid / table view)
│       │   ├── forms/
│       │   │   ├── smart-parse.js  # Умный парсинг строки (Excel/Word вставка)
│       │   │   ├── suggestions.js  # Автоподсказки из кэша закупок
│       │   │   ├── positions.js    # Карточки позиций закупки (добавление, удаление, итоги)
│       │   │   ├── wizard.js     # Мастер создания закупки (3 шага, валидация)
│       │   │   └── submit.js     # Отправка форм (создание, редактирование, сбор данных)
│       │   ├── modals/
│       │   │   ├── core.js     # Ядро модалок (открытие/закрытие, изоляция фона, ловушка фокуса)
│       │   │   ├── action.js   # Модалка действий (согласовать, доработка, отклонить и др.)
│       │   │   ├── data.js     # Модалка сбора данных и расчёта
│       │   │   ├── delegate.js # Модалка делегирования закупки
│       │   │   ├── edit-amount.js# Модалка изменения суммы
│       │   │   ├── executor.js # Модалка выбора исполнителя (задача BX24)
│       │   │   ├── past.js     # Модалка «Выбрать из прошлых закупок»
│       │   │   ├── upload.js   # Модалка загрузки входящего счёта
│       │   │   └── view.js     # Модалка просмотра закупки (детали, файлы, история делегирования)
│       │   └── parsers/
│       │       ├── ai-parser.js    # Автоматическое заполнение полей (ИИ / ссылка, внешний Worker)
│       │       └── link-parser.js  # Парсинг ссылки на товар через Cloudflare Worker
│
├── dist/                     # Результат сборки (index.html, releases/*.zip)
├── backup/                   # Резервные копии старых версий файлов
└── node_modules/             # Зависимости npm
```


## 3. Содержимое ключевых файлов (часть 1)

### 3.1. `src/js/core/config.js`
**Назначение:** Константы приложения, ID сущностей CRM, маппинг полей, настройки по умолчанию.

**Ключевые переменные:**
- `ENTITY_TYPE_ID = 1072` — ID смарт-процесса «Закупки»
- `currentCategoryId = 65` — ID воронки/категории
- `systemUserId = 175` — системный пользователь
- `DEFAULT_MAPPING` — соответствие логических полей кодам `ufCrm*`
- `CACHE_KEY = 'purchase_app_meta_cache_1088'`
- `settings` — объект настроек (загружается из `app.option` или `localStorage`)

**Проблемы:** Жёстко заданные ID (1072, 65, 175) — требуют настройки под каждый портал.

### 3.2. `src/js/core/state.js`
**Назначение:** Глобальное состояние приложения.

**Ключевые переменные:** `items`, `fieldDefs`, `departments`, `allUsers`, `currentUser`, `actualRoles`, `settings`, `actualFields`, `spStages`, `delegateHistory`, `sendToWorkInProgress`, `syncManagersInProgress`, `loadAllDataInProgress`.

**Проблемы:** Нет типизации (чистый JS), состояние размазано по глобальным переменным.

### 3.3. `src/js/core/utils.js`
**Назначение:** Утилиты и хелперы.

**Ключевые функции:** `getApiErrorMessage`, `escapeHtml`, `isSafeHttpUrl`, `logAction`, `showToast`, `cleanText`, `calculateTotalAmount`, `formatMoney`, `getDisplayValue`, `getDeadlineDisplay`, `getFileInfo`, `parseAmount`, `buildBody`, `toggleTheme`.

**Проблемы:** Функция `cleanMoney` просто вызывает `formatMoney` (избыточная обёртка).

### 3.4. `src/js/core/init.js`
**Назначение:** Инициализация приложения: `BX24.init`, загрузка пользователя, настроек, метаданных, авто-маппинг полей, глобальные обработчики ошибок.

**Ключевые функции:** `init()`, `getClientId()`, `ensureAppPlacement()`, `autoMapInitFields()`, `loadSettingsWithFallback()`, `saveSettingsToBoth()`, `syncClientIdAndBuild()`, `applyActualFieldsFromMapping()`.

**Критические проблемы:**
1. Дублирующийся комментарий (строки 209–212) о `saveSettingsToBoth` в `bot.js` — функция там не определена.
2. `clearLogPanel` не определена нигде (вызывается в `index.html`).
3. `loadAllData` может вызывать `render()` до полной синхронизации `fieldDefs`/`actualFields` при использовании кэша.

### 3.5. `src/js/api/core.js`
**Назначение:** Глобальные BX24-утилиты.

**Ключевые функции:** `getPortalDomain`, `buildAppLink`, `formatDeadline`, `greetUser`, `getCreatorInfo`, `getMgrInfo`, `resolveDeptHeadId`, `sendBotNotification`.

**Проблемы:** `getMgrInfo` и `getCreatorInfo` не экранируют вывод (отдельно в вызывающем коде).

### 3.6. `src/js/api/bot.js`
**Назначение:** Чат-бот уведомлений (imbot.v2).

**Ключевые функции:** `restImbotCall`, `getBotId`, `getGroupChatId`, `notifyUserViaBot`, `notifyGroupStatus`, `notifyViaImFallback`, `clearBotCache`.

**Проблемы:** `sendBotNotification` в `core.js` не передаёт `dedupeBase` — дедупликация не работает для этого пути.

### 3.7. `src/js/api/notifications.js`
**Назначение:** Индивидуальные уведомления через бота.

**Ключевые функции:** `notifySelectExecutor`, `notifyCollectData`, `notifyApprovalNeeded`, `notifyReworkNeeded`, `notifyAfterDecision`, `notifyDataChangedOnApproval`, `notifyInvoiceUploaded`, `notifyInvoiceEvent`.

**Критические проблемы:**
1. `notifyInvoiceEvent` (строка 102): `headId = parseInt(item.createdBy)` — для уведомления об оплате используется автор закупки вместо руководителя отдела.
2. `notifyAfterDecision` при отклонении не передаёт комментарий в тело сообщения.

### 3.8. `src/js/api/sync.js`
**Назначение:** Синхронизация менеджеров, загрузка данных, удаление, автообновление.

**Ключевые функции:** `deletePurchaseWithCleanup`, `loadAllData`, `syncManagersFromTasks`, `setupAutoRefreshOnFocus`.

**Проблемы:** `loadAllData()` проверяет `if (!b24Ready) return;` — если BX24.init ещё не завершился, данные не загрузятся без уведомления пользователя.

### 3.9. `src/js/api/url-handler.js`
**Назначение:** Обработка URL-параметров при открытии приложения.

**Ключевые функции:** `handleUrlParams()`, `getIncomingParams()`.

**Проблемы:** Интервал проверки готовности данных (500 мс, до 20 попыток) может сработать до завершения загрузки.

### 3.10. `src/js/api/absence.js`
**Назначение:** Проверка отсутствий сотрудников.

**Ключевые функции:** `isUserUnavailable`, `refreshUnavailableUsers`, `runAbsenceCheck`, `parseAbsenceRanges`.

**Проблемы:** `runAbsenceCheck` делает `user.get` со всеми активными пользователями — на больших порталах может быть медленно.



### 3.21. `src/js/ui/modals/action.js`
**Назначение:** Модалка действий (согласование, отклонение и т.д.).

**Ключевые функции:** `openActionModal(id, type)`.

**Проблемы:** Для типа `send_to_work` проверяется существующая задача, но не блокируется повторное открытие модалки.

### 3.22. `src/js/ui/modals/delegate.js`
**Назначение:** Модалка делегирования закупки.

**Ключевые функции:** `openDelegateModal(id)`, `submitDelegate(e)`.

**Проблемы:** Нет валидации, что выбранный сотрудник не является текущим менеджером.

### 3.23. `src/js/ui/modals/executor.js`
**Назначение:** Модалка выбора исполнителя.

**Ключевые функции:** `openExecutorModal(id)`, `submitExecutor(e)` (async/await).

**Проблемы:** `bx24Call` обёртка над `BX24.callMethod` — если `BX24` не определён, будет ошибка.

### 3.24. `src/js/ui/modals/upload.js`
**Назначение:** Модалка загрузки входящего счёта.

**Ключевые функции:** `openUploadModal(id)`, `submitUpload(e)`.

**Проблемы:** Лимит файла 10 МБ — хорошо, но нет проверки типа файла.

### 3.25. `src/js/ui/modals/edit-amount.js`
**Назначение:** Модалка изменения суммы.

**Ключевые функции:** `openEditAmountModal(id)`, `submitEditAmount(e)`.

**Проблемы:** `parseFloat(amount)` без `parseAmount` — не поддерживает русские форматы чисел.

### 3.26. `src/js/ui/modals/past.js`
**Назначение:** Модалка «Выбрать из прошлых закупок».

**Ключевые функции:** `openPastItemsModal()`, `renderPastItems()`, `addSelectedPastItems()`.

**Проблемы:** `list.innerHTML = filtered.map(...).join('')` — используется `innerHTML` (данные экранируются, но стиль не единообразен).

### 3.27. `src/js/ui/forms/submit.js`
**Назначение:** Отправка форм (создание, редактирование, сбор данных).

**Ключевые функции:** `submitCreateRequest(e)`, `submitData(e)`.

**Проблемы:** При редактировании не обновляется `title` для новых позиций. `xmlId` генерируется без проверки уникальности на стороне сервера.

### 3.28. `src/js/ui/forms/positions.js`
**Назначение:** Карточки позиций закупки.

**Ключевые функции:** `addDetailRow(data)`, `removeDetailRow(btn)`, `calculateRowTotal(input)`, `calculateAllTotals()`, `updateHeaderSum()`, `addDataDetailRow()`, `openLink(btn)`, `initResizableTable(tableId)`.

**Проблемы:** `calculateAllTotals()` записывает сумму в `#create-amount-product` — если поле не существует, будет тихий выход (проверка есть).

### 3.29. `src/js/ui/forms/wizard.js`
**Назначение:** Мастер создания закупки (3 шага).

**Ключевые функции:** `goCreateStep(n, dir)`, `validateCreateStep(n)`, `nextCreateStep()`, `prevCreateStep()`, `tryGoCreateStep(n)`, `renderCreateSummary()`, `openCreateModal()`, `openEditModal(id)`.

**Проблемы:** `openEditModal` не загружает `amountDelivery`. `create-deadline` имеет `min = getTodayISO()`.

### 3.30. `src/js/ui/forms/smart-parse.js`
**Назначение:** Умный парсинг строки (вставка из Excel/Word).


## 4. Результаты линтинга (Stylelint)

```
src/css/animations.css:129:21  Unexpected !important  declaration-no-important
src/css/animations.css:130:33  Unexpected !important  declaration-no-important
src/css/buttons.css:350:19    Unexpected !important  declaration-no-important
src/css/buttons.css:368:16    Unexpected !important  declaration-no-important
src/css/buttons.css:369:16    Unexpected !important  declaration-no-important
src/css/cards.css:14:2        Unexpected duplicate "box-shadow"  declaration-block-no-duplicate-properties
src/css/layout.css:13:2       Unexpected duplicate "min-height"  declaration-block-no-duplicate-properties
src/css/layout.css:40:2       Unexpected duplicate "min-height"  declaration-block-no-duplicate-properties
src/css/layout.css:337:16     Unexpected !important  declaration-no-important
src/css/layout.css:481:25     Unexpected !important  declaration-no-important
src/css/mobile.css:38:47      Unexpected !important  declaration-no-important
src/css/reset.css:116:16      Unexpected !important  declaration-no-important
src/css/utilities.css:37:30   Unexpected !important  declaration-no-important
```

## 5. Профессиональный промт для исправления ошибок

Скопируйте текст ниже в чат с ИИ-разработчиком или передайте ведущему разработчику для выполнения рефакторинга и исправления ошибок.

---

### === НАЧАЛО ПРОМТА ===

Ты — senior full-stack разработчик. Тебе нужно исправить все найденные ошибки и баги в локальном приложении Битрикс24 «zakupki-app» v7.0.0 (Vanilla JS, HTML, CSS, BXJS24 REST API).

**Критично:** Не меняй бизнес-логику без прямого указания. Не удаляй функциональность. Исправляй только ошибки, уязвимости и очевидные логические дефекты. Сохраняй обратную совместимость с существующими данными в CRM и localStorage.

---

#### 📁 Структура проекта

Корень: `c:\Users\gvardin\Downloads\zakupki-app\`

Ключевые файлы для редактирования (список неполный, используй `src/js/**/*.js`, `src/css/**/*.css`, `src/index.html`):

- `src/index.html` — точка входа, все модалки, подключение скриптов
- `src/js/core/config.js` — константы, маппинги полей CRM
- `src/js/core/state.js` — глобальное состояние
- `src/js/core/utils.js` — утилиты (escapeHtml, parseAmount, formatMoney и т.д.)
- `src/js/core/init.js` — инициализация (BX24.init, загрузка настроек, авто-маппинг)
- `src/js/api/core.js` — BX24 утилиты (getPortalDomain, buildAppLink, resolveDeptHeadId и т.д.)
- `src/js/api/bot.js` — чат-бот уведомлений (imbot.v2)
- `src/js/api/notifications.js` — индивидуальные уведомления
- `src/js/api/sync.js` — загрузка данных, синхронизация менеджеров
- `src/js/api/absence.js` — проверка отсутствий сотрудников
- `src/js/api/delegate.js` — делегирование закупок
- `src/js/api/scenarios.js` — тестовые сценарии
- `src/js/api/cache.js` — localStorage кэш метаданных
- `src/js/api/url-handler.js` — обработка URL-параметров
- `src/js/logic/actions.js` — действия (согласование, отклонение, доработка, откат)
- `src/js/logic/roles.js` — роли и права доступа
- `src/js/logic/settings/*.js` — панель настроек администратора
- `src/js/ui/render.js` — рендер карточек и таблицы
- `src/js/ui/modals/*.js` — модальные окна
- `src/js/ui/forms/*.js` — формы и мастер создания
- `src/js/ui/parsers/ai-parser.js` — ИИ-парсер (внешний Worker)
- `src/js/ui/parsers/link-parser.js` — парсер ссылок (внешний Worker)
- `src/js/ui/dragdrop.js` — drag & drop
- `scripts/build.js` — сборка приложения
- `eslint.config.mjs`, `.stylelintrc.json`, `package.json` — конфигурация

#### 🟡 Исправления ошибки логики (высокий приоритет)

**4. `notifyInvoiceEvent` в `src/js/api/notifications.js` (строка 102)**
- Проблема: `const headId = parseInt(item.createdBy) || null;` — для уведомления об оплате счёта используется автор закупки вместо руководителя отдела.
- Исправление: заменить на `resolveDeptHeadId(item, true)` с fallback на `createdBy`, если руководитель не найден.

**5. `getStageIdByName` в `src/js/logic/actions.js` (строки 22–34)**
- Проблема: пересекающиеся синонимы для `'успех'` и `'исполн'` (оба содержат `исполн`, `заверш`, `success`, `done`).
- Исправление: разделить синонимы, добавить более точные ключевые слова, или добавить приоритетный поиск по точному совпадению перед частичным.

**6. `approve_invoice` в `src/js/logic/actions.js` (строка 293)**
- Проблема: `targetStageId = item.stageId;` — стадия не меняется при утверждении счёта.
- Исправление: указать целевую стадию (например, «обработка» или «ожидание») или оставить комментарий, если это намеренно.

**7. `submitEditAmount` в `src/js/ui/modals/edit-amount.js` (строка 15)**
- Проблема: `parseFloat(amount)` не поддерживает русские форматы чисел (пробелы, запятые).
- Исправление: использовать `parseAmount()` из `utils.js` вместо `parseFloat()`.

**8. `openViewModal` в `src/js/ui/modals/view.js` (строка 17)**
- Проблема: `new Date(item.createdTime).toLocaleDateString('ru-RU')` — без проверки на null/undefined.
- Исправление: добавить проверку `if (!item.createdTime) return '—'` или аналогичную защиту.

---

#### 🟢 Исправления стилей и линтинга (средний приоритет)

**9. Исправить ошибки Stylelint**
- Команда: `npm run lint:css:fix` (автоисправление) + ручная проверка оставшихся предупреждений.
- Файлы с ошибками:
  - `src/css/cards.css:14` — дубликат `box-shadow`
  - `src/css/layout.css:13,40` — дубликат `min-height`
  - Остальные — `!important` (10 предупреждений)

---

#### 🔒 Улучшения безопасности (средний приоритет)

**10. AI-парсер (`src/js/ui/parsers/ai-parser.js`)**
- Проблема: данные (изображения, ссылки на товары) отправляются на внешний Cloudflare Worker `https://zakupki-proxy.artemgvardin1.workers.dev` без предупреждения пользователя.
- Исправление: добавить чёткое уведомление в модалке ИИ-парсера о том, что данные отправляются на внешний сервер для анализа, с кнопкой согласия или отказом.

**11. CSP в `src/index.html` (строка 8)**
- Проблема: `script-src 'self' 'unsafe-inline' https://api.bitrix24.com` — `'unsafe-inline'` снижает защиту от XSS.
- Исправление: по возможности заменить inline-обработчики `onclick=` на `addEventListener`, или оставить `'unsafe-inline'` с обоснованием (потребуется重构 большого количества кода).

**12. localStorage без шифрования**
- Токены бота, ID чатов, настройки хранятся в открытом виде. Добавить комментарий о риске или базовое обфуцирование чувствительных данных (не обязательно для MVP, но стоит задокументировать).

---

#### 📐 Улучшения архитектуры и качества кода (низкий приоритет)

**13. Унифицировать создание DOM-элементов**
- Некоторые модалки используют `innerHTML` с `escapeHtml`, другие — `createElement` + `textContent`. Рекомендуется привести к единому стандарту (`createElement` + `textContent` для пользовательских данных).

**14. Добавить проверку `b24Ready` с уведомлением пользователя**
- В `src/js/api/sync.js` `loadAllData()` просто молча возвращается, если `!b24Ready`. Добавить `showToast` или `logAction` с сообщением о том, что приложение не готово.

**15. Защита от дубликатов в `customOrder` (drag & drop)**
- В `src/js/ui/dragdrop.js` `handleDrop` может создать дубликаты в `customOrder` при быстрых перетаскиваниях. Добавить проверку `if (!customOrder.includes(srcId))` перед operations.

**16. Удалить неиспользуемые файлы из `dist/`**
- `dist/index_chunks/` — остатки от старой сборки, не используются текущим `build.js`.


## 6. Чеклист для проверки после исправлений

| № | Задача | Статус |
|---|--------|--------|
| 1 | Добавлена функция `clearLogPanel()` | ☐ |
| 2 | Вкладка «Стадии» заполнена или скрыта | ☐ |
| 3 | Исправлен комментарий в `init.js` про `saveSettingsToBoth` | ☐ |
| 4 | `notifyInvoiceEvent` использует `resolveDeptHeadId` | ☐ |
| 5 | `getStageIdByName` — не пересекающиеся синонимы | ☐ |
| 6 | `approve_invoice` имеет корректную целевую стадию | ☐ |
| 7 | `submitEditAmount` использует `parseAmount` | ☐ |
| 8 | `openViewModal` защищён от `null createdTime` | ☐ |
| 9 | Stylelint ошибки исправлены | ☐ |
| 10 | Предупреждение об внешнем сервере в AI-парсере | ☐ |
| 11 | `npm run lint` проходит без ошибок | ☐ |
| 12 | `npm run build` проходит успешно | ☐ |

---

**Примечание:** Этот документ составлен исключительно на основе аудита существующего кода. Изменения в проект не вносились. Перед применением промта рекомендуется создать резервную копию ветки `main` в Git.

---

#### ✅ Критерии приёмки

1. `npm run lint:js` — проходит без ошибок.
2. `npm run lint:css` — проходит без ошибок (или только предупреждения `!important`, которые обоснованы).
3. `npm run build` — успешно собирает `dist/index.html` и ZIP-архив.
4. Отсутствие `ReferenceError` при клике на любую кнопку в интерфейсе.
5. Вкладка «Логи» работает: кнопка «Очистить» очищает логи без ошибок.
6. Вкладка «Стадии» либо отображает содержимое, либо скрыта корректно.
7. Уведомления об оплате счёта уходят руководителю отдела (не автору закупки).
8. Нет консольных ошибок при открытии модалки просмотра закупки без `createdTime`.

---

### === КОНЕЦ ПРОМТА ===


---

#### 🔴 Критические исправления (обязательны)

**1. Добавить отсутствующую функцию `clearLogPanel()`**
- Файл: любой подходящий JS-модуль (например, `src/js/core/utils.js` или новый `src/js/core/log.js`)
- В `src/index.html` строка 614: `onclick="clearLogPanel()"` — функция не определена, вызывается `ReferenceError`.
- Реализация: очистка `#logs-container`, сброс счётчика `#logs-count`, уведомление через `showToast` или `logAction`.

**2. Вкладка «Стадии» в админ-панели пустая**
- Файл: `src/index.html` строки 608–611 — `#stages-mapping-container` пуст.
- Действие: либо реализовать рендеринг маппинга стадий в `src/js/logic/settings/crm.js` (или новом файле), либо скрыть вкладку из интерфейса, если функционал не требуется.

**3. Исправить комментарий в `src/js/core/init.js` (строки 209–212)**
- Комментарий гласит, что `saveSettingsToBoth` идентично в `bot.js`. На самом деле функция есть только в `init.js`. Удалить или скорректировать комментарий, чтобы не вводить в заблуждение при рефакторинге.


**Итого:** 3 ошибки (дубликаты свойств), 10 предупреждений (`!important`).

ESLint проходит без ошибок (но `no-unused-vars` отключён в конфиге `eslint.config.mjs`, строка 216).

**Ключевые функции:** `smartParseItemLine(input)`, `maybeAutoFillShortDesc()`, `handleItemsPaste(e)`.

**Проблемы:** `handleItemsPaste` вызывает `addDetailRow()` без проверки, что контейнер существует.

### 3.31. `src/js/ui/forms/suggestions.js`
**Назначение:** Автоподсказки из кэша закупок.

**Ключевые функции:** `buildItemSuggestions()`, `invalidateSuggestions()`, `showSuggestions(input)`, `hideSuggestions()`, `fillCardFromSuggestion(card, rec)`, `applyChip(chip)`.

**Проблемы:** `_suggestHandlersBound` — флаг на уровне модуля, обработчики не дублируются (хорошо), но `cleanupSuggestions` вызывается на `beforeunload`.

### 3.32. `src/js/ui/parsers/ai-parser.js`
**Назначение:** Автоматическое заполнение полей позиции через ИИ или ссылку.

**Ключевые функции:** `runAiParse()`, `openAiParseModal(btn)`, `saveAiLinkOnly()`, `compressImageToBase64(file)`, `sendToAi(params, timeoutMs)`.

**Критические проблемы:**
1. Внешний сервер: все данные (изображения, ссылки на товары) отправляются на `https://zakupki-proxy.artemgvardin1.workers.dev` без предупреждения пользователя.
2. Переопределение `window.closeModal` — хрупкий паттерн, может нарушиться другими модулями.
3. Обсерверы page-lifetime не снимаются при закрытии модалки.

### 3.33. `src/js/ui/parsers/link-parser.js`
**Назначение:** Парсинг ссылки на товар через Cloudflare Worker.

**Ключевые функции:** `fetchParsedProduct(url)`, `parseLinkData(url, card)`, `applyProductToCard(product, card)`.

**Проблемы:** Зависимость от внешнего Worker. При недоступности сервера поля не заполняются.

### 3.34. `src/js/ui/dragdrop.js`
**Назначение:** Drag & Drop для карточек закупок.

**Ключевые функции:** `handleDragStart`, `handleDragOver`, `handleDrop`, `handleDragEnd`.

**Проблемы:** `customOrder` может содержать дубликаты при быстрых перетаскиваниях.

### 3.35. `src/index.html`
**Назначение:** Точка входа, верстка приложения, все модалки, подключение скриптов.

**Ключевые проблемы:**
1. `clearLogPanel()` (строка 614): вызывается, но не определена нигде → `ReferenceError`.
2. Вкладка «Стадии» (строка 608–611): `#stages-mapping-container` пуст, нет функции рендеринга.
3. CSP: `script-src 'self' 'unsafe-inline' https://api.bitrix24.com` — `'unsafe-inline'` снижает защиту от XSS.
4. Порядок скриптов: `init.js` загружается последним, много функций зависят от глобальных переменных.
5. Отсутствует `type="module"`: все скрипты загружаются как классические скрипты с `defer`.

### 3.11. `src/js/api/delegate.js`
**Назначение:** Делегирование закупки между сотрудниками.

**Ключевые функции:** `delegatePurchase(itemId, toUserId, note, cb)`.

**Проблемы:** Нет проверки, что `toUserId` отличается от текущего менеджера.

### 3.12. `src/js/api/scenarios.js`
**Назначение:** Тестовые сценарии.

**Ключевые функции:** `changeScenario(val)`, `runScenarioAfterCreate(itemId)`.

**Проблемы:** Нет проверки прав доступа перед запуском сценария.

### 3.13. `src/js/api/cache.js`
**Назначение:** Работа с localStorage кэшем метаданных.

**Ключевые функции:** `applyCache()`, `saveToCache()`.

**Проблемы:** Дублирует логику из `init.js`. Потенциальное рассинхронизирование кэша.

### 3.14. `src/js/logic/actions.js`
**Назначение:** Действия над закупками (согласование, отклонение, доработка, откат, отправка в работу).

**Ключевые функции:** `submitAction(e)`, `rollbackItem(id)`, `getStageIdByName(keyword)`, `getNextStageId(currentStageId)`.

**Критические проблемы:**
1. `getStageIdByName`: пересекающиеся синонимы для `'успех'` и `'исполн'`.
2. `approve_invoice` (строка 293): `targetStageId = item.stageId;` — стадия не меняется при утверждении счёта.
3. `send_to_work`: после создания задачи не всегда происходит `loadAllData()`.

### 3.15. `src/js/logic/roles.js`
**Назначение:** Роли и права доступа.

**Ключевые функции:** `toggleTestMode`, `isRealDeptHead`, `checkUserRoles`, `simulateRole`, `isManagerRole`.

**Проблемы:** `simulateRole` вызывает `render()` — может привести к лишним перерисовкам.

### 3.16. `src/js/logic/settings/core.js`
**Назначение:** Ядро панели настроек администратора.

**Ключевые функции:** `switchAdminTab`, `openAdminPanel`, `saveSettings`, `safeInt`.

**Критические проблемы:** `saveSettings()` — если вкладка «Поля CRM» не была открыта, `settings.mapping` не пересобирается из DOM.

### 3.17. `src/js/logic/settings/crm.js`
**Назначение:** Вкладка «Поля CRM» в настройках.

**Ключевые функции:** `renderFieldsStatus()`, `createField(key)`, `autoMapFields()`, `renderMappingSettings()`.

**Проблемы:** `createField` использует `xmlId` вместо `code` (фикс для BX24 REST API).

### 3.18. `src/js/ui/render.js`
**Назначение:** Рендер карточек и таблицы закупок.

**Ключевые функции:** `render()`, `renderGrid()`, `renderTable()`, `switchTab()`, `onSearchChange()`, `changeSort()`, `switchView()`, `approvalButtonsIcon(item)`.

**Проблемы:** В `renderTable` используется `container.innerHTML = html` — большое количество HTML-строк. Порядок загрузки скриптов в `index.html` (`wizard.js` после `render.js`) хрупкий.

### 3.19. `src/js/ui/modals/core.js`
**Назначение:** Ядро модалок (открытие/закрытие, изоляция фона, ловушка фокуса).

**Ключевые функции:** `closeModal(id)`, `openModal(id, openerEl)`, `setupModalIsolation()` (MutationObserver).

**Проблемы:** `MutationObserver` на `document.body` с `subtree: true` — может срабатывать часто.

### 3.20. `src/js/ui/modals/view.js`
**Назначение:** Модалка просмотра закупки.

**Ключевые функции:** `openViewModal(id)`.

**Проблемы:** `new Date(item.createdTime).toLocaleDateString('ru-RU')` — без проверки на null/undefined.
