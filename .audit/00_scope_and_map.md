# .audit/00_scope_and_map.md — Карта компонентов и объём аудита (Этап 1: Разведка)

> Статус: черновая карта (разведка). Глубокий аудит безопасности/качества ещё неPerformed.
> Дата: 02.12.2026 | Ветка: main | Коммит: 71cd436d

## 1. Общие сведения о проекте

| Атрибут | Значение |
|---|---|
| Имя пакета | zakupki-app |
| Версия | 7.0.0 |
| Описание | Локальное веб-приложение Битрикс24 «АЛЬТЕРНАТИВА · Закупки» для управления закупками |
| Тип | Локальное приложение Битрикс24 (работает внутри контекста портала, подгружает BXJS24 SDK) |
| Стек фронтенда | Vanilla JavaScript (без фреймворка), HTML5, CSS3 |
| Сборка | Node.js ≥ 20, esbuild (через скрипт), archiver (ZIP) |
| Линтинг | ESLint v9 (flat config), Stylelint v16 |
| Движок сборки | CommonJS (`"type": "commonjs"`), скрипты в `/scripts` |
| Приватный репозиторий | `"private": true` |

**Отсутствуют в репозитории:**
- `Dockerfile`, `docker-compose.yml` (контейнеризации нет)
- `.env.example` / `.env` (переменных окружения нет; конфигурация в `src/js/core/config.js` и в настройках приложения Битрикс24 `app.option`)
- Каталог CI/CD (`.github/`, `gitlab-ci.yml`, `Jenkinsfile` и т.п.) — не обнаружен
- Каталог тестов / тестовыйраннер (Jest, Vitest, Mocha и т.п.) — не обнаружен; команды `test` в `package.json` нет
- Каталог `.audit` — создаётся на этом этапе

**Вспомогательные (нерабочие) каталоги в репозитории:**
- `backup/` — старая монолитная версия кода (резервная копия)
- `backup_before_refactor/` — резервная копия до рефакторинга
- `dist/` — результат сборки (в `.gitignore`)
- `node_modules/` (в `.gitignore`)



## 2. Архитектурные модули

### 2.1 Точка входа приложения (браузер)
- `src/index.html` — единая точка входа. Подключает:
  - `https://api.bitrix24.com/api/v1/` — BXJS24 SDK (defer)
  - `src/css/styles.css` (в dev режиме; в `dist` инлайнится сборщиком)
  - Последовательность JS-модулей (деfer-скрипты в том же порядке, что и в `scripts/build.js`, см. раздел 6)

### 2.2 JS-модули (по порядку сборки в `scripts/build.js`)

**Core (ядро/конфигурация):**
| Модуль | Путь | Назначение |
|---|---|---|
| config | `src/js/core/config.js` | Константы Битрикс24: `ENTITY_TYPE_ID=1072`, `currentCategoryId=65`, `systemUserId=175`, `DEFAULT_MAPPING`, `CACHE_KEY`, дефолтные `settings` |
| state | `src/js/core/state.js` | Глобальное состояние приложения (items, currentUser, роли, настройки, департаменты, пользователи и т.п.) |
| utils | `src/js/core/utils.js` | Вспомогательные функции: форматирование сумм, дат, очистка текста, парсинг, HTML-экранирование и т.п. |
| init | `src/js/core/init.js` | Инициализация приложения: `BX24.init`, авторизация, загрузка метаданных CRM, кэш в localStorage, авто-маппинг полей, привязка placement |

**API (обёртки над BX24 REST и внешними сервисами):**
| Модуль | Путь | Назначение |
|---|---|---|
| core | `src/js/api/core.js` | Глобальные BX24-утилиты: `getPortalDomain`, `buildAppLink`, `greetUser`, `resolveDeptHeadId`, `sendBotNotification`, экспорт в `window.*` |
| bot | `src/js/api/bot.js` | Чат-бот уведомлений `imbot.v2`: регистрация бота (v2 + fallback v1), личный/групповой чат, отправка сообщений с клавиатурой, дедупликация, fallback `im.notify` |
| cache | `src/js/api/cache.js` | Работа с кэшем метаданных (localStorage ключ `purchase_app_meta_cache_1088`) |
| delegate | `src/js/api/delegate.js` | Делегирование закупок между сотрудниками |
| group-status | `src/js/api/group-status.js` | Уведомления в групповой чат бота о смене статуса закупки |
| notifications | `src/js/api/notifications.js` | Шаблоны уведомлений: выбор исполнителя, сбор данных, согласование, доработка, счёт, оплата |
| scenarios | `src/js/api/scenarios.js` | Тестовые сценарии (`isTestMode`): автоматический перенос закупки на стадию «сбор данных / согласование / загрузка» |
| sync | `src/js/api/sync.js` | Загрузка списка закупок (`crm.item.list` с пагинацией), синхронизация менеджеров из задач, автообновление при фокусе/видимости вкладки, удаление закупок |
| url-handler | `src/js/api/url-handler.js` | Обработка URL-параметров при открытии приложения |
| absence | `src/js/api/absence.js` | Проверка отсутствий сотрудников (отпуск/больничный/командировка) |

