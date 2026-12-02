# .audit/02_code_quality.md — Отчёт аудита качества кода и удобства сопровождения

> Статус: 최종ный отчёт (Этап 2 аудита).
> Дата: 02.12.2026 | Ветка: main | Коммит: 71cd436d638d9f475ac17880caffc4661ce50a54
> Объект аудита: `src/js/**/*.js`, `src/css/**/*.css`, `scripts/*.js`, `package.json`, конфиги линтеров.
> Резервные копии (`backup/`, `backup_before_refactor/`) и `dist/` не аудируются (см. `.audit/00_scope_and_map.md`).

---

## 1. Сводка проведения проверок

| Проверка | Команда | Статус | Ключевые находки |
|---|---|---|---|
| Линт JS (ESLint v9 flat config) | `npm run lint:js` | ❌ FAIL | 7 ошибок `no-undef` (кросфайловые глобалы + несуществующие функции) |
| Линт CSS (Stylelint v16) | `npm run lint:css` | ⚠️ WARN | 1 предупреждение: `!important` в `src/css/mobile.css:43` |
| Сборка (esbuild + инлайнинг CSS/JS) | `npm run build` | ✅ OK | `dist/index.html` и ZIP-релиз собрались без ошибок |
| Очистка / релиз | `npm run clean` / `release` | ❌ FAIL (Windows) | `rm -rf dist` не работает под Windows (нет команды `rm`) |
| Уязвимости зависимостей | `npm audit` | ❌ CRITICAL | 1 критическая уязвимость: `cross-spawn@7.0.6` (command injection на Windows) |
| Аудит CSS (duplicates/tokens/z-index) | `npm run audit:css` | ❌ Есть находки | дубли селекторов, `var()` без определения, `!important`, неиспользуемые токены |
| Проверка типов | — | ⚠️ НЕТ ТС | TypeScript не используется, `tsconfig.json` отсутствует |
| Модульные тесты / покрытие | — | ❌ ОТСУТСТВУЮТ | Нет тестового раннера, нет директории тестов, нет скрипта `test` |


**Общая оценка:** код рабочий (сборка проходит), но качество сопровождения низкое: нет тестов, линт не проходит, релизный скрипт сломан на Windows, в критической зависимости уязвимость, есть неиспользуемый/недоопределённый код.

---

## 2. Замечания по качеству кода

Формат каждого замечания: `[УРОВЕНЬ] Название — путь/к/файлу:строки — Описание риска — Как исправить.`

### 2.1 Тесты и покрытие (критически)

**[HIGH] Отсутствие любых автоматизированных тестов и покрытия кода — `package.json` (раздел scripts), корень репозитория** — В приложении более 40 JS-модулей со сложной бизнес-логикой (права доступа по ролям, фильтрация входящих/завершённых сделок, расчёт сумм, удаление закупок с каскадным удалением задач, авто-маппинг полей CRM). Нет тестового раннера (Jest/Vitest/Mocha), нет директории тестов, нет команды `test`. Не проверяются ни позитивные, ни негативные сценарии, ни граничные условия (пустые массивы, невалидные даты, неверные URL, отказка REST-запросов). Любой рефактор (`render.js`, `sync.js`, `roles.js`) несет высокий риск неявных регрессий. — Добавить тестраннер (например, Vitest), вынести чистые функции из DOM-зависимых модулей, покрыть тестами: `utils.js` (`parseAmount`, `isSafeHttpUrl`, `calculateTotalAmount`, `formatMoney`), `roles.js` (проверка ролей), `render.js` (фильтрация по вкладкам и ролям), `sync.js` (защита `deleteInProgress`). Обязательно добавить негативные сценарии: невалидный URL в `isSafeHttpUrl`, пустой `item`, нечисловая цена в `parseAmount`, ошибка `BX24.callMethod` в `loadAllData`.