**Logic (бизнес-логика и настройки):**
| Модуль | Путь | Назначение |
|---|---|---|
| actions | `src/js/logic/actions.js` | Действия над закупками: отправка в работу, откат, создание полей CRM |
| roles | `src/js/logic/roles.js` | Роли и права доступа: сотрудник, руководитель отдела, ответственный, экономист, админ; симуляция роли, тестовый режим |
| settings/core | `src/js/logic/settings/core.js` | Общая панель настроек приложения (ID сущностей, дедлайны, Client ID/Secret) |
| settings/roles | `src/js/logic/settings/roles.js` | Настройки ролей отделов в админ-панели |
| settings/crm | `src/js/logic/settings/crm.js` | Настройки полей CRM, автонастройка маппинга, создание доп.полей |
| settings/deps | `src/js/logic/settings/deps.js` | Связи разделов и направлений расходов |
| settings/absence | `src/js/logic/settings/absence.js` | Настройки отсутствий сотрудников |
| settings/bot | `src/js/logic/settings/bot.js` | Настройки чат-бота (ID бота, чата, handler URL, поле отсутствия) |

**UI (отображение, формы, модальные окна):**
| Модуль | Путь | Назначение |
|---|---|---|
| dragdrop | `src/js/ui/dragdrop.js` | Drag & drop интерфейс |
| render | `src/js/ui/render.js` | Рендеринг списков/таблиц закупок, переключение видов (grid/table) |
| modals/core | `src/js/ui/modals/core.js` | Базовые операции с модальными окнами (открыть/закрыть) |
| modals/view | `src/js/ui/modals/view.js` | Модалка просмотра деталей закупки |
| modals/action | `src/js/ui/modals/action.js` | Модалка действия (согласовать / доработка / отклонить / отложить) |
| modals/delegate | `src/js/ui/modals/delegate.js` | Модалка делегирования |
| modals/executor | `src/js/ui/modals/executor.js` | Модалка утверждения исполнителя |
| modals/data | `src/js/ui/modals/data.js` | Модалка сбора данных и расчёта стоимости |
| modals/upload | `src/js/ui/modals/upload.js` | Модалка загрузки входящего счёта (файл) |
| modals/edit-amount | `src/js/ui/modals/edit-amount.js` | Модалка изменения суммы |
| modals/past | `src/js/ui/modals/past.js` | Модалка выбора позиций из прошлых закупок |
| parsers/link-parser | `src/js/ui/parsers/link-parser.js` | Парсинг ссылок |
| parsers/ai-parser | `src/js/ui/parsers/ai-parser.js` | AI-парсер (словарь Hunspell, проверка орфографии) |
| forms/smart-parse | `src/js/ui/forms/smart-parse.js` | Умный парсинг форм |
| forms/suggestions | `src/js/ui/forms/suggestions.js` | Подсказки в формах |
| forms/positions | `src/js/ui/forms/positions.js` | Позиции закупки в форме |
| forms/wizard | `src/js/ui/forms/wizard.js` | Мастер создания закупки (3 шага) |
| forms/submit | `src/js/ui/forms/submit.js` | Отправка форм (создание/редактирование закупки) |

### 2.3 Стили (CSS)
`src/css/` — модульные CSS-файлы, которые сборщик инлайнит через `@import` в один `styles.css`:
reset, tokens, typography, layout, buttons, cards, forms, table, badges, modals, toasts, suggest, animations, mobile, admin, ai, styles (точка входа с `@import`).

### 2.4 Базы данных и хранилища
| Компонент | Где Located | Назначение |
|---|---|---|
| Битрикс24 CRM (smart-process «Закупки») | Удалённый портал Битрикс24 (REST API) | Основное хранилище закупок (`crm.item.*`), сущность `ENTITY_TYPE_ID=1072`, раздел `categoryId=65` |
| Битрикс24 Tasks | Удалённый портал | Задачи сбора данных, выбора исполнителя (`tasks.task.*`) |
| localStorage | Браузер пользователя | Кэш метаданных (`purchase_app_meta_cache_1088`), бэкап настроек (`purchase_settings_backup`), ID бота/чата, дедуп-уведомлений, флаги тестового режима и сценария |
| Битрикс24 app.option | Портал Битрикс24 | Постоянные настройки приложения (дублируются в localStorage) |

### 2.5 Очереди и фоновые задачи
Внутренние очереди в коде (не внешние брокеры):
- `botQueue` / `chatInFlight` — очередь регистрации бота и группового чата (`bot.js`)
- `deleteInProgress` — защита от повторного удаления одной закупки (`sync.js`)
- `loadAllDataInProgress` — защита от параллельной загрузки данных (`sync.js`)
- `syncManagersInProgress` — защита от параллельной синхронизации менеджеров (`sync.js`)
- `scenarioRunning` — защита от повторного запуска сценария на одной закупке (`scenarios.js`)

Внешних очередей (RabbitMQ, Kafka, SQS и т.п.) **нет**.

### 2.6 Внешние интеграции
| Интеграция | Способ связи | Назначение |
|---|---|---|
| Битрикс24 REST API | `BX24.callMethod` / `BX24.callBatch` + прямой `fetch` к `https://<domain>/rest/<method>.json` | CRM-сущности, задачи, пользователи, отделы, статус воронки, placement приложения, app.option |
| BXJS24 SDK | `<script src="https://api.bitrix24.com/api/v1/">` | Клиентская авторизация и обёртка над REST |
| imbot.v2 (чат-бот) | `imbot.v2.Bot.register/list/update`, `imbot.v2.Chat.add/update/User.add`, `imbot.v2.Chat.Message.send` | Регистрация бота «Закупки · Приложение», личные и групповые чаты, уведомления с кнопками |
| im.notify (fallback) | `BX24.callMethod('im.notify', ...)` | Резервная доставка уведомлений, если бот недоступен |
| Cloudflare Worker прокси | `https://zakupki-proxy.artemgvardin1.workers.dev` (в CSP `connect-src`) | Внешний прокси (указан в Content-Security Policy `src/index.html`) |
| Битрикс24 Маркетплейс (размещение приложения) | Загрузка ZIP из `dist/releases/` | Развёртывание локального приложения на портале |

## 3. Точки входа (Entry Points)

### 3.1 UI / браузер
- `window.onload = init` — инициализация приложения при загрузке `src/index.html` (`src/js/core/init.js`)
- Вкладки: `switchTab('my_requests' | 'inbox' | 'all')` — Мои запросы / Входящие (Действия) / Все закупки
- Кнопки: «Создать запрос» (`openCreateModal`), «Обновить» (`loadAllData`), переключение темы (`toggleTheme`)
- Модальные окна: view, create (wizard 3 шага), data, upload, action, delegate, executor, past, edit-amount, settings
- Админ-панели в настройках: Основные, Роли отделов, Поля CRM, Связи списков, Отсутствия, Чат-бот, Цвета стадий, Логи

### 3.2 Webhooks / входящие HTTP-запросы
- HTTP-хуков (webhook endpoints) **нет** — приложение полностью клиентское, все вызовы исходящие к Битрикс24.
- Чат-бот `imbot.v2` работает в режиме `eventMode: 'fetch'` с `handler` = текущий URL приложения — входящие события бота приходят на этот же URL, но обработчика входящих событий в коде приложения **не реализовано** (бот используется только для исходящих уведомлений).

### 3.3 Фоновые / cron-задачи
- Настоящего cron **нет**.
- Автообновление при фокусе/видимости вкладки (`sync.js`, `setupAutoRefreshOnFocus`, min interval 15 сек) — приближение к фоновой задаче внутри браузера.
- Тестовые сценарии (`scenarios.js`) запускаются по действиям пользователя в тестовом режиме.