**[MEDIUM] Нет проверки типов (TypeScript/JSDoc) — корень репозитория (нет `tsconfig.json`)** — Проект на Vanilla JS без статической типизации. Ошибки в типах полей CRM (`actualFields`), перепутанные роли (`admin`/`econ`/`manager`/`head`) и несовпадение полей при маппинге выявляются только в рантайме в портале Битрикс24. — Ввести `tsconfig.json` с `allowJs`/`checkJs` или добавить JSDoc-типизацию для ключевых модулей (`state.js`, `utils.js`, `roles.js`), подключить `tsc --noEmit` в скрипт `check`.
### 2.2 Линтинг и стиль кода

**[HIGH] ESLint падает с 7 ошибками `no-undef` — `eslint.config.mjs` и исходники** — Конфиг линтера объявляет кросфайловые глобалы в `projectGlobals`, но не все из них учтены. Ошибки: `src/js/ui/forms/suggestions.js:144` (`_batchPaste`), `src/js/ui/forms/suggestions.js:202` (`updateFilledState`), `src/js/ui/modals/core.js:80,102` (`syncModalLock`), `src/js/ui/modals/view.js:89,108` (`isSafeHttpUrl`), `src/js/ui/render.js:279` (`isSafeHttpUrl`). `isSafeHttpUrl` (`utils.js:26`) и `syncModalLock` (`modals/core.js:16`) определены в других модулях, но не внесены в `projectGlobals`; `_batchPaste` и `updateFilledState` определены в `smart-parse.js`, но невидимы при линте отдельного файла `suggestions.js`. В рантайме функции работают (скрипты склеиваются при сборке в нужном порядке), но `npm run lint` и, соответственно, `npm run check` не проходят — блокирует релизный конвейер. — Добавить `isSafeHttpUrl`, `syncModalLock` (readonly) и, при необходимости, `_batchPaste`/`updateFilledState` (writable) в `projectGlobals` в `eslint.config.mjs`, либо убрать кросс-файловые зависимости.

**[MEDIUM] Обращение к `_batchPaste`, невидимому для ESLint — `src/js/ui/forms/suggestions.js:144`, объявлена в `src/js/ui/forms/smart-parse.js:4` — Переменная `_batchPaste` объявлена только в `smart-parse.js:4` (`let _batchPaste = false;`). ESLint линтит каждый файл отдельно, поэтому в `suggestions.js:144` она невидима (ошибка `no-undef` блокирует `npm run lint`). В рантайме работает благодаря порядку склейки в `scripts/build.js:33-74` (smart-parse.js подключается раньше suggestions.js). Условие `if (!_batchPaste)` всегда истинно при линте, защита «не показывать подсказки при массовой вставке» не проверяется статически. — Добавить `_batchPaste` в `projectGlobals` (writable) в `eslint.config.mjs` либо вынести общий флаг в модуль, видимый для обоих файлов.

**[MEDIUM] Мёртвый вызов `updateFilledState` — `src/js/ui/forms/suggestions.js:202`, определена в `src/js/ui/forms/smart-parse.js:45` — Функция `updateFilledState` определена только в `smart-parse.js:45`, но ESLint не видит её в `suggestions.js:202` (линт по отдельным файлам, `no-undef` блокирует `npm run lint`). Вызов обёрнут в `typeof ... === 'function'`, поэтому в контексте suggestions.js всегда возвращает `false` и не обновляет класс `.filled` после подстановки из подсказки. — Добавить `updateFilledState` в `projectGlobals` в `eslint.config.mjs` или реализовать/экспортировать её в `positions.js` и убрать кросс-файловую зависимость.

**[MEDIUM] Глобальные функции определены, но отсутствуют в конфиге ESLint — `eslint.config.mjs:6-200`** — `syncModalLock` (`modals/core.js:59`, `window.syncModalLock`) и `isSafeHttpUrl` (`utils.js:26`, `window.isSafeHttpUrl`) используются в файлах, загружаемых позже в порядке сборки (`scripts/build.js:33-74`), но не внесены в `projectGlobals`. — Внести `syncModalLock` и `isSafeHttpUrl` в `projectGlobals` (readonly), либо заменить `typeof syncModalLock === 'function'` на `typeof window.syncModalLock === 'function'`.

**[MEDIUM] Правило `no-unused-vars` отключено — `eslint.config.mjs:216`** — Комментарий в конфиге объясняет отключение через паттерн `window.func = func`, но это лишает возможности автоматически выявлять мёртвый код (например, `updateFilledState`, `_batchPaste`, неиспользуемые helper-функции). — Включить `no-unused-vars` с опцией `argsIgnorePattern` / `varsIgnorePattern` для явно экспортируемых в `window` функций, или периодически прогонять отдельный анализ неиспользуемого кода.

**[MEDIUM] Использование `!important` в CSS — `src/css/mobile.css:43` (Stylelint warning)** — Также в пользовательском аудите CSS (`css-audit-report.md`): `buttons.css:353`, `buttons.css:371`, `buttons.css:373`, `table.css:77`. `!important` ломает каскад, затрудняет переопределение стилей и поддержку темы. — Заменить `!important` на более специфичные селекторы; при обоснованной необходимости добавить `stylelint-disable-next-line declaration-no-important` с комментарием причины.
### 2.3 Дублирование кода

**[MEDIUM] Дублирование HTML-кнопок действий между представлениями — `src/js/ui/render.js:221-267` (renderGrid) и `src/js/ui/render.js:361-406` (renderTable)** — Один и тот же набор кнопок («В работу», «Редактировать», «Удалить», «Заполнить», «Исправить данные», «Согласовать/Отклонить счёт», «Делегировать», админ-действия) продублирован между сеткой и таблицей (~60 строк почти идентичной разметки с inline-обработчиками `onclick`). При изменении действия, стилей или логики правки нужно править два места — высокий риск расхождения представлений. — Вынести общие фрагменты в helper-функции (например, `renderActionButtons(item, roles, ...)`, `renderAdminButtons(item, ...)`) и вызывать из `renderGrid` / `renderTable`.

**[MEDIUM] Дубли селекторов CSS внутри файлов и между файлами — `css-audit-report.md`** — Дубли внутри файла: `.btn-primary` и др. в `buttons.css` (базовые строки + повтор в строке 327), `.form-group select` в `forms.css:3/19`, `.detail-table th/td` в `forms.css:176/178`, медиа-запросы в `mobile.css`, `*` в `reset.css:1/105`, `.data-table th/td` в `table.css`, заголовки `h1-h6` в `typography.css`. Дубли между файлами: `.admin-tab`, `.dep-chip`, `.notes-grid`, `.table-view`, `.modal-overlay`, `.modal`, `.view-btn`, `.btn`, `.action-icon-btn`, `.chip`, `.fab-btn`, `.toast`, `.tab-btn`, `body`, `body::before`. — Объединить дублирующие правила в один источник (преferably в `tokens.css` / базовые файлы), удалить избыточные повторные объявления.

### 2.4 Мёртвый и неиспользуемый код

**[LOW] Неиспользуемые CSS-токены — `css-audit-report.md` (секция «Неиспользуемые токены»)** — 32 токена из `tokens.css` не используются нигде (`--accent-ai`, `--gray-light`, `--shadow-xs`, `--glass-bg`, `--radius-modal`, `--st-neutral-*`, `--st-brand-*`, `--st-gray-*`, `--space-8`, `--space-12`, `--z-base`, `--z-overlay-scrim`, `--ease-in`, `--ease-out`, все `--breakpoint-*`, `--bx24-*` и др.). Увеличивают объём кода и могут вводить в заблуждение при поддержке темы. — Удалить неиспользуемые токены или начать использовать их в компонентах.