### 3.4 CLI (Node.js скрипты, `package.json`)
| Команда | Скрипт | Назначение |
|---|---|---|
| `npm run build` | `scripts/build.js` | Инлайнит CSS + JS в `dist/index.html`, создаёт ZIP-архив релиза в `dist/releases/app_<ts>.zip`, подставляет `APP_BUILD_ID` из git |
| `npm run watch` | `nodemon` | Пересборка при изменениях в `src/` |
| `npm run lint` | ESLint + Stylelint | Линт JS и CSS |
| `npm run lint:js` / `lint:js:fix` | ESLint | Линт/исправление `src/js/**/*.js` |
| `npm run lint:css` / `lint:css:fix` | Stylelint | Линт/исправление `src/css/**/*.css` |
| `npm run audit:css` | `scripts/audit-css.js` | Аудитор переноса CSS: сравнивает `backup/styles.css` с `src/css/*.css`, проверяет дубли, токены, keyframes, breakpoints, z-index, HTML/JS-покрытие классов; генерирует `css-audit-report.md` |
| `npm run check` | composite | `lint && audit:css` |
| `npm run clean` | — | Удаляет `dist/` |
| `npm run release` | composite | `clean && build && check` |
| `npm run start` | — | `watch` |
| `npm run split` | `scripts/split-file.js` | Разделение файла |


## 4. Сценарии уведомлений (чат-бот) — точки отправки

| Функция | Модуль | Получатель | Событие |
|---|---|---|---|
| `notifySelectExecutor` | `notifications.js` | Сотрудник | Нужно выбрать исполнителя |
| `notifyCollectData` | `notifications.js` | Менеджер | Собрать данные и рассчитать стоимость |
| `notifyApprovalNeeded` | `notifications.js` | Руководитель | Согласование условий |
| `notifyReworkNeeded` | `notifications.js` | Менеджер | Исправить данные (на доработку) |
| `notifyAfterDecision` | `notifications.js` | Менеджер | Условия согласованы / закупка отклонена |
| `notifyDataChangedOnApproval` | `notifications.js` | Экономист | Данные изменены на этапе согласования |
| `notifyInvoiceUploaded` | `notifications.js` | Экономист | Загружен счёт на оплату |
| `notifyInvoiceEvent` | `notifications.js` | Менеджер + руководитель | Счёт утверждён / оплачен / отклонён |
| `notifyGroupStatus` | `bot.js` / `group-status.js` | Групповой чат | Смена статуса закупки (назначение исполнителя и т.п.) |
| `notifyUserViaBot` | `bot.js` | Личный чат пользователя | Универсальная отправка с дедупликацией |
| `notifyViaImFallback` | `bot.js` | `im.notify` | Резервная доставка |

## 5. Объём аудита (включено / исключено на этом этапе)

**Включено в карту (текущий этап — разведка):**
- Структура репозитория и все исходные файлы (кроме `node_modules` и резервных копий)
- `package.json`, скрипты сборки/линтинга/аудита
- Конфигурация линтеров (ESLint, Stylelint)
- Архитектурные модули, точки входа, внешние интеграции
- Хранилища данных (CRM Битрикс24, localStorage, app.option)
- CLI-команды

**Явно НЕ входит в текущий этап (будет позже):**
- Статический анализ уязвимостей кода (не делался)
- `npm audit` / `pip-audit` (не запускалось)
- Проверка секретов в коде (Client ID/Secret хранятся в настройках приложения, не в репозитории)
- Аудит CSP и CORS (указаны в `index.html`, но не анализировались)
- Проверка целостности аудит-логов (логи пишутся в локальную панель, иммутабельность не ضمانена)

## 6. Порядок загрузки JS-модулей (в build и в `index.html`)

См. `scripts/build.js` (строки 33–74) и `src/index.html` (строки 626–665). Порядок:
`config → state → utils → bot → core → notifications → group-status → absence → delegate → scenarios → sync → url-handler → cache → roles → dragdrop → render → modals/* → parsers/* → forms/* → settings/* → actions → init`

## 7. Рекомендуемые следующие шаги аудита

1. Запустить `npm run lint` и `npm run audit:css` для получения базовых показателей качества.
2. Выполнить `npm audit` (или эквивалент) для проверки уязвимостей зависимостей (учитывая `node_modules`).
3. Проанализировать точки контакта с внешними интеграциями (REST Битрикс24, imbot.v2, CSP-прокси) на предмет утечки данных и отсутствия валидации.
4. Проверить конфиденциальные идентификаторы в `config.js` (ENTITY_TYPE_ID, systemUserId, маппинг полей) — не являются секретами, но привязаны к конкретному порталу.