**[LOW] Переменные CSS без определения — `css-audit-report.md`** — `var(--steps-count)` в `forms.css:70,79` и `var(--logo-url)` в `layout.css:79` не определены. При отсутствии фолбэка значение будет невалидным. — Определить переменные в `tokens.css` (или `forms.css:65` для `--steps-count`) или заменить на конкретные значения.

**[LOW] Тривиальная обёртка без собственной логики — `src/js/core/utils.js:94-96` (`cleanMoney`)** — Функция `cleanMoney(amount)` просто вызывает `formatMoney(amount)` и больше нигде не вызывается (только экспортирована в `window`). Дублирует `formatMoney`, нет смысла поддерживать две функции. — Удалить `cleanMoney` и заменить потенциальные вызовы на `formatMoney`.

**[LOW] Актуальность комментария о дублировании `saveSettingsToBoth` — `src/js/core/init.js:209-212`** — Комментарий утверждает, что идентичная копия `saveSettingsToBoth` есть в `src/js/api/bot.js`, но поиск по репозиторию показал, что функция определена только в `init.js:213` (в `bot.js` её нет). Устаревший комментарий вводит в заблуждение при рефакторинге. — Удалить или скорректировать комментарий, подтвердив отсутствие дубликата.

### 2.5 Сложность функций

**[MEDIUM] Слишком сложная функция фильтрации и рендеринга — `src/js/ui/render.js:67-176` (`render`, ~110 строк)** — Функция смешивает фильтрацию по вкладкам (`my_requests` / `inbox` / `all`), проверку прав по ролям, поиск, сортировку и отрисовку. Глубокая вложенность `if/else` (роли × стадии × отделы) делает функцию труднотестируемой; нет граничных тестов для ролей и стадий. — Разбить на чистые helper-функции: `filterByTab(items, tab, user)`, `applySearch(filtered, query)`, `applySort(filtered, sort)`, оставить в `render()` только диспетчеризацию и вызов `renderGrid`/`renderTable`.

**[MEDIUM] Сложная функция отрисовки карточки — `src/js/ui/render.js:200-333` (`renderGrid`, ~135 строк)** — Большой блок branch-логики по кнопкам действий для каждой роли и стадии внутри цикла `forEach`. — Вынести формирование HTML-кнопок в отдельные функции (см. замечание о дублировании), снизить цикломатическую сложность.

**[MEDIUM] Callback-хелл в синхронизации менеджеров — `src/js/api/sync.js:61-168` (`syncManagersFromTasks`, ~108 строк)** — Вложенные колбэки `BX24.callBatch` → `BX24.callMethod` → `BX24.callMethod` (создание задачи) с флагами `finished`/`pending` и try/catch на каждом уровне. Сложно отлаживать и расширять; сценарии ошибок пакетных запросов не покрыты тестами. — Рефакторить на `Promise`/`async-await` с небольшой вложенностью, вынести создание задачи и уведомление в отдельные функции.

**[MEDIUM] Большая модалка просмотра — `src/js/ui/modals/view.js:3-124` (`openViewModal`, ~120 строк)** — Собирает большой HTML одной шаблонной строкой, смешивает логику прав доступа (`canSeeInvoice`), форматирование дат/сумм, детализацию позиций и файлы. — Вынести рендеринг блоков (даты, карточки мета, детализация позиций, файлы) в отдельные helper-функции.

### 2.6 Надёжность и безопасность (качество кода)

**[MEDIUM] Риск XSS при вставке пользовательского контента в атрибуты — `src/js/ui/render.js:413`** — В `renderTable` комментарий экономиста вставляется в атрибут `title` без экранирования кавычек: `<span class="comment-icon" title="${econComment}">`. При комментарии, содержащем `"` или `<`, возможно нарушение разметки / XSS. Остальные вставки mostly проходят через `escapeHtml`, но защита неравномерная. — Экранировать атрибутные значения отдельной функцией (`escapeHtmlAttr`) или шаблонизатором с автоэкранированием; проверить все `innerHTML`/`title` на отсутствие неэкранированных данных из CRM.

**[MEDIUM] Внешний прокси получает URL товаров без аудита данных — `src/js/ui/parsers/link-parser.js:4,102-115`** — Полные URL позиций отправляются на `https://zakupki-proxy.artemgvardin1.workers.dev/parse` (указан в CSP `connect-src`). URL могут содержать внутренние идентификаторы или сессионные параметры маркетплейсов. При недоступности Worker есть только уведомление «заполните вручную», нет повторных попыток или офлайн-очереди. — Документировать, какие данные уходят за пределы портала; добавить кэш результатов парсинга и базовый retry; уточнить в CSP только необходимые домены.

**[MEDIUM] Автообновление при фокусе может часто вызывать CRM REST — `src/js/api/sync.js:170-184` (`setupAutoRefreshOnFocus`)** — При каждом фокусе/видимости вкладки (минимальный интервал 15 с) выполняется полная `loadAllData` с пагинацией `crm.item.list`. При активном использовании вкладки это создаёт избыточную нагрузку на портал. — Увеличить интервал, добавить флаг «данные загружены недавно» и лимит числа обновлений за сессию.

### 2.7 Сборка, релиз и инфраструктура

**[HIGH] Скрипт `clean` и consequently `release` не работают на Windows — `package.json:27-28`** — Команда `rm -rf dist` под Windows (cmd/PowerShell) завершается ошибкой «rm не является внутренней или внешней командой», exit code 1. Проверено в терминале: `npm run clean` падает. Следовательно `npm run release` (`clean && build && check`) не может выполниться на этой платформе. — Заменить на кроссплатформенное решение: пакет `rimraf` или небольшой Node-скрипт с `fs.rmSync('dist', { recursive: true, force: true })`.

**[HIGH] Критическая уязвимость в зависимостях — `package-lock.json:1375` (`cross-spawn@7.0.6`)** — Уязвимость «Command injection on Windows when spawning batch files» (GHSA-ghv9-86vm-4v8m). Пробрасывается из `eslint@9.39.5` (package-lock.json:1544), который сам помечен как `deprecated` («This version is no longer supported»). — Выполнить `npm audit fix`; обновить `eslint` до поддерживаемой версии; добавить проверку `npm audit` в релизный скрипт.

**[LOW] Волшебное число допуска суммы — `src/js/ui/render.js:217`** — `Math.abs(savedAmount - currentTotalAmount) > 0.009` — порог 0.009 без комментария, неочевиден для поддержки. — Заменить на именованную константу `AMOUNT_CHANGED_THRESHOLD = 0.009` с поясняющим комментарием.

**[LOW] Незащищенная работа с датами в модалке просмотра — `src/js/ui/modals/view.js:17`** — `new Date(item.createdTime).toLocaleDateString('ru-RU')` при отсутствии/невалидности `createdTime` вернёт строку `Invalid Date`. — Добавить проверку `isNaN` и фолбэк `'—'`, как сделано для `postponeDate` (строки 20-22).

**[LOW] Inline-стили `display:none` в HTML — `src/index.html:308,360,828,836,1140` (данные css-audit-report.md)** — Стили размазаны по HTML, усложняют поддержку единого визуального стиля и тем. — Перенести в CSS-классы (`.hidden` уже existe в CSS).
---

## 3. Метрики качества CSS (из `npm run audit:css`, `css-audit-report.md`)

- Селекторов в модулях: 671; потеряно при переносе из монолита: 17; переименовано: 7; удалено намеренно: 18; новых: 251.
- Дубли селекторов внутри файла: 36; дубли между файлами: 23 (в том числе `.btn`, `.action-icon-btn`, `.modal`, `body` и др.).
- `var()` без определения: 2 (`--steps-count` в `forms.css`, `--logo-url` в `layout.css`).
- Определений переменных вне `tokens.css`: 1 (`--steps-count` в `forms.css:65`).
- Неиспользуемых токенов: 32 (все `--breakpoint-*`, `--bx24-*`, `--st-*`, `--space-*`, `--z-*`, `--ease-*` и др.).
- Запрещённых паттернов: 4 (все `!important`: `buttons.css:353,371,373`, `table.css:77`).
- keyframes без определения: 0; breakpoints вне списка: 0; z-index вне шкалы: 1 (`layout.css:17`); дубликатов ID: 0.
- HTML/JS-классов без CSS-покрытия: 24 (`.det-name`, `.filled`, `.postponed` и др. — используются только из JS).
- Inline `display:none`: 5 мест в `src/index.html` (308, 360, 828, 836, 1140).
- Итог пользовательского аудита: **Есть находки**.

---

## 4. Дорожная карта исправлений (приоритет)

1. **Критично:** добавить тестраннер (Vitest/Jest) и первые тесты — утилиты (`utils.js`), роли (`roles.js`), фильтрация рендера (`render.js`); обязательно негативные сценарии и граничные условия.
2. **Критично:** починить `npm run clean`/`release` для Windows (заменить `rm -rf` на `rimraf` или Node-скрипт с `fs.rmSync`).
3. **Критично:** `npm audit fix` + обновить ESLint (убрать критическую уязвимость `cross-spawn`).
4. **Высоко:** исправить ESLint-ошибки `no-undef` (добавить `isSafeHttpUrl`, `syncModalLock` в `projectGlobals`; реализовать/удалить `_batchPaste` и `updateFilledState`) → `npm run lint` зелёный.
5. **Высоко:** убрать дублирование кнопок действий в `render.js` (вынести в helper-функции), снизить сложность `render()` и `renderGrid`.
6. **Средне:** рефакторить `sync.js` на `Promise`/`async-await`; убрать `!important` из CSS; дописать отсутствующие CSS-переменные; удалить неиспользуемые токены.
7. **Низко:** магические числа, даты без `isNaN`, inline-стили в HTML, включение `no-unused-vars`, проверка типов (JSDoc/TypeScript).

---

## 5. Приложение: фактические выводы терминала

```
npm run lint
  stylelint: src/css/mobile.css 43:14 warning Unexpected !important (declaration-no-important)
  → 1 problem (0 errors, 1 warning)

  eslint:
    src/js/ui/forms/suggestions.js 144:7  error  '_batchPaste' is not defined        no-undef
    src/js/ui/forms/suggestions.js 202:47 error  'updateFilledState' is not defined  no-undef
    src/js/ui/modals/core.js    80:44  error  'syncModalLock' is not defined          no-undef
    src/js/ui/modals/core.js    102:44 error  'syncModalLock' is not defined          no-undef
    src/js/ui/modals/view.js    89:32  error  'isSafeHttpUrl' is not defined          no-undef
    src/js/ui/modals/view.js    108:34 error  'isSafeHttpUrl' is not defined          no-undef
    src/js/ui/render.js         279:39 error  'isSafeHttpUrl' is not defined          no-undef
  → 7 problems (7 errors, 0 warnings) — lint FAIL

npm run build → OK (dist/index.html собран, ZIP-релиз создан)

npm run clean → FAIL: «rm» не является внутренней или внешней командой (exit 1)

npm audit → critical: cross-spawn 7.0.0-7.0.6, Command injection on Windows (GHSA-ghv9-86vm-4v8m),
  зависимость eslint@9.39.5 (deprecated)

npm run audit:css → css-audit-report.md с находками (дубли селекторов, var() без определения,
  !important, неиспользуемые токены, inline display:none)

Тесты: тестовый раннер, директория тестов и скрипт `test` в package.json отсутствуют.
TypeScript/tsconfig: отсутствуют, статическая проверка типов не применима.
```

---

*Отчёт подготовлен на основе статического анализа исходного кода, вывода линтеров (ESLint v9 flat config, Stylelint v16), `npm audit`, `npm run build`, `npm run clean`, `npm run audit:css` и карты аудита `.audit/00_scope_and_map.md`.*