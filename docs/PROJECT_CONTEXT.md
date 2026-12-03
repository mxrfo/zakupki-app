# Контекст проекта: АЛЬТЕРНАТИВА · Закупки

> **Назначение:** передать контекст проекта другой нейросети для анализа, отладки и подготовки полных заменяемых файлов. Это снимок репозитория, а не исполняемая спецификация. Исходники ниже — первичный источник истины; тексты файлов включены целиком, без ручных сокращений.
>
> **Снимок:** 2026-12-02T14:06:12.660Z · **Пакет:** zakupki-app@7.0.0 · **Node.js:** 20+ · **Включено файлов:** 94 · **Размер исходников:** 948 697 байт.

## Как пользоваться этим контекстом

1. Используйте карту проекта и список рисков как навигацию, а приложенные исходники — как первичный источник истины.
2. Перед изменением проверьте весь связанный поток и порядок загрузки. Приложение использует глобальные функции и переменные, а не изолированные ES-модули.
3. Если предлагаете исправление, возвращайте полный текст каждого изменённого файла, без многоточий и пропущенных фрагментов; укажите путь, проверки и возможные миграции данных.
4. Не выдумывайте код Cloudflare Worker: его исходника в репозитории нет. Для задач, затрагивающих Worker, запросите его исходник и конфигурацию.
5. Аудиторские выводы ниже — подсказки из сохранённых отчётов. Они могут относиться к прежнему коммиту или содержать неверные предположения; перепроверьте их на актуальных исходниках.

## Краткое описание

Внутреннее локальное приложение Битрикс24 для управления заявками на закупку. Работает как браузерное приложение внутри портала, обращается к REST API Битрикс24 и хранит основные закупки и стадии в CRM Smart Process. Дополнительно использует задачи Битрикс24 для согласования и сбора данных, а также уведомления чат-ботом. Собственной серверной базы у приложения нет.

- **Клиент:** HTML, CSS, обычный JavaScript (Vanilla JS); без React/Vue и без модульной изоляции на уровне браузера.
- **Платформа:** BX24 SDK с REST-вызовами и callback API.
- **Сборка:** Node.js-скрипт объединяет CSS и JS в автономный dist/index.html, затем создаёт ZIP релиза.
- **Точка входа:** src/index.html.
- **Конфигурация портала:** src/js/core/config.js (ID сущности, категории, пользователя и коды UF-полей зависят от портала).
- **Версия пакета:** см. package.json; пакет помечен private.

## Архитектура и ключевые границы

### Модули

| Путь | Ответственность / основные потоки |
|---|---|
| src/index.html | DOM приложения, мобильная и основная навигация, модальные окна, CSP, подключение BX24 SDK и последовательность deferred-скриптов. |
| src/js/core/config.js | ID портала, маппинг полей CRM, настройки по умолчанию и ключи кэша. |
| src/js/core/state.js | Глобальное состояние: закупки, пользователь, роли, настройки, поля и стадии, фильтр, сортировка и локальные флаги. |
| src/js/core/utils.js | Форматирование и разбор сумм/дат, экранирование HTML/URL, уведомления UI, тема, клиентский лог. |
| src/js/core/init.js | BX24 init, параметры авторизации, загрузка настроек и метаданных, авто-маппинг, placement, запуск приложения. |
| src/js/api/ | Интеграции: REST, загрузка и синхронизация закупок, задачи, бот, уведомления, делегирование, отсутствия, кэш и URL-сценарии. |
| src/js/logic/ | Бизнес-действия со стадиями, проверки ролей, тестовые сценарии и панель настроек. |
| src/js/ui/render.js | Фильтрация и отрисовка закупок карточками и таблицей, действия и переключение представлений. |
| src/js/ui/forms/ | Wizard создания и редактирования, детализация позиций, автоподсказки, разбор вставленного текста, отправка данных. |
| src/js/ui/modals/ | Просмотр, действие/согласование, выбор исполнителя, сбор данных, делегирование, счёт, сумма и прошлые позиции. |
| src/js/ui/parsers/ | Разбор данных по ссылке и анализ изображений/данных с помощью внешнего Worker. |
| src/css/ | Слои base/layout/components/forms/modals/animations/responsive; styles.css задаёт порядок каскада. |
| scripts/build.js | Production build: раскрытие CSS imports, конкатенация JS, подстановка build ID, ZIP. |
| scripts/audit-css.js | Аудитор переноса CSS; зависит от backup/styles.css, исследует текущие CSS/JS и собранный HTML. |

### Важные архитектурные особенности

- Скрипты src/index.html подключены обычными тегами script defer. Функции и состояние доступны в общей области видимости window.
- Порядок JS существует **в двух местах**: теги в src/index.html для разработки и массив JS_FILES_ORDER в scripts/build.js для релиза. При добавлении или перемещении файла нужно проверять оба списка и зависимости.
- Сборка не использует модульную систему для приложения: CSS @import разворачиваются рекурсивно, JS-файлы просто добавляются друг к другу. Хотя esbuild есть в зависимостях, текущий scripts/build.js его не вызывает.
- CSS в src/css/styles.css подключает base, layout, components, forms, modals, motion и responsive-слои по порядку; при изменении порядка проверяйте специфичность и адаптивные переопределения.
- Каждый тип workflow-действия имеет отдельную DOM-модалку и форму, созданные из общего template в src/index.html. src/js/ui/modals/action.js настраивает форму, а src/js/logic/actions.js читает и закрывает только форму, которая отправлена. Дата отложения показывается только при согласовании условий.
- Клиентские проверки ролей управляют UI, но не должны автоматически трактоваться как серверная авторизация бизнес-операций.
- dist/ — производный артефакт: исправляйте исходники в src/ и пересобирайте.

## Основные пользовательские потоки

1. **Старт:** страница в iframe портала → BX24 init/auth → чтение настроек и метаданных CRM → получение пользователя/ролей и списка закупок → отрисовка вкладки.
2. **Просмотр:** «Мои запросы», «Входящие (Действия)», «Все закупки»; поиск, сортировка, grid/table, открытие карточки и модальных действий.
3. **Создание/редактирование:** мастер формы и строки позиций → валидация → CRM crm.item.add/update → дополнительные действия, уведомления, перерисовка. Проверяйте всю цепочку и частичные отказы.
4. **Рабочие действия:** согласование, возврат, отсрочка, назначение исполнителя, сбор данных и загрузка счёта обновляют CRM и иногда задачи. REST не даёт общей транзакции для цепочки CRM + Tasks.
5. **Уведомления:** api/notifications.js формирует сообщения; api/bot.js отвечает за доставку и fallback. Текст может включать данные CRM, поэтому проверяйте escaping и URL validation.
6. **Разбор товара:** парсер ссылки и AI-парсер запускаются из форм и обращаются к внешнему Worker; его код отсутствует здесь.
7. **Настройки/роли:** административная панель хранит настройки в Bitrix app.option и localStorage fallback; CRM mapping, роли, отсутствия и бот имеют отдельные подмодули.

## Хранилища и конфигурация

- **Bitrix24 CRM Smart Process:** источник истины для записей закупок, стадий и UF-полей; тип и категория задаются конфигурацией.
- **Bitrix24 Tasks:** связанные задачи по выбору исполнителя, сбору данных и загрузке; связи с закупками сохраняются в CRM-полях.
- **Bitrix24 app.option:** настройки приложения на портале.
- **localStorage:** локальные настройки, кэш и флаги. Ключи и их использование приведены в приложенных файлах.
- В src/js/core/config.js заданы ENTITY_TYPE_ID, currentCategoryId, systemUserId и DEFAULT_MAPPING логических полей в CRM-коды. При переносе на другой портал проверьте идентификаторы, поля, CSP и права приложения.

## Сборка, разработка и проверки

Скрипты package.json:

| Команда | Эффект / важное условие |
|---|---|
| npm install | Установка зависимостей; версия Node.js задаётся в engines. |
| npm run build | Создаёт dist/index.html и датированный ZIP в dist/releases/. |
| npm run watch / npm run start | Nodemon пересобирает приложение при изменениях в src/js и src/css. |
| npm run lint:js / npm run lint:css | ESLint для JavaScript / Stylelint для CSS. |
| npm run lint | Запускает CSS и JS lint. |
| npm run audit:css | Требует backup/styles.css; записывает css-audit-report.md. |
| npm run check | Lint + CSS audit; может завершиться ошибкой без исходного backup CSS или при нарушениях. |
| npm run clean | Использует rm -rf dist; может быть несовместимо с Windows PowerShell. |
| npm run release | clean → build → check; учитывайте ограничения clean/check выше. |
| npm run split -- <file> [lines] | Разбивает файл на текстовые части. |

Автотестового раннера и команды npm test нет. Build ID берётся из Git HEAD (fallback dev); сборщик ищет объявление APP_BUILD_ID в config. Аудит CSS не является тестовым раннером.

## Внешние зависимости и отсутствующие части

- BX24 SDK загружается с https://api.bitrix24.com/api/v1/. CRM, пользователи, задачи, placement, настройки и бот используются через интерфейсы Битрикс24.
- Ссылочный/AI-парсер обращается к Worker, адрес которого указан в HTML/JS. **Worker, его secrets, rate limits и server-side validation отсутствуют в checkout.** Выводы о Worker нельзя подтвердить этим репозиторием.
- Нет собственного backend, схемы/миграций БД, Docker/IaC, CI workflow и тестового каталога (согласно текущей структуре).
- dist/, ZIP-релизы, node_modules/ и legacy-копии backup/ не включаются. Эталонный backup/styles.css включается и в контекст, и в репозиторий: он требуется CSS-аудитору.

## Сохранённые аудиторские заметки — гипотезы для перепроверки

В .audit/ лежат отчёты анализа архитектуры, качества кода, целостности, безопасности и производительности. Они включены в этот контекст полностью, но могут ссылаться на старый коммит/строки или содержать неподтверждённые предположения. Используйте их как список направлений анализа, а не как установленный факт.

- **Целостность данных:** арифметика финансовых сумм в JavaScript Number; многошаговые операции CRM + Tasks без общей транзакции; повторные действия из разных вкладок/пользователей; локальные кэши согласований; неполная унификация валидации и ошибок.
- **Безопасность:** CSP допускает inline-код; роли частично проверяются клиентом; проверяйте безопасное формирование BBCode/ссылок и хранение токенов. Отчёт говорит о SSRF/auth/Rate Limiting Worker, но исходника Worker здесь нет.
- **Надёжность/производительность:** объём выборки CRM и число REST-запросов; объём отрисовки таблицы; таймауты SDK; обработчики событий при длительном открытии; квоты localStorage; обработка изображений на главном потоке.
- **Сопровождаемость:** globals и жёсткий порядок загрузки; крупные функции render/sync/modal; синхронизация порядка JS в HTML и build script; возможные устаревшие comments.
- Сохранённые отчёты указывают на возможные проблемы ESLint. Повторно запустите npm run lint:js на текущем checkout, прежде чем считать конкретные ошибки актуальными.

## Независимые HTML/CSS-эскизы

Файлы в examples/ — демонстрационные/экспериментальные макеты карточек; сборщик приложения их не подключает.

## Реестр включённых файлов и целостность

Все исходные текстовые файлы, кроме явно исключённых generated/legacy/dependency директорий, приводятся целиком ниже. Размер, число строк и SHA-256 позволяют проверить сохранность снимка.

| Файл | Строк | Байты | SHA-256 |
|---|---:|---:|---|
| `.audit/00_scope_and_map.md` | 211 | 21293 | `a697c4ed794a11c4fe10caa3559f16559ea7c4caa317712a4f7f19332fd2ed05` |
| `.audit/01_architecture.md` | 81 | 20475 | `ebf553d88a9247b591fb45bdc6c86d36834ebe81351ebc090445a858e821c76c` |
| `.audit/02_code_quality.md` | 157 | 29109 | `790b68a966f35161d0cc336dfe38baf42edcbc9d34d87ac8ffc2c79f56ae2b6a` |
| `.audit/03_data_integrity.md` | 188 | 18411 | `81e395e85c5303723a9f7b8302cd861e37376dd90994398777baa5211b56e8f2` |
| `.audit/04_security.md` | 105 | 8852 | `884c63525c45ef862c42e9ae2e8a7e7be0430cf35a8437726b77e90050576808` |
| `.audit/05_performance.md` | 111 | 12079 | `9c32bbc6df1e65715f7783214be060316d402b850e3071111f3a3e997947de19` |
| `.audit/06_full_project_review.md` | 53 | 7182 | `45b8df015b49a1b2816a705e56bb05d3e5a7460596bcaf5f363ec5d6c5abd812` |
| `.gitignore` | 10 | 158 | `560a74461fe4d4a62c186b6b721d017180576f03510c6fb4cdb0e3878c1d3137` |
| `.prettierignore` | 9 | 140 | `40b685d04e24bb0c1c1214504c59dd84187fb677518d0df850bcc2d35c8ab702` |
| `.prettierrc.json` | 18 | 287 | `da2ccee885550dce0ae09209df4b92556722213cb9ff30ca58fd4a51e36e3690` |
| `.stylelintrc.json` | 47 | 1731 | `efb47b00ba608871ad4f2916a19071255a82c9ee9f619f3abf2c4f1802dcf006` |
| `backup/styles.css` | 1077 | 61815 | `85de1d680c220427c8ab84ca7d8b2a25e20e4326969c064e12b3275b8302ba1c` |
| `eslint.config.mjs` | 240 | 6292 | `fb7d673cfa5440a249dfcbe12754528e8f34b814ebcf6dc4719a2713b7739aae` |
| `examples/card-experiment.html` | 378 | 10239 | `7df52867ca6c256c833456ced0db6e89f6337e545b6cd4e82fca26b53a5b34ab` |
| `examples/purchase-cards.css` | 472 | 9779 | `051dda7765d74f74d0a5736c0d36a7b77be229ce7999e389a6e63ee2603d7f5f` |
| `examples/purchase-cards.html` | 249 | 9830 | `02086ab720bb951381201eaaa88494a90544f9d0d8f9f9dff0a4d040f081de6d` |
| `package-lock.json` | 3527 | 123326 | `ec4f9772d1bfdf41a14a1d3b932e321690e51e33ebf57c023f9b4a193fe7b6e5` |
| `package.json` | 52 | 2254 | `827b33266f9a46b1f07b11bd2defc2f6d2177d8d37e73d5f609eb558ef8d1aec` |
| `README.md` | 192 | 16540 | `7ef3321b90d4b034f80b8e1193b0eb3bc0758fc6a12e0b05dc1fd1cc042abfae` |
| `scripts/audit-css.js` | 645 | 23884 | `b8807117217bb3cd4a5f42653eb8afd929daf95e8ad38035ddfefb604541717d` |
| `scripts/build.js` | 213 | 7497 | `a6054d00d04cb92cad32d1013c92ff84aec73c84e4c27332e4451552fb82b35e` |
| `scripts/extract-classes.js` | 78 | 2806 | `4e1331eac82434c09f6724bbf32bcd8b63b664104a155fae0df71d3cf6464978` |
| `scripts/split-file.js` | 48 | 1963 | `125d0dfab23bb5c646cf7a5466b169f2095071750c1a5a6574a40ac35d270ca7` |
| `scripts/split-project-context.js` | 326 | 13067 | `39da98e82153febd01837c0176a640b3811ebfacbf6fe48abd05a53fde9aad64` |
| `scripts/update-project-context.js` | 289 | 22561 | `c89f1e49e3f11e7cbcbbb8ebe0a7f523fef2e461b6fb08bf273440282d12d9d3` |
| `src/css/animations/keyframes.css` | 144 | 1909 | `26b67736b8c356efe8157ea8e23aa3cfdad681250ac938a041912a480eccf6ac` |
| `src/css/base/reset.css` | 119 | 2639 | `ab7871db571cf730c08569398a7cfaa493d84469fe8f9ab156d19b6160501325` |
| `src/css/base/tokens.css` | 302 | 9443 | `0874403cddfc03c3bc1395bb608860caa5c38c010e067eed1297ccaa619372f9` |
| `src/css/base/typography.css` | 173 | 2515 | `8741715c0f1be3ce80fe45d292b71c6c6196544f17e148ee40f2776aa5fed75d` |
| `src/css/base/utilities.css` | 224 | 3533 | `c9215c0739daaac919d342c699c911d7bd459f89bb6ebfb4d74f0eb7d598b1ce` |
| `src/css/components/badges.css` | 218 | 5767 | `30ded83dedc803f2c3f75d86af1bdcc59bb9b5dcf17ea65de5587eecbe29e834` |
| `src/css/components/buttons.css` | 425 | 10189 | `ac29963e80d03370958fb3a7d6b24bf346c7d6996a861fa480c787c18616622d` |
| `src/css/components/calculation.css` | 17 | 292 | `b8b0a817005ea105f59b9e5df3ed6208532f15fdd2e9afe42a403a7f2c374d26` |
| `src/css/components/cards.css` | 269 | 5896 | `b9122147e4c57bcac27c88d737a0d8090ae2ec456efa53a832d65490250ec93d` |
| `src/css/components/detail-table.css` | 95 | 2093 | `1559e0df2fca5337b828c9e20b43e223f524375f6ab534d9ccabc1116d396e5a` |
| `src/css/components/loading.css` | 15 | 326 | `b09b837f765f13a4babf7c0f98dcc87fcd6f97c31c8eb67c8576454d0c5222ec` |
| `src/css/components/table.css` | 122 | 3003 | `513bf2b63de401a4d06f7d8477d07e7755532b57ce45df978fe8c6010a3182cd` |
| `src/css/components/toasts.css` | 57 | 1182 | `76eb94988de72d7d40c495d07bf43cdbcdf58941876dcab52e81922ac80e4484` |
| `src/css/forms/ai-parser.css` | 193 | 3846 | `49e38d70876dcb4caeab141a24a020344a8cd2a068108c44d6620369f883f6c1` |
| `src/css/forms/create.css` | 459 | 9133 | `3d277eadf5a177e224b965de274ecf14630f71ba7ebfb3674dbcbeef5ad969f6` |
| `src/css/forms/shared.css` | 124 | 3618 | `7c43c5d43a3fd87d75641020adb436748c9ab6e704df0b29c12315c58669c2d7` |
| `src/css/forms/suggestions.css` | 41 | 824 | `3c450da0f9fbb37a7e8d966cc55ace9298a08338d1b2848580a914849ac7d5f6` |
| `src/css/layout/layout.css` | 778 | 17714 | `249463ae76f6568f277c67043e58d0bbe9ac1ef62368eae05cefc6f1fd7ad4be` |
| `src/css/modals/actions.css` | 28 | 601 | `f9d81a55182b9cb618a7c859fd4c56f4d38dbf2ea6cb5f227abe425faa87689d` |
| `src/css/modals/base.css` | 165 | 3520 | `33735f736f3c14170eba33112406d02ed80e8273b317b66e1841e2c2b1d8c25b` |
| `src/css/modals/data-collection.css` | 15 | 314 | `fa6419fb7c0c2b25c3384017c0d4967b374f3294db1cec88c61bf1f52e1048a5` |
| `src/css/modals/invoice-upload.css` | 36 | 774 | `0c4a8cc628987ae34a86ee723537bfd48f93e51aad739ae24459f8f2a206c5b3` |
| `src/css/modals/past-items.css` | 76 | 1421 | `99406259c186150bef138a21ff681a2174d8422ea2f9ed28d567bf79d81dca49` |
| `src/css/modals/responsive.css` | 21 | 393 | `32f932e3e861fdaf54ceab88ceaea094435cd2e29e3e5faef6ad85fd33781259` |
| `src/css/modals/settings.css` | 363 | 8338 | `329122b6b5b30350fc4459db86473bd3d54623adc8bf5ecc03c6ad5a3048b242` |
| `src/css/modals/view.css` | 126 | 2563 | `fe7cb0226c55b6aa4e055af3fd9b7dca9742efec0ffa7866ae20061f77997660` |
| `src/css/responsive/mobile.css` | 169 | 3570 | `a9bd876a771132fc6f3f831f06032507d7dca41b5bd24913226c7bbeb7d1bce1` |
| `src/css/styles.css` | 47 | 1226 | `d2bb13d4fa273ec76a808e1c34b5aed3f26ec9896f305f9f358d3c9193068050` |
| `src/index.html` | 1390 | 62092 | `63436e41aa46bb2b080422c3441d95ab96d042165aa562ab63999232d3a8ba61` |
| `src/js/api/absence.js` | 126 | 4583 | `636cb858a64501fb12771bae8f908273de26aec49cc75aa60ecbc31633ac4ecd` |
| `src/js/api/bot.js` | 953 | 30297 | `1c8676365f36bfc9f0876a8d460104235c3bdda392f98c4c6042047b6c611065` |
| `src/js/api/cache.js` | 78 | 2389 | `a5fb933a0ef118f5f61a29cf89d2680112c52d88fcb30ab3b97c0795a8ec1eab` |
| `src/js/api/core.js` | 211 | 6207 | `1a5cee800c207dc61fc52ad60126acd3fdf3b5e1fc132f9e44910e3ae287f6bc` |
| `src/js/api/delegate.js` | 99 | 3932 | `845ea69c10e7899303ad6c639b569ec0ecf029d15d5b5fcc3a997c8d7d991ed3` |
| `src/js/api/group-status.js` | 102 | 3812 | `d4ff35272d1bf7a751c17e36324cb99d4eb1b1019f0262f96686546759a4d94a` |
| `src/js/api/notifications.js` | 204 | 8880 | `a2ce08bd6bb03d2bda468e1a52753c8ab69338ea951f6a4015d3516ceab86d05` |
| `src/js/api/scenarios.js` | 51 | 1830 | `69c95b4ca3041cf629d78d1b7efd51584525b8c6a55e7653ee8d243fbf90b012` |
| `src/js/api/sync.js` | 304 | 11239 | `0ea6aa100d6275655b57f9bbc6d51cd4edb8201767481a5a80d3004bd20f7105` |
| `src/js/api/url-handler.js` | 114 | 4004 | `89509543b5a496a8bbc708d677bef619b99250f26a1deb46bb6b07f77071451b` |
| `src/js/core/config.js` | 64 | 1814 | `f19f7508c16a72b882a9cdf0ac4e0a82198d2eb54fda4a76ca339bf65e3255c6` |
| `src/js/core/init.js` | 641 | 24309 | `bc8ede41a8a530dd9df7490e36af7923717b41e27fa8a10adc5329b4cfe6b2cd` |
| `src/js/core/state.js` | 47 | 1811 | `8fc401ceae6a976165e5ea991b523865dea0e825a0c1f404fed3afb8da5d5bf2` |
| `src/js/core/utils.js` | 274 | 10681 | `cf7f13c2c0f74d4eb15c58d38664648587447db206477dcb9ace0d87e40f8acf` |
| `src/js/logic/actions.js` | 490 | 18178 | `a0f3fc0579697b4b6d4f7d4fd2825e36160fabf804ed6be3c7b1c25df37e2347` |
| `src/js/logic/roles.js` | 139 | 5621 | `7cbec5226ef179afdabb8790296544fcda4fafe2d6cf6acbe8fffad3130c5036` |
| `src/js/logic/settings/absence.js` | 69 | 2385 | `5c8f198a3aba8e8f002a165dd4aaa3b3081e1a9b11daf01e805d20062e74e649` |
| `src/js/logic/settings/bot.js` | 95 | 4715 | `52acdf6b6aa296f0b02cb87450b1118f05b9efed37646883131b16c5a948c19c` |
| `src/js/logic/settings/core.js` | 149 | 6817 | `3888707174f10dc67cd8e1a5f16fe269085d9b8fca02e51f05723eba4a15ace3` |
| `src/js/logic/settings/crm.js` | 213 | 7905 | `52e8737ebf2e9356f0d7ca979c5c9056546d2e17b05f58285b588ba05f34664d` |
| `src/js/logic/settings/deps.js` | 55 | 1975 | `65ae81c9e1450681312cb09293147da641c6e5a0e765651b81a3c1a30532704a` |
| `src/js/logic/settings/roles.js` | 125 | 4847 | `a457f2a3f50eaec2ed88fa5962562dde08072b32c0364908c77ab3870bbca2c8` |
| `src/js/ui/dragdrop.js` | 57 | 2263 | `f5d72a8e546853f78a39ea1db1efb2ba2a51155bdd6a7de0af7d4d124fa6edd1` |
| `src/js/ui/forms/positions.js` | 283 | 12522 | `9599ad5ae4030d8794734dbd7b3829fbe74000bbdc74da5a879d220d79bf16c9` |
| `src/js/ui/forms/smart-parse.js` | 121 | 4552 | `c0125170ffd5d03d1b8113fcb6c92e93e6f41d66cb80e94240581d531e22ba67` |
| `src/js/ui/forms/submit.js` | 317 | 13278 | `07cfb3a33bb8dfcecbe513c6943cc95b52f5f5fcceec85df0746ffefcc9ddfbc` |
| `src/js/ui/forms/suggestions.js` | 290 | 10034 | `8681608c9adaa2444b356047c671c7469decb99ce3b906bb90562d1403f0d258` |
| `src/js/ui/forms/wizard.js` | 326 | 13101 | `e21ec07cbaef1b2ed8b2426c0fdaebc29483fa57d58f91bc93d03e6df07506f1` |
| `src/js/ui/modals/action.js` | 164 | 6157 | `fa58edc8434c2ce9353243108ce984a143c90b9260c4e4311a530831baa85137` |
| `src/js/ui/modals/core.js` | 171 | 6074 | `8f99b5f64f9d51bbba558163c300bb9e54447e843b6066f9fccd346f99befb9a` |
| `src/js/ui/modals/data.js` | 95 | 5208 | `ad00ef3a7bf261db0b844ac2f8ffa6249e8b41fae7ee1d5c4ddc22fa9abbc8b7` |
| `src/js/ui/modals/delegate.js` | 97 | 3733 | `6afc01330d3ed78fea19489b47b86dc1d10b2de716f1618af8915f61a946f6cf` |
| `src/js/ui/modals/edit-amount.js` | 39 | 1457 | `2d972f2aea34a2380a206c3b4f5cb91a2483d82486dede57ddbab7be603508ec` |
| `src/js/ui/modals/executor.js` | 219 | 8141 | `b5c9caafc001af4ac8b188b69523e1b4e43b3db9c4113cdb0c365829bcaa27ea` |
| `src/js/ui/modals/past.js` | 67 | 2509 | `509885d62c2d057eb3e6e362950dddd2cce6917b5ff9269f279be7f1f12d602c` |
| `src/js/ui/modals/upload.js` | 122 | 5306 | `66d3f2ad02cd3259c087a8f601ba89e89f3490939a9ee83ea7a35ea8ca067694` |
| `src/js/ui/modals/view.js` | 143 | 8243 | `4af3b5d05f8d64880968a0a83b1d1013ae7d9b90b62f26d0f1dd0585bef11d8c` |
| `src/js/ui/parsers/ai-parser.js` | 767 | 31682 | `7d0154bc6eb6cc3e93e65a40952f9e15ee34ddcf658dfea5b6c9541da523c626` |
| `src/js/ui/parsers/link-parser.js` | 248 | 9451 | `35498d119088eb86bfa3843657b42749a01039141c193ec3b9c8d2e549660d4d` |
| `src/js/ui/render.js` | 549 | 36451 | `5bbf724abaf1d0713eea262fee28b6c16fc6ce15e4631176933fff781c61efd5` |

## Исходники целиком

Каждый блок ниже — полный текст указанного файла. Файлы расположены по относительному пути.

## .audit/00_scope_and_map.md

**Размер:** 21293 байт · **Строк:** 211 · **SHA-256:** `a697c4ed794a11c4fe10caa3559f16559ea7c4caa317712a4f7f19332fd2ed05`

```md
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

```

## .audit/01_architecture.md

**Размер:** 20475 байт · **Строк:** 81 · **SHA-256:** `ebf553d88a9247b591fb45bdc6c86d36834ebe81351ebc090445a858e821c76c`

```md
# .audit/01_architecture.md — Аудит архитектуры и среды развёртывания (Этап 2)

> Статус: итоговый отчёт аудита.
> Дата: 02.12.2026 | Ветка: main | Коммит: 71cd436d | Версия пакета: 7.0.0
> Объект аудита: архитектура клиентского локального приложения Битрикс24 «АЛЬТЕРНАТИВА · Закупки» и среда его развёртывания/сборки.

---

## 1. Сводка по архитектуре и среде развёртывания

| Атрибут | Значение |
|---|---|
| Тип приложения | Локальное приложение Битрикс24 (работает внутри контекста портала, подгружает BXJS24 SDK) |
| Стек фронтенда | Vanilla JavaScript, HTML5, CSS3 (без фреймворка, без AMD/ESM-модулей) |
| Сборка | Node.js ≥ 20, скрипт `scripts/build.js` (инлайн CSS + склейка JS в один файл, archiver → ZIP) |
| Точка входа | `src/index.html` — загружается в iframe портала Битрикс24 |
| База данных | Битрикс24 CRM (smart-process «Закупки», `ENTITY_TYPE_ID=1072`, раздел `65`) через REST API |
| Кэш | `localStorage` браузера (метаданные, настройки, дедуп-уведомлений, ID бота/чата) |
| Дополнительное хранилище | Битрикс24 `app.option` (дублирует настройки) |
| Внешние интеграции | BX24 REST (`crm.item.*`, `user.*`, `placement.*`, `app.option`, `tasks.task.*`), `imbot.v2`, `im.notify` (fallback), Cloudflare Worker прокси (CSP) |
| Docker/K8s | **Отсутствуют** (`Dockerfile`, `docker-compose.yml`, к8с-манифесты не обнаружены) |
| CI/CD | **Отсутствует** (нет `.github/`, `gitlab-ci.yml`, `Jenkinsfile`; сборка и загрузка ZIP в маркетплейс выполняются вручную) |
| Переменные окружения | **Отсутствуют** (нет `.env`, `.env.example`); конфигурация жёстко в `src/js/core/config.js` и в настройках приложения Битрикс24 (`app.option` + `localStorage`) |

---

## 2. Замечания аудита (архитектура и среда развёртывания)

Формат: `[Severity] Название — путь/к/файлу:строки — Описание риска — Как исправить.`

### [HIGH] Отсутствие контейнеризации и IaC (Docker/K8s) — корень репозитория (нет `Dockerfile`, `docker-compose.yml`, к8с-манифестов) — Описание риска: среда сборки и запуска невоспроизводима: нет изолированного контейнера с фиксированной версией Node.js, нет декларативного описания инфраструктуры, развёртывание сводится к ручной сборке `npm run build` и ручной загрузке ZIP-архива в Битрикс24 маркетплейс. Это затрудняет наboarding новых разработчиков, воспроизведение сборки на разных машинах и любую автоматизацию поставки. — Как исправить: добавить `Dockerfile` (Node.js ≥ 20, запуск `npm run build`, отдача `dist/`), `docker-compose.yml` для локальной разработки, и/или скрипт развёртывания; при необходимости — Helm/K8s манифесты или манифесты для выделенного хоста локальных приложений Битрикс24.

### [HIGH] Отсутствие конвейера CI/CD — корень репозитория (нет `.github/`, `gitlab-ci.yml`, `Jenkinsfile` и прочих конфигов CI) — Описание риска: релизы выходят вручную (`npm run release` вручную, затем ручная загрузка ZIP в портал). Нет гейтов качества: линтинг (ESLint + Stylelint), аудит CSS, проверка уязвимостей зависимостей (`npm audit`) не запускаются автоматически при пуше/мердже, нет защиты ветки `main`, нет артефактов сборки. Высокий риск человеческой ошибки при релизе и поставки неотлинанного/побитого кода на портал. — Как исправить: добавить GitHub Actions (или аналог) workflow: `lint → build → audit:css → npm archive` с публикацией ZIP в артефакты/релизы, защиту ветки `main` (required status checks), и опционально автоматическую загрузку в Битрикс24 через REST после успешного билда.

### [HIGH] Жёстко зашитые идентификаторы конкретного портала и привязка к стороннему прокси в коде — `src/js/core/config.js:5-37` (`ENTITY_TYPE_ID=1072`, `currentCategoryId=65`, `systemUserId=175`, `DEFAULT_MAPPING` с кодами `ufCrm*` полей конкретного портала), `src/index.html:8` (CSP `connect-src` включает `https://zakupki-proxy.artemgvardin1.workers.dev` — конкретный Cloudflare Worker одного разработчика) — Описание риска: приложение привязано к одному порталу Битрикс24. Перенос на другой портал требует правки кода и пересборки. Коды полей CRM (`DEFAULT_MAPPING`) верны только для одной схемы smart-процесса. В CSP зашит доверенный сторонний прокси — точка отказа и доверия постороннему сервису неизвестного происхождения. — Как исправить: вынести портально-зависимые значения в `.env.example` и конфигурацию через `app.option`/переменные окружения (с загрузкой при инициализации), сделать `DEFAULT_MAPPING` переопределяемым из настроек приложения, убрать или сделать опциональным фиксированный прокси в CSP (оставить только `*.bitrix24.ru` и `self`).
### [MEDIUM] Настройки размазаны по трём источникам без единой точки истины и схемы валидации — `src/js/core/config.js:41-64` (дефолтные `settings`), `src/js/core/init.js:177-207` (`loadSettingsWithFallback` — `app.option` → `localStorage` backup), `src/js/logic/settings/core.js:52-140` (`saveSettings` — сохранение из DOM) — Описание риска: три независимых источника конфигурации (код, `app.option`, `localStorage`) могут расходиться; нет единой схемы валидации значений (например, некорректный `clientId` или отрицательный `deadlineRedDays` не отвергаются); при сохранении из настроек учитываются только отрендеренные вкладки, что может молча стереть неотрендённые блоки (см. комментарий в `saveSettings:52-54`). — Как исправить: создать единый модуль конфигурации с JSON-схемой настроек, явным приоритетом источников (код → app.option → localStorage), валидацией при загрузке и сохранении, миграцией настроек при смене версии приложения.

### [MEDIUM] Сильная связанность и плоская глобальная область видимости (strong coupling, everything on `window`) — `src/js/core/state.js` (всё состояние в глобальных переменных), `eslint.config.mjs:216` (`no-unused-vars` отключён полностью, так как все функции экспортируются через `window.*`), порядок загрузки жёстко задан в `scripts/build.js:33-74` и `src/index.html:626-665` — Описание риска: любой модуль может произвольно менять состояние любого другого (скрытые зависимости, неявные side-effect), неинкапсулированная логика, модули невозможно тестировать изолированно, изменение порядка загрузки ломает приложение, ESLint не может обнаружить неиспользуемый код. — Как исправить: Постепенно перенести код на ESM-модули с явным импортом/экспортом, инкапсулировать состояние (фасад/хранилище с контролируемыми мутациями), убрать глобальное засоряющее `window.*`, включить `no-unused-vars` и регулярно убирать мёртвый код.

### [MEDIUM] Дублирование критической логики (`saveSettingsToTwo` и др.) — `src/js/core/init.js:213-222` и `src/js/api/bot.js:209-212` (одинаковая функция, комментарий 209-212 acknowledges дубликат; побеждает версия `init.js` из-за порядка загрузки), а также частичное дублирование кэша метаданных (`init.js:357-392` и `src/js/api/cache.js:3-53` с разной логикой TTL) — Описание риска: при рефакторинге одна копия может быть изменена, вторая нет — рассинхрон поведения; разная логика TTL кэша в двух местах приводит к непредсказуемому состоянию данных. — Как исправить: оставить единственную реализацию каждой функции в подходящем модуле, экспортировать через явный API, удалить дубликаты; унифицировать работу с кэшем метаданных в одном модуле (`api/cache.js`).

### [MEDIUM] Отсутствие circuit breaker, таймаутов и единой обработки падений внешнего сервиса Битрикс24 — `src/js/api/sync.js:41` (`BX24.callMethod('crm.item.list', ...)` без таймаута), `src/js/logic/actions.js:193` (`tasks.task.add` без таймаута), множество пустых catch-блоков `function () {}` (например, `sync.js:26-28`, `actions.js:229-240`), `eslint.config.mjs:218` разрешает `allowEmptyCatch` — Описание риска: при недоступности или медленной работе REST API Битрикс24 UI может зависать на неопределённое время, ошибки проглатываются молча, пользователь не получает информативного индикатора состояния связи, нет автоматического восстановления после временного сбоя (кроме одного retry на 429 в `restImbotCall`). — Как исправить: обернуть все вызовы `BX24.callMethod` в транспорт с таймаутом (AbortController), ретраями с экспоненциальной задержкой, circuit breaker (отключение некритичных функций при повторных сбоях) и единой индикацией ошибок сети (toast + статус в UI).

### [MEDIUM] Кэш метаданных без версионирования и инвалидации при изменении схемы CRM — `src/js/core/config.js:39` (`CACHE_KEY = 'purchase_app_meta_cache_1088'`), `src/js/core/init.js:357-392` и `src/js/api/cache.js:3-53` (TTL 5 мин, инвалидация только по времени и при смене `APP_BUILD_ID` сбрасывается только кэш бота, а не метаданных) — Описание риска: после изменения полей, стадий или маппинга в CRM кэш в `localStorage` может оставаться актуальным до 5 минут (и дольше, если код срабатывает некорректно), что ведёт к неверному маппингу полей, записи в несуществующие поля и ошибкам CRM. — Как исправить: ввести версию схемы кэша (`cacheSchemaVersion`), инвалидировать кэш при смене `ENTITY_TYPE_ID`, `currentCategoryId` или `DEFAULT_MAPPING`, добавить явную кнопку «Очистить кэш метаданных», при обнаружении несоответствия `fieldDefs` — принудительная перезагрузка с сервера.

---

## 3. Дополнительные замечания (LOW)

### [LOW] Отсутствие тестового раннера и команд `test` — `package.json:7-21` (нет скрипта `test`, нет Jest/Vitest/Mocha, нет каталога тестов) — Описание риска: регрессии в критической логике (парсинг сумм `parseAmount`, экранирование `escapeHtml`, определение стадий `getStageIdByName`, маппинг ролей) не выявляются автоматически; каждое изменение требует ручной проверки на портале. — Как исправить: добавить Jest/Vitest, unit-тесты для чистых утилит (`src/js/core/utils.js`, `src/js/logic/actions.js`), настроить `npm run test` и включить его в CI.

### [LOW] Логи аудита не иммутабельны и хранятся только в браузере — `src/js/core/utils.js:37-51` (`logAction` пишет в `logs-container`, максимум 500 строк, очистка по клику `clearLogPanel`), `src/js/logic/settings/core.js` панель «Логи» — Описание риска: для финансового приложения (закупки, оплаты, согласования) требуется несокрушимый аудит-трейл; логи можно стереть одной кнопкой, они не дублируются на сервер и не подписываются. — Как исправить: дублировать критические события (изменение статуса, оплата, утверждение счёта) в серверный лог/лог приложения Битрикс24, запретить однократную очистку или делать её неразрушимой (архивация).

### [LOW] Третьесторонний прокси в CSP и отсутствие `.env.example` — `src/index.html:8` (`connect-src` включает `https://zakupki-proxy.artemgvardin1.workers.dev`), корень репозитория (нет `.env.example`) — Описание риска: приложение доверяет конкретному внешнему прокси одного разработчика; при его недоступности или компрометации возможны утечки или блокировка запросов; newcomer не видит, какие переменные окружения Expected. — Как исправить: убрать фиксированный прокси из CSP или сделать его конфигурируемым, добавить `.env.example` с перечнем всех ожидаемых переменных и значениями по умолчанию.

### [LOW] Хрупкая подстановка `APP_BUILD_ID` при сборке — `scripts/build.js:90-97` и `198-199` (замена через регулярное выражение; при отсутствии маркера только предупреждение, сборка продолжается) — Описание риска: может выйти сборка со старым/неопределенным build ID без явной ошибки, что усложняет отладку и инвалидацию кэша. — Как исправить: использовать обязательный шаблон/placeholder с проверкой `throw` при отсутствии маркера, считать отсутствие `APP_BUILD_ID` ошибкой сборки.

---

## 4. Итоговая оценка

| Критерий | Оценка | Комментарий |
|---|---|---|
| Среда развёртывания (Docker/K8s) | ❌ Отсутствует | Нет контейнеризации, нет IaC |
| CI/CD | ❌ Отсутствует | Ручная сборка и ручная загрузка ZIP в маркетплейс |
| Управление конфигурацией/окружением | ⚠️ Частично | Жёсткие константы в коде; настройки дублируются в `app.option` + `localStorage`; нет `.env`, нет валидации |
| Модульность и связанность | ⚠️ Частично | Логическое разделение на core/api/logic/ui есть, но всё в глобальной `window`, сильная связанность, жёсткий порядок загрузки |
| Обработка падений внешних сервисов | ⚠️ Частично | Есть fallback бота v2→v1, bot→`im.notify`, retry на 429, таймаут `restImbotCall`; нет circuit breaker, нет таймаутов на `BX24.callMethod`, много пустых catch |
| БД и кеши | ⚠️ Частично | Внешняя CRM Битрикс24 + `localStorage` кэш; нет версионирования/инвалидации кэша, нет серверного кеша |
| Тестирование | ❌ Отсутствует | Нет тестов, нет раннера, нет команды `test` |

**Рекомендуемые приоритеты:**
1. Добавить CI/CD конвейер (lint → build → archive) и защиту ветки.
2. Добавить Dockerfile/docker-compose для воспроизводимой сборки.
3. Вынести портально-зависимые идентификаторы из кода в конфигурацию (`.env.example` + `app.option`).
4. Привести настройки к единому источнику истины и убрать дублирование `saveSettingsToTwo` / кэша.
5. Добавить таймауты, ретраи и circuit breaker для вызовов Битрикс24.

---
*Отчёт подготовлен на основе разведки из `.audit/00_scope_and_map.md` и чтения исходных файлов репозитория. Код не изменялся (read-only аудит).*

```

## .audit/02_code_quality.md

**Размер:** 29109 байт · **Строк:** 157 · **SHA-256:** `790b68a966f35161d0cc336dfe38baf42edcbc9d34d87ac8ffc2c79f56ae2b6a`

````md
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
````

## .audit/03_data_integrity.md

**Размер:** 18411 байт · **Строк:** 188 · **SHA-256:** `81e395e85c5303723a9f7b8302cd861e37376dd90994398777baa5211b56e8f2`

```md
# 03_data_integrity.md — Аудит целостности данных и функциональной корректности

> Дата: 02.12.2026  
> Коммит: 7a5207407612d8a0e3078706a5b6230ebf5c4fff (и актуальный main / 71cd436)  
> Источники: `src/js/**`, собранный `index.html` (части 1–8), `.audit/00_scope_and_map.md`  
> Область: схемы/модель данных, типы финансовых сумм, транзакционность (ACID), race conditions, идемпотентность, валидация входа, обработка ошибок.

---

## 1. Контекст модели данных

Приложение **не имеет собственной БД**. Источник истины:

| Хранилище | Что хранит | Характеристика |
|-----------|------------|----------------|
| Bitrix24 CRM Smart Process (`ENTITY_TYPE_ID=1072`, `categoryId=65`) | Закупки, стадии, UF-поля (суммы, детализация, задачи, история делегирования) | Удалённое, REST API |
| Bitrix24 Tasks | Задачи выбора исполнителя / сбора / загрузки | Связаны через UF-поля |
| `app.option` + `localStorage` (`purchase_settings_backup`, `purchase_app_meta_cache_1088`, `approved_amounts_1088`, `approved_invoices_1088`, dedup-ключи бота) | Настройки, кэш метаданных, локальные флаги согласования | Клиентский + портальный |

Миграций, schema-файлов, индексов и constraint’ов на стороне приложения **нет**. Схема полностью определяется конфигурацией CRM-портала и `DEFAULT_MAPPING` / `settings.mapping`.

---

## 2. Замечания по целостности данных

### [HIGH] Финансовые суммы хранятся и считаются как IEEE-754 float (JS Number)

- **Путь:** `src/js/core/utils.js` (`parseAmount`, `calculateTotalAmount`, `formatMoney`); `src/js/ui/forms/submit.js` (создание/сохранение данных); `src/js/logic/actions.js` (`approve_terms` → `approvedAmounts`).
- **Риск:**  
  - `parseFloat` + арифметика `product + delivery` неизбежно дают ошибки округления (0.1 + 0.2 ≠ 0.3).  
  - Сравнение «сумма изменилась» (`Math.abs(saved - current) > 0.009`) маскирует, но не устраняет проблему.  
  - В детализации цены сохраняются как строки `"1234.56|RUB"`, но суммарные поля `amountProduct` / `amountDelivery` — как числа.  
  - При большом количестве позиций или частых пересчётах возможны расхождения на копейки, которые влияют на индикатор «сумма изменилась» и на уведомления.
- **Как исправить:**  
  1. Хранить и считать суммы в **копейках (integer)**.  
  2. `parseAmount` → возвращать `Math.round(num * 100)` (или `null`).  
  3. Все сравнения и сохранения делать в integer, форматирование — только при выводе.  
  4. В CRM по возможности использовать тип «Деньги» / integer-копейки вместо float.

### [HIGH] Отсутствие транзакций (ACID) при критичных многошаговых операциях

- **Путь:**  
  - `submitAction` / `send_to_work` (`actions.js`): `crm.item.update` → `tasks.task.add` → снова `crm.item.update` (запись ID задачи).  
  - `submitExecutor` (`modals/executor.js`): закрытие задачи + `crm.item.update` + создание задачи сбора.  
  - `submitData` (`submit.js`): обновление сумм/детализации + закрытие задачи сбора + уведомления.  
  - `deletePurchaseWithCleanup` (`sync.js`): batch удаления задач + `crm.item.delete`.  
  - `syncManagersFromTasks`: чтение задачи → `crm.item.update` → создание задачи сбора.
- **Риск:**  
  Частичный успех оставляет систему в неконсистентном состоянии:  
  - задача создана, но ID не записан в карточку;  
  - стадия сменилась, но задача сбора не создана;  
  - задача удалена, а закупка осталась (или наоборот).  
  Bitrix REST не предоставляет multi-entity транзакций. Клиентские флаги (`sendToWorkInProgress`, `deleteInProgress` и т.д.) защищают только от повторного клика в одной вкладке.
- **Как исправить:**  
  1. Ввести **идемпотентные ключи** (xmlId / client-generated UUID) и проверять их перед созданием.  
  2. После каждого шага — компенсирующие действия (rollback) при ошибке следующего.  
  3. Для `send_to_work` / `submitExecutor` — сначала создавать задачу, затем атомарно записывать ID + менять стадию (один `crm.item.update`).  
  4. Добавить фоновый «heal»-процесс (или ручную кнопку «Пересинхронизировать задачи»), который находит карточки без taskId / с «битыми» связями.

### [HIGH] Race condition при параллельном «Отправить в работу» / утверждении исполнителя

- **Путь:** `actions.js` (`sendToWorkInProgress[id]`), `modals/executor.js` (`submitExecutor`), `sync.js` (`syncManagersInProgress`, `loadAllDataInProgress`).
- **Риск:**  
  Флаги живут только в памяти текущей вкладки. Два пользователя (или две вкладки) могут одновременно:  
  - создать две задачи «выбор исполнителя»;  
  - назначить разных менеджеров;  
  - перевести стадию дважды.  
  `xmlId` с `Date.now() + random` снижает коллизии при **создании** закупки, но не защищает действия над уже существующей карточкой.
- **Как исправить:**  
  1. Перед критичным действием читать свежую версию карточки (`crm.item.get`) и проверять `stageId` / наличие taskId.  
  2. Использовать optimistic locking (если Bitrix поддерживает `updatedTime` / версию) или «claim»-паттерн через временное UF-поле.  
  3. На уровне UI — disable кнопки + server-side проверка «задача уже существует».

### [MEDIUM] Идемпотентность создания закупки и уведомлений — частичная

- **Путь:**  
  - `submitCreateRequest` — `xmlId = APP_PURCHASE_${Date.now()}_${random}`.  
  - Бот: `checkDedup` / `markDedupSuccess` (localStorage, TTL 10 мин / 30 дней).  
  - `scenarioRunning[itemId]`, `deleteInProgress[id]`.
- **Риск:**  
  - Повторный клик «Создать» после ошибки сети может создать дубликат (random не спасает при очень быстрых кликах в одну миллисекунду).  
  - Dedup уведомлений — только клиентский; другой пользователь / другая сессия получит повтор.  
  - Нет server-side idempotency-key для `crm.item.add`.
- **Как исправить:**  
  1. Генерировать UUID v4 один раз при открытии модалки и передавать его как `xmlId` / дополнительное UF-поле.  
  2. Перед `crm.item.add` проверять существование по `xmlId`.  
  3. Для критичных уведомлений (согласование, оплата) — хранить факт отправки в UF-поле карточки.

### [MEDIUM] Локальные `approvedAmounts` / `approvedInvoices` не являются источником истины

- **Путь:** `state.js`, `actions.js` (`saveApprovedAmounts`, `saveApprovedInvoices`), `render.js` (индикатор изменения суммы).
- **Риск:**  
  Данные живут только в `localStorage` текущего браузера.  
  - Другой пользователь / другой компьютер не видит «согласованную сумму».  
  - Очистка кэша сбрасывает историю.  
  - Возможна рассинхронизация с реальной стадией в CRM.
- **Как исправить:**  
  Перенести «согласованную сумму» и факт согласования счёта в UF-поля CRM (или в историю стадий). `localStorage` оставить только как кэш для UI.

### [MEDIUM] Валидация входных данных — неполная и неединообразная

- **Путь:**  
  - `wizard.js` / `validateCreateStep` — проверка обязательных полей и «дата не в прошлом».  
  - `submitData` / `submitCreateRequest` — нормализация через `parseAmount` + `isFinite`, но нет проверки «сумма ≥ 0», «количество > 0», «цена не отрицательная».  
  - `submitAction` (rework) — обязателен комментарий; остальные действия — комментарий опционален.  
  - Детализация: пустые строки всё равно попадают в массивы, если заполнено хотя бы одно поле.
- **Риск:**  
  Отрицательные / нулевые суммы, некорректные количества, «мусор» в детализации, стадии переходят при невалидных данных.
- **Как исправить:**  
  1. Единый слой валидации (schema / zod-like или простые предикаты) перед любым `crm.item.*`.  
  2. Явные правила: `amountProduct ≥ 0`, `qty > 0`, `price ≥ 0`, `deadline ≥ today` (с учётом timezone).  
  3. Отклонять сохранение детализации с пустым `name` при заполненной цене/кол-ве.

### [MEDIUM] Типы данных в детализации и суммах не согласованы

- **Путь:** `submit.js` — `arrPrices.push(\`${safePrice}|RUB\`)`; суммарные поля — чистые числа.
- **Риск:**  
  Bitrix money-поля ожидают определённый формат. При смене типа поля в CRM или при чтении через другой клиент возможны ошибки парсинга.  
  `parseAmount` корректно обрабатывает `"12.345,67"` и `"12,345.67"`, но не защищает от scientific notation / очень больших чисел.
- **Как исправить:**  
  Зафиксировать контракт: все money-поля пишутся одинаково (либо всегда `"N|RUB"`, либо всегда number). Добавить unit-тесты на `parseAmount` с граничными значениями.

### [LOW] Кэш метаданных и настроек может устареть / быть повреждён

- **Путь:** `cache.js`, `init.js` (`CACHE_TTL_MS = 5 мин`, `purchase_settings_backup`).
- **Риск:**  
  После изменения полей/стадий в CRM кэш 5 минут отдаёт старые `fieldDefs` / `spStages`.  
  Повреждённый JSON в localStorage приводит к молчаливому fallback’у на defaults.
- **Как исправить:**  
  Версионировать кэш (`CACHE_KEY` + `APP_BUILD_ID` / hash mapping). При несовпадении — принудительный invalidate. Добавить try/catch + clear при `JSON.parse` error.

### [LOW] Отсутствие серверной валидации прав на действие

- **Путь:** вся бизнес-логика ролей (`roles.js`, `render.js`) — только клиентская фильтрация кнопок и списков.
- **Риск:**  
  Пользователь с DevTools может вызвать `submitAction` / `submitData` напрямую. Bitrix REST проверяет права приложения, но не бизнес-роли «руководитель отдела / экономист».
- **Как исправить:**  
  На каждом критичном действии перед `crm.item.update` перечитывать карточку и проверять, что текущий пользователь всё ещё имеет право на переход (по `manager` / `deptHead` / стадии). Либо вынести проверку в серверный webhook / robot Bitrix.

### [LOW] Обработка ошибок — частично «проглатывающая»

- **Путь:** множество `try { ... } catch (e) { logAction(...) }` без повторного throw / без отката UI-состояния; `callBatch` callbacks иногда игнорируют частичные ошибки.
- **Риск:**  
  Пользователь видит «успех», хотя часть цепочки упала (уведомление не ушло, задача не закрыта). Логи есть, но UI-состояние уже обновлено локально.
- **Как исправить:**  
  1. После любого multi-step — финальный `loadAllData()` только при полном успехе.  
  2. При ошибке промежуточного шага — явный toast + возможность «повторить».  
  3. Не обновлять локальный `item.*` до подтверждения ответа CRM.

---

## 3. Что сделано хорошо

- `parseAmount` корректно разбирает русские и англосаксонские форматы чисел.  
- Есть защита от повторного клика (`sendToWorkInProgress`, `deleteInProgress`, `loadAllDataInProgress`, `botInFlight` / `chatInFlight` + очереди).  
- `xmlId` с random снижает коллизии при создании.  
- Dedup уведомлений бота с TTL и очисткой старых ключей.  
- Нормализация сумм через `Number.isFinite` перед записью (после FIX’ов).  
- Проверка существования поля (`fieldDefs[code]`) перед записью UF.  
- Пагинация `crm.item.list` (start/next).  
- Экранирование HTML (`escapeHtml`) и проверка `isSafeHttpUrl`.

---

## 4. Приоритетный план исправлений

| Приоритет | Действие | Ожидаемый эффект |
|-----------|----------|------------------|
| P0 | Перейти на integer-копейки для всех сумм | Устранение ошибок округления |
| P0 | Сделать критичные цепочки (send_to_work, submitExecutor, delete) компенсируемыми + проверка свежего состояния | Снижение рассинхрона CRM ↔ Tasks |
| P1 | UUID как idempotency-key при создании + проверка перед add | Защита от дублей |
| P1 | Перенести approvedAmounts / approvedInvoices в UF CRM | Единый источник истины |
| P1 | Единый валидатор входных данных перед любым write | Предсказуемое поведение |
| P2 | Версионирование кэша + heal-скрипт связей задача↔карточка | Устойчивость к устареванию |
| P2 | Server-side (или повторная клиентская) проверка прав на действие | Защита от обхода UI |

---

## 5. Заключение

Целостность данных в текущей архитектуре **опирается на Bitrix CRM + клиентские флаги и localStorage**. Классических схем, миграций и ACID-транзакций нет — это ожидаемо для локального приложения поверх REST. Основные риски сосредоточены в:

1. float-арифметике финансовых сумм;  
2. многошаговых операциях без компенсации;  
3. race conditions между вкладками/пользователями;  
4. клиентском характере «согласованных» сумм и части идемпотентности.

После устранения пунктов HIGH/MEDIUM приложение будет существенно устойчивее к частичным сбоям сети, повторным кликам и расхождениям между CRM и Tasks.
```

## .audit/04_security.md

**Размер:** 8852 байт · **Строк:** 105 · **SHA-256:** `884c63525c45ef862c42e9ae2e8a7e7be0430cf35a8437726b77e90050576808`

```md
Аудит безопасности — 04_security.md
> **Объект аудита:** `mxrfo/zakupki-app` @ `7a52074` + Cloudflare Worker  
> **Дата:** 02.12.2026 · **Контекст:** клиентское SPA в Битрикс24 + Cloudflare Worker (парсинг и ИИ)

## Сводка

| Уровень | Количество | Ключевые векторы |
|:--|--:|:--|
| 🔴 **HIGH** | **4** | SSRF в Worker · предсказуемый `botToken` · `clientSecret` в `localStorage` · CSP `unsafe-inline` |
| 🟠 **MEDIUM** | **4** | Нет Rate Limiting/Auth · клиентский IDOR · BB-код-инъекция · заголовки Worker |
| 🟡 **LOW** | **4** | Широкий `img-src` · отсутствие `noreferrer` · `console.log` · квоты `localStorage` |

---

## 🔴 HIGH · Высокий риск

### 1. SSRF в Cloudflare Worker
**Компонент:** `worker.js` · endpoint `/parse`  
Worker выполняет `fetch(url)` по любому переданному пользователем URL без проверки IP-адреса. Это может позволить обращаться к внутренним ресурсам (`127.0.0.1`, `169.254.169.254`, локальные порты), сканировать сеть или получать метаданные облака.

**Рекомендация:** разрешать только `http`/`https`, проверять DNS-результат и блокировать RFC1918, link-local (`169.254.x.x`) и известные домены метаданных облачных провайдеров.

### 2. Слабый генератор `botToken`
**Компонент:** `index.html` · `getOrCreateBotToken`  
Токен формируется как `'pab_' + Date.now() + Math.random()`. `Math.random()` предсказуем, что упрощает подбор или подделку токена при наличии XSS либо доступа к вкладке.

**Рекомендация:** использовать `crypto.getRandomValues(new Uint8Array(16))` с преобразованием в hex или Base64.

### 3. Хранение `clientSecret` на клиенте
**Компонент:** `index.html` · `settings.clientSecret`, `localStorage`, `app.option`  
Секрет приложения хранится в `localStorage` и настройках Б24. XSS или физический доступ к браузеру может раскрыть его и скомпрометировать интеграцию.

**Рекомендация:** удалить `clientSecret` из клиентского кода и UI. OAuth-поток Битрикс24 для локальных приложений не требует хранения секрета на фронтенде.

### 4. CSP с `'unsafe-inline'`
**Компонент:** `index.html` · строка 5, `<meta http-equiv="Content-Security-Policy">`  
`script-src 'unsafe-inline'` и `style-src 'unsafe-inline'` ослабляют защиту от XSS и разрешают inline-код.

**Рекомендация:** убрать `'unsafe-inline'`, перенести inline-JS во внешние файлы и использовать nonce или hash. Временно — ужесточить `default-src` и добавить `require-trusted-types-for 'script'`.

---

## 🟠 MEDIUM · Средний риск

### 1. Нет аутентификации и Rate Limiting на Worker
**Компонент:** `worker.js` · все endpoints  
Эндпоинты `/parse` и `/ai` доступны любому запросу (`Access-Control-Allow-Origin: '*'`). Их можно использовать для исчерпания квоты `GEMINI_API_KEY` (Denial of Wallet) или как прокси.

**Рекомендация:** добавить проверку секрета (например, HMAC-подпись) и включить Cloudflare Rate Limiting для маршрутов.

### 2. IDOR и зависимость от клиентской авторизации
**Компонент:** `index.html` · `isManagerRole`, `submitAction`, `openActionModal`  
Проверки `currentRole` и `isDeptHeadForItem` выполняются только в UI. Изменение `crm.item.update` идёт от имени токена текущего пользователя; при широких правах на смарт-процесс можно подставить чужой `itemId`.

**Рекомендация:** проверять на стороне Б24, имеет ли `currentUser.ID` право изменять конкретный `itemId`. Убрать `simulateRole` из продакшн-сборки.

### 3. Потенциальная инъекция BB-кода в чате
**Компонент:** `index.html` · `buildBody`, `notifications.js`  
Данные CRM (`comment`, `shortDesc`) вставляются в BB-код (`[URL=...]`, `[B]...[/B]`). Вредоносная строка, например `[URL=javascript:alert(1)]x[/URL]`, может исполниться при рендеринге чата Б24.

**Рекомендация:** санитизировать пользовательские строки перед вставкой и строго валидировать URL в `[URL=...]` с помощью `isSafeHttpUrl`.

### 4. Нет заголовков безопасности в ответах Worker
**Компонент:** `worker.js` · `corsHeaders`  
Worker возвращает только CORS-заголовки.

**Рекомендация:** добавить `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (если встраивание не требуется) и `Strict-Transport-Security: max-age=31536000`.

---

## 🟡 LOW · Низкий риск

### 1. Слишком широкий `img-src` в CSP
**Компонент:** `index.html` · строка 5  
`img-src 'self' data: blob: https:` разрешает изображения с любых HTTPS-доменов, в том числе для tracking pixels.

**Рекомендация:** сузить до `img-src 'self' data: blob: https://*.bitrix24.ru https://cdn.bitrix24.ru`.

### 2. Утечка Referer на внешние сайты
**Компонент:** `index.html` · `openLink`, `renderGrid`  
Открытие ссылок через `window.open(url, '_blank', 'noopener')` без `noreferrer` может раскрыть внешнему сайту URL портала Битрикс24.

**Рекомендация:** использовать `window.open(url, '_blank', 'noopener,noreferrer')` и `rel="noopener noreferrer"` для ссылок `<a>`.

### 3. `console.log` с чувствительными данными
**Компонент:** `index.html` · `logAction`, `restImbotCall`, `ai-parser.js`  
В консоль могут выводиться ID пользователей, токены, URL обработчиков и ошибки API.

**Рекомендация:** обернуть вызовы в `if (IS_DEV)` или удалять их при production-сборке.

### 4. Нет явной обработки `QuotaExceededError`
**Компонент:** `index.html` · `saveSettingsToBoth`, `markDedupSuccess`  
При переполнении `localStorage` приложение может завершиться с ошибкой и прервать бизнес-логику.

**Рекомендация:** добавить `try...catch`, проверять `e.name === 'QuotaExceededError'` и очищать старые записи. Частичная обработка уже есть в `markDedupSuccess`.

---

## План действий

1. **Срочно:** исправить SSRF в Worker (блокировка внутренних IP) и убрать `'unsafe-inline'` из CSP.
2. **Ближайший спринт:** удалить `clientSecret` из фронтенда, заменить `Math.random()` на `crypto.getRandomValues` и добавить проверку секрета на эндпоинтах Worker.
3. **Фоновые задачи:** добавить `noreferrer`, сузить CSP, санитизировать BB-код и отключить `console.log` в production.

> ⚠️ **Рекомендация:** хранить код Cloudflare Worker в отдельном приватном репозитории с собственными CI/CD и аудитом: Worker содержит критичные секреты (`GEMINI_API_KEY`) и является точкой входа для внешних запросов.
```

## .audit/05_performance.md

**Размер:** 12079 байт · **Строк:** 111 · **SHA-256:** `9c32bbc6df1e65715f7783214be060316d402b850e3071111f3a3e997947de19`

```md
<!-- Отчёт об узких местах производительности и надёжности приложения -->

# Аудит производительности и надёжности

| | |
|---|---|
| **Репозиторий** | `mxrfo/zakupki-app` @ `7a52074` |
| **Дата** | 02.12.2026 |
| **Объект аудита** | Монолитный `index.html` (~11 275 строк), Cloudflare Worker |

## 🔴 Высокий приоритет

### 1. Загрузка всех данных без ограничения

**Где:** `index.html` — `loadAllData`, модуль `sync.js`  
**Проблема:** функция рекурсивно вызывает `crm.item.list` с параметром `start`, пока `next > 0`, запрашивая `['*', 'UF_*']`. При 1 000+ закупках это создаёт 20+ последовательных сетевых запросов, блокирует UI и повышает риск ответа `503 Too Many Requests` от Битрикс24.  
**Рекомендация:** внедрить пагинацию на уровне UI — подгрузку при прокрутке или кнопку «Показать ещё» с лимитом 50–100 элементов. В `select` оставить только реально используемые поля, убрав `'*'`.

### 2. Блокирующая отрисовка таблицы через `innerHTML`

**Где:** `index.html` — `renderTable`, модуль `render.js`  
**Проблема:** внутри `forEach` формируется большая строка (`html += ...`), которая затем присваивается через `container.innerHTML = html`. На больших массивах `filtered` это увеличивает пиковое потребление памяти и блокирует главный поток на сотни миллисекунд, вызывая зависания интерфейса.  
**Рекомендация:** использовать `DocumentFragment` и `document.createElement` (как в `renderGrid`) либо виртуализацию для таблиц с более чем 100 строками.

### 3. Нет таймаутов у вызовов BX24 REST

**Где:** `index.html` — вызовы `BX24.callMethod` и `BX24.callBatch`  
**Проблема:** SDK Битрикс24 не задаёт встроенные таймауты. При нестабильной сети или медленном ответе запросы, например `loadAllData` или `crm.item.update`, могут зависнуть, оставив UI в состоянии бесконечной загрузки (`loadAllDataInProgress = true`).  
**Рекомендация:** обернуть критичные вызовы `BX24.callMethod` в Promise с `AbortController` или собственным `setTimeout`. По истечении 15–30 секунд отклонять Promise и сбрасывать флаги загрузки.

## 🟠 Средний приоритет

### 4. Утечки глобальных обработчиков событий

**Где:** `index.html` — `sync.js`, `setupAutoRefreshOnFocus`  
**Проблема:** обработчики `window.addEventListener('focus', ...)` и `document.addEventListener('visibilitychange', ...)` не удаляются. В долго работающей вкладке это может привести к дублированию вызовов `loadAllData` при возвращении фокуса.  
**Рекомендация:** сохранять ссылки на обработчики и удалять их через `removeEventListener` при `beforeunload` или уничтожении компонента. Также добавить debounce или флаг защиты от повторного запуска.

### 5. Монолитный бандл и отсутствие ленивой загрузки

**Где:** `index.html` (11 275 строк)  
**Проблема:** CSS, логика JavaScript (боты, ИИ, модалки, настройки) и разметка всех модалок загружаются и разбираются при первом открытии. Это увеличивает Time to Interactive (TTI), особенно внутри iframe Битрикс24.  
**Рекомендация:** вынести редко используемые модули (настройки, ИИ-парсер, модалки) в отдельные файлы и загружать их динамически (`import()`) при открытии соответствующего UI.

### 6. Риск исчерпания квоты `localStorage`

**Где:** `index.html` — `delegateHistory`, `approved_amounts`, `purchase_settings_backup`  
**Проблема:** `delegateHistory` и `approved_amounts` растут со временем и сохраняются в `localStorage` (лимит около 5 МБ). Очистка TTL есть только для ключей дедупликации (`b24_dk_ok_*`), но не для истории делегирований или кэша сумм. Переполнение может нарушить сохранение данных.  
**Рекомендация:** ограничить историю последними 500 записями или очищать записи старше 90 дней при каждом `saveSettingsToBoth`.

### 7. Синхронная обработка изображений в главном потоке

**Где:** `index.html` — `compressImageToBase64`, модуль `ai-parser.js`  
**Проблема:** сжатие через `canvas.toDataURL` в цикле `while` (подбор качества и размера до <16 КБ) выполняется синхронно. Обработка скриншотов высокого разрешения может блокировать UI на 200–500 мс.  
**Рекомендация:** перенести сжатие в Web Worker или использовать `createImageBitmap` с асинхронным изменением размера.

### 8. Нет Circuit Breaker для Cloudflare Worker

**Где:** `index.html` — `fetchParsedProduct`, `sendToAi`; `worker.js`  
**Проблема:** при ошибках `503`/`429` от Gemini API или сбоях воркера приложение продолжает отправлять запросы, тратя квоты и ухудшая UX. После нескольких неудачных попыток запросы временно не блокируются.  
**Рекомендация:** в `link-parser.js` отслеживать ошибки за заданный период. После достижения порога блокировать запросы примерно на 60 секунд и показывать сообщение: «Сервис временно недоступен, попробуйте через минуту».

## 🟡 Низкий приоритет

### 9. Неоптимальный поиск в больших массивах

**Где:** `index.html` — `buildItemSuggestions`, модуль `suggestions.js`  
**Проблема:** при каждом вводе символа (`onDetNameInput`) фильтруется массив исторических позиций. Даже с кэшированием (`_itemSuggestions`) операции `filter` и `map` на тысячах элементов могут вызывать микро-задержки.  
**Рекомендация:** добавить debounce на 300 мс (он уже частично используется в `onSearchChange`) и ограничить выдачу топ-10 результатами.

### 10. Избыточные обращения к `localStorage`

**Где:** `index.html` — различные модули  
**Проблема:** некоторые функции, например `getOrCreateBotToken` и `checkDedup`, многократно читают данные из `localStorage`.  
**Рекомендация:** кэшировать часто используемые значения (токены, настройки) в памяти при `init()` и обновлять их при явном изменении.

### 11. Нет индексов для частых фильтров CRM

**Где:** `00_scope_and_map.md` и логика фильтрации  
**Проблема:** приложение часто фильтрует закупки по `createdBy`, `stageId` и `actualFields.dept`. Если соответствующие поля смарт-процесса Битрикс24 (`ufCrm...`) не индексируются, `crm.item.list` может выполнять полный просмотр таблицы и отвечать медленнее.  
**Рекомендация для администратора Битрикс24:** проверить индексацию полей «Ответственный отдел», «Менеджер» и «Стадия». Где возможно, использовать стандартные поля `ASSIGNED_BY_ID` и `STAGE_ID`.

## Сводка

| Приоритет | Количество | Ключевые темы |
|---|---:|---|
| 🔴 **Высокий** | 3 | Пагинация загрузки, отрисовка таблицы, таймауты BX24 SDK |
| 🟠 **Средний** | 5 | Обработчики событий, размер бандла, квота `localStorage`, обработка изображений, Circuit Breaker |
| 🟡 **Низкий** | 3 | Поиск suggestions, кэширование `localStorage`, индексы CRM |

## Приоритетный план исправлений

### Немедленно — высокий приоритет

1. Внедрить пагинацию в `loadAllData` (50–100 элементов за запрос, кнопка «Показать ещё»).
2. Переписать `renderTable` с использованием `DocumentFragment`, как в `renderGrid`.
3. Добавить Promise-обёртку с таймаутом 15–30 секунд для вызовов `BX24.callMethod`.

### В течение спринта — средний приоритет

1. Удалять обработчики `focus` и `visibilitychange` через `removeEventListener` либо защитить вызовы debounce.
2. Реализовать ротацию или очистку старых записей в `delegateHistory` и `approved_amounts`.
3. Добавить Circuit Breaker для запросов к `/parse` и `/ai` с блокировкой на 60 секунд.

### Фоновые оптимизации — низкий приоритет

1. Разделить `index.html` на модули с динамическим импортом (`<script type="module">` и `import()`).
2. Добавить debounce для всех полей ввода с автодополнением.
3. Проверить индексы смарт-процесса непосредственно в интерфейсе Битрикс24.

> ⚠️ **Примечание.** Монолитная архитектура `index.html` типична для локальных приложений Битрикс24, где важна простота установки. Радикальный переход на Webpack/Vite может быть нецелесообразен. В первую очередь стоит оптимизировать выполнение JavaScript (пагинация, DOM-фрагменты, таймауты), а не менять структуру сборки.
```

## .audit/06_full_project_review.md

**Размер:** 7182 байт · **Строк:** 53 · **SHA-256:** `45b8df015b49a1b2816a705e56bb05d3e5a7460596bcaf5f363ec5d6c5abd812`

```md
# Полный технический аудит проекта

> Дата: 02.12.2026
> Проверена рабочая копия после очистки и унификации форматирования.
> Резервные копии исключены; сборка проверена отдельно.

## Результат

Сборка создаёт читаемый `dist/index.html`: в нём остаются форматированные CSS/JavaScript и короткие указатели на исходные JS-модули. Порядок модулей берётся из `src/index.html`, поэтому отдельный список порядка в сборщике больше не расходится с HTML. CSS-импорты, отсутствующий исходный файл, повторные script-теги и отсутствие маркера `APP_BUILD_ID` теперь приводят к явной ошибке сборки.

Активные исходники, скрипты, примеры и конфигурация форматируются Prettier. В README зафиксировано единое правило для новых комментариев: краткие пояснения — обычными комментариями, документационные блоки — для контрактов и публичных точек входа. Содержимое существующих комментариев массово не переписывалось. Исторические отчёты, резервные копии и сгенерированный контекст намеренно не переформатируются.

## Проверки

| Проверка | Результат |
|---|---|
| `npm run format:check` | Успешно |
| `npm run lint` | Успешно |
| `npm run build` | Успешно; сформированы `dist/index.html` и ZIP |
| Проверка JS-бандла через `vm.Script` | Успешно; синтаксис собранного кода корректен |
| Проверка инлайнинга | 40 локальных JS-модулей, один inline-бандл; локальных script-ссылок и CSS `@import` в результате нет |
| `npm audit` | Успешно; уязвимостей не найдено |
| `npm run audit:css` | Не проходит: сообщает о находках ниже |

## Оставшиеся замечания

### Средний приоритет: CSS-аудит находит несовпадения с эталоном

Последний запуск `npm run audit:css` сообщает о 17 потерянных и 7 переименованных селекторах, 4 запрещённых паттернах с `!important`, двух переменных без определения и 24 классах без прямого CSS-покрытия. Среди потерянных селекторов — правила состояния перетаскивания карточки, отдельных ячеек таблицы и старой панели логов.

Часть изменений может быть намеренной заменой компонентов; отчёт сравнивает текущий CSS с устаревшей монолитной таблицей. Перед удалением или восстановлением правил следует сопоставить каждый селектор с актуальной разметкой и поведением приложения. Имена переменных, отмеченных аудитом: `--steps-count` и `--logo-url`; проверить также динамическую установку этих свойств из JavaScript.

### Средний приоритет: нет автоматизированных поведенческих тестов

В проекте отсутствуют тестовый раннер, тесты и команда `npm test`. Сборка и статические проверки не проверяют сценарии работы с CRM, ролями, кэшированием и финансовыми данными в браузере портала.

### Низкий приоритет: дублирующиеся CSS-правила и неиспользуемые токены

CSS-аудит находит 36 повторов селекторов внутри файлов, 23 пересечения между файлами и 32 неиспользуемых токена. Не все повторы являются ошибками — часть представляет собой адаптивные или тематические переопределения; чистить их следует только после проверки каскада.

### Требует уточнения интеграции: API кэша метаданных

`src/js/api/cache.js` сохранён и включён в сборку. В активном коде не обнаружены вызовы `applyCache()` и `saveToCache()`, тогда как `src/js/core/init.js` содержит отдельное сохранение кэша. Модуль не удалялся; перед рефакторингом нужно подтвердить ожидаемые точки вызова и источник актуального кэша.

## Изменения по итогам аудита

- Добавлены единые правила Prettier и команды `format`, `format:check`; проверка форматирования включена в `npm run check`.
- ESLint получил объявления для существующих межфайловых глобалов; `npm run lint` теперь проходит.
- Сборщик сохраняет читаемую структуру, удаляет повторяющиеся декоративные разделители, извлекает порядок модулей из HTML и сообщает об ошибках вместо неполной успешной сборки.
- Команда очистки `dist` переведена на Node.js API для работы в Windows.
- Исправлена критическая уязвимость транзитивной dev-зависимости `cross-spawn`; повторный `npm audit` не находит уязвимостей.

Предыдущие документы в `.audit/` содержат более ранние выводы по архитектуре, производительности, безопасности и целостности данных. Их замечания не следует считать повторно подтверждёнными этим запуском без отдельной проверки текущего кода и внешней конфигурации портала/Worker.
```

## .gitignore

**Размер:** 158 байт · **Строк:** 10 · **SHA-256:** `560a74461fe4d4a62c186b6b721d017180576f03510c6fb4cdb0e3878c1d3137`

```
node_modules/
dist/
/backup/*
!/backup/styles.css
backup_before_refactor/
used-classes.txt
*.log
.DS_Store
/docs/context-chunks/
/css-audit-report.md
```

## .prettierignore

**Размер:** 140 байт · **Строк:** 9 · **SHA-256:** `40b685d04e24bb0c1c1214504c59dd84187fb677518d0df850bcc2d35c8ab702`

```
node_modules/
.git/
.audit/
backup/
backup_before_refactor/
dist/
docs/PROJECT_CONTEXT.md
docs/context-chunks/
css-audit-report.md
```

## .prettierrc.json

**Размер:** 287 байт · **Строк:** 18 · **SHA-256:** `da2ccee885550dce0ae09209df4b92556722213cb9ff30ca58fd4a51e36e3690`

```json
{
  "printWidth": 100,
  "tabWidth": 2,
  "useTabs": false,
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "bracketSpacing": true,
  "endOfLine": "lf",
  "overrides": [
    {
      "files": "*.css",
      "options": {
        "singleQuote": false
      }
    }
  ]
}
```

## .stylelintrc.json

**Размер:** 1731 байт · **Строк:** 47 · **SHA-256:** `efb47b00ba608871ad4f2916a19071255a82c9ee9f619f3abf2c4f1802dcf006`

```json
{
  "rules": {
    "no-duplicate-selectors": null,
    "declaration-block-no-duplicate-properties": true,
    "color-no-invalid-hex": true,
    "unit-no-unknown": true,
    "property-no-unknown": true,
    "selector-pseudo-class-no-unknown": true,
    "selector-pseudo-element-no-unknown": true,
    "at-rule-no-unknown": true,
    "comment-no-empty": true,
    "no-descending-specificity": null,
    "no-invalid-position-at-import-rule": true,
    "no-empty-source": true,
    "no-duplicate-at-import-rules": true,
    "declaration-no-important": [true, { "severity": "warning" }],
    "selector-max-id": 0,
    "max-nesting-depth": 3,
    "selector-max-compound-selectors": 4,
    "selector-max-type": 3,
    "selector-max-specificity": "0,4,0",
    "declaration-block-single-line-max-declarations": null,
    "alpha-value-notation": null,
    "media-feature-range-notation": null,
    "keyframes-name-pattern": null,
    "color-function-notation": null,
    "color-hex-length": null,
    "value-keyword-case": null,
    "custom-property-empty-line-before": null,
    "import-notation": null,
    "declaration-block-no-redundant-longhand-properties": null,
    "property-no-vendor-prefix": null,
    "value-no-vendor-prefix": null,
    "selector-no-vendor-prefix": null,
    "media-feature-name-no-vendor-prefix": null,
    "at-rule-no-vendor-prefix": null,
    "at-rule-empty-line-before": null,
    "comment-empty-line-before": null,
    "rule-empty-line-before": null,
    "declaration-empty-line-before": null,
    "shorthand-property-no-redundant-values": null,
    "function-calc-no-unspaced-operator": null,
    "function-url-quotes": null,
    "selector-attribute-quotes": null,
    "font-family-name-quotes": null
  }
}
```

## backup/styles.css

**Размер:** 61815 байт · **Строк:** 1077 · **SHA-256:** `85de1d680c220427c8ab84ca7d8b2a25e20e4326969c064e12b3275b8302ba1c`

```css
/* ============================================================
   ПЕРЕМЕННЫЕ И СБРОС
   ============================================================ */
:root {
  --bg-body: #eef0f4;
  --bg-card: #ffffff;
  --text-main: #1f2937;
  --text-muted: #64748b;
  --border-color: #111111;
  --brand-blue: #122C6C;
  --brand-blue-hover: #0A1F4D;
  --danger: #ef4444;
  --success: #10b981;
  --warning: #f59e0b;
  --font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
  --ink: #111111;
  --shadow-sm: 2px 2px 0 var(--ink);
  --shadow-md: 4px 4px 0 var(--ink);
  --shadow-lg: 6px 6px 0 var(--ink);
  --radius: 6px;
  --radius-sm: 4px;
  --ease: steps(2, jump-none);
}

* { box-sizing: border-box; }

body {
  font-family: var(--font-family);
  background-color: var(--bg-body);
  background-image: radial-gradient(rgba(17,17,17,0.07) 1px, transparent 1.6px);
  background-size: 18px 18px;
  color: var(--text-main);
  margin: 0; padding: 0; font-size: 14px;
  height: 100vh; overflow: hidden;
}

/* ============================================================
   ОБЩИЙ МАКЕТ: сайдбар + основная область
   ============================================================ */
.app-layout { display: flex; height: 100vh; width: 100vw; overflow: hidden; }

.sidebar {
  width: 260px; background: var(--bg-card);
  border-right: 3px solid var(--ink);
  display: flex; flex-direction: column; flex-shrink: 0;
  box-shadow: 4px 0 0 rgba(17,17,17,0.06); z-index: 101;
}

.brand-text {
  font-size: 18px; font-weight: 900; color: #fff;
  background: var(--brand-blue);
  text-transform: uppercase; letter-spacing: 1.5px; text-decoration: none;
  padding: 18px 24px; display: block; border-bottom: 3px solid var(--ink);
}

.nav-tabs { display: flex; flex-direction: column; gap: 8px; padding: 16px 12px; }

.tab-btn {
  display: flex; align-items: center; gap: 10px; background: #fff; border: 2px solid var(--ink);
  padding: 12px 16px; font-size: 14px; font-weight: 700; color: var(--text-main);
  cursor: pointer; border-radius: var(--radius-sm); box-shadow: var(--shadow-sm);
  transition: transform .08s linear, box-shadow .08s linear, background .12s linear;
  text-align: left; white-space: nowrap;
}
.tab-btn:hover { background: #fff; transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.tab-btn.active { color: #fff; background: var(--brand-blue); box-shadow: var(--shadow-md); transform: translate(-2px,-2px); }
.tab-btn svg { width: 18px; height: 18px; flex-shrink: 0; }

.main-wrapper { flex: 1; display: flex; flex-direction: column; overflow: hidden; }

.topbar {
  background: var(--bg-card); border-bottom: 3px solid var(--ink);
  padding: 0 24px; display: flex; align-items: center; justify-content: space-between;
  height: 64px; flex-shrink: 0; box-shadow: 0 4px 0 rgba(17,17,17,0.06); z-index: 100;
}

.search-bar { width: 300px; position: relative; }
.search-bar input {
  width: 100%; padding: 8px 12px 8px 36px; border: 2px solid var(--ink);
  border-radius: var(--radius-sm); font-size: 13px; font-weight: 600; outline: none; background: #fff;
  box-shadow: var(--shadow-sm);
  transition: box-shadow .08s linear, transform .08s linear;
}
.search-bar input:focus { box-shadow: 3px 3px 0 var(--brand-blue); transform: translate(-1px,-1px); }
.search-bar svg { position: absolute; left: 12px; top: 9px; color: var(--text-main); }

.user-info { display: flex; align-items: center; gap: 12px; font-size: 13px; color: var(--text-main); font-weight: 600; }
.user-info b { color: var(--brand-blue); }

.role-viewer {
  padding: 6px 12px; border: 2px solid var(--ink); border-radius: var(--radius-sm); background: #e6f0fa;
  font-weight: 800; color: var(--brand-blue); outline: none; cursor: pointer; box-shadow: var(--shadow-sm);
}

.test-mode-wrapper {
  display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800;
  color: var(--brand-blue); background: #e6f0fa; padding: 6px 12px; border-radius: var(--radius-sm);
  border: 2px solid var(--ink); box-shadow: var(--shadow-sm);
}
.test-mode-wrapper input { width: 16px; height: 16px; cursor: pointer; accent-color: var(--brand-blue); }

.main-content { flex: 1; overflow-y: auto; padding: 24px; position: relative; }

/* ============================================================
   КНОПКИ (общие стили)
   ============================================================ */
.btn {
  padding: 8px 16px; border: 2px solid var(--ink); border-radius: var(--radius-sm);
  font-size: 13px; font-weight: 800; cursor: pointer; background: #fff; color: var(--text-main);
  box-shadow: var(--shadow-sm);
  transition: transform .08s linear, box-shadow .08s linear, background .12s linear;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-family: var(--font-family);
}
.btn:hover { background: #f8fafc; transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.btn:active { transform: translate(2px,2px); box-shadow: 0 0 0 var(--ink); }
.btn:focus-visible { outline: none; box-shadow: 3px 3px 0 var(--brand-blue); }
.btn-primary { background: var(--brand-blue); border-color: var(--ink); color: #fff; }
.btn-primary:hover { background: var(--brand-blue-hover); }
.btn-success { background: var(--success); border-color: var(--ink); color: #fff; }
.btn-danger { background: var(--danger); border-color: var(--ink); color: #fff; }
.btn-sm { padding: 6px 12px; font-size: 12px; }
.btn-icon { padding: 8px; border-radius: 50%; width: 36px; height: 36px; }

.btn-approval-submit { background: var(--brand-blue); border-color: var(--ink); color: #fff; }
.btn-approval-submit:hover { background: var(--brand-blue-hover); }

/* ============================================================
   ПЛАВАЮЩАЯ КНОПКА (FAB)
   ============================================================ */
.fab-btn {
  position: fixed; bottom: 30px; right: 30px; width: 60px; height: 60px;
  background-color: var(--brand-blue); color: white; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 4px 4px 0 var(--ink); cursor: pointer; z-index: 9999;
  pointer-events: auto !important;
  transition: transform .08s linear, background-color .12s linear, box-shadow .08s linear;
  border: 3px solid var(--ink);
}
.fab-btn:hover { transform: translate(-2px,-2px); background-color: var(--brand-blue-hover); box-shadow: 6px 6px 0 var(--ink); }
.fab-btn:active { transform: translate(2px,2px); box-shadow: 0 0 0 var(--ink); }
.fab-btn svg { width: 30px; height: 30px; }

/* ============================================================
   ИКОНКИ ДЕЙСТВИЙ (в карточках и таблице)
   ============================================================ */
.action-icon-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 36px; height: 36px; border-radius: var(--radius-sm); border: 2px solid var(--ink); cursor: pointer;
  transition: transform .08s linear, box-shadow .08s linear, background .12s linear;
  margin: 0 2px; background: #fff; color: var(--text-main); box-shadow: var(--shadow-sm);
}
.action-icon-btn:hover { transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.action-icon-btn:active { transform: translate(1px,1px); box-shadow: 0 0 0 var(--ink); }
.action-icon-btn.approve { background: #bbf7d0; color: #14532d; }
.action-icon-btn.reject { background: #fecaca; color: #7f1d1d; }
.action-icon-btn.primary { background: #c7d2fe; color: #1e1b4b; }
.action-icon-btn.dark { background: var(--ink); color: #fff; }
.action-icon-btn.delete { background: #fff; color: #64748b; }
.action-icon-btn.delete:hover { color: #7f1d1d; background: #fecaca; }

/* ============================================================
   ПАНЕЛЬ УПРАВЛЕНИЯ (сортировка, переключатель вида)
   ============================================================ */
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 10px; }
.toolbar-left { display: flex; align-items: center; gap: 16px; }

.sort-select {
  padding: 8px 12px; border: 2px solid var(--ink); border-radius: var(--radius-sm);
  font-size: 13px; font-weight: 700; background: #fff; outline: none; cursor: pointer; box-shadow: var(--shadow-sm);
}
.sort-select:focus { box-shadow: 3px 3px 0 var(--brand-blue); }

.view-toggle { display: flex; background: #fff; border: 2px solid var(--ink); border-radius: var(--radius-sm); overflow: hidden; box-shadow: var(--shadow-sm); }
.view-btn {
  background: none; border: none; padding: 8px 12px; cursor: pointer; color: var(--text-muted);
  display: flex; align-items: center; justify-content: center; transition: all .1s linear;
}
.view-btn:hover { background: #f1f5f9; }
.view-btn.active { background: var(--brand-blue); color: #fff; }
.view-btn svg { width: 18px; height: 18px; }

/* ============================================================
   КАРТОЧКИ ЗАКУПОК (сетка)
   ============================================================ */
.notes-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 22px; padding-bottom: 80px; }

.note-card {
  background: var(--bg-card); border: 3px solid var(--ink); border-radius: var(--radius);
  padding: 20px; box-shadow: var(--shadow-md); display: flex; flex-direction: column; gap: 12px;
  transition: transform .1s linear, box-shadow .1s linear;
  position: relative; overflow: hidden; cursor: grab; user-select: none; contain: layout paint;
  animation: cardIn .25s linear both;
}
@keyframes cardIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.note-card:hover { transform: translate(-3px,-3px); box-shadow: 7px 7px 0 var(--ink); }
.note-card:active { cursor: grabbing; }
.note-card.dragging { opacity: 0.5; transform: scale(0.98); }
.note-card.drag-over { border: 3px dashed var(--brand-blue); }
.note-card::before {
  content: ''; position: absolute; top: 0; left: 0; bottom: 0; width: 8px;
  background: var(--border-color); border-right: 2px solid var(--ink);
}
.note-card[data-stage-color]::before { background: var(--stage-color); }

.note-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; pointer-events: none; }
.note-title { font-weight: 800; font-size: 15px; color: var(--brand-blue); margin: 0; line-height: 1.3; word-break: break-word; }

.note-badge {
  display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800;
  padding: 6px 10px; border-radius: var(--radius-sm); color: #fff; text-align: center; white-space: normal;
  word-break: break-word; min-width: 80px; line-height: 1.2; box-shadow: var(--shadow-sm); flex-shrink: 0;
  border: 2px solid var(--ink);
}
.note-badge.postponed { background: #fde68a !important; color: #78350f !important; }

.note-desc { background: #f1f5f9; padding: 10px; border-radius: var(--radius-sm); font-weight: 700; font-size: 14px; border-left: 4px solid var(--ink); pointer-events: none; }

.note-info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 13px; pointer-events: none; }
.note-info-item { display: flex; flex-direction: column; }
.note-info-label { color: var(--text-muted); font-size: 11px; text-transform: uppercase; font-weight: 800; margin-bottom: 4px; }
.note-info-value { font-weight: 700; color: var(--text-main); }
.note-info-value.amount-highlight { font-size: 16px; font-weight: 900; color: var(--brand-blue); }

.note-comment-box { background: #fef3c7; border: 2px solid var(--ink); padding: 10px; border-radius: var(--radius-sm); font-size: 13px; color: #78350f; margin-top: 4px; pointer-events: none; }
.note-warning-box { background: #fee2e2; border: 2px solid var(--ink); padding: 10px; border-radius: var(--radius-sm); font-size: 13px; color: #7f1d1d; margin-top: 4px; font-weight: 700; pointer-events: none; }

.note-footer { margin-top: auto; padding-top: 12px; border-top: 2px solid var(--ink); display: flex; flex-direction: column; gap: 10px; }
.note-actions { display: flex; gap: 8px; justify-content: center; width: 100%; flex-wrap: wrap; }
.note-admin-actions { display: flex; gap: 6px; justify-content: center; border-top: 2px dashed var(--ink); padding-top: 10px; width: 100%; }

/* ============================================================
   ТАБЛИЧНЫЙ ВИД
   ============================================================ */
.table-view { width: 100%; overflow-x: auto; background: #fff; border-radius: var(--radius); border: 3px solid var(--ink); box-shadow: var(--shadow-md); margin-bottom: 80px; }
.data-table { width: 100%; border-collapse: collapse; min-width: 1200px; }
.data-table th, .data-table td { padding: 12px 10px; text-align: left; border-bottom: 2px solid var(--ink); vertical-align: middle; }
.data-table th { background: #e6f0fa; font-size: 12px; color: var(--brand-blue); text-transform: uppercase; font-weight: 900; white-space: nowrap; }
.data-table td { font-size: 13px; }
.data-table tbody tr { transition: background .1s linear; }
.data-table tr:hover { background: #f1f5f9; }
.data-table td:nth-child(1) { white-space: normal; min-width: 200px; max-width: 250px; }
.data-table td:nth-child(3) { white-space: normal; min-width: 140px; }
.data-table td:nth-child(7) { white-space: normal; min-width: 120px; }

.actions-cell { text-align: center !important; white-space: nowrap; min-width: 150px; }
.data-table .btn-group { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; align-items: center; }
.data-table .btn, .data-table .action-icon-btn { transform: none !important; margin: 2px; }
.data-table .btn:hover { background-color: var(--brand-blue-hover); color: #fff; }
.data-table .action-icon-btn { background-color: #fff !important; }
.data-table .action-icon-btn:hover { box-shadow: 3px 3px 0 var(--ink); }

.comment-icon { display: inline-flex; align-items: center; justify-content: center; color: var(--brand-blue); cursor: help; margin-left: 8px; vertical-align: middle; }
.comment-icon svg { width: 16px; height: 16px; }

/* ============================================================
   МОДАЛКИ (общие стили)
   ============================================================ */
.modal-overlay {
  position: fixed; inset: 0; background: rgba(17, 17, 17, 0.55);
  display: none; justify-content: center; align-items: center; z-index: 1000;
  padding: 16px; animation: overlayIn .15s linear;
}
@keyframes overlayIn { from { opacity: 0; } to { opacity: 1; } }

.modal {
  background: #fff; border: 3px solid var(--ink); border-radius: var(--radius); width: 100%; max-width: 920px;
  box-shadow: 10px 10px 0 var(--ink); max-height: 90vh;
  display: flex; flex-direction: column; animation: modalIn .2s linear; overflow: hidden;
}
@keyframes modalIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }

.modal-header { padding: 16px 24px; border-bottom: 3px solid var(--ink); display: flex; justify-content: space-between; align-items: center; gap: 16px; background: #f8fafc; }
.modal-header h2 { margin: 0; font-size: 18px; font-weight: 900; color: var(--brand-blue); }
.modal-header-title { display: flex; align-items: center; gap: 14px; min-width: 0; }

.modal-header-sum {
  font-size: 15px; font-weight: 900; color: #fff; white-space: nowrap;
  background: var(--brand-blue); border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 4px 12px;
  box-shadow: var(--shadow-sm);
}
.modal-header-sum.hidden { display: none; }

.modal-body { padding: 24px; overflow-y: auto; overflow-x: hidden; }
.modal-footer { padding: 16px 24px; border-top: 3px solid var(--ink); display: flex; justify-content: flex-end; gap: 12px; background: #f8fafc; }

.modal-summary { background: #e6f0fa; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 16px; margin-bottom: 20px; box-shadow: var(--shadow-sm); }
.modal-summary-title { font-size: 16px; font-weight: 900; color: var(--brand-blue); margin-bottom: 4px; }
.modal-summary-desc { font-size: 14px; color: var(--text-main); font-weight: 700; }

/* ============================================================
   АККОРДЕОНЫ (админ-секции)
   ============================================================ */
.admin-section { border: 2px solid var(--ink); border-radius: var(--radius-sm); margin-bottom: 16px; overflow: hidden; background: #fff; box-shadow: var(--shadow-sm); }
.admin-section summary { padding: 12px 16px; background: #f1f5f9; font-weight: 800; color: var(--text-main); cursor: pointer; list-style: none; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
.admin-section summary::-webkit-details-marker { display: none; }
.admin-section summary::after { content: '▼'; font-size: 10px; transition: transform .15s linear; color: var(--ink); }
.admin-section[open] summary::after { transform: rotate(180deg); }
.admin-section[open] summary { border-bottom: 2px solid var(--ink); }
.section-content { padding: 16px; }

/* ============================================================
   ВКЛАДКИ АДМИНКИ
   ============================================================ */
.admin-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; border-bottom: 2px solid var(--ink); padding-bottom: 12px; position: sticky; top: 0; background: #fff; z-index: 2; }
.admin-tab { padding: 8px 14px; border: 2px solid var(--ink); border-radius: var(--radius-sm); background: #fff; font-size: 13px; font-weight: 800; color: var(--text-main); cursor: pointer; box-shadow: var(--shadow-sm); transition: transform .08s linear, box-shadow .08s linear; }
.admin-tab:hover { transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.admin-tab.active { color: #fff; background: var(--brand-blue); box-shadow: var(--shadow-md); transform: translate(-2px,-2px); }
.admin-panel { display: none; animation: panelIn .18s linear; }
.admin-panel.active { display: block; }
@keyframes panelIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

/* ============================================================
   СТАТУС ЧАТ-БОТА
   ============================================================ */
.bot-status-box { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
.bot-stat { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 8px 12px; background: #fff; border: 2px solid var(--ink); border-radius: var(--radius-sm); font-size: 13px; box-shadow: var(--shadow-sm); }
.bot-stat-label { color: var(--text-muted); font-weight: 800; white-space: nowrap; }
.bot-stat-value { font-weight: 800; color: var(--text-main); text-align: right; word-break: break-all; }

/* ============================================================
   СТАТУС ПОЛЕЙ CRM
   ============================================================ */
.field-status-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 6px 10px; border-bottom: 2px solid var(--ink); font-size: 13px; }
.field-status-row:last-child { border-bottom: none; }
.fs-name { color: var(--text-main); font-weight: 600; }
.fs-name code { font-size: 11px; color: var(--text-muted); background: #f1f5f9; border: 1px solid var(--ink); padding: 1px 5px; border-radius: var(--radius-sm); margin-left: 6px; }
.fs-badge { font-weight: 900; font-size: 14px; min-width: 20px; text-align: center; }
.fs-badge.ok { color: var(--success); }
.fs-badge.bad { color: var(--danger); }

/* ============================================================
   СВЯЗИ СПИСКОВ
   ============================================================ */
.dep-block { border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 12px; margin-bottom: 12px; background: #fff; box-shadow: var(--shadow-sm); }
.dep-title { font-weight: 900; color: var(--brand-blue); margin-bottom: 8px; font-size: 13px; }
.dep-list { display: flex; flex-wrap: wrap; gap: 10px; }
.dep-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; background: #fff; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 4px 10px; cursor: pointer; box-shadow: var(--shadow-sm); transition: transform .08s linear, box-shadow .08s linear; }
.dep-chip:hover { transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); background: #e6f0fa; }

/* ============================================================
   НЕДОСТУПНЫЕ СОТРУДНИКИ
   ============================================================ */
.user-row { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 5px 0; border-bottom: 2px solid var(--ink); cursor: pointer; }
.user-row:last-child { border-bottom: none; }
.ur-name { font-weight: 700; color: var(--text-main); }
.ur-dept { color: var(--text-muted); font-size: 11px; margin-left: auto; }

/* ============================================================
   МАППИНГ ПОЛЕЙ
   ============================================================ */
.map-item { margin-bottom: 12px; }
.map-item label { display: block; font-size: 13px; font-weight: 800; margin-bottom: 4px; color: var(--text-main); }
.map-item label .ok { color: var(--success); font-weight: 900; }
.map-item label .bad { color: var(--danger); font-weight: 900; }
.map-item select { width: 100%; padding: 8px; border: 2px solid var(--ink); border-radius: var(--radius-sm); font-size: 13px; font-weight: 600; background: #fff; box-shadow: var(--shadow-sm); }
.empty-note { color: var(--text-muted); font-style: italic; font-size: 13px; }

/* ============================================================
   ТАБЛИЦА НАСТРОЕК
   ============================================================ */
.settings-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; border: 2px solid var(--ink); }
.settings-table th { text-align: left; padding: 10px; background: #e6f0fa; border-bottom: 2px solid var(--ink); font-size: 13px; font-weight: 900; color: var(--brand-blue); }
.settings-table td { padding: 10px; border-bottom: 2px solid var(--ink); font-size: 13px; vertical-align: middle; }
.settings-table select { width: 100%; padding: 8px; border: 2px solid var(--ink); border-radius: var(--radius-sm); font-size: 13px; font-weight: 600; background: #fff; }
.auto-head-info { font-size: 11px; color: var(--text-muted); margin-top: 4px; display: block; }
.settings-table td.tc { text-align: center; }
.settings-table td .dept-name { font-weight: 700; }
.settings-table td .dept-auto { font-size: 11px; color: var(--text-muted); margin-left: 6px; }
.settings-table td .short-input { width: 100%; padding: 6px; border: 2px solid var(--ink); border-radius: var(--radius-sm); font-size: 13px; font-weight: 600; background: #fff; }

/* ============================================================
   ФОРМЫ (общие стили полей)
   ============================================================ */
.form-group { margin-bottom: 16px; }
.form-group label { display: block; font-size: 13px; font-weight: 800; margin-bottom: 6px; color: var(--text-main); }
.form-group input, .form-group select, .form-group textarea {
  width: 100%; padding: 10px 12px; border: 2px solid var(--ink); border-radius: var(--radius-sm);
  font-family: var(--font-family); font-size: 14px; font-weight: 600; outline: none;
  transition: box-shadow .08s linear, transform .08s linear;
  color: #0f172a; background-color: #fff; box-shadow: var(--shadow-sm);
}
.form-group input:focus, .form-group select:focus, .form-group textarea:focus { border-color: var(--brand-blue); box-shadow: 3px 3px 0 var(--brand-blue); transform: translate(-1px,-1px); }
.form-group input[readonly] { background-color: #f1f5f9; color: var(--text-muted); cursor: not-allowed; box-shadow: none; }
.form-group select {
  appearance: none;
  background-image: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23111111' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e");
  background-repeat: no-repeat; background-position: right 12px center; background-size: 16px; padding-right: 36px;
  cursor: pointer;
}
.form-group input[type="date"] { position: relative; cursor: text; }
.form-group input[type="date"]::-webkit-calendar-picker-indicator { background: transparent; bottom: 0; color: transparent; cursor: pointer; height: auto; left: 0; position: absolute; right: 0; top: 0; width: auto; }
.form-group input[type="date"]::after { content: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23111111' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3e%3crect x='3' y='4' width='18' height='18' rx='2' ry='2'%3e%3c/rect%3e%3cline x1='16' y1='2' x2='16' y2='6'%3e%3c/line%3e%3cline x1='8' y1='2' x2='8' y2='6'%3e%3c/line%3e%3cline x1='3' y1='10' x2='21' y2='10'%3e%3c/line%3e%3c/svg%3e"); position: absolute; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; }
.form-group input.field-error, .form-group select.field-error { border-color: var(--danger); box-shadow: 3px 3px 0 var(--danger); }

/* ============================================================
   ЗАГРУЗКА ФАЙЛА
   ============================================================ */
.file-upload-wrapper { margin-bottom: 16px; }
.file-upload-label { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; border: 3px dashed var(--ink); border-radius: var(--radius-sm); background: #f8fafc; cursor: pointer; transition: all .1s linear; color: var(--text-muted); text-align: center; font-weight: 600; }
.file-upload-label:hover { border-color: var(--brand-blue); color: var(--brand-blue); background: #e6f0fa; box-shadow: var(--shadow-sm); }
.file-upload-label svg { margin-bottom: 8px; }
.file-name-display { font-weight: 800; color: #0f172a; }

/* ============================================================
   ТАБЛИЦА ДЕТАЛИЗАЦИИ (модалка данных)
   ============================================================ */
.detail-table-wrapper { overflow-x: auto; margin-bottom: 12px; border: 2px solid var(--ink); border-radius: var(--radius-sm); background: #fff; box-shadow: var(--shadow-sm); }
.detail-table { width: 100%; border-collapse: collapse; min-width: 800px; table-layout: fixed; }
.detail-table th, .detail-table td { padding: 8px; border-bottom: 2px solid var(--ink); border-right: 2px solid var(--ink); }
.detail-table th:last-child, .detail-table td:last-child { border-right: none; }
.detail-table th { background: #e6f0fa; font-size: 12px; color: var(--brand-blue); text-align: left; position: relative; font-weight: 900; }
.detail-table th .resize-handle { position: absolute; right: 0; top: 0; bottom: 0; width: 6px; cursor: col-resize; background: transparent; z-index: 2; transition: background .1s linear; }
.detail-table th .resize-handle:hover, .detail-table th .resize-handle.active { background: var(--brand-blue); }
.detail-table td input { border: 2px solid var(--ink); padding: 6px; font-size: 13px; font-weight: 600; width: 100%; border-radius: var(--radius-sm); transition: box-shadow .08s linear; background: #fff; }
.detail-table td input:focus { border-color: var(--brand-blue); box-shadow: 2px 2px 0 var(--brand-blue); }
.detail-table td input[readonly] { background-color: #f1f5f9; color: var(--text-muted); cursor: not-allowed; }
.detail-table td { font-size: 13px; }
.btn-remove-row { color: var(--danger); background: #fff; border: 2px solid var(--ink); cursor: pointer; font-size: 16px; font-weight: 900; padding: 0 8px; border-radius: var(--radius-sm); box-shadow: var(--shadow-sm); }
.btn-remove-row:hover { background: #fee2e2; }

/* ============================================================
   БЛОКИ ПРОСМОТРА
   ============================================================ */
.view-meta-block { background: #f8fafc; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 16px; margin-bottom: 20px; display: flex; flex-direction: column; gap: 12px; box-shadow: var(--shadow-sm); }
.view-dates-row { display: flex; gap: 24px; }
.view-date-item { flex: 1; }
.view-date-label { font-size: 11px; color: var(--text-muted); text-transform: uppercase; margin-bottom: 4px; font-weight: 900; }
.view-date-value { font-weight: 800; font-size: 14px; color: #1e293b; }
.view-meta-cards { display: flex; flex-wrap: wrap; gap: 12px; background: #fff; padding: 12px; border-radius: var(--radius-sm); border: 2px solid var(--ink); box-shadow: var(--shadow-sm); }
.view-meta-card { flex: 1; min-width: 140px; }
.view-meta-card-label { font-size: 11px; color: var(--text-muted); text-transform: uppercase; font-weight: 900; margin-bottom: 4px; }
.view-meta-card-value { font-weight: 800; color: #0f172a; font-size: 14px; }
.view-content-block { border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 16px; background: #fff; box-shadow: var(--shadow-sm); }
.view-short-desc-label { font-size: 12px; color: var(--text-muted); margin-bottom: 6px; font-weight: 800; text-transform: uppercase; }
.view-short-desc-value { font-weight: 800; font-size: 15px; color: #0f172a; margin-bottom: 16px; }
.view-details-divider { border-top: 2px dashed var(--ink); margin: 16px 0; padding-top: 16px; }
.view-details-label { font-size: 12px; color: var(--text-muted); margin-bottom: 8px; font-weight: 800; text-transform: uppercase; }
.file-attachment { display: inline-flex; align-items: center; gap: 8px; background: #e6f0fa; border: 2px solid var(--ink); padding: 8px 16px; border-radius: var(--radius-sm); text-decoration: none; color: var(--brand-blue); font-weight: 800; box-shadow: var(--shadow-sm); transition: all .1s linear; }
.file-attachment:hover { transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }

/* ============================================================
   ЗАГРУЗКА И ОШИБКИ
   ============================================================ */
.loading { text-align: center; padding: 40px; font-size: 16px; color: var(--text-muted); font-weight: 800; }
.error-box { background: #fee2e2; border: 3px solid var(--ink); color: #7f1d1d; padding: 20px; border-radius: var(--radius-sm); margin: 20px auto; max-width: 800px; font-size: 14px; font-weight: 700; box-shadow: var(--shadow-md); }

/* ============================================================
   ТОСТЫ И ЛОГИ
   ============================================================ */
.toast { position: fixed; bottom: 50px; right: 24px; padding: 12px 24px; border-radius: var(--radius-sm); color: #fff; font-weight: 800; font-size: 14px; opacity: 0; transition: opacity .2s linear, transform .2s linear; z-index: 10001; transform: translateY(10px); box-shadow: 4px 4px 0 var(--ink); border: 2px solid var(--ink); }
.toast.show { opacity: 1; transform: translateY(0); }
.toast.success { background: var(--success); }
.toast.error { background: var(--danger); }
.toast.info { background: var(--brand-blue); }

.log-panel { position: fixed; bottom: 0; left: 0; right: 0; height: 300px; background: #111827; color: #e2e8f0; display: flex; flex-direction: column; z-index: 10000; transform: translateY(100%); transition: transform .2s linear; box-shadow: 0 -4px 0 var(--ink); border-top: 3px solid var(--ink); }
.log-panel.open { transform: translateY(0); }
.log-header { padding: 10px 16px; background: #000; display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 900; color: #94a3b8; text-transform: uppercase; cursor: pointer; user-select: none; }
.log-header-actions { display: flex; align-items: center; gap: 8px; }
.log-clear-btn { background: var(--danger); color: #fff; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 4px 12px; font-size: 12px; font-weight: 900; cursor: pointer; transition: background .1s linear; }
.log-clear-btn:hover { background: #b91c1c; }
.log-close-btn { background: transparent; border: none; color: #94a3b8; font-size: 18px; cursor: pointer; line-height: 1; padding: 0 4px; transition: color .1s linear; }
.log-close-btn:hover { color: #fff; }
.log-content { flex: 1; overflow-y: auto; padding: 10px 16px; font-family: monospace; font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
.log-line { border-bottom: 1px solid #334155; padding-bottom: 4px; }
.log-time { color: #64748b; margin-right: 8px; }
.log-success { color: #4ade80; }
.log-error { color: #f87171; }
.log-info { color: #60a5fa; }
.btn-logs { position: fixed; bottom: 24px; left: 284px; z-index: 10001; background: var(--brand-blue); color: #fff; border: 3px solid var(--ink); border-radius: 50%; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: var(--shadow-md); transition: transform .08s linear, background .1s linear; }
.btn-logs:hover { transform: translate(-2px,-2px); box-shadow: 6px 6px 0 var(--ink); background: var(--brand-blue-hover); }

/* ============================================================
   БЛОКИ В ФОРМАХ
   ============================================================ */
.form-section-block { background: #fff; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 16px; margin-bottom: 16px; box-shadow: var(--shadow-sm); }
.form-section-title { font-size: 14px; font-weight: 900; color: var(--brand-blue); margin: 0 0 12px 0; padding-bottom: 8px; border-bottom: 3px solid var(--ink); }

/* ============================================================
   МАСТЕР СОЗДАНИЯ ЗАПРОСА (stepper)
   ============================================================ */
.modal > form { display: flex; flex-direction: column; flex: 1; min-height: 0; }

.create-stepper { padding: 18px 32px 14px; border-bottom: 3px solid var(--ink); background: #f8fafc; flex-shrink: 0; }
.cs-steps { display: flex; position: relative; }
.cs-steps::before { content: ''; position: absolute; top: 14px; left: 16.66%; right: 16.66%; height: 3px; background: var(--ink); }
.cs-fill { position: absolute; top: 14px; left: 16.66%; width: 0; height: 3px; background: var(--brand-blue); transition: width .3s linear; }
.cs-step {
  flex: 1; display: flex; flex-direction: column; align-items: center; gap: 8px; cursor: pointer;
  position: relative; z-index: 1; background: transparent; border: none; padding: 0; outline: none;
  -webkit-tap-highlight-color: transparent;
}
.cs-step:focus, .cs-step:focus-visible, .cs-step:active { outline: none; border: none; box-shadow: none; }
.cs-num {
  width: 28px; height: 28px; border-radius: 50%; background: #fff;
  border: 2px solid var(--ink); color: var(--text-muted);
  display: flex; align-items: center; justify-content: center;
  font-size: 13px; font-weight: 900; transition: all .15s linear; box-shadow: var(--shadow-sm);
}
.cs-label { font-size: 12px; font-weight: 800; color: var(--text-muted); transition: color .1s linear; text-align: center; }
.cs-step.active .cs-num { border-color: var(--ink); background: var(--brand-blue); color: #fff; box-shadow: 3px 3px 0 var(--ink); }
.cs-step.active .cs-label { color: var(--brand-blue); }
.cs-step.done .cs-num { border-color: var(--ink); background: var(--brand-blue); color: #fff; font-size: 0; }
.cs-step.done .cs-num::after { content: '✓'; font-size: 14px; }
.cs-step.done .cs-label { color: var(--brand-blue); }

.step-panel { display: none; }
.step-panel.active { display: block; }
.step-panel.active.from-right { animation: slideInRight .22s linear; }
.step-panel.active.from-left { animation: slideInLeft .22s linear; }
@keyframes slideInRight { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }
@keyframes slideInLeft { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: none; } }

/* ШАГ 1: блоки-подложки */
.form-block { background: #f8fafc; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 16px; margin-bottom: 12px; box-shadow: var(--shadow-sm); }
.form-block .form-group { margin-bottom: 0; }
.form-block-pair { display: flex; gap: 16px; }
.form-block-pair .form-group { flex: 1; min-width: 0; }

/* ============================================================
   КАРТОЧКИ ПОЗИЦИЙ (сворачиваемые)
   ============================================================ */
.pos-empty {
  border: 3px dashed var(--ink); border-radius: var(--radius-sm); padding: 22px;
  text-align: center; color: var(--text-muted); font-size: 13px; font-weight: 600; background: #f8fafc; margin-bottom: 10px;
}
.pos-empty b { color: var(--text-main); display: block; margin-bottom: 4px; font-size: 14px; font-weight: 900; }

.pos-card { border: 2px solid var(--ink); border-radius: var(--radius-sm); margin-bottom: 12px; background: #fff; overflow: hidden; transition: box-shadow .1s linear, transform .1s linear; box-shadow: var(--shadow-sm); }
.pos-card[open] { box-shadow: var(--shadow-md); }

.pos-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; cursor: pointer; list-style: none; background: #f1f5f9; user-select: none; border-bottom: 2px solid transparent; }
.pos-card[open] .pos-head { border-bottom: 2px solid var(--ink); }
.pos-head::-webkit-details-marker { display: none; }
.pos-head:focus, .pos-head:focus-visible { outline: none; }
.pos-chev { width: 8px; height: 8px; border-right: 2px solid var(--ink); border-bottom: 2px solid var(--ink); transform: rotate(-45deg); transition: transform .15s linear; flex-shrink: 0; }
.pos-card[open] .pos-chev { transform: rotate(45deg); }
.pos-num { font-size: 12px; font-weight: 900; color: var(--brand-blue); white-space: nowrap; }
.pos-preview { flex: 1; font-size: 13px; color: var(--text-main); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pos-preview.empty { color: var(--text-muted); font-weight: 400; font-style: italic; }
.pos-total { font-size: 13px; font-weight: 900; color: var(--brand-blue); white-space: nowrap; }
.pos-del { border: 2px solid transparent; background: transparent; color: var(--text-muted); font-size: 15px; cursor: pointer; width: 26px; height: 26px; border-radius: var(--radius-sm); display: flex; align-items: center; justify-content: center; transition: all .1s linear; flex-shrink: 0; font-weight: 900; }
.pos-del:hover { background: #fee2e2; color: var(--danger); border-color: var(--ink); }
.pos-body { padding: 14px; }

/* ОСНОВНОЙ ряд: наименование + цель + цена + кол-во + кнопки действий */
.pos-main { display: grid; grid-template-columns: repeat(12, 1fr); gap: 14px; }
.pg-name { grid-column: span 3; position: relative; }
.pg-purpose { grid-column: span 3; position: relative; }
.pg-price { grid-column: span 2; position: relative; }
.pg-qty { grid-column: span 2; position: relative; }
.pg-actions { grid-column: span 2; position: relative; display: flex; align-items: center; justify-content: center; gap: 6px; }

/* Старое поле ссылки скрыто (теперь оно в модалке) */
.pg-link { display: none; }

/* ДОПОЛНИТЕЛЬНЫЙ ряд: поставщик + артикул + примечание */
.pos-extra { margin-top: 12px; border-top: 2px dashed var(--ink); padding-top: 10px; }
.pos-extra > summary {
  cursor: pointer; list-style: none; font-size: 12px; font-weight: 900; color: var(--brand-blue);
  display: flex; align-items: center; gap: 7px; user-select: none;
}
.pos-extra > summary::-webkit-details-marker { display: none; }
.pos-extra > summary::before {
  content: '+'; display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; border-radius: var(--radius-sm); background: #e6f0fa; border: 2px solid var(--ink); color: var(--brand-blue); font-weight: 900; line-height: 1; flex-shrink: 0;
}
.pos-extra[open] > summary::before { content: '−'; }
.pos-extra .pos-grid { margin-top: 12px; }

.pos-grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 14px; }
.pg-supplier { grid-column: span 4; position: relative; }
.pg-article { grid-column: span 4; position: relative; }
.pg-note { grid-column: span 4; position: relative; }

/* плавающие подписи */
.pos-main .form-group, .pos-grid .form-group { margin-bottom: 0; position: relative; padding-top: 15px; }
.pos-main .form-group > label, .pos-grid .form-group > label { position: absolute; top: 0; left: 0; margin: 0; font-size: 11px; font-weight: 900; color: var(--text-muted); text-transform: uppercase; }
.pos-main .form-group input, .pos-grid .form-group input { padding: 9px 11px; font-size: 13px; }

/* поле с единицей измерения */
.unit-input { position: relative; }
.unit-input input { padding-right: 32px; }
.unit-input .unit { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); font-size: 12px; font-weight: 900; color: var(--text-muted); pointer-events: none; }

/* чипсы-памятки */
.chip-row { display: none; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.pg-purpose:focus-within .chip-row, .pg-supplier:focus-within .chip-row { display: flex; }
.chip-hint { width: 100%; font-size: 11px; color: var(--text-muted); margin-bottom: 2px; font-style: italic; }
.chip {
  font-size: 11px; padding: 3px 9px; border-radius: var(--radius-sm); cursor: pointer; font-weight: 700;
  background: #fff; border: 2px solid var(--ink); color: var(--text-main); box-shadow: 1px 1px 0 var(--ink);
  transition: all .1s linear; white-space: nowrap; max-width: 160px; overflow: hidden; text-overflow: ellipsis;
}
.chip:hover { background: #e6f0fa; color: var(--brand-blue); transform: translate(-1px,-1px); box-shadow: 2px 2px 0 var(--ink); }

/* ============================================================
   КНОПКИ ДЕЙСТВИЙ В КАРТОЧКЕ ПОЗИЦИИ
   ============================================================ */
.pg-actions .btn-icon-link,
.pg-actions .btn-icon-ai {
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all .1s linear;
  border: 2px solid var(--ink);
  background: #fff;
  box-shadow: var(--shadow-sm);
}
.pg-actions .btn-icon-link svg,
.pg-actions .btn-icon-ai svg { width: 18px; height: 18px; }

.pg-actions .btn-icon-link {
  color: var(--text-main);
}
.pg-actions .btn-icon-link:hover { background: #e6f0fa; color: var(--brand-blue); transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.pg-actions .btn-icon-link:disabled { opacity: .4; cursor: not-allowed; box-shadow: none; transform: none; }

.pg-actions .btn-icon-ai {
  background: #c7d2fe;
  color: #1e1b4b;
}
.pg-actions .btn-icon-ai:hover { background: var(--brand-blue); color: #fff; }

/* Кнопка «Добавить / Изменить ссылку» в позиции */
.btn-link-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #fff;
  border: 2px solid var(--ink);
  color: var(--brand-blue);
  font-size: 12px;
  font-weight: 800;
  padding: 6px 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  box-shadow: var(--shadow-sm);
  transition: all .1s linear;
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  font-family: var(--font-family);
  line-height: 1.2;
  text-align: center;
  vertical-align: middle;
}
.btn-link-action:hover { background: #e6f0fa; transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.btn-link-action.has-link { background: #bbf7d0; color: #14532d; }
.btn-link-action.has-link:hover { background: #86efac; }
.btn-link-action:active { transform: translate(2px,2px); box-shadow: 0 0 0 var(--ink); }

/* Кнопка «Сохранить ссылку» в модалке */
.btn-link-save { background: #f1f5f9; color: var(--text-main); border: 2px solid var(--ink); }
.btn-link-save:hover { background: #e2e8f0; }

/* Старое поле ссылки в карточке (скрыто, значение сохраняется для submitCreateRequest) */
.pos-main .det-link[style*="display:none"],
.pos-main .det-link[style*="display: none"] { display: none !important; }

/* ============================================================
   АВТОПОДСКАЗКИ
   ============================================================ */
.suggest-dropdown {
  position: fixed; z-index: 100000; background: #fff; border: 2px solid var(--ink);
  border-radius: var(--radius-sm); box-shadow: var(--shadow-md); max-height: 240px; overflow-y: auto; display: none;
}
.suggest-dropdown.open { display: block; }
.suggest-item { padding: 9px 12px; cursor: pointer; border-bottom: 2px solid var(--ink); }
.suggest-item:last-child { border-bottom: none; }
.suggest-item:hover, .suggest-item.active { background: #e6f0fa; }
.suggest-name { font-size: 13px; font-weight: 700; color: var(--text-main); }
.suggest-meta { font-size: 11px; color: var(--text-muted); margin-top: 2px; }
.suggest-meta .s-price { color: var(--brand-blue); font-weight: 900; }

/* ============================================================
   ШАГ 3: СВОДКА
   ============================================================ */
.review-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.review-item { background: #fff; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 12px 14px; box-shadow: var(--shadow-sm); }
.review-item.full { grid-column: 1 / -1; }
.review-label { font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 900; margin-bottom: 4px; letter-spacing: .03em; }
.review-value { font-size: 14px; font-weight: 700; color: var(--text-main); word-break: break-word; }
.review-value.amount { font-size: 20px; font-weight: 900; color: var(--brand-blue); }

/* ============================================================
   МОДАЛКА "ВЫБРАТЬ ИЗ ПРОШЛЫХ"
   ============================================================ */
.past-toolbar { display: flex; gap: 10px; margin-bottom: 12px; }
.past-toolbar .search-bar { width: 100%; }
.past-list { max-height: 420px; overflow-y: auto; border: 2px solid var(--ink); border-radius: var(--radius-sm); background: #fff; box-shadow: var(--shadow-sm); }
.past-row { display: flex; align-items: flex-start; gap: 10px; padding: 11px 14px; border-bottom: 2px solid var(--ink); cursor: pointer; }
.past-row:last-child { border-bottom: none; }
.past-row:hover { background: #e6f0fa; }
.past-row input[type="checkbox"] { margin-top: 2px; width: 16px; height: 16px; cursor: pointer; flex-shrink: 0; accent-color: var(--brand-blue); }
.past-info { flex: 1; min-width: 0; }
.past-name { font-size: 13px; font-weight: 700; color: var(--text-main); }
.past-meta { font-size: 11px; color: var(--text-muted); margin-top: 2px; }
.past-meta .p-price { color: var(--brand-blue); font-weight: 900; }
.past-count { font-size: 11px; font-weight: 800; color: var(--text-main); background: #f1f5f9; border: 2px solid var(--ink); padding: 2px 8px; border-radius: var(--radius-sm); flex-shrink: 0; }
.past-empty { padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px; font-weight: 600; }

/* ============================================================
   МОДАЛКА АВТОМАТИЧЕСКОГО ЗАПОЛНЕНИЯ (ИИ)
   ============================================================ */
.modal-ai .modal { max-width: 540px; }
.modal-ai .modal-header { border-bottom: 3px solid var(--ink); background: #ede9fe; }
.modal-ai .modal-header h2 { display: flex; align-items: center; gap: 10px; color: #5b21b6; }
.modal-ai .modal-header h2 svg { width: 22px; height: 22px; color: #7c3aed; }

.ai-hint { font-size: 13px; color: var(--text-muted); margin: 0 0 16px; line-height: 1.5; font-weight: 600; }
.ai-label { display: block; font-weight: 900; margin-bottom: 6px; font-size: 13px; color: var(--text-main); text-transform: uppercase; }
.ai-field { margin-bottom: 16px; }

.ai-drop {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; padding: 22px; border: 3px dashed var(--ink); border-radius: var(--radius-sm);
  background: #f8fafc; cursor: pointer; text-align: center; color: var(--text-muted); font-size: 13px; font-weight: 600;
  transition: all .1s linear; position: relative;
}
.ai-drop:hover, .ai-drop.dragover { border-color: #7c3aed; color: #5b21b6; background: #ede9fe; box-shadow: var(--shadow-sm); }
.ai-drop.has-file { border-style: solid; border-color: var(--ink); color: #065f46; background: #a7f3d0; }
.ai-drop svg { width: 26px; height: 26px; }
.ai-drop input[type="file"] { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ai-file-name { font-weight: 800; color: #0f172a; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ai-preview { margin-top: 10px; display: none; }
.ai-preview.show { display: block; }
.ai-preview img { max-width: 100%; max-height: 160px; border-radius: var(--radius-sm); border: 2px solid var(--ink); box-shadow: var(--shadow-sm); }

.ai-input {
  width: 100%; padding: 10px 12px; border: 2px solid var(--ink); border-radius: var(--radius-sm);
  font-family: var(--font-family); font-size: 14px; font-weight: 600; outline: none; color: #0f172a; background: #fff;
  box-shadow: var(--shadow-sm); transition: box-shadow .08s linear, transform .08s linear;
}
.ai-input:focus { border-color: #7c3aed; box-shadow: 3px 3px 0 #7c3aed; transform: translate(-1px,-1px); }

.ai-radio-group { display: flex; flex-direction: column; gap: 8px; }
.ai-radio {
  display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 13px; font-weight: 700;
  padding: 10px 12px; border: 2px solid var(--ink); border-radius: var(--radius-sm); background: #fff;
  box-shadow: var(--shadow-sm); transition: all .1s linear; color: var(--text-main);
}
.ai-radio:hover { background: #ede9fe; transform: translate(-1px,-1px); box-shadow: 3px 3px 0 var(--ink); }
.ai-radio input { width: 16px; height: 16px; accent-color: #7c3aed; cursor: pointer; flex-shrink: 0; }
.ai-radio.selected { border-color: var(--ink); background: #c4b5fd; font-weight: 900; box-shadow: var(--shadow-md); }

.ai-status { display: none; padding: 12px 14px; border-radius: var(--radius-sm); font-size: 13px; font-weight: 700; margin-bottom: 4px; line-height: 1.5; border: 2px solid var(--ink); }
.ai-status.show { display: block; }
.ai-status.info { background: #f1f5f9; color: #0f172a; }
.ai-status.ok { background: #a7f3d0; color: #065f46; }
.ai-status.err { background: #fecaca; color: #7f1d1d; }

.btn-ai-run { background: #7c3aed; border-color: var(--ink); color: #fff; }
.btn-ai-run:hover { background: #6d28d9; }
.btn-ai-run:disabled { opacity: .7; cursor: wait; }

/* ============================================================
   АДАПТИВ
   ============================================================ */
@media (max-width: 900px) {
  .app-layout { flex-direction: column; }
  .sidebar { width: 100%; flex-direction: row; overflow-x: auto; padding: 0; border-right: none; border-bottom: 3px solid var(--ink); }
  .brand-text { padding: 16px; border-bottom: none; border-right: 3px solid var(--ink); }
  .nav-tabs { flex-direction: row; padding: 8px; }
  .tab-btn { padding: 8px 12px; }
  .topbar { padding: 0 12px; }
  .search-bar { max-width: 150px; }
  .btn-logs { left: 24px; }
  .view-meta-cards { flex-direction: column; }
  .fab-btn { bottom: 20px; right: 20px; width: 50px; height: 50px; }
  .fab-btn svg { width: 24px; height: 24px; }

  .form-block-pair { flex-direction: column; }
  .pos-main { grid-template-columns: 1fr 1fr; }
  .pg-name { grid-column: span 2; }
  .pg-purpose { grid-column: span 2; }
  .pg-price { grid-column: span 1; }
  .pg-qty { grid-column: span 1; }
  .pg-actions { grid-column: span 2; justify-content: flex-start; }

  .pos-grid { grid-template-columns: 1fr; }
  .pg-supplier, .pg-article, .pg-note { grid-column: auto; }
  .review-grid { grid-template-columns: 1fr; }
  .modal-header-sum { font-size: 13px; padding: 3px 8px; }
}

/* ============================================================
   УТИЛИТАРНЫЕ КЛАССЫ (вынесены из инлайн-стилей)
   ============================================================ */

/* Кнопка закрытия модалки (×) */
.btn-close {
  background: #fff;
  border: 2px solid var(--ink);
  cursor: pointer;
  font-size: 20px;
  font-weight: 900;
  color: var(--text-main);
  padding: 0 8px;
  line-height: 1.4;
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-sm);
}
.btn-close:hover { color: #fff; background: var(--danger); }

/* Disabled/read-only поля */
.field-disabled { background: #f1f5f9; }

/* Информационные блоки-подсказки */
.info-note {
  font-size: 12px;
  color: var(--text-main);
  font-weight: 600;
  border-radius: var(--radius-sm);
  padding: 10px;
  border: 2px solid var(--ink);
}
.info-note-warning { background: #fef3c7; }
.info-note-success { background: #bbf7d0; }

/* Подсказки под полями форм */
.field-hint {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
  font-weight: 600;
}

/* Flex-контейнеры */
.flex-row { display: flex; align-items: center; gap: 16px; }
.flex-row-wrap { display: flex; gap: 16px; flex-wrap: wrap; }
.flex-row-sm { display: flex; gap: 8px; flex-wrap: wrap; }
.flex-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 18px 0 12px;
}

/* Колонки форм */
.form-col { flex: 1; min-width: 200px; }
.form-col-no-margin { flex: 1; min-width: 200px; margin-bottom: 0; }

/* Кнопки действий */
.btn-full { flex: 1; }
.btn-dark { background: var(--ink); color: #fff; border: 2px solid var(--ink); }
.btn-dark:hover { background: #000; }
.btn-disabled-state {
  background: #e2e8f0;
  color: #94a3b8;
  border-color: var(--ink);
  cursor: not-allowed;
  opacity: .8;
  box-shadow: none;
}
.btn-rework { background: var(--warning); border-color: var(--ink); color: #fff; }
.btn-rework:hover { background: #d97706; }
.btn-confirm-payment { background: #bae6fd; color: #0c4a6e; border-color: var(--ink); }
.btn-confirm-payment:hover { background: #7dd3fc; }

/* Бейджи и метки */
.badge-unavailable {
  color: #7f1d1d;
  font-size: 11px;
  font-weight: 900;
  margin-left: 6px;
}
.file-link {
  color: var(--brand-blue);
  text-decoration: underline;
  font-weight: 800;
}
.file-link:hover { color: var(--brand-blue-hover); }

/* Заголовки секций */
.section-title {
  margin-top: 0;
  margin-bottom: 16px;
  font-size: 15px;
  font-weight: 900;
  color: var(--brand-blue);
}
.subsection-title {
  font-size: 14px;
  font-weight: 900;
  color: var(--text-main);
  margin: 0;
}

/* Карточки/блоки */
.card-block {
  background: #fff;
  border: 2px solid var(--ink);
  border-radius: var(--radius-sm);
  padding: 20px;
  margin-bottom: 24px;
  box-shadow: var(--shadow-sm);
}

/* Прогресс-бар загрузки */
.progress-bar {
  width: 300px;
  height: 8px;
  background: #e2e8f0;
  border: 2px solid var(--ink);
  border-radius: var(--radius-sm);
  margin: 0 auto;
  overflow: hidden;
}
.progress-bar-fill {
  height: 100%;
  background: var(--brand-blue);
  transition: width 0.3s linear;
}

/* Текстовые утилиты */
.text-secondary { font-weight: 600; color: var(--text-muted); }
.text-muted-small {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
  font-weight: 600;
}
.text-italic-muted { color: var(--text-muted); font-style: italic; font-weight: 600; }
.text-bold { font-weight: 900; }
.text-nowrap { white-space: nowrap; }
.text-pre-wrap { white-space: pre-wrap; font-size: 12px; }
.text-center { text-align: center; }
.text-word-break { word-break: break-all; }

/* Отступы */
.mt-0 { margin-top: 0; }
.mt-8 { margin-top: 8px; }
.mt-15 { margin-bottom: 15px; }
.mt-20 { margin-top: 20px; }
.mb-0 { margin-bottom: 0; }

/* Grid */
.grid-full { grid-column: 1 / -1; }

/* Кликабельный заголовок в таблице */
.clickable-title {
  font-weight: 800;
  color: var(--brand-blue);
  cursor: pointer;
  display: flex;
  align-items: center;
}

/* Иконки в кнопках и рядом с текстом */
.icon-clock { margin-left: 6px; vertical-align: middle; }
.btn-icon-left { margin-right: 6px; }

/* Секция настроек с разделителем */
.settings-divider {
  border-top: 2px solid var(--ink);
  padding-top: 16px;
  margin-top: 8px;
}

/* Контейнер с прокруткой */
.scroll-container {
  max-height: 320px;
  overflow-y: auto;
  border: 2px solid var(--ink);
  border-radius: var(--radius-sm);
  padding: 8px;
  background: #fff;
}

/* Центрированный блок ошибки/информации */
.error-center {
  text-align: center;
  padding: 32px;
  max-width: 560px;
  margin: 0 auto;
}

/* Модалки с фиксированной шириной */
.modal-sm { max-width: 400px; }
.modal-md { max-width: 500px; }
.modal-lg { max-width: 760px; }
.modal-xl { max-width: 1000px; }

/* Поиск на всю ширину */
.search-full { width: 100%; }

/* Кнопка без переноса текста */
.btn-nowrap { white-space: nowrap; }

/* Select с минимальной шириной */
.select-min-w { min-width: 180px; }

/* Блок с фоном (история делегирований, комментарии) */
.comment-box-highlight { margin-top: 20px; background: #fef3c7; border: 2px solid var(--ink); border-radius: var(--radius-sm); padding: 10px; }

/* Заголовок h3 в модалке */
.modal-h3 { font-size: 14px; margin-top: 20px; font-weight: 900; color: var(--brand-blue); }

/* Таблицы: ширины колонок (модалка просмотра) */
.col-view-name { width: 18%; }
.col-view-purpose { width: 13%; }
.col-view-price { width: 13%; }
.col-view-qty { width: 7%; }
.col-view-total { width: 10%; }
.col-view-supplier { width: 11%; }
.col-view-article { width: 9%; }
.col-view-note { width: 12%; }
.col-view-link { width: 7%; }

/* Ячейки просмотра: перенос длинного текста */
.detail-table td.cell-name { font-weight: 700; }
.detail-table td { word-break: break-word; overflow-wrap: anywhere; }

/* Таблицы: ширины колонок (модалка данных) */
.col-name { width: 22%; }
.col-purpose { width: 16%; }
.col-price { width: 15%; }
.col-qty { width: 8%; }
.col-total { width: 12%; }
.col-supplier { width: 15%; }
.col-actions { width: 12%; text-align: center; }
.col-empty { width: 5%; }

/* Детали расчета: flex-строка */
.calc-details-row {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}
.calc-total {
  color: var(--brand-blue);
  font-size: 16px;
  font-weight: 900;
}
.calc-total-label { color: var(--brand-blue); }

/* Блок основных данных расчета */
.calc-main-block {
  background: #fff;
  border: 2px solid var(--ink);
  border-radius: var(--radius-sm);
  padding: 20px;
  margin-bottom: 24px;
  box-shadow: var(--shadow-sm);
}

/* Form row для расчета */
.form-row-calc {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 0;
}

/* Скрытое поле ссылки */
.link-hidden { display: none !important; }

/* Цветная дата (дедлайн) */
.date-colored { font-weight: 800; }

/* Загрузка/пустое состояние */
.loading-full { grid-column: 1 / -1; }

/* ============================================================
   УМЕНЬШЕНИЕ АНИМАЦИЙ (доступность)
   ============================================================ */
@media (prefers-reduced-motion: reduce) {
  *, .note-card, .modal, .modal-overlay, .admin-panel, .tab-btn, .btn, .fab-btn, .action-icon-btn, .step-panel.active { animation: none !important; transition: none !important; }
}
```

## eslint.config.mjs

**Размер:** 6292 байт · **Строк:** 240 · **SHA-256:** `fb7d673cfa5440a249dfcbe12754528e8f34b814ebcf6dc4719a2713b7739aae`

```mjs
import js from '@eslint/js';
import globals from 'globals';
import { defineConfig } from 'eslint/config';

// Глобалы проекта (vanilla JS, всё в window)
const projectGlobals = {
  // config.js (writable — init.js перезаписывает при старте)
  ENTITY_TYPE_ID: 'writable',
  currentCategoryId: 'writable',
  systemUserId: 'writable',
  APP_BUILD_ID: 'readonly',
  DEFAULT_MAPPING: 'writable',
  CACHE_KEY: 'readonly',
  BOT_NAME: 'readonly',
  GROUP_CHAT_TITLE: 'readonly',

  // state.js
  items: 'writable',
  currentUser: 'writable',
  currentRole: 'writable',
  settings: 'writable',
  departments: 'writable',
  allUsers: 'writable',
  userNames: 'writable',
  userDepts: 'writable',
  spStages: 'writable',
  spStagesSorted: 'writable',
  actualFields: 'writable',
  fieldDefs: 'writable',
  activeTab: 'writable',
  currentSort: 'writable',
  currentView: 'writable',
  searchQuery: 'writable',
  customOrder: 'writable',
  isTestMode: 'writable',
  currentScenario: 'writable',
  simulatedHeadDeptId: 'writable',
  adminActiveTab: 'writable',
  approvedAmounts: 'writable',
  approvedInvoices: 'writable',
  lastBotStatus: 'writable',
  _topPurposes: 'writable',
  _topSuppliers: 'writable',
  actualRoles: 'writable',

  // utils.js
  parseAmount: 'readonly',
  formatMoney: 'readonly',
  cleanText: 'readonly',
  getShortDesc: 'readonly',
  getDisplayValue: 'readonly',
  getDeadlineDisplay: 'readonly',
  getFileInfo: 'readonly',
  resolveCombinedDir: 'readonly',
  calculateTotalAmount: 'readonly',
  calculateRowTotal: 'readonly',
  escapeHtml: 'readonly',
  getApiErrorMessage: 'readonly',
  getStageIdByName: 'readonly',
  getCreatorInfo: 'readonly',
  isUserUnavailable: 'readonly',
  resolveDeptHeadId: 'readonly',
  updateHeaderSum: 'readonly',
  buildItemSuggestions: 'readonly',
  renderEmptyState: 'readonly',
  calculateAllTotals: 'readonly',
  maybeAutoFillShortDesc: 'readonly',
  updateFilledState: 'readonly',
  isSafeHttpUrl: 'readonly',
  syncModalLock: 'readonly',
  createStep: 'readonly',
  renderCreateSummary: 'readonly',
  addDetailRow: 'readonly',
  onDetNameInput: 'readonly',
  _batchPaste: 'writable',

  // api/bot.js + notifications
  notifyUserViaBot: 'readonly',
  notifyGroupStatus: 'readonly',
  notifySelectExecutor: 'readonly',
  notifyReworkNeeded: 'readonly',
  notifyAfterDecision: 'readonly',
  notifyInvoiceEvent: 'readonly',
  notifyInvoiceUploaded: 'readonly',
  notifyDataChangedOnApproval: 'readonly',
  notifyApprovalNeeded: 'readonly',
  notifyCollectData: 'readonly',
  groupStatusNotify: 'readonly',
  buildAppLink: 'readonly',
  getBotHandlerUrl: 'readonly',
  resetAutoChat: 'readonly',
  sendBotNotification: 'readonly',
  buildTitle: 'readonly',
  greetUser: 'readonly',
  buildBody: 'readonly',
  getPortalDomain: 'readonly',
  clearBotCache: 'readonly',

  // api/core.js
  BX24: 'readonly',

  // api/cache.js
  invalidateSuggestions: 'readonly',

  // api/sync.js
  b24Ready: 'writable',
  loadAllDataInProgress: 'writable',
  syncManagersInProgress: 'writable',
  deleteInProgress: 'writable',

  // api/scenarios.js
  scenarioRunning: 'writable',
  runScenarioAfterCreate: 'readonly',

  // api/url-handler.js
  handleUrlParams: 'readonly',
  lastHandledItemId: 'writable',
  urlParamsProcessed: 'writable',

  // api/delegate.js
  delegateHistory: 'writable',

  // api/group-status.js
  formatDeadline: 'readonly',
  getMgrInfo: 'readonly',

  // api/absence.js + bot.js
  saveSettingsToBoth: 'readonly',

  // logic/roles.js
  toggleTestMode: 'readonly',
  simulateRole: 'readonly',
  isManagerRole: 'readonly',
  render: 'readonly',
  checkUserRoles: 'readonly',
  refreshUnavailableUsers: 'readonly',

  // logic/actions.js
  sendToWorkInProgress: 'readonly',
  rollbackItem: 'readonly',

  // logic/settings/*
  saveSettings: 'readonly',
  switchAdminTab: 'readonly',
  renderSettingsTable: 'readonly',
  renderListDependencies: 'readonly',
  renderMappingSettings: 'readonly',
  renderFieldsStatus: 'readonly',
  renderUnavailableUsers: 'readonly',
  renderBotStatus: 'readonly',
  refreshUnavailableUsersForce: 'readonly',
  autoMapFields: 'readonly',
  createField: 'readonly',
  runManualAbsenceCheck: 'readonly',
  forceCreateBot: 'readonly',
  testBotSend: 'readonly',
  resetBotChat: 'readonly',

  // ui/dragdrop.js
  handleDragStart: 'readonly',
  handleDragOver: 'readonly',
  handleDrop: 'readonly',
  handleDragEnd: 'readonly',

  // ui/render.js
  renderGrid: 'readonly',
  renderTable: 'readonly',
  switchTab: 'readonly',
  onSearchChange: 'readonly',
  changeSort: 'readonly',
  switchView: 'readonly',

  // ui/modals/*
  closeModal: 'readonly',
  openModal: 'readonly',
  deleteItem: 'readonly',
  deletePurchaseWithCleanup: 'readonly',
  openViewModal: 'readonly',
  openActionModal: 'readonly',
  openDelegateModal: 'readonly',
  openExecutorModal: 'readonly',
  openDataModal: 'readonly',
  openUploadModal: 'readonly',
  openEditAmountModal: 'readonly',
  openPastItemsModal: 'readonly',
  addSelectedPastItems: 'readonly',
  renderPastItems: 'readonly',
  delegatePurchase: 'readonly',
  initResizableTable: 'readonly',

  // ui/forms/*
  submitCreateRequest: 'readonly',
  validateCreateStep: 'readonly',
  goCreateStep: 'readonly',
  nextCreateStep: 'readonly',
  prevCreateStep: 'readonly',
  tryGoCreateStep: 'readonly',

  // core/init.js
  loadAllData: 'readonly',
  showToast: 'readonly',
  logAction: 'readonly',
  toggleTheme: 'readonly',
};

export default defineConfig([
  // Основное приложение — браузерная среда
  {
    files: ['**/*.{js,mjs,cjs}'],
    ignores: ['scripts/**'],
    plugins: { js },
    extends: ['js/recommended'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...projectGlobals,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },

  // Служебные скрипты — Node.js
  {
    files: ['scripts/**/*.{js,mjs,cjs}'],
    plugins: { js },
    extends: ['js/recommended'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
]);
```

## examples/card-experiment.html

**Размер:** 10239 байт · **Строк:** 378 · **SHA-256:** `7df52867ca6c256c833456ced0db6e89f6337e545b6cd4e82fca26b53a5b34ab`

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Экспериментальный макет карточки закупки</title>
    <link rel="preconnect" href="https://googleapis.com" />
    <link rel="preconnect" href="https://gstatic.com" crossorigin />
    <link
      href="https://googleapis.com/css2?family=Unbounded:wght@500;600&display=swap"
      rel="stylesheet"
    />
    <style>
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }

      body {
        font-family: 'Unbounded', sans-serif;
        font-weight: 500;
        background: #ffffff;
        display: flex;
        justify-content: center;
        align-items: center;
        min-height: 100vh;
        padding: 20px;
      }

      .card-wrapper {
        /* Меняйте цвет карточки здесь — цвет суммы обновится сам */
        --card-bg: #97e9ff;
        --page-bg: #ffffff;
        --cut-w: 162px;
        --cut-h: 106px;
        --r: 24px;

        position: relative;
        width: 390px;
        padding-bottom: 24px;
      }

      .card {
        position: relative;
        width: 100%;
        background: var(--card-bg);
        border-radius: var(--r);
        padding: 26px 22px 44px;
        color: #050505;
      }

      /* Вырез справа сверху */
      .card::before {
        content: '';
        position: absolute;
        top: 0;
        right: 0;
        width: var(--cut-w);
        height: var(--cut-h);
        background: var(--page-bg);
        border-bottom-left-radius: var(--r);
      }

      /* Внешние скругления на стыках выреза */
      .card::after {
        content: '';
        position: absolute;
        top: 0;
        right: 0;
        width: calc(var(--cut-w) + var(--r));
        height: calc(var(--cut-h) + var(--r));
        pointer-events: none;
        background:
          radial-gradient(
              circle at 0 100%,
              transparent var(--r),
              var(--page-bg) calc(var(--r) + 0.5px)
            )
            top left / var(--r) var(--r) no-repeat,
          radial-gradient(
              circle at 0 100%,
              transparent var(--r),
              var(--page-bg) calc(var(--r) + 0.5px)
            )
            bottom right / var(--r) var(--r) no-repeat;
      }

      /* Плашка суммы в вырезе */
      .sum-badge {
        position: absolute;
        top: 0;
        right: 0;
        width: 150px;
        height: 94px;
        background: #050505;
        color: #ffffff;
        border-radius: 20px;
        padding: 14px 16px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        z-index: 2;
      }

      .sum-badge__label {
        font-size: 9px;
        font-weight: 500;
        letter-spacing: 0.05em;
        opacity: 0.85;
        margin-bottom: 6px;
      }

      .sum-badge__value {
        font-size: 19px;
        font-weight: 600;
        letter-spacing: -0.02em;
        color: var(--card-bg); /* Автоматически берет цвет карточки */
      }

      /* Заголовок */
      .card__header {
        max-width: 185px;
      }

      .card__title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.35;
        text-transform: uppercase;
        margin-bottom: 12px;
      }

      .status-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #ffffff;
        padding: 6px 12px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 500;
      }

      .status-pill::before {
        content: '';
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #050505;
      }

      /* Черный блок с разделом и направлением */
      .info-box {
        margin-top: 22px;
        background: #050505;
        color: #ffffff;
        border-radius: 16px;
        padding: 16px 18px;
        display: grid;
        grid-template-columns: 98px 1fr;
        gap: 14px;
        align-items: center;
      }

      .info-box__col--right {
        border-left: 1px solid rgba(255, 255, 255, 0.35);
        padding-left: 14px;
      }

      .info-box__label {
        font-size: 8px;
        font-weight: 500;
        letter-spacing: 0.06em;
        opacity: 0.75;
        margin-bottom: 6px;
        text-transform: uppercase;
      }

      .info-box__text {
        font-size: 12px;
        font-weight: 600;
        line-height: 1.3;
        text-transform: uppercase;
      }

      /* Срок */
      .deadline {
        margin-top: 20px;
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .deadline__icon {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: #050505;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .deadline__label {
        font-size: 9px;
        font-weight: 500;
        letter-spacing: 0.05em;
        margin-bottom: 3px;
      }

      .deadline__date {
        font-size: 14px;
        font-weight: 600;
      }

      /* Белый блок исполнителя */
      .executor-box {
        margin-top: 20px;
        background: #ffffff;
        border-radius: 16px;
        padding: 14px 18px;
        max-width: 270px;
      }

      .executor-box__label {
        font-size: 8px;
        font-weight: 500;
        letter-spacing: 0.04em;
        margin-bottom: 5px;
        text-transform: uppercase;
      }

      .executor-box__name {
        font-size: 12px;
        font-weight: 500;
      }

      /* Нижние кнопки */
      .actions {
        position: absolute;
        bottom: 0;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        gap: 18px;
        z-index: 2;
      }

      .action-btn {
        width: 46px;
        height: 46px;
        border-radius: 14px;
        background: #050505;
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: transform 0.15s ease;
      }

      .action-btn:hover {
        transform: translateY(-2px);
      }
    </style>
  </head>
  <body>
    <!-- Для карточки другого цвета достаточно задать style="--card-bg: #ffd166;" -->
    <div class="card-wrapper">
      <div class="sum-badge">
        <span class="sum-badge__label">СУММА</span>
        <span class="sum-badge__value">12 123 ₽</span>
      </div>

      <div class="card">
        <div class="card__header">
          <div class="card__title">
            Закупка №2045<br />
            отделом ОИТ от<br />
            30.11.2026
          </div>
          <div class="status-pill">Согласование условий</div>
        </div>

        <div class="info-box">
          <div>
            <div class="info-box__label">Раздел</div>
            <div class="info-box__text">Ремонт</div>
          </div>
          <div class="info-box__col--right">
            <div class="info-box__label">Направление</div>
            <div class="info-box__text">Станки для профилирования</div>
          </div>
        </div>

        <div class="deadline">
          <div class="deadline__icon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ffffff"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"
              />
            </svg>
          </div>
          <div>
            <div class="deadline__label">СРОК</div>
            <div class="deadline__date">03.12.2026</div>
          </div>
        </div>

        <div class="executor-box">
          <div class="executor-box__label">Исполнитель/заказчик</div>
          <div class="executor-box__name">ITD / IT департамент</div>
        </div>
      </div>

      <div class="actions">
        <button class="action-btn" aria-label="Принять">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#22c55e"
            stroke-width="2.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </button>
        <button class="action-btn" aria-label="Вопрос">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#f59e0b"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
            />
            <path d="M9.5 9.5a2.5 2.5 0 0 1 4.8.8c0 1.7-2.3 2.2-2.3 2.2" />
            <circle cx="12" cy="16" r="0.5" fill="#f59e0b" />
          </svg>
        </button>
        <button class="action-btn" aria-label="Отклонить">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#ef4444"
            stroke-width="2.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  </body>
</html>
```

## examples/purchase-cards.css

**Размер:** 9779 байт · **Строк:** 472 · **SHA-256:** `051dda7765d74f74d0a5736c0d36a7b77be229ce7999e389a6e63ee2603d7f5f`

```css
/* Демонстрационные стили карточек; не подключаются в production-приложении. */
.purchase-card-demo {
  --pc-blue: #93e8ff;
  --pc-pink: #ff93e8;
  --pc-black: #000;
  --pc-white: #fff;
  --pc-green: #20e35a;
  --pc-yellow: #ffb800;
  --pc-red: #ff2638;
  --pc-link: #684cff;
  --pc-font: "Unbounded", Arial, sans-serif;
  --pc-cut-w: 153px;
  --pc-cut-h: 96px;
  --pc-radius: 24px;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 64px;
  padding: 32px;
  color: var(--pc-black);
  font-family: var(--pc-font);
}

.purchase-card,
.purchase-card * {
  box-sizing: border-box;
}

.purchase-card {
  --pc-stage: var(--pc-blue);
  position: relative;
  isolation: isolate;
  width: 403px;
  height: 412px;
  flex: 0 0 403px;
  color: var(--pc-black);
  font-family: var(--pc-font);
  font-synthesis: none;
}

.purchase-card--invoice {
  --pc-stage: var(--pc-pink);
}

.purchase-card__surface {
  position: absolute;
  inset: 0;
  overflow: visible;
  /* Keep all four outer silhouette corners rounded, including when the
     amount-notch layer is painted over the upper-right area. */
  border-radius: var(--pc-radius);
  clip-path: inset(0 round var(--pc-radius));
  background: var(--pc-stage);
}

/* Transparent notch behind the amount tab. Canvas color is configurable. */
.purchase-card__surface::before {
  content: "";
  position: absolute;
  z-index: 1;
  top: 0;
  right: 0;
  width: var(--pc-cut-w);
  height: var(--pc-cut-h);
  background: var(--pc-canvas, #fff);
  /* Concave lower-left transition of the notch. */
  border-bottom-left-radius: var(--pc-radius);
}

/*
 * Rounded outer transitions around the notch.
 * This reproduces the proven two-radial-gradient construction supplied by
 * the user. Keep it separate from ::before so the two corner arcs remain
 * independently tunable and don't depend on mask-composite support.
 */
.purchase-card__surface::after {
  content: "";
  position: absolute;
  z-index: 2;
  top: 0;
  right: 0;
  width: calc(var(--pc-cut-w) + var(--pc-radius));
  height: calc(var(--pc-cut-h) + var(--pc-radius));
  pointer-events: none;
  background:
    radial-gradient(
        circle at 0 100%,
        transparent var(--pc-radius),
        var(--pc-canvas, #fff) calc(var(--pc-radius) + 0.5px)
      )
      top left / var(--pc-radius) var(--pc-radius) no-repeat,
    radial-gradient(
        circle at 0 100%,
        transparent var(--pc-radius),
        var(--pc-canvas, #fff) calc(var(--pc-radius) + 0.5px)
      )
      bottom right / var(--pc-radius) var(--pc-radius) no-repeat;
}

.purchase-card__amount {
  position: absolute;
  z-index: 4;
  top: 0;
  right: 0;
  width: 137px;
  height: 80px;
  padding: 13px 15px 10px;
  border-radius: 20px;
  background: var(--pc-black);
  color: var(--pc-white);
}

.purchase-card__amount-label {
  display: block;
  margin: 0 0 7px;
  font-size: 9px;
  line-height: 1.15;
  font-weight: 600;
  letter-spacing: -0.15px;
}

.purchase-card__amount-value {
  display: block;
  color: var(--pc-stage);
  font-size: 16px;
  line-height: 1.25;
  font-weight: 600;
  letter-spacing: -0.45px;
  white-space: nowrap;
}

.purchase-card__heading {
  position: absolute;
  z-index: 2;
  top: 22px;
  left: 24px;
  width: 222px;
  margin: 0;
  font-size: 13px;
  line-height: 1.52;
  font-weight: 600;
  letter-spacing: -0.35px;
  text-transform: uppercase;
}

.purchase-card__status {
  position: absolute;
  z-index: 2;
  top: 89px;
  left: 24px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 23px;
  max-width: 250px;
  padding: 0 10px;
  border-radius: 7px;
  background: var(--pc-white);
  font-size: 8px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: -0.1px;
  white-space: nowrap;
}

.purchase-card__status::before {
  content: "";
  width: 5px;
  height: 5px;
  flex: 0 0 5px;
  border-radius: 50%;
  background: var(--pc-black);
}

.purchase-card__details {
  position: absolute;
  z-index: 2;
  top: 128px;
  left: 24px;
  display: grid;
  grid-template-columns: 93px 1px minmax(0, 1fr);
  align-items: stretch;
  gap: 0;
  width: 355px;
  height: 88px;
  padding: 16px 13px;
  border-radius: 14px;
  background: var(--pc-black);
  color: var(--pc-white);
}

.purchase-card__detail-label {
  display: block;
  margin: 0 0 8px;
  color: #bdbdbd;
  font-size: 8px;
  line-height: 1.2;
  font-weight: 500;
  text-transform: uppercase;
}

.purchase-card__detail-value {
  display: block;
  font-size: 13px;
  line-height: 1.35;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: -0.25px;
}

.purchase-card__detail-divider {
  width: 1px;
  height: 56px;
  background: rgba(255, 255, 255, 0.72);
}

.purchase-card__detail-column:last-child {
  padding-left: 23px;
}

.purchase-card__deadline {
  position: absolute;
  z-index: 2;
  top: 237px;
  left: 23px;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
}

.purchase-card__hourglass {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  place-items: center;
  border-radius: 50%;
  background: var(--pc-black);
  color: var(--pc-white);
}

.purchase-card__hourglass svg {
  width: 27px;
  height: 27px;
}

.purchase-card__deadline-label {
  display: block;
  margin: 0 0 5px;
  font-size: 9px;
  line-height: 1.1;
  font-weight: 600;
  text-transform: uppercase;
}

.purchase-card__deadline-value {
  display: block;
  font-size: 13px;
  line-height: 1.25;
  font-weight: 600;
  letter-spacing: -0.25px;
}

.purchase-card__owner {
  position: absolute;
  z-index: 2;
  top: 304px;
  left: 23px;
  display: flex;
  width: 213px;
  height: 67px;
  flex-direction: column;
  justify-content: center;
  padding: 10px 15px;
  border-radius: 14px;
  background: var(--pc-white);
}

.purchase-card__owner-label {
  display: block;
  margin: 0 0 5px;
  font-size: 8px;
  line-height: 1.15;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: -0.15px;
}

.purchase-card__owner-value {
  display: block;
  font-size: 12px;
  line-height: 1.25;
  font-weight: 500;
  letter-spacing: -0.3px;
  white-space: nowrap;
}

/* Approval controls intentionally protrude below the card. */
.purchase-card__approval-actions {
  position: absolute;
  z-index: 5;
  left: 50%;
  bottom: -22px;
  display: flex;
  gap: 20px;
  transform: translateX(-50%);
}

.purchase-card__action {
  display: grid;
  width: 44px;
  height: 44px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 13px;
  background: var(--pc-black);
  color: var(--pc-white);
  cursor: pointer;
}

.purchase-card__action svg {
  width: 25px;
  height: 25px;
}
.purchase-card__action--approve {
  color: var(--pc-green);
}
.purchase-card__action--question {
  color: var(--pc-yellow);
}
.purchase-card__action--reject {
  color: var(--pc-red);
}

/* Admin rail starts tucked behind the card and slides out on hover/focus. */
.purchase-card__side-panel {
  position: absolute;
  z-index: 0;
  top: 0;
  left: -43px;
  display: flex;
  width: 43px;
  height: 412px;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 99px 0 0;
  border-radius: var(--pc-radius) 0 0 var(--pc-radius);
  background: var(--pc-black);
  transform: translateX(31px);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease,
    visibility 0s linear 0.28s;
}

.purchase-card--invoice:hover .purchase-card__side-panel,
.purchase-card--invoice:focus-within .purchase-card__side-panel {
  transform: translateX(0);
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease,
    visibility 0s;
}

.purchase-card__side-action {
  display: grid;
  width: 30px;
  height: 30px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--pc-white);
  cursor: pointer;
  transition:
    color 0.18s ease,
    background-color 0.18s ease,
    transform 0.18s ease;
}

.purchase-card__side-action svg {
  width: 20px;
  height: 20px;
}
.purchase-card__side-action:hover,
.purchase-card__side-action:focus-visible {
  background: #292929;
  color: #fff;
  transform: scale(1.06);
}

/* Trash is neutral until hovered; then the glyph turns red inside a small circle. */
.purchase-card__side-action--delete {
  color: var(--pc-white);
  background: transparent;
}
.purchase-card__side-action--delete:hover,
.purchase-card__side-action--delete:focus-visible {
  color: #ff303d;
  background: #292929;
}

.purchase-card__invoice-link {
  position: absolute;
  z-index: 3;
  top: 322px;
  right: 15px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: var(--pc-link);
  font-size: 10px;
  line-height: 1.2;
  font-weight: 600;
  text-decoration: none;
  text-transform: uppercase;
}

.purchase-card__invoice-link span:last-child {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.purchase-card__upload {
  position: absolute;
  z-index: 5;
  left: 50%;
  bottom: -22px;
  display: flex;
  width: 192px;
  height: 43px;
  align-items: center;
  justify-content: center;
  padding: 0 12px;
  border: 0;
  border-radius: 12px;
  background: var(--pc-black);
  color: var(--pc-white);
  font: 600 11px/1 var(--pc-font);
  white-space: nowrap;
  transform: translateX(-50%);
  cursor: pointer;
}

.purchase-card button:focus-visible,
.purchase-card a:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 3px;
}

@media (max-width: 520px) {
  .purchase-card-demo {
    gap: 58px;
    padding: 24px 12px;
  }
  .purchase-card {
    transform: scale(0.88);
    transform-origin: top center;
    margin-bottom: -49px;
  }
}
```

## examples/purchase-cards.html

**Размер:** 9830 байт · **Строк:** 249 · **SHA-256:** `02086ab720bb951381201eaaa88494a90544f9d0d8f9f9dff0a4d040f081de6d`

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Пример карточек закупок</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Unbounded:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="purchase-cards.css" />
    <style>
      /* Demo canvas only. Do not copy these page styles into Bitrix. */
      body {
        margin: 0;
        min-height: 100vh;
        background: #fff;
      }
      .purchase-card-demo {
        --pc-canvas: #fff;
      }
    </style>
  </head>
  <body>
    <main class="purchase-card-demo">
      <!-- STAGE: APPROVAL -->
      <article class="purchase-card purchase-card--approval" aria-label="Закупка на согласовании">
        <div class="purchase-card__surface"></div>
        <div class="purchase-card__amount">
          <span class="purchase-card__amount-label">СУММА</span>
          <span class="purchase-card__amount-value">12 123 ₽</span>
        </div>
        <h2 class="purchase-card__heading">ЗАКУПКА №2045<br />ОТДЕЛОМ ОИТ ОТ<br />30.11.2026</h2>
        <div class="purchase-card__status">Согласование условий</div>
        <section class="purchase-card__details" aria-label="Раздел и направление">
          <div class="purchase-card__detail-column">
            <span class="purchase-card__detail-label">РАЗДЕЛ</span>
            <span class="purchase-card__detail-value">РЕМОНТ</span>
          </div>
          <span class="purchase-card__detail-divider" aria-hidden="true"></span>
          <div class="purchase-card__detail-column">
            <span class="purchase-card__detail-label">НАПРАВЛЕНИЕ</span>
            <span class="purchase-card__detail-value">СТАНКИ ДЛЯ<br />ПРОФИЛИРОВАНИЯ</span>
          </div>
        </section>
        <div class="purchase-card__deadline">
          <span class="purchase-card__hourglass" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M6 2h12M6 22h12M7 2v4l5 5 5-5V2M7 22v-4l5-5 5 5v4" />
            </svg>
          </span>
          <span
            ><span class="purchase-card__deadline-label">СРОК</span
            ><span class="purchase-card__deadline-value">03.12.2026</span></span
          >
        </div>
        <div class="purchase-card__owner">
          <span class="purchase-card__owner-label">ИСПОЛНИТЕЛЬ/ЗАКАЗЧИК</span>
          <span class="purchase-card__owner-value">ITD / IT департамент</span>
        </div>
        <div class="purchase-card__approval-actions" aria-label="Действия согласования">
          <button
            class="purchase-card__action purchase-card__action--approve"
            type="button"
            aria-label="Принять"
            title="Принять"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m20 6-11 11-5-5" />
            </svg>
          </button>
          <button
            class="purchase-card__action purchase-card__action--question"
            type="button"
            aria-label="Задать вопрос"
            title="Задать вопрос"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M9.6 9a2.5 2.5 0 1 1 4.7 1.2c-.8 1.2-2.3 1.4-2.3 3.3M12 17.2h.01" />
            </svg>
          </button>
          <button
            class="purchase-card__action purchase-card__action--reject"
            type="button"
            aria-label="Отклонить"
            title="Отклонить"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m18 6-12 12M6 6l12 12" />
            </svg>
          </button>
        </div>
      </article>

      <!-- STAGE: INVOICE -->
      <article class="purchase-card purchase-card--invoice" aria-label="Закупка: загрузка счёта">
        <nav class="purchase-card__side-panel" aria-label="Управление закупкой">
          <button
            class="purchase-card__side-action"
            type="button"
            aria-label="Редактировать"
            title="Редактировать"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
            </svg>
          </button>
          <button
            class="purchase-card__side-action"
            type="button"
            aria-label="Вернуть"
            title="Вернуть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m9 14-5-5 5-5" />
              <path d="M4 9h10a6 6 0 0 1 6 6v1" />
            </svg>
          </button>
          <button
            class="purchase-card__side-action"
            type="button"
            aria-label="Участники"
            title="Участники"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="10" cy="7" r="4" />
              <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </button>
          <button
            class="purchase-card__side-action purchase-card__side-action--delete"
            type="button"
            aria-label="Удалить"
            title="Удалить"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
            </svg>
          </button>
        </nav>
        <div class="purchase-card__surface"></div>
        <div class="purchase-card__amount">
          <span class="purchase-card__amount-label">СУММА</span>
          <span class="purchase-card__amount-value">12 123 123 ₽</span>
        </div>
        <h2 class="purchase-card__heading">ЗАКУПКА №2045<br />ОТДЕЛОМ ОИТ ОТ<br />30.11.2026</h2>
        <div class="purchase-card__status">Загрузка входящего счёта</div>
        <section class="purchase-card__details" aria-label="Раздел и направление">
          <div class="purchase-card__detail-column">
            <span class="purchase-card__detail-label">РАЗДЕЛ</span>
            <span class="purchase-card__detail-value">РЕМОНТ</span>
          </div>
          <span class="purchase-card__detail-divider" aria-hidden="true"></span>
          <div class="purchase-card__detail-column">
            <span class="purchase-card__detail-label">НАПРАВЛЕНИЕ</span>
            <span class="purchase-card__detail-value">СТАНКИ ДЛЯ<br />ПРОФИЛИРОВАНИЯ</span>
          </div>
        </section>
        <div class="purchase-card__deadline">
          <span class="purchase-card__hourglass" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M6 2h12M6 22h12M7 2v4l5 5 5-5V2M7 22v-4l5-5 5 5v4" />
            </svg>
          </span>
          <span
            ><span class="purchase-card__deadline-label">СРОК</span
            ><span class="purchase-card__deadline-value">29.12.2026</span></span
          >
        </div>
        <div class="purchase-card__owner">
          <span class="purchase-card__owner-label">ИСПОЛНИТЕЛЬ/ЗАКАЗЧИК</span>
          <span class="purchase-card__owner-value">ITD / IT департамент</span>
        </div>
        <a class="purchase-card__invoice-link" href="#invoice"
          ><span>СЧЁТ</span><span>СКАЧАТЬ</span></a
        >
        <button class="purchase-card__upload" type="button">Загрузить счёт</button>
      </article>
    </main>
  </body>
</html>
```

## package-lock.json

**Размер:** 123326 байт · **Строк:** 3527 · **SHA-256:** `ec4f9772d1bfdf41a14a1d3b932e321690e51e33ebf57c023f9b4a193fe7b6e5`

```json
{
  "name": "zakupki-app",
  "version": "7.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "zakupki-app",
      "version": "7.0.0",
      "dependencies": {
        "buffer": "^6.0.3"
      },
      "devDependencies": {
        "@eslint/js": "^9.39.0",
        "archiver": "^7.0.1",
        "esbuild": "^0.28.2",
        "eslint": "^9.39.0",
        "globals": "^15.15.0",
        "nodemon": "^3.1.0",
        "prettier": "^3.10.1",
        "stylelint": "^16.26.1",
        "stylelint-config-standard": "^36.0.1"
      },
      "engines": {
        "node": ">=20.0.0"
      }
    },
    "node_modules/@babel/code-frame": {
      "version": "7.29.7",
      "resolved": "https://registry.npmjs.org/@babel/code-frame/-/code-frame-7.29.7.tgz",
      "integrity": "sha512-Aup7aUOfpbAUg2ROOJN6Iw5f9DMBlzu0mIkm/malLQFN/YQgO48wCj0Kxa3sEHJvPVFg7siR+qRInwXd2qhQKw==",
      "dev": true,
      "dependencies": {
        "@babel/helper-validator-identifier": "^7.29.7",
        "js-tokens": "^4.0.0",
        "picocolors": "^1.1.1"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-validator-identifier": {
      "version": "7.29.7",
      "resolved": "https://registry.npmjs.org/@babel/helper-validator-identifier/-/helper-validator-identifier-7.29.7.tgz",
      "integrity": "sha512-qehxGkRj55h/ff8EMaJ+cYhyaKlHIxqYDn682wQD7RNp9UujOQsHog2uS0r2vzr4pW+sXf90NeeayjcNaX3fFg==",
      "dev": true,
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@cacheable/memory": {
      "version": "2.2.0",
      "resolved": "https://registry.npmjs.org/@cacheable/memory/-/memory-2.2.0.tgz",
      "integrity": "sha512-CTLKqLItRCEixEAewD3/j9DB3/o96gpTPD4eJ1v+DGOlxZRZncRQkGYqqnAGCscYd6RNeXfGeiuCphsPtqyIfQ==",
      "dev": true,
      "dependencies": {
        "@cacheable/utils": "^2.5.0",
        "@keyv/bigmap": "^1.3.1",
        "hookified": "^1.15.1",
        "keyv": "^5.6.0"
      }
    },
    "node_modules/@cacheable/memory/node_modules/@keyv/bigmap": {
      "version": "1.3.1",
      "resolved": "https://registry.npmjs.org/@keyv/bigmap/-/bigmap-1.3.1.tgz",
      "integrity": "sha512-WbzE9sdmQtKy8vrNPa9BRnwZh5UF4s1KTmSK0KUVLo3eff5BlQNNWDnFOouNpKfPKDnms9xynJjsMYjMaT/aFQ==",
      "dev": true,
      "dependencies": {
        "hashery": "^1.4.0",
        "hookified": "^1.15.0"
      },
      "engines": {
        "node": ">= 18"
      },
      "peerDependencies": {
        "keyv": "^5.6.0"
      }
    },
    "node_modules/@cacheable/memory/node_modules/keyv": {
      "version": "5.6.0",
      "resolved": "https://registry.npmjs.org/keyv/-/keyv-5.6.0.tgz",
      "integrity": "sha512-CYDD3SOtsHtyXeEORYRx2qBtpDJFjRTGXUtmNEMGyzYOKj1TE3tycdlho7kA1Ufx9OYWZzg52QFBGALTirzDSw==",
      "dev": true,
      "dependencies": {
        "@keyv/serialize": "^1.1.1"
      }
    },
    "node_modules/@cacheable/utils": {
      "version": "2.5.0",
      "resolved": "https://registry.npmjs.org/@cacheable/utils/-/utils-2.5.0.tgz",
      "integrity": "sha512-buipgOVDkkPXNR5+xBpDw7Zk2n1EvU7qBJCNUcL7rhQ//kfpOXPAvQ511Os0vpLYJ1pZnvudNytkQt2hst3wqA==",
      "dev": true,
      "dependencies": {
        "hashery": "^1.5.1",
        "keyv": "^5.6.0"
      }
    },
    "node_modules/@cacheable/utils/node_modules/keyv": {
      "version": "5.6.0",
      "resolved": "https://registry.npmjs.org/keyv/-/keyv-5.6.0.tgz",
      "integrity": "sha512-CYDD3SOtsHtyXeEORYRx2qBtpDJFjRTGXUtmNEMGyzYOKj1TE3tycdlho7kA1Ufx9OYWZzg52QFBGALTirzDSw==",
      "dev": true,
      "dependencies": {
        "@keyv/serialize": "^1.1.1"
      }
    },
    "node_modules/@csstools/css-parser-algorithms": {
      "version": "3.0.5",
      "resolved": "https://registry.npmjs.org/@csstools/css-parser-algorithms/-/css-parser-algorithms-3.0.5.tgz",
      "integrity": "sha512-DaDeUkXZKjdGhgYaHNJTV9pV7Y9B3b644jCLs9Upc3VeNGg6LWARAT6O+Q+/COo+2gg/bM5rhpMAtf70WqfBdQ==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/csstools"
        },
        {
          "type": "opencollective",
          "url": "https://opencollective.com/csstools"
        }
      ],
      "engines": {
        "node": ">=18"
      },
      "peerDependencies": {
        "@csstools/css-tokenizer": "^3.0.4"
      }
    },
    "node_modules/@csstools/css-syntax-patches-for-csstree": {
      "version": "1.1.17",
      "resolved": "https://registry.npmjs.org/@csstools/css-syntax-patches-for-csstree/-/css-syntax-patches-for-csstree-1.1.17.tgz",
      "integrity": "sha512-IPx9W33+t0Yt5TVb+Y7oICrThOIry0TY6GuXfSHOatxA0uiHqbzi98Gai905lpBAX1m/LH7iI96e9jcI7Dkvxw==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/csstools"
        },
        {
          "type": "opencollective",
          "url": "https://opencollective.com/csstools"
        }
      ],
      "peerDependencies": {
        "css-tree": "^3.2.1"
      },
      "peerDependenciesMeta": {
        "css-tree": {
          "optional": true
        }
      }
    },
    "node_modules/@csstools/css-tokenizer": {
      "version": "3.0.4",
      "resolved": "https://registry.npmjs.org/@csstools/css-tokenizer/-/css-tokenizer-3.0.4.tgz",
      "integrity": "sha512-Vd/9EVDiu6PPJt9yAh6roZP6El1xHrdvIVGjyBsHR0RYwNHgL7FJPyIIW4fANJNG6FtyZfvlRPpFI4ZM/lubvw==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/csstools"
        },
        {
          "type": "opencollective",
          "url": "https://opencollective.com/csstools"
        }
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@csstools/media-query-list-parser": {
      "version": "4.0.3",
      "resolved": "https://registry.npmjs.org/@csstools/media-query-list-parser/-/media-query-list-parser-4.0.3.tgz",
      "integrity": "sha512-HAYH7d3TLRHDOUQK4mZKf9k9Ph/m8Akstg66ywKR4SFAigjs3yBiUeZtFxywiTm5moZMAp/5W/ZuFnNXXYLuuQ==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/csstools"
        },
        {
          "type": "opencollective",
          "url": "https://opencollective.com/csstools"
        }
      ],
      "engines": {
        "node": ">=18"
      },
      "peerDependencies": {
        "@csstools/css-parser-algorithms": "^3.0.5",
        "@csstools/css-tokenizer": "^3.0.4"
      }
    },
    "node_modules/@csstools/selector-specificity": {
      "version": "5.0.0",
      "resolved": "https://registry.npmjs.org/@csstools/selector-specificity/-/selector-specificity-5.0.0.tgz",
      "integrity": "sha512-PCqQV3c4CoVm3kdPhyeZ07VmBRdH2EpMFA/pd9OASpOEC3aXNGoqPDAZ80D0cLpMBxnmk0+yNhGsEx31hq7Gtw==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/csstools"
        },
        {
          "type": "opencollective",
          "url": "https://opencollective.com/csstools"
        }
      ],
      "engines": {
        "node": ">=18"
      },
      "peerDependencies": {
        "postcss-selector-parser": "^7.0.0"
      }
    },
    "node_modules/@dual-bundle/import-meta-resolve": {
      "version": "4.2.1",
      "resolved": "https://registry.npmjs.org/@dual-bundle/import-meta-resolve/-/import-meta-resolve-4.2.1.tgz",
      "integrity": "sha512-id+7YRUgoUX6CgV0DtuhirQWodeeA7Lf4i2x71JS/vtA5pRb/hIGWlw+G6MeXvsM+MXrz0VAydTGElX1rAfgPg==",
      "dev": true,
      "funding": {
        "type": "github",
        "url": "https://github.com/sponsors/JounQin"
      }
    },
    "node_modules/@esbuild/aix-ppc64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/aix-ppc64/-/aix-ppc64-0.28.2.tgz",
      "integrity": "sha512-XExcO+dvLKvVtNTibSTBej1NCAbaGhWn9Ww1ZPx80qsahhPFe/8jgWP0IchNe0F3HwkU7n8ejhH8bjonqht8mQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "aix"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-arm": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-arm/-/android-arm-0.28.2.tgz",
      "integrity": "sha512-kXXoiPVVGQcnIYGOeaovwOURpniDBpSq4A03qkQ+BMQqtGG6HYap3xne9C1O1yo4TR3qxlCX5IqqmX6fFo2Lqg==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-arm64/-/android-arm64-0.28.2.tgz",
      "integrity": "sha512-5YfKeeI8qWfBZIX+u2xZC3Zlb3Os/gLS2sbEKM+I4ZOcsWmHS2WLysCcQZDAFRslDUU5Oiq44gf6PYN1vGwG5A==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-x64/-/android-x64-0.28.2.tgz",
      "integrity": "sha512-O387ite7SzUyCcy3JQX4P4bLtEA7bLLkx+esve5JHnyYfNTxcVpXZo9jhdB0lTKN44gztELTdU7nS8Nr16Fs1Q==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/darwin-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/darwin-arm64/-/darwin-arm64-0.28.2.tgz",
      "integrity": "sha512-n4KqkOQrraxHJcgjM1RvwbigfQKIKJVpM7xp+KsxiyUSrRdIXnt73VhrPAx0fV44hgfmIVKjxMN9J1t5jySVkw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/darwin-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/darwin-x64/-/darwin-x64-0.28.2.tgz",
      "integrity": "sha512-uq6suIWYP37qzGddBKPw5QEQPi6HiLGsO7UmkpfyaYNQ3D+rN6w6WfwH+nuqcGXWvawGwxOEroO4YGnFh95azw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/freebsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/freebsd-arm64/-/freebsd-arm64-0.28.2.tgz",
      "integrity": "sha512-n+I0BTSRIoy+d6RPKnEVwql5UwBJolytvY4mAOIEJorKlqgPII8ix6slVVrfZ5Tnj7glIZvloylbB/EJPMWEXw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "freebsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/freebsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/freebsd-x64/-/freebsd-x64-0.28.2.tgz",
      "integrity": "sha512-78XJTJkvPs0kz2w61301PJjXl4g7q3JqiYMZ/M/yVI73EHBrCRTgkhu9oqG7vPqq+a/yadEW8aD+agKlk5xrmg==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "freebsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-arm": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-arm/-/linux-arm-0.28.2.tgz",
      "integrity": "sha512-XlDnu2q5yoqems+xay6wSAcg9DDD7K9RLKZEBOMZm3ckNpJBvOX20tSfby8KfrrhINDyv9V2YVZKY/SpoGJI8w==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-arm64/-/linux-arm64-0.28.2.tgz",
      "integrity": "sha512-pW4AC0P3it8c7do9MVM4p51FzHzdM/TZrerurgRcHJ2WTa1VQ1CIq18xncfpBJw4ojkiZZrKW2yIBWBP92j6Ug==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-ia32": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-ia32/-/linux-ia32-0.28.2.tgz",
      "integrity": "sha512-CYbnj78HsIeA+DhgUKgFCfvNsTHFhMMrinUrMZpDXJXKN8T3XViTZ/+wtHeVxEWY8ewSzTFN+nRmSwO2tZaLUQ==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-loong64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-loong64/-/linux-loong64-0.28.2.tgz",
      "integrity": "sha512-buwkd8nsph4R+ajRvw0qM5Hja/TXQow3ptzWO2EbG/cqcIkHloRrdlBtQlshyYGTNFvfkfJ5tpPLVkY4DtsPfQ==",
      "cpu": [
        "loong64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-mips64el": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-mips64el/-/linux-mips64el-0.28.2.tgz",
      "integrity": "sha512-ZVykbDyk7519VwiNb9Lcj9m8XM6v5V9uKPvrEMkkEedVewf+0itkhahp4HDpgERXhwLRpWFypsGbG/J8s0QjJA==",
      "cpu": [
        "mips64el"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-ppc64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-ppc64/-/linux-ppc64-0.28.2.tgz",
      "integrity": "sha512-CAXl+Dtd9UUuJd8pKKdwh6MLm3MUMiqMPmhZ3tTSXPqfyQ3vDl6R5hZdZ/kYojK4ofXtdfSv1tFq8XzWx3heNQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-riscv64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-riscv64/-/linux-riscv64-0.28.2.tgz",
      "integrity": "sha512-GeXCej4IQtU1B+QlDV8W/RRvbzI3O/Stss+/bCXv4lZls5WGRtu2a+3JkA3i4qIUlMXpcHebWpF8AkJhATowuA==",
      "cpu": [
        "riscv64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-s390x": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-s390x/-/linux-s390x-0.28.2.tgz",
      "integrity": "sha512-3H1weTYZPxt/WOhByszQZybS9w5lKzUn1FDMsgEChbHWQwHYQQRfBxgCcZvPhjHfKyJjIievvMmEUawJrdY9Dg==",
      "cpu": [
        "s390x"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-x64/-/linux-x64-0.28.2.tgz",
      "integrity": "sha512-4xTZr1FUmSoQW4XIWmit3tzQrUTZM+N3P0XV8xROKYF50XfI7xeO90+1bZvNwxIufQ9hDQVRJH5YhgPVF8A/HQ==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/netbsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/netbsd-arm64/-/netbsd-arm64-0.28.2.tgz",
      "integrity": "sha512-sSATRjPeDBg3pdgHoQfoYBob11Kk1FGa9lui5RIHZCoCkJa9QKlvl3/vKz2usCmYYjs7ymJR/2Nnsqe+Hjt5nw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "netbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/netbsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/netbsd-x64/-/netbsd-x64-0.28.2.tgz",
      "integrity": "sha512-lqnzCV+mM0gIADaKihiCg6ifgfU2L3h5E33rNQBN1Y4MaVGnzryzmvvf7UHxprpQdE8hpqLolJ9Rl+SkIRDpyw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "netbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openbsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openbsd-arm64/-/openbsd-arm64-0.28.2.tgz",
      "integrity": "sha512-AL2qJILH7lNjrDmCQDvdxMfAUIv8KMNZOvrwAQ8i8//ntL9FflhOyMJ8OZSMBb8/AWXe3/5v5S20y3zCoZWKoQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "openbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openbsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openbsd-x64/-/openbsd-x64-0.28.2.tgz",
      "integrity": "sha512-QtiuPytchRyC4rwUKhexJdQKvDuZ6hWloi3igqPQNUJCS1/v9EiO3UTOXR6A3FoMo4fnAKbWJdqaIwhOzh8qEw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "openbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openharmony-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openharmony-arm64/-/openharmony-arm64-0.28.2.tgz",
      "integrity": "sha512-WkhYDmpTjLvGlScA1rwjRUmhl4k8oXR3cIbtqWmELgU/dFeHHlEllxDvdWcNJV9rbzCexB5vz8gtNewWLgCT7Q==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "openharmony"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/sunos-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/sunos-x64/-/sunos-x64-0.28.2.tgz",
      "integrity": "sha512-GPMSkTOtMnv2U2F8gxe4Io6qmVs+YKyp832Etqqxr0hFngmXQ3rzwytelm3GIn7T4VviRUlf3sOgBOiTdvaf7g==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "sunos"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-arm64/-/win32-arm64-0.28.2.tgz",
      "integrity": "sha512-PIhhEkE9uPBleRBrQEJpUn7MBnibZzbGzYWPmY3x+YoVg/95zbjB4CxPPOQ8l5tYYM4mMaCthF8/1DIfBQQyWQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-ia32": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-ia32/-/win32-ia32-0.28.2.tgz",
      "integrity": "sha512-YmJbfTlvU7Sdn9BB+4PRES4oB6pxgS37MAONj+hBr/cpXS1aBPKXxNnDbu+QCWPj0o9dgyxeq79g6c5P8KeuYA==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz",
      "integrity": "sha512-5ebpxr3nWMzrL/rnUI755Jkuee0bHL/Gq0WTF9lvcpv73wAp5eu8MfBUgWK9bhWvZjj7yX8etf/8tI8Ney695g==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@eslint-community/eslint-utils": {
      "version": "4.10.1",
      "resolved": "https://registry.npmjs.org/@eslint-community/eslint-utils/-/eslint-utils-4.10.1.tgz",
      "integrity": "sha512-cuadcxVFE8sDK6iWJbs8Sn0av2Nrh2QSGQhVlBW9AaAHqHwjWsZHT8LJ4hFGPh7ASBV2deFdM7H/DPjulmh8rg==",
      "dev": true,
      "dependencies": {
        "eslint-visitor-keys": "^3.4.3"
      },
      "engines": {
        "node": "^12.22.0 || ^14.17.0 || >=16.0.0"
      },
      "funding": {
        "url": "https://opencollective.com/eslint"
      },
      "peerDependencies": {
        "eslint": "^6.0.0 || ^7.0.0 || >=8.0.0"
      }
    },
    "node_modules/@eslint-community/eslint-utils/node_modules/eslint-visitor-keys": {
      "version": "3.4.3",
      "resolved": "https://registry.npmjs.org/eslint-visitor-keys/-/eslint-visitor-keys-3.4.3.tgz",
      "integrity": "sha512-wpc+LXeiyiisxPlEkUzU6svyS1frIO3Mgxj1fdy7Pm8Ygzguax2N3Fa/D/ag1WqbOprdI+uY6wMUl8/a2G+iag==",
      "dev": true,
      "engines": {
        "node": "^12.22.0 || ^14.17.0 || >=16.0.0"
      },
      "funding": {
        "url": "https://opencollective.com/eslint"
      }
    },
    "node_modules/@eslint-community/regexpp": {
      "version": "4.12.3",
      "resolved": "https://registry.npmjs.org/@eslint-community/regexpp/-/regexpp-4.12.3.tgz",
      "integrity": "sha512-R76UKbvsqI68DJJVTVyqFKqU98CN4+B+acxNfEA2IFarSzP0SjtKf/3+fFiXzTyv5Fj3PxLkGHe2wnVWWMxobQ==",
      "dev": true,
      "engines": {
        "node": "^12.0.0 || ^14.0.0 || >=16.0.0"
      }
    },
    "node_modules/@eslint/config-array": {
      "version": "0.21.2",
      "resolved": "https://registry.npmjs.org/@eslint/config-array/-/config-array-0.21.2.tgz",
      "integrity": "sha512-nJl2KGTlrf9GjLimgIru+V/mzgSK0ABCDQRvxw5BjURL7WfH5uoWmizbH7QB6MmnMBd8cIC9uceWnezL1VZWWw==",
      "dev": true,
      "dependencies": {
        "@eslint/object-schema": "^2.1.7",
        "debug": "^4.3.1",
        "minimatch": "^3.1.5"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      }
    },
    "node_modules/@eslint/config-helpers": {
      "version": "0.4.2",
      "resolved": "https://registry.npmjs.org/@eslint/config-helpers/-/config-helpers-0.4.2.tgz",
      "integrity": "sha512-gBrxN88gOIf3R7ja5K9slwNayVcZgK6SOUORm2uBzTeIEfeVaIhOpCtTox3P6R7o2jLFwLFTLnC7kU/RGcYEgw==",
      "dev": true,
      "dependencies": {
        "@eslint/core": "^0.17.0"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      }
    },
    "node_modules/@eslint/core": {
      "version": "0.17.0",
      "resolved": "https://registry.npmjs.org/@eslint/core/-/core-0.17.0.tgz",
      "integrity": "sha512-yL/sLrpmtDaFEiUj1osRP4TI2MDz1AddJL+jZ7KSqvBuliN4xqYY54IfdN8qD8Toa6g1iloph1fxQNkjOxrrpQ==",
      "dev": true,
      "dependencies": {
        "@types/json-schema": "^7.0.15"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      }
    },
    "node_modules/@eslint/eslintrc": {
      "version": "3.3.7",
      "resolved": "https://registry.npmjs.org/@eslint/eslintrc/-/eslintrc-3.3.7.tgz",
      "integrity": "sha512-F42g89Qd5oAWtp0k0nnSrjziAKza7w8SVT4mStc18LZMaRb4J1HQAHLCalEtDCxrTuksx7NU9qsmeLwpOfPqWw==",
      "dev": true,
      "dependencies": {
        "ajv": "^6.14.0",
        "debug": "^4.3.2",
        "espree": "^10.0.1",
        "globals": "^14.0.0",
        "ignore": "^5.2.0",
        "import-fresh": "^3.2.1",
        "js-yaml": "^4.3.2",
        "minimatch": "^3.1.5",
        "strip-json-comments": "^3.1.1"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      },
      "funding": {
        "url": "https://opencollective.com/eslint"
      }
    },
    "node_modules/@eslint/eslintrc/node_modules/globals": {
      "version": "14.0.0",
      "resolved": "https://registry.npmjs.org/globals/-/globals-14.0.0.tgz",
      "integrity": "sha512-oahGvuMGQlPw/ivIYBjVSrWAfWLBeku5tpPE2fOPLi+WHffIWbuh2tCjhyQhTBPMf5E9jDEH4FOmTYgYwbKwtQ==",
      "dev": true,
      "engines": {
        "node": ">=18"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/@eslint/js": {
      "version": "9.39.5",
      "resolved": "https://registry.npmjs.org/@eslint/js/-/js-9.39.5.tgz",
      "integrity": "sha512-QywQuszQh77pIXCsq998c8hbhSTI/azTty1Z6N53dmAudKHhy573j3yvRLsX2BSp8YpLtoCEG8E9DJe+8zUh4A==",
      "dev": true,
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      },
      "funding": {
        "url": "https://eslint.org/donate"
      }
    },
    "node_modules/@eslint/object-schema": {
      "version": "2.1.7",
      "resolved": "https://registry.npmjs.org/@eslint/object-schema/-/object-schema-2.1.7.tgz",
      "integrity": "sha512-VtAOaymWVfZcmZbp6E2mympDIHvyjXs/12LqWYjVw6qjrfF+VK+fyG33kChz3nnK+SU5/NeHOqrTEHS8sXO3OA==",
      "dev": true,
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      }
    },
    "node_modules/@eslint/plugin-kit": {
      "version": "0.4.1",
      "resolved": "https://registry.npmjs.org/@eslint/plugin-kit/-/plugin-kit-0.4.1.tgz",
      "integrity": "sha512-43/qtrDUokr7LJqoF2c3+RInu/t4zfrpYdoSDfYyhg52rwLV6TnOvdG4fXm7IkSB3wErkcmJS9iEhjVtOSEjjA==",
      "dev": true,
      "dependencies": {
        "@eslint/core": "^0.17.0",
        "levn": "^0.4.1"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      }
    },
    "node_modules/@humanfs/core": {
      "version": "0.19.2",
      "resolved": "https://registry.npmjs.org/@humanfs/core/-/core-0.19.2.tgz",
      "integrity": "sha512-UhXNm+CFMWcbChXywFwkmhqjs3PRCmcSa/hfBgLIb7oQ5HNb1wS0icWsGtSAUNgefHeI+eBrA8I1fxmbHsGdvA==",
      "dev": true,
      "dependencies": {
        "@humanfs/types": "^0.15.0"
      },
      "engines": {
        "node": ">=18.18.0"
      }
    },
    "node_modules/@humanfs/node": {
      "version": "0.16.8",
      "resolved": "https://registry.npmjs.org/@humanfs/node/-/node-0.16.8.tgz",
      "integrity": "sha512-gE1eQNZ3R++kTzFUpdGlpmy8kDZD/MLyHqDwqjkVQI0JMdI1D51sy1H958PNXYkM2rAac7e5/CnIKZrHtPh3BQ==",
      "dev": true,
      "dependencies": {
        "@humanfs/core": "^0.19.2",
        "@humanfs/types": "^0.15.0",
        "@humanwhocodes/retry": "^0.4.0"
      },
      "engines": {
        "node": ">=18.18.0"
      }
    },
    "node_modules/@humanfs/types": {
      "version": "0.15.0",
      "resolved": "https://registry.npmjs.org/@humanfs/types/-/types-0.15.0.tgz",
      "integrity": "sha512-ZZ1w0aoQkwuUuC7Yf+7sdeaNfqQiiLcSRbfI08oAxqLtpXQr9AIVX7Ay7HLDuiLYAaFPu8oBYNq/QIi9URHJ3Q==",
      "dev": true,
      "engines": {
        "node": ">=18.18.0"
      }
    },
    "node_modules/@humanwhocodes/module-importer": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/@humanwhocodes/module-importer/-/module-importer-1.0.1.tgz",
      "integrity": "sha512-bxveV4V8v5Yb4ncFTT3rPSgZBOpCkjfK0y4oVVVJwIuDVBRMDXrPyXRL988i5ap9m9bnyEEjWfm5WkBmtffLfA==",
      "dev": true,
      "engines": {
        "node": ">=12.22"
      },
      "funding": {
        "type": "github",
        "url": "https://github.com/sponsors/nzakas"
      }
    },
    "node_modules/@humanwhocodes/retry": {
      "version": "0.4.3",
      "resolved": "https://registry.npmjs.org/@humanwhocodes/retry/-/retry-0.4.3.tgz",
      "integrity": "sha512-bV0Tgo9K4hfPCek+aMAn81RppFKv2ySDQeMoSZuvTASywNTnVJCArCZE2FWqpvIatKu7VMRLWlR1EazvVhDyhQ==",
      "dev": true,
      "engines": {
        "node": ">=18.18"
      },
      "funding": {
        "type": "github",
        "url": "https://github.com/sponsors/nzakas"
      }
    },
    "node_modules/@isaacs/nonrecursive-glob-match": {
      "version": "1.1.0",
      "resolved": "https://registry.npmjs.org/@isaacs/nonrecursive-glob-match/-/nonrecursive-glob-match-1.1.0.tgz",
      "integrity": "sha512-GPm/Dbvk5RLmhRnxXIa7nTpK0xtl4E0wj0MslsuNiJ1FIROU+2+9lgUC/dgF7Ey4QCWhfEsgxilMRMCdHPfDfw==",
      "dev": true
    },
    "node_modules/@keyv/serialize": {
      "version": "1.1.1",
      "resolved": "https://registry.npmjs.org/@keyv/serialize/-/serialize-1.1.1.tgz",
      "integrity": "sha512-dXn3FZhPv0US+7dtJsIi2R+c7qWYiReoEh5zUntWCf4oSpMNib8FDhSoed6m3QyZdx5hK7iLFkYk3rNxwt8vTA==",
      "dev": true
    },
    "node_modules/@nodelib/fs.scandir": {
      "version": "2.1.5",
      "resolved": "https://registry.npmjs.org/@nodelib/fs.scandir/-/fs.scandir-2.1.5.tgz",
      "integrity": "sha512-vq24Bq3ym5HEQm2NKCr3yXDwjc7vTsEThRDnkp2DK9p1uqLR+DHurm/NOTo0KG7HYHU7eppKZj3MyqYuMBf62g==",
      "dev": true,
      "dependencies": {
        "@nodelib/fs.stat": "2.0.5",
        "run-parallel": "^1.1.9"
      },
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/@nodelib/fs.stat": {
      "version": "2.0.5",
      "resolved": "https://registry.npmjs.org/@nodelib/fs.stat/-/fs.stat-2.0.5.tgz",
      "integrity": "sha512-RkhPPp2zrqDAQA/2jNhnztcPAlv64XdhIp7a7454A5ovI7Bukxgt7MX7udwAu3zg1DcpPU0rz3VV1SeaqvY4+A==",
      "dev": true,
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/@nodelib/fs.walk": {
      "version": "1.2.8",
      "resolved": "https://registry.npmjs.org/@nodelib/fs.walk/-/fs.walk-1.2.8.tgz",
      "integrity": "sha512-oGB+UxlgWcgQkgwo8GcEGwemoTFt3FIO9ababBmaGwXIoBKZ+GTy0pP185beGg7Llih/NSHSV2XAs1lnznocSg==",
      "dev": true,
      "dependencies": {
        "@nodelib/fs.scandir": "2.1.5",
        "fastq": "^1.6.0"
      },
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/@types/estree": {
      "version": "1.0.11",
      "resolved": "https://registry.npmjs.org/@types/estree/-/estree-1.0.11.tgz",
      "integrity": "sha512-YBdNe5JcjYR0sPhJW1QIeRCmI11YhYvaRuGCs9+WCeTTb+Yhb2BE2XMe5/wAqF10FK5g3+q1PDhQABfT7aX0gg==",
      "dev": true
    },
    "node_modules/@types/json-schema": {
      "version": "7.0.15",
      "resolved": "https://registry.npmjs.org/@types/json-schema/-/json-schema-7.0.15.tgz",
      "integrity": "sha512-5+fP8P8MFNC+AyZCDxrB2pkZFPGzqQWUzpSeuuVLvm8VMcorNYavBqoFcxK8bQz4Qsbn4oUEEem4wDLfcysGHA==",
      "dev": true
    },
    "node_modules/abort-controller": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/abort-controller/-/abort-controller-3.0.0.tgz",
      "integrity": "sha512-h8lQ8tacZYnR3vNQTgibj+tODHI5/+l06Au2Pcriv/Gmet0eaj4TwWH41sO9wnHDiQsEj19q0drzdWdeAHtweg==",
      "dev": true,
      "dependencies": {
        "event-target-shim": "^5.0.0"
      },
      "engines": {
        "node": ">=6.5"
      }
    },
    "node_modules/acorn": {
      "version": "8.19.0",
      "resolved": "https://registry.npmjs.org/acorn/-/acorn-8.19.0.tgz",
      "integrity": "sha512-oJlA3XiRm7Cyk6qFD2Jn8ak9B7jSy0qy00ADO3+8dpT0LSjFihQYv4C02LFCSYJV3Q37xYwwRy5m+IpIiUzqWw==",
      "dev": true,
      "bin": {
        "acorn": "bin/acorn"
      },
      "engines": {
        "node": ">=0.4.0"
      }
    },
    "node_modules/acorn-jsx": {
      "version": "5.3.2",
      "resolved": "https://registry.npmjs.org/acorn-jsx/-/acorn-jsx-5.3.2.tgz",
      "integrity": "sha512-rq9s+JNhf0IChjtDXxllJ7g41oZk5SlXtp0LHwyA5cejwn7vKmKp4pPri6YEePv2PU65sAsegbXtIinmDFDXgQ==",
      "dev": true,
      "peerDependencies": {
        "acorn": "^6.0.0 || ^7.0.0 || ^8.0.0"
      }
    },
    "node_modules/ajv": {
      "version": "6.15.0",
      "resolved": "https://registry.npmjs.org/ajv/-/ajv-6.15.0.tgz",
      "integrity": "sha512-fgFx7Hfoq60ytK2c7DhnF8jIvzYgOMxfugjLOSMHjLIPgenqa7S7oaagATUq99mV6IYvN2tRmC0wnTYX6iPbMw==",
      "dev": true,
      "dependencies": {
        "fast-deep-equal": "^3.1.1",
        "fast-json-stable-stringify": "^2.0.0",
        "json-schema-traverse": "^0.4.1",
        "uri-js": "^4.2.2"
      },
      "funding": {
        "type": "github",
        "url": "https://github.com/sponsors/epoberezkin"
      }
    },
    "node_modules/ansi-regex": {
      "version": "5.0.1",
      "resolved": "https://registry.npmjs.org/ansi-regex/-/ansi-regex-5.0.1.tgz",
      "integrity": "sha512-quJQXlTSUGL2LH9SUXo8VwsY4soanhgo6LNSm84E1LBcE8s3O0wpdiRzyR9z/ZZJMlMWv37qOOb9pdJlMUEKFQ==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/ansi-styles": {
      "version": "4.3.0",
      "resolved": "https://registry.npmjs.org/ansi-styles/-/ansi-styles-4.3.0.tgz",
      "integrity": "sha512-zbB9rCJAT1rbjiVDb2hqKFHNYLxgtk8NURxZ3IZwD3F6NtxbXZQCnnSi1Lkx+IDohdPlFp222wVALIheZJQSEg==",
      "dev": true,
      "dependencies": {
        "color-convert": "^2.0.1"
      },
      "engines": {
        "node": ">=8"
      },
      "funding": {
        "url": "https://github.com/chalk/ansi-styles?sponsor=1"
      }
    },
    "node_modules/anymatch": {
      "version": "3.1.3",
      "resolved": "https://registry.npmjs.org/anymatch/-/anymatch-3.1.3.tgz",
      "integrity": "sha512-KMReFUr0B4t+D+OBkjR3KYqvocp2XaSzO55UcB6mgQMd3KbcE+mWTyvVV7D/zsdEbNnV6acZUutkiHQXvTr1Rw==",
      "dev": true,
      "license": "ISC",
      "dependencies": {
        "normalize-path": "^3.0.0",
        "picomatch": "^2.0.4"
      },
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/archiver": {
      "version": "7.0.1",
      "resolved": "https://registry.npmjs.org/archiver/-/archiver-7.0.1.tgz",
      "integrity": "sha512-ZcbTaIqJOfCc03QwD468Unz/5Ir8ATtvAHsK+FdXbDIbGfihqh9mrvdcYunQzqn4HrvWWaFyaxJhGZagaJJpPQ==",
      "dev": true,
      "dependencies": {
        "archiver-utils": "^5.0.2",
        "async": "^3.2.4",
        "buffer-crc32": "^1.0.0",
        "readable-stream": "^4.0.0",
        "readdir-glob": "^1.1.2",
        "tar-stream": "^3.0.0",
        "zip-stream": "^6.0.1"
      },
      "engines": {
        "node": ">= 14"
      }
    },
    "node_modules/archiver-utils": {
      "version": "5.0.2",
      "resolved": "https://registry.npmjs.org/archiver-utils/-/archiver-utils-5.0.2.tgz",
      "integrity": "sha512-wuLJMmIBQYCsGZgYLTy5FIB2pF6Lfb6cXMSF8Qywwk3t20zWnAi7zLcQFdKQmIB8wyZpY5ER38x08GbwtR2cLA==",
      "dev": true,
      "dependencies": {
        "glob": "^10.0.0",
        "graceful-fs": "^4.2.0",
        "is-stream": "^2.0.1",
        "lazystream": "^1.0.0",
        "lodash": "^4.17.15",
        "normalize-path": "^3.0.0",
        "readable-stream": "^4.0.0"
      },
      "engines": {
        "node": ">= 14"
      }
    },
    "node_modules/argparse": {
      "version": "2.0.1",
      "resolved": "https://registry.npmjs.org/argparse/-/argparse-2.0.1.tgz",
      "integrity": "sha512-8+9WqebbFzpX9OR+Wa6O29asIogeRMzcGtAINdpMHHyAg10f05aSFVBbcEqGf/PXw1EjAZ+q2/bEBg3DvurK3Q==",
      "dev": true
    },
    "node_modules/array-union": {
      "version": "2.1.0",
      "resolved": "https://registry.npmjs.org/array-union/-/array-union-2.1.0.tgz",
      "integrity": "sha512-HGyxoOTYUyCM6stUe6EJgnd4EoewAI7zMdfqO+kGjnlZmBDz/cR5pf8r/cR4Wq60sL/p0IkcjUEEPwS3GFrIyw==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/astral-regex": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/astral-regex/-/astral-regex-2.0.0.tgz",
      "integrity": "sha512-Z7tMw1ytTXt5jqMcOP+OQteU1VuNK9Y02uuJtKQ1Sv69jXQKKg5cibLwGJow8yzZP+eAc18EmLGPal0bp36rvQ==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/async": {
      "version": "3.2.6",
      "resolved": "https://registry.npmjs.org/async/-/async-3.2.6.tgz",
      "integrity": "sha512-htCUDlxyyCLMgaM3xXg0C0LW2xqfuQ6p05pCEIsXuyQ+a1koYKTuBMzRNwmybfLgvJDMd0r1LTn4+E0Ti6C2AA==",
      "dev": true
    },
    "node_modules/b4a": {
      "version": "1.9.0",
      "resolved": "https://registry.npmjs.org/b4a/-/b4a-1.9.0.tgz",
      "integrity": "sha512-dpfcF9fDNR6++cthXR67iyhgqWy9CBouAvIWhIntzBG6cvK/cnIPiZQjBwi/ZqjjBEDGfoNDtmB0kTjroOJ3pQ==",
      "dev": true,
      "peerDependencies": {
        "react-native-b4a": "*"
      },
      "peerDependenciesMeta": {
        "react-native-b4a": {
          "optional": true
        }
      }
    },
    "node_modules/balanced-match": {
      "version": "4.0.4",
      "resolved": "https://registry.npmjs.org/balanced-match/-/balanced-match-4.0.4.tgz",
      "integrity": "sha512-BLrgEcRTwX2o6gGxGOCNyMvGSp35YofuYzw9h1IMTRmKqttAZZVU67bdb9Pr2vUHA8+j3i2tJfjO6C6+4myGTA==",
      "dev": true,
      "engines": {
        "node": "18 || 20 || >=22"
      }
    },
    "node_modules/bare-buffer": {
      "version": "3.7.3",
      "resolved": "https://registry.npmjs.org/bare-buffer/-/bare-buffer-3.7.3.tgz",
      "integrity": "sha512-77owW16RX6YgdOzddHtM0oGz8wsd0/F9k/0coz6TPmjUHnr/9FwWODVMNKwyYWM/a/ESdTum855nfQxnsKUygA==",
      "dev": true,
      "engines": {
        "bare": ">=1.20.0"
      }
    },
    "node_modules/bare-events": {
      "version": "2.9.2",
      "resolved": "https://registry.npmjs.org/bare-events/-/bare-events-2.9.2.tgz",
      "integrity": "sha512-AIPKioV7/Y/8KfZ3AAhjPJxLLbY49S64Ym5DakZlUg75qQiTgUq9hEJoEwa4eUezPUlXRy/i5NpsKvo9jgKmoA==",
      "dev": true,
      "peerDependencies": {
        "bare-abort-controller": "*"
      },
      "peerDependenciesMeta": {
        "bare-abort-controller": {
          "optional": true
        }
      }
    },
    "node_modules/bare-fs": {
      "version": "4.8.7",
      "resolved": "https://registry.npmjs.org/bare-fs/-/bare-fs-4.8.7.tgz",
      "integrity": "sha512-bNBjq+x9Wezp3risJs7TaPH3jjVnyFmmSSxfpES8tp9xjvL4t6Bk9v2nC+xm5lfxJeDzChK7NBryK+JciM/pfQ==",
      "dev": true,
      "dependencies": {
        "bare-events": "^2.5.4",
        "bare-path": "^3.0.0",
        "bare-stream": "^2.6.4",
        "bare-url": "^2.2.2",
        "fast-fifo": "^1.3.2"
      },
      "engines": {
        "bare": ">=1.28.0"
      },
      "peerDependencies": {
        "bare-buffer": "*"
      },
      "peerDependenciesMeta": {
        "bare-buffer": {
          "optional": true
        }
      }
    },
    "node_modules/bare-path": {
      "version": "3.1.3",
      "resolved": "https://registry.npmjs.org/bare-path/-/bare-path-3.1.3.tgz",
      "integrity": "sha512-8r+FVU/o4zcFmpCDqbqAYhHHbtXPP+cyZKo7DRGRWc7OLlNs4TMaSQEpXL/sIdzyEG0M7RHw4B7xYMGrTc+qrg==",
      "dev": true
    },
    "node_modules/bare-stream": {
      "version": "2.13.4",
      "resolved": "https://registry.npmjs.org/bare-stream/-/bare-stream-2.13.4.tgz",
      "integrity": "sha512-PcrQ8lVLbiJscNm1Kez+Yp4Gy4AHGcN1lzwjvf5NybWen7VvEgUfyfnXYJ2zNqWnzOfCb1Abq6lH8ti0syQszA==",
      "dev": true,
      "dependencies": {
        "b4a": "^1.8.1",
        "streamx": "^2.25.0",
        "teex": "^1.0.1"
      },
      "peerDependencies": {
        "bare-abort-controller": "*",
        "bare-buffer": "*",
        "bare-events": "*"
      },
      "peerDependenciesMeta": {
        "bare-abort-controller": {
          "optional": true
        },
        "bare-buffer": {
          "optional": true
        },
        "bare-events": {
          "optional": true
        }
      }
    },
    "node_modules/bare-url": {
      "version": "2.5.8",
      "resolved": "https://registry.npmjs.org/bare-url/-/bare-url-2.5.8.tgz",
      "integrity": "sha512-G5KTe5Bj6z5pqIxcn3lWlIFIv0rkXbccx0T0Xuf7t4RapfSWvFlcVbrwYXxFZ00PC4lp57OCIk6uXP/r3GbpDw==",
      "dev": true,
      "dependencies": {
        "bare-buffer": "^3.0.0",
        "bare-path": "^3.0.0"
      }
    },
    "node_modules/base64-js": {
      "version": "1.5.1",
      "resolved": "https://registry.npmjs.org/base64-js/-/base64-js-1.5.1.tgz",
      "integrity": "sha512-AKpaYlHn8t4SVbOHCy+b5+KKgvR4vrsD8vbvrbiQJps7fKDTkjkDry6ji0rUJjC0kzbNePLwzxq8iypo41qeWA==",
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/feross"
        },
        {
          "type": "patreon",
          "url": "https://www.patreon.com/feross"
        },
        {
          "type": "consulting",
          "url": "https://feross.org/support"
        }
      ]
    },
    "node_modules/binary-extensions": {
      "version": "2.3.0",
      "resolved": "https://registry.npmjs.org/binary-extensions/-/binary-extensions-2.3.0.tgz",
      "integrity": "sha512-Ceh+7ox5qe7LJuLHoY0feh3pHuUDHAcRUeyL2VYghZwfpkNIy/+8Ocg0a3UuSoYzavmylwuLWQOf3hl0jjMMIw==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=8"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/brace-expansion": {
      "version": "5.1.0",
      "resolved": "https://registry.npmjs.org/brace-expansion/-/brace-expansion-5.1.0.tgz",
      "integrity": "sha512-aa11Dv491GKnYqxaul3aRJ0szew7yMJMfZPnqD44NjGrZXoj62l41OEDDpdpC4eE2P88vBFfLuSyRhpG91NUvg==",
      "dev": true,
      "dependencies": {
        "balanced-match": "^4.0.2"
      },
      "engines": {
        "node": "20 || >=22"
      }
    },
    "node_modules/braces": {
      "version": "3.0.3",
      "resolved": "https://registry.npmjs.org/braces/-/braces-3.0.3.tgz",
      "integrity": "sha512-yQbXgO/OSZVD2IsiLlro+7Hf6Q18EJrKSEsdoMzKePKXct3gvD8oLcOQdIzGupr5Fj+EDe8gO/lxc1BzfMpxvA==",
      "dev": true,
      "dependencies": {
        "fill-range": "^7.1.1"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/buffer": {
      "version": "6.0.3",
      "resolved": "https://registry.npmjs.org/buffer/-/buffer-6.0.3.tgz",
      "integrity": "sha512-FTiCpNxtwiZZHEZbcbTIcZjERVICn9yq/pDFkTl95/AxzD1naBctN7YO68riM/gLSDY7sdrMby8hofADYuuqOA==",
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/feross"
        },
        {
          "type": "patreon",
          "url": "https://www.patreon.com/feross"
        },
        {
          "type": "consulting",
          "url": "https://feross.org/support"
        }
      ],
      "dependencies": {
        "base64-js": "^1.3.1",
        "ieee754": "^1.2.1"
      }
    },
    "node_modules/buffer-crc32": {
      "version": "1.0.0",
      "resolved": "https://registry.npmjs.org/buffer-crc32/-/buffer-crc32-1.0.0.tgz",
      "integrity": "sha512-Db1SbgBS/fg/392AblrMJk97KggmvYhr4pB5ZIMTWtaivCPMWLkmb7m21cJvpvgK+J3nsU2CmmixNBZx4vFj/w==",
      "dev": true,
      "engines": {
        "node": ">=8.0.0"
      }
    },
    "node_modules/cacheable": {
      "version": "2.5.0",
      "resolved": "https://registry.npmjs.org/cacheable/-/cacheable-2.5.0.tgz",
      "integrity": "sha512-60cyAOytib/OzBw1JNSoSV/boK1AtHryDIjvVBk7XbN4ugfkM3+Sry7fEjNgPMGgOjuaZPAp8ruZ0Cxafwyq9g==",
      "dev": true,
      "dependencies": {
        "@cacheable/memory": "^2.2.0",
        "@cacheable/utils": "^2.5.0",
        "hookified": "^1.15.0",
        "keyv": "^5.6.0",
        "qified": "^0.10.1"
      }
    },
    "node_modules/cacheable/node_modules/keyv": {
      "version": "5.6.0",
      "resolved": "https://registry.npmjs.org/keyv/-/keyv-5.6.0.tgz",
      "integrity": "sha512-CYDD3SOtsHtyXeEORYRx2qBtpDJFjRTGXUtmNEMGyzYOKj1TE3tycdlho7kA1Ufx9OYWZzg52QFBGALTirzDSw==",
      "dev": true,
      "dependencies": {
        "@keyv/serialize": "^1.1.1"
      }
    },
    "node_modules/callsites": {
      "version": "3.1.0",
      "resolved": "https://registry.npmjs.org/callsites/-/callsites-3.1.0.tgz",
      "integrity": "sha512-P8BjAsXvZS+VIDUI11hHCQEv74YT67YUi5JJFNWIqL235sBmjX4+qx9Muvls5ivyNENctx46xQLQ3aTuE7ssaQ==",
      "dev": true,
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/chalk": {
      "version": "4.1.2",
      "resolved": "https://registry.npmjs.org/chalk/-/chalk-4.1.2.tgz",
      "integrity": "sha512-oKnbhFyRIXpUuez8iBMmyEa4nbj4IOQyuhc/wy9kY7/WVPcwIO9VA668Pu8RkO7+0G76SLROeyw9CpQ061i4mA==",
      "dev": true,
      "dependencies": {
        "ansi-styles": "^4.1.0",
        "supports-color": "^7.1.0"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/chalk/chalk?sponsor=1"
      }
    },
    "node_modules/chokidar": {
      "version": "3.6.0",
      "resolved": "https://registry.npmjs.org/chokidar/-/chokidar-3.6.0.tgz",
      "integrity": "sha512-7VT13fmjotKpGipCW9JEQAusEPE+Ei8nl6/g4FBAmIm0GOOLMua9NDDo/DWp0ZAxCr3cPq5ZpBqmPAQgDda2Pw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "anymatch": "~3.1.2",
        "braces": "~3.0.2",
        "glob-parent": "~5.1.2",
        "is-binary-path": "~2.1.0",
        "is-glob": "~4.0.1",
        "normalize-path": "~3.0.0",
        "readdirp": "~3.6.0"
      },
      "engines": {
        "node": ">= 8.10.0"
      },
      "funding": {
        "url": "https://paulmillr.com/funding/"
      },
      "optionalDependencies": {
        "fsevents": "~2.3.2"
      }
    },
    "node_modules/chokidar/node_modules/glob-parent": {
      "version": "5.1.2",
      "resolved": "https://registry.npmjs.org/glob-parent/-/glob-parent-5.1.2.tgz",
      "integrity": "sha512-AOIgSQCepiJYwP3ARnGx+5VnTu2HBYdzbGP45eLw1vr3zB3vZLeyed1sC9hnbcOc9/SrMyM5RPQrkGz4aS9Zow==",
      "dev": true,
      "license": "ISC",
      "dependencies": {
        "is-glob": "^4.0.1"
      },
      "engines": {
        "node": ">= 6"
      }
    },
    "node_modules/color-convert": {
      "version": "2.0.1",
      "resolved": "https://registry.npmjs.org/color-convert/-/color-convert-2.0.1.tgz",
      "integrity": "sha512-RRECPsj7iu/xb5oKYcsFHSppFNnsj/52OVTRKb4zP5onXwVF3zVmmToNcOfGC+CRDpfK/U584fMg38ZHCaElKQ==",
      "dev": true,
      "dependencies": {
        "color-name": "~1.1.4"
      },
      "engines": {
        "node": ">=7.0.0"
      }
    },
    "node_modules/color-name": {
      "version": "1.1.4",
      "resolved": "https://registry.npmjs.org/color-name/-/color-name-1.1.4.tgz",
      "integrity": "sha512-dOy+3AuW3a2wNbZHIuMZpTcgjGuLU/uBL/ubcZF9OXbDo8ff4O8yVp5Bf0efS8uEoYo5q4Fx7dY9OgQGXgAsQA==",
      "dev": true
    },
    "node_modules/colord": {
      "version": "2.14.1",
      "resolved": "https://registry.npmjs.org/colord/-/colord-2.14.1.tgz",
      "integrity": "sha512-oAnRdUZtIoONz9y5JZEM/Ogg4m/eYIvpCvzFZIFOPfraLqVYTmevf61yeIhcLq/9EXztGOwF4O36pCu143BqGw==",
      "dev": true
    },
    "node_modules/compress-commons": {
      "version": "6.0.2",
      "resolved": "https://registry.npmjs.org/compress-commons/-/compress-commons-6.0.2.tgz",
      "integrity": "sha512-6FqVXeETqWPoGcfzrXb37E50NP0LXT8kAMu5ooZayhWWdgEY4lBEEcbQNXtkuKQsGduxiIcI4gOTsxTmuq/bSg==",
      "dev": true,
      "dependencies": {
        "crc-32": "^1.2.0",
        "crc32-stream": "^6.0.0",
        "is-stream": "^2.0.1",
        "normalize-path": "^3.0.0",
        "readable-stream": "^4.0.0"
      },
      "engines": {
        "node": ">= 14"
      }
    },
    "node_modules/core-util-is": {
      "version": "1.0.3",
      "resolved": "https://registry.npmjs.org/core-util-is/-/core-util-is-1.0.3.tgz",
      "integrity": "sha512-ZQBvi1DcpJ4GDqanjucZ2Hj3wEO5pZDS89BWbkcrvdxksJorwUDDZamX9ldFkp9aw2lmBDLgkObEA4DWNJ9FYQ==",
      "dev": true
    },
    "node_modules/cosmiconfig": {
      "version": "9.0.2",
      "resolved": "https://registry.npmjs.org/cosmiconfig/-/cosmiconfig-9.0.2.tgz",
      "integrity": "sha512-gtTZxTDau1wL7Y7zifc2dd8jHSK/k6BTx/2Xp/BpdlAdnlYWFVt7qhJqgwi7637yRwRQ3qL4ZidbB4I8tA5VOg==",
      "dev": true,
      "dependencies": {
        "env-paths": "^2.2.1",
        "import-fresh": "^3.3.0",
        "js-yaml": "^4.1.0",
        "parse-json": "^5.2.0"
      },
      "engines": {
        "node": ">=14"
      },
      "funding": {
        "url": "https://github.com/sponsors/d-fischer"
      },
      "peerDependencies": {
        "typescript": ">=4.9.5"
      },
      "peerDependenciesMeta": {
        "typescript": {
          "optional": true
        }
      }
    },
    "node_modules/crc-32": {
      "version": "1.2.2",
      "resolved": "https://registry.npmjs.org/crc-32/-/crc-32-1.2.2.tgz",
      "integrity": "sha512-ROmzCKrTnOwybPcJApAA6WBWij23HVfGVNKqqrZpuyZOHqK2CwHSvpGuyt/UNNvaIjEd8X5IFGp4Mh+Ie1IHJQ==",
      "dev": true,
      "bin": {
        "crc32": "bin/crc32.njs"
      },
      "engines": {
        "node": ">=0.8"
      }
    },
    "node_modules/crc32-stream": {
      "version": "6.0.0",
      "resolved": "https://registry.npmjs.org/crc32-stream/-/crc32-stream-6.0.0.tgz",
      "integrity": "sha512-piICUB6ei4IlTv1+653yq5+KoqfBYmj9bw6LqXoOneTMDXk5nM1qt12mFW1caG3LlJXEKW1Bp0WggEmIfQB34g==",
      "dev": true,
      "dependencies": {
        "crc-32": "^1.2.0",
        "readable-stream": "^4.0.0"
      },
      "engines": {
        "node": ">= 14"
      }
    },
    "node_modules/cross-spawn": {
      "version": "7.1.2",
      "resolved": "https://registry.npmjs.org/cross-spawn/-/cross-spawn-7.1.2.tgz",
      "integrity": "sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "path-key": "^3.1.0",
        "shebang-command": "^2.0.0",
        "which": "^2.0.1"
      },
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/css-functions-list": {
      "version": "3.3.3",
      "resolved": "https://registry.npmjs.org/css-functions-list/-/css-functions-list-3.3.3.tgz",
      "integrity": "sha512-8HFEBPKhOpJPEPu70wJJetjKta86Gw9+CCyCnB3sui2qQfOvRyqBy4IKLKKAwdMpWb2lHXWk9Wb4Z6AmaUT1Pg==",
      "dev": true,
      "engines": {
        "node": ">=12"
      }
    },
    "node_modules/css-tree": {
      "version": "3.2.1",
      "resolved": "https://registry.npmjs.org/css-tree/-/css-tree-3.2.1.tgz",
      "integrity": "sha512-X7sjQzceUhu1u7Y/ylrRZFU2FS6LRiFVp6rKLPg23y3x3c3DOKAwuXGDp+PAGjh6CSnCjYeAul8pcT8bAl+lSA==",
      "dev": true,
      "dependencies": {
        "mdn-data": "2.27.1",
        "source-map-js": "^1.2.1"
      },
      "engines": {
        "node": "^10 || ^12.20.0 || ^14.13.0 || >=15.0.0"
      }
    },
    "node_modules/debug": {
      "version": "4.4.3",
      "resolved": "https://registry.npmjs.org/debug/-/debug-4.4.3.tgz",
      "integrity": "sha512-RGwwWnwQvkVfavKVt22FGLw+xYSdzARwm0ru6DhTVA3umU5hZc28V3kO4stgYryrTlLpuvgI9GiijltAjNbcqA==",
      "dev": true,
      "dependencies": {
        "ms": "^2.1.3"
      },
      "engines": {
        "node": ">=6.0"
      },
      "peerDependenciesMeta": {
        "supports-color": {
          "optional": true
        }
      }
    },
    "node_modules/deep-is": {
      "version": "0.1.4",
      "resolved": "https://registry.npmjs.org/deep-is/-/deep-is-0.1.4.tgz",
      "integrity": "sha512-oIPzksmTg4/MriiaYGO+okXDT7ztn/w3Eptv/+gSIdMdKsJo0u4CfYNFJPy+4SKMuCqGw2wxnA+URMg3t8a/bQ==",
      "dev": true
    },
    "node_modules/dir-glob": {
      "version": "3.0.1",
      "resolved": "https://registry.npmjs.org/dir-glob/-/dir-glob-3.0.1.tgz",
      "integrity": "sha512-WkrWp9GR4KXfKGYzOLmTuGVi1UWFfws377n9cc55/tb6DuqyF6pcQ5AbiHEshaDpY9v6oaSr2XCDidGmMwdzIA==",
      "dev": true,
      "dependencies": {
        "path-type": "^4.0.0"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/emoji-regex": {
      "version": "8.0.0",
      "resolved": "https://registry.npmjs.org/emoji-regex/-/emoji-regex-8.0.0.tgz",
      "integrity": "sha512-MSjYzcWNOA0ewAHpz0MxpYFvwg6yjy1NG3xteoqz644VCo/RPgnr1/GGt+ic3iJTzQ8Eu3TdM14SawnVUmGE6A==",
      "dev": true
    },
    "node_modules/env-paths": {
      "version": "2.2.1",
      "resolved": "https://registry.npmjs.org/env-paths/-/env-paths-2.2.1.tgz",
      "integrity": "sha512-+h1lkLKhZMTYjog1VEpJNG7NZJWcuc2DDk/qsqSTRRCOXiLjeQ1d1/udrUGhqMxUgAlwKNZ0cf2uqan5GLuS2A==",
      "dev": true,
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/error-ex": {
      "version": "1.3.4",
      "resolved": "https://registry.npmjs.org/error-ex/-/error-ex-1.3.4.tgz",
      "integrity": "sha512-sqQamAnR14VgCr1A618A3sGrygcpK+HEbenA/HiEAkkUwcZIIB/tgWqHFxWgOyDh4nB4JCRimh79dR5Ywc9MDQ==",
      "dev": true,
      "dependencies": {
        "is-arrayish": "^0.2.1"
      }
    },
    "node_modules/esbuild": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/esbuild/-/esbuild-0.28.2.tgz",
      "integrity": "sha512-HKVLS8dvII+xoKW9kmqxbRKrnWEXfJJr/FZhhJmiqIB0e053QNYFqOBouTMO/k5sID4MvCiUCvv8b9M4h32wIA==",
      "dev": true,
      "hasInstallScript": true,
      "bin": {
        "esbuild": "bin/esbuild"
      },
      "engines": {
        "node": ">=18"
      },
      "optionalDependencies": {
        "@esbuild/aix-ppc64": "0.28.2",
        "@esbuild/android-arm": "0.28.2",
        "@esbuild/android-arm64": "0.28.2",
        "@esbuild/android-x64": "0.28.2",
        "@esbuild/darwin-arm64": "0.28.2",
        "@esbuild/darwin-x64": "0.28.2",
        "@esbuild/freebsd-arm64": "0.28.2",
        "@esbuild/freebsd-x64": "0.28.2",
        "@esbuild/linux-arm": "0.28.2",
        "@esbuild/linux-arm64": "0.28.2",
        "@esbuild/linux-ia32": "0.28.2",
        "@esbuild/linux-loong64": "0.28.2",
        "@esbuild/linux-mips64el": "0.28.2",
        "@esbuild/linux-ppc64": "0.28.2",
        "@esbuild/linux-riscv64": "0.28.2",
        "@esbuild/linux-s390x": "0.28.2",
        "@esbuild/linux-x64": "0.28.2",
        "@esbuild/netbsd-arm64": "0.28.2",
        "@esbuild/netbsd-x64": "0.28.2",
        "@esbuild/openbsd-arm64": "0.28.2",
        "@esbuild/openbsd-x64": "0.28.2",
        "@esbuild/openharmony-arm64": "0.28.2",
        "@esbuild/sunos-x64": "0.28.2",
        "@esbuild/win32-arm64": "0.28.2",
        "@esbuild/win32-ia32": "0.28.2",
        "@esbuild/win32-x64": "0.28.2"
      }
    },
    "node_modules/escape-string-regexp": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/escape-string-regexp/-/escape-string-regexp-4.0.0.tgz",
      "integrity": "sha512-TtpcNJ3XAzx3Gq8sWRzJaVajRs0uVxA2YAkdb1jm2YkPz4G6egUFAyA3n5vtEIZefPk5Wa4UXbKuS5fKkJWdgA==",
      "dev": true,
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/eslint": {
      "version": "9.39.5",
      "resolved": "https://registry.npmjs.org/eslint/-/eslint-9.39.5.tgz",
      "integrity": "sha512-DgZS62aPLXKlnxILS/AYCoRvHaZeXceIzlXPkkGGzJWSow1aEk0lbTlxUSlyjC8jcaKxAdOnTDz+o1JFSBsyjw==",
      "deprecated": "This version is no longer supported. Please see https://eslint.org/version-support for other options.",
      "dev": true,
      "dependencies": {
        "@eslint-community/eslint-utils": "^4.8.0",
        "@eslint-community/regexpp": "^4.12.1",
        "@eslint/config-array": "^0.21.2",
        "@eslint/config-helpers": "^0.4.2",
        "@eslint/core": "^0.17.0",
        "@eslint/eslintrc": "^3.3.6",
        "@eslint/js": "9.39.5",
        "@eslint/plugin-kit": "^0.4.1",
        "@humanfs/node": "^0.16.6",
        "@humanwhocodes/module-importer": "^1.0.1",
        "@humanwhocodes/retry": "^0.4.2",
        "@types/estree": "^1.0.6",
        "ajv": "^6.14.0",
        "chalk": "^4.0.0",
        "cross-spawn": "^7.0.6",
        "debug": "^4.3.2",
        "escape-string-regexp": "^4.0.0",
        "eslint-scope": "^8.4.0",
        "eslint-visitor-keys": "^4.2.1",
        "espree": "^10.4.0",
        "esquery": "^1.5.0",
        "esutils": "^2.0.2",
        "fast-deep-equal": "^3.1.3",
        "file-entry-cache": "^8.0.0",
        "find-up": "^5.0.0",
        "glob-parent": "^6.0.2",
        "ignore": "^5.2.0",
        "imurmurhash": "^0.1.4",
        "is-glob": "^4.0.0",
        "json-stable-stringify-without-jsonify": "^1.0.1",
        "lodash.merge": "^4.6.2",
        "minimatch": "^3.1.5",
        "natural-compare": "^1.4.0",
        "optionator": "^0.9.3"
      },
      "bin": {
        "eslint": "bin/eslint.js"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      },
      "funding": {
        "url": "https://eslint.org/donate"
      },
      "peerDependencies": {
        "jiti": "*"
      },
      "peerDependenciesMeta": {
        "jiti": {
          "optional": true
        }
      }
    },
    "node_modules/eslint-scope": {
      "version": "8.4.0",
      "resolved": "https://registry.npmjs.org/eslint-scope/-/eslint-scope-8.4.0.tgz",
      "integrity": "sha512-sNXOfKCn74rt8RICKMvJS7XKV/Xk9kA7DyJr8mJik3S7Cwgy3qlkkmyS2uQB3jiJg6VNdZd/pDBJu0nvG2NlTg==",
      "dev": true,
      "dependencies": {
        "esrecurse": "^4.3.0",
        "estraverse": "^5.2.0"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      },
      "funding": {
        "url": "https://opencollective.com/eslint"
      }
    },
    "node_modules/eslint-visitor-keys": {
      "version": "4.2.1",
      "resolved": "https://registry.npmjs.org/eslint-visitor-keys/-/eslint-visitor-keys-4.2.1.tgz",
      "integrity": "sha512-Uhdk5sfqcee/9H/rCOJikYz67o0a2Tw2hGRPOG2Y1R2dg7brRe1uG0yaNQDHu+TO/uQPF/5eCapvYSmHUjt7JQ==",
      "dev": true,
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      },
      "funding": {
        "url": "https://opencollective.com/eslint"
      }
    },
    "node_modules/espree": {
      "version": "10.4.0",
      "resolved": "https://registry.npmjs.org/espree/-/espree-10.4.0.tgz",
      "integrity": "sha512-j6PAQ2uUr79PZhBjP5C5fhl8e39FmRnOjsD5lGnWrFU8i2G776tBK7+nP8KuQUTTyAZUwfQqXAgrVH5MbH9CYQ==",
      "dev": true,
      "dependencies": {
        "acorn": "^8.15.0",
        "acorn-jsx": "^5.3.2",
        "eslint-visitor-keys": "^4.2.1"
      },
      "engines": {
        "node": "^18.18.0 || ^20.9.0 || >=21.1.0"
      },
      "funding": {
        "url": "https://opencollective.com/eslint"
      }
    },
    "node_modules/esquery": {
      "version": "1.7.0",
      "resolved": "https://registry.npmjs.org/esquery/-/esquery-1.7.0.tgz",
      "integrity": "sha512-Ap6G0WQwcU/LHsvLwON1fAQX9Zp0A2Y6Y/cJBl9r/JbW90Zyg4/zbG6zzKa2OTALELarYHmKu0GhpM5EO+7T0g==",
      "dev": true,
      "dependencies": {
        "estraverse": "^5.1.0"
      },
      "engines": {
        "node": ">=0.10"
      }
    },
    "node_modules/esrecurse": {
      "version": "4.3.0",
      "resolved": "https://registry.npmjs.org/esrecurse/-/esrecurse-4.3.0.tgz",
      "integrity": "sha512-KmfKL3b6G+RXvP8N1vr3Tq1kL/oCFgn2NYXEtqP8/L3pKapUA4G8cFVaoF3SU323CD4XypR/ffioHmkti6/Tag==",
      "dev": true,
      "dependencies": {
        "estraverse": "^5.2.0"
      },
      "engines": {
        "node": ">=4.0"
      }
    },
    "node_modules/estraverse": {
      "version": "5.3.0",
      "resolved": "https://registry.npmjs.org/estraverse/-/estraverse-5.3.0.tgz",
      "integrity": "sha512-MMdARuVEQziNTeJD8DgMqmhwR11BRQ/cBP+pLtYdSTnf3MIO8fFeiINEbX36ZdNlfU/7A9f3gUw49B3oQsvwBA==",
      "dev": true,
      "engines": {
        "node": ">=4.0"
      }
    },
    "node_modules/esutils": {
      "version": "2.0.3",
      "resolved": "https://registry.npmjs.org/esutils/-/esutils-2.0.3.tgz",
      "integrity": "sha512-kVscqXk4OCp68SZ0dkgEKVi6/8ij300KBWTJq32P/dYeWTSwK41WyTxalN1eRmA5Z9UU/LX9D7FWSmV9SAYx6g==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/event-target-shim": {
      "version": "5.0.1",
      "resolved": "https://registry.npmjs.org/event-target-shim/-/event-target-shim-5.0.1.tgz",
      "integrity": "sha512-i/2XbnSz/uxRCU6+NdVJgKWDTM427+MqYbkQzD321DuCQJUqOuJKIA0IM2+W2xtYHdKOmZ4dR6fExsd4SXL+WQ==",
      "dev": true,
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/events": {
      "version": "3.3.0",
      "resolved": "https://registry.npmjs.org/events/-/events-3.3.0.tgz",
      "integrity": "sha512-mQw+2fkQbALzQ7V0MY0IqdnXNOeTtP4r0lN9z7AAawCXgqea7bDii20AYrIBrFd/Hx0M2Ocz6S111CaFkUcb0Q==",
      "dev": true,
      "engines": {
        "node": ">=0.8.x"
      }
    },
    "node_modules/events-universal": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/events-universal/-/events-universal-1.0.1.tgz",
      "integrity": "sha512-LUd5euvbMLpwOF8m6ivPCbhQeSiYVNb8Vs0fQ8QjXo0JTkEHpz8pxdQf0gStltaPpw0Cca8b39KxvK9cfKRiAw==",
      "dev": true,
      "dependencies": {
        "bare-events": "^2.7.0"
      }
    },
    "node_modules/fast-deep-equal": {
      "version": "3.1.3",
      "resolved": "https://registry.npmjs.org/fast-deep-equal/-/fast-deep-equal-3.1.3.tgz",
      "integrity": "sha512-f3qQ9oQy9j2AhBe/H9VC91wLmKBCCU/gDOnKNAYG5hswO7BLKj09Hc5HYNz9cGI++xlpDCIgDaitVs03ATR84Q==",
      "dev": true
    },
    "node_modules/fast-fifo": {
      "version": "1.3.2",
      "resolved": "https://registry.npmjs.org/fast-fifo/-/fast-fifo-1.3.2.tgz",
      "integrity": "sha512-/d9sfos4yxzpwkDkuN7k2SqFKtYNmCTzgfEpz82x34IM9/zc8KGxQoXg1liNC/izpRM/MBdt44Nmx41ZWqk+FQ==",
      "dev": true
    },
    "node_modules/fast-glob": {
      "version": "3.3.3",
      "resolved": "https://registry.npmjs.org/fast-glob/-/fast-glob-3.3.3.tgz",
      "integrity": "sha512-7MptL8U0cqcFdzIzwOTHoilX9x5BrNqye7Z/LuC7kCMRio1EMSyqRK3BEAUD7sXRq4iT4AzTVuZdhgQ2TCvYLg==",
      "dev": true,
      "dependencies": {
        "@nodelib/fs.stat": "^2.0.2",
        "@nodelib/fs.walk": "^1.2.3",
        "glob-parent": "^5.1.2",
        "merge2": "^1.3.0",
        "micromatch": "^4.0.8"
      },
      "engines": {
        "node": ">=8.6.0"
      }
    },
    "node_modules/fast-glob/node_modules/glob-parent": {
      "version": "5.1.2",
      "resolved": "https://registry.npmjs.org/glob-parent/-/glob-parent-5.1.2.tgz",
      "integrity": "sha512-AOIgSQCepiJYwP3ARnGx+5VnTu2HBYdzbGP45eLw1vr3zB3vZLeyed1sC9hnbcOc9/SrMyM5RPQrkGz4aS9Zow==",
      "dev": true,
      "dependencies": {
        "is-glob": "^4.0.1"
      },
      "engines": {
        "node": ">= 6"
      }
    },
    "node_modules/fast-json-stable-stringify": {
      "version": "2.1.0",
      "resolved": "https://registry.npmjs.org/fast-json-stable-stringify/-/fast-json-stable-stringify-2.1.0.tgz",
      "integrity": "sha512-lhd/wF+Lk98HZoTCtlVraHtfh5XYijIjalXck7saUtuanSDyLMxnHhSXEDJqHxD7msR8D0uCmqlkwjCV8xvwHw==",
      "dev": true
    },
    "node_modules/fast-levenshtein": {
      "version": "2.0.6",
      "resolved": "https://registry.npmjs.org/fast-levenshtein/-/fast-levenshtein-2.0.6.tgz",
      "integrity": "sha512-DCXu6Ifhqcks7TZKY3Hxp3y6qphY5SJZmrWMDrKcERSOXWQdMhU9Ig/PYrzyw/ul9jOIyh0N4M0tbC5hodg8dw==",
      "dev": true
    },
    "node_modules/fast-uri": {
      "version": "3.1.9",
      "resolved": "https://registry.npmjs.org/fast-uri/-/fast-uri-3.1.9.tgz",
      "integrity": "sha512-hS/0Wt3Ya043oKXs0sIxrMpKQITXhMLIrVAKKXi4gozGC9v7YRWVnXIZzjNPTO02M9BdxLCWqK1yRXgNziVyJQ==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/fastify"
        },
        {
          "type": "opencollective",
          "url": "https://opencollective.com/fastify"
        }
      ]
    },
    "node_modules/fastest-levenshtein": {
      "version": "1.0.16",
      "resolved": "https://registry.npmjs.org/fastest-levenshtein/-/fastest-levenshtein-1.0.16.tgz",
      "integrity": "sha512-eRnCtTTtGZFpQCwhJiUOuxPQWRXVKYDn0b2PeHfXL6/Zi53SLAzAHfVhVWK2AryC/WH05kGfxhFIPvTF0SXQzg==",
      "dev": true,
      "engines": {
        "node": ">= 4.9.1"
      }
    },
    "node_modules/fastq": {
      "version": "1.20.3",
      "resolved": "https://registry.npmjs.org/fastq/-/fastq-1.20.3.tgz",
      "integrity": "sha512-XKv5nnLs6nLF71NgiKJLIZFLkPyIEuOselLG7ujZnGrRfQK8HpvY+WqKhAJUAdLomwVHErVS4LfxFlPq0/FTAw==",
      "dev": true,
      "dependencies": {
        "reusify": "^1.0.4"
      }
    },
    "node_modules/file-entry-cache": {
      "version": "8.0.0",
      "resolved": "https://registry.npmjs.org/file-entry-cache/-/file-entry-cache-8.0.0.tgz",
      "integrity": "sha512-XXTUwCvisa5oacNGRP9SfNtYBNAMi+RPwBFmblZEF7N7swHYQS6/Zfk7SRwx4D5j3CH211YNRco1DEMNVfZCnQ==",
      "dev": true,
      "dependencies": {
        "flat-cache": "^4.0.0"
      },
      "engines": {
        "node": ">=16.0.0"
      }
    },
    "node_modules/fill-range": {
      "version": "7.1.1",
      "resolved": "https://registry.npmjs.org/fill-range/-/fill-range-7.1.1.tgz",
      "integrity": "sha512-YsGpe3WHLK8ZYi4tWDg2Jy3ebRz2rXowDxnld4bkQB00cc/1Zw9AWnC0i9ztDJitivtQvaI9KaLyKrc+hBW0yg==",
      "dev": true,
      "dependencies": {
        "to-regex-range": "^5.0.1"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/find-up": {
      "version": "5.0.0",
      "resolved": "https://registry.npmjs.org/find-up/-/find-up-5.0.0.tgz",
      "integrity": "sha512-78/PXT1wlLLDgTzDs7sjq9hzz0vXD+zn+7wypEe4fXQxCmdmqfGsEPQxmiCSQI3ajFV91bVSsvNtrJRiW6nGng==",
      "dev": true,
      "dependencies": {
        "locate-path": "^6.0.0",
        "path-exists": "^4.0.0"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/flat-cache": {
      "version": "4.0.1",
      "resolved": "https://registry.npmjs.org/flat-cache/-/flat-cache-4.0.1.tgz",
      "integrity": "sha512-f7ccFPK3SXFHpx15UIGyRJ/FJQctuKZ0zVuN3frBo4HnK3cay9VEW0R6yPYFHC0AgqhukPzKjq22t5DmAyqGyw==",
      "dev": true,
      "dependencies": {
        "flatted": "^3.2.9",
        "keyv": "^4.5.4"
      },
      "engines": {
        "node": ">=16"
      }
    },
    "node_modules/flatted": {
      "version": "3.4.4",
      "resolved": "https://registry.npmjs.org/flatted/-/flatted-3.4.4.tgz",
      "integrity": "sha512-5+ybhBZANEJxaH3X5evAFatUxLfEHSr7n6kYJ+1Qd0mUqr4eu9gIf6GDbWHf8RJijHrjjO8G+la14SlL2SeS1Q==",
      "dev": true
    },
    "node_modules/fsevents": {
      "version": "2.3.3",
      "resolved": "https://registry.npmjs.org/fsevents/-/fsevents-2.3.3.tgz",
      "integrity": "sha512-5xoDfX+fL7faATnagmWPpbFtwh/R77WmMMqqHGS65C3vvB0YHrgF+B1YmZ3441tMj5n63k0212XNoJwzlhffQw==",
      "dev": true,
      "hasInstallScript": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": "^8.16.0 || ^10.6.0 || >=11.0.0"
      }
    },
    "node_modules/glob": {
      "version": "14.0.6",
      "resolved": "https://registry.npmjs.org/glob/-/glob-14.0.6.tgz",
      "integrity": "sha512-OwXjVP2svY5EyLY75Vek96C8qK43gqrt4xsZ+qSILdnaEiJPXkd62mcfUSNx/TQErQRdu5uM5kF67sfONragKw==",
      "dev": true,
      "dependencies": {
        "minimatch": "^11.0.5",
        "minipass": "^7.1.3",
        "path-scurry": "^3.0.0"
      },
      "engines": {
        "node": "18 || 20 || >=22"
      },
      "funding": {
        "url": "https://github.com/sponsors/isaacs"
      }
    },
    "node_modules/glob-parent": {
      "version": "6.0.2",
      "resolved": "https://registry.npmjs.org/glob-parent/-/glob-parent-6.0.2.tgz",
      "integrity": "sha512-XxwI8EOhVQgWp6iDL+3b0r86f4d6AX6zSU55HfB4ydCEuXLXc5FcYeOu+nnGftS4TEju/11rt4KJPTMgbfmv4A==",
      "dev": true,
      "dependencies": {
        "is-glob": "^4.0.3"
      },
      "engines": {
        "node": ">=10.13.0"
      }
    },
    "node_modules/global-modules": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/global-modules/-/global-modules-2.0.0.tgz",
      "integrity": "sha512-NGbfmJBp9x8IxyJSd1P+otYK8vonoJactOogrVfFRIAEY1ukil8RSKDz2Yo7wh1oihl51l/r6W4epkeKJHqL8A==",
      "dev": true,
      "dependencies": {
        "global-prefix": "^3.0.0"
      },
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/global-prefix": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/global-prefix/-/global-prefix-3.0.0.tgz",
      "integrity": "sha512-awConJSVCHVGND6x3tmMaKcQvwXLhjdkmomy2W+Goaui8YPgYgXJZewhg3fWC+DlfqqQuWg8AwqjGTD2nAPVWg==",
      "dev": true,
      "dependencies": {
        "ini": "^1.3.5",
        "kind-of": "^6.0.2",
        "which": "^1.3.1"
      },
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/global-prefix/node_modules/which": {
      "version": "1.3.1",
      "resolved": "https://registry.npmjs.org/which/-/which-1.3.1.tgz",
      "integrity": "sha512-HxJdYWq1MTIQbJ3nw0cqssHoTNU267KlrDuGZ1WYlxDStUtKUhOaJmh112/TZmHxxUfuJqPXSOm7tDyas0OSIQ==",
      "dev": true,
      "dependencies": {
        "isexe": "^2.0.0"
      },
      "bin": {
        "which": "bin/which"
      }
    },
    "node_modules/globals": {
      "version": "15.15.0",
      "resolved": "https://registry.npmjs.org/globals/-/globals-15.15.0.tgz",
      "integrity": "sha512-7ACyT3wmyp3I61S4fG682L0VA2RGD9otkqGJIwNUMF1SWUombIIk+af1unuDYgMm082aHYwD+mzJvv9Iu8dsgg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=18"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/globby": {
      "version": "11.1.0",
      "resolved": "https://registry.npmjs.org/globby/-/globby-11.1.0.tgz",
      "integrity": "sha512-jhIXaOzy1sb8IyocaruWSn1TjmnBVs8Ayhcy83rmxNJ8q2uWKCAj3CnJY+KpGSXCueAPc0i05kVvVKtP1t9S3g==",
      "dev": true,
      "dependencies": {
        "array-union": "^2.1.0",
        "dir-glob": "^3.0.1",
        "fast-glob": "^3.2.9",
        "ignore": "^5.2.0",
        "merge2": "^1.4.1",
        "slash": "^3.0.0"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/globjoin": {
      "version": "0.1.4",
      "resolved": "https://registry.npmjs.org/globjoin/-/globjoin-0.1.4.tgz",
      "integrity": "sha512-xYfnw62CKG8nLkZBfWbhWwDw02CHty86jfPcc2cr3ZfeuK9ysoVPPEUxf21bAD/rWAgk52SuBrLJlefNy8mvFg==",
      "dev": true
    },
    "node_modules/graceful-fs": {
      "version": "4.2.12",
      "resolved": "https://registry.npmjs.org/graceful-fs/-/graceful-fs-4.2.12.tgz",
      "integrity": "sha512-iuyGF2E4oafQfPsRrG2wtY2ILupMhvtdrhzrxB+0VcjsPpSPttpfYdjnGFGsTi5MaJFjI1jOKHPQ6UTbTj9TAw==",
      "dev": true
    },
    "node_modules/has-flag": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/has-flag/-/has-flag-4.0.0.tgz",
      "integrity": "sha512-EykJT/Q1KjTWctppgIAgfSO0tKVuZUjhgMr17kqTumMl6Afv3EISleU7qZUzoXDFTAHTDC4NOoG/ZxU3EvlMPQ==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/hashery": {
      "version": "1.5.1",
      "resolved": "https://registry.npmjs.org/hashery/-/hashery-1.5.1.tgz",
      "integrity": "sha512-iZyKG96/JwPz1N55vj2Ie2vXbhu440zfUfJvSwEqEbeLluk7NnapfGqa7LH0mOsnDxTF85Mx8/dyR6HfqcbmbQ==",
      "dev": true,
      "dependencies": {
        "hookified": "^1.15.0"
      },
      "engines": {
        "node": ">=20"
      }
    },
    "node_modules/hookified": {
      "version": "1.15.1",
      "resolved": "https://registry.npmjs.org/hookified/-/hookified-1.15.1.tgz",
      "integrity": "sha512-MvG/clsADq1GPM2KGo2nyfaWVyn9naPiXrqIe4jYjXNZQt238kWyOGrsyc/DmRAQ+Re6yeo6yX/yoNCG5KAEVg==",
      "dev": true
    },
    "node_modules/html-tags": {
      "version": "3.3.1",
      "resolved": "https://registry.npmjs.org/html-tags/-/html-tags-3.3.1.tgz",
      "integrity": "sha512-ztqyC3kLto0e9WbNp0aeP+M3kTt+nbaIveGmUxAtZa+8iFgKLUOD4YKM5j+f3QD89bra7UeumolZHKuOXnTmeQ==",
      "dev": true,
      "engines": {
        "node": ">=8"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/ieee754": {
      "version": "1.2.1",
      "resolved": "https://registry.npmjs.org/ieee754/-/ieee754-1.2.1.tgz",
      "integrity": "sha512-dcyqhDvX1C46lXZcVqCpK+FtMRQVdIMN6/Df5js2zouUsqG7I6sFxitIC+7KYK29KdXOLHdu9zL4sFnoVQnqaA==",
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/feross"
        },
        {
          "type": "patreon",
          "url": "https://www.patreon.com/feross"
        },
        {
          "type": "consulting",
          "url": "https://feross.org/support"
        }
      ]
    },
    "node_modules/ignore": {
      "version": "5.3.2",
      "resolved": "https://registry.npmjs.org/ignore/-/ignore-5.3.2.tgz",
      "integrity": "sha512-hsBTNUqQTDwkWtcdYI2i06Y/nUBEsNEDJKjWdigLvegy8kDuJAS8uRlpkkcQpyEXL0Z/pjDy5HBmMjRCJ2gq+g==",
      "dev": true,
      "engines": {
        "node": ">= 4"
      }
    },
    "node_modules/ignore-by-default": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/ignore-by-default/-/ignore-by-default-1.0.1.tgz",
      "integrity": "sha512-Ius2VYcGNk7T90CppJqcIkS5ooHUZyIQK+ClZfMfMNFEF9VSE73Fq+906u/CWu92x4gzZMWOwfFYckPObzdEbA==",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/import-fresh": {
      "version": "3.3.1",
      "resolved": "https://registry.npmjs.org/import-fresh/-/import-fresh-3.3.1.tgz",
      "integrity": "sha512-TR3KfrTZTYLPB6jUjfx6MF9WcWrHL9su5TObK4ZkYgBdWKPOFoSoQIdEuTuR82pmtxH2spWG9h6etwfr1pLBqQ==",
      "dev": true,
      "dependencies": {
        "parent-module": "^1.0.0",
        "resolve-from": "^4.0.0"
      },
      "engines": {
        "node": ">=6"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/imurmurhash": {
      "version": "0.1.4",
      "resolved": "https://registry.npmjs.org/imurmurhash/-/imurmurhash-0.1.4.tgz",
      "integrity": "sha512-JmXMZ6wuvDmLiHEml9ykzqO6lwFbof0GG4IkcGaENdCRDDmMVnny7s5HsIgHCbaq0w2MyPhDqkhTUgS2LU2PHA==",
      "dev": true,
      "engines": {
        "node": ">=0.8.19"
      }
    },
    "node_modules/inherits": {
      "version": "2.0.4",
      "resolved": "https://registry.npmjs.org/inherits/-/inherits-2.0.4.tgz",
      "integrity": "sha512-k/vGaX4/Yla3WzyMCvTQOXYeIHvqOKtnqBduzTHpzpQZzAskKMhZ2K+EnBiSM9zGSoIFeMpXKxa4dYeZIQqewQ==",
      "dev": true
    },
    "node_modules/ini": {
      "version": "1.3.8",
      "resolved": "https://registry.npmjs.org/ini/-/ini-1.3.8.tgz",
      "integrity": "sha512-JV/yugV2uzW5iMRSiZAyDtQd+nxtUnjeLt0acNdw98kKLrvuRVyB80tsREOE7yvGVgalhZ6RNXCmEHkUKBKxew==",
      "dev": true
    },
    "node_modules/is-arrayish": {
      "version": "0.2.1",
      "resolved": "https://registry.npmjs.org/is-arrayish/-/is-arrayish-0.2.1.tgz",
      "integrity": "sha512-zz06S8t0ozoDXMG+ube26zeCTNXcKIPJZJi8hBrF4idCLms4CG9QtK7qBl1boi5ODzFpjswb5JPmHCbMpjaYzg==",
      "dev": true
    },
    "node_modules/is-binary-path": {
      "version": "2.1.0",
      "resolved": "https://registry.npmjs.org/is-binary-path/-/is-binary-path-2.1.0.tgz",
      "integrity": "sha512-ZMERYes6pDydyuGidse7OsHxtbI7WVeUEozgR/g7rd0xUimYNlvZRE/K2MgZTjWy725IfelLeVcEM97mmtRGXw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "binary-extensions": "^2.0.0"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/is-extglob": {
      "version": "2.1.1",
      "resolved": "https://registry.npmjs.org/is-extglob/-/is-extglob-2.1.1.tgz",
      "integrity": "sha512-SbKbANkN603Vi4jEZv49LeVJMn4yGwsbzZworEoyEiutsN3nJYdbO36zfhGJ6QEDpOZIFkDtnq5JRxmvl3jsoQ==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/is-fullwidth-code-point": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/is-fullwidth-code-point/-/is-fullwidth-code-point-3.0.0.tgz",
      "integrity": "sha512-zymm5+u+sCsSWyD9qNaejV3DFvhCKclKdizYaJUuHA83RLjb7nSuGnddCHGv0hk+KY7BMAlsWeK4Ueg6EV6XQg==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/is-glob": {
      "version": "4.0.3",
      "resolved": "https://registry.npmjs.org/is-glob/-/is-glob-4.0.3.tgz",
      "integrity": "sha512-xelSayHH36ZgE7ZWhli7pW34hNbNl8Ojv5KVmkJD4hBdD3th8Tfk9vYasLM+mXWOZhFkgZfxhLSnrwRr4elSSg==",
      "dev": true,
      "dependencies": {
        "is-extglob": "^2.1.1"
      },
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/is-number": {
      "version": "7.0.0",
      "resolved": "https://registry.npmjs.org/is-number/-/is-number-7.0.0.tgz",
      "integrity": "sha512-41Cifkg6e8TylSpdtTpeLVMqvSBEVzTttHvERD741+pnZ8ANv0004MRL43QKPDlK9cGvNp6NZWZUBlbGXYxxng==",
      "dev": true,
      "engines": {
        "node": ">=0.12.0"
      }
    },
    "node_modules/is-plain-object": {
      "version": "5.1.0",
      "resolved": "https://registry.npmjs.org/is-plain-object/-/is-plain-object-5.1.0.tgz",
      "integrity": "sha512-bUi/yjmtKYcRVUtWRGr0UA6xEFh2I6zWUwMrUXB3s7bmYCaZ8a+0ZsTRkrawh/mzlSD1Y0Ph8bp/U+TvBpWDNw==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/is-stream": {
      "version": "2.0.1",
      "resolved": "https://registry.npmjs.org/is-stream/-/is-stream-2.0.1.tgz",
      "integrity": "sha512-hFoiJiTl63nn+kstHGBtewWSKnQLpyb155KHheA1l39uvtO9nWIop1p3udqPcUd/xbF1VLMO4n7OI6p7RbngDg==",
      "dev": true,
      "engines": {
        "node": ">=8"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/isarray": {
      "version": "1.0.0",
      "resolved": "https://registry.npmjs.org/isarray/-/isarray-1.0.0.tgz",
      "integrity": "sha512-VLghIWNM6ELQzo7zwmcg0NmTVyWKYjvIeM83yjp0wRDTmUnrM678fQbcKBo6n2CJEF0szoG//ytg+TKla89ALQ==",
      "dev": true
    },
    "node_modules/isexe": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/isexe/-/isexe-2.0.0.tgz",
      "integrity": "sha512-RHxMLp9lnKHGHRng9QFhRCMbYAcVpn69smSGcq3f36xjgVVWThj4qqLbTLlq7Ssj8B+fIQ1EuCEGI2lKsyQeIw==",
      "dev": true
    },
    "node_modules/js-tokens": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/js-tokens/-/js-tokens-4.0.0.tgz",
      "integrity": "sha512-RdJUflcE3cUzKiMqQgsCu06FPu9UdIJO0beYbPhHN4k6apgJtifcoCtT9bcxOpYBtpD2kCM6Sbzg4CausW/PKQ==",
      "dev": true
    },
    "node_modules/js-yaml": {
      "version": "4.3.2",
      "resolved": "https://registry.npmjs.org/js-yaml/-/js-yaml-4.3.2.tgz",
      "integrity": "sha512-SFNOvSJ+Dgf/9An904Yx+CgSlIPCkIpao4qo51lpee25TIRejdH3rhR4EZMGoNx3/TP3O+wzWuiTFl4sqbltzA==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/puzrin"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/nodeca"
        }
      ],
      "dependencies": {
        "argparse": "^2.0.1"
      },
      "bin": {
        "js-yaml": "bin/js-yaml.js"
      }
    },
    "node_modules/json-buffer": {
      "version": "3.0.1",
      "resolved": "https://registry.npmjs.org/json-buffer/-/json-buffer-3.0.1.tgz",
      "integrity": "sha512-4bV5BfR2mqfQTJm+V5tPPdf+ZpuhiIvTuAB5g8kcrXOZpTT/QwwVRWBywX1ozr6lEuPdbHxwaJlm9G6mI2sfSQ==",
      "dev": true
    },
    "node_modules/json-parse-even-better-errors": {
      "version": "2.3.1",
      "resolved": "https://registry.npmjs.org/json-parse-even-better-errors/-/json-parse-even-better-errors-2.3.1.tgz",
      "integrity": "sha512-xyFwyhro/JEof6Ghe2iz2NcXoj2sloNsWr/XsERDK/oiPCfaNhl5ONfp+jQdAZRQQ0IJWNzH9zIZF7li91kh2w==",
      "dev": true
    },
    "node_modules/json-schema-traverse": {
      "version": "0.4.1",
      "resolved": "https://registry.npmjs.org/json-schema-traverse/-/json-schema-traverse-0.4.1.tgz",
      "integrity": "sha512-xbbCH5dCYU5T8LcEhhuh7HJ88HXuW3qsI3Y0zOZFKfZEHcpWiHU/Jxzk629Brsab/mMiHQti9wMP+845RPe3Vg==",
      "dev": true
    },
    "node_modules/json-stable-stringify-without-jsonify": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/json-stable-stringify-without-jsonify/-/json-stable-stringify-without-jsonify-1.0.1.tgz",
      "integrity": "sha512-Bdboy+l7tA3OGW6FjyFHWkP5LuByj1Tk33Ljyq0axyzdk9//JSi2u3fP1QSmd1KNwq6VOKYGlAu87CisVir6Pw==",
      "dev": true
    },
    "node_modules/keyv": {
      "version": "4.5.4",
      "resolved": "https://registry.npmjs.org/keyv/-/keyv-4.5.4.tgz",
      "integrity": "sha512-oxVHkHR/EJf2CNXnWxRLW6mg7JyCCUcG0DtEGmL2ctUo1PNTin1PUil+r/+4r5MpVgC/fn1kjsx7mjSujKqIpw==",
      "dev": true,
      "dependencies": {
        "json-buffer": "3.0.1"
      }
    },
    "node_modules/kind-of": {
      "version": "6.0.3",
      "resolved": "https://registry.npmjs.org/kind-of/-/kind-of-6.0.3.tgz",
      "integrity": "sha512-dcS1ul+9tmeD95T+x28/ehLgd9mENa3LsvDTtzm3vyBEO7RPptvAD+t44WVXaUjTBRcrpFeFlC8WCruUR456hw==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/known-css-properties": {
      "version": "0.37.0",
      "resolved": "https://registry.npmjs.org/known-css-properties/-/known-css-properties-0.37.0.tgz",
      "integrity": "sha512-JCDrsP4Z1Sb9JwG0aJ8Eo2r7k4Ou5MwmThS/6lcIe1ICyb7UBJKGRIUUdqc2ASdE/42lgz6zFUnzAIhtXnBVrQ==",
      "dev": true
    },
    "node_modules/lazystream": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/lazystream/-/lazystream-1.0.1.tgz",
      "integrity": "sha512-b94GiNHQNy6JNTrt5w6zNyffMrNkXZb3KTkCZJb2V1xaEGCk093vkZ2jk3tpaeP33/OiXC+WvK9AxUebnf5nbw==",
      "dev": true,
      "dependencies": {
        "readable-stream": "^2.0.5"
      },
      "engines": {
        "node": ">= 0.6.3"
      }
    },
    "node_modules/lazystream/node_modules/readable-stream": {
      "version": "2.3.8",
      "resolved": "https://registry.npmjs.org/readable-stream/-/readable-stream-2.3.8.tgz",
      "integrity": "sha512-8p0AUk4XODgIewSi0l8Epjs+EVnWiK7NoDIEGU0HhE7+ZyY8D1IMY7odu5lRrFXGg71L15KG8QrPmum45RTtdA==",
      "dev": true,
      "dependencies": {
        "core-util-is": "~1.0.0",
        "inherits": "~2.0.3",
        "isarray": "~1.0.0",
        "process-nextick-args": "~2.0.0",
        "safe-buffer": "~5.1.1",
        "string_decoder": "~1.1.1",
        "util-deprecate": "~1.0.1"
      }
    },
    "node_modules/lazystream/node_modules/safe-buffer": {
      "version": "5.1.2",
      "resolved": "https://registry.npmjs.org/safe-buffer/-/safe-buffer-5.1.2.tgz",
      "integrity": "sha512-Gd2UZBJDkXlY7GbJxfsE8/nvKkUEU1G38c1siN6QP6a9PT9MmHB8GnpscSmMJSoF8LOIrt8ud/wPtojys4G6+g==",
      "dev": true
    },
    "node_modules/lazystream/node_modules/string_decoder": {
      "version": "1.1.1",
      "resolved": "https://registry.npmjs.org/string_decoder/-/string_decoder-1.1.1.tgz",
      "integrity": "sha512-n/ShnvDi6FHbbVfviro+WojiFzv+s8MPMHBczVePfUpDJLwoLT0ht1l4YwBCbi8pJAveEEdnkHyPyTP/mzRfwg==",
      "dev": true,
      "dependencies": {
        "safe-buffer": "~5.1.0"
      }
    },
    "node_modules/levn": {
      "version": "0.4.1",
      "resolved": "https://registry.npmjs.org/levn/-/levn-0.4.1.tgz",
      "integrity": "sha512-+bT2uH4E5LGE7h/n3evcS/sQlJXCpIp6ym8OWJ5eV6+67Dsql/LaaT7qJBAt2rzfoa/5QBGBhxDix1dMt2kQKQ==",
      "dev": true,
      "dependencies": {
        "prelude-ls": "^1.2.1",
        "type-check": "~0.4.0"
      },
      "engines": {
        "node": ">= 0.8.0"
      }
    },
    "node_modules/lines-and-columns": {
      "version": "1.2.4",
      "resolved": "https://registry.npmjs.org/lines-and-columns/-/lines-and-columns-1.2.4.tgz",
      "integrity": "sha512-7ylylesZQ/PV29jhEDl3Ufjo6ZX7gCqJr5F7PKrqc93v7fzSymt1BpwEU8nAUXs8qzzvqhbjhK5QZg6Mt/HkBg==",
      "dev": true
    },
    "node_modules/locate-path": {
      "version": "6.0.0",
      "resolved": "https://registry.npmjs.org/locate-path/-/locate-path-6.0.0.tgz",
      "integrity": "sha512-iPZK6eYjbxRu3uB4/WZ3EsEIMJFMqAoopl3R+zuq0UjcAm/MO6KCweDgPfP3elTztoKP3KtnVHxTn2NHBSDVUw==",
      "dev": true,
      "dependencies": {
        "p-locate": "^5.0.0"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/lodash": {
      "version": "4.18.1",
      "resolved": "https://registry.npmjs.org/lodash/-/lodash-4.18.1.tgz",
      "integrity": "sha512-dMInicTPVE8d1e5otfwmmjlxkZoUpiVLwyeTdUsi/Caj/gfzzblBcCE5sRHV/AsjuCmxWrte2TNGSYuCeCq+0Q==",
      "dev": true
    },
    "node_modules/lodash.merge": {
      "version": "4.6.2",
      "resolved": "https://registry.npmjs.org/lodash.merge/-/lodash.merge-4.6.2.tgz",
      "integrity": "sha512-0KpjqXRVvrYyCsX1swR/XTK0va6VQkQM6MNo7PqW77ByjAhoARA8EfrP1N4+KlKj8YS0ZUCtRT/YUuhyYDujIQ==",
      "dev": true
    },
    "node_modules/lru-cache": {
      "version": "11.5.3",
      "resolved": "https://registry.npmjs.org/lru-cache/-/lru-cache-11.5.3.tgz",
      "integrity": "sha512-U4N8FgzmWxc8k1VH8Kr6lQg18U7Fjvby6wXHVRX/ZZ7IwWbRMgrRbP0Wrb5q5NVinryp4SQampHKdvtecItxUg==",
      "dev": true,
      "engines": {
        "node": "20 || >=22"
      }
    },
    "node_modules/mathml-tag-names": {
      "version": "2.1.3",
      "resolved": "https://registry.npmjs.org/mathml-tag-names/-/mathml-tag-names-2.1.3.tgz",
      "integrity": "sha512-APMBEanjybaPzUrfqU0IMU5I0AswKMH7k8OTLs0vvV4KZpExkTkY87nR/zpbuTPj+gARop7aGUbl11pnDfW6xg==",
      "dev": true,
      "funding": {
        "type": "github",
        "url": "https://github.com/sponsors/wooorm"
      }
    },
    "node_modules/mdn-data": {
      "version": "2.27.1",
      "resolved": "https://registry.npmjs.org/mdn-data/-/mdn-data-2.27.1.tgz",
      "integrity": "sha512-9Yubnt3e8A0OKwxYSXyhLymGW4sCufcLG6VdiDdUGVkPhpqLxlvP5vl1983gQjJl3tqbrM731mjaZaP68AgosQ==",
      "dev": true
    },
    "node_modules/meow": {
      "version": "13.2.0",
      "resolved": "https://registry.npmjs.org/meow/-/meow-13.2.0.tgz",
      "integrity": "sha512-pxQJQzB6djGPXh08dacEloMFopsOqGVRKFPYvPOt9XDZ1HasbgDZA74CJGreSU4G3Ak7EFJGoiH2auq+yXISgA==",
      "dev": true,
      "engines": {
        "node": ">=18"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/merge2": {
      "version": "1.4.1",
      "resolved": "https://registry.npmjs.org/merge2/-/merge2-1.4.1.tgz",
      "integrity": "sha512-8q7VEgMJW4J8tcfVPy8g09NcQwZdbwFEqhe/WZkoIzjn/3TGDwtOCYtXGxA3O8tPzpczCCDgv+P2P5y00ZJOOg==",
      "dev": true,
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/micromatch": {
      "version": "4.0.8",
      "resolved": "https://registry.npmjs.org/micromatch/-/micromatch-4.0.8.tgz",
      "integrity": "sha512-PXwfBhYu0hBCPw8Dn0E+WDYb7af3dSLVWKi3HGv84IdF4TyFoC0ysxFd0Goxw7nSv4T/PzEJQxsYsEiFCKo2BA==",
      "dev": true,
      "dependencies": {
        "braces": "^3.0.3",
        "picomatch": "^2.3.1"
      },
      "engines": {
        "node": ">=8.6"
      }
    },
    "node_modules/minimatch": {
      "version": "11.0.9",
      "resolved": "https://registry.npmjs.org/minimatch/-/minimatch-11.0.9.tgz",
      "integrity": "sha512-KCFkfyjqerNlSstjlhIGNXIKZGA/6O4V4RlhZ+Dsr621SPPw0mzlypE9D9ZOoPiVefHID+j7/XuMMlqfD/F60Q==",
      "dev": true,
      "dependencies": {
        "@isaacs/nonrecursive-glob-match": "^1.1.0",
        "brace-expansion": "^5.0.12"
      },
      "engines": {
        "node": "20 || >=22"
      },
      "funding": {
        "url": "https://github.com/sponsors/isaacs"
      }
    },
    "node_modules/minipass": {
      "version": "7.1.3",
      "resolved": "https://registry.npmjs.org/minipass/-/minipass-7.1.3.tgz",
      "integrity": "sha512-tEBHqDnIoM/1rXME1zgka9g6Q2lcoCkxHLuc7ODJ5BxbP5d4c2Z5cGgtXAku59200Cx7diuHTOYfSBD8n6mm8A==",
      "dev": true,
      "engines": {
        "node": ">=16 || 14 >=14.17"
      }
    },
    "node_modules/ms": {
      "version": "2.1.3",
      "resolved": "https://registry.npmjs.org/ms/-/ms-2.1.3.tgz",
      "integrity": "sha512-6FlzubTLZG3J2a/NVCAleEhjzq5oxgHyaCU9yYXvcLsvoVaHJq/s5xXI6/XXP6tz7R9xAOtHnSO/tXtF3WRTlA==",
      "dev": true
    },
    "node_modules/nanoid": {
      "version": "3.3.20",
      "resolved": "https://registry.npmjs.org/nanoid/-/nanoid-3.3.20.tgz",
      "integrity": "sha512-uKdg2G3GNCKQn9byYOpxbGqrT2fGO5KRt5J/8b3pok8rT6qxGWF6hxMyJiEYtAf+FVyYuD9hRaDqX5uPFYJ4ZQ==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "bin": {
        "nanoid": "bin/nanoid.cjs"
      },
      "engines": {
        "node": "^10 || ^12 || ^13.7 || ^14 || >=15.0.1"
      }
    },
    "node_modules/natural-compare": {
      "version": "1.4.0",
      "resolved": "https://registry.npmjs.org/natural-compare/-/natural-compare-1.4.0.tgz",
      "integrity": "sha512-OWND8ei3VtNC9h7V60qff3SVobHr996CTwgxubgyQYEpg290h9J0buyECNNJexkFm5sOajh5G116RYA1c8ZMSw==",
      "dev": true
    },
    "node_modules/nodemon": {
      "version": "3.1.14",
      "resolved": "https://registry.npmjs.org/nodemon/-/nodemon-3.1.14.tgz",
      "integrity": "sha512-jakjZi93UtB3jHMWsXL68FXSAosbLfY0In5gtKq3niLSkrWznrVBzXFNOEMJUfc9+Ke7SHWoAZsiMkNP3vq6Jw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "chokidar": "^3.5.2",
        "debug": "^4",
        "ignore-by-default": "^1.0.1",
        "minimatch": "^10.2.1",
        "pstree.remy": "^1.1.8",
        "semver": "^7.5.3",
        "simple-update-notifier": "^2.0.0",
        "supports-color": "^5.5.0",
        "touch": "^3.1.0",
        "undefsafe": "^2.0.5"
      },
      "bin": {
        "nodemon": "bin/nodemon.js"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "type": "opencollective",
        "url": "https://opencollective.com/nodemon"
      }
    },
    "node_modules/nodemon/node_modules/has-flag": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/has-flag/-/has-flag-3.0.0.tgz",
      "integrity": "sha512-sKJf1+ceQBr4SMkvQnBDNDtf4TXpVhVGateu0t918bl30FnbE2m4vNLX+VWe/dpjlb+HugGYzW7uQXH98HPEYw==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=4"
      }
    },
    "node_modules/nodemon/node_modules/supports-color": {
      "version": "5.5.0",
      "resolved": "https://registry.npmjs.org/supports-color/-/supports-color-5.5.0.tgz",
      "integrity": "sha512-QjVjwdXIt408MIiAqCX4oUKsgU2EqAGzs2Ppkm4aQYbjm+ZEWEcW4SfFNTr4uMNZma0ey4f5lgLrkB0aX0QMow==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "has-flag": "^3.0.0"
      },
      "engines": {
        "node": ">=4"
      }
    },
    "node_modules/normalize-path": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/normalize-path/-/normalize-path-3.0.0.tgz",
      "integrity": "sha512-6eZs5Ls3WtCisHWp9S2GUy8dqkpGi4BVSz3GaqiE6ezub0512ESztXUwUB6C6IKbQkY2Pnb/mD4WYojCRwcwLA==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/optionator": {
      "version": "0.9.4",
      "resolved": "https://registry.npmjs.org/optionator/-/optionator-0.9.4.tgz",
      "integrity": "sha512-6IpQ7mKUxRcZNLIObR0hz7lxsapSSIYNZJwXPGeF0mTVqGKFIXj1DQcMoT22S3ROcLyY/rz0PWaWZ9ayWmad9g==",
      "dev": true,
      "dependencies": {
        "deep-is": "^0.1.3",
        "fast-levenshtein": "^2.0.6",
        "levn": "^0.4.1",
        "prelude-ls": "^1.2.1",
        "type-check": "^0.4.0",
        "word-wrap": "^1.2.5"
      },
      "engines": {
        "node": ">= 0.8.0"
      }
    },
    "node_modules/p-limit": {
      "version": "3.1.0",
      "resolved": "https://registry.npmjs.org/p-limit/-/p-limit-3.1.0.tgz",
      "integrity": "sha512-TYOanM3wGwNGsZN2cVTYPArw454xnXj5qmWF1bEoAc4+cU/ol7GVh7odevjp1FNHduHc3KZMcFduxU5Xc6uJRQ==",
      "dev": true,
      "dependencies": {
        "yocto-queue": "^0.1.0"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/p-locate": {
      "version": "5.0.0",
      "resolved": "https://registry.npmjs.org/p-locate/-/p-locate-5.0.0.tgz",
      "integrity": "sha512-LaNjtRWUBY++zB5nE/NwcaoMylSPk+S+ZHNB1TzdbMJMny6dynpAGt7X/tl/QYq3TIeE6nxHppbo2LGymrG5Pw==",
      "dev": true,
      "dependencies": {
        "p-limit": "^3.0.2"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/parent-module": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/parent-module/-/parent-module-1.0.1.tgz",
      "integrity": "sha512-GQ2EWRpQV8/o+Aw8YqtfZZPfNRWZYkbidE9k5rpl/hC3vtHHBfGm2Ifi6qWV+coDGkrUKZAxE3Lot5kcsRlh+g==",
      "dev": true,
      "dependencies": {
        "callsites": "^3.0.0"
      },
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/parse-json": {
      "version": "5.2.0",
      "resolved": "https://registry.npmjs.org/parse-json/-/parse-json-5.2.0.tgz",
      "integrity": "sha512-ayCKvm/phCGxOkYRSCM82iDwct8/EonSEgCSxWxD7ve6jHggsFl4fZVQBPRNgQoKiuV/odhFrGzQXZwbifC8Rg==",
      "dev": true,
      "dependencies": {
        "@babel/code-frame": "^7.0.0",
        "error-ex": "^1.3.1",
        "json-parse-even-better-errors": "^2.3.0",
        "lines-and-columns": "^1.1.6"
      },
      "engines": {
        "node": ">=8"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/path-exists": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/path-exists/-/path-exists-4.0.0.tgz",
      "integrity": "sha512-ak9Qy5Q7jYb2Wwcey5Fpvg2KoAc/ZIhLSLOSBmRmygPsGwkVVt0fZa0qrtMz+m6tJTAHfZQ8FnmB4MG4LWy7/w==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/path-key": {
      "version": "3.1.1",
      "resolved": "https://registry.npmjs.org/path-key/-/path-key-3.1.1.tgz",
      "integrity": "sha512-ojmeN0qd+y0jszEtoY48r0Peq5dwMEkIlCOu6Q5f41lfkswXuKtYrhgoTpLnyIcHm24Uhqx+5Tqm2InSwLhE6Q==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/path-scurry": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/path-scurry/-/path-scurry-3.0.0.tgz",
      "integrity": "sha512-1pTbQqH1wIwMi/eleQ5leFTTCkzFsPcgXNjwOA8YGGW/W4/kHT3dssE7Z6NH+zuqNLOzOB0uaD61yl7cAcVhgg==",
      "dev": true,
      "dependencies": {
        "lru-cache": "^11.0.0",
        "minipass": "^7.1.2"
      },
      "engines": {
        "node": "18 || 20 || >=22"
      },
      "funding": {
        "url": "https://github.com/sponsors/isaacs"
      }
    },
    "node_modules/path-type": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/path-type/-/path-type-4.0.0.tgz",
      "integrity": "sha512-gDKb8aZMDeD/tZWs9P6+q0J9Mwkdl6xMV8TjnGP3qJVJ06bdMgkbBlLU8IdfOsIsFz2BW1rNVT3XuNEl8zPAvw==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/picocolors": {
      "version": "1.1.1",
      "resolved": "https://registry.npmjs.org/picocolors/-/picocolors-1.1.1.tgz",
      "integrity": "sha512-xceH2snhtb5M9liqDsmEw56le376mTZkEX/jEb/RxNFyegNul7eNslCXP9FDj/Lcu0X8KEyMceP2ntpaHrDEVA==",
      "dev": true
    },
    "node_modules/picomatch": {
      "version": "2.3.2",
      "resolved": "https://registry.npmjs.org/picomatch/-/picomatch-2.3.2.tgz",
      "integrity": "sha512-V7+vQEJ06Z+c5tSye8S+nHUfI51xoXIXjHQ99cQtKUkQqqO1kO/KCJUfZXuB47h/YBlDhah2H3hdUGXn8ie0oA==",
      "dev": true,
      "engines": {
        "node": ">=8.6"
      },
      "funding": {
        "url": "https://github.com/sponsors/jonschlinkert"
      }
    },
    "node_modules/postcss": {
      "version": "8.5.33",
      "resolved": "https://registry.npmjs.org/postcss/-/postcss-8.5.33.tgz",
      "integrity": "sha512-RVHEU9/Pp1Fnjr/MpAJsZoADukCKhfIi15OunEYiGktIkYLkPVvC1sioWolGDS7XByMTx9m/IGbro0Js13zhnQ==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/postcss/"
        },
        {
          "type": "tidelift",
          "url": "https://tidelift.com/funding/github/npm/postcss"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "dependencies": {
        "nanoid": "^3.3.20",
        "picocolors": "^1.1.1",
        "source-map-js": "^1.2.2"
      },
      "engines": {
        "node": "^10 || ^12 || >=14"
      }
    },
    "node_modules/postcss-resolve-nested-selector": {
      "version": "0.1.7",
      "resolved": "https://registry.npmjs.org/postcss-resolve-nested-selector/-/postcss-resolve-nested-selector-0.1.7.tgz",
      "integrity": "sha512-lFcugRCQXWManq7nyZ0dDtir52wc7gKYJfWpSuz4GxvnGc7dtlpXcZYX4A0asatzTuqpQ3ngDdyD+QG/szeXWw==",
      "dev": true
    },
    "node_modules/postcss-safe-parser": {
      "version": "7.1.0",
      "resolved": "https://registry.npmjs.org/postcss-safe-parser/-/postcss-safe-parser-7.1.0.tgz",
      "integrity": "sha512-1WzZxRLaAFwEh6Do+zyGpjWV3nGJNxxhuh7Ubu/q1ICImMgZJnLwhoaEpRbG4pJppp2Y1ncL9ffA2f+LhrefQg==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/postcss/"
        },
        {
          "type": "tidelift",
          "url": "https://tidelift.com/funding/github/npm/postcss-safe-parser"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "engines": {
        "node": ">=18.0"
      },
      "peerDependencies": {
        "postcss": "^8.4.31"
      }
    },
    "node_modules/postcss-selector-parser": {
      "version": "7.2.1",
      "resolved": "https://registry.npmjs.org/postcss-selector-parser/-/postcss-selector-parser-7.2.1.tgz",
      "integrity": "sha512-GwxlMgTTXwIom+ebC7an3k6RaJDwklRQQnfiXsLPGicu8FYV/k/+1/9YY2OU2+r938H2t4X0TDxoif+HP2rjzQ==",
      "dev": true,
      "dependencies": {
        "util-deprecate": "^1.0.2"
      },
      "engines": {
        "node": ">=4"
      }
    },
    "node_modules/postcss-value-parser": {
      "version": "4.2.0",
      "resolved": "https://registry.npmjs.org/postcss-value-parser/-/postcss-value-parser-4.2.0.tgz",
      "integrity": "sha512-1NNCs6uurfkVbeXG4S8JFT9t19m45ICnif8zWLd5oPSZ50QnwMfK+H3jv408d4jw/7Bttv5axS5IiHoLaVNHeQ==",
      "dev": true
    },
    "node_modules/prelude-ls": {
      "version": "1.2.1",
      "resolved": "https://registry.npmjs.org/prelude-ls/-/prelude-ls-1.2.1.tgz",
      "integrity": "sha512-vkcDPrRZo1QZLbn5RLGPpg/WmIQ65qoWWhcGKf/b5eplkkarX0m9z8ppCat4mlOqUsWpyNuYgO3VRyrYHSzX5g==",
      "dev": true,
      "engines": {
        "node": ">= 0.8.0"
      }
    },
    "node_modules/prettier": {
      "version": "3.10.1",
      "resolved": "https://registry.npmjs.org/prettier/-/prettier-3.10.1.tgz",
      "integrity": "sha512-70vp3ZUYoPlFbF9uiTdXHUUCGEIp7d4+6p+8DYbkm2jP7x/3i/paXVF6dopSI3zd/CEitrZN1rc4i85xWmmXlg==",
      "dev": true,
      "license": "MIT",
      "bin": {
        "prettier": "bin/prettier.cjs"
      },
      "engines": {
        "node": ">=14"
      },
      "funding": {
        "url": "https://github.com/prettier/prettier?sponsor=1"
      }
    },
    "node_modules/process": {
      "version": "0.11.10",
      "resolved": "https://registry.npmjs.org/process/-/process-0.11.10.tgz",
      "integrity": "sha512-cdGef/drWFoydD1JsMzuFf8100nZl+GT+yacc2bEced5f9Rjk4z+WtFUTBu9PhOi9j/jfmBPu0mMEY4wIdAF8A==",
      "dev": true,
      "engines": {
        "node": ">= 0.6.0"
      }
    },
    "node_modules/process-nextick-args": {
      "version": "2.0.1",
      "resolved": "https://registry.npmjs.org/process-nextick-args/-/process-nextick-args-2.0.1.tgz",
      "integrity": "sha512-3ouUOpQhtgrbOa17J7+uxOTpITYWaGP7/AhoR3+A+/1e9skrzelGi/dXzEYyvbxubEF6Wn2ypscTKiKJFFn1ag==",
      "dev": true
    },
    "node_modules/pstree.remy": {
      "version": "1.1.8",
      "resolved": "https://registry.npmjs.org/pstree.remy/-/pstree.remy-1.1.8.tgz",
      "integrity": "sha512-77DZwxQmxKnu3aR542U+X8FypNzbfJ+C5XQDk3uWjWxn6151aIMGthWYRXTqT1E5oJvg+ljaa2OJi+VfvCOQ8w==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/punycode": {
      "version": "2.3.1",
      "resolved": "https://registry.npmjs.org/punycode/-/punycode-2.3.1.tgz",
      "integrity": "sha512-vYt7UD1U9Wg6138shLtLOvdAu+8DsC/ilFtEVHcH+wydcSpNE20AfSOduf6MkRFahL5FY7X1oU7nKVZFtfq8Fg==",
      "dev": true,
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/qified": {
      "version": "0.10.1",
      "resolved": "https://registry.npmjs.org/qified/-/qified-0.10.1.tgz",
      "integrity": "sha512-+Owyggi9IxT1ePKGafcI87ubSmxol6smwJ+RAHDQlx9+9cPwFWDiKFFCPuWhr9ignlGpZ9vDQLw67N4dcTVFEA==",
      "dev": true,
      "dependencies": {
        "hookified": "^2.1.1"
      },
      "engines": {
        "node": ">=20"
      }
    },
    "node_modules/qified/node_modules/hookified": {
      "version": "2.2.0",
      "resolved": "https://registry.npmjs.org/hookified/-/hookified-2.2.0.tgz",
      "integrity": "sha512-p/LgFzRN5FeoD3DLS6bkUapeye6E4SI6yJs6KetENd18S+FBthqYq2amJUWpt5z0EQwwHemidjY5OqJGEKm5uA==",
      "dev": true
    },
    "node_modules/queue-microtask": {
      "version": "1.2.3",
      "resolved": "https://registry.npmjs.org/queue-microtask/-/queue-microtask-1.2.3.tgz",
      "integrity": "sha512-NuaNSa6flKT5JaSYQzJok04JzTL1CA6aGhv5rfLW3PgqA+M2ChpZQnAC8h8i4ZFkBS8X5RqkDBHA7r4hej3K9A==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/feross"
        },
        {
          "type": "patreon",
          "url": "https://www.patreon.com/feross"
        },
        {
          "type": "consulting",
          "url": "https://feross.org/support"
        }
      ]
    },
    "node_modules/readable-stream": {
      "version": "4.8.0",
      "resolved": "https://registry.npmjs.org/readable-stream/-/readable-stream-4.8.0.tgz",
      "integrity": "sha512-2jhTTU3Eilp/2DMT71gbcoqC35eQHasMJH0RHkYxwlxIv3+FR6Y5xAFZIwEGLxKkjZYEFlsiMNIdwUqjK2lLHQ==",
      "dev": true,
      "dependencies": {
        "abort-controller": "^3.0.0",
        "buffer": "^6.0.3",
        "events": "^3.3.0",
        "process": "^0.11.10",
        "string_decoder": "^1.3.0"
      },
      "engines": {
        "node": "^12.22.0 || ^14.17.0 || >=16.0.0"
      }
    },
    "node_modules/readdir-glob": {
      "version": "1.1.3",
      "resolved": "https://registry.npmjs.org/readdir-glob/-/readdir-glob-1.1.3.tgz",
      "integrity": "sha512-v05I2k7xN8zXvPD9N+z/uhXPaj0sUFCe2rcWZIpBsqxfP7xXFQ0tipAd/wjj1YxWyWtUS5IDJpOG82JKt2EAVA==",
      "dev": true,
      "dependencies": {
        "minimatch": "^5.1.0"
      }
    },
    "node_modules/readdirp": {
      "version": "3.6.0",
      "resolved": "https://registry.npmjs.org/readdirp/-/readdirp-3.6.0.tgz",
      "integrity": "sha512-hOS089on8RduqdbhvQ5Z37A0ESjsqz6qnRcffsMU3495FuTdqSm+7bhJ29JvIOsBDEEnan5DPu9t3To9VRlMzA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "picomatch": "^2.2.1"
      },
      "engines": {
        "node": ">=8.10.0"
      }
    },
    "node_modules/require-from-string": {
      "version": "2.0.2",
      "resolved": "https://registry.npmjs.org/require-from-string/-/require-from-string-2.0.2.tgz",
      "integrity": "sha512-Xf0nWe6RseziFMu+Ap9biiUbmplq6S9/p+7w7YXP/JBHhrUDDUhwa+vANyubuqfZWTveU//DYVGsDG7RKL/vEw==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/resolve-from": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/resolve-from/-/resolve-from-4.0.0.tgz",
      "integrity": "sha512-pb/MYmXstAkysRFx8piNI1tGFNQIFA3vkE3Gq4EuA1dF6gHp/+vgZqsCGJapvy8N3Q+4o7FwvquPJcnZ7RYy4g==",
      "dev": true,
      "engines": {
        "node": ">=4"
      }
    },
    "node_modules/reusify": {
      "version": "1.1.0",
      "resolved": "https://registry.npmjs.org/reusify/-/reusify-1.1.0.tgz",
      "integrity": "sha512-g6QUff04oZpHs0eG5p83rFLhHeV00ug/Yf9nZM6fLeUrPguBTkTQOdpAWWspMh55TZfVQDPaN3NQJfbVRAxdIw==",
      "dev": true,
      "engines": {
        "iojs": ">=1.0.0",
        "node": ">=0.10.0"
      }
    },
    "node_modules/run-parallel": {
      "version": "1.2.0",
      "resolved": "https://registry.npmjs.org/run-parallel/-/run-parallel-1.2.0.tgz",
      "integrity": "sha512-5l4VyZR86LZ/lDxZTR6jqL8AFE2S0IFLMP26AbjsLVADxHdhB/c0GUsH+y39UfCi3dzz8OlQuPmnaJOMoDHQBA==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/feross"
        },
        {
          "type": "patreon",
          "url": "https://www.patreon.com/feross"
        },
        {
          "type": "consulting",
          "url": "https://feross.org/support"
        }
      ],
      "dependencies": {
        "queue-microtask": "^1.2.2"
      }
    },
    "node_modules/safe-buffer": {
      "version": "5.2.1",
      "resolved": "https://registry.npmjs.org/safe-buffer/-/safe-buffer-5.2.1.tgz",
      "integrity": "sha512-rp3So07KcdmmKbGvgaNxQSJr7bGVSVk5S9Eq1F+ppbRo70+YeaDxkw5Dd8NPN+GD6bjnYm2VuPuCXmpuYvmCXQ==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/feross"
        },
        {
          "type": "patreon",
          "url": "https://www.patreon.com/feross"
        },
        {
          "type": "consulting",
          "url": "https://feross.org/support"
        }
      ]
    },
    "node_modules/semver": {
      "version": "7.8.6",
      "resolved": "https://registry.npmjs.org/semver/-/semver-7.8.6.tgz",
      "integrity": "sha512-9lpSSU4Mly3mrtruwLs1eLK6+gzbzqeBFwRNjIjE+9LuDpWdYctrQlQ3ej1Ilgi7gknpsTRnPoLP8DpCHqHIJw==",
      "dev": true,
      "license": "ISC",
      "bin": {
        "semver": "bin/semver.js"
      },
      "engines": {
        "node": ">=10"
      }
    },
    "node_modules/shebang-command": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/shebang-command/-/shebang-command-2.0.0.tgz",
      "integrity": "sha512-kHxr2zZpYtdmrN1qDjrrX/Z1rR1kG8Dx+gkpK1G4eXmvXswmcE1hTWBWYUzlraYw1/yZp6YuDY77YtvbN0dmDA==",
      "dev": true,
      "dependencies": {
        "shebang-regex": "^3.0.0"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/shebang-regex": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/shebang-regex/-/shebang-regex-3.0.0.tgz",
      "integrity": "sha512-7++dFhtcx3353uBaq8DDR4NuxBetBzC7ZQOhmTQInHEd6bSrXdiEyzCvG07Z44UYdLShWUyXt5M/yhz8ekcb1A==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/signal-exit": {
      "version": "4.1.0",
      "resolved": "https://registry.npmjs.org/signal-exit/-/signal-exit-4.1.0.tgz",
      "integrity": "sha512-bzyZ1e88w9O1iNJbKnOlvYTrWPDl46O1bG0D3XInv+9tkPrxrN8jUUTiFlDkkmKWgn1M6CfIA13SuGqOa9Korw==",
      "dev": true,
      "engines": {
        "node": ">=14"
      },
      "funding": {
        "url": "https://github.com/sponsors/isaacs"
      }
    },
    "node_modules/simple-update-notifier": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/simple-update-notifier/-/simple-update-notifier-2.0.0.tgz",
      "integrity": "sha512-a2B9Y0KlNXl9u/vsW6sTIu9vGEpfKu2wRV6l1H3XEas/0gUIzGzBoP/IouTcUQbm9JWZLH3COxyn03TYlFax6w==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "semver": "^7.5.3"
      },
      "engines": {
        "node": ">=10"
      }
    },
    "node_modules/slash": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/slash/-/slash-3.0.0.tgz",
      "integrity": "sha512-g9Q1haeby36OSStwb4ntCGGGaKsaVSjQ68fBxoQcutl5fS1vuY18H3wSt3jFyFtrkx+Kz0V1G85A4MyAdDMi2Q==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/slice-ansi": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/slice-ansi/-/slice-ansi-4.0.0.tgz",
      "integrity": "sha512-qMCMfhY040cVHT43K9BFygqYbUPFZKHOg7K73mtTWJRb8pyP3fzf4Ixd5SzdEJQ6MRUg/WBnOLxghZtKKurENQ==",
      "dev": true,
      "dependencies": {
        "ansi-styles": "^4.0.0",
        "astral-regex": "^2.0.0",
        "is-fullwidth-code-point": "^3.0.0"
      },
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/chalk/slice-ansi?sponsor=1"
      }
    },
    "node_modules/source-map-js": {
      "version": "1.2.4",
      "resolved": "https://registry.npmjs.org/source-map-js/-/source-map-js-1.2.4.tgz",
      "integrity": "sha512-J7ZjMvHd9O1fcT/5V09QWaaSl2BbWx3F6O08spde82Namf9UB0GxRVIPiNbVsdKkoizHiSpTodo3vp2bAy91MA==",
      "dev": true,
      "engines": {
        "node": ">=6.0.0"
      }
    },
    "node_modules/streamx": {
      "version": "2.28.1",
      "resolved": "https://registry.npmjs.org/streamx/-/streamx-2.28.1.tgz",
      "integrity": "sha512-zEzXb0s5Cds7tqMH6rhZ05lcJydCWiQPEwiNngVqzsxCc962vLY4Uw+mW7od8kDH258k2Uz/JrOkdIAAhSh9VA==",
      "dev": true,
      "dependencies": {
        "events-universal": "^1.0.0",
        "fast-fifo": "^1.3.2",
        "text-decoder": "^1.1.0"
      }
    },
    "node_modules/string_decoder": {
      "version": "1.3.0",
      "resolved": "https://registry.npmjs.org/string_decoder/-/string_decoder-1.3.0.tgz",
      "integrity": "sha512-hkRX8U1WjJFd8LsDJ2yQ/wWWxaopEsABU1XfkM8A+j0+85JAGppt16cr1Whg6KIbb4okU6Mql6BOj+uup/wKeA==",
      "dev": true,
      "dependencies": {
        "safe-buffer": "~5.2.0"
      }
    },
    "node_modules/string-width": {
      "version": "4.2.3",
      "resolved": "https://registry.npmjs.org/string-width/-/string-width-4.2.3.tgz",
      "integrity": "sha512-wKyQRQpjJ0sIp62ErSZdGsjMJWsap5oRNihHhu6G7JVO/9jIB6UyevL+tXuOqrng8j/cxKTWyWUwvSTriiZz/g==",
      "dev": true,
      "dependencies": {
        "emoji-regex": "^8.0.0",
        "is-fullwidth-code-point": "^3.0.0",
        "strip-ansi": "^6.0.1"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/strip-ansi": {
      "version": "6.0.1",
      "resolved": "https://registry.npmjs.org/strip-ansi/-/strip-ansi-6.0.1.tgz",
      "integrity": "sha512-Y38VPSHcqkFrCpFnQ9vuSXmquuv5oXOKpGeT6aGrr3o3Gc9AlVa6JBfUSOCnbxGGZF+/0ooI7KrPuUSztUdU5A==",
      "dev": true,
      "dependencies": {
        "ansi-regex": "^5.0.1"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/strip-json-comments": {
      "version": "3.1.1",
      "resolved": "https://registry.npmjs.org/strip-json-comments/-/strip-json-comments-3.1.1.tgz",
      "integrity": "sha512-6fPc+R4ihwqP6N/aIv2f1gMH8lOVtWQHoqC4yK6oSDVVocumAsfCqjkXnqiYMhmMwS/mEHLp7Vehlt3ql6lEig==",
      "dev": true,
      "engines": {
        "node": ">=8"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/stylelint": {
      "version": "16.26.1",
      "resolved": "https://registry.npmjs.org/stylelint/-/stylelint-16.26.1.tgz",
      "integrity": "sha512-v20V59/crfc8sVTAtge0mdafI3AdnzQ2KsWe6v523L4OA1bJO02S7MO2oyXDCS6iWb9ckIPnqAFVItqSBQr7jw==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/stylelint"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/stylelint"
        }
      ],
      "dependencies": {
        "@csstools/css-parser-algorithms": "^3.0.5",
        "@csstools/css-syntax-patches-for-csstree": "^1.0.19",
        "@csstools/css-tokenizer": "^3.0.4",
        "@csstools/media-query-list-parser": "^4.0.3",
        "@csstools/selector-specificity": "^5.0.0",
        "@dual-bundle/import-meta-resolve": "^4.2.1",
        "balanced-match": "^2.0.0",
        "colord": "^2.9.3",
        "cosmiconfig": "^9.0.0",
        "css-functions-list": "^3.2.3",
        "css-tree": "^3.1.0",
        "debug": "^4.4.3",
        "fast-glob": "^3.3.3",
        "fastest-levenshtein": "^1.0.16",
        "file-entry-cache": "^11.1.1",
        "global-modules": "^2.0.0",
        "globby": "^11.1.0",
        "globjoin": "^0.1.4",
        "html-tags": "^3.3.1",
        "ignore": "^7.0.5",
        "imurmurhash": "^0.1.4",
        "is-plain-object": "^5.0.0",
        "known-css-properties": "^0.37.0",
        "mathml-tag-names": "^2.1.3",
        "meow": "^13.2.0",
        "micromatch": "^4.0.8",
        "normalize-path": "^3.0.0",
        "picocolors": "^1.1.1",
        "postcss": "^8.5.6",
        "postcss-resolve-nested-selector": "^0.1.6",
        "postcss-safe-parser": "^7.0.1",
        "postcss-selector-parser": "^7.1.0",
        "postcss-value-parser": "^4.2.0",
        "resolve-from": "^5.0.0",
        "string-width": "^4.2.3",
        "supports-hyperlinks": "^3.2.0",
        "svg-tags": "^1.0.0",
        "table": "^6.9.0",
        "write-file-atomic": "^5.0.1"
      },
      "bin": {
        "stylelint": "bin/stylelint.mjs"
      },
      "engines": {
        "node": ">=18.12.0"
      }
    },
    "node_modules/stylelint-config-recommended": {
      "version": "14.0.1",
      "resolved": "https://registry.npmjs.org/stylelint-config-recommended/-/stylelint-config-recommended-14.0.1.tgz",
      "integrity": "sha512-bLvc1WOz/14aPImu/cufKAZYfXs/A/owZfSMZ4N+16WGXLoX5lOir53M6odBxvhgmgdxCVnNySJmZKx73T93cg==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/stylelint"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/stylelint"
        }
      ],
      "engines": {
        "node": ">=18.12.0"
      },
      "peerDependencies": {
        "stylelint": "^16.1.0"
      }
    },
    "node_modules/stylelint-config-standard": {
      "version": "36.0.1",
      "resolved": "https://registry.npmjs.org/stylelint-config-standard/-/stylelint-config-standard-36.0.1.tgz",
      "integrity": "sha512-8aX8mTzJ6cuO8mmD5yon61CWuIM4UD8Q5aBcWKGSf6kg+EC3uhB+iOywpTK4ca6ZL7B49en8yanOFtUW0qNzyw==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/stylelint"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/stylelint"
        }
      ],
      "dependencies": {
        "stylelint-config-recommended": "^14.0.1"
      },
      "engines": {
        "node": ">=18.12.0"
      },
      "peerDependencies": {
        "stylelint": "^16.1.0"
      }
    },
    "node_modules/stylelint/node_modules/balanced-match": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/balanced-match/-/balanced-match-2.0.0.tgz",
      "integrity": "sha512-1ugUSr8BHXRnK23KfuYS+gVMC3LB8QGH9W1iGtDPsNWoQbgtXSExkBu2aDR4epiGWZOjZsj6lDl/N/AqqTC3UA==",
      "dev": true
    },
    "node_modules/stylelint/node_modules/file-entry-cache": {
      "version": "11.1.5",
      "resolved": "https://registry.npmjs.org/file-entry-cache/-/file-entry-cache-11.1.5.tgz",
      "integrity": "sha512-+PFTHITI08JIGhnNpGNI8T8inUpgZfk3GNEqfT9R2zZV2iFXg3CvqzSl/uEhs7TSGujYRELEANyDvS8Fj7+S7Q==",
      "dev": true,
      "dependencies": {
        "flat-cache": "^6.1.23"
      }
    },
    "node_modules/stylelint/node_modules/flat-cache": {
      "version": "6.1.23",
      "resolved": "https://registry.npmjs.org/flat-cache/-/flat-cache-6.1.23.tgz",
      "integrity": "sha512-f++BY9pTk+983xK1FLzlLpmM0i0z+jHmx3QESGkURMXujQZz1k5wzwX6hjnQ8goaD0B+sYnDK1yZ6MTyZfUaqA==",
      "dev": true,
      "dependencies": {
        "cacheable": "^2.5.0",
        "flatted": "^3.4.2",
        "hookified": "^1.15.0"
      }
    },
    "node_modules/stylelint/node_modules/ignore": {
      "version": "7.0.17",
      "resolved": "https://registry.npmjs.org/ignore/-/ignore-7.0.17.tgz",
      "integrity": "sha512-0c3zcBRlWmcKhcIQWckzkYncJRv5HHB8O32wO/FcWL8DDXWDJgiEF6SX9ThbTv5h/eZ+xJK+VvDjjQ+cQJhp3Q==",
      "dev": true,
      "engines": {
        "node": ">= 4"
      }
    },
    "node_modules/stylelint/node_modules/resolve-from": {
      "version": "5.0.0",
      "resolved": "https://registry.npmjs.org/resolve-from/-/resolve-from-5.0.0.tgz",
      "integrity": "sha512-qYg9KP24dD5qka9J47d0aVky0N+b4fTU89LN9iDnjB5waksiC49rvMB0PrUJQGoTmH50XPiqOvAjDfaijGxYZw==",
      "dev": true,
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/supports-color": {
      "version": "7.2.0",
      "resolved": "https://registry.npmjs.org/supports-color/-/supports-color-7.2.0.tgz",
      "integrity": "sha512-qpCAvRl9stuOHveKsn7HncJRvv501qIacKzQlO/+Lwxc9+0q2wLyv4Dfvt80/DPn2pqOBsJdDiogXGR9+OvwRw==",
      "dev": true,
      "dependencies": {
        "has-flag": "^4.0.0"
      },
      "engines": {
        "node": ">=8"
      }
    },
    "node_modules/supports-hyperlinks": {
      "version": "3.2.0",
      "resolved": "https://registry.npmjs.org/supports-hyperlinks/-/supports-hyperlinks-3.2.0.tgz",
      "integrity": "sha512-zFObLMyZeEwzAoKCyu1B91U79K2t7ApXuQfo8OuxwXLDgcKxuwM+YvcbIhm6QWqz7mHUH1TVytR1PwVVjEuMig==",
      "dev": true,
      "dependencies": {
        "has-flag": "^4.0.0",
        "supports-color": "^7.0.0"
      },
      "engines": {
        "node": ">=14.18"
      },
      "funding": {
        "url": "https://github.com/chalk/supports-hyperlinks?sponsor=1"
      }
    },
    "node_modules/svg-tags": {
      "version": "1.0.0",
      "resolved": "https://registry.npmjs.org/svg-tags/-/svg-tags-1.0.0.tgz",
      "integrity": "sha512-ovssysQTa+luh7A5Weu3Rta6FJlFBBbInjOh722LIt6klpU2/HtdUbszju/G4devcvk8PGt7FCLv5wftu3THUA==",
      "dev": true
    },
    "node_modules/table": {
      "version": "6.10.2",
      "resolved": "https://registry.npmjs.org/table/-/table-6.10.2.tgz",
      "integrity": "sha512-8hxlFbKvz0li0OBM24GXVZjoY+tUweFlcLAiJVoSSg9+J/SyigcLPcNDcq9uIH6GaB1P6YN4WLPFblhWxetPHQ==",
      "dev": true,
      "dependencies": {
        "ajv": "^8.0.1",
        "slice-ansi": "^4.0.0",
        "string-width": "^4.2.3",
        "strip-ansi": "^6.0.1"
      },
      "engines": {
        "node": ">=10.0.0"
      }
    },
    "node_modules/table/node_modules/ajv": {
      "version": "8.20.0",
      "resolved": "https://registry.npmjs.org/ajv/-/ajv-8.20.0.tgz",
      "integrity": "sha512-Thbli+OlOj+iMPYFBVBfJ3OmCAnaSyNn4M1vz9T6Gka5Jt9ba/HIR56joy65tY6kx/FCF5VXNB819Y7/GUrBGA==",
      "dev": true,
      "dependencies": {
        "fast-deep-equal": "^3.1.3",
        "fast-uri": "^3.0.1",
        "json-schema-traverse": "^1.0.0",
        "require-from-string": "^2.0.2"
      },
      "funding": {
        "type": "github",
        "url": "https://github.com/sponsors/epoberezkin"
      }
    },
    "node_modules/table/node_modules/json-schema-traverse": {
      "version": "1.0.0",
      "resolved": "https://registry.npmjs.org/json-schema-traverse/-/json-schema-traverse-1.0.0.tgz",
      "integrity": "sha512-NM8/P9n3XjXhIZn1lLhkFaACTOURQXjWhV4BA/RnOv8xvgqtqpAX9IO4mRQxSx1Rlo4tqzeqb0sOlruaOy3dug==",
      "dev": true
    },
    "node_modules/tar-stream": {
      "version": "3.3.0",
      "resolved": "https://registry.npmjs.org/tar-stream/-/tar-stream-3.3.0.tgz",
      "integrity": "sha512-rQZZfW2Q4YDCFJyP8KFDG+gfMzcOHaMYq0gb9jzH2gsK0P5qXVpu+UoKE1qaZcs3/R6QVkJr2228nlZoM1V5PA==",
      "dev": true,
      "dependencies": {
        "b4a": "^1.9.0",
        "bare-fs": "^4.8.2",
        "fast-fifo": "^1.3.2",
        "streamx": "^2.28.1"
      }
    },
    "node_modules/teex": {
      "version": "1.0.1",
      "resolved": "https://registry.npmjs.org/teex/-/teex-1.0.1.tgz",
      "integrity": "sha512-eYE6iEI62Ni1H8oIa7KlDU6uQBtqr4Eajni3wX7rpfXD8ysFx8z0+dri+KWEPWpBsxXfxu58x/0jvTVT1ekOSg==",
      "dev": true,
      "dependencies": {
        "streamx": "^2.12.5"
      }
    },
    "node_modules/text-decoder": {
      "version": "1.2.7",
      "resolved": "https://registry.npmjs.org/text-decoder/-/text-decoder-1.2.7.tgz",
      "integrity": "sha512-vlLytXkeP4xvEq2otHeJfSQIRyWxo/oZGEbXrtEEF9Hnmrdly59sUbzZ/QgyWuLYHctCHxFF4tRQZNQ9k60ExQ==",
      "dev": true,
      "dependencies": {
        "b4a": "^1.6.4"
      }
    },
    "node_modules/to-regex-range": {
      "version": "5.0.1",
      "resolved": "https://registry.npmjs.org/to-regex-range/-/to-regex-range-5.0.1.tgz",
      "integrity": "sha512-65P7iz6X5yEr1cwcgvQxbbIw7Uk3gOy5dIdtZ4rDveLqhrdJP+Li/Hx6tyK0NEb+2GCyneCMJiGqrADCSNk8sQ==",
      "dev": true,
      "dependencies": {
        "is-number": "^7.0.0"
      },
      "engines": {
        "node": ">=8.0"
      }
    },
    "node_modules/touch": {
      "version": "3.1.1",
      "resolved": "https://registry.npmjs.org/touch/-/touch-3.1.1.tgz",
      "integrity": "sha512-r0eojU4bI8MnHr8c5bNo7lJDdI2qXlWWJk6a9EAFG7vbhTjElYhBVS3/miuE0uOuoLdb8Mc/rVfsmm6eo5o9GA==",
      "dev": true,
      "license": "ISC",
      "bin": {
        "nodetouch": "bin/nodetouch.js"
      }
    },
    "node_modules/type-check": {
      "version": "0.4.0",
      "resolved": "https://registry.npmjs.org/type-check/-/type-check-0.4.0.tgz",
      "integrity": "sha512-XleUoc9uwGXqjWwXaUTZAmzMcFZ5858QA2vvx1Ur5xIcixXIP+8LnFDgRplU30us6teqdlskFfu+ae4K79Ooew==",
      "dev": true,
      "dependencies": {
        "prelude-ls": "^1.2.1"
      },
      "engines": {
        "node": ">= 0.8.0"
      }
    },
    "node_modules/undefsafe": {
      "version": "2.0.5",
      "resolved": "https://registry.npmjs.org/undefsafe/-/undefsafe-2.0.5.tgz",
      "integrity": "sha512-WxONCrssBM8TSPRqN5EmsjVrsv4A8X12J4ArBiiayv3DyyG3ZlIg6yysuuSYdZsVz3TKcTg2fd//Ujd4CHV1iA==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/uri-js": {
      "version": "4.4.1",
      "resolved": "https://registry.npmjs.org/uri-js/-/uri-js-4.4.1.tgz",
      "integrity": "sha512-7rKUyy33Q1yc98pQ1DAmLtwX109F7TIfWlW1Ydo8Wl1ii1SeHieeh0HHfPeL2fMXK6z0s8ecKs9frCuLJvndBg==",
      "dev": true,
      "dependencies": {
        "punycode": "^2.1.0"
      }
    },
    "node_modules/util-deprecate": {
      "version": "1.0.2",
      "resolved": "https://registry.npmjs.org/util-deprecate/-/util-deprecate-1.0.2.tgz",
      "integrity": "sha512-EPD5q1uXyFxJpCrLnCc1nHnq3gOa6DZBocAIiI2TaSCA7VCJ1UJDMagCzIkXNsUYfD1daK//LTEQ8xiIbrHtcw==",
      "dev": true
    },
    "node_modules/which": {
      "version": "2.0.2",
      "resolved": "https://registry.npmjs.org/which/-/which-2.0.2.tgz",
      "integrity": "sha512-BLI3Tl1TW3Pvl70l3yq3Y64i+awpwXqsGBYWkkqMtnbXgrMD+yj7rhW0kuEDxzJaYXGjEW5ogapKNMEKNMjibA==",
      "dev": true,
      "dependencies": {
        "isexe": "^2.0.0"
      },
      "bin": {
        "node-which": "bin/node-which"
      },
      "engines": {
        "node": ">= 8"
      }
    },
    "node_modules/word-wrap": {
      "version": "1.2.5",
      "resolved": "https://registry.npmjs.org/word-wrap/-/word-wrap-1.2.5.tgz",
      "integrity": "sha512-BN22B5eaMMI9UMtjrGd5g5eCYPpCPDUy0FJXbYsaT5zYxjFOckS53SQDE3pWkVoWpHXVb3BrYcEN4Twa55B5cA==",
      "dev": true,
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/write-file-atomic": {
      "version": "5.0.1",
      "resolved": "https://registry.npmjs.org/write-file-atomic/-/write-file-atomic-5.0.1.tgz",
      "integrity": "sha512-+QU2zd6OTD8XWIJCbffaiQeH9U73qIqafo1x6V1snCWYGJf6cVE0cDR4D8xRzcEnfI21IFrUPzPGtcPf8AC+Rw==",
      "dev": true,
      "dependencies": {
        "imurmurhash": "^0.1.4",
        "signal-exit": "^4.0.1"
      },
      "engines": {
        "node": "^14.17.0 || ^16.13.0 || >=18.0.0"
      }
    },
    "node_modules/yocto-queue": {
      "version": "0.1.0",
      "resolved": "https://registry.npmjs.org/yocto-queue/-/yocto-queue-0.1.0.tgz",
      "integrity": "sha512-rVksvsnNCdJ/ohGc6xgPwyN8eheCxsiLM8mxuE/t/mOVqJewPuO1miLpTHQiRgTKCLexL4MeAFVagts7HmNZ2Q==",
      "dev": true,
      "engines": {
        "node": ">=10"
      },
      "funding": {
        "url": "https://github.com/sponsors/sindresorhus"
      }
    },
    "node_modules/zip-stream": {
      "version": "6.0.1",
      "resolved": "https://registry.npmjs.org/zip-stream/-/zip-stream-6.0.1.tgz",
      "integrity": "sha512-zK7YHHz4ZXpW89AHXUPbQVGKI7uvkd3hzusTdotCg1UxyaVtg0zFJSTfW/Dq5f7OBBVnq6cZIaC8Ti4hb6dtCA==",
      "dev": true,
      "dependencies": {
        "archiver-utils": "^5.0.0",
        "compress-commons": "^6.0.2",
        "readable-stream": "^4.0.0"
      },
      "engines": {
        "node": ">= 14"
      }
    }
  }
}
```

## package.json

**Размер:** 2254 байт · **Строк:** 52 · **SHA-256:** `827b33266f9a46b1f07b11bd2defc2f6d2177d8d37e73d5f609eb558ef8d1aec`

```json
{
  "name": "zakupki-app",
  "version": "7.0.0",
  "description": "Локальное приложение Битрикс24 «АЛЬТЕРНАТИВА · Закупки»",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "build": "node scripts/build.js",
    "watch": "npx nodemon --watch src/js --watch src/css --ext js,css,html -x \"node scripts/build.js\"",
    "lint:css": "stylelint \"src/css/**/*.css\"",
    "lint:css:fix": "stylelint \"src/css/**/*.css\" --fix",
    "lint:js": "eslint \"src/js/**/*.js\"",
    "lint:js:fix": "eslint \"src/js/**/*.js\" --fix",
    "lint": "npm run lint:css && npm run lint:js",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "audit:css": "node scripts/audit-css.js",
    "extract:classes": "node scripts/extract-classes.js",
    "check": "npm run format:check && npm run lint && npm run audit:css",
    "clean": "node -e \"require('node:fs').rmSync('dist', { recursive: true, force: true })\"",
    "release": "npm run clean && npm run build && npm run check",
    "start": "npm run watch",
    "split": "node scripts/split-file.js",
    "context:update": "node scripts/update-project-context.js",
    "context:watch": "nodemon --watch . --ignore .git/** --ignore node_modules/** --ignore dist/** --ignore backup/** --ignore backup_before_refactor/** --ignore docs/PROJECT_CONTEXT.md --ignore docs/PROJECT_CONTEXT.md.tmp --ignore docs/context-chunks/** --ignore css-audit-report.md --ignore used-classes.txt --ext js,mjs,cjs,css,html,json,md,mdx,txt,yml,yaml,svg,ts,tsx,jsx,xml,py,sh,ps1,sql,ini,bat,cmd,go,rs,java,c,cpp,h --delay 500ms --exec \"npm run context:update && npm run context:split\"",
    "context:split": "node scripts/split-project-context.js"
  },
  "devDependencies": {
    "@eslint/js": "^9.39.0",
    "archiver": "^7.0.1",
    "esbuild": "^0.28.2",
    "eslint": "^9.39.0",
    "globals": "^15.15.0",
    "nodemon": "^3.1.0",
    "prettier": "^3.10.1",
    "stylelint": "^16.26.1",
    "stylelint-config-standard": "^36.0.1"
  },
  "dependencies": {
    "buffer": "^6.0.3"
  },
  "overrides": {
    "glob": "^14.0.2",
    "minimatch": "^11.0.1"
  },
  "engines": {
    "node": ">=20.0.0"
  },
  "allowScripts": {
    "esbuild@0.28.2": true
  }
}
```

## README.md

**Размер:** 16540 байт · **Строк:** 192 · **SHA-256:** `7ef3321b90d4b034f80b8e1193b0eb3bc0758fc6a12e0b05dc1fd1cc042abfae`

````md
# АЛЬТЕРНАТИВА · Закупки

Локальное веб-приложение для работы с закупками в **Битрикс24**. Приложение открывается в контексте портала и использует его CRM, задачи и уведомления.

> **Версия:** 7.0.0 · **Node.js:** 20+

## Содержание

- [Возможности](#возможности)
- [Как устроен проект](#как-устроен-проект)
- [Начало работы](#начало-работы)
- [Команды](#команды)
- [Стиль кода](#стиль-кода)
- [Сборка и установка в Битрикс24](#сборка-и-установка-в-битрикс24)
- [Настройки портала](#настройки-портала)
- [Технологии и проверки](#технологии-и-проверки)
- [Статус проекта](#статус-проекта)

## Возможности

- Просмотр закупок во вкладках **«Мои запросы»**, **«Входящие (Действия)»** и **«Все закупки»**.
- Представление закупок карточками или таблицей, поиск, сортировка и изменение порядка перетаскиванием.
- Создание и сопровождение закупок: позиции, суммы, сроки, согласование, возврат на доработку, делегирование и загрузка счёта.
- Workflow-действия открываются в отдельных модальных окнах; общий обработчик работает с полями отправленной формы.
- Работа с ролями и настройками приложения, включая тестовый режим и просмотр интерфейса от разных ролей.
- Уведомления о закупках через чат-бота Битрикс24 и групповой чат.
- Разбор данных о товаре по ссылке или с помощью ИИ; поддерживаются вставка и обработка позиций в формах.
- Светлая и тёмная темы, адаптивный интерфейс для мобильных устройств.

## Как устроен проект

```text
.
├── src/
│   ├── index.html               # HTML-точка входа приложения
│   ├── css/
│   │   ├── base/                # Токены, reset и типографика
│   │   ├── components/          # Кнопки, карточки, таблицы и уведомления
│   │   ├── forms/               # Общие поля, создание и AI-разбор
│   │   ├── modals/              # Общая основа и стили семейств модалок
│   │   ├── animations/          # Общие keyframes
│   │   ├── responsive/          # Адаптивные переопределения
│   │   └── styles.css           # Порядок подключения CSS
│   └── js/
│       ├── core/                # Конфигурация, состояние, утилиты, запуск
│       ├── api/                 # Интеграции с REST API Битрикс24, синхронизация и кэш
│       ├── logic/               # Бизнес-действия, роли и настройки
│       └── ui/                  # Отображение, формы, модальные окна и парсеры
├── scripts/
│   ├── build.js                 # Сборка HTML и ZIP-релиза
│   ├── audit-css.js             # Аудит переноса CSS
│   ├── extract-classes.js       # Поиск используемых CSS-классов
│   ├── split-file.js            # Разбиение произвольного файла на части
│   ├── split-project-context.js # Нарезка контекста для моделей
│   └── update-project-context.js # Обновление полного контекста
├── .audit/                      # Отчёты об архитектуре и аудитах
├── dist/                        # Результаты сборки (создаются локально)
├── docs/                         # Полный контекст проекта
├── examples/                     # Изолированные макеты карточек
├── eslint.config.mjs            # Конфигурация ESLint
├── .stylelintrc.json            # Конфигурация Stylelint
├── .prettierrc.json             # Единые правила форматирования
├── .prettierignore              # Исключения для форматирования
└── package.json                 # Зависимости и команды npm
```

### Основные части приложения

| Каталог         | Назначение                                                                     |
| --------------- | ------------------------------------------------------------------------------ |
| `src/js/core/`  | Параметры портала, глобальное состояние, общие функции и инициализация         |
| `src/js/api/`   | Запросы к Битрикс24, работа с закупками и задачами, бот, уведомления и кэш     |
| `src/js/logic/` | Роли, действия над закупками и административные настройки                      |
| `src/js/ui/`    | Списки и таблицы, формы, модальные окна, подсказки и разбор ссылок/изображений |
| `src/css/`      | Стили по слоям и компонентам; `styles.css` задаёт порядок их подключения       |
| `scripts/`      | Сборка приложения, аудит CSS и утилиты для работы с файлами                    |
| `.audit/`       | Документация с результатами анализа проекта; не участвует в сборке             |

Данные закупок и задач хранятся в Битрикс24. Настройки приложения и часть кэша сохраняются в `app.option` портала и `localStorage` браузера.

## Начало работы

Установите [Node.js 20 или новее](https://nodejs.org/), затем в корне проекта выполните:

```bash
npm install
```

Для разработки с автоматической пересборкой при изменениях в `src/`:

```bash
npm run watch
```

`npm run start` — короткий псевдоним команды `watch`.

Приложению нужен авторизованный контекст Битрикс24. Открытие `src/index.html` напрямую в браузере не предоставляет доступ к порталу и его REST API.

## Команды

| Команда                                   | Что делает                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `npm run build`                           | Собирает HTML-приложение и ZIP-архив для установки                              |
| `npm run lint`                            | Запускает Stylelint для CSS и ESLint для JavaScript                             |
| `npm run lint:css`                        | Проверяет CSS                                                                   |
| `npm run lint:js`                         | Проверяет JavaScript                                                            |
| `npm run format`                          | Приводит исходный код и документацию к единому стилю                            |
| `npm run format:check`                    | Проверяет форматирование без изменения файлов                                   |
| `npm run extract:classes`                 | Собирает список CSS-классов из готового `dist/index.html`                       |
| `npm run audit:css`                       | Сравнивает текущие стили с эталонной таблицей `backup/styles.css`               |
| `npm run check`                           | Проверяет форматирование, запускает линтеры и аудит CSS                         |
| `npm run release`                         | Очищает `dist/`, собирает приложение и запускает проверки                       |
| `npm run split -- <файл> [строк-в-части]` | Разбивает указанный файл на текстовые части                                     |
| `npm run context:update`                  | Обновляет полный контекст проекта в `docs/PROJECT_CONTEXT.md`                   |
| `npm run context:watch`                   | Следит за изменениями текстовых файлов проекта и обновляет контекст и его чанки |
| `npm run context:split`                   | Делит контекст на Markdown-части в `docs/context-chunks/`                       |

> **Для CSS-аудита:** в Git сохраняется только `backup/styles.css` — эталон для `audit:css`. Остальные старые копии из `backup/` исключены.

Перед запуском `npm run extract:classes` сначала выполните `npm run build`. Скрипт создаёт локальный `used-classes.txt`, который исключён из Git. Макеты из `examples/` не входят в сборку приложения.

## Стиль кода

Для HTML, CSS, JavaScript, JSON и Markdown используется Prettier: отступы — два пробела,
строки в JavaScript — в одинарных кавычках, строки в CSS — в двойных, переносы строк — LF. Запускайте
`npm run format` перед отправкой изменений; `npm run format:check` проверяет соблюдение стиля.

Комментарии должны быть краткими и объяснять причину или неочевидное поведение. Для кратких
пояснений используйте `//` в JavaScript и `/* ... */` в CSS; документационные блоки `/** ... */`
оставляйте для описания контрактов и публичных точек входа. Не добавляйте комментарии,
повторяющие код.

Чтобы наблюдать за проектом и автоматически пересобирать контекст и чанки, оставьте запущенной команду:

```bash
npm run context:watch
```

Для ручного обновления контекста и его разбиения:

```bash
npm run context:update
npm run context:split
```

По умолчанию размер каждого чанка ограничен 24 000 байтами UTF-8 (это ориентир по размеру, не точное число токенов). Большие исходные файлы разбиваются по строкам и помечаются номерами частей и диапазонами строк. Лимит можно изменить, например: `npm run context:split -- --max-bytes 16000`. Сгенерированные части имеют имена `project-context-001.md` и далее.

## Сборка и установка в Битрикс24

Соберите приложение:

```bash
npm run build
```

В каталоге `dist/` появятся:

- `index.html` — готовая страница приложения со встроенными CSS-стилями и JavaScript;
- `releases/app_<дата>_<время>.zip` — архив с `index.html` для загрузки в Битрикс24.

Сборка берёт порядок JavaScript-модулей из локальных `<script>`-ссылок в `src/index.html`, разворачивает CSS `@import` и подставляет `APP_BUILD_ID`. В итоговом HTML сохраняются переносы строк и короткие указатели на исходные модули для удобства чтения. Идентификатор берётся из Git; если Git недоступен, используется `dev`.

Далее создайте или обновите локальное приложение в Битрикс24 и загрузите ZIP-архив из `dist/releases/`. Убедитесь, что приложение открывается в контексте портала, а ему предоставлены необходимые права для используемых методов CRM, пользователей, задач и уведомлений.

Разбор ссылок и анализ изображений с помощью ИИ обращаются к внешнему Cloudflare Worker. Его исходный код и настройка не входят в этот репозиторий; для этих функций Worker должен быть доступен приложению.

## Настройки портала

Портально-зависимые значения задаются в [src/js/core/config.js](src/js/core/config.js). Перед переносом приложения на другой портал проверьте идентификаторы сущности и категории, системного пользователя и соответствие полей CRM в `DEFAULT_MAPPING`.

| Параметр            | Назначение                                     |
| ------------------- | ---------------------------------------------- |
| `ENTITY_TYPE_ID`    | ID смарт-процесса закупок                      |
| `currentCategoryId` | ID категории смарт-процесса                    |
| `systemUserId`      | ID системного пользователя                     |
| `DEFAULT_MAPPING`   | Связь логических полей приложения с полями CRM |
| `CACHE_KEY`         | Ключ кэша метаданных в `localStorage`          |

Также в административной панели приложения настраиваются роли и отделы, сопоставление полей CRM, стадии, бот и параметры уведомлений.

## Технологии и проверки

- **Клиент:** HTML, CSS и Vanilla JavaScript без фронтенд-фреймворка.
- **Платформа:** SDK и REST API Битрикс24.
- **Сборка:** Node.js, `archiver`; модули в браузере подключаются в определённом порядке.
- **Качество кода:** Prettier, ESLint, Stylelint и дополнительные проверки CSS.

Автоматический тестовый раннер и команда `npm test` в проекте не настроены.

## Статус проекта

Проект имеет внутреннее назначение и не предназначен для публикации как npm-пакет (`"private": true` в `package.json`). Отдельный файл лицензии в репозитории не указан.
````

## scripts/audit-css.js

**Размер:** 23884 байт · **Строк:** 645 · **SHA-256:** `b8807117217bb3cd4a5f42653eb8afd929daf95e8ad38035ddfefb604541717d`

```js
#!/usr/bin/env node
/* ============================================================
   АУДИТОР CSS-ПЕРЕНОСА — Альтернатива · Закупки v7 (v3)
   backup/styles.css → src/css/*.css + dist/index.html + src/js/**
   Фиксы:
   - A1: вырезание <script>/<style> перед парсингом class=""
   - A2: покрытость класса через вхождение в любой селектор
   - A3: корректный regex теней (не ловит определения)
   - A4: allowlist !important по контексту
   - A5: расширенная z-шкала
   - A6: сканирование src/js/**.js на динамические классы
   - A7: расширенные REMOVED/RENAME_MAP
   - A8: фильтрация data-атрибутов из JS-классов
   Запуск: npm run audit:css
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OLD_FILE = path.join(ROOT, 'backup', 'styles.css');
const SRC_DIR = path.join(ROOT, 'src', 'css');
const ENTRY = path.join(SRC_DIR, 'styles.css');
const DIST_HTML = path.join(ROOT, 'dist', 'index.html');
const JS_DIR = path.join(ROOT, 'src', 'js');
const OUT_MD = path.join(ROOT, 'css-audit-report.md');

/* ── КОНФИГ: намеренные изменения ── */

const RENAME_MAP = {
  '.brand-text': '.brand-wordmark',
  '.user-info': '.user-display',
  '.search-bar svg': '.search-icon',
  '.tab-btn svg': '.tab-icon',
  '.role-viewer': '.control-select',
  '.note-card[data-stage-color]::before': '.note-card::before',
  '.test-mode-wrapper input': '.test-mode-wrapper input[type="checkbox"]',
  '.data-table tr:hover': '.data-table tbody tr:hover',
};

const REMOVED = {
  '.user-info b': '.user-display рендерится без <b>',
  '.btn-icon': 'не используется (заменён .action-icon-btn)',
  '.btn-approval-submit': 'не используется (заменён .btn-primary)',
  '.btn-approval-submit:hover': 'не используется',
  '.action-icon-btn.primary': 'не используется',
  '.action-icon-btn.dark': 'не используется',
  '.action-icon-btn:active': 'не используется (animations.css даёт scale)',
  '.note-badge.postponed': 'P24/решения 54,58 — но JS пока рендерит → добавлен в cards.css',
  '.data-table .btn': 'P2',
  '.data-table .btn:hover': 'P2 → transform:none в table.css',
  '.data-table .action-icon-btn:hover': 'P2',
  '.form-group input[type="date"]::after': 'нативный picker-индикатор',
  '.log-panel.open': 'P22 — логи теперь static-вкладка',
  '.btn-logs:hover': 'decision 51',
  '.pos-main .det-link[style*="display:none"]': 'decision 19',
  '.pos-main .det-link[style*="display: none"]': 'decision 19',
  '.cs-step:focus': 'P9 — outline-хаки не нужны',
  '.cs-step:focus-visible': 'P9',
  '.cs-step:active': 'P9',
  '.pos-head:focus': 'P9',
  '.pos-head:focus-visible': 'P9',
};

const EXCLUDE_SELECTORS = new Set([
  ':root',
  '*',
  'body',
  'html',
  'body *',
  '*::before',
  '*::after',
]);
const TOKEN_ALLOW = new Set(['--stage-color', '--i']);

const KNOWN_DUP = [
  ['.note-card', 'cards ↔ animations: стаггер'],
  ['.modal-overlay', 'modals ↔ animations'],
  ['.modal', 'modals ↔ animations'],
  ['.modal.sheet', 'modals ↔ animations'],
  ['.tab-btn', 'layout ↔ animations: ::after индикатор'],
  ['.btn', 'buttons ↔ animations: transform'],
  ['.btn:hover', 'buttons ↔ animations'],
  ['.btn:active', 'buttons ↔ animations'],
  ['.action-icon-btn', 'buttons ↔ animations'],
  ['.action-icon-btn:hover', 'buttons ↔ animations'],
  ['.view-btn', 'layout ↔ animations'],
  ['.admin-tab', 'admin ↔ animations'],
  ['.dep-chip', 'admin ↔ animations'],
  ['.toast', 'toasts ↔ animations'],
  ['.fab-btn', 'buttons ↔ animations'],
  ['.step-panel.active', 'forms ↔ animations'],
  ['.notes-grid', 'cards ↔ animations'],
  ['.table-view', 'table ↔ animations'],
  ['.app-layout', 'layout ↔ mobile'],
  ['.sidebar', 'layout ↔ mobile'],
  ['.topbar', 'layout ↔ mobile'],
  ['.search-bar', 'layout ↔ mobile'],
  ['.main-content', 'layout ↔ mobile'],
  ['.data-table td', 'table ↔ mobile (media)'],
  ['.data-table th', 'table ↔ mobile (media)'],
  ['h1', 'typography: групповое + размер'],
  ['h2', 'typography: групповое + размер'],
  ['h3', 'typography: групповое + размер'],
  ['h4', 'typography: групповое + размер'],
  ['h5', 'typography: групповое + размер'],
  ['h6', 'typography: групповое + размер'],
];

const IMPORTANT_OK = [
  /\[hidden\]/,
  /link-hidden/,
  /prefers-reduced-motion/,
  /\.cs-fill/,
  /\.hidden/,
];

const ALLOWED_BREAKPOINTS = [1200, 1000, 999, 767, 480];
const ALLOWED_ZINDEX = [
  1, 2, 900, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1100, 1200, 1300, 1400,
];

const FORBIDDEN = [
  { re: /steps\(/g, msg: 'steps()-анимации (P7)' },
  { re: /#111111|#111\b/gi, msg: 'чернила #111 (P7)' },
  { re: /var\(--ink\b/g, msg: 'старый токен --ink' },
  { re: /--brand-blue\b/g, msg: 'старый токен --brand-blue' },
  { re: /var\(--danger\b|var\(--success\b|var\(--warning\b/g, msg: 'старые токены' },
  { re: /box-shadow:\s*[^;]*\b\d+px\s+\d+px\s+0\b/g, msg: 'neo-brutal тень' },
  { re: /border:\s*[23]px\s+solid/g, msg: 'жирная рамка 2–3px' },
  { re: /border-(top|right|bottom|left):\s*3px/g, msg: 'жирная рамка 3px' },
  { re: /radial-gradient\([^)]*rgba\(17/gi, msg: 'точечный фон' },
  { re: /translate\(-\d+px,\s*-?\d+px\)/g, msg: 'hover-сдвиг старой системы' },
  { re: /z-index:\s*(9999|10000|100000|10001)\b/g, msg: 'z-index вне шкалы' },
  { re: /min-width:\s*1200px/g, msg: 'min-width 1200 таблицы' },
  { re: /%23111111|%23111\b/gi, msg: 'чёрный в data-URI' },
  {
    re: /--shadow-(?:sm|md|lg):\s*[^;]*\b\d+px\s+\d+px\s+0\b/g,
    msg: 'hard-offset в определении тени',
  },
];

/* ── УТИЛИТЫ ── */

function makeLineMap(css) {
  const map = new Int32Array(css.length);
  let l = 1;
  for (let k = 0; k < css.length; k++) {
    map[k] = l;
    if (css[k] === '\n') l++;
  }
  return map;
}

function normSel(s) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s*([>+~,])\s*/g, '$1')
    .trim();
}

function splitSelectors(sel) {
  const out = [];
  let depth = 0;
  let buf = '';
  for (const ch of sel) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(buf);
      buf = '';
    } else buf += ch;
  }
  if (buf.trim()) out.push(buf);
  return out.map(normSel).filter(Boolean);
}

function emptyRes() {
  return {
    rules: [],
    keyframes: [],
    imports: [],
    varsDefined: [],
    varUse: [],
    zHard: [],
    breaks: [],
  };
}

function mergeInto(a, b) {
  for (const k of Object.keys(b)) {
    if (Array.isArray(a[k]) && Array.isArray(b[k])) a[k].push(...b[k]);
  }
  return a;
}

/* ── ПАРСЕР CSS ── */

function walk(css, file, ctx, map, res) {
  let i = 0;
  const L = css.length;
  while (i < L) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const e = css.indexOf('*/', i + 2);
      i = e === -1 ? L : e + 2;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    let j = i;
    while (j < L && css[j] !== '{' && css[j] !== ';') j++;
    if (j >= L) break;
    const sel = css.slice(i, j).trim();
    if (css[j] === ';') {
      if (sel.startsWith('@import')) res.imports.push({ sel, file, line: map[i] });
      i = j + 1;
      continue;
    }
    let d = 1,
      k = j + 1;
    while (k < L && d > 0) {
      if (css[k] === '{') d++;
      else if (css[k] === '}') d--;
      k++;
    }
    const body = css.slice(j + 1, k - 1);
    const line = map[i];
    if (sel.startsWith('@keyframes')) {
      res.keyframes.push({ name: sel.replace(/@keyframes\s+/, '').trim(), file, line });
    } else if (
      sel.startsWith('@media') ||
      sel.startsWith('@supports') ||
      sel.startsWith('@layer')
    ) {
      const m = sel.match(/\(\s*max-width:\s*(\d+)px\s*\)/);
      if (m) res.breaks.push({ bp: +m[1], file, line });
      walk(body, file, ctx ? ctx + ' → ' + sel : sel, map, res);
    } else if (sel.startsWith('@font-face') || sel.startsWith('@charset')) {
      /* ignore */
    } else {
      res.rules.push({ sel, body, file, line, ctx });
      for (const v of body.match(/(--[\w-]+)\s*:/g) || [])
        res.varsDefined.push({ name: v.slice(0, -1).trim(), file, line });
      for (const v of body.match(/var\(\s*(--[\w-]+)/g) || [])
        res.varUse.push({ name: v.replace(/var\(\s*/, ''), file, line });
      for (const z of body.match(/z-index:\s*([^;]+)/g) || []) {
        const val = z.replace(/z-index:\s*/, '').trim();
        if (/^\d+$/.test(val)) res.zHard.push({ val, file, line });
      }
    }
    i = k;
  }
  return res;
}

function parseFile(file) {
  const css = fs.readFileSync(file, 'utf8');
  const map = makeLineMap(css);
  const relative = path.relative(SRC_DIR, file).replace(/\\/g, '/');
  const displayName = relative.startsWith('..') ? path.basename(file) : relative;
  const res = walk(css, displayName, '', map, emptyRes());
  res.raw = css;
  res.map = map;
  return res;
}

/* ── СКАН ЗАПРЕЩЁННОГО ── */

function scanForbidden(css, file, map) {
  const hits = [];
  const patterns = FORBIDDEN.map((f) => ({ ...f, re: new RegExp(f.re.source, 'g') }));
  patterns.push({ re: /!important/g, msg: '!important' });
  for (const p of patterns) {
    let m;
    while ((m = p.re.exec(css)) !== null) {
      const line = map[m.index];
      if (p.msg === '!important') {
        const back = css.slice(Math.max(0, m.index - 400), m.index);
        if (IMPORTANT_OK.some((re) => re.test(back))) continue;
      }
      hits.push({
        file,
        line,
        msg: p.msg,
        snippet: css.slice(m.index, m.index + 60).replace(/\n/g, ' '),
      });
    }
  }
  return hits;
}

/* ── KEYFRAMES ── */

function collectAnimations(parsed) {
  const used = new Set();
  for (const r of parsed.rules) {
    const a = r.body.match(/animation(-name)?:\s*([^;]+)/);
    if (!a) continue;
    for (const part of a[2].split(',')) {
      for (const tok of part.trim().split(/\s+/)) {
        if (
          /^[a-zA-Z][\w-]*$/.test(tok) &&
          ![
            'none',
            'infinite',
            'both',
            'forwards',
            'backwards',
            'alternate',
            'linear',
            'ease',
            'ease-in',
            'ease-out',
            'ease-in-out',
            'steps',
            'cubic-bezier',
          ].includes(tok)
        )
          used.add(tok);
      }
    }
  }
  return used;
}

/* ── АНАЛИЗ HTML (A1: вырезание script/style) ── */

function analyzeHTML(html) {
  const clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const results = {
    classes: new Map(),
    ids: [],
    inlineStyles: [],
    bx24Classes: [],
    scriptRefs: [],
  };
  let m;
  const classRegex = /class="([^"]+)"/g;
  while ((m = classRegex.exec(clean)) !== null) {
    const line = html.slice(0, m.index).split('\n').length;
    for (const cls of m[1].split(/\s+/).filter(Boolean)) {
      if (cls.startsWith('data-')) continue;
      if (!results.classes.has(cls)) results.classes.set(cls, []);
      results.classes.get(cls).push(line);
    }
  }
  const idRegex = /\bid="([^"]+)"/g;
  while ((m = idRegex.exec(clean)) !== null) {
    results.ids.push({ id: m[1], line: html.slice(0, m.index).split('\n').length });
  }
  const styleRegex = /style="([^"]+)"/g;
  while ((m = styleRegex.exec(clean)) !== null) {
    results.inlineStyles.push({ style: m[1], line: html.slice(0, m.index).split('\n').length });
  }
  const bx24Regex = /\bb24-[a-z-]+\b/g;
  while ((m = bx24Regex.exec(clean)) !== null) {
    results.bx24Classes.push({ cls: m[0], line: html.slice(0, m.index).split('\n').length });
  }
  const scriptRegex = /<script\s+src="([^"]+)"/g;
  while ((m = scriptRegex.exec(html)) !== null) results.scriptRefs.push(m[1]);
  return results;
}

/* ── СКАН JS-КЛАССОВ (A6 + A8: фильтрация data-атрибутов) ── */

function walkDir(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    const st = fs.statSync(full);
    if (st.isDirectory()) walkDir(full, ext, out);
    else if (f.endsWith(ext)) out.push(full);
  }
  return out;
}

function collectJsClasses() {
  const set = new Set();
  for (const file of walkDir(JS_DIR, '.js')) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/class="([^"{}$]+)"/g))
      for (const c of m[1].split(/\s+/))
        if (/^[a-z][\w-]*$/i.test(c) && !c.startsWith('data-')) set.add(c);
    for (const m of src.matchAll(/classList\.(?:add|toggle|remove)\(([^)]+)\)/g))
      for (const q of m[1].matchAll(/['"]([\w-]+)['"]/g))
        if (/^[a-z][\w-]*$/i.test(q[1]) && !q[1].startsWith('data-')) set.add(q[1]);
    for (const m of src.matchAll(/className\s*=\s*['"]([^"'{}$]+)['"]/g))
      for (const c of m[1].split(/\s+/))
        if (/^[a-z][\w-]*$/i.test(c) && !c.startsWith('data-')) set.add(c);
  }
  return set;
}

/* ── ПОКРЫТОСТЬ КЛАССА (A2) ── */

function buildClassIndex(selSet) {
  const idx = new Set();
  for (const s of selSet) {
    for (const m of s.matchAll(/\.([A-Za-z_][\w-]*)/g)) idx.add(m[1]);
  }
  return idx;
}

/* ── MAIN ── */

function main() {
  if (!fs.existsSync(OLD_FILE)) {
    console.error('Не найден ' + OLD_FILE);
    process.exit(2);
  }
  const oldParsed = parseFile(OLD_FILE);
  const moduleFiles = walkDir(SRC_DIR, '.css')
    .filter((file) => path.resolve(file) !== path.resolve(ENTRY))
    .map((file) => path.relative(SRC_DIR, file).replace(/\\/g, '/'))
    .sort();
  const newParsed = emptyRes();
  const perFile = {};
  const forbiddenAll = [];
  for (const f of moduleFiles) {
    try {
      const p = parseFile(path.join(SRC_DIR, f));
      perFile[f] = p;
      mergeInto(newParsed, p);
      forbiddenAll.push(...scanForbidden(p.raw, f, p.map));
    } catch (e) {
      console.warn(`⚠ ${f}: ${e.message}`);
    }
  }
  const entry = parseFile(ENTRY);

  /* 1. СЕЛЕКТОРЫ */
  const oldSels = new Map();
  for (const r of oldParsed.rules) {
    if (r.ctx.startsWith('@keyframes')) continue;
    for (const s of splitSelectors(r.sel)) {
      if (EXCLUDE_SELECTORS.has(s)) continue;
      if (!oldSels.has(s)) oldSels.set(s, `${r.file}:${r.line}`);
    }
  }
  const newSelSet = new Set();
  for (const r of newParsed.rules) for (const s of splitSelectors(r.sel)) newSelSet.add(s);

  const missing = [],
    renamed = [],
    removedOk = [];
  for (const [s, loc] of oldSels) {
    if (newSelSet.has(s)) continue;
    if (RENAME_MAP[s] && newSelSet.has(RENAME_MAP[s])) {
      renamed.push([s, RENAME_MAP[s], loc]);
      continue;
    }
    if (REMOVED[s]) {
      removedOk.push([s, REMOVED[s], loc]);
      continue;
    }
    missing.push([s, loc]);
  }
  const newOnly = [...newSelSet].filter((s) => !oldSels.has(s));

  /* 2. ТОКЕНЫ */
  const defined = new Set();
  if (perFile['base/tokens.css'])
    for (const v of perFile['base/tokens.css'].varsDefined) defined.add(v.name);
  const undefinedVars = new Map();
  for (const u of newParsed.varUse) {
    if (!defined.has(u.name) && !TOKEN_ALLOW.has(u.name)) {
      if (!undefinedVars.has(u.name)) undefinedVars.set(u.name, []);
      undefinedVars.get(u.name).push(`${u.file}:${u.line}`);
    }
  }
  const definedOutside = newParsed.varsDefined
    .filter((v) => v.file !== 'base/tokens.css')
    .map((v) => `${v.name} — ${v.file}:${v.line}`);
  const unused = [...defined].filter((d) => !newParsed.varUse.some((u) => u.name === d));

  /* 3. ДУБЛИ */
  const dupWithin = [],
    dupCross = [];
  const byCtxSel = new Map();
  for (const r of newParsed.rules)
    for (const s of splitSelectors(r.sel)) {
      const key = s + '|' + r.ctx;
      if (!byCtxSel.has(key)) byCtxSel.set(key, []);
      byCtxSel.get(key).push(`${r.file}:${r.line}`);
    }
  for (const [key, locs] of byCtxSel) {
    if (locs.length < 2) continue;
    const s = key.split('|')[0];
    const files = new Set(locs.map((l) => l.split(':')[0]));
    const known = KNOWN_DUP.find(
      ([d]) => d === s || s.startsWith(d + ':') || s.startsWith(d + ' '),
    );
    if (files.size === 1)
      dupWithin.push(`${s} (${key.split('|')[1] || 'base'}) → ${locs.join(', ')}`);
    else if (known) dupCross.push(`${s} — допущен: ${known[1]}`);
    else dupCross.push(`${s} → ${locs.join(', ')}`);
  }

  /* 4. KEYFRAMES */
  const definedKf = new Set(newParsed.keyframes.map((k) => k.name));
  const usedKf = collectAnimations(newParsed);
  const kfMissing = [...usedKf].filter((n) => !definedKf.has(n));
  const kfUnused = [...definedKf].filter((n) => !usedKf.has(n));

  /* 5. BREAKPOINTS / Z / ИМПОРТЫ */
  const badBp = newParsed.breaks.filter((b) => !ALLOWED_BREAKPOINTS.includes(b.bp));
  const badZ = newParsed.zHard.filter((z) => !ALLOWED_ZINDEX.includes(+z.val));
  const imported = entry.imports.map((i) => i.sel.replace(/@import\s+['"]?([^'";]+)['"]?/, '$1'));
  const notImported = moduleFiles.filter((f) => !imported.includes(f));
  const mobileIdx = imported.indexOf('responsive/mobile.css');
  const animIdx = imported.indexOf('animations/keyframes.css');
  const orderIssues = [];
  if (mobileIdx !== -1 && mobileIdx !== imported.length - 1)
    orderIssues.push('responsive/mobile.css не последний');
  if (animIdx !== -1 && mobileIdx !== -1 && animIdx > mobileIdx)
    orderIssues.push('animations/keyframes.css после responsive/mobile.css');

  /* 6. HTML + JS КЛАССЫ */
  const htmlAnalysis = { classes: [], ids: [], inlineStyles: [], bx24: [], scripts: [] };
  let htmlRes = null;
  const classIdx = buildClassIndex(newSelSet);
  const jsClasses = collectJsClasses();
  if (fs.existsSync(DIST_HTML)) {
    htmlRes = analyzeHTML(fs.readFileSync(DIST_HTML, 'utf8'));
    const allHtmlClasses = new Set([...htmlRes.classes.keys(), ...jsClasses]);
    for (const cls of allHtmlClasses) {
      if (cls.startsWith('b24-') || cls.startsWith('js-')) continue;
      if (!classIdx.has(cls)) {
        htmlAnalysis.classes.push({ cls, lines: htmlRes.classes.get(cls) || ['JS'] });
      }
    }
    const idCount = new Map();
    for (const { id, line } of htmlRes.ids) {
      if (!idCount.has(id)) idCount.set(id, []);
      idCount.get(id).push(line);
    }
    for (const [id, lines] of idCount) if (lines.length > 1) htmlAnalysis.ids.push({ id, lines });
    for (const { style, line } of htmlRes.inlineStyles)
      if (/display:\s*none/.test(style)) htmlAnalysis.inlineStyles.push({ style, line });
    htmlAnalysis.bx24 = [...new Set(htmlRes.bx24Classes.map((b) => b.cls))].sort();
    htmlAnalysis.scripts = htmlRes.scriptRefs;
  } else console.warn('⚠ dist/index.html не найден');

  /* ── ОТЧЁТ ── */
  const md = [];
  const push = (...l) => md.push(...l);
  push('# CSS Audit v3 — backup → src/css + dist/index.html + src/js', '');
  push(`Дата: ${new Date().toISOString()}`, '');
  push(
    '## Сводка',
    '',
    '| Метрика | Значение |',
    '|---|---|',
    `| Селекторов в монолите | ${oldSels.size} |`,
    `| Селекторов в модулях | ${newSelSet.size} |`,
    `| ❌ Потерянных | ${missing.length} |`,
    `| ↻ Переименованных | ${renamed.length} |`,
    `| 🗑 Удалённых намеренно | ${removedOk.length} |`,
    `| ➕ Новых | ${newOnly.length} |`,
    `| ⚠ Дублей внутри файла | ${dupWithin.length} |`,
    `| ℹ Дублей между файлами | ${dupCross.length} |`,
    `| 🔴 var() без определения | ${undefinedVars.size} |`,
    `| ⬜ Определений вне tokens.css | ${definedOutside.length} |`,
    `| 🔵 Неиспользуемых токенов | ${unused.length} |`,
    `| 🚫 Запрещённых паттернов | ${forbiddenAll.length} |`,
    `| 🎬 keyframes: нет определения | ${kfMissing.length} |`,
    `| 📐 Breakpoints вне списка | ${badBp.length} |`,
    `| 🧱 z-index вне шкалы | ${badZ.length} |`,
    `| 📦 Не импортировано | ${notImported.length} |`,
    `| 🟡 HTML/JS-классов без CSS | ${htmlAnalysis.classes.length} |`,
    `| 🔴 Дубликатов ID | ${htmlAnalysis.ids.length} |`,
    `| ⚠ Inline display:none | ${htmlAnalysis.inlineStyles.length} |`,
    '',
  );

  const section = (t, items, fmt = (x) => x) => {
    push(`## ${t}`, '');
    if (!items.length) {
      push('_нет_', '');
      return;
    }
    for (const it of items) push('- ' + fmt(it));
    push('');
  };

  section('❌ Потерянные селекторы', missing, ([s, loc]) => `\`${s}\` — был в ${loc}`);
  section('↻ Переименованные', renamed, ([o, n, loc]) => `\`${o}\` → \`${n}\` (был в ${loc})`);
  section('🗑 Удалённые намеренно', removedOk, ([s, why, loc]) => `\`${s}\` — ${why}`);
  section('➕ Новые селекторы', newOnly, (s) => `\`${s}\``);
  section('⚠ Дубли внутри файла', dupWithin);
  section('ℹ Дубли между файлами', dupCross);
  section(
    '🔴 var() без определения',
    [...undefinedVars].map(([n, locs]) => `\`${n}\` — ${locs.join(', ')}`),
  );
  section('⬜ Определения вне tokens.css', definedOutside, (s) => `\`${s}\``);
  section('🔵 Неиспользуемые токены', unused, (s) => `\`${s}\``);
  section(
    '🚫 Запрещённые паттерны',
    forbiddenAll,
    (h) => `\`${h.file}:${h.line}\` — ${h.msg} — \`${h.snippet}\``,
  );
  section('🎬 keyframes: нет определения', kfMissing, (s) => `\`${s}\``);
  section('📐 Breakpoints вне списка', badBp, (b) => `${b.bp}px — ${b.file}:${b.line}`);
  section('🧱 z-index вне шкалы', badZ, (z) => `${z.val} — ${z.file}:${z.line}`);
  section('📦 Не импортировано', notImported, (f) => `\`${f}\``);
  section('📦 Порядок @import', orderIssues);
  section(
    '🟡 HTML/JS-классы без CSS-покрытия',
    htmlAnalysis.classes,
    (c) => `.${c.cls} — ${c.lines.slice(0, 3).join(', ')}`,
  );
  section('🔴 Дубликаты ID', htmlAnalysis.ids, (i) => `#${i.id} — ${i.lines.join(', ')}`);
  section(
    '⚠ Inline display:none',
    htmlAnalysis.inlineStyles,
    (s) => `строка ${s.line}: \`${s.style.slice(0, 60)}\``,
  );

  const clean =
    missing.length === 0 &&
    forbiddenAll.length === 0 &&
    dupWithin.length === 0 &&
    undefinedVars.size === 0 &&
    kfMissing.length === 0 &&
    notImported.length === 0 &&
    orderIssues.length === 0 &&
    htmlAnalysis.classes.length === 0 &&
    htmlAnalysis.ids.length === 0;

  push('## Итог', '', clean ? '✅ **Чисто**' : '❌ **Есть находки**', '');
  fs.writeFileSync(OUT_MD, md.join('\n'), 'utf8');
  console.log(md.join('\n'));
  console.log(`\nОтчёт: ${OUT_MD}`);
  process.exit(clean ? 0 : 1);
}

main();
```

## scripts/build.js

**Размер:** 7497 байт · **Строк:** 213 · **SHA-256:** `a6054d00d04cb92cad32d1013c92ff84aec73c84e4c27332e4451552fb82b35e`

```js
#!/usr/bin/env node
/* ============================================================
   СБОРКА — Альтернатива · Закупки v7
   Инлайнит CSS (@import) и JS в dist/index.html, создаёт ZIP.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const INPUT_HTML = path.join(ROOT, 'src', 'index.html');
const OUTPUT_HTML = path.join(ROOT, 'dist', 'index.html');
const CSS_FILE = path.join(ROOT, 'src', 'css', 'styles.css');
const ZIP_OUTPUT_DIR = path.join(ROOT, 'dist', 'releases');

const now = new Date();
const timestamp =
  now.getFullYear() +
  String(now.getMonth() + 1).padStart(2, '0') +
  String(now.getDate()).padStart(2, '0') +
  '_' +
  String(now.getHours()).padStart(2, '0') +
  String(now.getMinutes()).padStart(2, '0') +
  String(now.getSeconds()).padStart(2, '0');
const ZIP_OUTPUT = path.join(ZIP_OUTPUT_DIR, `app_${timestamp}.zip`);

const FIXED_ENTRY_DATE = new Date('2000-01-01T00:00:00Z');

const BUILD_ID_FILE = 'src/js/core/config.js';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function getBuildId() {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8', cwd: ROOT }).trim();
  } catch (e) {
    return 'dev';
  }
}

function injectBuildId(content, buildId) {
  const re = /\blet\s+APP_BUILD_ID\s*=\s*(['"])[^'"]*\1\s*;/;
  if (!re.test(content)) {
    throw new Error(`В ${BUILD_ID_FILE} не найден маркер APP_BUILD_ID`);
  }
  return content.replace(re, `let APP_BUILD_ID = '${buildId}';`);
}

function getApplicationJsFiles(html) {
  const scripts = [];
  const scriptPattern =
    /<script\b(?=[^>]*\bsrc\s*=)[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>\s*<\/script>/gi;
  let match;

  while ((match = scriptPattern.exec(html))) {
    const scriptPath = match[2].split('?')[0];
    if (scriptPath.startsWith('src/js/')) {
      if (!scriptPath.endsWith('.js')) {
        throw new Error(`Неподдерживаемый путь JS-модуля: ${match[2]}`);
      }
      scripts.push(scriptPath);
    }
  }

  if (scripts.length === 0) {
    throw new Error('В src/index.html не найдены локальные JS-модули для сборки');
  }
  if (new Set(scripts).size !== scripts.length) {
    throw new Error('В src/index.html обнаружены повторяющиеся локальные JS-модули');
  }

  return scripts;
}

/**
 * Рекурсивно разворачивает все @import в CSS-файле.
 */
function inlineCssImports(filePath, importStack = new Set()) {
  const resolved = path.resolve(filePath);
  if (importStack.has(resolved)) {
    throw new Error(`Циклический импорт CSS: ${path.relative(ROOT, resolved)}`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`CSS-файл не найден: ${path.relative(ROOT, resolved)}`);
  }

  importStack.add(resolved);
  try {
    let content = fs.readFileSync(resolved, 'utf8');
    const dir = path.dirname(resolved);

    const importRe = /@import\s+(?:url\()?\s*(['"])([^'"]+)\1\s*\)?\s*;/g;

    content = content.replace(importRe, (match, quote, importPath) => {
      if (/^(https?:)?\/\//i.test(importPath)) return match;
      const importFile = path.resolve(dir, importPath);
      const inlined = inlineCssImports(importFile, importStack);
      return `\n/* ===== ${importPath} ===== */\n${inlined}\n`;
    });

    return content;
  } finally {
    importStack.delete(resolved);
  }
}

function replaceCssLink(html, css) {
  const cssLinkPattern =
    /<link\b(?=[^>]*\bhref\s*=\s*["'][^"']*styles\.css(?:\?[^"']*)?["'])[^>]*>/gi;
  const matches = html.match(cssLinkPattern) || [];
  if (matches.length !== 1) {
    throw new Error(`Ожидалась одна ссылка на styles.css, найдено: ${matches.length}`);
  }
  return html.replace(cssLinkPattern, `<style>\n${css}\n</style>`);
}

function removeApplicationJsScripts(html) {
  const sourceScriptPattern =
    /<script\b(?=[^>]*\bsrc\s*=\s*["']src\/js\/)[^>]*\bsrc\s*=\s*["']src\/js\/[^"']+\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi;
  return html.replace(sourceScriptPattern, '');
}

function injectApplicationJs(html, js) {
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `<script>\n${js}\n</script>\n</body>`);
  }
  throw new Error('В src/index.html не найден закрывающий тег </body>');
}

function createZip() {
  ensureDir(ZIP_OUTPUT_DIR);
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(ZIP_OUTPUT);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      console.log(
        `✅ ZIP-архив создан: ${ZIP_OUTPUT} (${(archive.pointer() / 1024).toFixed(1)} КБ)`,
      );
      resolve();
    });
    output.on('error', reject);
    archive.on('warning', (error) => {
      if (error.code === 'ENOENT') console.warn('⚠️ Предупреждение архива:', error.message);
      else reject(error);
    });
    archive.on('error', reject);
    archive.pipe(output);

    archive.file(OUTPUT_HTML, { name: 'index.html', date: FIXED_ENTRY_DATE });
    archive.finalize().catch(reject);
  });
}

async function build() {
  console.log('🔨 Начинаю сборку...\n');
  ensureDir(path.dirname(OUTPUT_HTML));

  if (!fs.existsSync(INPUT_HTML)) throw new Error(`HTML-файл не найден: ${INPUT_HTML}`);

  const buildId = getBuildId();
  console.log(`🏷️ APP_BUILD_ID: ${buildId}`);

  let html = fs.readFileSync(INPUT_HTML, 'utf8');

  // CSS
  const css = inlineCssImports(CSS_FILE);
  console.log(
    `✅ CSS собран с инлайновыми @import: ${CSS_FILE} (${(css.length / 1024).toFixed(1)} КБ)`,
  );

  // JS
  let js = '';
  const jsFiles = getApplicationJsFiles(html);
  for (const file of jsFiles) {
    const fullPath = path.join(ROOT, file);
    if (!fs.existsSync(fullPath)) throw new Error(`Обязательный JS-файл не найден: ${file}`);
    let content = fs.readFileSync(fullPath, 'utf8');
    if (file === BUILD_ID_FILE) {
      content = injectBuildId(content, buildId);
    }
    js += `${js ? '\n\n' : ''}// Source: ${file}\n${content.trimEnd()}\n`;
    console.log(`✅ JS модуль: ${file} (${(content.length / 1024).toFixed(1)} КБ)`);
  }

  // HTML
  html = replaceCssLink(html, css);
  html = removeApplicationJsScripts(html);
  html = injectApplicationJs(html, js);

  fs.writeFileSync(OUTPUT_HTML, html, 'utf8');
  console.log(`\n🎉 Сборка HTML завершена!`);
  console.log(`📦 Результат: ${OUTPUT_HTML} (${(html.length / 1024).toFixed(1)} КБ)`);

  // ZIP
  console.log('\n🗜️ Создаю ZIP-архив...');
  await createZip();
  console.log('\n🚀 Приложение готово к загрузке в Битрикс24!');
  console.log(`\n📋 Следующие шаги:`);
  console.log(`   1. npm run check          # линт + аудит CSS`);
  console.log(`   2. Откройте dist/index.html в браузере для проверки`);
  console.log(`   3. Загрузите ${ZIP_OUTPUT} в Битрикс24`);
}

build().catch((error) => {
  console.error('\n❌ Ошибка сборки:', error);
  process.exitCode = 1;
});
```

## scripts/extract-classes.js

**Размер:** 2806 байт · **Строк:** 78 · **SHA-256:** `4e1331eac82434c09f6724bbf32bcd8b63b664104a155fae0df71d3cf6464978`

```js
﻿const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const INPUT_HTML = path.join(ROOT_DIR, 'dist', 'index.html');
const OUTPUT_FILE = path.join(ROOT_DIR, 'used-classes.txt');

if (!fs.existsSync(INPUT_HTML)) {
  console.error('❌ Файл dist/index.html не найден!');
  process.exit(1);
}

const content = fs.readFileSync(INPUT_HTML, 'utf8');
const classes = new Set();

// 1. Классы из HTML-атрибутов: class="foo bar"
const htmlClassRegex = /\bclass\s*=\s*["']([^"'`${}]+)["']/gi;
let match;
while ((match = htmlClassRegex.exec(content)) !== null) {
  const raw = match[1];
  raw.split(/\s+/).forEach((cls) => {
    if (cls && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(cls)) {
      classes.add(cls);
    }
  });
}

// 2. Классы из classList.add / remove / toggle / contains
const classListRegex = /\.classList\.(?:add|remove|toggle|contains)\(([^)]+)\)/g;
while ((match = classListRegex.exec(content)) !== null) {
  const args = match[1].match(/["']([a-zA-Z_-][a-zA-Z0-9_-]*)["']/g);
  if (args) {
    args.forEach((arg) => classes.add(arg.replace(/["']/g, '')));
  }
}

// 3. Классы из el.className = 'foo bar'
const classNameRegex = /\.className\s*=\s*["']([^"'`${}]+)["']/g;
while ((match = classNameRegex.exec(content)) !== null) {
  const raw = match[1];
  raw.split(/\s+/).forEach((cls) => {
    if (cls && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(cls)) {
      classes.add(cls);
    }
  });
}

// 4. Классы из CSS внутри <style>
const cssClasses = new Set();
const styleBlocks = content.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || [];
const cssSelectorRegex = /\.([a-zA-Z_-][a-zA-Z0-9_-]*)(?=[\s,{:.#\[>+~)])/g;
styleBlocks.forEach((block) => {
  let m;
  while ((m = cssSelectorRegex.exec(block)) !== null) {
    cssClasses.add(m[1]);
  }
});

const sortedUsed = Array.from(classes).sort();
const unusedInCss = Array.from(cssClasses)
  .filter((c) => !classes.has(c))
  .sort();

const report = [
  `=== НАЙДЕНО КЛАССОВ В HTML И JS (${sortedUsed.length}) ===`,
  sortedUsed.join('\n'),
  '',
  `=== КЛАССЫ В CSS, КОТОРЫЕ НЕ НАЙДЕНЫ В СТАТИЧЕСКОМ HTML/JS (${unusedInCss.length}) ===`,
  '(Внимание: часть из них может собираться динамически через шаблонные строки)',
  unusedInCss.join('\n'),
].join('\n');

fs.writeFileSync(OUTPUT_FILE, report, 'utf8');
console.log(`✅ Готово! Прочитан: ${INPUT_HTML}`);
console.log(
  `📊 Найдено ${sortedUsed.length} классов в разметке/JS и ${unusedInCss.length} потенциально неиспользуемых в CSS.`,
);
console.log(`📄 Результат сохранён в: ${OUTPUT_FILE}`);
```

## scripts/split-file.js

**Размер:** 1963 байт · **Строк:** 48 · **SHA-256:** `125d0dfab23bb5c646cf7a5466b169f2095071750c1a5a6574a40ac35d270ca7`

```js
#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const [, , inputFile, chunkSizeArg] = process.argv;
const chunkSize = Number.parseInt(chunkSizeArg || '1500', 10);

if (!inputFile) {
  console.error('Использование: node split-file.js <путь_к_файлу> [строк_в_части]');
  process.exit(1);
}

if (!Number.isFinite(chunkSize) || chunkSize < 1) {
  console.error('Ошибка: количество строк в части должно быть положительным числом.');
  process.exit(1);
}

const resolvedInput = path.resolve(inputFile);
if (!fs.existsSync(resolvedInput)) {
  console.error(`Файл не найден: ${resolvedInput}`);
  process.exit(1);
}

const rawText = fs.readFileSync(resolvedInput, 'utf8');
const lines = rawText.split(/\r?\n/);
const totalLines = lines.length;
const totalParts = Math.ceil(totalLines / chunkSize);
const padWidth = String(totalParts).length;

const baseName = path.basename(resolvedInput, path.extname(resolvedInput));
const outDir = path.join(path.dirname(resolvedInput), `${baseName}_chunks`);
fs.mkdirSync(outDir, { recursive: true });

for (let i = 0; i < totalParts; i++) {
  const startIdx = i * chunkSize;
  const endIdx = Math.min(startIdx + chunkSize, totalLines);
  const partStr = String(i + 1).padStart(padWidth, '0');
  const totalStr = String(totalParts).padStart(padWidth, '0');

  const header = `/* === ЧАСТЬ ${i + 1} из ${totalParts} | Файл: ${path.basename(resolvedInput)} | Строки: ${startIdx + 1}-${endIdx} из ${totalLines} === */\n`;
  const content = header + lines.slice(startIdx, endIdx).join('\n') + '\n';
  const outName = `${baseName}.part${partStr}of${totalStr}.txt`;

  fs.writeFileSync(path.join(outDir, outName), content, 'utf8');
}

console.log(`Готово! Строк: ${totalLines}, частей: ${totalParts}`);
console.log(`Файлы сохранены в: ${outDir}`);
```

## scripts/split-project-context.js

**Размер:** 13067 байт · **Строк:** 326 · **SHA-256:** `39da98e82153febd01837c0176a640b3811ebfacbf6fe48abd05a53fde9aad64`

```js
#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SOURCE = path.join(ROOT, 'docs', 'PROJECT_CONTEXT.md');
const DEFAULT_OUTPUT_DIR = path.join(ROOT, 'docs', 'context-chunks');
const DEFAULT_MAX_BYTES = 24000;
const FILE_HEADING =
  /^## ([^\r\n]+)\r?\n\r?\n\*\*Размер:\*\* (\d+) байт · \*\*Строк:\*\* (\d+) · \*\*SHA-256:\*\* `([a-f0-9]{64})`\r?\n\r?\n(`{3,})([a-zA-Z0-9_-]*)\r?\n/gm;

function parseArgs(argv) {
  const options = {
    source: DEFAULT_SOURCE,
    outputDir: DEFAULT_OUTPUT_DIR,
    maxBytes: DEFAULT_MAX_BYTES,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--source') options.source = path.resolve(argv[++index] || '');
    else if (argument === '--out-dir') options.outputDir = path.resolve(argv[++index] || '');
    else if (argument === '--max-bytes') options.maxBytes = Number(argv[++index]);
    else if (argument === '--help' || argument === '-h') options.help = true;
    else throw new Error(`Неизвестный параметр: ${argument}`);
  }

  if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes < 1000) {
    throw new Error('--max-bytes должен быть целым числом не меньше 1000.');
  }
  return options;
}

function usage() {
  return [
    'Использование:',
    '  node scripts/split-project-context.js [--source <файл>] [--out-dir <папка>] [--max-bytes <байты>]',
    '',
    `По умолчанию делит docs/PROJECT_CONTEXT.md на части не более ${DEFAULT_MAX_BYTES} UTF-8 байт.`,
    'Большой исходный файл разбивается по строкам; все части содержат путь, SHA-256 и номера строк.',
  ].join('\n');
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function splitSourceSections(document) {
  const matches = [...document.matchAll(FILE_HEADING)];
  if (matches.length === 0) {
    throw new Error('В источнике не найдены секции исходников с метаданными генератора.');
  }

  return matches.map((match, index) => {
    const sectionStart = match.index;
    const bodyStart = sectionStart + match[0].length;
    const nextStart = index + 1 < matches.length ? matches[index + 1].index : document.length;
    const section = document.slice(sectionStart, nextStart).trimEnd();
    const closingFencePattern = new RegExp('\\r?\\n(`{' + match[5].length + ',})\\r?\\n?$');
    const closingFence = closingFencePattern.exec(section);

    if (!closingFence) {
      throw new Error(`Не найдена закрывающая code fence для ${match[1]}.`);
    }

    const rawBody = section.slice(match[0].length, closingFence.index);
    const expectedBytes = Number(match[2]);
    const expectedHash = match[4];
    const candidates = [
      rawBody,
      `${rawBody}\n`,
      `${rawBody}\r\n`,
      rawBody.replace(/\r?\n$/, ''),
      rawBody.replace(/\r?\n$/, '\r\n'),
    ];
    const content = candidates.find(
      (candidate) =>
        Buffer.byteLength(candidate, 'utf8') === expectedBytes &&
        sha256(candidate) === expectedHash,
    );

    if (content === undefined) {
      throw new Error(
        `Не удалось восстановить исходный текст ${match[1]} по размеру и SHA-256. ` +
          'Сначала обновите контекст.',
      );
    }

    return {
      filePath: match[1],
      bytes: expectedBytes,
      lines: Number(match[3]),
      sha256: expectedHash,
      language: match[6],
      content,
    };
  });
}

function splitLines(content) {
  return content.match(/[^\n]*\n|[^\n]+$/g) || [];
}

function makeCodeFence(content) {
  const runs = content.match(/`{3,}/g) || [];
  return '`'.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
}

function renderFileBlock(file, part) {
  const isSplit = part.total > 1;
  const title = isSplit
    ? `## ${file.filePath} — часть ${part.index}/${part.total}`
    : `## ${file.filePath}`;
  const lineDescription = isSplit
    ? ` · исходные строки ${part.firstLine}–${part.lastLine} из ${file.lines}`
    : '';
  const content = part.content;
  const fence = makeCodeFence(content);
  const separator = content.endsWith('\n') ? '' : '\n';

  return (
    `${title}\n\n` +
    `**Полный размер файла:** ${file.bytes} байт · **SHA-256:** \`${file.sha256}\`${lineDescription}\n\n` +
    `${fence}${file.language}\n${content}${separator}${fence}\n`
  );
}

function makeChunks(files, preamble, maxBytes) {
  const shell = (number, manifest, blocks) =>
    `# Контекст проекта — часть ${String(number).padStart(3, '0')}\n\n` +
    `${preamble}\n\n` +
    '## Содержимое этой части\n\n' +
    `${manifest.map((filePath) => `- ${filePath}`).join('\n')}\n\n` +
    blocks.join('\n');

  const chunks = [];
  let blocks = [];
  let manifest = [];

  function flush() {
    if (blocks.length === 0) return;
    chunks.push({ blocks, manifest });
    blocks = [];
    manifest = [];
  }

  function addBlock(block, filePath) {
    const nextManifest = manifest.includes(filePath) ? manifest : [...manifest, filePath];
    const candidate = shell(chunks.length + 1, nextManifest, [...blocks, block]);

    if (Buffer.byteLength(candidate, 'utf8') <= maxBytes) {
      blocks.push(block);
      manifest = nextManifest;
      return;
    }

    flush();
    const single = shell(chunks.length + 1, [filePath], [block]);
    if (Buffer.byteLength(single, 'utf8') > maxBytes) {
      throw new Error(
        `Одна часть ${filePath} превышает --max-bytes. ` +
          'Попробуйте увеличить лимит или уменьшить размер вводного контекста.',
      );
    }
    blocks.push(block);
    manifest = [filePath];
  }

  const preambleBytes = Buffer.byteLength(preamble, 'utf8');
  const overheadBytes = 1200;
  const maxPartContentBytes = maxBytes - preambleBytes - overheadBytes;
  if (maxPartContentBytes < 256) {
    throw new Error(
      `Вводная часть занимает ${preambleBytes} байт, лимит слишком мал. ` +
        'Увеличьте --max-bytes.',
    );
  }

  for (const file of files) {
    const completeBlock = renderFileBlock(file, {
      index: 1,
      total: 1,
      content: file.content,
    });
    const trial = shell(chunks.length + 1, [file.filePath], [completeBlock]);

    if (Buffer.byteLength(trial, 'utf8') <= maxBytes) {
      addBlock(completeBlock, file.filePath);
      continue;
    }

    const lines = splitLines(file.content);
    const fragments = [];
    let fragmentLines = [];
    let fragmentBytes = 0;
    let firstLine = 1;

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      const lineBytes = Buffer.byteLength(line, 'utf8');
      if (lineBytes > maxPartContentBytes) {
        throw new Error(
          `Строка ${lineIndex + 1} файла ${file.filePath} (${lineBytes} байт) ` +
            'не помещается в одну часть. Увеличьте --max-bytes.',
        );
      }

      if (fragmentLines.length > 0 && fragmentBytes + lineBytes > maxPartContentBytes) {
        fragments.push({
          content: fragmentLines.join(''),
          firstLine,
          lastLine: lineIndex,
        });
        fragmentLines = [];
        fragmentBytes = 0;
        firstLine = lineIndex + 1;
      }
      fragmentLines.push(line);
      fragmentBytes += lineBytes;
    }

    if (fragmentLines.length > 0) {
      fragments.push({
        content: fragmentLines.join(''),
        firstLine,
        lastLine: lines.length,
      });
    }

    fragments.forEach((fragment, index) => {
      const block = renderFileBlock(file, {
        ...fragment,
        index: index + 1,
        total: fragments.length,
      });
      addBlock(block, file.filePath);
    });
  }

  flush();
  return chunks.map((chunk, index) => {
    const rendered = shell(index + 1, chunk.manifest, chunk.blocks);
    const bytes = Buffer.byteLength(rendered, 'utf8');
    if (bytes > maxBytes) {
      throw new Error(`Внутренняя ошибка: чанк ${index + 1} превышает лимит (${bytes} байт).`);
    }
    return rendered;
  });
}

function writeChunks(outputDir, chunks) {
  fs.mkdirSync(outputDir, { recursive: true });
  const prefix = 'project-context-';
  const generatedName = /^project-context-\d{3,}\.md$/;

  for (const entry of fs.readdirSync(outputDir, { withFileTypes: true })) {
    if (entry.isFile() && generatedName.test(entry.name)) {
      fs.unlinkSync(path.join(outputDir, entry.name));
    }
  }

  const padding = Math.max(3, String(chunks.length).length);
  const written = [];
  chunks.forEach((content, index) => {
    const name = `${prefix}${String(index + 1).padStart(padding, '0')}.md`;
    const fullPath = path.join(outputDir, name);
    fs.writeFileSync(fullPath, content, 'utf8');
    written.push({
      path: fullPath,
      bytes: Buffer.byteLength(content, 'utf8'),
    });
  });
  return written;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }

  if (!fs.existsSync(options.source)) {
    throw new Error(
      `Не найден файл контекста: ${options.source}. Сначала выполните npm run context:update.`,
    );
  }

  const document = fs.readFileSync(options.source, 'utf8');
  const registryMarker = '## Реестр включённых файлов и целостность';
  const registryIndex = document.indexOf(registryMarker);
  if (registryIndex < 0) {
    throw new Error(
      'В файле контекста не найдена вводная часть/реестр. Обновите контекст генератором.',
    );
  }

  const projectTitle = document.match(/^# Контекст проекта:[^\r\n]*/);
  const snapshot = document.match(/^> \*\*Снимок:\*\*[^\r\n]*/m);
  const preamble =
    `${projectTitle ? projectTitle[0] : '# Контекст проекта'}\n\n` +
    `${snapshot ? snapshot[0] : ''}\n\n` +
    'Это локальное приложение Битрикс24 на HTML/CSS/Vanilla JS. Основные закупки хранятся в CRM Smart Process, задачи и уведомления используют REST API портала; собственной базы/backend нет. Код Cloudflare Worker, к которому обращаются парсеры, в проекте отсутствует.\n\n' +
    'Карта исходников: src/index.html — UI и порядок скриптов; src/js/core — конфигурация/состояние/инициализация; src/js/api — REST и интеграции; src/js/logic — бизнес-правила; src/js/ui — рендер/формы/модалки/парсеры; src/css — base/layout/components/forms/modals/animations/responsive; scripts — сборка и проверки.\n\n' +
    'JS-файлы используют общую область видимости и жёсткий порядок загрузки, который задан и в src/index.html, и в scripts/build.js. Сохранённые аудиторские отчёты являются гипотезами: проверяйте их по исходникам. При исправлении учитывайте взаимосвязанные модули, возвращайте полный текст каждого изменённого файла без сокращений и перечисляйте проверки.\n\n' +
    '> Чанк содержит только перечисленные ниже файлы/части файлов. Если файл разделён, загрузите все части по порядку, соберите полный модуль и лишь затем предлагайте полную замену.';
  const files = splitSourceSections(document);
  const chunks = makeChunks(files, preamble, options.maxBytes);
  const written = writeChunks(options.outputDir, chunks);

  console.log(`Создано частей: ${written.length}`);
  console.log(`Размер каждой части ограничен ${options.maxBytes} UTF-8 байтами:`);
  for (const chunk of written) {
    console.log(`  ${path.relative(ROOT, chunk.path)} — ${chunk.bytes} байт`);
  }
}

try {
  main();
} catch (error) {
  console.error('Не удалось разбить контекст проекта:', error.message);
  process.exitCode = 1;
}
```

## scripts/update-project-context.js

**Размер:** 22561 байт · **Строк:** 289 · **SHA-256:** `c89f1e49e3f11e7cbcbbb8ebe0a7f523fef2e461b6fb08bf273440282d12d9d3`

```js
#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT, 'docs');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'PROJECT_CONTEXT.md');

const INCLUDED_EXTENSIONS = new Set([
  '.bat',
  '.c',
  '.cmd',
  '.cpp',
  '.css',
  '.cjs',
  '.go',
  '.h',
  '.htm',
  '.html',
  '.ini',
  '.java',
  '.js',
  '.json',
  '.jsx',
  '.md',
  '.mdx',
  '.mjs',
  '.ps1',
  '.py',
  '.rs',
  '.sh',
  '.sql',
  '.svg',
  '.ts',
  '.tsx',
  '.txt',
  '.vue',
  '.xml',
  '.yaml',
  '.yml',
]);
const INCLUDED_DOTFILES = new Set([
  '.editorconfig',
  '.gitignore',
  '.npmrc',
  '.nvmrc',
  '.prettierignore',
  '.prettierrc',
  '.stylelintrc',
]);
const EXCLUDED_DIRS = new Set(['.git', 'backup_before_refactor', 'dist', 'node_modules']);
const EXCLUDED_FILES = new Set(['css-audit-report.md', 'used-classes.txt']);
const CONTEXT_RELATIVE_PATH = path.join('docs', 'PROJECT_CONTEXT.md');

function isIncludedFile(filePath) {
  const relativePath = path.relative(ROOT, filePath);
  const parts = relativePath.split(path.sep);
  const name = parts[parts.length - 1];

  if (relativePath === CONTEXT_RELATIVE_PATH) return false;
  if (parts[0] === 'docs' && parts[1] === 'context-chunks') return false;
  if (parts[0] === 'backup' && relativePath !== path.join('backup', 'styles.css')) return false;
  if (EXCLUDED_FILES.has(name)) return false;
  if (INCLUDED_DOTFILES.has(name)) return true;
  return INCLUDED_EXTENSIONS.has(path.extname(name).toLowerCase());
}

function walk(directory) {
  const entries = fs
    .readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry.name)) files.push(...walk(fullPath));
    } else if (entry.isFile() && isIncludedFile(fullPath)) {
      files.push(fullPath);
    }
  }

  return files;
}

function lineCount(content) {
  if (content.length === 0) return 0;
  const lines = content.split(/\r\n|\n|\r/).length;
  return /(?:\r\n|\n|\r)$/.test(content) ? lines - 1 : lines;
}

function codeFence(content) {
  const runs = content.match(/`{3,}/g) || [];
  return '`'.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
}

function relativePosix(filePath) {
  return path.relative(ROOT, filePath).split(path.sep).join('/');
}

function makeProjectOverview(fileCount, sourceBytes, inventory) {
  return `# Контекст проекта: АЛЬТЕРНАТИВА · Закупки

> **Назначение:** передать контекст проекта другой нейросети для анализа, отладки и подготовки полных заменяемых файлов. Это снимок репозитория, а не исполняемая спецификация. Исходники ниже — первичный источник истины; тексты файлов включены целиком, без ручных сокращений.
>
> **Снимок:** ${new Date().toISOString()} · **Пакет:** zakupki-app@7.0.0 · **Node.js:** 20+ · **Включено файлов:** ${fileCount} · **Размер исходников:** ${sourceBytes.toLocaleString('ru-RU')} байт.

## Как пользоваться этим контекстом

1. Используйте карту проекта и список рисков как навигацию, а приложенные исходники — как первичный источник истины.
2. Перед изменением проверьте весь связанный поток и порядок загрузки. Приложение использует глобальные функции и переменные, а не изолированные ES-модули.
3. Если предлагаете исправление, возвращайте полный текст каждого изменённого файла, без многоточий и пропущенных фрагментов; укажите путь, проверки и возможные миграции данных.
4. Не выдумывайте код Cloudflare Worker: его исходника в репозитории нет. Для задач, затрагивающих Worker, запросите его исходник и конфигурацию.
5. Аудиторские выводы ниже — подсказки из сохранённых отчётов. Они могут относиться к прежнему коммиту или содержать неверные предположения; перепроверьте их на актуальных исходниках.

## Краткое описание

Внутреннее локальное приложение Битрикс24 для управления заявками на закупку. Работает как браузерное приложение внутри портала, обращается к REST API Битрикс24 и хранит основные закупки и стадии в CRM Smart Process. Дополнительно использует задачи Битрикс24 для согласования и сбора данных, а также уведомления чат-ботом. Собственной серверной базы у приложения нет.

- **Клиент:** HTML, CSS, обычный JavaScript (Vanilla JS); без React/Vue и без модульной изоляции на уровне браузера.
- **Платформа:** BX24 SDK с REST-вызовами и callback API.
- **Сборка:** Node.js-скрипт объединяет CSS и JS в автономный dist/index.html, затем создаёт ZIP релиза.
- **Точка входа:** src/index.html.
- **Конфигурация портала:** src/js/core/config.js (ID сущности, категории, пользователя и коды UF-полей зависят от портала).
- **Версия пакета:** см. package.json; пакет помечен private.

## Архитектура и ключевые границы

### Модули

| Путь | Ответственность / основные потоки |
|---|---|
| src/index.html | DOM приложения, мобильная и основная навигация, модальные окна, CSP, подключение BX24 SDK и последовательность deferred-скриптов. |
| src/js/core/config.js | ID портала, маппинг полей CRM, настройки по умолчанию и ключи кэша. |
| src/js/core/state.js | Глобальное состояние: закупки, пользователь, роли, настройки, поля и стадии, фильтр, сортировка и локальные флаги. |
| src/js/core/utils.js | Форматирование и разбор сумм/дат, экранирование HTML/URL, уведомления UI, тема, клиентский лог. |
| src/js/core/init.js | BX24 init, параметры авторизации, загрузка настроек и метаданных, авто-маппинг, placement, запуск приложения. |
| src/js/api/ | Интеграции: REST, загрузка и синхронизация закупок, задачи, бот, уведомления, делегирование, отсутствия, кэш и URL-сценарии. |
| src/js/logic/ | Бизнес-действия со стадиями, проверки ролей, тестовые сценарии и панель настроек. |
| src/js/ui/render.js | Фильтрация и отрисовка закупок карточками и таблицей, действия и переключение представлений. |
| src/js/ui/forms/ | Wizard создания и редактирования, детализация позиций, автоподсказки, разбор вставленного текста, отправка данных. |
| src/js/ui/modals/ | Просмотр, действие/согласование, выбор исполнителя, сбор данных, делегирование, счёт, сумма и прошлые позиции. |
| src/js/ui/parsers/ | Разбор данных по ссылке и анализ изображений/данных с помощью внешнего Worker. |
| src/css/ | Слои base/layout/components/forms/modals/animations/responsive; styles.css задаёт порядок каскада. |
| scripts/build.js | Production build: раскрытие CSS imports, конкатенация JS, подстановка build ID, ZIP. |
| scripts/audit-css.js | Аудитор переноса CSS; зависит от backup/styles.css, исследует текущие CSS/JS и собранный HTML. |

### Важные архитектурные особенности

- Скрипты src/index.html подключены обычными тегами script defer. Функции и состояние доступны в общей области видимости window.
- Порядок JS существует **в двух местах**: теги в src/index.html для разработки и массив JS_FILES_ORDER в scripts/build.js для релиза. При добавлении или перемещении файла нужно проверять оба списка и зависимости.
- Сборка не использует модульную систему для приложения: CSS @import разворачиваются рекурсивно, JS-файлы просто добавляются друг к другу. Хотя esbuild есть в зависимостях, текущий scripts/build.js его не вызывает.
- CSS в src/css/styles.css подключает base, layout, components, forms, modals, motion и responsive-слои по порядку; при изменении порядка проверяйте специфичность и адаптивные переопределения.
- Каждый тип workflow-действия имеет отдельную DOM-модалку и форму, созданные из общего template в src/index.html. src/js/ui/modals/action.js настраивает форму, а src/js/logic/actions.js читает и закрывает только форму, которая отправлена. Дата отложения показывается только при согласовании условий.
- Клиентские проверки ролей управляют UI, но не должны автоматически трактоваться как серверная авторизация бизнес-операций.
- dist/ — производный артефакт: исправляйте исходники в src/ и пересобирайте.

## Основные пользовательские потоки

1. **Старт:** страница в iframe портала → BX24 init/auth → чтение настроек и метаданных CRM → получение пользователя/ролей и списка закупок → отрисовка вкладки.
2. **Просмотр:** «Мои запросы», «Входящие (Действия)», «Все закупки»; поиск, сортировка, grid/table, открытие карточки и модальных действий.
3. **Создание/редактирование:** мастер формы и строки позиций → валидация → CRM crm.item.add/update → дополнительные действия, уведомления, перерисовка. Проверяйте всю цепочку и частичные отказы.
4. **Рабочие действия:** согласование, возврат, отсрочка, назначение исполнителя, сбор данных и загрузка счёта обновляют CRM и иногда задачи. REST не даёт общей транзакции для цепочки CRM + Tasks.
5. **Уведомления:** api/notifications.js формирует сообщения; api/bot.js отвечает за доставку и fallback. Текст может включать данные CRM, поэтому проверяйте escaping и URL validation.
6. **Разбор товара:** парсер ссылки и AI-парсер запускаются из форм и обращаются к внешнему Worker; его код отсутствует здесь.
7. **Настройки/роли:** административная панель хранит настройки в Bitrix app.option и localStorage fallback; CRM mapping, роли, отсутствия и бот имеют отдельные подмодули.

## Хранилища и конфигурация

- **Bitrix24 CRM Smart Process:** источник истины для записей закупок, стадий и UF-полей; тип и категория задаются конфигурацией.
- **Bitrix24 Tasks:** связанные задачи по выбору исполнителя, сбору данных и загрузке; связи с закупками сохраняются в CRM-полях.
- **Bitrix24 app.option:** настройки приложения на портале.
- **localStorage:** локальные настройки, кэш и флаги. Ключи и их использование приведены в приложенных файлах.
- В src/js/core/config.js заданы ENTITY_TYPE_ID, currentCategoryId, systemUserId и DEFAULT_MAPPING логических полей в CRM-коды. При переносе на другой портал проверьте идентификаторы, поля, CSP и права приложения.

## Сборка, разработка и проверки

Скрипты package.json:

| Команда | Эффект / важное условие |
|---|---|
| npm install | Установка зависимостей; версия Node.js задаётся в engines. |
| npm run build | Создаёт dist/index.html и датированный ZIP в dist/releases/. |
| npm run watch / npm run start | Nodemon пересобирает приложение при изменениях в src/js и src/css. |
| npm run lint:js / npm run lint:css | ESLint для JavaScript / Stylelint для CSS. |
| npm run lint | Запускает CSS и JS lint. |
| npm run audit:css | Требует backup/styles.css; записывает css-audit-report.md. |
| npm run check | Lint + CSS audit; может завершиться ошибкой без исходного backup CSS или при нарушениях. |
| npm run clean | Использует rm -rf dist; может быть несовместимо с Windows PowerShell. |
| npm run release | clean → build → check; учитывайте ограничения clean/check выше. |
| npm run split -- <file> [lines] | Разбивает файл на текстовые части. |

Автотестового раннера и команды npm test нет. Build ID берётся из Git HEAD (fallback dev); сборщик ищет объявление APP_BUILD_ID в config. Аудит CSS не является тестовым раннером.

## Внешние зависимости и отсутствующие части

- BX24 SDK загружается с https://api.bitrix24.com/api/v1/. CRM, пользователи, задачи, placement, настройки и бот используются через интерфейсы Битрикс24.
- Ссылочный/AI-парсер обращается к Worker, адрес которого указан в HTML/JS. **Worker, его secrets, rate limits и server-side validation отсутствуют в checkout.** Выводы о Worker нельзя подтвердить этим репозиторием.
- Нет собственного backend, схемы/миграций БД, Docker/IaC, CI workflow и тестового каталога (согласно текущей структуре).
- dist/, ZIP-релизы, node_modules/ и legacy-копии backup/ не включаются. Эталонный backup/styles.css включается и в контекст, и в репозиторий: он требуется CSS-аудитору.

## Сохранённые аудиторские заметки — гипотезы для перепроверки

В .audit/ лежат отчёты анализа архитектуры, качества кода, целостности, безопасности и производительности. Они включены в этот контекст полностью, но могут ссылаться на старый коммит/строки или содержать неподтверждённые предположения. Используйте их как список направлений анализа, а не как установленный факт.

- **Целостность данных:** арифметика финансовых сумм в JavaScript Number; многошаговые операции CRM + Tasks без общей транзакции; повторные действия из разных вкладок/пользователей; локальные кэши согласований; неполная унификация валидации и ошибок.
- **Безопасность:** CSP допускает inline-код; роли частично проверяются клиентом; проверяйте безопасное формирование BBCode/ссылок и хранение токенов. Отчёт говорит о SSRF/auth/Rate Limiting Worker, но исходника Worker здесь нет.
- **Надёжность/производительность:** объём выборки CRM и число REST-запросов; объём отрисовки таблицы; таймауты SDK; обработчики событий при длительном открытии; квоты localStorage; обработка изображений на главном потоке.
- **Сопровождаемость:** globals и жёсткий порядок загрузки; крупные функции render/sync/modal; синхронизация порядка JS в HTML и build script; возможные устаревшие comments.
- Сохранённые отчёты указывают на возможные проблемы ESLint. Повторно запустите npm run lint:js на текущем checkout, прежде чем считать конкретные ошибки актуальными.

## Независимые HTML/CSS-эскизы

Файлы в examples/ — демонстрационные/экспериментальные макеты карточек; сборщик приложения их не подключает.

## Реестр включённых файлов и целостность

Все исходные текстовые файлы, кроме явно исключённых generated/legacy/dependency директорий, приводятся целиком ниже. Размер, число строк и SHA-256 позволяют проверить сохранность снимка.

| Файл | Строк | Байты | SHA-256 |
|---|---:|---:|---|
${inventory}

## Исходники целиком

Каждый блок ниже — полный текст указанного файла. Файлы расположены по относительному пути.`;
}

function build() {
  const files = walk(ROOT);
  const packagePath = path.join(ROOT, 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  let sourceBytes = 0;
  const inventory = [];
  const sourceSections = [];

  for (const filePath of files) {
    const relativePath = relativePosix(filePath);
    const raw = fs.readFileSync(filePath);
    const content = raw.toString('utf8');
    const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    const lines = lineCount(content);
    sourceBytes += raw.length;
    inventory.push(`| \`${relativePath}\` | ${lines} | ${raw.length} | \`${sha256}\` |`);

    const extension = path.extname(relativePath).slice(1).toLowerCase();
    const fence = codeFence(content);
    sourceSections.push(
      `## ${relativePath}\n\n` +
        `**Размер:** ${raw.length} байт · **Строк:** ${lines} · **SHA-256:** \`${sha256}\`\n\n` +
        `${fence}${extension}\n${content}${content.endsWith('\n') ? '' : '\n'}${fence}\n`,
    );
  }

  const overview = makeProjectOverview(files.length, sourceBytes, inventory.join('\n')).replace(
    'zakupki-app@7.0.0',
    `${packageJson.name}@${packageJson.version}`,
  );
  const document = `${overview}\n\n${sourceSections.join('\n')}`;

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const temporaryFile = `${OUTPUT_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, document, 'utf8');
  fs.renameSync(temporaryFile, OUTPUT_FILE);

  const written = fs.readFileSync(OUTPUT_FILE, 'utf8');
  const missingFiles = files.filter((filePath) => {
    const original = fs.readFileSync(filePath, 'utf8');
    return !written.includes(original);
  });
  if (missingFiles.length > 0) {
    throw new Error(`Контроль полноты не пройден: ${missingFiles.map(relativePosix).join(', ')}`);
  }

  console.log(
    `Контекст обновлён: ${relativePosix(OUTPUT_FILE)}; ` +
      `${files.length} файлов, ${sourceBytes} байт исходников.`,
  );
}

try {
  build();
} catch (error) {
  console.error('Не удалось обновить контекст проекта:', error);
  process.exitCode = 1;
}
```

## src/css/animations/keyframes.css

**Размер:** 1909 байт · **Строк:** 144 · **SHA-256:** `26b67736b8c356efe8157ea8e23aa3cfdad681250ac938a041912a480eccf6ac`

```css
/* Shared keyframes and reduced-motion preference */
@keyframes slideInRight {
  from {
    opacity: 0;
    transform: translateX(16px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes slideInLeft {
  from {
    opacity: 0;
    transform: translateX(-16px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes overlayIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes modalIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes modalInSheet {
  from {
    opacity: 0;
    transform: translateY(24px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes panelIn {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes fadeUp {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes scaleIn {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes sheetUp {
  from {
    transform: translateY(100%);
  }
  to {
    transform: none;
  }
}

@keyframes spinOnce {
  to {
    transform: rotate(360deg);
  }
}

@keyframes shimmer {
  0% {
    background-position: -400px 0;
  }
  100% {
    background-position: 400px 0;
  }
}

@keyframes fabPop {
  0% {
    transform: scale(0);
  }
  70% {
    transform: scale(1.06);
  }
  100% {
    transform: scale(1);
  }
}

/* Доступность */

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    /* stylelint-disable-next-line declaration-no-important */
    animation: none !important;
    /* stylelint-disable-next-line declaration-no-important */
    transition-duration: 0.01ms !important;
  }
}
```

## src/css/base/reset.css

**Размер:** 2639 байт · **Строк:** 119 · **SHA-256:** `ab7871db571cf730c08569398a7cfaa493d84469fe8f9ab156d19b6160501325`

```css
*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
html {
  font-size: 100%;
  -webkit-text-size-adjust: 100%;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
body {
  font-family: var(--font-family);
  font-size: var(--text-base);
  font-weight: var(--font-normal);
  line-height: var(--leading-normal);
  color: var(--text-main);
  background-color: var(--bg-body);
  margin: 0;
  padding: 0;
  min-height: 100vh;
  /* ✅ FIX: overflow-x: hidden удалён — маскировал баги вёрстки */
}
/* Убираем точки на фоне (P7) */
body::before {
  display: none;
}
/* Ссылки */
a {
  color: var(--brand);
  text-decoration: none;
  transition: color var(--duration-fast) var(--ease-default);
}
a:hover {
  color: var(--brand-hover);
  text-decoration: underline;
}
/* ✅ FIX: focus-visible только для интерактивных элементов (убран глобальный) */
a:focus-visible,
button:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
[tabindex]:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
/* Изображения */
img {
  max-width: 100%;
  height: auto;
  display: block;
}
/* Кнопки по умолчанию */
button {
  font-family: inherit;
  font-size: inherit;
  cursor: pointer;
  border: none;
  background: none;
  color: inherit;
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
/* Формы */
input,
textarea,
select {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}
/* Таблицы */
table {
  border-collapse: collapse;
  width: 100%;
}
/* Списки */
ul,
ol {
  list-style: none;
}
/* Скроллбары — Chromium */
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: var(--bg-body);
}
::-webkit-scrollbar-thumb {
  background: var(--border-strong);
  border-radius: var(--radius-sm);
}
::-webkit-scrollbar-thumb:hover {
  background: var(--text-muted);
}
/* ✅ FIX: скроллбары для Firefox */
* {
  scrollbar-width: thin;
  scrollbar-color: var(--border-strong) var(--bg-body);
}
/* Выделение текста */
::selection {
  background: var(--brand-light);
  color: var(--brand);
}
/* Скрытые элементы */
[hidden] {
  /* stylelint-disable-next-line declaration-no-important */
  display: none !important;
}
/* ✅ FIX: prefers-reduced-motion удалён отсюда — дублируется в animations.css */
```

## src/css/base/tokens.css

**Размер:** 9443 байт · **Строк:** 302 · **SHA-256:** `0874403cddfc03c3bc1395bb608860caa5c38c010e067eed1297ccaa619372f9`

```css
:root {
  color-scheme: light dark;

  /* ✅ МОНОХРОМ: brand = ЧЁРНЫЙ во всём UI (кнопки, табы, ссылки, суммы).
	   Синий бренд остался ТОЛЬКО у лого/аватара через --brand-logo. */
  --brand: #0f172a;
  --brand-hover: #000000;
  --brand-active: #000000;
  --brand-light: #f1f5f9;
  --brand-soft: #e2e8f0;

  /* 🆕 Синий логотип/аватар (Pantone 661C) — не меняется при монохромном UI */
  --brand-logo: #003594;

  /* ✅ AI-акцент тоже монохром */
  --accent-ai: #0f172a;
  --accent-ai-hover: #000000;
  --accent-ai-soft: #f1f5f9;
  --accent-ai-text: #0f172a;

  --gray: #bdbfc1;
  --gray-light: #f1f5f9;
  --gray-soft: #f8fafc;

  --bg-body: #f1f5f9;
  --bg-card: #ffffff;
  --bg-elevated: #ffffff;
  --bg-input: #ffffff;
  --bg-input-disabled: #f1f5f9;
  --bg-subtle: #f8fafc;
  --bg-hover: #e2e8f0;

  --text-main: #0f172a;
  --text-muted: #64748b;
  --text-disabled: #94a3b8;
  --text-inverse: #ffffff;

  --border: #e2e8f0;
  --border-strong: #cbd5e1;
  --border-light: rgba(15, 23, 42, 0.06);
  --border-focus: var(--brand);

  --shadow-xs: 0 1px 2px rgba(15, 23, 42, 0.04);
  --shadow-sm: 0 1px 3px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 4px 6px rgba(15, 23, 42, 0.07);
  --shadow-lg: 0 10px 15px rgba(15, 23, 42, 0.1);
  --shadow-overlay: 0 20px 25px rgba(15, 23, 42, 0.12);
  --shadow: var(--shadow-sm);

  --scrim: rgba(15, 23, 42, 0.45);

  --glass-bg: rgba(255, 255, 255, 0.72);
  --glass-bg-strong: rgba(255, 255, 255, 0.88);
  --glass-border: rgba(255, 255, 255, 0.6);
  --glass-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
  --blur: saturate(1.4) blur(14px);

  --radius-sm: 6px;
  --radius-btn: 12px;
  --radius-card: 12px;
  --radius-modal: 16px;
  --radius-input: 12px;
  --radius-xl: 12px;
  --radius-card-lg: 24px; /* bento-скругление как на референсе */
  --radius-pill: 999px;
  --radius-sheet: 24px;

  --status-neutral-bg: #f1f5f9;
  --status-neutral-text: #475569;
  --status-neutral-border: #e2e8f0;
  --status-info-bg: #e0f2fe;
  --status-info-text: #0369a1;
  --status-info-border: #bae6fd;
  --status-success-bg: #dcfce7;
  --status-success-text: #15803d;
  --status-success-border: #bbf7d0;
  --status-warning-bg: #fef3c7;
  --status-warning-text: #92400e;
  --status-warning-border: #fde68a;
  --status-danger-bg: #fee2e2;
  --status-danger-text: #b91c1c;
  --status-danger-border: #fecaca;
  --status-brand-bg: var(--brand-light);
  --status-brand-text: var(--brand);
  --status-brand-border: var(--brand-soft);
  --status-violet-bg: var(--accent-ai-soft);
  --status-violet-text: var(--accent-ai-text);
  --status-violet-border: var(--brand-soft);
  --status-gray-bg: #f8fafc;
  --status-gray-text: #64748b;
  --status-gray-border: #e2e8f0;

  --st-neutral-bg: var(--status-neutral-bg);
  --st-neutral-text: var(--status-neutral-text);
  --st-info-bg: var(--status-info-bg);
  --st-info-text: var(--status-info-text);
  --st-success-bg: var(--status-success-bg);
  --st-success-text: var(--status-success-text);
  --st-warning-bg: var(--status-warning-bg);
  --st-warning-text: var(--status-warning-text);
  --st-danger-bg: var(--status-danger-bg);
  --st-danger-text: var(--status-danger-text);
  --st-brand-bg: var(--status-brand-bg);
  --st-brand-text: var(--status-brand-text);
  --st-violet-bg: var(--status-violet-bg);
  --st-violet-text: var(--status-violet-text);
  --st-gray-bg: var(--status-gray-bg);
  --st-gray-text: var(--status-gray-text);
  --st-gray-border: var(--status-gray-border);

  /* ✅ ШРИФТ: системный гротеск-стек (внешние шрифты запрещены CSP font-src 'self' data:) */
  --font-family:
    "Inter", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI",
    Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: "Consolas", "Monaco", "Courier New", monospace;
  --text-xs: 11px;
  --text-sm: 12px;
  --text-base: 14px;
  --text-lg: 15px;
  --text-xl: 16px;
  --text-2xl: 18px;
  --text-3xl: 20px;
  --font-normal: 400;
  --font-medium: 500;
  --font-semibold: 600;
  --font-bold: 700;
  --font-extrabold: 800;
  --leading-tight: 1.2;
  --leading-normal: 1.5;
  --leading-relaxed: 1.6;

  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;

  --control-h-sm: 32px;
  --control-h-md: 36px;
  --control-h-lg: 44px;

  --z-base: 1;
  --z-resize: 2;
  --z-nav: 800;
  --z-sticky: 900;
  --z-sidebar: var(--z-sticky);
  --z-topbar: var(--z-sticky);
  --z-fab: 950;
  --z-overlay: 1000;
  --z-overlay-nested: 1100;
  --z-overlay-top: 1200;
  --z-overlay-scrim: 1001;
  --z-dropdown: 1300;
  --z-toast: 1400;

  --ease-default: cubic-bezier(0.4, 0, 0.2, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
  --ease-out: cubic-bezier(0, 0, 0.2, 1);
  --ease-enter: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --duration-fast: 150ms;
  --duration-normal: 200ms;
  --duration-slow: 300ms;
  --ease: var(--ease-default);
  --dur: var(--duration-normal);
  --dur-1: var(--duration-fast);
  --dur-2: var(--duration-normal);
  --dur-3: var(--duration-slow);

  --touch-target: 44px;
  --safe-area-inset: env(safe-area-inset-bottom, 0px);
  --safe-area-bottom: calc(80px + var(--safe-area-inset));

  --breakpoint-mobile: 480px;
  --breakpoint-tablet: 767px;
  --breakpoint-narrow: 999px;
  --breakpoint-compact: 1199px;
  --breakpoint-desktop: 1200px;

  --bx24-narrow: 988px;
  --bx24-wide: 1650px;

  /* Полотно: светлая тема = радиальная серая дымка (как на референсе) */
  --canvas: radial-gradient(ellipse at center, #f8fafc 0%, #e2e8f0 100%);
  --canvas-grid: transparent;
  --canvas-grid-size: 44px;
  --canvas-glow: transparent;
  --canvas-glow-size: 640px 420px;
  --canvas-glow-position: 6% 96%;

  --rail-w: 64px;
  --dot: 40px;
}

/* ============================================================
ТЁМНАЯ ТЕМА (монохромная, контрастная)
============================================================ */
[data-theme="dark"] {
  /* ✅ МОНОХРОМ: brand = БЕЛЫЙ */
  --brand: #ffffff;
  --brand-hover: #e5e5e5;
  --brand-active: #cccccc;
  --brand-light: #1f1f1f;
  --brand-soft: #2a2a2a;

  /* 🆕 Синий логотип/аватар в тёмной теме (светлее для контраста) */
  --brand-logo: #4c7fd9;

  --accent-ai: #ffffff;
  --accent-ai-hover: #e5e5e5;
  --accent-ai-soft: #1f1f1f;
  --accent-ai-text: #ffffff;

  --gray: #404040;
  --gray-light: #1a1a1a;
  --gray-soft: #0f0f0f;

  --bg-body: #0a0a0a;
  --bg-card: #1a1a1a;
  --bg-elevated: #242424;
  --bg-input: #1a1a1a;
  --bg-input-disabled: #0f0f0f;
  --bg-subtle: #141414;
  --bg-hover: #2a2a2a;

  --text-main: #ffffff;
  --text-muted: #a3a3a3;
  --text-disabled: #5a5a5a;
  --text-inverse: #0a0a0a;

  --border: #2a2a2a;
  --border-strong: #404040;
  --border-light: rgba(255, 255, 255, 0.08);
  --border-focus: var(--brand);

  --shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.4);
  --shadow-sm: 0 2px 4px rgba(0, 0, 0, 0.5);
  --shadow-md: 0 4px 8px rgba(0, 0, 0, 0.6);
  --shadow-lg: 0 8px 16px rgba(0, 0, 0, 0.7);
  --shadow-overlay: 0 16px 32px rgba(0, 0, 0, 0.8);
  --shadow: var(--shadow-sm);

  --scrim: rgba(0, 0, 0, 0.8);

  --glass-bg: rgba(20, 20, 20, 0.72);
  --glass-bg-strong: rgba(20, 20, 20, 0.88);
  --glass-border: rgba(255, 255, 255, 0.08);
  --glass-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);

  --status-neutral-bg: #1a1a1a;
  --status-neutral-text: #b0b0b0;
  --status-neutral-border: #2a2a2a;
  --status-info-bg: #0c4a6e;
  --status-info-text: #7dd3fc;
  --status-info-border: #075985;
  --status-success-bg: #064e3b;
  --status-success-text: #6ee7b7;
  --status-success-border: #065f46;
  --status-warning-bg: #78350f;
  --status-warning-text: #fcd34d;
  --status-warning-border: #92400e;
  --status-danger-bg: #7f1d1d;
  --status-danger-text: #fca5a5;
  --status-danger-border: #991b1b;
  --status-brand-bg: var(--brand-light);
  --status-brand-text: var(--brand);
  --status-brand-border: var(--brand-soft);
  --status-violet-bg: var(--accent-ai-soft);
  --status-violet-text: var(--accent-ai-text);
  --status-violet-border: var(--brand-soft);
  --status-gray-bg: #0f0f0f;
  --status-gray-text: #a3a3a3;
  --status-gray-border: #1a1a1a;

  --st-neutral-bg: var(--status-neutral-bg);
  --st-neutral-text: var(--status-neutral-text);
  --st-info-bg: var(--status-info-bg);
  --st-info-text: var(--status-info-text);
  --st-success-bg: var(--status-success-bg);
  --st-success-text: var(--status-success-text);
  --st-warning-bg: var(--status-warning-bg);
  --st-warning-text: var(--status-warning-text);
  --st-danger-bg: var(--status-danger-bg);
  --st-danger-text: var(--status-danger-text);
  --st-brand-bg: var(--status-brand-bg);
  --st-brand-text: var(--status-brand-text);
  --st-violet-bg: var(--status-violet-bg);
  --st-violet-text: var(--status-violet-text);
  --st-gray-bg: var(--status-gray-bg);
  --st-gray-text: var(--status-gray-text);
  --st-gray-border: var(--status-gray-border);

  --canvas: #0a0a0a;
  --canvas-grid: rgba(255, 255, 255, 0.03);
  --canvas-glow: rgba(255, 255, 255, 0.04);
  --canvas-glow-size: 640px 420px;
  --canvas-glow-position: 6% 96%;
}
```

## src/css/base/typography.css

**Размер:** 2515 байт · **Строк:** 173 · **SHA-256:** `8741715c0f1be3ce80fe45d292b71c6c6196544f17e148ee40f2776aa5fed75d`

```css
/* ============================================================
   ТИПОГРАФИКА
   ============================================================ */

/* Заголовки (объединено: базовые свойства + размеры в одном правиле) */
h1,
h2,
h3,
h4,
h5,
h6 {
  font-weight: var(--font-bold);
  line-height: var(--leading-tight);
  color: var(--text-main);
  margin: 0;
}

h1 {
  font-size: var(--text-3xl);
  font-weight: var(--font-extrabold);
}

h2 {
  font-size: var(--text-2xl);
}

h3 {
  font-size: var(--text-xl);
}

h4 {
  font-size: var(--text-lg);
}

h5 {
  font-size: var(--text-base);
}

h6 {
  font-size: var(--text-sm);
  font-weight: var(--font-semibold);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}

/* Параграфы */
p {
  margin-bottom: var(--space-4);
}

/* Мелкий текст */
.text-xs {
  font-size: var(--text-xs);
}

.text-sm {
  font-size: var(--text-sm);
}

.text-base {
  font-size: var(--text-base);
}

.text-lg {
  font-size: var(--text-lg);
}

.text-xl {
  font-size: var(--text-xl);
}

/* Веса */
.font-normal {
  font-weight: var(--font-normal);
}

.font-medium {
  font-weight: var(--font-medium);
}

.font-semibold {
  font-weight: var(--font-semibold);
}

.font-bold {
  font-weight: var(--font-bold);
}

.font-extrabold {
  font-weight: var(--font-extrabold);
}

/* Цвета текста */
.text-main {
  color: var(--text-main);
}

.text-muted {
  color: var(--text-muted);
}

.text-disabled {
  color: var(--text-disabled);
}

.text-brand {
  color: var(--brand);
}

.text-danger {
  color: var(--status-danger-text);
}

.text-success {
  color: var(--status-success-text);
}

.text-warning {
  color: var(--status-warning-text);
}

/* Выравнивание */
.text-left {
  text-align: left;
}

.text-center {
  text-align: center;
}

.text-right {
  text-align: right;
}

/* Переносы */
.text-nowrap {
  white-space: nowrap;
}

.text-wrap {
  white-space: normal;
}

.text-truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Моноширинный */
.font-mono {
  font-family: var(--font-mono);
}

/* Uppercase для меток */
.text-uppercase {
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

/* Интерлиньяж */
.leading-tight {
  line-height: var(--leading-tight);
}

.leading-normal {
  line-height: var(--leading-normal);
}

.leading-relaxed {
  line-height: var(--leading-relaxed);
}
```

## src/css/base/utilities.css

**Размер:** 3533 байт · **Строк:** 224 · **SHA-256:** `c9215c0739daaac919d342c699c911d7bd459f89bb6ebfb4d74f0eb7d598b1ce`

```css
.text-secondary {
  font-weight: 500;
  color: var(--text-muted);
}
.text-muted-small {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
  font-weight: 500;
}
.text-italic-muted {
  color: var(--text-muted);
  font-style: italic;
  font-weight: 500;
}
.text-bold {
  font-weight: 700;
}
.text-pre-wrap {
  white-space: pre-wrap;
  font-size: 12px;
}
.text-word-break {
  word-break: break-all;
}
.flex-row {
  display: flex;
  align-items: center;
  gap: 16px;
}
.flex-row-wrap {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
.flex-row-sm {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.flex-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 18px 0 12px;
}
.form-col {
  flex: 1;
  min-width: 200px;
}
.form-col-no-margin {
  flex: 1;
  min-width: 200px;
  margin-bottom: 0;
}
.grid-full {
  grid-column: 1 / -1;
}
.mt-0 {
  margin-top: 0;
}
.mt-4 {
  margin-top: 16px;
}
.mt-8 {
  margin-top: 8px;
}
/* ✅ FIX: mt-15 → margin-top (было margin-bottom — ошибка) */
.mt-15 {
  margin-top: 15px;
}
.mt-20 {
  margin-top: 20px;
}
.mb-0 {
  margin-bottom: 0;
}
.select-min-w {
  min-width: 180px;
}
.search-full {
  width: 100%;
}
.section-title {
  margin-top: 0;
  margin-bottom: 16px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-main);
}
.subsection-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-main);
  margin: 0;
}
.card-block {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 20px;
  margin-bottom: 24px;
  box-shadow: var(--shadow);
}
.settings-divider {
  border-top: 1px solid var(--border);
  padding-top: 16px;
  margin-top: 8px;
}
.scroll-container {
  max-height: 320px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 8px;
  background: var(--bg-card);
}
.clickable-title {
  font-weight: 600;
  color: var(--brand);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
}
.clickable-title:hover {
  color: var(--brand-hover);
}
.file-link {
  color: var(--brand);
  text-decoration: underline;
  font-weight: 600;
}
.file-link:hover {
  color: var(--brand-hover);
}
.badge-unavailable {
  color: var(--st-danger-text);
  font-size: 11px;
  font-weight: 700;
  margin-left: 6px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.icon-clock {
  margin-left: 6px;
  vertical-align: middle;
  color: var(--text-muted);
}
.progress-bar {
  width: 300px;
  height: 8px;
  background: var(--bg-hover);
  border-radius: 4px;
  margin: 0 auto;
  overflow: hidden;
}
.progress-bar-fill {
  height: 100%;
  background: var(--brand);
  border-radius: 4px;
  transition: width 0.3s var(--ease);
}
.date-colored {
  font-weight: 700;
}
.link-hidden {
  /* stylelint-disable-next-line declaration-no-important */
  display: none !important;
}
/* Ширины колонок таблиц модалок */
.col-view-name {
  width: 18%;
}
.col-view-purpose {
  width: 13%;
}
.col-view-price {
  width: 13%;
}
.col-view-qty {
  width: 7%;
}
.col-view-total {
  width: 10%;
}
.col-view-supplier {
  width: 11%;
}
.col-view-article {
  width: 9%;
}
.col-view-note {
  width: 12%;
}
.col-view-link {
  width: 7%;
}
.col-name {
  width: 22%;
}
.col-purpose {
  width: 16%;
}
.col-price {
  width: 15%;
}
.col-qty {
  width: 8%;
}
.col-total {
  width: 12%;
}
.col-supplier {
  width: 15%;
}
.col-actions {
  width: 12%;
  text-align: center;
}
.col-empty {
  width: 5%;
}
```

## src/css/components/badges.css

**Размер:** 5767 байт · **Строк:** 218 · **SHA-256:** `30ded83dedc803f2c3f75d86af1bdcc59bb9b5dcf17ea65de5587eecbe29e834`

```css
/* ── БАЗОВЫЙ БЕЙДЖ ── */
.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: var(--font-semibold);
  white-space: nowrap;
  line-height: 1.4;
  border: 1px solid transparent;
}
/* ── СТАТУСНЫЕ ВАРИАНТЫ ── */
.badge-neutral {
  background: var(--status-neutral-bg);
  color: var(--status-neutral-text);
  border-color: var(--status-neutral-border);
}
.badge-info {
  background: var(--status-info-bg);
  color: var(--status-info-text);
  border-color: var(--status-info-border);
}
.badge-success {
  background: var(--status-success-bg);
  color: var(--status-success-text);
  border-color: var(--status-success-border);
}
.badge-warning {
  background: var(--status-warning-bg);
  color: var(--status-warning-text);
  border-color: var(--status-warning-border);
}
.badge-danger {
  background: var(--status-danger-bg);
  color: var(--status-danger-text);
  border-color: var(--status-danger-border);
}
.badge-brand {
  background: var(--status-brand-bg);
  color: var(--status-brand-text);
  border-color: var(--status-brand-border);
}
.badge-violet {
  background: var(--status-violet-bg);
  color: var(--status-violet-text);
  border-color: var(--status-violet-border);
}
.badge-gray {
  background: var(--status-gray-bg);
  color: var(--status-gray-text);
  border-color: var(--status-gray-border);
}
/* ── БЕЙДЖ СТАДИИ (в карточках/таблице) ── */
.stage-badge {
  display: inline-flex;
  align-items: center;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: var(--font-semibold);
  white-space: nowrap;
  line-height: 1.4;
}
/* ── ЧИП (направления, отделы) ── */
.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-btn);
  font-size: var(--text-xs);
  font-weight: var(--font-medium);
  background: var(--bg-card);
  border: 1px solid var(--border);
  color: var(--text-main);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-default);
  min-height: 32px;
}
.chip:hover {
  background: var(--bg-body);
  border-color: var(--border-strong);
}
.chip.selected {
  background: var(--brand);
  border-color: var(--brand);
  color: var(--text-inverse);
}
.chip.selected svg {
  width: 14px;
  height: 14px;
}
/* ── ЧИП-КОД (ufCrm...) ── */
.code-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  background: var(--gray-soft);
  border: 1px solid var(--border);
  color: var(--text-muted);
}
/* ── ИНДИКАТОР ОТЛОЖКИ (иконка часов) ── */
.postpone-indicator {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--status-warning-bg);
  color: var(--status-warning-text);
  cursor: help;
  transition: all var(--duration-fast) var(--ease-default);
}
.postpone-indicator:hover {
  background: var(--status-warning-text);
  color: var(--text-inverse);
}
.postpone-indicator svg {
  width: 14px;
  height: 14px;
}
/* ── ИНДИКАТОР ИЗМЕНЕНИЯ СУММЫ ── */
.amount-changed-indicator {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--status-danger-bg);
  color: var(--status-danger-text);
  cursor: help;
  margin-left: var(--space-2);
  vertical-align: middle;
}
.amount-changed-indicator svg {
  width: 12px;
  height: 12px;
}
/* ── ИНДИКАТОР НЕДОСТУПНОСТИ ── */
.unavailable-indicator {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  font-weight: var(--font-semibold);
  color: var(--status-danger-text);
  margin-left: var(--space-2);
}
.unavailable-indicator svg {
  width: 14px;
  height: 14px;
}
/* ── ИНФО-БЛОКИ (warning/success) ── */
.info-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-btn);
  font-size: var(--text-sm);
  font-weight: var(--font-medium);
  line-height: var(--leading-normal);
}
.info-note-warning {
  background: var(--status-warning-bg);
  color: var(--status-warning-text);
  border: 1px solid var(--status-warning-border);
}
.info-note-success {
  background: var(--status-success-bg);
  color: var(--status-success-text);
  border: 1px solid var(--status-success-border);
}
.info-note svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  margin-top: 2px;
}
/* ── КОММЕНТАРИЙ ЭКОНОМИСТА ── */
.comment-block {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-btn);
  background: var(--status-warning-bg);
  color: var(--status-warning-text);
  font-size: var(--text-sm);
  font-weight: var(--font-medium);
  line-height: var(--leading-normal);
}
.comment-block svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  margin-top: 2px;
}
.comment-block strong {
  font-weight: var(--font-bold);
}
/* ✅ FIX: удалён @media (max-width: 767px) с .toast и .fab-btn — они перенесены в toasts.css и buttons.css */

/* Motion */
.dep-chip {
  transition: all var(--dur-1) var(--ease-default);
}
.chip {
  transition: all var(--dur-1) var(--ease-default);
}
```

## src/css/components/buttons.css

**Размер:** 10189 байт · **Строк:** 425 · **SHA-256:** `ac29963e80d03370958fb3a7d6b24bf346c7d6996a861fa480c787c18616622d`

```css
/* ── БАЗОВАЯ КНОПКА ── */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-btn);
  background: var(--bg-card);
  color: var(--text-main);
  font-family: var(--font-family);
  font-size: var(--text-sm);
  font-weight: var(--font-semibold);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--duration-fast) var(--ease-default);
  min-height: var(--control-h-md);
  text-decoration: none;
  line-height: 1;
  outline: none;
  box-shadow: none;
  -webkit-font-smoothing: antialiased;
}
.btn:hover {
  background: var(--bg-body);
  border-color: var(--border);
}
.btn:active {
  transform: translateY(1px);
}
.btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
  pointer-events: none;
}

/* ── PRIMARY ── */
.btn-primary {
  background: var(--brand);
  border-color: var(--brand);
  color: var(--text-inverse);
}
.btn-primary:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
  color: var(--text-inverse);
}
.btn-primary:active {
  background: var(--brand-active);
  border-color: var(--brand-active);
}

/* ── SECONDARY (default) ── */
.btn-secondary {
  background: var(--bg-card);
  border-color: var(--border);
  color: var(--text-main);
}

/* ── GHOST ── */
.btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--text-main);
}
.btn-ghost:hover {
  background: var(--bg-body);
  border-color: transparent;
}

/* ── DANGER ── */
.btn-danger {
  background: var(--status-danger-bg);
  border-color: var(--status-danger-border);
  color: var(--status-danger-text);
}
.btn-danger:hover {
  background: var(--status-danger-text);
  border-color: var(--status-danger-text);
  color: var(--text-inverse);
}

/* ── SUCCESS ── */
.btn-success {
  background: var(--status-success-bg);
  border-color: var(--status-success-border);
  color: var(--status-success-text);
}
.btn-success:hover {
  background: var(--status-success-text);
  border-color: var(--status-success-text);
  color: var(--text-inverse);
}

/* ── WARNING (доработка / rework) ── */
.btn-warning {
  background: var(--status-warning-bg);
  border-color: var(--status-warning-border);
  color: var(--status-warning-text);
}
.btn-warning:hover {
  background: var(--status-warning-text);
  border-color: var(--status-warning-text);
  color: var(--text-inverse);
}

/* ✅ FIX: .btn-rework — семантический алиас .btn-warning (без дублирования правил) */
.btn-rework {
  /* наследует всё от .btn-warning через общий класс в HTML */
}

/* ── CONFIRM PAYMENT (подтверждение оплаты) — info-стиль ── */
.btn-confirm-payment {
  background: var(--status-info-bg);
  border-color: var(--status-info-border);
  color: var(--status-info-text);
}
.btn-confirm-payment:hover {
  background: var(--status-info-text);
  border-color: var(--status-info-text);
  color: var(--text-inverse);
}

/* ── DARK (менеджерские действия: Заполнить, Загрузить, Исправить) ── */
/* ✅ FIX: hover — серый (--text-muted), а НЕ синий (--brand).
   Синий после чёрного выглядел негармонично. */
.btn-dark {
  background: var(--text-main);
  border-color: var(--text-main);
  color: var(--text-inverse);
}
.btn-dark:hover {
  background: var(--text-muted);
  border-color: var(--text-muted);
  color: var(--text-inverse);
}
.btn-dark:active {
  background: var(--text-disabled);
  border-color: var(--text-disabled);
}

/* ── AI (фиолетовый убран, монохром) ── */
.btn-ai {
  background: var(--text-main);
  border-color: var(--text-main);
  color: var(--text-inverse);
}
.btn-ai:hover {
  background: var(--text-muted);
  border-color: var(--text-muted);
}

/* ── РАЗМЕРЫ ── */
.btn-sm {
  padding: var(--space-1) var(--space-3);
  font-size: var(--text-xs);
  min-height: var(--control-h-sm);
}
.btn-lg {
  padding: var(--space-3) var(--space-6);
  font-size: var(--text-base);
  min-height: var(--control-h-lg);
}
.btn-full {
  width: 100%;
}
.btn-nowrap {
  white-space: nowrap;
}

/* ✅ FIX: .btn-disabled-state больше не перебивает .btn:disabled (opacity: 0.5) */
.btn-disabled-state {
  background: var(--bg-input-disabled);
  border-color: var(--border);
  color: var(--text-disabled);
  cursor: not-allowed;
}
.btn-disabled-state:hover {
  background: var(--bg-input-disabled);
  border-color: var(--border);
  color: var(--text-disabled);
}

/* ── ИКОНКА-КНОПКА (в действиях) ── */
.action-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-btn);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-default);
  padding: 0;
  box-shadow: none;
}
.action-icon-btn:hover {
  background: var(--bg-body);
  color: var(--text-main);
  border-color: var(--border);
}
.action-icon-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.action-icon-btn svg {
  width: 16px;
  height: 16px;
}

/* Семантические цвета иконок */
.action-icon-btn.approve {
  color: var(--status-success-text);
}
.action-icon-btn.approve:hover {
  background: var(--status-success-bg);
  border-color: var(--status-success-border);
}
.action-icon-btn.reject {
  color: var(--status-danger-text);
}
.action-icon-btn.reject:hover {
  background: var(--status-danger-bg);
  border-color: var(--status-danger-border);
}
.action-icon-btn.rework {
  color: var(--status-warning-text);
}
.action-icon-btn.rework:hover {
  background: var(--status-warning-bg);
  border-color: var(--status-warning-border);
}
.action-icon-btn.delete {
  color: var(--text-muted);
}
.action-icon-btn.delete:hover {
  background: var(--status-danger-bg);
  color: var(--status-danger-text);
  border-color: var(--status-danger-border);
}

/* ── КНОПКА ЗАКРЫТИЯ МОДАЛКИ ── */
.btn-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-btn);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-default);
  padding: 0;
  box-shadow: none;
}
.btn-close:hover {
  background: var(--status-danger-bg);
  color: var(--status-danger-text);
}
.btn-close svg {
  width: 18px;
  height: 18px;
}

/* ── FAB (Floating Action Button) ── */
.fab-btn {
  position: fixed;
  bottom: calc(var(--space-6) + var(--safe-area-inset));
  right: var(--space-6);
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--brand);
  color: var(--text-inverse);
  border: none;
  box-shadow: var(--shadow-lg);
  cursor: pointer;
  z-index: var(--z-fab);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast) var(--ease-default);
}
.fab-btn:hover {
  background: var(--brand-hover);
  box-shadow: var(--shadow-overlay);
  transform: translateY(-2px);
}
.fab-btn:active {
  transform: translateY(0);
}
.fab-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 4px;
}
.fab-btn svg {
  width: 24px;
  height: 24px;
}

/* ── ИКОНКА ВНУТРИ КНОПКИ ── */
.btn-icon-left {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
.btn-icon-right {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  order: 2;
}

/* ============================================================
   ГЛОБАЛЬНЫЙ ФИКС ПОЛОСОК
   ============================================================ */
.btn,
.btn-primary,
.btn-secondary,
.btn-ghost,
.btn-danger,
.btn-success,
.btn-warning,
.btn-rework,
.btn-confirm-payment,
.btn-dark,
.btn-ai,
.btn-sm,
.btn-lg,
.btn-full,
.btn-nowrap,
.btn-disabled-state,
.action-icon-btn,
.action-icon-btn.approve,
.action-icon-btn.reject,
.action-icon-btn.rework,
.action-icon-btn.delete,
.btn-close,
.fab-btn,
.btn-icon-ghost,
.tab-btn {
  /* stylelint-disable-next-line declaration-no-important */
  box-shadow: none !important;
}

.btn::after,
.btn-primary::after,
.btn-secondary::after,
.btn-ghost::after,
.btn-danger::after,
.btn-success::after,
.btn-warning::after,
.btn-dark::after,
.btn-ai::after,
.action-icon-btn::after,
.btn-close::after,
.fab-btn::after,
.btn-icon-ghost::after,
.tab-btn::after {
  /* stylelint-disable-next-line declaration-no-important */
  display: none !important;
  /* stylelint-disable-next-line declaration-no-important */
  content: none !important;
}

/* ============================================================
   МОБИЛЬНЫЕ TOUCH-TARGETS
   ============================================================ */
@media (max-width: 767px) {
  .btn {
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-4);
  }
  .btn-sm {
    min-height: 40px;
  }
  .action-icon-btn {
    width: 44px;
    height: 44px;
  }
  .fab-btn {
    bottom: calc(80px + var(--safe-area-inset));
    right: var(--space-4);
    width: 52px;
    height: 52px;
  }
}

/* Motion */
.btn {
  transition: all var(--dur-1) var(--ease-default);
}
.action-icon-btn {
  transition: all var(--dur-1) var(--ease-default);
}
.btn:active {
  transform: scale(0.97);
}
.action-icon-btn:active {
  transform: scale(0.97);
}
.btn:hover {
  transform: translateY(-1px);
}
.action-icon-btn:hover {
  transform: translateY(-1px);
}
/* FAB: pop при появлении */
.fab-btn {
  animation: fabPop var(--dur-3) var(--ease-spring);
}
/* Иконка «Обновить»: spin по классу JS (.spinning) */
.btn-icon-ghost.spinning svg {
  animation: spinOnce 0.6s var(--ease-default);
}
```

## src/css/components/calculation.css

**Размер:** 292 байт · **Строк:** 17 · **SHA-256:** `b8b0a817005ea105f59b9e5df3ed6208532f15fdd2e9afe42a403a7f2c374d26`

```css
/* Calculation totals */
.calc-details-row {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}
.calc-total {
  color: var(--brand);
  font-size: 16px;
  font-weight: 800;
}
.calc-total-label {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
}
```

## src/css/components/cards.css

**Размер:** 5896 байт · **Строк:** 269 · **SHA-256:** `b9122147e4c57bcac27c88d737a0d8090ae2ec456efa53a832d65490250ec93d`

```css
.notes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
  padding-bottom: var(--safe-area-bottom);
}

/* Оболочка: overflow VISIBLE — чтобы плашка статуса могла выступать за кромку */
.note-card {
  position: relative;
  display: block;
  cursor: grab;
  user-select: none;
  transition: transform var(--dur) var(--ease);
}
.note-card:hover {
  transform: translateY(-3px);
}
.note-card:active {
  cursor: grabbing;
}
.note-card.dragging {
  opacity: 0.5;
}
.note-card.drag-over .note-card-inner {
  border-color: var(--brand);
}

/* Тело карточки: bento-скругление 24px, мягкая большая тень, БЕЗ clip-path */
.note-card-inner {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card-lg);
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  position: relative;
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
  transition:
    border-color var(--dur) var(--ease),
    box-shadow var(--dur) var(--ease);
}
.note-card:hover .note-card-inner {
  border-color: var(--border);
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.12);
}

.note-card-inner::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 3px;
  background: var(--stage-color, var(--gray));
}

/* ✅ ВЫРЕЗ-ВРЕЗ: плашка статуса наполовину выступает из верхней кромки правого угла,
   как круглые кнопки на референсе. Создаёт эффект «статус вырезан из карточки». */
.card-cut-corner {
  position: absolute;
  top: -13px;
  right: 18px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: calc(100% - 36px);
}

.note-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.note-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-main);
  line-height: 1.3;
  word-break: normal;
  overflow-wrap: break-word;
  margin: 0;
}

.note-sub {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  margin-top: 2px;
}

.note-desc {
  background: var(--bg-subtle);
  border-radius: var(--radius-btn);
  padding: 10px 12px;
  font-size: 14px;
  font-weight: 600;
}

.note-info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 12px;
  font-size: 13px;
}
.note-info-item {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.note-info-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
  margin-bottom: 3px;
}
.note-info-value {
  font-weight: 600;
  color: var(--text-main);
  overflow-wrap: anywhere;
}
.note-info-value.amount-highlight {
  font-size: 15px;
  font-weight: 800;
  color: var(--brand);
}

.note-comment-box {
  background: var(--st-warning-bg);
  color: var(--st-warning-text);
  border-radius: var(--radius-btn);
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 600;
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.note-warning-box {
  background: var(--st-danger-bg);
  color: var(--st-danger-text);
  border-radius: var(--radius-btn);
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 600;
  display: flex;
  gap: 8px;
  align-items: flex-start;
}

.note-footer {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.note-actions {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
  align-items: center;
  flex-wrap: nowrap;
}

.note-admin-actions {
  display: none;
}
.note-card.admin-mode .note-admin-actions {
  display: flex;
  gap: 6px;
  justify-content: center;
  align-items: center;
  flex-wrap: nowrap;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border-light);
}

/* Плашка статуса: пилюля с тенью-кольцом цвета фона — выглядит как врезанный элемент */
.note-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  padding: 6px 14px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 700;
  white-space: nowrap;
  line-height: 1.4;
  border: none;
  color: #0f172a;
  box-shadow:
    0 0 0 4px var(--bg-body),
    0 6px 16px rgba(15, 23, 42, 0.12);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stage-dots {
  display: flex;
  gap: 6px;
  margin-top: 12px;
}
.stage-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--border-strong);
  transition: all var(--dur) var(--ease);
}
.stage-dot.done {
  background: var(--brand-soft);
}
.stage-dot.current {
  background: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-light);
}

.note-card.is-focus .note-card-inner {
  background: var(--brand);
  border-color: transparent;
}
.note-card.is-focus .note-title,
.note-card.is-focus .note-info-value {
  color: var(--text-inverse);
}
.note-card.is-focus .note-info-label {
  color: rgba(255, 255, 255, 0.7);
}
.note-card.is-focus .note-desc {
  background: rgba(255, 255, 255, 0.14);
}
.note-card.is-focus .note-footer {
  border-top-color: rgba(255, 255, 255, 0.2);
}
.note-card.is-focus .note-sub {
  color: rgba(255, 255, 255, 0.75);
}

@media (max-width: 767px) {
  .notes-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .note-card-inner {
    padding: 16px;
  }
  .card-cut-corner {
    top: -12px;
    right: 14px;
  }
}

/* Motion */
/* Контент/списки: стаггер-вход (render.js ставит style="--i:N") */
.notes-grid > .note-card {
  animation: fadeUp var(--dur-2) var(--ease-enter) both;
  animation-delay: calc(var(--i, 0) * 35ms);
}
```

## src/css/components/detail-table.css

**Размер:** 2093 байт · **Строк:** 95 · **SHA-256:** `1559e0df2fca5337b828c9e20b43e223f524375f6ab534d9ccabc1116d396e5a`

```css
/* Shared item detail table */
.detail-table-wrapper {
  overflow-x: auto;
  margin-bottom: 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card);
  background: var(--bg-card);
  box-shadow: var(--shadow);
}
.detail-table {
  width: 100%;
  border-collapse: collapse;
  min-width: 800px;
  table-layout: fixed;
}
.detail-table th,
.detail-table td {
  padding: 9px 8px;
  border-bottom: 1px solid var(--border);
  border-right: 1px solid var(--border);
}
.detail-table th:last-child,
.detail-table td:last-child {
  border-right: none;
}
.detail-table th {
  background: var(--bg-subtle);
  font-size: 11px;
  color: var(--text-muted);
  text-align: left;
  position: relative;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.detail-table td {
  font-size: 13px;
  color: var(--text-main);
  word-break: break-word;
  overflow-wrap: anywhere;
}
.detail-table td.cell-name {
  font-weight: 600;
}
.detail-table td.cell-note {
  font-style: italic;
  color: var(--text-muted);
}
.detail-table th .resize-handle {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 5px;
  cursor: col-resize;
  background: transparent;
  z-index: var(--z-resize);
}
.detail-table th .resize-handle:hover,
.detail-table th .resize-handle.active {
  background: var(--brand);
}
.detail-table td input {
  border: 1px solid var(--border-strong);
  padding: 6px 8px;
  font-size: 13px;
  font-weight: 500;
  width: 100%;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  color: var(--text-main);
  transition: all var(--dur) var(--ease);
}
.detail-table td input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 2px var(--brand-soft);
  outline: none;
}
.detail-table td input[readonly] {
  background: var(--bg-subtle);
  color: var(--text-muted);
  cursor: not-allowed;
}
.btn-remove-row {
  color: var(--st-danger-text);
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-weight: 700;
}
.btn-remove-row:hover {
  background: var(--st-danger-bg);
}
```

## src/css/components/loading.css

**Размер:** 326 байт · **Строк:** 15 · **SHA-256:** `b09b837f765f13a4babf7c0f98dcc87fcd6f97c31c8eb67c8576454d0c5222ec`

```css
/* Loading indicators */

/* Motion */
/* Скелетон загрузки */
.skeleton {
  background: linear-gradient(
    90deg,
    var(--bg-subtle) 25%,
    var(--bg-hover) 50%,
    var(--bg-subtle) 75%
  );
  background-size: 800px 100%;
  animation: shimmer 1.4s linear infinite;
  border-radius: var(--radius-btn);
}
```

## src/css/components/table.css

**Размер:** 3003 байт · **Строк:** 122 · **SHA-256:** `513bf2b63de401a4d06f7d8477d07e7755532b57ce45df978fe8c6010a3182cd`

```css
.table-view {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow);
  overflow-x: auto;
  /* ✅ FIX: 96px → токен (учитывает safe-area на iOS) */
  margin-bottom: var(--safe-area-bottom);
}
.data-table {
  width: 100%;
  border-collapse: collapse;
}
.data-table th,
.data-table td {
  padding: 12px 10px;
  text-align: left;
  vertical-align: middle;
  border-bottom: 1px solid var(--border);
}
.data-table th {
  background: var(--bg-subtle);
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.data-table td {
  font-size: 13px;
  color: var(--text-main);
}
.data-table tbody tr {
  transition: background var(--dur) var(--ease);
}
.data-table tbody tr:hover {
  background: var(--bg-hover);
}
.data-table tbody tr:last-child td {
  border-bottom: none;
}
/* ✅ FIX: nth-child → классы. Стабильно при условных колонках (manager не рендерит «Исполнитель») */
.data-table td.col-name,
.data-table td:first-child {
  min-width: 200px;
  max-width: 280px;
}
.data-table td.col-status {
  white-space: nowrap;
}
.data-table td.col-sec {
  min-width: 140px;
}
.data-table td.col-amount {
  white-space: nowrap;
  font-weight: 700;
}
.data-table td.col-deadline {
  white-space: nowrap;
}
.data-table td.col-dir {
  min-width: 120px;
}
/* P6: колонка «Действия» схлопывается, если слот пуст */
.actions-cell {
  text-align: right;
  white-space: nowrap;
  width: 1%;
}
.data-table .btn-group {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  flex-wrap: nowrap;
}
/* P2: единые цвета иконок в обоих видах — никаких !important-перебивок */
.data-table .action-icon-btn {
  background: var(--bg-subtle);
}
/* B12: отключаем hover-сдвиг кнопок в таблице (конфликт с animations.css) */
.data-table .btn:hover,
.data-table .action-icon-btn:hover {
  transform: none;
}
/* вторичная строка A1 (показывается ≤1000px, см. mobile.css) */
.td-secondary {
  display: none;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  margin-top: 2px;
}
/* ghost-цепь = открыть ссылку (decision 26/31) */
.link-ghost {
  color: var(--brand);
  display: inline-flex;
  align-items: center;
}
.link-ghost:hover {
  color: var(--brand-hover);
}
/* ── ИКОНКА КОММЕНТАРИЯ — B3 ── */
.comment-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--brand);
  cursor: help;
  margin-left: 8px;
  vertical-align: middle;
}
.comment-icon svg {
  width: 16px;
  height: 16px;
}

/* Motion */
.table-view tbody tr {
  animation: fadeIn var(--dur-2) var(--ease-enter) both;
  animation-delay: calc(var(--i, 0) * 20ms);
}
```

## src/css/components/toasts.css

**Размер:** 1182 байт · **Строк:** 57 · **SHA-256:** `76eb94988de72d7d40c495d07bf43cdbcdf58941876dcab52e81922ac80e4484`

```css
.toast {
  position: fixed;
  bottom: 24px;
  right: 24px;
  padding: 12px 18px;
  border-radius: var(--radius-btn);
  color: #fff;
  font-weight: 600;
  font-size: 14px;
  box-shadow: var(--shadow-lg);
  display: flex;
  align-items: center;
  gap: 8px;
  opacity: 0;
  transform: translateY(8px);
  pointer-events: none;
  transition:
    opacity 0.2s var(--ease),
    transform 0.2s var(--ease);
  z-index: var(--z-toast);
}
.toast.show {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}
.toast svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}
.toast.success {
  background: var(--st-success-text);
}
.toast.error {
  background: var(--st-danger-text);
}
.toast.info {
  background: var(--brand);
}
/* ✅ FIX: мобильные стили toast (раньше дублировались в badges.css и mobile.css) */
@media (max-width: 767px) {
  .toast {
    bottom: calc(80px + var(--safe-area-inset));
    right: var(--space-4);
    left: var(--space-4);
    max-width: none;
  }
}

/* Motion */
/* Тост: spring-вход */
.toast {
  transition:
    opacity var(--dur-2) var(--ease-default),
    transform var(--dur-2) var(--ease-spring);
}
```

## src/css/forms/ai-parser.css

**Размер:** 3846 байт · **Строк:** 193 · **SHA-256:** `49e38d70876dcb4caeab141a24a020344a8cd2a068108c44d6620369f883f6c1`

```css
.modal-ai .modal {
  max-width: 540px;
}
.modal-ai .modal-header {
  background: var(--bg-subtle);
  border-bottom-color: var(--border);
}
.modal-ai .modal-header h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-main);
}
.modal-ai .modal-header h2 svg {
  width: 20px;
  height: 20px;
  color: var(--text-main);
}
.ai-hint {
  font-size: 12px;
  color: var(--text-muted);
  margin: 0 0 16px;
  line-height: 1.5;
  font-weight: 500;
}
.ai-label {
  display: block;
  font-weight: 600;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.ai-field {
  margin-bottom: 16px;
}
.ai-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 22px;
  border: 1.5px dashed var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-subtle);
  cursor: pointer;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 500;
  transition: all var(--dur) var(--ease);
  position: relative;
}
.ai-drop:hover,
.ai-drop.dragover {
  border-color: var(--text-main);
  color: var(--text-main);
  background: var(--bg-hover);
}
.ai-drop.has-file {
  border-style: solid;
  border-color: var(--st-success-text);
  color: var(--st-success-text);
  background: var(--st-success-bg);
}
.ai-drop svg {
  width: 24px;
  height: 24px;
}
.ai-drop input[type="file"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.ai-file-name {
  font-weight: 700;
  color: var(--text-main);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-preview {
  margin-top: 10px;
  display: none;
}
.ai-preview.show {
  display: block;
}
.ai-preview img {
  max-width: 100%;
  max-height: 160px;
  border-radius: var(--radius-btn);
  border: 1px solid var(--border);
}
.ai-input {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-btn);
  font-family: var(--font-family);
  font-size: 14px;
  font-weight: 500;
  outline: none;
  color: var(--text-main);
  background: var(--bg-input);
  transition:
    border-color var(--dur) var(--ease),
    box-shadow var(--dur) var(--ease);
}
.ai-input:focus {
  border-color: var(--text-main);
  box-shadow: 0 0 0 3px var(--bg-hover);
}
.ai-radio-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ai-radio {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-btn);
  background: var(--bg-card);
  color: var(--text-main);
  transition: all var(--dur) var(--ease);
}
.ai-radio:hover {
  background: var(--bg-hover);
  border-color: var(--text-main);
}
.ai-radio input {
  width: 16px;
  height: 16px;
  accent-color: var(--text-main);
  cursor: pointer;
  flex-shrink: 0;
}
.ai-radio.selected {
  border-color: var(--text-main);
  background: var(--bg-hover);
  color: var(--text-main);
  font-weight: 700;
}
.ai-radio.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.ai-status {
  display: none;
  padding: 12px 14px;
  border-radius: var(--radius-btn);
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 4px;
  line-height: 1.5;
}
.ai-status.show {
  display: block;
}
.ai-status.info {
  background: var(--bg-subtle);
  color: var(--text-main);
}
.ai-status.ok {
  background: var(--st-success-bg);
  color: var(--st-success-text);
}
.ai-status.err {
  background: var(--st-danger-bg);
  color: var(--st-danger-text);
}
.btn-ai-run {
  background: var(--text-main);
  border-color: transparent;
  color: var(--text-inverse);
}
.btn-ai-run:hover {
  background: var(--text-muted);
}
.btn-ai-run:disabled {
  opacity: 0.6;
  cursor: wait;
}
```

## src/css/forms/create.css

**Размер:** 9133 байт · **Строк:** 459 · **SHA-256:** `3d277eadf5a177e224b965de274ecf14630f71ba7ebfb3674dbcbeef5ad969f6`

```css
/* Request creation */
.create-stepper {
  padding: 16px 28px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-subtle);
  flex-shrink: 0;
}
.cs-steps {
  display: flex;
  position: relative;
  --steps-count: 3;
}
.cs-steps::before {
  content: "";
  position: absolute;
  top: 14px;
  left: calc(100% / var(--steps-count) / 2);
  right: calc(100% / var(--steps-count) / 2);
  height: 2px;
  background: var(--border);
}
.cs-fill {
  position: absolute;
  top: 14px;
  left: calc(100% / var(--steps-count) / 2);
  width: 0;
  height: 2px;
  background: var(--brand);
  transition: width 0.3s var(--ease);
}
.cs-step {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  position: relative;
  z-index: 1;
  background: none;
  border: none;
  padding: 0;
}
.cs-num {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--bg-card);
  border: 1px solid var(--border-strong);
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  transition: all var(--dur) var(--ease);
}
.cs-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  text-align: center;
}
.cs-step.active .cs-num {
  background: var(--brand);
  border-color: var(--brand);
  color: #fff;
}
.cs-step.active .cs-label {
  color: var(--brand);
}
.cs-step.done .cs-num {
  background: var(--brand-soft);
  border-color: var(--brand);
  color: var(--brand);
  font-size: 0;
}
.cs-step.done .cs-num::after {
  content: "✓";
  font-size: 14px;
}
.cs-step.done .cs-label {
  color: var(--text-main);
}
.step-panel {
  display: none;
}
.step-panel.active {
  display: block;
}
.step-panel.active.from-right {
  animation: slideInRight 0.22s var(--ease);
}
.step-panel.active.from-left {
  animation: slideInLeft 0.22s var(--ease);
}
/* ---------- КАРТОЧКИ ПОЗИЦИЙ ---------- */
.pos-empty {
  border: 1.5px dashed var(--border-strong);
  border-radius: var(--radius-card);
  padding: 22px;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 500;
  background: var(--bg-subtle);
  margin-bottom: 10px;
}
.pos-empty b {
  color: var(--text-main);
  display: block;
  margin-bottom: 4px;
  font-size: 14px;
  font-weight: 700;
}
.pos-card {
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card);
  margin-bottom: 12px;
  background: var(--bg-card);
  overflow: hidden;
  box-shadow: var(--shadow);
  transition: box-shadow var(--dur) var(--ease);
}
.pos-card[open] {
  box-shadow: var(--shadow-md);
}
.pos-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  cursor: pointer;
  list-style: none;
  background: var(--bg-subtle);
  user-select: none;
  border-bottom: 1px solid transparent;
}
.pos-card[open] .pos-head {
  border-bottom-color: var(--border);
}
.pos-head::-webkit-details-marker {
  display: none;
}
.pos-chev {
  width: 7px;
  height: 7px;
  border-right: 1.5px solid var(--text-muted);
  border-bottom: 1.5px solid var(--text-muted);
  transform: rotate(-45deg);
  transition: transform var(--dur) var(--ease);
  flex-shrink: 0;
}
.pos-card[open] .pos-chev {
  transform: rotate(45deg);
}
.pos-num {
  font-size: 12px;
  font-weight: 700;
  color: var(--brand);
  white-space: nowrap;
}
.pos-preview {
  flex: 1;
  font-size: 13px;
  color: var(--text-main);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pos-preview.empty {
  color: var(--text-muted);
  font-weight: 400;
  font-style: italic;
}
.pos-total {
  font-size: 13px;
  font-weight: 700;
  color: var(--brand);
  white-space: nowrap;
}
.pos-del {
  color: var(--text-muted);
  background: none;
  border: none;
  cursor: pointer;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-btn);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--dur) var(--ease);
  flex-shrink: 0;
}
.pos-del:hover {
  background: var(--st-danger-bg);
  color: var(--st-danger-text);
}
.pos-del svg {
  width: 15px;
  height: 15px;
}
.pos-body {
  padding: 14px;
}
.pos-main {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 12px;
}
.pg-name {
  grid-column: span 3;
}
.pg-purpose {
  grid-column: span 3;
}
.pg-price {
  grid-column: span 2;
}
.pg-qty {
  grid-column: span 2;
}
.pg-actions {
  grid-column: span 2;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  gap: 6px;
}
.pg-link {
  display: none;
}
.pos-extra {
  margin-top: 12px;
  border-top: 1px solid var(--border);
  padding-top: 10px;
}
.pos-extra > summary {
  cursor: pointer;
  list-style: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
  display: flex;
  align-items: center;
  gap: 7px;
  user-select: none;
}
.pos-extra > summary::-webkit-details-marker {
  display: none;
}
.pos-extra > summary::before {
  content: "+";
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: var(--radius-sm);
  background: var(--brand-soft);
  color: var(--brand);
  font-weight: 700;
  line-height: 1;
  flex-shrink: 0;
}
.pos-extra[open] > summary::before {
  content: "−";
}
.pos-extra .pos-grid {
  margin-top: 12px;
}
.pos-grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 12px;
}
.pg-supplier {
  grid-column: span 4;
}
.pg-article {
  grid-column: span 4;
}
.pg-note {
  grid-column: span 4;
}
.pos-main .form-group,
.pos-grid .form-group {
  margin-bottom: 0;
  padding-top: 15px;
  position: relative;
}
.pos-main .form-group > label,
.pos-grid .form-group > label {
  position: absolute;
  top: 0;
  left: 0;
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.pos-main .form-group input,
.pos-grid .form-group input {
  padding: 8px 10px;
  font-size: 13px;
}
.unit-input {
  position: relative;
}
.unit-input input {
  padding-right: 32px;
}
.unit-input .unit {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  pointer-events: none;
}
.chip-row {
  display: none;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.pg-purpose:focus-within .chip-row,
.pg-supplier:focus-within .chip-row {
  display: flex;
}
.chip-hint {
  width: 100%;
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 2px;
  font-style: italic;
}
.pg-actions .btn-icon-link,
.pg-actions .btn-icon-ai {
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: var(--radius-btn);
  cursor: pointer;
  border: 1px solid var(--border-strong);
  background: var(--bg-card);
  transition: all var(--dur) var(--ease);
}
.pg-actions .btn-icon-link svg,
.pg-actions .btn-icon-ai svg {
  width: 16px;
  height: 16px;
}
.pg-actions .btn-icon-link {
  color: var(--text-muted);
}
.pg-actions .btn-icon-link:hover {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--brand-soft);
}
.pg-actions .btn-icon-link:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.pg-actions .btn-icon-ai {
  background: var(--bg-subtle);
  border-color: transparent;
  color: var(--text-main);
}
.pg-actions .btn-icon-ai:hover {
  background: var(--text-main);
  color: var(--text-inverse);
}
.btn-link-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-card);
  border: 1px solid var(--border-strong);
  color: var(--brand);
  font-size: 12px;
  font-weight: 600;
  padding: 7px 12px;
  border-radius: var(--radius-btn);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--dur) var(--ease);
  font-family: var(--font-family);
}
.btn-link-action:hover {
  background: var(--brand-soft);
  border-color: var(--brand);
}
.btn-link-action.has-link {
  background: var(--st-success-bg);
  color: var(--st-success-text);
  border-color: transparent;
}
.btn-link-action.has-link:hover {
  background: var(--st-success-text);
  color: #fff;
}
.btn-link-action:active {
  transform: translateY(1px);
  box-shadow: none;
}
.btn-link-save {
  background: var(--bg-subtle);
  color: var(--text-main);
}
.btn-link-save:hover {
  background: var(--bg-hover);
}
/* ---------- Таблица детализации ---------- */
/* Request summary */
.review-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.review-item {
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card);
  padding: 12px 14px;
}
.review-item.full {
  grid-column: 1 / -1;
}
.review-label {
  font-size: 11px;
  text-transform: uppercase;
  color: var(--text-muted);
  font-weight: 600;
  margin-bottom: 4px;
  letter-spacing: 0.04em;
}
.review-value {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-main);
  word-break: break-word;
}
.review-value.amount {
  font-size: 16px;
  font-weight: 800;
  color: var(--brand);
}
/* ---------- Расчёт ---------- */
```

## src/css/forms/shared.css

**Размер:** 3618 байт · **Строк:** 124 · **SHA-256:** `7c43c5d43a3fd87d75641020adb436748c9ab6e704df0b29c12315c58669c2d7`

```css
/* Shared form controls */
.form-group {
  margin-bottom: 16px;
}
.form-group label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: 6px;
}
.form-group input,
.form-group select,
.form-group textarea {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-input);
  font-family: var(--font-family);
  font-size: 14px;
  font-weight: 500;
  color: var(--text-main);
  background: var(--bg-input);
  outline: none;
  transition:
    border-color var(--dur) var(--ease),
    box-shadow var(--dur) var(--ease);
}
.form-group input:hover,
.form-group select:hover,
.form-group textarea:hover {
  border-color: var(--border);
}
.form-group input:focus,
.form-group select:focus,
.form-group textarea:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-soft);
}
.form-group input[readonly] {
  background: var(--bg-subtle);
  color: var(--text-muted);
  cursor: not-allowed;
}
.form-group input.field-error,
.form-group select.field-error {
  border-color: var(--st-danger-text);
  box-shadow: 0 0 0 3px var(--st-danger-bg);
}
.field-disabled {
  background: var(--bg-subtle);
}
.form-group select {
  appearance: none;
  background-image: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748B' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e");
  background-repeat: no-repeat;
  background-position: right 12px center;
  background-size: 16px;
  padding-right: 36px;
  cursor: pointer;
}
[data-theme="dark"] .form-group select {
  background-image: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e");
}
/* ✅ FIX КАЛЕНДАРЯ: нативная иконка-индикатор ВИДИМА и кликабельна.
   Убраны position:absolute/inset:0/background:transparent — они делали
   иконку невидимой и ломали открытие пикера. Клик по иконке = нативный календарь. */
.form-group input[type="date"] {
  cursor: text;
}
.form-group input[type="date"]::-webkit-calendar-picker-indicator {
  cursor: pointer;
  opacity: 0.55;
  transition: opacity var(--dur) var(--ease);
}
.form-group input[type="date"]::-webkit-calendar-picker-indicator:hover {
  opacity: 1;
}
[data-theme="dark"] .form-group input[type="date"]::-webkit-calendar-picker-indicator {
  filter: invert(1);
  opacity: 0.7;
}
/* Field hints */
.field-hint {
  font-size: 11px;
  color: var(--text-muted);
  font-weight: 500;
  margin-top: 4px;
}
/* Form sections */
.form-section-block {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card);
  padding: 16px;
  margin-bottom: 16px;
  box-shadow: var(--shadow);
}
.form-section-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-main);
  margin: 0 0 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.form-block {
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card);
  padding: 14px;
  margin-bottom: 12px;
}
.form-block .form-group {
  margin-bottom: 0;
}
.form-block-pair {
  display: flex;
  gap: 14px;
}
.form-block-pair .form-group {
  flex: 1;
  min-width: 0;
}
```

## src/css/forms/suggestions.css

**Размер:** 824 байт · **Строк:** 41 · **SHA-256:** `3c450da0f9fbb37a7e8d966cc55ace9298a08338d1b2848580a914849ac7d5f6`

```css
.suggest-dropdown {
  position: fixed;
  z-index: var(--z-dropdown);
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-lg);
  max-height: 240px;
  overflow-y: auto;
  display: none;
}
.suggest-dropdown.open {
  display: block;
}
.suggest-item {
  padding: 9px 12px;
  cursor: pointer;
  border-bottom: 1px solid var(--border);
  transition: background var(--dur) var(--ease);
}
.suggest-item:last-child {
  border-bottom: none;
}
.suggest-item:hover,
.suggest-item.active {
  background: var(--bg-hover);
}
.suggest-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-main);
}
.suggest-meta {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}
.suggest-meta .s-price {
  color: var(--brand);
  font-weight: 700;
}
```

## src/css/layout/layout.css

**Размер:** 17714 байт · **Строк:** 778 · **SHA-256:** `249463ae76f6568f277c67043e58d0bbe9ac1ef62368eae05cefc6f1fd7ad4be`

```css
/* ============================================================
   ПОЛОТНО (фон страницы)
   ============================================================ */
body {
  background:
    radial-gradient(
      var(--canvas-glow-size) at var(--canvas-glow-position),
      var(--canvas-glow),
      transparent 62%
    ),
    var(--canvas);
  margin: 0;
  min-height: 100dvh;
}

/* Сетка поверх полотна (в светлой теме --canvas-grid = transparent, сетки нет) */
body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-image:
    linear-gradient(var(--canvas-grid) 1px, transparent 1px),
    linear-gradient(90deg, var(--canvas-grid) 1px, transparent 1px);
  background-size: var(--canvas-grid-size) var(--canvas-grid-size);
}

/* Блокировка скролла при открытой модалке */
body.modal-open {
  overflow: hidden;
}

/* ============================================================
   ОБЩИЙ МАКЕТ (прозрачный лист — полотно видно в контенте)
   ============================================================ */
.app-layout {
  display: flex;
  min-height: 100dvh;
  width: 100%;
  overflow: hidden;
  position: relative;
  z-index: 1;
  margin: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

/* ============================================================
   РЕЛЬС (боковая панель-точки)
   ============================================================ */
.sidebar {
  width: var(--rail-w);
  background: var(--bg-card);
  border-right: 1px solid var(--border-light);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  z-index: var(--z-sidebar);
  padding: 16px 12px;
  align-items: center;
  gap: 16px;
}

/* ── БРЕНД (только логотип, wordmark скрыт) ── */
.brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: 0;
  background: transparent;
  color: var(--brand-logo);
  border-bottom: none;
  flex-shrink: 0;
  margin-bottom: 8px;
}
.brand-logo {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: block;
  background-color: var(--brand-logo); /* ✅ через токен, без хардкода */
  -webkit-mask-image: var(--logo-url);
  -webkit-mask-size: contain;
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  mask-image: var(--logo-url);
  mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
}
.brand-logo img {
  display: none;
}
.brand-wordmark {
  display: none;
}

/* ── НАВИГАЦИЯ (вертикальный стек точек) ── */
.nav-tabs {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0;
  overflow-y: auto;
  align-items: center;
}
.tab-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
  width: var(--dot);
  height: var(--dot);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 50%;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  text-align: left;
  transition: all var(--duration-fast) var(--ease-default);
  min-height: var(--dot);
  position: relative;
  outline: none;
  box-shadow: none;
}
.tab-btn:hover {
  background: var(--bg-hover);
  color: var(--text-main);
}
.tab-btn.active {
  background: var(--text-main);
  color: var(--text-inverse);
}
.tab-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.tab-icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}
.tab-label {
  display: none;
}

/* ============================================================
   ОСНОВНАЯ ОБЛАСТЬ
   ============================================================ */
.main-wrapper {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
}

/* ============================================================
   ТОПБАР
   ============================================================ */
.topbar {
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-light);
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  min-height: 64px;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  z-index: var(--z-topbar);
}

@supports (not (backdrop-filter: blur(1px))) and (not (-webkit-backdrop-filter: blur(1px))) {
  .sidebar {
    background: var(--bg-card);
  }
  .topbar {
    background: var(--bg-card);
  }
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex: 1;
  max-width: 500px;
}
.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

/* ── ПОИСК ── */
.search-bar {
  position: relative;
  width: 100%;
}
.search-icon {
  position: absolute;
  left: var(--space-3);
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 16px;
  color: var(--text-muted);
  pointer-events: none;
}
.search-bar input {
  width: 100%;
  padding: 10px 40px 10px 36px;
  border: 1px solid transparent;
  border-radius: var(--radius-xl);
  font-size: var(--text-sm);
  background: var(--bg-body);
  color: var(--text-main);
  outline: none;
  transition: all var(--duration-fast) var(--ease-default);
  min-height: 40px;
}
.search-bar input:hover {
  border-color: var(--border-strong);
}
.search-bar input:focus {
  border-color: var(--brand);
  background: var(--bg-card);
  box-shadow: 0 0 0 3px var(--brand-light);
}
.search-bar input::placeholder {
  color: var(--text-muted);
}
.search-kbd {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  pointer-events: none;
}

/* ── USER MENU ── */
.user-menu {
  position: relative;
}
.user-menu-trigger {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 4px 10px 4px 4px;
  border: 1px solid var(--border-light);
  border-radius: 999px;
  background: var(--bg-card);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-default);
  min-height: var(--control-h-md);
}
.user-menu-trigger:hover {
  border-color: var(--border);
  background: var(--bg-body);
}
.user-menu-trigger[aria-expanded="true"] {
  border-color: var(--brand-soft);
  box-shadow: 0 0 0 3px var(--brand-light);
}
.user-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--brand-logo); /* ✅ через токен, без хардкода */
  color: var(--text-inverse);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  flex-shrink: 0;
}
.user-display {
  font-size: var(--text-sm);
  font-weight: var(--font-semibold);
  color: var(--text-main);
  white-space: nowrap;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.user-menu-chevron {
  width: 14px;
  height: 14px;
  color: var(--text-muted);
  flex-shrink: 0;
  transition: transform var(--duration-fast) var(--ease-default);
}
.user-menu-trigger[aria-expanded="true"] .user-menu-chevron {
  transform: rotate(180deg);
}
.user-menu-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 280px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  padding: 8px;
  z-index: var(--z-dropdown);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.user-menu-dropdown[hidden] {
  /* stylelint-disable-next-line declaration-no-important */
  display: none !important;
}
.user-menu-header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px 8px;
}
.user-menu-name {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-main);
}
.user-menu-role {
  font-size: var(--text-xs);
  color: var(--text-muted);
  font-weight: 500;
}
.user-menu-divider {
  height: 1px;
  background: var(--border-light);
  margin: 4px 0;
}
.admin-controls {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.user-menu-item.test-mode-wrapper {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-btn);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-main);
  background: transparent;
  border: none;
  height: auto;
}
.user-menu-item.test-mode-wrapper:hover {
  background: var(--bg-hover);
}
.test-mode-wrapper input[type="checkbox"] {
  width: 16px;
  height: 16px;
  cursor: pointer;
  accent-color: var(--brand);
}
.test-mode-wrapper label {
  cursor: pointer;
  user-select: none;
}
.user-menu-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px;
}
.control-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.control-select {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-btn);
  font-size: var(--text-sm);
  font-weight: 500;
  background: var(--bg-input);
  color: var(--text-main);
  cursor: pointer;
  outline: none;
  min-height: var(--control-h-sm);
  transition: all var(--duration-fast) var(--ease-default);
}
.control-select:focus {
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--brand-light);
}
.user-menu-action {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--text-main);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background var(--duration-fast) var(--ease-default);
}
.user-menu-action:hover {
  background: var(--bg-hover);
}
.user-menu-action svg {
  width: 16px;
  height: 16px;
  color: var(--text-muted);
}

/* ── ИКОНКИ-КНОПКИ В ТОПБАРЕ ── */
.btn-icon-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-h-md);
  height: var(--control-h-md);
  border-radius: var(--radius-btn);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-default);
}
.btn-icon-ghost:hover {
  background: var(--bg-body);
  color: var(--text-main);
  border-color: var(--border);
}
.btn-icon-ghost:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.btn-icon-ghost svg {
  width: 18px;
  height: 18px;
}

.icon-sun {
  display: block;
}
.icon-moon {
  display: none;
}
[data-theme="dark"] .icon-sun {
  display: none;
}
[data-theme="dark"] .icon-moon {
  display: block;
}

/* ── УТИЛИТЫ ── */
.hidden {
  /* stylelint-disable-next-line declaration-no-important */
  display: none !important;
}

/* ============================================================
   ОСНОВНОЙ КОНТЕНТ
   ============================================================ */
.main-content {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-5);
  position: relative;
}

/* ============================================================
   ТУЛБАР
   ============================================================ */
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-5);
  flex-wrap: wrap;
  gap: var(--space-3);
}
.toolbar-left {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.toolbar-group {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.toolbar-label {
  font-size: var(--text-xs);
  font-weight: var(--font-semibold);
  color: var(--text-muted);
  white-space: nowrap;
}
.sort-select {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-btn);
  font-size: var(--text-sm);
  font-weight: var(--font-medium);
  background: var(--bg-input);
  color: var(--text-main);
  outline: none;
  cursor: pointer;
  min-height: var(--control-h-md);
  transition: all var(--duration-fast) var(--ease-default);
}
.sort-select:focus {
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--brand-light);
}

/* ── ПЕРЕКЛЮЧАТЕЛЬ ВИДА ── */
.view-toggle {
  display: flex;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-btn);
  overflow: hidden;
}
.view-btn {
  background: var(--bg-card);
  border: none;
  border-right: 1px solid var(--border-light);
  padding: var(--space-2);
  cursor: pointer;
  color: var(--brand);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast) var(--ease-default);
  min-width: 36px;
  min-height: 36px;
  outline: none;
  box-shadow: none;
}
.view-btn:last-child {
  border-right: none;
}
.view-btn:hover {
  background: var(--bg-hover);
}
.view-btn.active {
  background: var(--brand);
  color: var(--text-inverse);
}
.view-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}
.view-btn svg {
  width: 18px;
  height: 18px;
}

/* ============================================================
   МОБИЛЬНАЯ НИЖНЯЯ НАВИГАЦИЯ
   ============================================================ */
.mobile-nav {
  display: none;
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: var(--glass-bg-strong);
  -webkit-backdrop-filter: var(--blur);
  backdrop-filter: var(--blur);
  border-top: 1px solid var(--border);
  box-shadow: 0 -2px 10px rgba(15, 23, 42, 0.08);
  z-index: var(--z-nav);
  padding: var(--space-2) var(--space-3);
  padding-bottom: calc(var(--space-2) + var(--safe-area-inset));
  gap: var(--space-1);
}
.mobile-nav-btn {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--radius-btn);
  color: var(--text-muted);
  font-size: var(--text-xs);
  font-weight: var(--font-medium);
  cursor: pointer;
  transition: all var(--duration-fast) var(--ease-default);
  min-height: var(--touch-target);
}
.mobile-nav-btn svg {
  width: 22px;
  height: 22px;
}
.mobile-nav-btn:hover {
  background: var(--bg-body);
  color: var(--text-main);
}
.mobile-nav-btn.active {
  color: var(--brand);
  font-weight: var(--font-semibold);
  background: var(--brand-light);
}
.mobile-nav-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

/* ============================================================
   ЗАГРУЗКА / ПУСТОЕ СОСТОЯНИЕ
   ============================================================ */
.loading {
  text-align: center;
  padding: var(--space-10);
  font-size: var(--text-base);
  color: var(--text-muted);
  font-weight: var(--font-medium);
}
.loading-full {
  grid-column: 1 / -1;
}
.empty-state {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 64px 24px;
  min-height: 320px;
}
.empty-state-icon {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  background: var(--brand-light);
  color: var(--brand);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
}
.empty-state-icon svg {
  width: 28px;
  height: 28px;
}
.empty-state-title {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-main);
  margin: 0 0 8px;
}
.empty-state-desc {
  font-size: 14px;
  color: var(--text-muted);
  max-width: 320px;
  margin: 0 0 24px;
  line-height: 1.5;
}
.empty-state .btn {
  min-height: 40px;
}

/* ============================================================
   АДАПТИВ: ПЛАНШЕТ/ТЕЛЕФОН (≤767px)
   ============================================================ */
@media (max-width: 767px) {
  .app-layout {
    flex-direction: column;
    margin: 0;
    border-radius: 0;
    box-shadow: none;
  }
  .sidebar {
    display: none;
  }
  .mobile-nav {
    display: flex;
  }
  .topbar {
    height: auto;
    min-height: 56px;
    padding: var(--space-2) var(--space-3);
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .topbar-left {
    width: 100%;
    order: 1;
  }
  .topbar-right {
    width: 100%;
    order: 2;
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  .search-bar {
    width: 100%;
    flex: 1;
  }
  .main-content {
    padding: var(--space-3);
    padding-bottom: calc(var(--space-3) + var(--safe-area-bottom) + 60px);
  }
  .toolbar {
    margin-bottom: var(--space-3);
  }
  .user-menu-dropdown {
    right: 0;
    left: auto;
    width: min(280px, calc(100vw - 24px));
  }
}

/* ============================================================
   АДАПТИВ: МАЛЕНЬКИЙ ТЕЛЕФОН (≤480px)
   ============================================================ */
@media (max-width: 480px) {
  .topbar {
    padding: var(--space-2);
  }
  .brand-wordmark {
    font-size: var(--text-sm);
    letter-spacing: 0.05em;
  }
  .user-display {
    display: none;
  }
}

/* Motion */
/* Переключение вида */
.view-toggle .view-btn {
  transition:
    background var(--dur-1) var(--ease-default),
    color var(--dur-1) var(--ease-default);
}
.notes-grid {
  animation: fadeUp var(--dur-2) var(--ease-enter);
}
.table-view {
  animation: fadeUp var(--dur-2) var(--ease-enter);
}
.view-btn {
  transition: all var(--dur-1) var(--ease-default);
}
```

## src/css/modals/actions.css

**Размер:** 601 байт · **Строк:** 28 · **SHA-256:** `f9d81a55182b9cb618a7c859fd4c56f4d38dbf2ea6cb5f227abe425faa87689d`

```css
/* Action modal family */
.action-modal .modal {
  max-width: 500px;
}

.action-modal .modal-body {
  padding-bottom: 8px;
}

.action-modal .modal-footer {
  flex-wrap: wrap;
}

.action-modal[data-action-family="financial-approval"] .modal-header {
  background: var(--bg-subtle);
}

.action-modal[data-action-family="financial-approval"] .modal-header h2 {
  color: var(--st-success-text);
}

.action-modal[data-action-family="financial-rejection"] .modal-header h2 {
  color: var(--st-danger-text);
}

.action-modal[data-action-family="rework"] .modal-header h2 {
  color: var(--st-warning-text);
}
```

## src/css/modals/base.css

**Размер:** 3520 байт · **Строк:** 165 · **SHA-256:** `33735f736f3c14170eba33112406d02ed80e8273b317b66e1841e2c2b1d8c25b`

```css
/* ============================================================
   МОДАЛКИ — P8, P13 (один --scrim, шкала z-index)
   ============================================================ */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--scrim);
  display: none;
  justify-content: center;
  align-items: center;
  z-index: var(--z-overlay);
  padding: 16px;
  animation: overlayIn 0.15s var(--ease);
  /* 🆕 Блюр фона при открытой модалке */
  backdrop-filter: blur(10px) saturate(1.1);
  -webkit-backdrop-filter: blur(10px) saturate(1.1);
}

/* вложенные оверлеи: 1100 / 1200 (P13) */
.modal-overlay.z-nested {
  z-index: var(--z-overlay-nested);
}
.modal-overlay.z-top {
  z-index: var(--z-overlay-top);
}

.modal {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  width: 100%;
  max-width: 920px;
  max-height: 90vh;
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: modalIn 0.2s var(--ease);
}

.modal > form {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

/* ── РАЗМЕРЫ МОДАЛОК — B1 ── */
.modal-sm {
  max-width: 400px;
}
.modal-md {
  max-width: 500px;
}
.modal-lg {
  max-width: 760px;
}
.modal-xl {
  max-width: 1000px;
}

.modal-header {
  padding: 16px 24px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  background: var(--bg-card);
}
.modal-header h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--text-main);
}
.modal-header-title {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.modal-header-sum {
  font-size: 15px;
  font-weight: 800;
  color: var(--brand);
  background: var(--brand-soft);
  border-radius: var(--radius-sm);
  padding: 4px 10px;
  white-space: nowrap;
}
.modal-header-sum.hidden {
  display: none;
}

.modal-body {
  padding: 24px;
  overflow-y: auto;
  overflow-x: hidden;
}

.modal-footer {
  padding: 16px 24px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  background: var(--bg-subtle);
}

.modal-summary {
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 16px;
  margin-bottom: 20px;
}
.modal-summary-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-main);
  margin-bottom: 4px;
}
.modal-summary-desc {
  font-size: 14px;
  color: var(--text-main);
  font-weight: 500;
}

/* ---------- Просмотр закупки ---------- */
.error-box {
  background: var(--st-danger-bg);
  color: var(--st-danger-text);
  padding: 16px 20px;
  border-radius: var(--radius-card);
  margin: 20px auto;
  max-width: 800px;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.error-center {
  text-align: center;
  padding: 32px;
  max-width: 560px;
  margin: 0 auto;
}

/* ============================================================
   🆕 АДАПТИВ МОДАЛОК (мобильный)
   ============================================================ */

/* Motion */
/* Модалки: spring-scale + glass-fade */
.modal-overlay {
  animation: fadeIn var(--dur-1) var(--ease-default);
}
.modal {
  animation: scaleIn var(--dur-2) var(--ease-spring) both;
}
.modal.sheet {
  animation: sheetUp var(--dur-2) var(--ease-enter);
}
```

## src/css/modals/data-collection.css

**Размер:** 314 байт · **Строк:** 15 · **SHA-256:** `fa6419fb7c0c2b25c3384017c0d4967b374f3294db1cec88c61bf1f52e1048a5`

```css
/* Data collection modal */
.calc-main-block {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-card);
  padding: 20px;
  margin-bottom: 24px;
  box-shadow: var(--shadow);
}
.form-row-calc {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 0;
}
```

## src/css/modals/invoice-upload.css

**Размер:** 774 байт · **Строк:** 36 · **SHA-256:** `0c4a8cc628987ae34a86ee723537bfd48f93e51aad739ae24459f8f2a206c5b3`

```css
/* Invoice upload modal */
.file-upload-wrapper {
  margin-bottom: 16px;
}
.file-upload-label {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 22px;
  border: 1.5px dashed var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-subtle);
  color: var(--text-muted);
  font-weight: 600;
  font-size: 13px;
  text-align: center;
  cursor: pointer;
  transition: all var(--dur) var(--ease);
}
.file-upload-label:hover {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--brand-soft);
}
.file-upload-label svg {
  width: 24px;
  height: 24px;
  margin-bottom: 8px;
}
/* Selected file name */
.file-name-display {
  font-weight: 700;
  color: var(--text-main);
}
```

## src/css/modals/past-items.css

**Размер:** 1421 байт · **Строк:** 76 · **SHA-256:** `99406259c186150bef138a21ff681a2174d8422ea2f9ed28d567bf79d81dca49`

```css
/* Previous items modal */
.past-toolbar {
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
}
.past-toolbar .search-bar {
  width: 100%;
}
.past-list {
  max-height: 420px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--bg-card);
}
.past-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 14px;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
  transition: background var(--dur) var(--ease);
}
.past-row:last-child {
  border-bottom: none;
}
.past-row:hover {
  background: var(--bg-hover);
}
.past-row input[type="checkbox"] {
  margin-top: 2px;
  width: 16px;
  height: 16px;
  cursor: pointer;
  accent-color: var(--brand);
  flex-shrink: 0;
}
.past-info {
  flex: 1;
  min-width: 0;
}
.past-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-main);
}
.past-meta {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}
.past-meta .p-price {
  color: var(--brand);
  font-weight: 700;
}
.past-count {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}
.past-empty {
  padding: 24px;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 500;
}

/* ---------- Состояния ---------- */
```

## src/css/modals/responsive.css

**Размер:** 393 байт · **Строк:** 21 · **SHA-256:** `32f932e3e861fdaf54ceab88ceaea094435cd2e29e3e5faef6ad85fd33781259`

```css
@media (max-width: 767px) {
  .modal-overlay {
    padding: 0;
    align-items: flex-end;
  }
  .modal {
    max-width: 100%;
    max-height: 92vh;
    border-radius: var(--radius-card) var(--radius-card) 0 0;
    animation: modalInSheet 0.2s var(--ease);
  }
  .modal-body {
    padding: 20px 16px;
  }
  .modal-header {
    padding: 16px;
  }
  .modal-footer {
    padding: 12px 16px;
  }
}
```

## src/css/modals/settings.css

**Размер:** 8338 байт · **Строк:** 363 · **SHA-256:** `329122b6b5b30350fc4459db86473bd3d54623adc8bf5ecc03c6ad5a3048b242`

```css
.admin-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 12px;
  position: sticky;
  top: 0;
  background: var(--bg-card);
  z-index: var(--z-sticky);
}
.admin-tab {
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-btn);
  background: var(--bg-card);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  transition: all var(--dur) var(--ease);
}
.admin-tab:hover {
  background: var(--bg-hover);
  color: var(--text-main);
}
.admin-tab.active {
  color: var(--brand);
  background: var(--brand-soft);
  border-color: var(--brand);
}
.admin-panel {
  display: none;
  animation: panelIn 0.18s var(--ease);
}
.admin-panel.active {
  display: block;
}
.admin-section {
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  margin-bottom: 16px;
  overflow: hidden;
  background: var(--bg-card);
  box-shadow: var(--shadow);
}
.admin-section summary {
  padding: 12px 16px;
  background: var(--bg-subtle);
  font-weight: 600;
  color: var(--text-main);
  cursor: pointer;
  list-style: none;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}
.admin-section summary::-webkit-details-marker {
  display: none;
}
.admin-section summary::after {
  content: "";
  width: 7px;
  height: 7px;
  border-right: 1.5px solid var(--text-muted);
  border-bottom: 1.5px solid var(--text-muted);
  transform: rotate(45deg);
  transition: transform var(--dur) var(--ease);
}
.admin-section[open] summary::after {
  transform: rotate(-135deg);
}
.admin-section[open] summary {
  border-bottom: 1px solid var(--border);
}
.section-content {
  padding: 16px;
}
/* Чат-бот (P20: без эмодзи — иконки в разметке) */
.bot-status-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}
.bot-stat {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  padding: 10px 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-btn);
  font-size: 13px;
}
.bot-stat-label {
  color: var(--text-muted);
  font-weight: 600;
  white-space: nowrap;
}
.bot-stat-value {
  font-weight: 600;
  color: var(--text-main);
  text-align: right;
  word-break: break-all;
}
/* Поля CRM (P16: моно-чип кода) */
.field-status-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}
.field-status-row:last-child {
  border-bottom: none;
}
.fs-name {
  color: var(--text-main);
  font-weight: 600;
}
/* ✅ FIX: #F8FAFC → var(--bg-subtle) — корректно темнеет в dark-теме */
.fs-name code {
  font-size: 11px;
  color: var(--text-muted);
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  margin-left: 6px;
}
.fs-badge {
  font-weight: 700;
  font-size: 13px;
  min-width: 20px;
  text-align: center;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.fs-badge.ok {
  color: var(--st-success-text);
}
.fs-badge.bad {
  color: var(--st-danger-text);
}
/* Связи списков (P17) */
.dep-block {
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 12px;
  margin-bottom: 12px;
  background: var(--bg-card);
}
.dep-title {
  font-weight: 700;
  color: var(--text-main);
  margin-bottom: 8px;
  font-size: 13px;
}
.dep-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dep-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  background: var(--bg-card);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  padding: 5px 10px;
  cursor: pointer;
  transition: all var(--dur) var(--ease);
}
.dep-chip:hover {
  background: var(--bg-hover);
}
.dep-chip.selected {
  background: var(--brand);
  border-color: var(--brand);
  color: #fff;
}
.dep-chip.selected::after {
  content: "✓";
  font-weight: 800;
}
/* Отсутствия (P18) */
.user-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  padding: 7px 0;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
}
.user-row:last-child {
  border-bottom: none;
}
.ur-name {
  font-weight: 600;
  color: var(--text-main);
}
.ur-dept {
  color: var(--text-muted);
  font-size: 11px;
  margin-left: auto;
}
/* Маппинг полей */
.map-item {
  margin-bottom: 12px;
}
.map-item label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 4px;
  color: var(--text-main);
}
.map-item label .ok {
  color: var(--st-success-text);
  font-weight: 700;
}
.map-item label .bad {
  color: var(--st-danger-text);
  font-weight: 700;
}
.map-item select {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-btn);
  font-size: 13px;
  font-weight: 500;
  background: var(--bg-card);
  color: var(--text-main);
}
.empty-note {
  color: var(--text-muted);
  font-style: italic;
  font-size: 13px;
}
/* Таблица настроек + «Цвета стадий» (§4) */
.settings-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  overflow: hidden;
}
.settings-table th {
  text-align: left;
  padding: 10px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border);
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.settings-table td {
  padding: 10px;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
  vertical-align: middle;
}
.settings-table tr:last-child td {
  border-bottom: none;
}
.settings-table select {
  width: 100%;
  padding: 7px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 500;
  background: var(--bg-card);
  color: var(--text-main);
}
.auto-head-info {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
  display: block;
}
.settings-table td.tc {
  text-align: center;
}
.settings-table td .dept-name {
  font-weight: 600;
  text-transform: none;
} /* P19 */
.settings-table td .dept-auto {
  font-size: 11px;
  color: var(--text-muted);
  margin-left: 6px;
}
.settings-table td .short-input {
  width: 100%;
  padding: 6px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 500;
  background: var(--bg-card);
  color: var(--text-main);
}
/* ✅ FIX: Логи — только вкладка настроек (.logs-container). Удалены мёртвые классы плавающей панели:
   .log-panel, .log-header, .log-header-actions, .log-clear-btn, .log-close-btn, .log-content, .btn-logs
   (decision 51: плавающая кнопка логов удалена, логи перенесены во вкладку настроек) */
.logs-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.logs-container {
  max-height: 320px;
  overflow-y: auto;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 12px;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 12px;
}
.log-line {
  border-bottom: 1px solid var(--border);
  padding-bottom: 4px;
}
.log-time {
  color: var(--text-muted);
  margin-right: 8px;
}
.log-success {
  color: var(--st-success-text);
}
.log-error {
  color: var(--st-danger-text);
}
.log-info {
  color: var(--st-info-text);
}

/* Motion */
/* ✅ FIX: удалён блок .tab-btn / .tab-btn::after / .tab-btn.active::after.
   Горизонтальный индикатор-полоска не нужен вертикальному рельсу-точкам.
   Именно этот ::after рисовал подчёркивание на боковых кнопках (проблема 2). */
/* transition для компонентов (переопределение базовых) */
.admin-tab {
  transition: all var(--dur-1) var(--ease-default);
}
```

## src/css/modals/view.css

**Размер:** 2563 байт · **Строк:** 126 · **SHA-256:** `fe7cb0226c55b6aa4e055af3fd9b7dca9742efec0ffa7866ae20061f77997660`

```css
/* Purchase details modal */
.view-meta-block {
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 16px;
  margin-bottom: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.view-dates-row {
  display: flex;
  gap: 24px;
}
.view-date-item {
  flex: 1;
}
.view-date-label {
  font-size: 11px;
  color: var(--text-muted);
  text-transform: uppercase;
  margin-bottom: 4px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.view-date-value {
  font-weight: 600;
  font-size: 14px;
  color: var(--text-main);
}
.view-meta-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  background: var(--bg-card);
  padding: 12px;
  border-radius: var(--radius-btn);
  border: 1px solid var(--border);
}
.view-meta-card {
  flex: 1;
  min-width: 140px;
}
.view-meta-card-label {
  font-size: 11px;
  color: var(--text-muted);
  text-transform: uppercase;
  font-weight: 600;
  margin-bottom: 4px;
  letter-spacing: 0.04em;
}
.view-meta-card-value {
  font-weight: 600;
  color: var(--text-main);
  font-size: 14px;
}
.view-content-block {
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  padding: 16px;
  background: var(--bg-card);
}
.view-short-desc-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 6px;
  font-weight: 600;
  text-transform: uppercase;
}
.view-short-desc-value {
  font-weight: 600;
  font-size: 15px;
  color: var(--text-main);
  margin-bottom: 16px;
}
.view-details-divider {
  border-top: 1px solid var(--border);
  margin: 16px 0;
  padding-top: 16px;
}
.view-details-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 8px;
  font-weight: 600;
  text-transform: uppercase;
}
.file-attachment {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--brand-soft);
  padding: 8px 14px;
  border-radius: var(--radius-btn);
  text-decoration: none;
  color: var(--brand);
  font-weight: 600;
  transition: all var(--dur) var(--ease);
}
.file-attachment:hover {
  background: var(--bg-hover);
  color: var(--brand-hover);
  text-decoration: none;
}
.file-attachment svg {
  width: 16px;
  height: 16px;
}
.comment-box-highlight {
  margin-top: 20px;
  background: var(--st-warning-bg);
  color: var(--st-warning-text);
  border-radius: var(--radius-btn);
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 600;
}
.modal-h3 {
  font-size: 14px;
  margin-top: 20px;
  font-weight: 700;
  color: var(--text-main);
}

/* ---------- «Выбрать из прошлых» ---------- */
```

## src/css/responsive/mobile.css

**Размер:** 3570 байт · **Строк:** 169 · **SHA-256:** `a9bd876a771132fc6f3f831f06032507d7dca41b5bd24913226c7bbeb7d1bce1`

```css
/* ---------- ≤1000px: A1 reflow таблицы (канон 988px, decision 53) ---------- */
@media (max-width: 1000px) {
  .data-table {
    min-width: 0;
  }
  .data-table .col-sec {
    display: none;
  }
  .data-table .td-secondary {
    display: block;
  }
  .notes-grid {
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  }
}
/* ---------- ≤767px: планшет/телефон — вертикальный интерфейс ---------- */
@media (max-width: 767px) {
  body {
    font-size: 16px;
  }
  /* ✅ FIX: .sidebar, .nav-tabs, .main-content, .topbar, .search-bar — удалены отсюда,
	   дублируются в layout.css. Мобильная навигация — только через .mobile-nav. */

  /* таблица → карточки (полный reflow) */
  .table-view {
    border: none;
    box-shadow: none;
    background: transparent;
    overflow: visible;
  }
  .data-table thead {
    display: none;
  }
  .data-table,
  .data-table tbody,
  .data-table tr,
  .data-table td {
    display: block;
    width: 100%;
  }
  .data-table tbody tr {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow);
    padding: 14px;
    margin-bottom: 12px;
  }
  .data-table td {
    border: none;
    padding: 3px 0;
  }
  .data-table .col-sec {
    display: block;
  }
  .data-table .td-secondary {
    display: block;
  }
  .actions-cell {
    text-align: left;
  }

  /* модалки: полноэкранные / bottom-sheet */
  .modal-overlay {
    padding: 0;
    align-items: flex-end;
  }
  .modal {
    max-width: none;
    max-height: 100%;
    height: 100%;
    border-radius: 0;
    border: none;
  }
  .modal.sheet {
    height: auto;
    max-height: 88%;
    border-radius: 16px 16px 0 0;
  }
  .modal-body {
    padding: 16px;
  }

  /* степпер → вертикальный */
  .create-stepper {
    padding: 12px 16px;
  }
  .cs-steps {
    flex-direction: column;
    gap: 10px;
  }
  .cs-steps::before {
    left: 14px;
    right: auto;
    top: 14px;
    bottom: 14px;
    width: 2px;
    height: auto;
  }
  .cs-fill {
    left: 14px;
    top: 14px;
    /* stylelint-disable-next-line declaration-no-important */
    width: 2px !important;
    height: 0;
  }
  .cs-step {
    flex-direction: row;
    align-items: center;
    gap: 10px;
  }

  /* формы одноколоночные */
  .form-block-pair {
    flex-direction: column;
  }
  .pos-main {
    grid-template-columns: 1fr 1fr;
  }
  .pg-name,
  .pg-purpose {
    grid-column: span 2;
  }
  .pg-price,
  .pg-qty {
    grid-column: span 1;
  }
  .pg-actions {
    grid-column: span 2;
    justify-content: flex-start;
  }
  .pos-grid {
    grid-template-columns: 1fr;
  }
  .pg-supplier,
  .pg-article,
  .pg-note {
    grid-column: auto;
  }
  .review-grid {
    grid-template-columns: 1fr;
  }
  .view-dates-row {
    flex-direction: column;
    gap: 12px;
  }
  .view-meta-cards {
    flex-direction: column;
  }

  /* ✅ FIX: touch targets, .fab-btn, .toast — удалены отсюда,
	   дублируются в buttons.css / toasts.css / badges.css. */
  .notes-grid {
    padding-bottom: 0;
  }
  .table-view {
    margin-bottom: 0;
  }
}
/* ---------- ≤480px: телефон ---------- */
@media (max-width: 480px) {
  .notes-grid {
    grid-template-columns: 1fr;
  }
  .modal-overlay {
    padding: 0;
  }
}
/* ✅ FIX: prefers-reduced-motion удалён — дублируется в animations.css */
```

## src/css/styles.css

**Размер:** 1226 байт · **Строк:** 47 · **SHA-256:** `d2bb13d4fa273ec76a808e1c34b5aed3f26ec9896f305f9f358d3c9193068050`

```css
/* ============================================================
   ТОЧКА ВХОДА — Альтернатива · Закупки v7
   ============================================================ */
/* Base */
@import "base/tokens.css";
@import "base/reset.css";
@import "base/typography.css";

/* Layout */
@import "layout/layout.css";

/* Components */
@import "components/buttons.css";
@import "components/badges.css";
@import "components/cards.css";
@import "components/table.css";
@import "components/loading.css";
@import "components/detail-table.css";
@import "components/calculation.css";

/* Forms */
@import "forms/shared.css";
@import "forms/create.css";

/* Modals */
@import "modals/base.css";
@import "modals/view.css";
@import "modals/past-items.css";
@import "modals/actions.css";
@import "modals/data-collection.css";
@import "modals/invoice-upload.css";
@import "modals/responsive.css";

/* Form add-ons */
@import "forms/ai-parser.css";
@import "forms/suggestions.css";

/* Administration */
@import "modals/settings.css";

/* Feedback and motion */
@import "components/toasts.css";
@import "base/utilities.css";
@import "animations/keyframes.css";

/* Responsive */
@import "responsive/mobile.css";
```

## src/index.html

**Размер:** 62092 байт · **Строк:** 1390 · **SHA-256:** `63436e41aa46bb2b080422c3441d95ab96d042165aa562ab63999232d3a8ba61`

```html
<!doctype html>
<html lang="ru" data-theme="light">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#003594" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0B1220" media="(prefers-color-scheme: dark)" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'self' https://api.bitrix24.com https://*.bitrix24.ru; script-src 'self' 'unsafe-inline' https://api.bitrix24.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' https://*.bitrix24.ru https://zakupki-proxy.artemgvardin1.workers.dev; font-src 'self' data:;"
    />
    <title>Закупки (Приложение)</title>
    <script src="https://api.bitrix24.com/api/v1/" defer></script>
    <link rel="stylesheet" href="src/css/styles.css" />
  </head>
  <body>
    <div class="app-layout">
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <span
            class="brand-logo"
            style="
              --logo-url: url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWcAAAFiCAYAAAAqdRk+AAAL7ElEQVR4nO3dy3bbuBIFUOau/P8v5w4SdWTHlvgAiHrsPelhkwDq4Nix5W0DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEju1+oHoJYfqx8AkvscymaKIX6ufgBISlNmKrc8HLMnlM0Vl2nOsI+mzK3c8PDa2VA2W1yiOcO/tGSWc7vDX6ND2XxxmuYMmjIBudnp7I5QNmOcojnTkaZMeG51OlkVyuaMwzRnOtCUSceNTlXRAtmscYjmTDXRQhlOcZtTRYZQNm/spjmTXYZQhsPc5GSVNZTNHLtozmQT5cfhsl4OJOEWJ4soofxw5XnMHW85JES2sp3umQ0fJ8o0DgkRRQ/lB+2ZaRwQIskSys+0Z6ZwQIggYyg/aM9M4XCwUuZQfqY9M5zDwQrRfvLiKu2Z4RwM7lQtlJ9pzwzlYDBblW9dvKM9M5RDwSxdQvmZ9swwDgWjdQzlB+2ZYRwIRukcys+0Z4ZwILhKKH+kPTOEw8AVK4I5w5nVnrnsf6sfAHb6sdUPLx9Dyn+EM2fdFSQZQznb8xKQcCaqjKE8gvbMtm3CmXNmBkiVUK7wDiwknImiSiiPoD0jnDlsdHBUDuWq78UN/IFXVhBa7/3arFNrmjNHjGrNnb5sF7CcIpwhrk6XGJ8IZ/YaHRSdgkd75jDhDLF1usR4IpzZY1ZAdAoe7ZlDhDPE1+kS4w/hzDuzg6FT8GjP7CacIYdOlxibcOa1uwKhU/Boz+winCGPTpdYe8KZ79wdBJ2CR3vmLeHMaIJnrk6XWGvCma+sCoBOweMS4yXhzEg/Pv2XOTpdYm0JZz5bPfir//93conxLeHMKJ+DRvDM1ekSa0k48yzKwEd5jju4xPiScGaE7wJG8MzV6RJrRzjzEG3Qoz3PTC4x/iGcuepdsAieuTpdYq0IZ7Yt7oBHfa4ZXGJ8IJy5Ym+gCJ65Ol1ibQhnog929OcbySXGf4QzZx0NEsEzV6dLrAXh3FuWgc7ynCO4xNi2TThzztkAETxzdbrEyhPOfWUb5GzPe4VLDOHMYVeDQ/DM1ekSK00495R1gLM+9xkuseaEM0eMCgzBM1enS6ws4dxP9sHN/vxHuMQaE87sNTooBM9cnS6xkoRzL1UGtsp77OESa0o4s8esgBA8c3W6xMoRzn1UG9Rq7/OKS6wh4cw7s4NB8MzV6RIrRTj3UHVAq77XV1xizQhnXrkrEATPXJ0usTKEc33VB7P6+z1ziTUinPnO3UEgeObqdImVIJxr6zKQXd5z21xibQhnvrIqAATPXJ0usfSEc13dBrHT+7rEGhDOfLZy8DsF7CrWOAnhXFPXAez03tpzccKZZ1pzD9Y6AeFcT/fB6/T+2nNhwpkHrbkXax6ccK7FwP3WaR2056KEM9umNXdl7QMTznUYtI86rYf2XJBwRmvuzR4EJZxrMGBf67Qu2nMxwrk3rZltsxchCef8DNZrndZHey5EOPelNfPMngQjnHMzUPt0WiftuQjh3FPW1ix45up0iYUnnPPqNkhXg7nTernEChDO/WRtzQ+CZ65Ol1howjmnbgM0KpA7rZtLLDnh3Ev21vwgeObqdImFJZzz6TY4o4O40/q5xBL7ufoBuE3W1twpTCP5tQn3pTTnXATVGJ3WUcAmJZx7yNqaWcveLSSc88g4KJGfOfKzjaY9J+R7zvWtGMxOwRfd1b3wvedFhHMOWcIuy3M+VA6ebHvBJ8K5truCRxDEMGsfKl9iYQnn+KIGX9TnOqpC8FTZC54I57pmBY4giOPOvahwiaUinGOLFISRnmW0bMFTeS/4QzjXNDJoBEEcq/Yi08VVhkWPa/WH0ncM5ajzIJQb0pzr8aH0dQjlxmxCTCtac6UgWP1VxxUrL8fV784TzbmWo8NVNQh+bPm+Aqi6F5wknOO5Y0gFwffu/smNSl+xMJBwrmPPsHUK5ejtWSjzknCOZeav366QNQhmtmd7wS7CuYbvBq97EERqz933goOEcxwjh1cQXDeqPdsLThHO+T2GsNP3k49Y0Z7tBZfZyBiifOl9VJbzc9fPPQtlhtGcOSNbEMxuz0KZ4Wzseplac+bzMqM9+34y02jOvFMlCEa2Z6HMdDZ7rcitueLZuNqehTK3selrRQzn6mci4pp/p/pe8IJva6wTLSQEQRz2AodgoWjhDKPIlQH+t/oBmhLMVOZ8DyCcAQISzvfTKujAOb9IOAMEJJzvpU3QifN+gXAGCEg430eLoCPn/iThDBCQcL6H9kBnzv8JwhkgIOE8n9YA5uAw4QwQkA8oqWFFK3F2YoreUJ2bnXxkaG5CmYfoocxBBi0noczDqrNw1180b8si5SKUeYhwFs4+gzO1g0XKIcIgEkOks6A9T2SB4vLHRHkWKZSfac+TWKB4hDLPoobyg/Y8icWJQyjzLHooP9OeJ7A46wllnmUK5QfteQILs45Q5lnGUH6mPQ9mYe4nlHmWPZQftOfBLMp9hDLPqoTyM+15IIsyX8Uh5LzK50F7HsiCzFN5CDmuy3nQngexION1GUL26XYetOdBLMY4PhWM1aLMs/Y8gMW4TiizWrQ51p4H8JdQIK8fW8wwi/hM6Qjna7RmVogayiOYqT+EM+SRKZSzPGdYwvk8Nzx3yRTKI5itTThDZNlDOfOzLyecz3GzM1P2UB6h/YwJZ4ijYihXe5/bCOfj2t/oDFcxlEdoPWvCGdbpEsod3nE44XxM65scFmg7c8IZ1ukUPNrzQT9XP0AiGT8vwAfQ3KdT0N7t19bwTGrO82ULZu7VaZ/aBewVwnkfA8Q71m2uTjO4bZtwnk1rZo9O++US20k4v2dw2Mv6zdVpFoXzRFozfM0ltoNwfq1T0BmYMc6uY6ezdkWbdRLOc2jN8Joy8IZw/l6noDMoY2nPc7VYJ+E8ntYM+ygFLwjnr3UKOgMyh/Y8V/l1Es5jac1wjHLwDeH8r05BZzDm0p7nKr1OwnkcrRnOURK+IJw/6hR0BuIe2vNcZddJOI+hNcM1ysInwvmvTkFnEO6lPc9Vcp2E83VaM4yhNDwRzr91CjoDsIb2PFe5dRLO12RrzYKZ6JzRP4RzwRuXsLTnuUqtk3A+T2uGOZzVTThnU6oZNKU9z1VmnbqHc5YW+mu7dug0EbJpf2a7h3N0V0OZmLTn9668a4l1+rn6ARaK3JpHHq72DYRUSgTrCJpzLJpyH9rzR6PPfvp16tqcI7XmmYdIaya69CE6i+a8jpZM5/Z8x/lPvU4dm/Pq1nzXgdGaiSh1YN5Jc76PpsxXurTnFec/dUHp1pxXtOYVQ5T6UFKK839SiZc44M5wXtVsuu1pFau/3TaaUL6oU3O+4/Cv/FKz1MEkLaE8SMmX+sbMcBbKjJC5PQvlwbo051mHXijTnVCepMVLbuPDWSgzS5b2LJQn69CcRx52/8hHd0L5Jh1eekQ4C2XuFLE9C+WbVW/OVw65b12AUF6m+iJk+y2q6vvBfqvbs1BerHJzzhLMDiSRCOUgKi9K9HCuvPaMUf03Ws3AC1Wbc+RgdiCJRCgHVXWRIoZz1bVmrkq/QGUGDqjYnCMFs8NINEI5iYqLFiGcK64r62T9WX1zcEG15rw6mB1GohHKSVVbRL/JR1Wri8ce5mCgSs1ZQ4A1zMEElRbVH06lumjt2SxMVKU533FoHUT4zSzcoMoizwznKmtEDT6Qq4kKzXnWYXUQ4TezsECFRR8ZzhXWg/r8+0oD2ZvzqEPqEMJf5iGA7JtwNZyzvz99zWjP5iGQzM35yuF0COEv8xBQ5k05Gs6Z3xW+4ivHwrI25yOH0gGEj8xEAlk3aU84Z303OEJRKSpjc353GB1A+MhMJJRx074K54zvAaN8V1jMRWLZmvPnQ+jwwb/MBbf7tcX7ZC6IwFwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBz/wfmKdrXbwIz5QAAAABJRU5ErkJggg==');
            "
            aria-hidden="true"
          ></span>
          <span class="brand-wordmark">АЛЬТЕРНАТИВА</span>
        </div>
        <nav class="nav-tabs" id="tabs-container" aria-label="Вкладки закупок">
          <button
            class="tab-btn active"
            data-tab="my_requests"
            onclick="switchTab('my_requests')"
            type="button"
          >
            <svg
              class="tab-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
            <span class="tab-label">Мои запросы</span>
          </button>
          <button class="tab-btn" data-tab="inbox" onclick="switchTab('inbox')" type="button">
            <svg
              class="tab-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
              <path
                d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
              />
            </svg>
            <span class="tab-label">Входящие (Действия)</span>
          </button>
          <button class="tab-btn" data-tab="all" onclick="switchTab('all')" type="button">
            <svg
              class="tab-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="8" y1="6" x2="21" y2="6" />
              <line x1="8" y1="12" x2="21" y2="12" />
              <line x1="8" y1="18" x2="21" y2="18" />
              <line x1="3" y1="6" x2="3.01" y2="6" />
              <line x1="3" y1="12" x2="3.01" y2="12" />
              <line x1="3" y1="18" x2="3.01" y2="18" />
            </svg>
            <span class="tab-label">Все закупки</span>
          </button>
        </nav>
      </aside>
      <div class="main-wrapper">
        <header class="topbar">
          <div class="topbar-left">
            <div class="search-bar">
              <svg
                class="search-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="21.65" />
              </svg>
              <input
                type="text"
                id="search-input"
                placeholder="Поиск..."
                oninput="onSearchChange(this.value)"
                aria-label="Поиск закупок"
              />
              <kbd class="search-kbd"></kbd>
            </div>
            <button
              class="btn btn-primary btn-sm btn-nowrap"
              onclick="openCreateModal()"
              id="btn-create-top"
              type="button"
            >
              <svg
                class="btn-icon-left"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Создать запрос
            </button>
          </div>
          <div class="topbar-right">
            <button
              class="btn-icon-ghost"
              onclick="toggleTheme()"
              id="btn-theme"
              title="Переключить тему"
              type="button"
              aria-label="Переключить тему"
            >
              <svg
                class="icon-sun"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
              <svg
                class="icon-moon hidden"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            </button>
            <button
              class="btn-icon-ghost"
              onclick="loadAllData()"
              title="Обновить"
              type="button"
              aria-label="Обновить данные"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
            </button>
            <div class="user-menu" id="user-menu">
              <button
                class="user-menu-trigger"
                id="user-menu-trigger"
                type="button"
                aria-haspopup="true"
                aria-expanded="false"
                onclick="toggleUserMenu(event)"
              >
                <span class="user-avatar" id="user-avatar" aria-hidden="true">А</span>
                <span class="user-display" id="user-display">Загрузка...</span>
                <svg
                  class="user-menu-chevron"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              <div class="user-menu-dropdown" id="user-menu-dropdown" role="menu" hidden>
                <div class="user-menu-header">
                  <span class="user-menu-name" id="user-menu-name">—</span>
                  <span class="user-menu-role" id="user-menu-role">Пользователь</span>
                </div>
                <div class="user-menu-divider"></div>
                <div class="admin-controls" id="admin-controls" style="display: none">
                  <div class="user-menu-item test-mode-wrapper" id="test-mode-container">
                    <input
                      type="checkbox"
                      id="test-mode-toggle"
                      onchange="toggleTestMode(this.checked)"
                    />
                    <label for="test-mode-toggle">Тестовый режим</label>
                  </div>
                  <div class="user-menu-section" id="scenario-container">
                    <label class="control-label" for="scenario-select">Сценарий</label>
                    <select
                      id="scenario-select"
                      class="control-select"
                      onchange="changeScenario(this.value)"
                    >
                      <option value="none">Обычный тест</option>
                      <option value="full">Полный проход</option>
                      <option value="upload">Тест загрузки счёта</option>
                      <option value="approval">Тест согласования</option>
                    </select>
                  </div>
                  <div class="user-menu-section" id="role-viewer-container">
                    <label class="control-label" for="role-viewer">Просмотр от роли</label>
                    <select
                      id="role-viewer"
                      class="control-select"
                      onchange="simulateRole(this.value)"
                    >
                      <option value="admin">Администратор</option>
                      <option value="econ">Экономист</option>
                      <option value="head">Руководитель</option>
                      <option value="manager">Менеджер</option>
                      <option value="employee">Сотрудник</option>
                    </select>
                  </div>
                  <div class="user-menu-divider"></div>
                  <button
                    class="user-menu-action"
                    id="btn-settings"
                    style="display: none"
                    onclick="
                      openAdminPanel();
                      closeUserMenu();
                    "
                    type="button"
                    role="menuitem"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="3" />
                      <path
                        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"
                      />
                    </svg>
                    Настройки
                  </button>
                </div>
              </div>
            </div>
          </div>
        </header>
        <main class="main-content">
          <div class="toolbar">
            <div class="toolbar-left">
              <div class="toolbar-group">
                <span class="toolbar-label">Сортировка:</span>
                <select id="sort-select" class="sort-select" onchange="changeSort(this.value)">
                  <option value="default">По умолчанию (Ручная)</option>
                  <option value="deadline_asc">По сроку (ближайшие)</option>
                  <option value="amount_desc">По сумме (большие)</option>
                  <option value="amount_asc">По сумме (меньшие)</option>
                  <option value="date_desc">По дате создания (новые)</option>
                </select>
              </div>
              <div class="view-toggle" role="group" aria-label="Переключатель вида">
                <button
                  class="view-btn active"
                  id="view-btn-grid"
                  onclick="switchView('grid')"
                  title="Карточки"
                  type="button"
                  aria-label="Вид карточками"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="3" width="7" height="7" />
                    <rect x="14" y="3" width="7" height="7" />
                    <rect x="14" y="14" width="7" height="7" />
                    <rect x="3" y="14" width="7" height="7" />
                  </svg>
                </button>
                <button
                  class="view-btn"
                  id="view-btn-table"
                  onclick="switchView('table')"
                  title="Таблица"
                  type="button"
                  aria-label="Вид таблицей"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="8" y1="6" x2="21" y2="6" />
                    <line x1="8" y1="12" x2="21" y2="12" />
                    <line x1="8" y1="18" x2="21" y2="18" />
                    <line x1="3" y1="6" x2="3.01" y2="6" />
                    <line x1="3" y1="12" x2="3.01" y2="12" />
                    <line x1="3" y1="18" x2="3.01" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <div id="app-container" class="notes-grid" role="list">
            <div class="loading loading-full">Загрузка данных...</div>
          </div>
        </main>
      </div>
    </div>
    <button
      class="fab-btn"
      onclick="openCreateModal()"
      title="Создать запрос"
      type="button"
      aria-label="Создать запрос"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    </button>
    <nav class="mobile-nav" id="mobile-nav" aria-label="Мобильная навигация">
      <button
        class="mobile-nav-btn active"
        data-tab="my_requests"
        onclick="switchTab('my_requests')"
        type="button"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
          <polyline points="10 9 9 9 8 9" />
        </svg>
        <span>Мои</span>
      </button>
      <button class="mobile-nav-btn" data-tab="inbox" onclick="switchTab('inbox')" type="button">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
          <path
            d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
          />
        </svg>
        <span>Входящие</span>
      </button>
      <button class="mobile-nav-btn" data-tab="all" onclick="switchTab('all')" type="button">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <line x1="3" y1="6" x2="3.01" y2="6" />
          <line x1="3" y1="12" x2="3.01" y2="12" />
          <line x1="3" y1="18" x2="3.01" y2="18" />
        </svg>
        <span>Все</span>
      </button>
    </nav>
    <div
      id="modal-view"
      class="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="view-title"
    >
      <div class="modal modal-xl" id="view-modal-content">
        <div class="modal-header">
          <h2 id="view-title">Детали закупки</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-view')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="modal-body" id="view-body"></div>
        <div class="modal-footer">
          <button class="btn" onclick="closeModal('modal-view')" type="button">Закрыть</button>
        </div>
      </div>
    </div>
    <div
      id="modal-create"
      class="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-modal-title"
    >
      <div class="modal" id="create-modal-content">
        <div class="modal-header">
          <div class="modal-header-title">
            <h2 id="create-modal-title">Создать запрос на закупку</h2>
            <span class="modal-header-sum hidden" id="create-header-sum">0.00 ₽</span>
          </div>
          <button
            class="btn-close"
            onclick="closeModal('modal-create')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="create-stepper">
          <div class="cs-steps">
            <div class="cs-fill" id="cs-fill"></div>
            <button type="button" class="cs-step active" data-step="1" onclick="tryGoCreateStep(1)">
              <span class="cs-num">1</span>
              <span class="cs-label">Основная информация</span>
            </button>
            <button type="button" class="cs-step" data-step="2" onclick="tryGoCreateStep(2)">
              <span class="cs-num">2</span>
              <span class="cs-label">Позиции закупки</span>
            </button>
            <button type="button" class="cs-step" data-step="3" onclick="tryGoCreateStep(3)">
              <span class="cs-num">3</span>
              <span class="cs-label">Итоги</span>
            </button>
          </div>
        </div>
        <form id="form-create" onsubmit="submitCreateRequest(event)">
          <div class="modal-body">
            <input type="hidden" id="edit-item-id" />
            <input type="hidden" id="create-amount-product" value="" />
            <div class="step-panel active" data-step="1">
              <div class="form-block">
                <div class="form-group">
                  <label for="create-dept">Ответственный отдел *</label>
                  <select id="create-dept" required></select>
                </div>
              </div>
              <div class="form-block form-block-pair">
                <div class="form-group">
                  <label for="create-section">Раздел направления расхода д/с *</label>
                  <select id="create-section" required onchange="updateDirectionsCreate()"></select>
                </div>
                <div class="form-group">
                  <label for="create-direction">Направление расхода д/с *</label>
                  <select id="create-direction" required></select>
                </div>
              </div>
              <div class="form-block">
                <div class="form-group">
                  <label for="create-deadline">Крайний срок закупки *</label>
                  <input type="date" id="create-deadline" required />
                </div>
              </div>
            </div>
            <div class="step-panel" data-step="2">
              <div class="form-group">
                <label for="create-short-desc">Краткое описание *</label>
                <input
                  type="text"
                  id="create-short-desc"
                  required
                  placeholder="Например: оборудование для лаборатории"
                />
              </div>
              <div class="flex-between">
                <h5 class="subsection-title">Позиции закупки</h5>
                <button type="button" class="btn btn-sm" onclick="openPastItemsModal()">
                  <svg
                    class="btn-icon-left"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 3v5h5" />
                    <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
                    <path d="M12 7v5l4 2" />
                  </svg>
                  Выбрать из прошлых
                </button>
              </div>
              <div id="purchase-items-container"></div>
              <button type="button" class="btn btn-sm mt-4" onclick="addDetailRow()">
                <svg
                  class="btn-icon-left"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Добавить позицию
              </button>
            </div>
            <div class="step-panel" data-step="3">
              <div id="create-review-container"></div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn" onclick="closeModal('modal-create')">Отмена</button>
            <button
              type="button"
              class="btn"
              id="btn-create-back"
              onclick="prevCreateStep()"
              style="display: none"
            >
              Назад
            </button>
            <button
              type="button"
              class="btn btn-primary"
              id="btn-create-next"
              onclick="nextCreateStep()"
            >
              Далее
            </button>
            <button
              type="submit"
              class="btn btn-primary"
              id="btn-save-create"
              style="display: none"
            >
              Сохранить
            </button>
          </div>
        </form>
      </div>
    </div>
    <div
      id="modal-past"
      class="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="past-modal-title"
    >
      <div class="modal modal-lg">
        <div class="modal-header">
          <h2 id="past-modal-title">Выбрать позиции из прошлых закупок</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-past')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="modal-body">
          <div class="past-toolbar">
            <div class="search-bar search-full">
              <svg
                class="search-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="21.65" />
              </svg>
              <input
                type="text"
                id="past-search"
                placeholder="Поиск по наименованию..."
                oninput="renderPastItems()"
              />
            </div>
          </div>
          <div class="past-list" id="past-list"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" onclick="closeModal('modal-past')">Отмена</button>
          <button
            type="button"
            class="btn btn-primary"
            id="btn-past-add"
            onclick="addSelectedPastItems()"
          >
            Добавить выбранные
          </button>
        </div>
      </div>
    </div>
    <div
      id="modal-data"
      class="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-modal-title"
    >
      <div class="modal modal-xl">
        <div class="modal-header">
          <h2 id="data-modal-title">Сбор данных и расчёт</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-data')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form id="form-data" onsubmit="submitData(event)">
          <div class="modal-body">
            <input type="hidden" id="data-id" />
            <div class="modal-summary">
              <div class="modal-summary-title" id="data-modal-title-inner">Закупка</div>
              <div class="modal-summary-desc" id="data-modal-desc">Описание</div>
            </div>
            <div class="calc-main-block">
              <h4 class="section-title">Основные данные расчёта</h4>
              <div class="form-row-calc">
                <div class="form-group form-col-no-margin">
                  <label for="data-amount-product">Сумма товаров (без доставки) *</label>
                  <input
                    type="number"
                    id="data-amount-product"
                    required
                    step="0.01"
                    placeholder="0.00"
                  />
                </div>
                <div class="form-group form-col-no-margin">
                  <label for="data-amount-delivery">Сумма доставки</label>
                  <input type="number" id="data-amount-delivery" step="0.01" placeholder="0.00" />
                </div>
              </div>
            </div>
            <details class="admin-section mb-0">
              <summary>Детализация закупки (нажмите, чтобы развернуть и редактировать)</summary>
              <div class="section-content">
                <div class="detail-table-wrapper">
                  <table class="detail-table" id="data-detail-table">
                    <thead>
                      <tr>
                        <th class="col-name">Наименование</th>
                        <th class="col-purpose">Цель использования</th>
                        <th class="col-price">Цена с НДС за 1 шт.</th>
                        <th class="col-qty">Количество</th>
                        <th class="col-total">Всего</th>
                        <th class="col-supplier">Поставщик</th>
                        <th class="col-actions">Действия</th>
                        <th class="col-empty"></th>
                      </tr>
                    </thead>
                    <tbody id="data-detail-tbody"></tbody>
                  </table>
                </div>
                <button type="button" class="btn btn-sm" onclick="addDataDetailRow()">
                  + Добавить строку
                </button>
              </div>
            </details>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn" onclick="closeModal('modal-data')">Отмена</button>
            <button type="submit" class="btn btn-primary">Отправить на согласование</button>
          </div>
        </form>
      </div>
    </div>
    <div id="modal-edit-amount" class="modal-overlay" role="dialog" aria-modal="true">
      <div class="modal modal-sm">
        <div class="modal-header">
          <h2>Изменить сумму</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-edit-amount')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form id="form-edit-amount" onsubmit="submitEditAmount(event)">
          <div class="modal-body">
            <input type="hidden" id="edit-amount-id" />
            <div class="form-group">
              <label for="edit-amount-value">Новая сумма товаров (без доставки) *</label>
              <input type="number" id="edit-amount-value" step="0.01" required />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn" onclick="closeModal('modal-edit-amount')">
              Отмена
            </button>
            <button type="submit" class="btn btn-primary">Сохранить</button>
          </div>
        </form>
      </div>
    </div>
    <div id="modal-upload" class="modal-overlay" role="dialog" aria-modal="true">
      <div class="modal">
        <div class="modal-header">
          <h2>Загрузка входящего счёта</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-upload')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form id="form-upload" onsubmit="submitUpload(event)">
          <div class="modal-body">
            <input type="hidden" id="upload-id" />
            <div class="form-group">
              <label>Копия счёта (файл) *</label>
              <div class="file-upload-wrapper">
                <input
                  type="file"
                  id="upload-file"
                  class="link-hidden"
                  onchange="updateFileName(this)"
                />
                <label for="upload-file" class="file-upload-label">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span id="file-name-display" class="file-name-display"
                    >Нажмите, чтобы выбрать файл</span
                  >
                </label>
              </div>
            </div>
            <div class="form-group">
              <label for="upload-deadline">Крайний срок оплаты *</label>
              <input type="date" id="upload-deadline" required />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn" onclick="closeModal('modal-upload')">Отмена</button>
            <button type="submit" class="btn btn-primary">Передать экономисту</button>
          </div>
        </form>
      </div>
    </div>
    <template id="action-modal-template">
      <div class="modal-overlay action-modal" role="dialog" aria-modal="true">
        <div class="modal modal-sm">
          <div class="modal-header">
            <h2 data-action-title></h2>
            <button class="btn-close" type="button" aria-label="Закрыть" data-action-close>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <form data-action-form onsubmit="submitAction(event)">
            <div class="modal-body">
              <input type="hidden" data-action-id />
              <input type="hidden" data-action-type />
              <div class="form-group" data-postpone-group hidden>
                <label data-postpone-label>Отложить до даты</label>
                <input type="date" data-postpone-date value="" />
                <div class="field-hint">
                  Если указана дата, закупка не будет передана дальше до её наступления.
                </div>
              </div>
              <div class="form-group">
                <label data-comment-label>Комментарий</label>
                <textarea data-action-comment rows="3"></textarea>
              </div>
            </div>
            <div class="modal-footer" data-action-footer></div>
          </form>
        </div>
      </div>
    </template>
    <div id="modal-delegate" class="modal-overlay" role="dialog" aria-modal="true">
      <div class="modal modal-md">
        <div class="modal-header">
          <h2 id="delegate-title">Делегировать закупку</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-delegate')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form id="form-delegate" onsubmit="submitDelegate(event)">
          <div class="modal-body">
            <input type="hidden" id="delegate-id" />
            <div class="form-group">
              <label>Текущий исполнитель</label>
              <input type="text" id="delegate-from" disabled class="field-disabled" />
            </div>
            <div class="form-group">
              <label>Отдел</label>
              <input type="text" id="delegate-dept" disabled class="field-disabled" />
            </div>
            <div class="form-group">
              <label for="delegate-to">Передать сотруднику *</label>
              <select id="delegate-to" required></select>
            </div>
            <div class="form-group">
              <label for="delegate-note">Причина / комментарий</label>
              <textarea
                id="delegate-note"
                rows="3"
                placeholder="Напр.: основной исполнитель в отпуске"
              ></textarea>
            </div>
            <div class="info-note info-note-warning">
              История делегирований сохраняется в карточке закупки.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn" onclick="closeModal('modal-delegate')">Отмена</button>
            <button type="submit" class="btn btn-primary" id="btn-delegate-save">
              Делегировать
            </button>
          </div>
        </form>
      </div>
    </div>
    <div id="modal-executor" class="modal-overlay" role="dialog" aria-modal="true">
      <div class="modal modal-md">
        <div class="modal-header">
          <h2 id="executor-title">Выбор исполнителя</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-executor')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form id="form-executor" onsubmit="submitExecutor(event)">
          <div class="modal-body">
            <input type="hidden" id="executor-id" />
            <input type="hidden" id="executor-task-id" />
            <div class="form-group">
              <label>Закупка</label>
              <input type="text" id="executor-desc" disabled class="field-disabled" />
            </div>
            <div class="form-group">
              <label for="executor-to">Назначить исполнителем *</label>
              <select id="executor-to" required></select>
            </div>
            <div class="info-note info-note-success">
              После утверждения задача будет автоматически закрыта, сотрудник станет менеджером
              закупки, и ему придёт уведомление о сборе данных.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn" onclick="closeModal('modal-executor')">Отмена</button>
            <button type="submit" class="btn btn-primary" id="btn-executor-save">Утвердить</button>
          </div>
        </form>
      </div>
    </div>
    <div
      id="modal-settings"
      class="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div class="modal modal-xl">
        <div class="modal-header">
          <h2 id="settings-title">Настройки приложения</h2>
          <button
            class="btn-close"
            onclick="closeModal('modal-settings')"
            type="button"
            aria-label="Закрыть"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="modal-body">
          <div class="admin-tabs" role="tablist">
            <button
              type="button"
              class="admin-tab active"
              data-tab="main"
              onclick="switchAdminTab('main')"
              role="tab"
            >
              Основные
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="roles"
              onclick="switchAdminTab('roles')"
              role="tab"
            >
              Роли отделов
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="crm"
              onclick="switchAdminTab('crm')"
              role="tab"
            >
              Поля CRM
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="deps"
              onclick="switchAdminTab('deps')"
              role="tab"
            >
              Связи списков
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="absence"
              onclick="switchAdminTab('absence')"
              role="tab"
            >
              Отсутствия
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="bot"
              onclick="switchAdminTab('bot')"
              role="tab"
            >
              Чат-бот
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="stages"
              onclick="switchAdminTab('stages')"
              role="tab"
            >
              Цвета стадий
            </button>
            <button
              type="button"
              class="admin-tab"
              data-tab="logs"
              onclick="switchAdminTab('logs')"
              role="tab"
            >
              Логи
            </button>
          </div>
          <div class="admin-panel active" data-panel="main" role="tabpanel">
            <div class="flex-row-wrap">
              <div class="form-group form-col">
                <label for="set-entityid">ID Смарт-процесса (Закупки)</label>
                <input type="number" id="set-entityid" value="1072" />
              </div>
              <div class="form-group form-col">
                <label for="set-categoryid">ID Воронки (Category ID)</label>
                <input type="number" id="set-categoryid" value="65" />
              </div>
            </div>
            <div class="flex-row-wrap">
              <div class="form-group form-col">
                <label for="set-systemuserid">ID Системного пользователя</label>
                <input type="number" id="set-systemuserid" value="175" />
                <div class="field-hint">От его имени отправляются уведомления.</div>
              </div>
              <div class="form-group form-col">
                <label for="set-clientid">Client ID приложения</label>
                <input type="text" id="set-clientid" placeholder="local.xxxxxxxxxx" />
                <div class="field-hint">Из карточки интеграции портала.</div>
              </div>
              <div class="form-group form-col">
                <label for="set-clientsecret">Client Secret (не обяз.)</label>
                <input type="text" id="set-clientsecret" placeholder="xxxxxxxxxx" />
              </div>
            </div>
            <div class="settings-divider">
              <div class="flex-row-wrap">
                <div class="form-group form-col">
                  <label for="set-deadline-red">Дней до дедлайна для КРАСНОГО</label>
                  <input type="number" id="set-deadline-red" value="3" min="0" />
                </div>
                <div class="form-group form-col">
                  <label for="set-deadline-yellow">Дней до дедлайна для ЖЁЛТОГО</label>
                  <input type="number" id="set-deadline-yellow" value="14" min="0" />
                </div>
              </div>
            </div>
          </div>
          <div class="admin-panel" data-panel="roles" role="tabpanel">
            <div class="table-view">
              <table class="settings-table" id="dept-roles-table">
                <thead>
                  <tr>
                    <th>Отдел</th>
                    <th>Краткое имя</th>
                    <th>Выводить</th>
                    <th>Руководитель</th>
                    <th>Менеджер по ум.</th>
                    <th class="text-center">Экономисты?</th>
                  </tr>
                </thead>
                <tbody></tbody>
              </table>
            </div>
            <button type="button" class="btn btn-sm" onclick="autoFillHeadsFromB24()">
              Заполнить руководителей из Б24
            </button>
          </div>
          <div class="admin-panel" data-panel="crm" role="tabpanel">
            <div class="flex-row-sm">
              <button type="button" class="btn btn-sm btn-primary" onclick="autoMapFields()">
                Автонастроить маппинг
              </button>
              <button type="button" class="btn btn-sm" onclick="createField('delegateHistory')">
                Создать поле «История делегирований»
              </button>
              <button type="button" class="btn btn-sm" onclick="createField('detailSupplier')">
                Создать поле «Поставщик»
              </button>
            </div>
            <p class="field-hint">Статус полей CRM:</p>
            <div id="fields-status-container"></div>
            <p class="field-hint" style="margin: 16px 0 8px">Сопоставление полей CRM:</p>
            <div id="mapping-container"></div>
          </div>
          <div class="admin-panel" data-panel="deps" role="tabpanel">
            <p class="field-hint" style="margin-bottom: 10px">
              Выберите направления для каждого раздела.
            </p>
            <div id="list-dependencies-container"></div>
          </div>
          <div class="admin-panel" data-panel="absence" role="tabpanel">
            <button
              type="button"
              class="btn btn-sm btn-primary"
              onclick="runManualAbsenceCheck()"
              id="btn-absence-check"
            >
              Проверить отсутствия сейчас
            </button>
            <p class="field-hint" style="margin: 10px 0" id="absence-meta"></p>
            <div id="unavailable-users-container" class="scroll-container"></div>
          </div>
          <div class="admin-panel" data-panel="bot" role="tabpanel">
            <p class="field-hint" style="margin-bottom: 8px">Статус чат-бота:</p>
            <div class="bot-status-box" id="bot-status-box"></div>
            <div class="flex-row-sm">
              <button type="button" class="btn btn-sm btn-primary" onclick="forceCreateBot()">
                Создать бота сейчас
              </button>
              <button type="button" class="btn btn-sm" onclick="testBotSend()">
                Тестовое сообщение себе
              </button>
              <button type="button" class="btn btn-sm btn-danger" onclick="resetBotChat()">
                Сбросить чат бота
              </button>
              <button
                type="button"
                class="btn btn-sm"
                onclick="window.open('https://dev.bitrix24.ru/rest_bot.php', '_blank')"
              >
                Открыть карточку ботов
              </button>
            </div>
            <div class="form-group">
              <label for="set-botid">ID чат-бота (если авто-поиск не сработал)</label>
              <input type="number" id="set-botid" placeholder="например 345" />
              <div class="field-hint">
                Число из URL карточки бота. Приоритет над авто-поиском. Переживает обновления
                архива.
              </div>
            </div>
            <div class="form-group">
              <label for="set-chatid">ID группового чата бота (не обяз.)</label>
              <input type="text" id="set-chatid" placeholder="пусто = создавать автоматически" />
              <div class="field-hint">
                Оставьте пустым, чтобы приложение само создало и запомнило рабочий чат.
              </div>
            </div>
            <div class="form-group">
              <label for="set-bothandler">URL обработчика событий бота (handler)</label>
              <input type="text" id="set-bothandler" placeholder="пусто = текущий URL приложения" />
              <div class="field-hint">Обязателен при eventMode=fetch.</div>
            </div>
            <div class="form-group">
              <label for="set-absence-field">Код доп. поля статуса отсутствия (не обяз.)</label>
              <input
                type="text"
                id="set-absence-field"
                placeholder="оставьте пустым для авто-детекта UF_ABSENCE"
              />
            </div>
            <div class="form-group">
              <label for="set-absence-values">Значения доп. поля, означающие отсутствие</label>
              <input
                type="text"
                id="set-absence-values"
                placeholder="отпуск,больничный,командировка"
              />
            </div>
          </div>
          <div class="admin-panel" data-panel="stages" role="tabpanel">
            <p class="field-hint" style="margin-bottom: 10px">
              Сопоставьте стадии воронки со статусными токенами. Изменения сохраняются только в
              настройках приложения, CRM не затрагивается.
            </p>
            <div id="stages-mapping-container"></div>
          </div>
          <div class="admin-panel" data-panel="logs" role="tabpanel">
            <div class="logs-toolbar">
              <button type="button" class="btn btn-sm btn-danger" onclick="clearLogPanel()">
                Очистить
              </button>
              <span class="field-hint" id="logs-count">0 записей</span>
            </div>
            <div class="logs-container" id="logs-container"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary" onclick="saveSettings()">Сохранить</button>
        </div>
      </div>
    </div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
    <script src="src/js/core/config.js" defer></script>
    <script src="src/js/core/state.js" defer></script>
    <script src="src/js/core/utils.js" defer></script>
    <script src="src/js/api/bot.js" defer></script>
    <script src="src/js/api/core.js" defer></script>
    <script src="src/js/api/notifications.js" defer></script>
    <script src="src/js/api/group-status.js" defer></script>
    <script src="src/js/api/absence.js" defer></script>
    <script src="src/js/api/delegate.js" defer></script>
    <script src="src/js/api/scenarios.js" defer></script>
    <script src="src/js/api/sync.js" defer></script>
    <script src="src/js/api/url-handler.js" defer></script>
    <script src="src/js/api/cache.js" defer></script>
    <script src="src/js/logic/roles.js" defer></script>
    <script src="src/js/ui/dragdrop.js" defer></script>
    <script src="src/js/ui/render.js" defer></script>
    <script src="src/js/ui/modals/core.js" defer></script>
    <script src="src/js/ui/modals/view.js" defer></script>
    <script src="src/js/ui/modals/action.js" defer></script>
    <script src="src/js/ui/modals/delegate.js" defer></script>
    <script src="src/js/ui/modals/executor.js" defer></script>
    <script src="src/js/ui/parsers/link-parser.js" defer></script>
    <script src="src/js/ui/parsers/ai-parser.js" defer></script>
    <script src="src/js/ui/forms/smart-parse.js" defer></script>
    <script src="src/js/ui/forms/suggestions.js" defer></script>
    <script src="src/js/ui/forms/positions.js" defer></script>
    <script src="src/js/ui/forms/wizard.js" defer></script>
    <script src="src/js/ui/forms/submit.js" defer></script>
    <script src="src/js/ui/modals/data.js" defer></script>
    <script src="src/js/ui/modals/upload.js" defer></script>
    <script src="src/js/ui/modals/edit-amount.js" defer></script>
    <script src="src/js/ui/modals/past.js" defer></script>
    <script src="src/js/logic/settings/core.js" defer></script>
    <script src="src/js/logic/settings/roles.js" defer></script>
    <script src="src/js/logic/settings/crm.js" defer></script>
    <script src="src/js/logic/settings/deps.js" defer></script>
    <script src="src/js/logic/settings/absence.js" defer></script>
    <script src="src/js/logic/settings/bot.js" defer></script>
    <script src="src/js/logic/actions.js" defer></script>
    <script src="src/js/core/init.js" defer></script>
  </body>
</html>
```

## src/js/api/absence.js

**Размер:** 4583 байт · **Строк:** 126 · **SHA-256:** `636cb858a64501fb12771bae8f908273de26aec49cc75aa60ecbc31633ac4ecd`

```js
// js/api/absence.js — Проверка отсутствий сотрудников

function isUserUnavailable(userId) {
  userId = String(userId);
  if (!settings.unavailableUsers) return false;
  if (settings.unavailableUsers.some((id) => String(id) === userId)) return true;
  const u = allUsers.find((x) => String(x.ID) === userId);
  if (u && String(u.ACTIVE) === 'N') return true;
  return false;
}

function refreshUnavailableUsers(done) {
  done = done || function () {};
  const today = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem('b24_absence_check_date') === today) {
    logAction('Отсутствия уже обновлены сегодня', 'info');
    return done();
  }
  runAbsenceCheck(done);
}

function refreshUnavailableUsersForce(done) {
  done = done || function () {};
  localStorage.removeItem('b24_absence_check_date');
  runAbsenceCheck(done);
}

function parseAbsenceRanges(ab) {
  const ranges = [];
  if (!ab) return ranges;
  if (Array.isArray(ab)) {
    for (let i = 0; i + 1 < ab.length; i += 2) {
      const f = new Date(ab[i]);
      const t = new Date(ab[i + 1]);
      if (!isNaN(f.getTime()) && !isNaN(t.getTime())) ranges.push([f, t]);
    }
  } else if (typeof ab === 'string' && ab.trim()) {
    const parts = ab
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const f = new Date(parts[i]);
      const t = new Date(parts[i + 1]);
      if (!isNaN(f.getTime()) && !isNaN(t.getTime())) ranges.push([f, t]);
    }
  } else if (ab && typeof ab === 'object') {
    Object.keys(ab).forEach((k) => {
      const pair = ab[k];
      if (Array.isArray(pair) && pair.length >= 2) {
        const f = new Date(pair[0]);
        const t = new Date(pair[1]);
        if (!isNaN(f.getTime()) && !isNaN(t.getTime())) ranges.push([f, t]);
      }
    });
  }
  return ranges;
}

function runAbsenceCheck(done) {
  done = done || function () {};
  const customField = (settings.absenceField || '').trim();
  const values = (settings.absenceValues || 'отпуск,больничный,командировка,не в офисе')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const select = ['ID', 'NAME', 'LAST_NAME', 'UF_ABSENCE', 'ACTIVE'];
  if (customField) select.push(customField);
  logAction(
    'Проверка отсутствий (UF_ABSENCE' + (customField ? ' + ' + customField : '') + ')...',
    'info',
  );
  BX24.callMethod('user.get', { active: true, SELECT: select }, function (res) {
    if (res.error()) {
      logAction('Ошибка проверки отсутствий: ' + getApiErrorMessage(res), 'error');
      if (done) done();
      return;
    }
    const list = res.data() || [];
    const absents = [];
    const withAbsenceRaw = [];
    const now = new Date();
    list.forEach((u) => {
      let absent = false;
      const ranges = parseAbsenceRanges(u.UF_ABSENCE);
      if (ranges.length) {
        withAbsenceRaw.push(String(u.ID));
        ranges.forEach(([f, t]) => {
          const tEnd = new Date(t.getTime() + 24 * 60 * 60 * 1000);
          if (now >= f && now <= tEnd) absent = true;
        });
      }
      if (!absent && customField) {
        let v = u[customField];
        if (Array.isArray(v)) v = v[0];
        const s = String(v || '').toLowerCase();
        if (s && values.some((val) => s.includes(val))) absent = true;
      }
      if (absent) absents.push(String(u.ID));
    });
    settings.unavailableUsers = absents;
    localStorage.setItem('b24_absence_check_date', new Date().toISOString().slice(0, 10));
    logAction(
      'Проверка выполнена: всего пользователей ' +
        list.length +
        ', с непустым UF_ABSENCE ' +
        withAbsenceRaw.length +
        ', сейчас отсутствуют ' +
        absents.length,
      'success',
    );
    if (withAbsenceRaw.length === 0)
      logAction(
        '⚠ Ни у кого нет UF_ABSENCE. Проверьте, что в профиле сотрудника реально заполнены даты отпуска/больничного (Поле «Отсутствие»).',
        'info',
      );
    saveSettingsToBoth();
    if (done) done();
  });
}

window.isUserUnavailable = isUserUnavailable;
window.refreshUnavailableUsers = refreshUnavailableUsers;
window.refreshUnavailableUsersForce = refreshUnavailableUsersForce;
window.parseAbsenceRanges = parseAbsenceRanges;
window.runAbsenceCheck = runAbsenceCheck;
```

## src/js/api/bot.js

**Размер:** 30297 байт · **Строк:** 953 · **SHA-256:** `1c8676365f36bfc9f0876a8d460104235c3bdda392f98c4c6042047b6c611065`

```js
// js/api/bot.js — Чат-бот уведомлений (imbot.v2)

const BOT_NAME = 'Закупки · Приложение';
const GROUP_CHAT_TITLE = 'Закупки · Уведомления';
const BOT_CODE = 'purchase_app_bot';
var lastBotStatus = { botId: '', chatId: '', result: '', ts: 0 };

const BOT_REQUEST_TIMEOUT_MS = 15000;
const BOT_RETRY_ON_429_MS = 5000;
const DEDUP_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней

function callIfFn(v) {
  if (typeof v === 'function') {
    try {
      return v();
    } catch (e) {
      return '';
    }
  }
  return v;
}

function describeError(res) {
  try {
    const e = res.error();
    if (!e) return 'Код ошибки: UNKNOWN';
    let code = 'UNKNOWN',
      desc = '';
    if (typeof e === 'string') {
      code = e;
    } else if (typeof e === 'object') {
      let src = e;
      if (typeof e.getError === 'function') {
        try {
          src = e.getError() || e;
        } catch (_) {}
      } else if (e.ex && typeof e.ex === 'object') {
        src = e.ex;
      }
      code = callIfFn(src.error) || callIfFn(src.code) || 'UNKNOWN';
      desc = callIfFn(src.error_description) || callIfFn(src.description) || '';
    }
    if (!desc) desc = callIfFn(res.error_description) || '';
    if (typeof desc === 'function') desc = callIfFn(desc) || '';
    return 'Код ошибки: ' + code + (desc ? ' | ' + desc : '');
  } catch (_) {
    return 'Код ошибки: UNKNOWN';
  }
}

function getBotHandlerUrl() {
  const saved = (settings.botHandler || '').trim();
  if (saved) return saved;
  return window.location.href.split('?')[0].split('#')[0];
}

function hashStr(s) {
  let h = 0;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  }
  return 'h' + (h >>> 0);
}

// ✅ FIX: дедупликация — TTL 30 дней, старые записи чистятся
function checkDedup(key) {
  if (!key) return false;
  const k = 'b24_dk_ok_' + key;
  const ts = parseInt(localStorage.getItem(k) || '0');
  if (Date.now() - ts < 10 * 60 * 1000) {
    logAction('Дубль успешного уведомления ' + key + ' пропущен', 'info');
    return true;
  }
  return false;
}

// ✅ FIX: TTL для markDedupSuccess + очистка старых записей
function markDedupSuccess(key) {
  if (!key) return;
  const k = 'b24_dk_ok_' + key;
  localStorage.setItem(k, String(Date.now()));
  // Очистка старых записей (>30 дней) — защита от QuotaExceededError
  try {
    const keys = Object.keys(localStorage).filter((kk) => kk.indexOf('b24_dk_ok_') === 0);
    const now = Date.now();
    for (const kk of keys) {
      const v = parseInt(localStorage.getItem(kk) || '0');
      if (v && now - v > DEDUP_TTL_MS) {
        localStorage.removeItem(kk);
      }
    }
  } catch (e) {}
}

function extractBotId(b) {
  if (!b) return null;
  const id =
    b.ID || b.id || (b.bot && (b.bot.ID || b.bot.id)) || b.botId || (b.bot && b.bot.BOT_ID);
  return id ? parseInt(id) : null;
}

function extractDialogId(d) {
  if (!d) return null;
  const chatData = d.chat || d;
  return chatData.dialogId || chatData.id || d.dialogId || d.CHAT_ID || d.id || null;
}

function normalizeDialogId(d) {
  const s = String(d || '');
  if (/^chat\d+$/i.test(s)) return 'chat' + s.replace(/^chat/i, '');
  if (/^\d+$/.test(s)) return 'chat' + s;
  return s;
}

/* ================= REST-ТРАНСПОРТ ДЛЯ imbot.v2 ================= */
function getRestDomain() {
  try {
    if (typeof BX24 !== 'undefined' && BX24.getDomain) {
      const d = BX24.getDomain();
      if (d && d.indexOf('cdn') === -1) return 'https://' + d;
    }
  } catch (e) {}
  try {
    if (window.__portalDomain) return window.__portalDomain;
  } catch (e) {}
  try {
    if (typeof getPortalDomain === 'function') {
      const d = getPortalDomain();
      if (d) return d;
    }
  } catch (e) {}
  return '';
}

function getRestAuth() {
  try {
    const a = BX24.getAuth();
    if (a && a.access_token) return a;
  } catch (e) {}
  return null;
}

// ✅ FIX: auth только в body (не в URL), AbortController + timeout, обработка 429
function restImbotCall(method, payload, cb, _retried) {
  const done = function (r) {
    if (cb) cb(r);
  };
  const domain = getRestDomain();
  const auth = getRestAuth();

  if (!domain) {
    done({ ok: false, error: 'NO_DOMAIN', error_description: 'Не определён адрес портала' });
    return;
  }
  if (!auth || !auth.access_token) {
    if (!_retried && typeof BX24 !== 'undefined' && BX24.refreshAuth) {
      _retried = true;
      try {
        BX24.refreshAuth(function () {
          restImbotCall(method, payload, cb, true);
        });
        return;
      } catch (e) {
        done({
          ok: false,
          error: 'NO_AUTH_FOUND',
          error_description: 'Нет доступа к токену портала',
        });
        return;
      }
    }
    done({
      ok: false,
      error: 'NO_AUTH_FOUND',
      error_description: 'Приложение открыто без авторизации портала',
    });
    return;
  }

  // ✅ FIX: auth передаётся ТОЛЬКО в body, не в URL
  const body = Object.assign({}, payload, { auth: auth.access_token });
  const url = domain + '/rest/' + encodeURIComponent(method) + '.json';

  // ✅ AbortController + timeout
  const controller = new AbortController();
  const timer = setTimeout(function () {
    controller.abort();
  }, BOT_REQUEST_TIMEOUT_MS);

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: controller.signal,
  })
    .then(function (r) {
      clearTimeout(timer);
      // ✅ Обработка 429 — один retry
      if (r.status === 429 && !_retried) {
        return new Promise(function (resolve) {
          setTimeout(function () {
            restImbotCall(method, payload, cb, true);
            resolve(null);
          }, BOT_RETRY_ON_429_MS);
        });
      }
      return r
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          return { status: r.status, data: data };
        });
    })
    .then(function (pack) {
      if (pack === null) return; // 429 retry уже запущен
      const data = pack.data || {};
      if (data && data.error) {
        const code = String(data.error);
        if (code === 'expired_token' && !_retried) {
          _retried = true;
          try {
            BX24.refreshAuth(function () {
              restImbotCall(method, payload, cb, true);
            });
            return;
          } catch (e) {}
        }
        done({
          ok: false,
          error: code,
          error_description: data.error_description || '',
          status: pack.status,
        });
        return;
      }
      done({
        ok: true,
        result: data && data.result !== undefined ? data.result : data,
        status: pack.status,
      });
    })
    .catch(function (err) {
      clearTimeout(timer);
      done({
        ok: false,
        error: err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK',
        error_description: String((err && err.message) || err),
      });
    });
}

function mkRes(r) {
  return {
    error: function () {
      return r.ok ? false : { error: r.error, error_description: r.error_description };
    },
    data: function () {
      return r.ok ? r.result : r.data || null;
    },
  };
}

function scopeHint(code) {
  if (code === 'insufficient_scope')
    return '❌ У токена приложения нет scope "imbot". Карточка интеграции → права → "Чат-боты 2.0", пересохранить, обновить страницу.';
  if (code === 'NO_AUTH_FOUND')
    return '❌ Портал не принял авторизацию imbot.v2. Проверьте scope "imbot" и перезагрузите приложение.';
  if (code === 'BOT_OWNERSHIP_ERROR')
    return '❌ Бот принадлежит другому приложению. Перерегистрирую бота текущим приложением...';
  return '';
}

/* ================= БОТ ================= */
let botInFlight = false;
let botQueue = [];

function drainBotQueue(id) {
  const q = botQueue.slice();
  botQueue = [];
  q.forEach(function (cb) {
    cb(id);
  });
}

function getOrCreateBotToken() {
  let t = localStorage.getItem('b24_bot_token');
  if (!t) {
    t = 'pab_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('b24_bot_token', t);
  }
  return t;
}

function ensureBotName(botId) {
  if (localStorage.getItem('b24_bot_named_' + botId) === '1') return;
  restImbotCall(
    'imbot.v2.Bot.update',
    {
      botId: botId,
      fields: { properties: { name: BOT_NAME, workPosition: 'Система уведомлений по закупкам' } },
    },
    function (r) {
      if (r.ok) {
        localStorage.setItem('b24_bot_named_' + botId, '1');
        logAction('Имя бота обновлено на «' + BOT_NAME + '»', 'success');
      } else {
        logAction('Bot.update (имя): ' + (r.error || '') + ' — не критично', 'info');
      }
    },
  );
}

function tryRenameChat(botId, dialogId, newTitle) {
  if (!botId || !dialogId) return;
  restImbotCall(
    'imbot.v2.Chat.update',
    {
      botId: botId,
      dialogId: normalizeDialogId(dialogId),
      fields: { title: newTitle },
    },
    function (r) {
      if (r.ok) logAction('Чат ' + dialogId + ' переименован в "' + newTitle + '"', 'success');
    },
  );
}

function registerBotNew(cb) {
  const handler = getBotHandlerUrl();
  logAction('Регистрация бота (v2, JSON-rest)... handler=' + handler, 'info');
  restImbotCall(
    'imbot.v2.Bot.register',
    {
      fields: {
        code: BOT_CODE,
        type: 'bot',
        eventMode: 'fetch',
        handler: handler,
        botToken: getOrCreateBotToken(),
        properties: { name: BOT_NAME, workPosition: 'Система уведомлений по закупкам' },
      },
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction('Ошибка регистрации (v2): ' + describeError(res), 'error');
        const hint = scopeHint(r.error);
        if (hint) logAction(hint, 'error');
        registerBotV1(cb);
        return;
      }
      const botId = extractBotId(res.data());
      if (!botId) {
        logAction('Не удалось извлечь ID из ответа: ' + JSON.stringify(res.data()), 'error');
        return cb(null);
      }
      localStorage.setItem('b24_bot_id', botId);
      settings.botId = String(botId);
      saveSettingsToBoth();
      logAction('Бот зарегистрирован (v2), ID: ' + botId, 'success');
      ensureBotName(botId);
      cb(botId);
    },
  );
}

function registerBotV1(cb) {
  logAction('Резервная регистрация (v1)...', 'info');
  BX24.callMethod(
    'imbot.register',
    {
      CODE: BOT_CODE,
      TYPE: 'bot',
      NAME: BOT_NAME,
      FIRST_NAME: 'Закупки',
      LAST_NAME: 'Приложение',
      EVENT_HANDLER: getBotHandlerUrl(),
    },
    (resV1) => {
      if (resV1.error()) {
        logAction('Ошибка регистрации (v1): ' + describeError(resV1), 'error');
        cb(null);
        return;
      }
      const botIdV1 = resV1.data().user_id;
      localStorage.setItem('b24_bot_id', botIdV1);
      settings.botId = String(botIdV1);
      saveSettingsToBoth();
      logAction('Бот зарегистрирован (v1), ID: ' + botIdV1, 'success');
      cb(botIdV1);
    },
  );
}

function findBotViaList(done) {
  restImbotCall('imbot.v2.Bot.list', { fields: {} }, function (r) {
    const res = mkRes(r);
    if (res.error()) {
      logAction('imbot.v2.Bot.list: ' + describeError(res), 'info');
      return done(null);
    }
    const d = res.data();
    const arr = (d && (d.result || d)) || [];
    const list = Array.isArray(arr) ? arr : [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const code = String(
        callIfFn(b.CODE) || callIfFn(b.code) || (b.properties && callIfFn(b.properties.code)) || '',
      );
      if (code === String(BOT_CODE)) {
        const id = extractBotId(b);
        if (id) return done(id);
      }
    }
    done(null);
  });
}

// ✅ FIX: botInFlight сбрасывается в finally — не зависает при исключении
function getBotId(cb) {
  const manual = (settings.botId || '').trim();
  if (manual) {
    const id = parseInt(manual);
    if (id) {
      localStorage.setItem('b24_bot_id', id);
      logAction('Использую ручной ID бота из настроек: ' + id, 'info');
      ensureBotName(id);
      return cb(id);
    }
  }
  const cachedBotId = localStorage.getItem('b24_bot_id');
  if (cachedBotId) {
    const id = parseInt(cachedBotId);
    ensureBotName(id);
    return cb(id);
  }
  if (botInFlight) {
    logAction('Бот уже создаётся — в очередь', 'info');
    botQueue.push(cb);
    return;
  }
  botInFlight = true;
  try {
    logAction('Поиск существующего бота (код: ' + BOT_CODE + ')...', 'info');
    findBotViaList(function (id) {
      try {
        if (id) {
          localStorage.setItem('b24_bot_id', id);
          settings.botId = String(id);
          saveSettingsToBoth();
          logAction('Найден бот через imbot.v2.Bot.list, ID: ' + id, 'success');
          ensureBotName(id);
          cb(id);
          drainBotQueue(id);
          return;
        }
        registerBotNew(function (newId) {
          cb(newId);
          drainBotQueue(newId);
        });
      } finally {
        botInFlight = false;
      }
    });
  } catch (e) {
    botInFlight = false;
    logAction('Ошибка getBotId: ' + e.message, 'error');
    cb(null);
  }
}

function forceCreateBot(cb) {
  cb = cb || function () {};
  logAction('Принудительная регистрация бота...', 'info');
  localStorage.removeItem('b24_bot_id');
  registerBotNew(function (botId) {
    if (botId) {
      lastBotStatus.botId = botId;
      logAction('Бот создан, ID: ' + botId, 'success');
      showToast('Бот создан, ID: ' + botId, 'success');
    } else showToast('Не удалось создать бота — см. логи', 'error');
    cb(botId);
  });
}

/* ================= ГРУППОВОЙ ЧАТ ================= */
let chatInFlight = false;
let chatQueue = [];

function drainChatQueue(id) {
  const q = chatQueue.slice();
  chatQueue = [];
  q.forEach(function (cb) {
    cb(id);
  });
}

function createGroupChat(botId, seedUserIds, cb) {
  const userIds = [
    ...new Set(
      (seedUserIds || [])
        .map(function (x) {
          return parseInt(x);
        })
        .filter(Boolean),
    ),
  ];
  logAction(
    'Создание группового чата «' + GROUP_CHAT_TITLE + '» (userIds=[' + userIds.join(',') + '])...',
    'info',
  );
  restImbotCall(
    'imbot.v2.Chat.add',
    {
      botId: botId,
      fields: { title: GROUP_CHAT_TITLE, userIds: userIds },
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction('Ошибка imbot.v2.Chat.add: ' + describeError(res), 'error');
        const hint = scopeHint(r.error);
        if (hint) logAction(hint, 'error');
        return cb(null);
      }
      const chatId = extractDialogId(res.data());
      if (!chatId) {
        logAction('Не удалось извлечь ID чата: ' + JSON.stringify(res.data()), 'error');
        return cb(null);
      }
      const cid = normalizeDialogId(chatId);
      localStorage.setItem('b24_group_chat_id', cid);
      settings.chatId = cid;
      saveSettingsToBoth();
      lastBotStatus.chatId = cid;
      logAction('Групповой чат создан, ID: ' + cid, 'success');
      tryRenameChat(botId, cid, GROUP_CHAT_TITLE);
      cb(cid);
    },
  );
}

// ✅ FIX: chatInFlight сбрасывается в finally
function getGroupChatId(botId, seedUserIds, cb) {
  if (settings.chatId) {
    const cid = normalizeDialogId(settings.chatId);
    tryRenameChat(botId, cid, GROUP_CHAT_TITLE);
    logAction('Использую групповой чат: ' + cid, 'info');
    return cb(cid);
  }
  const cached = localStorage.getItem('b24_group_chat_id');
  if (cached) {
    const cid = normalizeDialogId(cached);
    tryRenameChat(botId, cid, GROUP_CHAT_TITLE);
    logAction('Использую групповой чат из localStorage: ' + cid, 'info');
    settings.chatId = cid;
    return cb(cid);
  }
  if (chatInFlight) {
    logAction('Чат уже создаётся — в очередь', 'info');
    chatQueue.push(cb);
    return;
  }
  chatInFlight = true;
  try {
    createGroupChat(botId, seedUserIds, function (chatId) {
      cb(chatId);
      drainChatQueue(chatId);
    });
  } catch (e) {
    logAction('Ошибка getGroupChatId: ' + e.message, 'error');
    cb(null);
  } finally {
    chatInFlight = false;
  }
}

function addUsersToChat(botId, chatId, userIds, cb) {
  cb = cb || function () {};
  const ids = [
    ...new Set(
      (userIds || [])
        .map(function (x) {
          return parseInt(x);
        })
        .filter(Boolean),
    ),
  ];
  if (!chatId || !ids.length) return cb();
  restImbotCall(
    'imbot.v2.Chat.User.add',
    {
      botId: botId,
      dialogId: normalizeDialogId(chatId),
      userIds: ids,
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction(
          'Chat.User.add (' +
            ids.join(',') +
            ' → ' +
            chatId +
            '): ' +
            describeError(res) +
            ' (продолжаем)',
          'info',
        );
      } else {
        logAction('В чат ' + chatId + ' добавлены: ' + ids.join(','), 'success');
      }
      cb();
    },
  );
}

/* ================= ОТПРАВКА СООБЩЕНИЙ ================= */
function buildKeyboard(botId, links) {
  const btns = [];
  (links || []).forEach(function (l) {
    if (!l || !l.url) return;
    if (btns.length) btns.push({ TYPE: 'NEWLINE' });
    btns.push({ TEXT: l.text, LINK: l.url, BG_COLOR_TOKEN: 'primary' });
  });
  return btns.length ? { BOT_ID: parseInt(botId), BUTTONS: btns } : null;
}

function botSendOnce(botId, dialogId, title, message, links, withKeyboard, cb) {
  const fields = { message: '[B]' + title + '[/B]\n' + message };
  if (withKeyboard) {
    const kb = buildKeyboard(botId, links);
    if (kb) fields.keyboard = kb;
  }
  restImbotCall(
    'imbot.v2.Chat.Message.send',
    {
      botId: botId,
      dialogId: normalizeDialogId(dialogId),
      fields: fields,
    },
    function (r) {
      if (r.ok) {
        logAction(
          'Сообщение отправлено в ' + dialogId + (withKeyboard ? '' : ' (без кнопок)'),
          'success',
        );
        return cb({ ok: true });
      }
      const code = String(r.error || '');
      logAction('Ошибка отправки в ' + dialogId + ': ' + describeError(mkRes(r)), 'error');
      const hint = scopeHint(code);
      if (hint) logAction(hint, 'error');
      if (code === 'PARAM_KEYBOARD_ERROR' && withKeyboard) {
        logAction('Повторяю отправку без клавиатуры...', 'info');
        return botSendOnce(botId, dialogId, title, message, links, false, cb);
      }
      let reason = 'other';
      if (/CHAT_NOT_FOUND|ACCESS_DENIED|PARAM_DIALOG|NOT_FOUND/i.test(code)) reason = 'chat';
      else if (
        /NO_AUTH|insufficient_scope|BOT_OWNERSHIP|NETWORK|NO_DOMAIN|expired_token/i.test(code)
      )
        reason = 'auth';
      cb({ ok: false, reason: reason, code: code });
    },
  );
}

/* ================= ЛИЧНАЯ ВЕТКА ================= */
function ensurePersonalChat(botId, userId, cb) {
  const key = 'b24_bot_chat_' + userId;
  const cached = localStorage.getItem(key);
  if (cached) {
    const cid = normalizeDialogId(cached);
    tryRenameChat(
      botId,
      cid,
      BOT_NAME +
        ': ' +
        (typeof userNames !== 'undefined' && userNames[userId]
          ? userNames[userId]
          : 'ID ' + userId),
    );
    return cb(cid);
  }
  const name =
    typeof userNames !== 'undefined' && userNames[userId] ? userNames[userId] : 'ID ' + userId;
  logAction('Создание личного чата с ' + name + '...', 'info');
  restImbotCall(
    'imbot.v2.Chat.add',
    {
      botId: botId,
      fields: { title: BOT_NAME + ': ' + name, userIds: [parseInt(userId)] },
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction('Ошибка создания личного чата: ' + describeError(res), 'error');
        return cb(null);
      }
      const dId = extractDialogId(res.data());
      if (!dId) {
        logAction('Не удалось извлечь ID личного чата', 'error');
        return cb(null);
      }
      const cid = normalizeDialogId(dId);
      localStorage.setItem(key, cid);
      logAction('Личный чат создан: ' + cid, 'success');
      cb(cid);
    },
  );
}

function deliverPersonal(botId, userId, title, message, links, cb) {
  function attempt(recreated) {
    ensurePersonalChat(botId, userId, function (cid) {
      if (!cid) return cb(false);
      botSendOnce(botId, cid, title, message, links, true, function (r) {
        if (r.ok) {
          lastBotStatus.chatId = cid;
          return cb(true);
        }
        if (r.reason === 'chat' && !recreated) {
          logAction('⚠ Личный чат ' + cid + ' битый — пересоздаю...', 'error');
          localStorage.removeItem('b24_bot_chat_' + userId);
          return attempt(true);
        }
        cb(false);
      });
    });
  }
  attempt(false);
}

function resetAutoChat() {
  localStorage.removeItem('b24_group_chat_id');
  settings.chatId = '';
  saveSettingsToBoth();
}

/* ================= РЕЗЕРВНАЯ ДОСТАВКА (im.notify) ================= */
function notifyViaImFallback(userId, title, message, links, cb) {
  logAction('Резервная доставка через im.notify пользователю ' + userId + '...', 'info');
  let text = '[B]' + title + '[/B]\n' + message;
  const firstLink = (links || []).find(function (l) {
    return l && l.url;
  });
  if (firstLink) text += '\n[URL=' + firstLink.url + ']' + firstLink.text + '[/URL]';
  BX24.callMethod('im.notify', { USER_ID: parseInt(userId), MESSAGE: text }, function (res) {
    if (res.error()) {
      logAction(
        'im.notify тоже не прошёл: ' + describeError(res) + ' — проверьте scope "im"',
        'error',
      );
      lastBotStatus.result = 'send fail (fallback too)';
      lastBotStatus.ts = Date.now();
      if (cb) cb(false);
      return;
    }
    logAction('Уведомление доставлено через im.notify', 'success');
    lastBotStatus.result = 'ok via im.notify';
    lastBotStatus.ts = Date.now();
    if (cb) cb(true);
  });
}

/* ================= ЛИЧНОЕ УВЕДОМЛЕНИЕ ================= */
function notifyUserViaBot(userId, title, message, links, cb, dedupeBase) {
  const fullKey = dedupeBase ? dedupeBase + '_' + hashStr(message) : '';
  if (checkDedup(fullKey)) {
    if (cb) cb(true);
    return;
  }
  getBotId(function (botId) {
    if (!botId) {
      logAction('Не удалось получить ID бота — резервная доставка', 'error');
      lastBotStatus.result = 'no bot';
      lastBotStatus.ts = Date.now();
      notifyViaImFallback(userId, title, message, links, cb);
      return;
    }
    lastBotStatus.botId = botId;
    deliverPersonal(botId, userId, title, message, links, function (ok) {
      if (ok) {
        markDedupSuccess(fullKey);
        lastBotStatus.result = 'ok personal';
        lastBotStatus.ts = Date.now();
        if (cb) cb(true);
      } else {
        logAction('❌ Личная доставка ботом не удалась — im.notify', 'error');
        notifyViaImFallback(userId, title, message, links, function (fallbackOk) {
          if (fallbackOk) markDedupSuccess(fullKey);
          if (cb) cb(fallbackOk);
        });
      }
    });
  });
}

/* ================= ГРУППОВОЙ СТАТУС ================= */
function notifyGroupStatus(title, message, userIds, cb, dedupeBase) {
  const fullKey = dedupeBase ? dedupeBase + '_' + hashStr(message) : '';
  if (checkDedup(fullKey)) {
    if (cb) cb(true);
    return;
  }
  getBotId(function (botId) {
    if (!botId) {
      logAction('Групповой статус пропущен: нет бота', 'error');
      if (cb) cb(false);
      return;
    }
    const ids = [
      ...new Set(
        (userIds || [])
          .map(function (x) {
            return parseInt(x);
          })
          .filter(Boolean),
      ),
    ];
    function attempt(recreated) {
      getGroupChatId(botId, recreated ? ids : null, function (cid) {
        if (!cid) {
          if (cb) cb(false);
          return;
        }
        addUsersToChat(botId, cid, ids, function () {
          botSendOnce(botId, cid, title, message, [], true, function (r) {
            if (r.ok) {
              markDedupSuccess(fullKey);
              lastBotStatus.chatId = cid;
              lastBotStatus.result = 'ok group @ ' + cid;
              lastBotStatus.ts = Date.now();
              if (cb) cb(true);
              return;
            }
            if (r.code === 'CHAT_NOT_FOUND' && !recreated) {
              logAction('⚠ Групповой чат ' + cid + ' не найден — пересоздаю...', 'error');
              resetAutoChat();
              return attempt(true);
            }
            lastBotStatus.result = 'group fail (' + r.code + ')';
            lastBotStatus.ts = Date.now();
            if (cb) cb(false);
          });
        });
      });
    }
    attempt(false);
  });
}

function forceCreateGroupChat(cb) {
  cb = cb || function () {};
  const uid = typeof currentUser !== 'undefined' && currentUser ? parseInt(currentUser.ID) : null;
  logAction('Принудительная проверка/создание группового чата...', 'info');
  getBotId(function (botId) {
    if (!botId) {
      showToast('Нет бота — сначала создайте бота', 'error');
      return cb(false);
    }
    const existing = settings.chatId || localStorage.getItem('b24_group_chat_id');
    const proceed = function (cid) {
      addUsersToChat(botId, cid, uid ? [uid] : [], function () {
        botSendOnce(
          botId,
          cid,
          'Проверка группового чата',
          'Это тестовое статусное сообщение. Если вы видите его в чате «' +
            GROUP_CHAT_TITLE +
            '» — групповая доставка работает.',
          [],
          true,
          function (r) {
            if (r.ok) {
              lastBotStatus.chatId = cid;
              lastBotStatus.result = 'ok group @ ' + cid;
              lastBotStatus.ts = Date.now();
              showToast('Групповой чат работает: ' + cid, 'success');
              logAction('Групповой чат подтверждён: ' + cid, 'success');
            } else {
              showToast('Чат ' + cid + ', но отправка не прошла — см. логи', 'error');
            }
            cb(r.ok);
          },
        );
      });
    };
    if (existing) {
      const cid = normalizeDialogId(existing);
      addUsersToChat(botId, cid, uid ? [uid] : [], function () {
        botSendOnce(
          botId,
          cid,
          'Проверка группового чата',
          'Тестовое статусное сообщение.',
          [],
          true,
          function (r) {
            if (r.ok) {
              lastBotStatus.chatId = cid;
              lastBotStatus.result = 'ok group @ ' + cid;
              lastBotStatus.ts = Date.now();
              showToast('Групповой чат работает: ' + cid, 'success');
              return cb(true);
            }
            if (r.code === 'CHAT_NOT_FOUND') {
              logAction('⚠ Сохранённый чат ' + cid + ' не найден — пересоздаю...', 'error');
              resetAutoChat();
              createGroupChat(botId, uid ? [uid] : [], function (newId) {
                if (!newId) {
                  showToast('Не удалось пересоздать групповой чат — см. логи', 'error');
                  return cb(false);
                }
                proceed(newId);
              });
              return;
            }
            showToast('Отправка не прошла (' + r.code + ') — см. логи', 'error');
            cb(false);
          },
        );
      });
    } else {
      createGroupChat(botId, uid ? [uid] : [], function (newId) {
        if (!newId) {
          showToast('Не удалось создать групповой чат — см. логи', 'error');
          return cb(false);
        }
        proceed(newId);
      });
    }
  });
}

function clearBotCache() {
  Object.keys(localStorage)
    .filter(function (k) {
      return k.indexOf('b24_bot_chat_') === 0 || k.indexOf('b24_dk_') === 0;
    })
    .forEach(function (k) {
      localStorage.removeItem(k);
    });
  logAction('Кэш личных чатов и дедупа сброшен (ID бота и группового чата сохранены)', 'info');
}

window.notifyUserViaBot = notifyUserViaBot;
window.notifyGroupStatus = notifyGroupStatus;
window.clearBotCache = clearBotCache;
```

## src/js/api/cache.js

**Размер:** 2389 байт · **Строк:** 78 · **SHA-256:** `a5fb933a0ef118f5f61a29cf89d2680112c52d88fcb30ab3b97c0795a8ec1eab`

```js
// js/cache.js — Работа с localStorage кэшем

const CACHE_TTL_MS = 5 * 60 * 1000;

// Применение кэша для мгновенной отрисовки
function applyCache() {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) return;

    const data = JSON.parse(cached);
    if (!data || (data.timestamp && Date.now() - data.timestamp > CACHE_TTL_MS)) {
      return;
    }

    if (data.fieldDefs) fieldDefs = data.fieldDefs;
    if (data.spStages) spStages = data.spStages;
    if (data.spStagesSorted) spStagesSorted = data.spStagesSorted;
    if (data.departments) departments = data.departments;
    if (data.allUsers) allUsers = data.allUsers;
    if (data.userNames) userNames = data.userNames;
    if (data.userDepts) userDepts = data.userDepts;

    // Восстанавливаем actualFields
    actualFields = {};
    for (let key in settings.mapping) {
      const fieldCode = settings.mapping[key];
      const foundKey = Object.keys(fieldDefs).find(
        (k) => k.toLowerCase() === String(fieldCode).toLowerCase(),
      );
      actualFields[key] = foundKey || fieldCode;
    }
    for (let key in fieldDefs) {
      const title = String((fieldDefs[key] && fieldDefs[key].title) || '').toLowerCase();
      if (title.includes('ответственный отдел') || title.includes('отдел')) {
        actualFields.dept = key;
        break;
      }
    }
    if (!actualFields.combinedDir) {
      for (let key in fieldDefs) {
        const title = String((fieldDefs[key] && fieldDefs[key].title) || '').toLowerCase();
        if (title.includes('раздел+направление') || title.includes('раздел + направление')) {
          actualFields.combinedDir = key;
          break;
        }
      }
    }

    checkUserRoles();
    render();
  } catch (e) {
    console.warn('Ошибка чтения кэша', e);
  }
}

// Сохранение метаданных в кэш
function saveToCache() {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        fieldDefs,
        spStages,
        spStagesSorted,
        departments,
        allUsers,
        userNames,
        userDepts,
      }),
    );
  } catch (e) {
    console.warn('Ошибка сохранения кэша', e);
  }
}

// js/cache.js конец
```

## src/js/api/core.js

**Размер:** 6207 байт · **Строк:** 211 · **SHA-256:** `1a5cee800c207dc61fc52ad60126acd3fdf3b5e1fc132f9e44910e3ae287f6bc`

```js
// js/api/core.js — Глобальные переменные и утилиты BX24 API

let b24Ready = false;
var deleteInProgress = {};
var urlParamsProcessed = false;
var lastHandledItemId = '';

function getPortalDomain() {
  if (window.__portalDomain) return window.__portalDomain;
  try {
    if (typeof BX24 !== 'undefined' && typeof BX24.getDomain === 'function') {
      const d = BX24.getDomain();
      if (d && d.indexOf('cdn') === -1 && d.indexOf('bitrix24') !== -1) {
        window.__portalDomain = 'https://' + d;
        return window.__portalDomain;
      }
    }
  } catch (e) {}
  try {
    const m = window.location.search.match(/[?&]DOMAIN=([^&]+)/);
    if (m) {
      const dom = decodeURIComponent(m[1]);
      if (dom && dom.indexOf('cdn') === -1) {
        window.__portalDomain = 'https://' + dom;
        return window.__portalDomain;
      }
    }
  } catch (e) {}
  try {
    if (document.referrer) {
      const o = new URL(document.referrer).origin;
      if (o.indexOf('bitrix24') !== -1 && o.indexOf('cdn') === -1) {
        window.__portalDomain = o;
        return o;
      }
    }
  } catch (e) {}
  const origin = window.location.origin;
  if (origin && origin.indexOf('cdn') === -1) {
    window.__portalDomain = origin;
    return origin;
  }
  return '';
}

function buildAppLink(action, itemId, tab) {
  const domain = getPortalDomain();
  if (!domain || !itemId) return '';
  const clientId = (settings.clientId || '').trim();
  const tabSuffix = tab ? '&params[tab]=' + encodeURIComponent(tab) : '';
  if (clientId)
    return (
      domain +
      '/marketplace/view/' +
      encodeURIComponent(clientId) +
      '/?params[action]=' +
      encodeURIComponent(action) +
      '&params[id]=' +
      encodeURIComponent(itemId) +
      tabSuffix
    );
  return domain + '/crm/smartprocess/' + ENTITY_TYPE_ID + '/item/' + itemId + '/';
}

function formatCreatedDate(v) {
  if (!v) return '—';
  try {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toLocaleDateString('ru-RU');
  } catch (e) {}
  return '—';
}

function formatDeadline(v) {
  if (!v) return 'не указан';
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[3] + '.' + m[2] + '.' + m[1];
  try {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toLocaleDateString('ru-RU');
  } catch (e) {}
  return s;
}

function greetUser(userId) {
  const n = typeof userNames !== 'undefined' && userNames[userId] ? userNames[userId] : 'коллега';
  return '[USER=' + parseInt(userId) + ']' + n + '[/USER]';
}

function getDeptShort(item) {
  const deptId = String(
    Array.isArray(item[actualFields.dept])
      ? item[actualFields.dept][0]
      : item[actualFields.dept] || '',
  );
  const sn = settings.deptShortNames[deptId];
  if (sn) return sn;
  const d = departments.find((x) => String(x.ID) === deptId);
  return d ? d.NAME : '—';
}

function resolveCombinedDir(item) {
  let text = item[actualFields.combinedDir] || '';
  if (!text || text === '—') {
    const secName = getDisplayValue(item, actualFields.section, 'enum');
    const dirName = getDisplayValue(item, actualFields.direction, 'enum');
    const sec = secName && secName !== '—' ? secName : '';
    const dir = dirName && dirName !== '—' ? dirName : '';
    if (sec && dir) text = `${sec} / ${dir}`;
    else if (sec) text = sec;
    else text = '';
  }
  return text;
}

function getShortDesc(item) {
  try {
    return (
      (typeof cleanText === 'function'
        ? cleanText(item[actualFields.shortDesc])
        : item[actualFields.shortDesc] || '') ||
      item.title ||
      '—'
    );
  } catch (e) {
    return item.title || '—';
  }
}

function getCreatorInfo(item) {
  const creatorRaw = item[actualFields.creator];
  const creatorId = Array.isArray(creatorRaw) ? creatorRaw[0] : creatorRaw;
  const realId = creatorId || item.createdBy;
  return {
    id: realId,
    name: (realId && (userNames[realId] || realId)) || '—',
    dept: (realId && userDepts[realId]) || '—',
  };
}

function getMgrInfo(item) {
  const mgrId = Array.isArray(item[actualFields.manager])
    ? item[actualFields.manager][0]
    : item[actualFields.manager] || '';
  const name = mgrId ? userNames[mgrId] || mgrId : '—';
  const dept = mgrId ? userDepts[mgrId] || '—' : '—';
  return { id: mgrId, name, dept };
}

function buildTitle(kind, item) {
  return (
    kind +
    ' (Закупка отделом ' +
    getDeptShort(item) +
    ' №' +
    item.id +
    ' от ' +
    formatCreatedDate(item.createdTime) +
    ')'
  );
}

function resolveDeptHeadId(item, respectTestMode) {
  if (!item) return null;
  if (respectTestMode && isTestMode && currentUser) return parseInt(currentUser.ID);
  const headArr = Array.isArray(item[actualFields.deptHead])
    ? item[actualFields.deptHead]
    : item[actualFields.deptHead]
      ? [item[actualFields.deptHead]]
      : [];
  if (headArr.length > 0) {
    const id = parseInt(headArr[0]);
    if (id) return id;
  }
  const deptId = String(
    Array.isArray(item[actualFields.dept])
      ? item[actualFields.dept][0]
      : item[actualFields.dept] || '',
  );
  if (deptId && settings.deptHeads && settings.deptHeads[deptId]) {
    const id = parseInt(settings.deptHeads[deptId]);
    if (id) return id;
  }
  if (deptId) {
    const d = departments.find((x) => String(x.ID) === deptId);
    if (d && d.UF_HEAD) {
      const id = parseInt(d.UF_HEAD);
      if (id) return id;
    }
  }
  return null;
}

function sendBotNotification(userId, title, message, links, cb, dedupeBase) {
  notifyUserViaBot(userId, title, message, links, cb, dedupeBase);
}

window.getPortalDomain = getPortalDomain;
window.buildAppLink = buildAppLink;
window.formatCreatedDate = formatCreatedDate;
window.formatDeadline = formatDeadline;
window.greetUser = greetUser;
window.getDeptShort = getDeptShort;
window.resolveCombinedDir = resolveCombinedDir;
window.getShortDesc = getShortDesc;
window.getCreatorInfo = getCreatorInfo;
window.getMgrInfo = getMgrInfo;
window.buildTitle = buildTitle;
window.resolveDeptHeadId = resolveDeptHeadId;
window.sendBotNotification = sendBotNotification;
```

## src/js/api/delegate.js

**Размер:** 3932 байт · **Строк:** 99 · **SHA-256:** `845ea69c10e7899303ad6c639b569ec0ecf029d15d5b5fcc3a997c8d7d991ed3`

```js
// js/api/delegate.js — Делегирование закупки

function delegatePurchase(itemId, toUserId, note, cb) {
  itemId = parseInt(itemId);
  toUserId = parseInt(toUserId);
  if (!itemId || !toUserId) {
    logAction('delegatePurchase: invalid args', 'error');
    if (cb) cb(false);
    return;
  }
  const item = items.find((i) => i.id === itemId);
  if (!item) {
    logAction('delegatePurchase: закупка не найдена', 'error');
    if (cb) cb(false);
    return;
  }
  if (isUserUnavailable(toUserId)) {
    showToast('Получатель отмечен как недоступный', 'error');
    if (cb) cb(false);
    return;
  }
  const mgrVal = item[actualFields.manager];
  const fromId = Array.isArray(mgrVal) ? mgrVal[0] : mgrVal || '';
  const fromName = fromId ? userNames[fromId] || fromId : '—';
  const toName = userNames[toUserId] || toUserId;
  const stamp = new Date().toLocaleString('ru-RU');
  const actorName = currentUser ? currentUser.NAME + ' ' + (currentUser.LAST_NAME || '') : '—';
  const line =
    `[ДЕЛЕГ] ${stamp}: ${fromName} → ${toName} (делегировал: ${actorName})` +
    (note ? ` | ${note}` : '');
  const histField = actualFields.delegateHistory;
  let existing = histField && item[histField] ? String(item[histField]) : '';
  const newHist = existing ? existing + '\n' + line : line;
  const updFields = {};
  updFields[actualFields.manager] = [String(toUserId)];
  if (histField && fieldDefs[histField]) updFields[histField] = newHist;
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: itemId, fields: updFields },
    function (res) {
      if (res.error()) {
        showToast('Ошибка делегирования', 'error');
        if (cb) cb(false);
        return;
      }
      item[actualFields.manager] = [String(toUserId)];
      if (histField) item[histField] = newHist;
      delegateHistory[itemId] = newHist;
      try {
        localStorage.setItem('purchase_delegate_history_1088', JSON.stringify(delegateHistory));
      } catch (e) {}
      const taskSborId = item[actualFields.taskSbor];
      const afterTask = function () {
        try {
          const title = buildTitle('Закупка делегирована вам', item);
          const message =
            greetUser(toUserId) +
            '\n\n' +
            buildBody(item, { creator: true, sum: true, comment: true }) +
            '\n\nДелегировал: ' +
            (fromName || '—') +
            (note ? '\nПричина: ' + note : '');
          const links = [
            { text: '📝 Заполнить данные', url: buildAppLink('fill', item.id, 'inbox') },
          ].filter((l) => l.url);
          notifyUserViaBot(
            toUserId,
            title,
            message,
            links,
            function (ok) {
              if (!ok) sendBotNotification(toUserId, title, message, links);
            },
            'delegate_' + itemId + '_' + toUserId,
          );
          groupStatusNotify(item, 'assigned', 'group_assigned_' + itemId + '_' + toUserId);
        } catch (e) {
          logAction('Ошибка уведомления о делегировании: ' + e.message, 'error');
        }
        showToast('Закупка делегирована: ' + toName, 'success');
        loadAllData();
        if (cb) cb(true);
      };
      if (taskSborId && String(taskSborId).match(/^\d+$/)) {
        BX24.callMethod(
          'tasks.task.update',
          { taskId: parseInt(taskSborId), fieldsToSave: { RESPONSIBLE_ID: toUserId } },
          function (tr) {
            if (tr.error())
              logAction('Ошибка переназначения задачи сбора: ' + getApiErrorMessage(tr), 'error');
            afterTask();
          },
        );
      } else afterTask();
    },
  );
}

window.delegatePurchase = delegatePurchase;
```

## src/js/api/group-status.js

**Размер:** 3812 байт · **Строк:** 102 · **SHA-256:** `d4ff35272d1bf7a751c17e36324cb99d4eb1b1019f0262f96686546759a4d94a`

```js
// js/api/group-status.js — Групповые статусные уведомления

function buildGroupBody(item, opts) {
  opts = opts || {};
  const lines = [];
  if (opts.deadline) lines.push('[B]Срок:[/B] ' + formatDeadline(item[actualFields.deadlineZakup]));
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
};

function groupStatusNotify(item, kind, dedupeBase) {
  if (!item || !kind) return;
  const conf = GROUP_STATUS_KINDS[kind];
  if (!conf) return;
  try {
    const title = buildTitle(conf.title, item);
    const c = getCreatorInfo(item);
    const message = (c.id ? greetUser(c.id) + '\n\n' : '') + buildGroupBody(item, conf.body);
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
    notifyGroupStatus(title, message, userIds, null, dd);
  } catch (e) {
    logAction('Ошибка группового статуса "' + kind + '": ' + e.message, 'error');
  }
}

window.buildGroupBody = buildGroupBody;
window.GROUP_STATUS_KINDS = GROUP_STATUS_KINDS;
window.groupStatusNotify = groupStatusNotify;
```

## src/js/api/notifications.js

**Размер:** 8880 байт · **Строк:** 204 · **SHA-256:** `a2ce08bd6bb03d2bda468e1a52753c8ab69338ea951f6a4015d3516ceab86d05`

```js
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

function notifyApprovalNeeded(headId, item) {
  headId = parseInt(headId);
  if (!headId || !item) {
    logAction('notifyApprovalNeeded: headId не определён', 'error');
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
  notifyUserViaBot(headId, title, message, links, null, 'approval_' + item.id);
}

function notifyReworkNeeded(managerId, item, reworkComment) {
  managerId = parseInt(managerId);
  if (!managerId || !item) return;
  const title = buildTitle('Необходимо корректировать данные', item);
  const body = buildBody(item, {});
  const message =
    greetUser(managerId) +
    '\n' +
    body +
    (reworkComment ? '\n[B]Комментарий:[/B] ' + reworkComment : '');
  const links = [
    { text: '🔧 Исправить данные', url: buildAppLink('fill', item.id, 'inbox') },
  ].filter((l) => l.url);
  notifyUserViaBot(managerId, title, message, links, null, 'rework_' + item.id);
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

function notifyInvoiceEvent(item, kind) {
  if (!item) return;
  const mgrArr = Array.isArray(item[actualFields.manager])
    ? item[actualFields.manager]
    : item[actualFields.manager]
      ? [item[actualFields.manager]]
      : [];
  const mgrId = mgrArr.length ? parseInt(mgrArr[0]) : null;
  // Используем resolveDeptHeadId для получения руководителя отдела (fallback на createdBy)
  const headId = resolveDeptHeadId(item, true) || parseInt(item.createdBy) || null;
  const map = {
    approved: {
      kind: 'Счёт на оплату утверждён',
      to: [mgrId],
      links: [
        { text: '💳 Подтвердить оплату', url: buildAppLink('confirm_payment', item.id, 'inbox') },
        { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
      ],
      body: { sum: true, sumSplit: true, file: true },
    },
    paid: {
      kind: 'Счёт на оплату оплачен',
      to: [mgrId, headId],
      links: [
        {
          text: '📦 Подтвердить получение',
          url: buildAppLink('confirm_receipt', item.id, 'inbox'),
        },
        { text: '📋 Открыть закупку №' + item.id, url: buildAppLink('view', item.id, 'inbox') },
      ],
      body: { sum: true, sumSplit: true, file: true },
    },
    rejected: {
      kind: 'Счёт на оплату отклонён',
      to: [mgrId],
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

window.notifySelectExecutor = notifySelectExecutor;
window.notifyCollectData = notifyCollectData;
window.notifyApprovalNeeded = notifyApprovalNeeded;
window.notifyReworkNeeded = notifyReworkNeeded;
window.notifyAfterDecision = notifyAfterDecision;
window.notifyDataChangedOnApproval = notifyDataChangedOnApproval;
window.notifyInvoiceUploaded = notifyInvoiceUploaded;
window.notifyInvoiceEvent = notifyInvoiceEvent;
```

## src/js/api/scenarios.js

**Размер:** 1830 байт · **Строк:** 51 · **SHA-256:** `69c95b4ca3041cf629d78d1b7efd51584525b8c6a55e7653ee8d243fbf90b012`

```js
// js/api/scenarios.js — Тестовые сценарии

function changeScenario(val) {
  currentScenario = val;
  localStorage.setItem('purchase_scenario', val);
  showToast('Сценарий: ' + val);
}

function runScenarioAfterCreate(itemId) {
  if (!isTestMode || currentScenario === 'none') return;
  if (scenarioRunning[itemId]) return;
  scenarioRunning[itemId] = true;
  var item = items.find(function (i) {
    return i.id === itemId;
  });
  if (!item) return;
  var targetStageName =
    currentScenario === 'upload'
      ? 'загрузка'
      : currentScenario === 'approval'
        ? 'согласование'
        : 'сбор данных';
  var targetStageId = getStageIdByName(targetStageName);
  if (!targetStageId) {
    logAction('Стадия "' + targetStageName + '" не найдена', 'error');
    return;
  }
  var fields = { stageId: targetStageId };
  if (actualFields.manager && fieldDefs[actualFields.manager])
    fields[actualFields.manager] = [String(currentUser.ID)];
  if (actualFields.deptHead && fieldDefs[actualFields.deptHead])
    fields[actualFields.deptHead] = [String(currentUser.ID)];
  if (currentScenario === 'upload' || currentScenario === 'approval') {
    if (!item[actualFields.amountProduct] || parseFloat(item[actualFields.amountProduct]) === 0)
      fields[actualFields.amountProduct] = 10000;
  }
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: parseInt(itemId), fields: fields },
    function (res) {
      if (res.error()) logAction('Ошибка сценария: ' + getApiErrorMessage(res), 'error');
      else {
        showToast('Сценарий: ' + targetStageName);
        loadAllData();
      }
    },
  );
}

window.changeScenario = changeScenario;
window.runScenarioAfterCreate = runScenarioAfterCreate;
```

## src/js/api/sync.js

**Размер:** 11239 байт · **Строк:** 304 · **SHA-256:** `0ea6aa100d6275655b57f9bbc6d51cd4edb8201767481a5a80d3004bd20f7105`

```js
// js/api/sync.js — Синхронизация менеджеров, загрузка данных, удаление, автообновление

function deletePurchaseWithCleanup(id, done) {
  id = parseInt(id);
  if (!id) {
    if (done) done(false);
    return;
  }
  // ✅ FIX: ранний return теперь вызывает done(), чтобы вызывающий не вис
  if (deleteInProgress[id]) {
    if (done) done(false);
    return;
  }
  deleteInProgress[id] = true;
  const item = items.find(function (i) {
    return i.id === id;
  });
  if (!item) {
    deleteInProgress[id] = false;
    if (done) done(false);
    return;
  }
  logAction('[ОЧИСТКА] закупка ID ' + id, 'info');
  var tasksToDelete = [];
  [actualFields.taskVyborSotr, actualFields.taskSbor, actualFields.taskZagruz].forEach(
    function (f) {
      const v = item[f];
      if (v && /^\d+$/.test(String(v))) tasksToDelete.push(parseInt(String(v)));
    },
  );
  function finalizeDelete() {
    BX24.callMethod('crm.item.delete', { entityTypeId: ENTITY_TYPE_ID, id: id }, function (res) {
      deleteInProgress[id] = false;
      if (res.error()) {
        logAction('[ОЧИСТКА] ошибка: ' + getApiErrorMessage(res), 'error');
        if (done) done(false);
      } else {
        items = items.filter(function (i) {
          return i.id !== id;
        });
        render();
        if (done) done(true);
      }
    });
  }
  if (tasksToDelete.length === 0) {
    finalizeDelete();
    return;
  }
  var taskBatch = {};
  tasksToDelete.forEach(function (tid, idx) {
    taskBatch['t' + idx] = ['tasks.task.delete', { taskId: tid }];
  });
  BX24.callBatch(taskBatch, function (res) {
    tasksToDelete.forEach(function (tid, idx) {
      var r = res['t' + idx];
      if (r && r.error && r.error() && !/UNKNOWN/i.test(getApiErrorMessage(r)))
        logAction('[ОЧИСТКА] задача ' + tid + ': ' + getApiErrorMessage(r), 'error');
    });
    finalizeDelete();
  });
}

// ✅ FIX: добавлена пагинация (start/next) для загрузки >50 закупок
function loadAllData(start) {
  start = start || 0;
  if (!b24Ready) return;
  if (loadAllDataInProgress) {
    logAction('Загрузка уже идёт', 'info');
    return;
  }
  loadAllDataInProgress = true;
  if (start === 0) items = [];
  logAction('Загрузка списка закупок (start=' + start + ')...', 'info');
  if (items.length === 0 && start === 0)
    document.getElementById('app-container').innerHTML =
      '<div class="loading loading-full">Загрузка данных...</div>';
  BX24.callMethod(
    'crm.item.list',
    { entityTypeId: ENTITY_TYPE_ID, select: ['*', 'UF_*'], start: start },
    function (res) {
      if (res.error()) {
        loadAllDataInProgress = false;
        if (start === 0)
          document.getElementById('app-container').innerHTML =
            '<div class="error-box">Ошибка: ' + getApiErrorMessage(res) + '</div>';
        return;
      }
      const newItems = res.data().items || [];
      items = items.concat(newItems);
      const next = res.data().next;
      if (next > 0) {
        loadAllData(next);
      } else {
        loadAllDataInProgress = false;
        logAction('Данные загружены. Всего: ' + items.length, 'success');
        syncManagersFromTasks(function () {
          render();
          handleUrlParams();
        });
      }
    },
  );
}

// ✅ FIX: pending защищён try/catch + флаг finished, чтобы done() вызвался всегда
function syncManagersFromTasks(done) {
  done = done || function () {};
  var need = items.filter(function (i) {
    if (syncManagersInProgress[i.id]) return false;
    var mgr = i[actualFields.manager];
    var has = Array.isArray(mgr) ? mgr.length > 0 : !!mgr;
    var taskId = i[actualFields.taskVyborSotr];
    return !has && taskId && String(taskId).match(/^\d+$/);
  });
  if (need.length === 0) {
    done();
    return;
  }
  need.forEach(function (i) {
    syncManagersInProgress[i.id] = true;
  });
  var batch = {};
  need.forEach(function (i) {
    batch['t' + i.id] = ['tasks.task.get', { taskId: parseInt(i[actualFields.taskVyborSotr]) }];
  });

  var finished = false;
  var finishAll = function () {
    if (finished) return;
    finished = true;
    done();
  };

  try {
    BX24.callBatch(
      batch,
      function (res) {
        try {
          var found = [];
          need.forEach(function (i, idx) {
            try {
              var r = res['t' + i.id] || (Array.isArray(res) ? res[idx] : null);
              if (!r) {
                syncManagersInProgress[i.id] = false;
                return;
              }
              if (r.error && r.error()) {
                syncManagersInProgress[i.id] = false;
                return;
              }
              var task = (r.data() && r.data().task) || r.data() || {};
              var accomplices = task.accomplices || [];
              var isCompleted = String(task.status) === '5';
              if (accomplices.length > 0) found.push({ item: i, mgrId: String(accomplices[0]) });
              else if (isCompleted && task.responsibleId)
                found.push({ item: i, mgrId: String(task.responsibleId) });
              else syncManagersInProgress[i.id] = false;
            } catch (e) {
              syncManagersInProgress[i.id] = false;
            }
          });
          if (found.length === 0) {
            finishAll();
            return;
          }
          var pending = found.length;
          var finish = function (itemId) {
            syncManagersInProgress[itemId] = false;
            pending--;
            if (pending === 0) finishAll();
          };
          found.forEach(function (f) {
            try {
              if (isUserUnavailable(f.mgrId)) {
                logAction('Исполнитель недоступен: ' + (userNames[f.mgrId] || f.mgrId), 'error');
                const headId = resolveDeptHeadId(f.item, true);
                if (headId)
                  sendBotNotification(
                    headId,
                    'Исполнитель недоступен',
                    greetUser(headId) +
                      '\nИсполнитель ' +
                      (userNames[f.mgrId] || f.mgrId) +
                      ' недоступен. Делегируйте закупку №' +
                      f.item.id +
                      '.',
                    [
                      {
                        text: '📋 Открыть закупку №' + f.item.id,
                        url: buildAppLink('view', f.item.id, 'my_requests'),
                      },
                    ].filter((l) => l.url),
                    null,
                    'unavail_' + f.item.id,
                  );
                finish(f.item.id);
                return;
              }
              var sborStageId = getStageIdByName('сбор данных');
              var updFields = {};
              updFields[actualFields.manager] = [f.mgrId];
              if (sborStageId) updFields.stageId = sborStageId;
              BX24.callMethod(
                'crm.item.update',
                { entityTypeId: ENTITY_TYPE_ID, id: parseInt(f.item.id), fields: updFields },
                function (r2) {
                  if (r2.error()) {
                    finish(f.item.id);
                    return;
                  }
                  f.item[actualFields.manager] = [f.mgrId];
                  if (sborStageId) f.item.stageId = sborStageId;
                  groupStatusNotify(f.item, 'assigned');
                  if (!f.item[actualFields.taskSbor]) {
                    var shortDescText = getShortDesc(f.item);
                    var headId = resolveDeptHeadId(f.item, true);
                    var createdBy = parseInt(systemUserId) || 1;
                    var taskPayload = {
                      TITLE: '[🛒] Сбор данных и расчет по закупке',
                      RESPONSIBLE_ID: parseInt(f.mgrId),
                      CREATED_BY: createdBy,
                      DESCRIPTION: 'Необходимо собрать данные по закупке "' + shortDescText + '".',
                      STATUS: 2,
                      ADD_IN_REPORT: 'Y',
                    };
                    if (headId) taskPayload.OBSERVERS = [headId];
                    BX24.callMethod('tasks.task.add', { fields: taskPayload }, function (tr) {
                      if (!tr.error()) {
                        var newTaskId = tr.data().task.id;
                        logAction('Задача сбора создана (ID: ' + newTaskId + ')', 'success');
                        try {
                          notifyCollectData(parseInt(f.mgrId), f.item);
                        } catch (e) {
                          logAction('Ошибка уведомления: ' + e.message, 'error');
                        }
                        BX24.callMethod(
                          'crm.item.update',
                          {
                            entityTypeId: ENTITY_TYPE_ID,
                            id: parseInt(f.item.id),
                            fields: { [actualFields.taskSbor]: String(newTaskId) },
                          },
                          function () {
                            f.item[actualFields.taskSbor] = String(newTaskId);
                            finish(f.item.id);
                          },
                        );
                      } else {
                        logAction(
                          'Ошибка создания задачи сбора: ' + getApiErrorMessage(tr),
                          'error',
                        );
                        finish(f.item.id);
                      }
                    });
                  } else finish(f.item.id);
                },
              );
            } catch (e) {
              finish(f.item.id);
            }
          });
        } catch (e) {
          finishAll();
        }
      },
      function () {
        // Callback на случай ошибки самого callBatch
        need.forEach(function (i) {
          syncManagersInProgress[i.id] = false;
        });
        finishAll();
      },
    );
  } catch (e) {
    need.forEach(function (i) {
      syncManagersInProgress[i.id] = false;
    });
    finishAll();
  }
}

(function setupAutoRefreshOnFocus() {
  var lastSyncTime = 0;
  var MIN_INTERVAL = 15000;
  var tryReload = function () {
    if (!b24Ready) return;
    var now = Date.now();
    if (now - lastSyncTime < MIN_INTERVAL) return;
    lastSyncTime = now;
    logAction('Возврат во вкладку — автообновление', 'info');
    loadAllData();
    handleUrlParams();
  };
  window.addEventListener('focus', tryReload);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') tryReload();
  });
})();

window.deletePurchaseWithCleanup = deletePurchaseWithCleanup;
window.loadAllData = loadAllData;
window.syncManagersFromTasks = syncManagersFromTasks;
```

## src/js/api/url-handler.js

**Размер:** 4004 байт · **Строк:** 114 · **SHA-256:** `89509543b5a496a8bbc708d677bef619b99250f26a1deb46bb6b07f77071451b`

```js
// js/api/url-handler.js — Обработка URL-параметров при открытии приложения

var lastHandledAction = '';
var urlCheckInterval = null;

function clearUrlCheckInterval() {
  if (urlCheckInterval) {
    clearInterval(urlCheckInterval);
    urlCheckInterval = null;
  }
}

// ✅ FIX: очистка setInterval при уходе со страницы
window.addEventListener('beforeunload', clearUrlCheckInterval);

function handleUrlParams() {
  var params = getIncomingParams();
  var itemId = params.itemId;
  var action = params.action;
  var tab = params.tab;
  if (!itemId) return;

  // ✅ FIX: поддержка повторного вызова с другим action (раньше игнорировался, если itemId совпадал)
  var isSameItem = String(itemId) === String(lastHandledItemId);
  var isSameAction = String(action) === String(lastHandledAction);

  if (isSameItem && isSameAction && urlParamsProcessed) return;

  lastHandledItemId = itemId;
  lastHandledAction = action;
  urlParamsProcessed = true;

  // ✅ FIX: очистка предыдущего интервала, если он ещё висит
  clearUrlCheckInterval();

  var attempts = 0;
  var maxAttempts = 20;
  urlCheckInterval = setInterval(function () {
    attempts++;
    var readyOrDone =
      items.length > 0 || (!loadAllDataInProgress && attempts >= 4) || attempts >= maxAttempts;
    if (!readyOrDone) return;
    clearUrlCheckInterval();

    var id = parseInt(itemId, 10);
    var found = items.some(function (i) {
      return parseInt(i.id, 10) === id;
    });
    if (found) {
      if (tab) {
        try {
          if (typeof switchTab === 'function') switchTab(tab);
        } catch (e) {}
      }
      if (action === 'fill') openDataModal(id);
      else if (action === 'upload') openUploadModal(id);
      else if (action === 'approve') openActionModal(id, 'approve_terms');
      else if (action === 'reject') openActionModal(id, 'reject_terms');
      else if (action === 'rework') openActionModal(id, 'send_to_rework');
      else if (action === 'select_executor') openExecutorModal(id);
      else if (action === 'approve_invoice') openActionModal(id, 'approve_invoice');
      else if (action === 'reject_invoice') openActionModal(id, 'reject_invoice');
      else if (action === 'confirm_payment') openActionModal(id, 'confirm_payment');
      else if (action === 'confirm_receipt') openActionModal(id, 'confirm_receipt');
      else openViewModal(id);
      try {
        window.history.replaceState(
          {},
          '',
          window.location.protocol + '//' + window.location.host + window.location.pathname,
        );
      } catch (e) {}
    } else if (items.length === 0 && loadAllDataInProgress) {
      showToast('Не удалось загрузить данные', 'error');
    } else {
      showToast('Закупка #' + id + ' не найдена', 'info');
    }
  }, 500);
}

function getIncomingParams() {
  try {
    if (
      typeof BX24 !== 'undefined' &&
      BX24.placement &&
      typeof BX24.placement.info === 'function'
    ) {
      const info = BX24.placement.info();
      const o = (info && info.options) || {};
      if (o.id) return { action: o.action || 'view', itemId: o.id, tab: o.tab || '' };
    }
  } catch (e) {}
  try {
    const up = new URLSearchParams(window.location.search);
    if (up.get('id'))
      return { action: up.get('action') || 'view', itemId: up.get('id'), tab: up.get('tab') || '' };
  } catch (e) {}
  try {
    const h = (window.location.hash || '').replace(/^#/, '');
    if (h) {
      const hp = new URLSearchParams(h);
      if (hp.get('id'))
        return {
          action: hp.get('action') || 'view',
          itemId: hp.get('id'),
          tab: hp.get('tab') || '',
        };
    }
  } catch (e) {}
  return { action: '', itemId: '', tab: '' };
}

window.handleUrlParams = handleUrlParams;
window.getIncomingParams = getIncomingParams;
```

## src/js/core/config.js

**Размер:** 1814 байт · **Строк:** 64 · **SHA-256:** `f19f7508c16a72b882a9cdf0ac4e0a82198d2eb54fda4a76ca339bf65e3255c6`

```js
// js/core/config.js — Константы, ID сущностей, маппинги полей

let APP_BUILD_ID = 'AUTO';

let ENTITY_TYPE_ID = 1072;
let currentCategoryId = 65;
let systemUserId = 175;

let appBaseUrl = window.location.href.split('?')[0];

const DEFAULT_MAPPING = {
  amountProduct: 'ufCrm17_1793003295949',
  amountDelivery: 'ufCrm17_1794583137',
  section: 'ufCrm17_1793345894',
  direction: 'ufCrm17_1793345945',
  combinedDir: 'ufCrm17_1793365487',
  deadlineZakup: 'ufCrm17_1794310032566',
  deadlinePay: 'ufCrm17_1793018096910',
  fileInvoice: 'ufCrm17_1793018051305',
  creator: 'ufCrm17_1793859756',
  comment: 'ufCrm17_COMM',
  shortDesc: 'ufCrm17_1793017330493',
  detailName: 'ufCrm17_1792761243',
  detailPurpose: 'ufCrm17_1792761268',
  detailPrice: 'UF_CRM_17_PRICE_ED',
  detailQty: 'ufCrm17_1792998488',
  detailLink: 'ufCrm17_1792761300',
  detailSupplier: 'UF_CRM_17_POSTAVSHIK',
  postponeDate: 'ufCrm17_1794583117',
  manager: 'ufCrm17_OTDEL_ISPOL_SOTR',
  deptHead: 'ufCrm17_OTDEL_ISPOL_RUK',
  approver: 'ufCrm17_1793003413',
  taskVyborSotr: 'ufCrm17_TECH_ZAD_VYBSOTR',
  taskSbor: 'ufCrm17_TECH_ZAD_SBOR',
  taskZagruz: 'ufCrm17_TECH_ZAD_ZAGRUZ',
  delegateHistory: 'ufCrm17_TECH_DELEG',
};

const CACHE_KEY = 'purchase_app_meta_cache_1088';

let settings = {
  categoryId: 65,
  entityTypeId: 1072,
  systemUserId: 175,
  clientId: '',
  clientSecret: '',
  chatId: '',
  botId: '',
  botHandler: '',
  absenceField: '',
  absenceValues: 'отпуск,больничный,командировка',
  deptHeads: {},
  deptManagers: {},
  deptShortNames: {},
  visibleDepts: [],
  econDepts: [],
  listDependencies: {},
  mapping: { ...DEFAULT_MAPPING },
  deadlineRedDays: 3,
  deadlineYellowDays: 7,
  unavailableUsers: [],
  lastBuildId: '',
  lastHandlerUrl: '',
};
```

## src/js/core/init.js

**Размер:** 24309 байт · **Строк:** 641 · **SHA-256:** `bc8ede41a8a530dd9df7490e36af7923717b41e27fa8a10adc5329b4cfe6b2cd`

```js
// js/core/init.js — Инициализация приложения

window.addEventListener('error', function (ev) {
  try {
    if (typeof logAction === 'function') {
      logAction(
        'JS ERROR: ' +
          (ev.message || 'unknown') +
          ' @ ' +
          (ev.filename || '') +
          ':' +
          (ev.lineno || ''),
        'error',
      );
    }
  } catch (e) {}
});

window.addEventListener('unhandledrejection', function (ev) {
  try {
    if (typeof logAction === 'function') {
      const reasonMsg = ev.reason && ev.reason.message ? ev.reason.message : ev.reason;
      logAction('UNHANDLED REJECTION: ' + reasonMsg, 'error');
    }
  } catch (e) {}
});

function setLoadingStep(step, total) {
  const container = document.getElementById('app-container');
  if (!container) return;
  const safeTotal = total > 0 ? total : 1;
  const pct = Math.max(0, Math.min(100, Math.round((step / safeTotal) * 100)));
  container.innerHTML = `<div class="loading loading-full"><div style="margin-bottom:12px;">Загрузка данных... ${pct}%</div><div class="progress-bar"><div class="progress-bar-fill" style="width:${pct}%;"></div></div></div>`;
}

function showNoAuthError() {
  const container = document.getElementById('app-container');
  if (!container) return;
  container.innerHTML = `
		<div class="error-box error-center">
			<h3 class="mt-0">Приложение открыто вне контекста Битрикс24</h3>
			<p style="line-height:1.6; margin-bottom: 16px;">
				Вы перешли по прямой ссылке на файл приложения (домен <code>cdn-*.bitrix24.ru</code>).
				В этом режиме нет авторизации портала и доступа к CRM.
			</p>
			<ol style="text-align:left; line-height:1.6; margin: 0 auto 20px; max-width: 400px; padding-left: 20px;">
				<li>Откройте ваш портал Битрикс24.</li>
				<li>Перейдите в раздел <b>CRM</b> или <b>Приложения</b>.</li>
				<li>Запустите приложение <b>«Закупки»</b> из списка установленных.</li>
			</ol>
			<button class="btn btn-primary mt-8" onclick="tryRedirectToPortal()">Перейти в Битрикс24</button>
		</div>`;
  logAction('BX24.init не выполнился — приложение открыто без авторизации портала', 'error');
}

function tryRedirectToPortal() {
  const domain = typeof getPortalDomain === 'function' ? getPortalDomain() : '';
  if (domain && /^https?:\/\//i.test(domain)) {
    window.location.href = domain + '/crm/smartprocess/' + parseInt(ENTITY_TYPE_ID, 10) + '/';
  } else {
    showToast('Не удалось определить адрес портала.', 'error');
  }
}

// ✅ FIX: убран fallback на settings.clientId — защита от подмены/устаревшего ID
function getClientId() {
  try {
    const auth = BX24.getAuth();
    if (auth && (auth.client_id || auth.CLIENT_ID)) {
      return String(auth.client_id || auth.CLIENT_ID).trim();
    }
  } catch (e) {}
  try {
    const params = new URLSearchParams(window.location.search);
    const urlClientId = params.get('client_id') || params.get('CLIENT_ID');
    if (urlClientId) return decodeURIComponent(urlClientId).trim();
  } catch (e) {}
  try {
    if (
      typeof BX24 !== 'undefined' &&
      BX24.placement &&
      typeof BX24.placement.info === 'function'
    ) {
      const info = BX24.placement.info();
      const options = (info && info.options) || {};
      if (options.client_id || options.CLIENT_ID) {
        return String(options.client_id || options.CLIENT_ID).trim();
      }
    }
  } catch (e) {}
  return '';
}

function getCurrentHandlerUrl() {
  return window.location.href.split('?')[0].split('#')[0];
}

function ensureAppPlacement() {
  const current = getCurrentHandlerUrl();
  BX24.callMethod('placement.get', {}, function (res) {
    if (res.error()) {
      logAction('placement.get: ' + getApiErrorMessage(res), 'error');
      return;
    }
    const list = res.data() || [];
    const mine = list.filter((p) => String(p.placement || '').toUpperCase() === 'REST_APP_URI');
    const already = mine.some((p) => p.handler === current);
    if (already) {
      logAction('placement: handler уже актуален (' + current + ')', 'info');
      settings.lastHandlerUrl = current;
      saveSettingsToBoth();
      return;
    }
    BX24.callMethod('placement.unbind', { PLACEMENT: 'REST_APP_URI' }, function (u) {
      if (u.error()) logAction('placement.unbind: ' + getApiErrorMessage(u), 'info');
      bindNewPlacement(current);
    });
  });
}

function bindNewPlacement(current) {
  logAction('placement.bind: привязываю handler ' + current, 'info');
  BX24.callMethod(
    'placement.bind',
    { PLACEMENT: 'REST_APP_URI', HANDLER: current, TITLE: 'Закупки' },
    function (bindRes) {
      if (bindRes.error()) {
        logAction('placement.bind FAILED: ' + getApiErrorMessage(bindRes), 'error');
        return;
      }
      logAction('placement.bind: успешно зарегистрирован', 'success');
      settings.lastHandlerUrl = current;
      saveSettingsToBoth();
    },
  );
}

// ✅ FIX (регрессия аудита): возвращена проверка codeExists(cur).
// Авто-маппинг теперь пропускает ключ, только если:
//   1) значение задано (не пустое)
//   2) И поле реально существует в CRM (fieldDefs)
// Иначе — пересобираем из поиска по названию (например, если поле удалили из CRM
// или в mapping остался устаревший код от прошлой версии).
function autoMapInitFields() {
  const fd = window.fieldDefs || {};
  const mapping = settings.mapping || {};
  let changed = false;
  const searchTerms = {
    comment: ['комментарий', 'comment'],
    detailPrice: ['цена за 1', 'цена за единицу', 'price'],
    detailSupplier: ['поставщик', 'supplier'],
    manager: ['менеджер отдела', 'исполнитель', 'manager'],
    deptHead: ['руководитель отдела', 'dept head', 'head'],
    taskVyborSotr: ['задача по выбору', 'vybor', 'выбор сотрудника'],
    taskSbor: ['задача по сбору', 'sbor', 'сбор данных'],
    taskZagruz: ['задача по загрузке', 'zagruz', 'загрузка счёта'],
    delegateHistory: ['делегирован', 'delegate', 'история делегирований'],
    postponeDate: ['дата отложения', 'отложен'],
    creator: ['кто создал', 'создал запрос', 'автор запроса'],
  };

  const codeExists = (code) =>
    code && Object.keys(fd).some((k) => k.toLowerCase() === String(code).toLowerCase());

  for (const key in searchTerms) {
    const cur = mapping[key];
    // ✅ FIX: пропускаем авто-маппинг, только если значение задано И поле существует
    if (cur && String(cur).trim() !== '' && codeExists(cur)) continue;
    for (const fieldCode in fd) {
      const title = String((fd[fieldCode] && fd[fieldCode].title) || '').toLowerCase();
      let hit = false;
      for (const term of searchTerms[key]) {
        if (title.includes(term.toLowerCase())) {
          hit = true;
          break;
        }
      }
      if (hit) {
        mapping[key] = fieldCode;
        changed = true;
        logAction(`Авто-маппинг: ${key} → ${fieldCode} (${fd[fieldCode].title})`, 'info');
        break;
      }
    }
  }

  if (changed) {
    settings.mapping = mapping;
    saveSettingsToBoth();
  }
  return changed;
}

function loadSettingsWithFallback() {
  return new Promise(function (resolve) {
    BX24.callMethod('app.option.get', {}, function (res) {
      let loaded = false;
      if (res && !res.error() && res.data() && res.data().settings) {
        try {
          settings = { ...settings, ...JSON.parse(res.data().settings) };
          loaded = true;
          logAction('Настройки загружены из app.option', 'success');
        } catch (e) {
          logAction('Ошибка парсинга app.option: ' + e.message, 'error');
        }
      }
      if (!loaded) {
        try {
          const backup = localStorage.getItem('purchase_settings_backup');
          if (backup) {
            settings = { ...settings, ...JSON.parse(backup) };
            logAction('Настройки восстановлены из localStorage', 'info');
            BX24.callMethod(
              'app.option.set',
              { options: { settings: JSON.stringify(settings) } },
              function () {},
            );
          } else {
            logAction('Настройки не найдены — используются значения по умолчанию', 'info');
          }
        } catch (e) {
          logAction('Ошибка чтения backup: ' + e.message, 'error');
        }
      }
      resolve();
    });
  });
}

// ✅ ВНИМАНИЕ: идентичная копия этой функции есть в src/js/api/bot.js.
// Обе — function-декларации (hoisted). Т.к. init.js собирается позже bot.js,
// побеждает эта версия. Логика одинаковая, поэтому безопасно. При рефакторинге
// стоит оставить одну (в этом модуле).
function saveSettingsToBoth() {
  const json = JSON.stringify(settings);
  try {
    localStorage.setItem('purchase_settings_backup', json);
  } catch (e) {}
  BX24.callMethod('app.option.set', { options: { settings: json } }, function (res) {
    if (res && res.error())
      logAction('Ошибка сохранения в app.option: ' + getApiErrorMessage(res), 'error');
    else logAction('Настройки сохранены в app.option + localStorage', 'success');
  });
}

function syncClientIdAndBuild() {
  const liveId = getClientId();
  const savedId = (settings.clientId || '').trim();
  if (liveId && liveId !== savedId) {
    logAction('client_id обновлён: ' + (savedId || '—') + ' → ' + liveId, 'info');
    settings.clientId = liveId;
  } else if (!liveId) {
    logAction(
      '⚠ client_id недоступен. Впишите его вручную: ⚙ Настройки → "Client ID приложения".',
      'error',
    );
  }
  const savedBuild = (settings.lastBuildId || '').trim();
  if ((savedBuild && savedBuild !== APP_BUILD_ID) || !savedBuild) {
    logAction(
      'Обнаружено обновление архива (' +
        (savedBuild || 'первый запуск') +
        ' → ' +
        APP_BUILD_ID +
        '). Сбрасываю кэш бота.',
      'info',
    );
    try {
      if (typeof clearBotCache === 'function') clearBotCache();
    } catch (e) {}
    settings.lastBuildId = APP_BUILD_ID;
    saveSettingsToBoth();
  } else if (liveId && liveId !== savedId) {
    saveSettingsToBoth();
  }
}

function readLocalStorageSafe(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function init() {
  logAction('Инициализация приложения... build=' + APP_BUILD_ID, 'info');
  setLoadingStep(0, 5);

  if (typeof BX24 === 'undefined') {
    logAction('ОШИБКА: BX24 API не загружен.', 'error');
    const container = document.getElementById('app-container');
    if (container) {
      container.innerHTML =
        '<div class="error-box">Ошибка подключения к Битрикс24. Обновите страницу.</div>';
    }
    return;
  }

  let inited = false;
  const initTimeout = setTimeout(function () {
    if (inited) return;
    showNoAuthError();
  }, 8000);

  BX24.init(() => {
    inited = true;
    clearTimeout(initTimeout);
    b24Ready = true;

    try {
      const d = BX24.getDomain();
      if (d && d.indexOf('cdn-') === -1) window.__portalDomain = 'https://' + d;
    } catch (e) {}

    setLoadingStep(1, 5);

    BX24.callBatch({ user: ['user.current', {}], isAdmin: ['user.admin', {}] }, (res) => {
      if (res.user && !res.user.error()) {
        currentUser = res.user.data();
        userNames[currentUser.ID] = `${currentUser.NAME} ${currentUser.LAST_NAME}`;
      } else {
        logAction('Ошибка получения пользователя', 'error');
        return;
      }

      if (res.isAdmin && !res.isAdmin.error()) {
        actualRoles.isAdmin = res.isAdmin.data() === true;
        if (actualRoles.isAdmin) {
          const adminControls = document.getElementById('admin-controls');
          if (adminControls) adminControls.style.display = 'flex';

          // Остальной код оставляем как есть:
          const btnSettings = document.getElementById('btn-settings');
          const roleViewerContainer = document.getElementById('role-viewer-container');
          const testModeContainer = document.getElementById('test-mode-container');
          const scenarioContainer = document.getElementById('scenario-container');
          const scenarioSelect = document.getElementById('scenario-select');
          if (btnSettings) btnSettings.style.display = 'flex';
          if (roleViewerContainer) roleViewerContainer.style.display = 'flex';
          if (testModeContainer) testModeContainer.style.display = 'flex';
          if (scenarioContainer) {
            scenarioContainer.style.display = 'flex';
            if (scenarioSelect) scenarioSelect.value = currentScenario;
          }
        }
      }

      loadSettingsWithFallback().then(function () {
        let mappingMigrated = false;
        if (!settings.mapping) {
          settings.mapping = { ...DEFAULT_MAPPING };
          mappingMigrated = true;
        } else {
          if (settings.mapping.shortDesc === 'ufCrm17_1792761268') {
            settings.mapping.shortDesc = DEFAULT_MAPPING.shortDesc;
            mappingMigrated = true;
          }
          if (settings.mapping.detailPrice === 'ufCrm17_price_ed') {
            settings.mapping.detailPrice = DEFAULT_MAPPING.detailPrice;
            mappingMigrated = true;
          }
          [
            'manager',
            'deptHead',
            'approver',
            'taskVyborSotr',
            'taskSbor',
            'taskZagruz',
            'delegateHistory',
          ].forEach((k) => {
            if (!settings.mapping[k]) {
              settings.mapping[k] = DEFAULT_MAPPING[k];
              mappingMigrated = true;
            }
          });
        }
        if (mappingMigrated) {
          logAction('Миграция маппинга выполнена', 'info');
          saveSettingsToBoth();
        }

        isTestMode = readLocalStorageSafe('purchase_test_mode') === 'true';
        const testToggle = document.getElementById('test-mode-toggle');
        if (testToggle) testToggle.checked = isTestMode;
        currentScenario = readLocalStorageSafe('purchase_scenario') || 'none';
        ENTITY_TYPE_ID = settings.entityTypeId || 1072;
        currentCategoryId = settings.categoryId || 65;
        systemUserId = settings.systemUserId || 175;

        setLoadingStep(2, 5);

        syncClientIdAndBuild();
        try {
          if (actualRoles.isAdmin) ensureAppPlacement();
        } catch (e) {}

        const CACHE_TTL = 5 * 60 * 1000;
        const cachedMeta = readLocalStorageSafe(CACHE_KEY);
        let useCache = false;

        if (cachedMeta) {
          try {
            const parsed = JSON.parse(cachedMeta);
            if (parsed.timestamp && Date.now() - parsed.timestamp < CACHE_TTL) {
              useCache = true;
              fieldDefs = parsed.fieldDefs || {};
              spStages = parsed.spStages || {};
              spStagesSorted = parsed.spStagesSorted || [];
              departments = parsed.departments || [];
              allUsers = parsed.allUsers || [];
              userNames = { ...userNames, ...(parsed.userNames || {}) };
              userDepts = { ...userDepts, ...(parsed.userDepts || {}) };
              logAction(
                `Использован свежий кэш метаданных (${Math.round((Date.now() - parsed.timestamp) / 1000)} сек назад)`,
                'info',
              );
            }
          } catch (e) {
            console.warn('Ошибка чтения кэша', e);
          }
        }

        if (useCache) {
          applyActualFieldsFromMapping();
          if (autoMapInitFields()) {
            applyActualFieldsFromMapping();
            saveToCacheWithTimestamp();
          }
          checkUserRoles();
          refreshUnavailableUsers(function () {
            setLoadingStep(5, 5);
            loadAllData();
          });
          return;
        }

        logAction('Загрузка свежих полей и справочников...', 'info');
        setLoadingStep(3, 5);

        BX24.callBatch(
          {
            uCurrent: ['user.get', { ID: currentUser.ID }],
            fields: ['crm.item.fields', { entityTypeId: ENTITY_TYPE_ID }],
            statuses: ['crm.status.list', {}],
            depts: ['department.get', {}],
            users: [
              'user.get',
              {
                active: true,
                SELECT: ['ID', 'NAME', 'LAST_NAME', 'UF_DEPARTMENT', 'ACTIVE'],
                ORDER: { LAST_NAME: 'ASC' },
              },
            ],
          },
          (metaRes) => {
            setLoadingStep(4, 5);

            if (
              metaRes.uCurrent &&
              !metaRes.uCurrent.error() &&
              metaRes.uCurrent.data().length > 0
            ) {
              currentUser.UF_DEPARTMENT = metaRes.uCurrent.data()[0].UF_DEPARTMENT;
            }

            if (metaRes.fields && !metaRes.fields.error()) {
              fieldDefs = metaRes.fields.data().fields;
              applyActualFieldsFromMapping();
              autoMapInitFields();
              applyActualFieldsFromMapping();
              logAction('Поля успешно обновлены', 'success');
            }

            if (metaRes.statuses && !metaRes.statuses.error()) {
              spStages = {};
              spStagesSorted = [];
              const prefix = `DT${ENTITY_TYPE_ID}_${currentCategoryId}:`;
              metaRes.statuses.data().forEach((s) => {
                if (s.STATUS_ID && s.STATUS_ID.startsWith(prefix)) {
                  spStages[s.STATUS_ID] = { name: s.NAME, color: s.COLOR };
                  spStagesSorted.push({
                    id: s.STATUS_ID,
                    name: s.NAME,
                    sort: parseInt(s.SORT, 10) || 0,
                  });
                }
              });
              spStagesSorted.sort((a, b) => a.sort - b.sort);
            }

            if (metaRes.depts && !metaRes.depts.error()) {
              departments = metaRes.depts.data() || [];
              departments.sort((a, b) => a.NAME.localeCompare(b.NAME));
            }

            if (metaRes.users && !metaRes.users.error()) {
              allUsers = metaRes.users.data() || [];
              allUsers.forEach((u) => {
                userNames[u.ID] = `${u.NAME} ${u.LAST_NAME}`;
                if (
                  u.UF_DEPARTMENT &&
                  Array.isArray(u.UF_DEPARTMENT) &&
                  u.UF_DEPARTMENT.length > 0
                ) {
                  const deptNames = u.UF_DEPARTMENT.map((dId) => {
                    const dept = departments.find((d) => String(d.ID) === String(dId));
                    return dept ? dept.NAME : '';
                  }).filter((n) => n);
                  if (deptNames.length > 0) userDepts[u.ID] = deptNames.join(', ');
                }
              });
              if (!userDepts[currentUser.ID] && currentUser.UF_DEPARTMENT) {
                const dIds = Array.isArray(currentUser.UF_DEPARTMENT)
                  ? currentUser.UF_DEPARTMENT
                  : [currentUser.UF_DEPARTMENT];
                const deptNames = dIds
                  .map((dId) => {
                    const dept = departments.find((d) => String(d.ID) === String(dId));
                    return dept ? dept.NAME : '';
                  })
                  .filter((n) => n);
                if (deptNames.length > 0) userDepts[currentUser.ID] = deptNames.join(', ');
              }
              logAction(`Загружено пользователей: ${allUsers.length} (все активные)`, 'info');
            }

            saveToCacheWithTimestamp();
            checkUserRoles();
            refreshUnavailableUsers(function () {
              setLoadingStep(5, 5);
              loadAllData();
            });
          },
        );
      });
    });
  });
}

function applyActualFieldsFromMapping() {
  actualFields = {};
  for (const key in settings.mapping) {
    const fieldCode = settings.mapping[key];
    const foundKey = Object.keys(fieldDefs).find(
      (k) => k.toLowerCase() === String(fieldCode).toLowerCase(),
    );
    actualFields[key] = foundKey || fieldCode;
  }

  function findByTitle(needles) {
    return Object.keys(fieldDefs).find((code) => {
      const t = String((fieldDefs[code] && fieldDefs[code].title) || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      return needles.some((n) => t.includes(n));
    });
  }

  const codeExists = (code) =>
    code && Object.keys(fieldDefs).some((k) => k.toLowerCase() === String(code).toLowerCase());

  if (!codeExists(actualFields.dept)) {
    const f = findByTitle(['ответственный отдел']);
    if (f) actualFields.dept = f;
  }
  if (!codeExists(actualFields.combinedDir)) {
    const f = findByTitle(['раздел+направление', 'раздел + направление']);
    if (f) actualFields.combinedDir = f;
  }
  if (!codeExists(actualFields.postponeDate)) {
    const f = findByTitle(['дата отложения', 'отложен']);
    if (f) actualFields.postponeDate = f;
  }
  if (!codeExists(actualFields.creator)) {
    const f = findByTitle(['кто создал', 'создал запрос', 'автор запроса']);
    if (f) actualFields.creator = f;
  }
  if (!codeExists(actualFields.detailSupplier)) {
    const f = findByTitle(['поставщик', 'supplier']);
    if (f) actualFields.detailSupplier = f;
  }
}

function saveToCacheWithTimestamp() {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        fieldDefs,
        spStages,
        spStagesSorted,
        departments,
        allUsers,
        userNames,
        userDepts,
      }),
    );
  } catch (e) {
    console.warn('Ошибка сохранения кэша', e);
  }
}

window.onload = init;

/* ── User menu (профиль + админ-контролы) ── */
function toggleUserMenu(e) {
  if (e) e.stopPropagation();
  const dd = document.getElementById('user-menu-dropdown');
  const trigger = document.getElementById('user-menu-trigger');
  if (!dd || !trigger) return;
  const open = dd.hasAttribute('hidden');
  if (open) {
    dd.removeAttribute('hidden');
    trigger.setAttribute('aria-expanded', 'true');
  } else {
    dd.setAttribute('hidden', '');
    trigger.setAttribute('aria-expanded', 'false');
  }
}

function closeUserMenu() {
  const dd = document.getElementById('user-menu-dropdown');
  const trigger = document.getElementById('user-menu-trigger');
  if (dd) dd.setAttribute('hidden', '');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

document.addEventListener('click', function (e) {
  const menu = document.getElementById('user-menu');
  if (!menu) return;
  if (!menu.contains(e.target)) closeUserMenu();
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeUserMenu();
});

window.toggleUserMenu = toggleUserMenu;
window.closeUserMenu = closeUserMenu;
```

## src/js/core/state.js

**Размер:** 1811 байт · **Строк:** 47 · **SHA-256:** `8fc401ceae6a976165e5ea991b523865dea0e825a0c1f404fed3afb8da5d5bf2`

```js
// js/core/state.js — Глобальное состояние приложения

// Данные из CRM
let actualFields = {};
let fieldDefs = {};
let items = [];
let spStages = {};
let spStagesSorted = [];
let departments = [];
let allUsers = [];
let currentUser = null;

// UI-состояние
let activeTab = 'my_requests';
let searchQuery = '';
let currentView = 'grid';
let currentSort = 'default';

// Текущий сценарий тестирования
let currentScenario = localStorage.getItem('purchase_scenario') || 'none';

// Роли и пользователи
let actualRoles = { isAdmin: false, isEcon: false, isManager: false };
let currentRole = 'admin';
let userNames = {};
let userDepts = {};

// Режимы и локальные данные
let isTestMode = false;
let customOrder = JSON.parse(localStorage.getItem('purchase_custom_order_1088')) || [];
let approvedAmounts = JSON.parse(localStorage.getItem('approved_amounts_1088')) || {};
let approvedInvoices = JSON.parse(localStorage.getItem('approved_invoices_1088')) || {};

// 🆕 История делегирований (быстрый доступ для UI; источник истины — поле delegateHistory в CRM)
let delegateHistory = JSON.parse(localStorage.getItem('purchase_delegate_history_1088')) || {};

// Флаг, что сценарий уже запущен для этой закупки (чтобы не дублировать)
let scenarioRunning = {};

// Защита от дублирования задач "В работу"
let sendToWorkInProgress = {};

// Защита от параллельной синхронизации менеджеров
let syncManagersInProgress = {};

// Защита от параллельного loadAllData
let loadAllDataInProgress = false;
```

## src/js/core/utils.js

**Размер:** 10681 байт · **Строк:** 274 · **SHA-256:** `cf7f13c2c0f74d4eb15c58d38664648587447db206477dcb9ace0d87e40f8acf`

```js
// js/core/utils.js — Утилиты и хелперы

// Надёжное получение текста ошибки из ответа BX24.
function getApiErrorMessage(res) {
  if (!res || typeof res.error !== 'function') return 'Неизвестная ошибка';
  const err = res.error();
  if (!err) return 'Неизвестная ошибка';
  const rawCode =
    (err.error != null ? String(err.error) : '') || (err.code != null ? String(err.code) : '');
  const desc = err.error_description || err.errorDescription || err.description || '';
  const exception = err.errorException || err.exception || '';
  let msg = rawCode ? rawCode + ': ' + desc : desc || 'Без кода и описания';
  if (exception) msg += ' | ' + exception;
  return msg.trim();
}

// Экранирование HTML для безопасного вывода
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

// Проверка безопасности URL (защита от javascript: и data:)
function isSafeHttpUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(String(url).trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

// Логирование действий в консоль и UI (исправлен ID контейнера)
function logAction(message, type = 'info') {
  const timestamp = new Date().toLocaleTimeString('ru-RU');
  console.log(
    `[${timestamp}] ${type === 'error' ? '❌' : type === 'success' ? '✅' : 'ℹ️'} ${message}`,
  );
  const logContainer = document.getElementById('logs-container');
  if (logContainer) {
    const div = document.createElement('div');
    div.className = `log-line log-${type}`;
    div.innerHTML = `<span class="log-time">[${timestamp}]</span> ${escapeHtml(message)}`;
    logContainer.appendChild(div);
    logContainer.scrollTop = logContainer.scrollHeight;
    while (logContainer.children.length > 500) {
      logContainer.removeChild(logContainer.firstChild);
    }
  }
}

// Показ всплывающего уведомления (toast)
function showToast(message, type = 'info') {
  let toast = document.getElementById('app-toast') || document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.style.cssText =
      'position:fixed;bottom:20px;right:20px;padding:12px 20px;border-radius:8px;color:#fff;font-weight:500;z-index:10001;opacity:0;transition:opacity 0.3s;box-shadow:0 4px 12px rgba(0,0,0,0.15);';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// Очистка текста от HTML-тегов и лишних пробелов
function cleanText(text) {
  if (!text) return '';
  return String(text)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Подсчёт общей суммы (товары + доставка)
function calculateTotalAmount(item) {
  if (!item) return 0;
  const productField = actualFields.amountProduct;
  const deliveryField = actualFields.amountDelivery;
  const product = productField ? parseAmount(item[productField]) || 0 : 0;
  const delivery = deliveryField ? parseAmount(item[deliveryField]) || 0 : 0;
  return product + delivery;
}

// Форматирование денег
function formatMoney(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) return '0 ₽';
  return (
    Number(amount).toLocaleString('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }) + ' ₽'
  );
}

// Получение отображаемого значения поля (списки, отделы)
function getDisplayValue(item, fieldCode, type) {
  if (!fieldCode || !item || item[fieldCode] === undefined || item[fieldCode] === null) return '—';
  const raw = item[fieldCode];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val) return '—';
  if (type === 'dept') {
    const short = settings.deptShortNames[String(val)];
    if (short) return short;
    const dept = departments.find((d) => String(d.ID) === String(val));
    return dept ? dept.NAME : String(val);
  }
  const def = fieldDefs[fieldCode];
  if (def && def.items && def.items.length) {
    const found = def.items.find((i) => String(i.ID) === String(val));
    if (found) return found.VALUE;
  }
  return String(val);
}

// Отображение дедлайна с цветовой индикацией (возвращает безопасный HTML)
function getDeadlineDisplay(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  const dateText = d.toLocaleDateString('ru-RU');
  const now = new Date();
  const diffDays = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  let color = '';
  if (diffDays < 0) color = 'var(--st-danger-text)';
  else if (diffDays <= (settings.deadlineRedDays || 3)) color = 'var(--st-danger-text)';
  else if (diffDays <= (settings.deadlineYellowDays || 7)) color = 'var(--st-warning-text)';
  if (color) {
    return `<span class="date-colored" style="color:${color};">${escapeHtml(dateText)}</span>`;
  }
  return escapeHtml(dateText);
}

// Извлечение информации о файле
function getFileInfo(item, fileFieldCode) {
  if (!fileFieldCode || !item || !item[fileFieldCode]) return null;
  const raw = item[fileFieldCode];
  const arr = Array.isArray(raw) ? raw : [raw];
  const file = arr.find((f) => f && (f.url || f.downloadUrl || f.id));
  if (!file) return null;
  const url = file.url || file.downloadUrl || '';
  const name = file.name || file.originalName || 'Файл';
  return { url, name };
}

// Парсинг числовых значений (поддержка форматов 12.345,67 и 12,345.67)
function parseAmount(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) v = v[0];
  if (typeof v === 'number') return isFinite(v) ? v : '';
  let s = String(v).replace(/\s/g, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    s = s.replace(',', '.');
  }
  s = s.replace(/[^\d.-]/g, '');
  const num = parseFloat(s);
  return isFinite(num) ? num : '';
}

// Формирование тела уведомления для бота
function buildBody(item, opts) {
  opts = opts || {};
  const lines = [];
  lines.push('[B]Срок:[/B] ' + formatDeadline(item[actualFields.deadlineZakup]));
  const dir = resolveCombinedDir(item);
  if (dir) lines.push('[B]Раздел/Направление:[/B] ' + dir);
  lines.push('[B]Что нужно закупить (Кратко):[/B] ' + getShortDesc(item));
  if (opts.manager) {
    const m = getMgrInfo(item);
    if (m.id) lines.push('[B]Менеджер:[/B] ' + m.name + ' (' + m.dept + ')');
  }
  if (opts.creator) {
    const c = getCreatorInfo(item);
    lines.push('[B]Кто создал запрос:[/B] ' + c.name + ' (' + c.dept + ')');
  }
  if (opts.sum) {
    const product = parseAmount(item[actualFields.amountProduct]) || 0;
    const delivery = parseAmount(item[actualFields.amountDelivery]) || 0;
    const total = product + delivery;
    if (opts.sumSplit) {
      lines.push('[B]Сумма (без доставки):[/B] ' + product.toLocaleString('ru-RU') + ' ₽');
      lines.push('[B]Сумма за доставку:[/B] ' + delivery.toLocaleString('ru-RU') + ' ₽');
      lines.push('[B]ИТОГО:[/B] ' + total.toLocaleString('ru-RU') + ' ₽');
    } else if (total) {
      lines.push('[B]Сумма:[/B] ' + total.toLocaleString('ru-RU') + ' ₽');
    }
  }
  if (opts.comment) {
    const c = item[actualFields.comment] ? cleanText(item[actualFields.comment]) : '';
    if (c) lines.push('[B]Комментарий:[/B] ' + c);
  }
  if (opts.file) {
    const f = getFileInfo(item, actualFields.fileInvoice);
    if (f && f.url && isSafeHttpUrl(f.url)) {
      lines.push('[B]Файл для скачки:[/B] [URL=' + f.url + ']' + escapeHtml(f.name) + '[/URL]');
    }
  }
  return lines.join('\n');
}

// Переключение темы
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('purchase_theme', next);
  updateThemeIcons();
}

function updateThemeIcons() {
  const theme = document.documentElement.getAttribute('data-theme');
  const sun = document.querySelector('.icon-sun');
  const moon = document.querySelector('.icon-moon');
  if (sun && moon) {
    sun.classList.toggle('hidden', theme === 'dark');
    moon.classList.toggle('hidden', theme === 'light');
  }
}

// Восстановление темы при загрузке
(function () {
  const savedTheme = localStorage.getItem('purchase_theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateThemeIcons);
  } else {
    updateThemeIcons();
  }
})();

// Очистка панели логов (вызывается из index.html по клику кнопки "Очистить")
function clearLogPanel() {
  const logContainer = document.getElementById('logs-container');
  const countEl = document.getElementById('logs-count');
  if (logContainer) {
    logContainer.innerHTML = '';
  }
  if (countEl) {
    countEl.textContent = '0 записей';
  }
  logAction('Лог очищен', 'info');
}

// Экспорт в глобальную область
window.getApiErrorMessage = getApiErrorMessage;
window.escapeHtml = escapeHtml;
window.isSafeHttpUrl = isSafeHttpUrl;
window.logAction = logAction;
window.showToast = showToast;
window.cleanText = cleanText;
window.calculateTotalAmount = calculateTotalAmount;
window.formatMoney = formatMoney;
window.getDisplayValue = getDisplayValue;
window.getDeadlineDisplay = getDeadlineDisplay;
window.getFileInfo = getFileInfo;
window.parseAmount = parseAmount;
window.buildBody = buildBody;
window.toggleTheme = toggleTheme;
window.clearLogPanel = clearLogPanel;
```

## src/js/logic/actions.js

**Размер:** 18178 байт · **Строк:** 490 · **SHA-256:** `a0f3fc0579697b4b6d4f7d4fd2825e36160fabf804ed6be3c7b1c25df37e2347`

```js
// js/actions.js — Действия: согласование, отклонение, доработка, откат, отправка в работу

function saveApprovedInvoices() {
  try {
    localStorage.setItem('approved_invoices_1088', JSON.stringify(approvedInvoices));
  } catch (e) {
    console.warn('Ошибка сохранения approved_invoices_1088:', e);
  }
}

function saveApprovedAmounts() {
  try {
    localStorage.setItem('approved_amounts_1088', JSON.stringify(approvedAmounts));
  } catch (e) {
    console.warn('Ошибка сохранения approved_amounts_1088:', e);
  }
}

function getStageIdByName(keyword) {
  var search = keyword.toLowerCase().replace(/ё/g, 'е');
  // Синонимы для каждой ключевой стадии (все значения — в нижнем регистре, «ё» → «е»)
  var synonyms = {
    создание: ['создание', 'новая', 'начало'],
    'сбор данных': ['сбор данных', 'сбор', 'заполнение'],
    согласование: ['согласование', 'утверждение', 'рассмотрение'],
    корректировк: ['корректировк', 'доработк', 'правка', 'изменен'],
    загрузка: ['загрузка', 'загрузк', 'загруж', 'upload'],
    обработка: ['обработка', 'обработк', 'processing'],
    ожидание: ['ожидание', 'ожидан', 'pending', 'ожидает'],
    получение: ['получение', 'получен', 'received'],
    отмен: ['отмен', 'провал', 'cancel', 'rejected', 'отклонен'],
    успех: ['успех', 'заверш', 'success', 'done', 'completed', 'оплачен'],
    исполн: ['исполн', 'исполнен', 'executed', 'finished'],
  };
  var stage = spStagesSorted.find(function (s) {
    var n = s.name.toLowerCase().replace(/ё/g, 'е');
    if (n === search) return true;
    var syns = synonyms[search] || [search];
    return syns.some(function (syn) {
      return n.includes(syn);
    });
  });
  if (stage) return stage.id;
  // Fallback: прямой поиск по подстроке (на случай нестандартного названия)
  stage = spStagesSorted.find(function (s) {
    return s.name.toLowerCase().replace(/ё/g, 'е').includes(search);
  });
  return stage ? stage.id : null;
}

function getNextStageId(currentStageId) {
  var currentIndex = spStagesSorted.findIndex(function (s) {
    return s.id === currentStageId;
  });
  if (currentIndex === -1) return null;
  for (var i = currentIndex + 1; i < spStagesSorted.length; i++) {
    var stName = spStagesSorted[i].name.toLowerCase().replace(/ё/g, 'е');
    if (!stName.includes('успех') && !stName.includes('провал') && !stName.includes('отмен'))
      return spStagesSorted[i].id;
  }
  return null;
}

function submitAction(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const form = e && e.currentTarget;
  const actionModal = form && form.closest('.modal-overlay');
  if (!form || !actionModal) {
    showToast('Не удалось определить форму действия', 'error');
    return;
  }

  const actionModalId = actionModal.id;
  const id = parseInt(form.querySelector('[data-action-id]').value, 10);
  const type = form.querySelector('[data-action-type]').value;
  const comment = form.querySelector('[data-action-comment]').value;
  const postponeDate = form.querySelector('[data-postpone-date]').value;

  if (!id) {
    showToast('Некорректный ID закупки', 'error');
    return;
  }

  let targetStageId = null;
  const fields = {};

  logAction(`Инициализация действия: ${type} для закупки ID ${id}`, 'info');

  // ── Снятие отложки ──
  if (type === 'remove_postpone') {
    // ✅ проверка fieldDefs[postponeDate] перед использованием
    const pf = actualFields.postponeDate;
    if (!pf || !fieldDefs[pf]) {
      logAction('Поле отложения не найдено в CRM', 'error');
      showToast(
        'Поле «Дата отложения» не найдено в CRM — обратитесь к администратору (проверьте маппинг postponeDate)',
        'error',
      );
      return;
    }
    fields[pf] = null;
    if (comment && actualFields.comment && fieldDefs[actualFields.comment]) {
      fields[actualFields.comment] = comment;
    }
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        if (res.error()) {
          const err = getApiErrorMessage(res);
          logAction('Ошибка снятия отложки: ' + err, 'error');
          showToast('Ошибка снятия отложки: ' + err, 'error');
        } else {
          showToast('Отложка снята');
          closeModal(actionModalId);
          loadAllData();
        }
      },
    );
    return;
  }

  // ── Отправка в работу (создание задачи для руководителя) ──
  if (type === 'send_to_work') {
    if (sendToWorkInProgress[id]) return;
    const item = items.find((i) => i.id == id);
    if (!item) {
      showToast('Закупка не найдена', 'error');
      return;
    }

    const existingTaskId = item[actualFields.taskVyborSotr];
    if (existingTaskId && String(existingTaskId).match(/^\d+$/)) {
      showToast(`Задача уже создана (ID: ${existingTaskId})`, 'info');
      closeModal(actionModalId);
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.dataset.originalText = submitBtn.innerText;
      submitBtn.innerText = 'Создание...';
    }
    sendToWorkInProgress[id] = true;

    const resetWorkState = () => {
      sendToWorkInProgress[id] = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerText = submitBtn.dataset.originalText || 'Отправить';
      }
    };

    const shortDescText = cleanText(item[actualFields.shortDesc]) || item.title;
    let headId = null;
    if (isTestMode && currentUser) {
      headId = parseInt(currentUser.ID, 10);
    } else {
      const deptId = String(
        Array.isArray(item[actualFields.dept])
          ? item[actualFields.dept][0]
          : item[actualFields.dept] || '',
      );
      headId = settings.deptHeads[deptId] ? parseInt(settings.deptHeads[deptId], 10) : null;
      if (!headId) {
        const b24Dept = departments.find((d) => String(d.ID) === deptId);
        if (b24Dept && b24Dept.UF_HEAD) headId = parseInt(b24Dept.UF_HEAD, 10);
      }
      if (!headId) {
        const existingHead = item[actualFields.deptHead];
        // ✅ обработка null для UF-поля
        const arr = Array.isArray(existingHead) ? existingHead : existingHead ? [existingHead] : [];
        if (arr.length) headId = parseInt(arr[0], 10);
      }
      if (!headId && currentUser) headId = parseInt(currentUser.ID, 10);
      // ✅ проверка fieldDefs перед записью
      if (headId && actualFields.deptHead && fieldDefs[actualFields.deptHead]) {
        fields[actualFields.deptHead] = [String(headId)];
      }
    }

    if (comment && actualFields.comment && fieldDefs[actualFields.comment]) {
      fields[actualFields.comment] = comment;
    }

    const headIdNum = parseInt(headId, 10);
    if (!headIdNum) {
      showToast('Не определён руководитель отдела', 'error');
      resetWorkState();
      return;
    }

    const proceedToTask = () => {
      const adminUserId = parseInt(settings.systemUserId, 10) || 1;
      const taskPayload = {
        TITLE: '[🛒] Утверждение исполняющего сотрудника по закупке',
        RESPONSIBLE_ID: headIdNum,
        CREATED_BY: adminUserId,
        DESCRIPTION: `Задача:
1. Выбрать в качестве СОИСПОЛНИТЕЛЯ сотрудника, который будет выполнять сбор данных и расчёт примерной стоимости закупки
2. Завершить задачу
Необходимо закупить:
${shortDescText}`,
        STATUS: 2,
        ADD_IN_REPORT: 'Y',
      };
      if (item[actualFields.deadlineZakup]) {
        const d = new Date(item[actualFields.deadlineZakup]);
        if (!isNaN(d.getTime())) {
          d.setDate(d.getDate() - 1);
          taskPayload.DEADLINE = d.toISOString();
        }
      }

      BX24.callMethod('tasks.task.add', { fields: taskPayload }, (taskRes) => {
        if (taskRes.error()) {
          showToast('Ошибка создания задачи: ' + getApiErrorMessage(taskRes), 'error');
          resetWorkState();
          return;
        }
        const taskId = taskRes.data().task.id;
        logAction(`Задача для руководителя создана (ID: ${taskId})`, 'success');
        try {
          notifySelectExecutor(headIdNum, item, taskId, comment);
        } catch (err) {
          logAction('Ошибка уведомления руководителю: ' + err.message, 'error');
        }

        const finish = () => {
          sendToWorkInProgress[id] = false;
          showToast('Задача создана', 'success');
          closeModal(actionModalId);
          loadAllData();
        };

        if (actualFields.taskVyborSotr && fieldDefs[actualFields.taskVyborSotr]) {
          BX24.callMethod(
            'crm.item.update',
            {
              entityTypeId: ENTITY_TYPE_ID,
              id: id,
              fields: { [actualFields.taskVyborSotr]: String(taskId) },
            },
            (saveRes) => {
              if (saveRes.error())
                logAction('Ошибка сохранения ID задачи: ' + getApiErrorMessage(saveRes), 'error');
              else item[actualFields.taskVyborSotr] = String(taskId);
              finish();
            },
          );
        } else {
          finish();
        }
      });
    };

    if (Object.keys(fields).length === 0) {
      proceedToTask();
      return;
    }

    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        if (res.error()) {
          showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
          resetWorkState();
          return;
        }
        try {
          Object.keys(fields).forEach(function (k) {
            item[k] = fields[k];
          });
        } catch (err) {}
        proceedToTask();
      },
    );
    return;
  }

  // ── Остальные действия ──
  const item = items.find((i) => i.id == id);
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  if (type === 'send_to_rework') {
    if (!comment || !comment.trim()) {
      showToast('Для отправки на доработку обязательно укажите комментарий', 'error');
      return;
    }
    targetStageId = getStageIdByName('корректировк') || getStageIdByName('доработк');
    if (!targetStageId) {
      showToast(
        'Не найдена стадия "Корректировка"/"Доработка". Добавьте её в справочник статусов.',
        'error',
      );
      return;
    }
    fields.stageId = targetStageId;
    if (actualFields.comment && fieldDefs[actualFields.comment]) {
      fields[actualFields.comment] = comment;
    }
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        if (res.error()) {
          showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
        } else {
          showToast('Отправлено на доработку', 'success');
          try {
            const mgrArr = Array.isArray(item[actualFields.manager])
              ? item[actualFields.manager]
              : item[actualFields.manager]
                ? [item[actualFields.manager]]
                : [];
            const mgrId = mgrArr.length > 0 ? parseInt(mgrArr[0], 10) : null;
            if (mgrId) notifyReworkNeeded(mgrId, item, comment);
            item.stageId = targetStageId;
            if (comment) item[actualFields.comment] = comment;
            groupStatusNotify(item, 'rework');
          } catch (err) {}
          closeModal(actionModalId);
          loadAllData();
        }
      },
    );
    return;
  }

  if (type === 'approve_terms') {
    targetStageId = getStageIdByName('загрузка');
  } else if (type === 'reject_terms') {
    targetStageId = getStageIdByName('отмен') || getStageIdByName('провал');
  } else if (type === 'approve_invoice') {
    approvedInvoices[id] = true;
    saveApprovedInvoices();
    targetStageId = getStageIdByName('обработка') || item.stageId;
  } else if (type === 'reject_invoice') {
    targetStageId = getStageIdByName('отмен') || getStageIdByName('провал');
  } else if (type === 'confirm_payment') {
    targetStageId =
      getStageIdByName('получение') || getStageIdByName('ожидание') || getStageIdByName('успех');
  } else if (type === 'confirm_receipt') {
    targetStageId =
      getStageIdByName('исполн') || getStageIdByName('успех') || getStageIdByName('заверш');
  }

  if (!targetStageId) {
    showToast('Критическая ошибка: не найдена стадия для перехода.', 'error');
    return;
  }

  fields.stageId = targetStageId;
  // ✅ проверка fieldDefs перед записью
  if (comment && actualFields.comment && fieldDefs[actualFields.comment]) {
    fields[actualFields.comment] = comment;
  }
  if (postponeDate && actualFields.postponeDate && fieldDefs[actualFields.postponeDate]) {
    fields[actualFields.postponeDate] = postponeDate;
  }

  if (type === 'approve_terms') {
    if (currentUser && actualFields.approver && fieldDefs[actualFields.approver]) {
      fields[actualFields.approver] = [String(currentUser.ID)];
    }
    const amt = calculateTotalAmount(item);
    approvedAmounts[id] = amt;
    saveApprovedAmounts();
  }

  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
    (res) => {
      if (res.error()) {
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      } else {
        showToast('Статус обновлен', 'success');
        try {
          item.stageId = targetStageId;
          if (comment) item[actualFields.comment] = comment;
        } catch (err) {}

        if (type === 'approve_terms' || type === 'reject_terms') {
          try {
            const mgrArr = Array.isArray(item[actualFields.manager])
              ? item[actualFields.manager]
              : item[actualFields.manager]
                ? [item[actualFields.manager]]
                : [];
            const mgrId = mgrArr.length > 0 ? parseInt(mgrArr[0], 10) : null;
            if (mgrId) notifyAfterDecision(mgrId, item, type === 'approve_terms');
          } catch (err) {}
          try {
            groupStatusNotify(item, type === 'approve_terms' ? 'approved' : 'rejected');
          } catch (err) {}
        }
        if (type === 'approve_invoice') {
          try {
            notifyInvoiceEvent(item, 'approved');
          } catch (err) {}
        }
        if (type === 'confirm_payment') {
          try {
            notifyInvoiceEvent(item, 'paid');
          } catch (err) {}
          try {
            groupStatusNotify(item, 'invoice_paid');
          } catch (err) {}
        }
        if (type === 'reject_invoice') {
          try {
            notifyInvoiceEvent(item, 'rejected');
          } catch (err) {}
        }

        closeModal(actionModalId);
        loadAllData();
      }
    },
  );
}

function rollbackItem(id) {
  if (!confirm('Вернуть закупку на предыдущую стадию?')) return;
  const item = items.find((i) => i.id === id);
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  const currentStage = spStages[item.stageId];
  const stName = currentStage
    ? String(currentStage.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
    : '';
  let prevStageId = null;

  if (stName.includes('отмен') || stName.includes('провал')) {
    prevStageId = getStageIdByName('сбор данных') || getStageIdByName('создание');
  } else {
    const currentIndex = spStagesSorted.findIndex((s) => s.id === item.stageId);
    if (currentIndex <= 0) {
      showToast('Это первая стадия', 'error');
      return;
    }
    for (let i = currentIndex - 1; i >= 0; i--) {
      const prevStName = String(spStagesSorted[i].name || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      if (
        !prevStName.includes('успех') &&
        !prevStName.includes('провал') &&
        !prevStName.includes('отмен')
      ) {
        prevStageId = spStagesSorted[i].id;
        break;
      }
    }
  }

  if (!prevStageId) {
    showToast('Не найдена предыдущая рабочая стадия для возврата.', 'error');
    return;
  }

  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: parseInt(id, 10), fields: { stageId: prevStageId } },
    (res) => {
      if (res.error()) showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      else {
        showToast('Стадия откачена');
        loadAllData();
      }
    },
  );
}

window.submitAction = submitAction;
window.rollbackItem = rollbackItem;
window.getStageIdByName = getStageIdByName;
window.getNextStageId = getNextStageId;
```

## src/js/logic/roles.js

**Размер:** 5621 байт · **Строк:** 139 · **SHA-256:** `7cbec5226ef179afdabb8790296544fcda4fafe2d6cf6acbe8fffad3130c5036`

```js
// js/logic/roles.js — Роли и права доступа

// 🆕 Отдел, за которым «симулируется» руководитель (для currentRole==='head')
let simulatedHeadDeptId = '';

function toggleTestMode(val) {
  isTestMode = val;
  localStorage.setItem('purchase_test_mode', isTestMode);
  logAction(isTestMode ? 'Включен режим тестирования' : 'Выключен режим тестирования', 'info');
  showToast(isTestMode ? 'Режим тестирования ВКЛ' : 'Режим тестирования ВЫКЛ');
  render();
}

// ✅ Является ли текущий пользователь руководителем хотя бы одного отдела (по настройкам или UF_HEAD)?
function isRealDeptHead() {
  if (!currentUser) return false;
  const uid = String(currentUser.ID);
  const heads = settings.deptHeads || {};
  for (const k in heads) {
    if (String(heads[k]) === uid) return true;
  }
  for (const d of departments) {
    if (d.UF_HEAD && String(d.UF_HEAD) === uid) return true;
  }
  return false;
}

// ✅ Первый отдел, которым руководит пользователь (для симуляции head)
function getFirstManagedDeptId() {
  if (!currentUser) return '';
  const uid = String(currentUser.ID);
  const heads = settings.deptHeads || {};
  for (const k in heads) {
    if (String(heads[k]) === uid) return String(k);
  }
  for (const d of departments) {
    if (d.UF_HEAD && String(d.UF_HEAD) === uid) return String(d.ID);
  }
  return '';
}

function checkUserRoles() {
  if (!currentUser) return;
  actualRoles.isEcon = actualRoles.isAdmin;
  let userDeptIds = currentUser.UF_DEPARTMENT || [];
  if (!Array.isArray(userDeptIds)) userDeptIds = userDeptIds ? [userDeptIds] : [];
  userDeptIds.forEach((dId) => {
    if (settings.econDepts.includes(String(dId))) actualRoles.isEcon = true;
  });
  actualRoles.isHead = isRealDeptHead();
  const rv = document.getElementById('role-viewer');
  if (!rv || !rv.value || rv.value === 'admin') {
    currentRole = actualRoles.isAdmin
      ? 'admin'
      : actualRoles.isEcon
        ? 'econ'
        : actualRoles.isHead
          ? 'head'
          : 'employee';
    if (rv) rv.value = currentRole;
  }
  if (currentRole === 'head' && !simulatedHeadDeptId) {
    simulatedHeadDeptId = getFirstManagedDeptId() || (userDeptIds[0] ? String(userDeptIds[0]) : '');
  }
  let roleName = 'Сотрудник';
  if (currentRole === 'admin') roleName = 'Администратор';
  else if (currentRole === 'econ') roleName = 'Экономист';
  else if (currentRole === 'manager') roleName = 'Менеджер';
  else if (currentRole === 'head') roleName = 'Руководитель';
  let userDeptName = userDepts[currentUser.ID] || '';
  if (userDeptIds.length > 0 && !userDeptName) {
    const firstDeptId = userDeptIds[0];
    userDeptName =
      settings.deptShortNames[firstDeptId] ||
      departments.find((d) => String(d.ID) === String(firstDeptId))?.NAME ||
      '';
  }
  // ✅ FIX: экранирование всех пользовательских данных (XSS)
  const fullName =
    `${currentUser.NAME || ''} ${currentUser.LAST_NAME || ''}`.trim() || 'Пользователь';
  const roleLabel = roleName + (userDeptName ? ' • ' + userDeptName : '');
  const userDisplay = document.getElementById('user-display');
  if (userDisplay) {
    userDisplay.textContent = fullName;
  }
  const userMenuName = document.getElementById('user-menu-name');
  if (userMenuName) userMenuName.textContent = fullName;
  const userMenuRole = document.getElementById('user-menu-role');
  if (userMenuRole) userMenuRole.textContent = roleLabel;
  const userAvatar = document.getElementById('user-avatar');
  if (userAvatar) {
    const initials = ((currentUser.NAME || '')[0] || '') + ((currentUser.LAST_NAME || '')[0] || '');
    userAvatar.textContent = (initials || 'А').toUpperCase();
  }
}

// ✅ Симуляция роли: для head подставляем ведомый отдел
function simulateRole(role) {
  currentRole = role;
  if (role === 'head') {
    let d = getFirstManagedDeptId();
    if (!d) {
      d =
        currentUser && currentUser.UF_DEPARTMENT
          ? Array.isArray(currentUser.UF_DEPARTMENT)
            ? currentUser.UF_DEPARTMENT[0]
            : currentUser.UF_DEPARTMENT
          : '';
    }
    if (!d && settings.visibleDepts && settings.visibleDepts.length) d = settings.visibleDepts[0];
    simulatedHeadDeptId = d ? String(d) : '';
  } else {
    simulatedHeadDeptId = '';
  }
  checkUserRoles();
  render();
}

function isManagerRole(item) {
  if (currentRole === 'admin') return true;
  if (currentRole === 'manager') return true;
  const mgrVal = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrVal) ? mgrVal : mgrVal ? [mgrVal] : [];
  if (mgrIds.some((id) => String(id) === String(currentUser.ID))) return true;
  const deptVal = item[actualFields.dept];
  if (deptVal) {
    const deptId = Array.isArray(deptVal) ? deptVal[0] : deptVal;
    if (settings.deptHeads[deptId] === String(currentUser.ID)) return true;
    if (settings.deptManagers[deptId] === String(currentUser.ID)) return true;
    const deptObj = departments.find((d) => String(d.ID) === String(deptId));
    if (deptObj && String(deptObj.UF_HEAD) === String(currentUser.ID)) return true;
  }
  return false;
}

window.toggleTestMode = toggleTestMode;
window.checkUserRoles = checkUserRoles;
window.simulateRole = simulateRole;
window.isManagerRole = isManagerRole;
```

## src/js/logic/settings/absence.js

**Размер:** 2385 байт · **Строк:** 69 · **SHA-256:** `5c8f198a3aba8e8f002a165dd4aaa3b3081e1a9b11daf01e805d20062e74e649`

```js
// js/logic/settings/absence.js — Вкладка "Отсутствия"

function renderUnavailableUsers() {
  const container = document.getElementById('unavailable-users-container');
  if (!container) return;
  container.innerHTML = '';
  const meta = document.getElementById('absence-meta');
  if (meta) {
    meta.textContent =
      'Проверено: ' +
      (localStorage.getItem('b24_absence_check_date') || '—') +
      ' · сейчас отсутствуют: ' +
      (settings.unavailableUsers || []).length;
  }
  if (!allUsers || !allUsers.length) {
    container.innerHTML = '<p class="empty-note">Список не загружен</p>';
    return;
  }
  const list = (settings.unavailableUsers || []).map(String);
  // ✅ FIX: DocumentFragment + createElement/textContent вместо innerHTML (XSS)
  const fragment = document.createDocumentFragment();
  allUsers.forEach((u) => {
    if (String(u.ACTIVE) === 'N') return;
    const checked = list.includes(String(u.ID));
    const deptName = userDepts[u.ID] || '';

    const label = document.createElement('label');
    label.className = 'user-row';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'unavail-check';
    input.setAttribute('data-uid', String(u.ID));
    input.checked = checked;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'ur-name';
    nameSpan.textContent = (u.LAST_NAME || '') + ' ' + (u.NAME || '');

    const deptSpan = document.createElement('span');
    deptSpan.className = 'ur-dept';
    deptSpan.textContent = deptName;

    label.appendChild(input);
    label.appendChild(nameSpan);
    label.appendChild(deptSpan);
    fragment.appendChild(label);
  });
  container.appendChild(fragment);
}

function runManualAbsenceCheck() {
  const btn = document.getElementById('btn-absence-check');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Проверка...';
  }
  refreshUnavailableUsersForce(function () {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Проверить отсутствия сейчас';
    }
    renderUnavailableUsers();
    showToast('Проверка отсутствий выполнена', 'success');
  });
}

window.renderUnavailableUsers = renderUnavailableUsers;
window.runManualAbsenceCheck = runManualAbsenceCheck;
```

## src/js/logic/settings/bot.js

**Размер:** 4715 байт · **Строк:** 95 · **SHA-256:** `52acdf6b6aa296f0b02cb87450b1118f05b9efed37646883131b16c5a948c19c`

```js
// js/logic/settings/bot.js — Вкладка "Чат-бот" в панели настроек

function renderBotStatus() {
  const box = document.getElementById('bot-status-box');
  if (!box) return;
  const botId = settings.botId || localStorage.getItem('b24_bot_id') || '—';
  const chatId =
    lastBotStatus.chatId || settings.chatId || localStorage.getItem('b24_group_chat_id') || '—';
  const res = lastBotStatus.result || 'нет данных';
  const ts = lastBotStatus.ts ? new Date(lastBotStatus.ts).toLocaleTimeString('ru-RU') : '—';
  const ok = /ok/.test(res);
  const handlerUrl = getBotHandlerUrl() || '—';

  box.innerHTML = `
    <div class="bot-stat"><span class="bot-stat-label">ID бота</span><span class="bot-stat-value">${escapeHtml(String(botId))}</span></div>
    <div class="bot-stat"><span class="bot-stat-label">Последний диалог</span><span class="bot-stat-value">${escapeHtml(String(chatId))}</span></div>
    <div class="bot-stat"><span class="bot-stat-label">Последняя доставка</span><span class="bot-stat-value" style="color:${ok ? 'var(--st-success-text)' : 'var(--st-danger-text)'}">${escapeHtml(String(res))} @ ${escapeHtml(String(ts))}</span></div>
    <div class="bot-stat"><span class="bot-stat-label">Handler</span><span class="bot-stat-value text-word-break">${escapeHtml(String(handlerUrl))}</span></div>
    <div class="flex-row-sm">
      <button type="button" class="btn btn-sm btn-primary" onclick="forceCreateGroupChat()">Проверить групповой чат</button>
    </div>
  `;
}

function resetBotChat() {
  if (!confirm('Сбросить диалоги бота? Приложение создаст новые при следующем уведомлении.'))
    return;
  if (typeof resetAutoChat === 'function') {
    resetAutoChat();
  } else {
    localStorage.removeItem('b24_group_chat_id');
    Object.keys(localStorage)
      .filter(function (k) {
        return k.indexOf('b24_bot_chat_') === 0;
      })
      .forEach(function (k) {
        localStorage.removeItem(k);
      });
  }
  Object.keys(localStorage)
    .filter(function (k) {
      return k.indexOf('b24_dk_') === 0;
    })
    .forEach(function (k) {
      localStorage.removeItem(k);
    });
  const el = document.getElementById('set-chatid');
  if (el) el.value = '';
  logAction('Диалоги бота сброшены. Перезагрузка...', 'info');
  showToast('Диалоги сброшены, перезагрузка...', 'success');
  setTimeout(function () {
    location.reload();
  }, 800);
}

// Тестовая отправка. dedupeBase содержит Date.now() — это КОРРЕКТНО для теста:
// пользователь должен иметь возможность отправить тестовое сообщение повторно,
// в отличие от бизнес-уведомлений, где дедуп предотвращает спам.
function testBotSend() {
  const uid = parseInt(currentUser.ID, 10);
  logAction('Тестовая отправка (личная) пользователю ' + uid + '...', 'info');
  notifyUserViaBot(
    uid,
    'Тестовое сообщение',
    'Проверка ЛИЧНОЙ ветки чат-бота «' +
      BOT_NAME +
      '». Если вы видите это в личном чате с ботом — личная доставка работает.',
    [{ text: '📋 Открыть приложение', url: buildAppLink('view', uid, 'my_requests') }],
    function (ok) {
      renderBotStatus();
      if (ok) showToast('Личное тестовое сообщение отправлено', 'success');
      else showToast('Личная доставка не удалась — см. логи', 'error');
    },
    'test_' + uid + '_' + Date.now(),
  );

  logAction('Тестовая отправка (групповой статус)...', 'info');
  notifyGroupStatus(
    'Тест группового чата',
    'Проверка СТАТУСНОЙ доставки в общий чат «' +
      GROUP_CHAT_TITLE +
      '». Если видите это здесь — групповая доставка работает.',
    [uid],
    function (okG) {
      renderBotStatus();
      if (okG) showToast('Групповой тестовый статус отправлен', 'success');
      else showToast('Групповая доставка не удалась — см. логи', 'error');
    },
    'test_group_' + uid + '_' + Date.now(),
  );
}

window.renderBotStatus = renderBotStatus;
window.resetBotChat = resetBotChat;
window.testBotSend = testBotSend;
```

## src/js/logic/settings/core.js

**Размер:** 6817 байт · **Строк:** 149 · **SHA-256:** `3888707174f10dc67cd8e1a5f16fe269085d9b8fca02e51f05723eba4a15ace3`

```js
// js/logic/settings/core.js — Ядро панели настроек (переключение вкладок, открытие, сохранение)

var adminActiveTab = 'main';

function switchAdminTab(tab) {
  adminActiveTab = tab;
  document.querySelectorAll('.admin-tab').forEach(function (b) {
    b.classList.toggle('active', b.getAttribute('data-tab') === tab);
  });
  document.querySelectorAll('.admin-panel').forEach(function (p) {
    p.classList.toggle('active', p.getAttribute('data-panel') === tab);
  });
  if (tab === 'bot') renderBotStatus();
  if (tab === 'absence') renderUnavailableUsers();
}

function openAdminPanel() {
  if (!document.getElementById('modal-settings')) return;
  try {
    document.getElementById('set-entityid').value = settings.entityTypeId;
    document.getElementById('set-categoryid').value = settings.categoryId;
    document.getElementById('set-systemuserid').value = settings.systemUserId || 175;
    document.getElementById('set-clientid').value = settings.clientId || '';
    document.getElementById('set-clientsecret').value = settings.clientSecret || '';
    document.getElementById('set-chatid').value = settings.chatId || '';
    document.getElementById('set-botid').value = settings.botId || '';
    document.getElementById('set-bothandler').value = settings.botHandler || '';
    document.getElementById('set-absence-field').value = settings.absenceField || '';
    document.getElementById('set-absence-values').value =
      settings.absenceValues || 'отпуск,больничный,командировка';
    document.getElementById('set-deadline-red').value = settings.deadlineRedDays;
    document.getElementById('set-deadline-yellow').value = settings.deadlineYellowDays;
    renderSettingsTable();
    renderListDependencies();
    renderMappingSettings();
    renderFieldsStatus();
    renderUnavailableUsers();
    renderBotStatus();
    switchAdminTab('main');
    document.getElementById('modal-settings').style.display = 'flex';
  } catch (e) {
    console.error('Ошибка открытия настроек:', e);
    showToast('Ошибка: ' + e.message, 'error');
  }
}

// ✅ Безопасный парсинг числа с дефолтом
function safeInt(v, def) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

function saveSettings() {
  // ✅ FIX: НЕ сбрасываем объекты настроек. Собираем только то, что реально есть в DOM
  // (т.е. только из отрендеренных вкладок). Если вкладка не открывалась — её данные сохраняются.
  settings.entityTypeId = safeInt(document.getElementById('set-entityid').value, 1072);
  settings.categoryId = safeInt(document.getElementById('set-categoryid').value, 65);
  settings.systemUserId = safeInt(document.getElementById('set-systemuserid').value, 175);
  settings.clientId = document.getElementById('set-clientid').value.trim();
  settings.clientSecret = document.getElementById('set-clientsecret').value.trim();
  settings.chatId = document.getElementById('set-chatid').value.trim();
  settings.botId = document.getElementById('set-botid').value.trim();
  settings.botHandler = document.getElementById('set-bothandler').value.trim();
  settings.absenceField = document.getElementById('set-absence-field').value.trim();
  settings.absenceValues = document.getElementById('set-absence-values').value.trim();
  settings.deadlineRedDays = safeInt(document.getElementById('set-deadline-red').value, 3);
  settings.deadlineYellowDays = safeInt(document.getElementById('set-deadline-yellow').value, 7);

  // ✅ FIX: собираем только из DOM, не трогая остальные поля.
  // Роли отделов — только если таблица отрендерена.
  const shortInputs = document.querySelectorAll('.short-input');
  if (shortInputs.length > 0) {
    settings.deptShortNames = {};
    shortInputs.forEach((inp) => {
      if (inp.value.trim())
        settings.deptShortNames[inp.getAttribute('data-dept')] = inp.value.trim();
    });
  }
  const visibleChecks = document.querySelectorAll('.visible-check');
  if (visibleChecks.length > 0) {
    settings.visibleDepts = [];
    visibleChecks.forEach((chk) => {
      if (chk.checked) settings.visibleDepts.push(chk.getAttribute('data-dept'));
    });
  }
  const headSelects = document.querySelectorAll('.head-select');
  if (headSelects.length > 0) {
    settings.deptHeads = {};
    headSelects.forEach((sel) => {
      if (sel.value) settings.deptHeads[sel.getAttribute('data-dept')] = sel.value;
    });
  }
  const mgrSelects = document.querySelectorAll('.mgr-select');
  if (mgrSelects.length > 0) {
    settings.deptManagers = {};
    mgrSelects.forEach((sel) => {
      if (sel.value) settings.deptManagers[sel.getAttribute('data-dept')] = sel.value;
    });
  }
  const econChecks = document.querySelectorAll('.econ-check');
  if (econChecks.length > 0) {
    settings.econDepts = [];
    econChecks.forEach((chk) => {
      if (chk.checked) settings.econDepts.push(chk.getAttribute('data-dept'));
    });
  }

  // Связи списков — только если контейнер отрендерен
  const dirDepChecks = document.querySelectorAll('.dir-dep-check');
  if (dirDepChecks.length > 0) {
    settings.listDependencies = {};
    dirDepChecks.forEach((chk) => {
      if (chk.checked) {
        const secId = chk.getAttribute('data-sec');
        const dirId = chk.value;
        if (!settings.listDependencies[secId]) settings.listDependencies[secId] = [];
        settings.listDependencies[secId].push(dirId);
      }
    });
  }

  // Маппинг полей CRM — только если отрендерен
  const mapSelects = document.querySelectorAll('.map-select');
  if (mapSelects.length > 0) {
    settings.mapping = {};
    mapSelects.forEach((sel) => {
      if (sel.value) settings.mapping[sel.getAttribute('data-key')] = sel.value;
    });
  }

  // Отсутствия — только если отрендерены
  const unavailChecks = document.querySelectorAll('.unavail-check');
  if (unavailChecks.length > 0) {
    settings.unavailableUsers = [];
    unavailChecks.forEach((chk) => {
      if (chk.checked) settings.unavailableUsers.push(chk.getAttribute('data-uid'));
    });
  }

  logAction('Сохранение настроек...', 'info');
  // saveSettingsToBoth определена в core/init.js (hoisted в глобальный scope)
  saveSettingsToBoth();
  showToast('Настройки сохранены');
  closeModal('modal-settings');
}

window.switchAdminTab = switchAdminTab;
window.openAdminPanel = openAdminPanel;
window.saveSettings = saveSettings;
```

## src/js/logic/settings/crm.js

**Размер:** 7905 байт · **Строк:** 213 · **SHA-256:** `52e8737ebf2e9356f0d7ca979c5c9056546d2e17b05f58285b588ba05f34664d`

```js
// js/logic/settings/crm.js — Вкладка "Поля CRM"

function renderFieldsStatus() {
  const container = document.getElementById('fields-status-container');
  if (!container) return;
  container.innerHTML = '';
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
  ];
  // ✅ FIX: DocumentFragment + createElement/textContent вместо innerHTML (XSS)
  const fragment = document.createDocumentFragment();
  required.forEach((key) => {
    const code = settings.mapping[key];
    const exists = code && fieldDefs[code];

    const row = document.createElement('div');
    row.className = 'field-status-row';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'fs-name';
    nameSpan.textContent = key + ' ';
    const codeChip = document.createElement('code');
    codeChip.textContent = code || '—';
    nameSpan.appendChild(codeChip);

    const badge = document.createElement('span');
    badge.className = 'fs-badge ' + (exists ? 'ok' : 'bad');
    badge.textContent = exists ? '✓' : '✗';

    row.appendChild(nameSpan);
    row.appendChild(badge);
    fragment.appendChild(row);
  });
  container.appendChild(fragment);
}

// ✅ FIX: createField теперь использует xmlId вместо code (BX24 REST API)
function createField(key) {
  const code = settings.mapping[key];
  if (!code) {
    showToast('Для поля "' + key + '" не задан код', 'error');
    return;
  }
  if (fieldDefs[code]) {
    showToast('Поле "' + code + '" уже существует', 'info');
    return;
  }
  logAction('Создание поля: ' + code, 'info');
  BX24.callMethod(
    'crm.item.field.add',
    {
      entityTypeId: ENTITY_TYPE_ID,
      fields: {
        name: 'Тех: ' + key,
        xmlId: code,
        type: 'string',
        multiple: 'N',
        isRequired: 'N',
      },
    },
    function (res) {
      if (res.error()) {
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      } else {
        showToast('Поле создано. Обновите страницу (F5).', 'success');
      }
    },
  );
}

function autoMapFields() {
  const titleMap = {
    shortDesc: ['что нужно закупить', 'кратко'],
    amountProduct: ['сумма закупки', 'сумма товаров'],
    amountDelivery: ['доставка'],
    deadlineZakup: ['крайний срок закупки'],
    deadlinePay: ['крайний срок оплаты'],
    section: ['раздел направления', 'раздел расхода'],
    direction: ['направление расхода'],
    combinedDir: ['раздел+направление', 'раздел + направление'],
    fileInvoice: ['копия сч', 'счёт'],
    comment: ['комментарий'],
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

function renderMappingSettings() {
  const container = document.getElementById('mapping-container');
  if (!container) return;
  container.innerHTML = '';
  const fieldsToMap = [
    { key: 'shortDesc', label: 'Что закупить (Кратко)' },
    { key: 'amountProduct', label: 'Сумма товаров' },
    { key: 'amountDelivery', label: 'Сумма доставки' },
    { key: 'deadlineZakup', label: 'Крайний срок закупки' },
    { key: 'deadlinePay', label: 'Крайний срок оплаты' },
    { key: 'section', label: 'Раздел' },
    { key: 'direction', label: 'Направление' },
    { key: 'combinedDir', label: 'Раздел+Направление' },
    { key: 'fileInvoice', label: 'Копия счета' },
    { key: 'comment', label: 'Комментарий' },
    { key: 'postponeDate', label: 'Дата отложения' },
    { key: 'detailName', label: 'Детализация: Наименование' },
    { key: 'detailPurpose', label: 'Детализация: Цель' },
    { key: 'detailSupplier', label: 'Детализация: Поставщик' },
    { key: 'detailPrice', label: 'Детализация: Цена' },
    { key: 'detailQty', label: 'Детализация: Количество' },
    { key: 'detailLink', label: 'Детализация: Ссылка' },
    { key: 'manager', label: 'Менеджер отдела' },
    { key: 'deptHead', label: 'Руководитель отдела' },
    { key: 'approver', label: 'Согласующий' },
    { key: 'creator', label: 'Кто создал запрос' },
    { key: 'taskVyborSotr', label: '[Тех] ID задачи выбора сотрудника' },
    { key: 'taskSbor', label: '[Тех] ID задачи сбора' },
    { key: 'taskZagruz', label: '[Тех] ID задачи загрузки' },
    { key: 'delegateHistory', label: '[Тех] История делегирований' },
  ];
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

  fieldsToMap.forEach((f) => {
    const item = document.createElement('div');
    item.className = 'map-item';

    const label = document.createElement('label');
    label.textContent = f.label + ' ';
    const exists = settings.mapping[f.key] && fieldDefs[settings.mapping[f.key]];
    const status = document.createElement('span');
    status.className = exists ? 'ok' : 'bad';
    status.textContent = exists ? '✓' : '✗';
    label.appendChild(status);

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

    item.appendChild(label);
    item.appendChild(select);
    fragment.appendChild(item);
  });
  container.appendChild(fragment);
}

window.renderFieldsStatus = renderFieldsStatus;
window.createField = createField;
window.autoMapFields = autoMapFields;
window.renderMappingSettings = renderMappingSettings;
```

## src/js/logic/settings/deps.js

**Размер:** 1975 байт · **Строк:** 55 · **SHA-256:** `65ae81c9e1450681312cb09293147da641c6e5a0e765651b81a3c1a30532704a`

```js
// js/logic/settings/deps.js — Вкладка "Связи списков"

function renderListDependencies() {
  const container = document.getElementById('list-dependencies-container');
  if (!container) return;
  container.innerHTML = '';
  const secDef = fieldDefs[actualFields.section];
  const dirDef = fieldDefs[actualFields.direction];
  if (!secDef || !secDef.items || !dirDef || !dirDef.items) {
    container.innerHTML = '<p class="empty-note">Не найдены поля "Раздел" или "Направление"</p>';
    return;
  }
  // ✅ FIX: DocumentFragment + createElement/textContent вместо innerHTML (XSS)
  const fragment = document.createDocumentFragment();
  secDef.items.forEach((sec) => {
    const secId = String(sec.ID);
    const checkedDirs = settings.listDependencies[secId] || [];

    const block = document.createElement('div');
    block.className = 'dep-block';

    const title = document.createElement('div');
    title.className = 'dep-title';
    title.textContent = 'Раздел: ' + String(sec.VALUE || '');
    block.appendChild(title);

    const list = document.createElement('div');
    list.className = 'dep-list';

    dirDef.items.forEach((dir) => {
      const isChecked = checkedDirs.includes(String(dir.ID));
      const label = document.createElement('label');
      label.className = 'dep-chip' + (isChecked ? ' selected' : '');

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'dir-dep-check';
      input.setAttribute('data-sec', secId);
      input.value = String(dir.ID);
      input.checked = isChecked;

      const text = document.createTextNode(String(dir.VALUE || ''));

      label.appendChild(input);
      label.appendChild(text);
      list.appendChild(label);
    });

    block.appendChild(list);
    fragment.appendChild(block);
  });
  container.appendChild(fragment);
}

window.renderListDependencies = renderListDependencies;
```

## src/js/logic/settings/roles.js

**Размер:** 4847 байт · **Строк:** 125 · **SHA-256:** `a457f2a3f50eaec2ed88fa5962562dde08072b32c0364908c77ab3870bbca2c8`

```js
// js/logic/settings/roles.js — Вкладка "Роли отделов"

function renderSettingsTable() {
  const tbody = document.querySelector('#dept-roles-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (!departments || !allUsers) {
    tbody.innerHTML = '<tr><td colspan="6">Данные не загружены</td></tr>';
    return;
  }
  // ✅ FIX: DocumentFragment + createElement/textContent вместо innerHTML с пользовательскими данными (XSS)
  const fragment = document.createDocumentFragment();
  departments.forEach((d) => {
    const isEcon = settings.econDepts.includes(String(d.ID));
    const isVisible = settings.visibleDepts.includes(String(d.ID));
    const manualHead = settings.deptHeads[d.ID] || '';
    const manualMgr = settings.deptManagers[d.ID] || '';
    const shortName = settings.deptShortNames[d.ID] || '';
    const autoHeadId = d.UF_HEAD;
    const autoHeadName = autoHeadId ? userNames[autoHeadId] || 'Сотрудник' : null;

    const tr = document.createElement('tr');

    // ── Отдел (d.NAME + авто-руководитель из Б24) ──
    const tdName = document.createElement('td');
    tdName.className = 'dept-name';
    tdName.appendChild(document.createTextNode(String(d.NAME || '')));
    if (autoHeadName) {
      tdName.appendChild(document.createTextNode(' '));
      const span = document.createElement('span');
      span.className = 'dept-auto';
      span.textContent = 'Б24: ' + autoHeadName;
      tdName.appendChild(span);
    }
    tr.appendChild(tdName);

    // ── Краткое имя ──
    const tdShort = document.createElement('td');
    const inpShort = document.createElement('input');
    inpShort.type = 'text';
    inpShort.className = 'short-input';
    inpShort.setAttribute('data-dept', String(d.ID));
    inpShort.value = shortName;
    tdShort.appendChild(inpShort);
    tr.appendChild(tdShort);

    // ── Выводить ──
    const tdVisible = document.createElement('td');
    tdVisible.className = 'tc';
    const chkVisible = document.createElement('input');
    chkVisible.type = 'checkbox';
    chkVisible.className = 'visible-check';
    chkVisible.setAttribute('data-dept', String(d.ID));
    chkVisible.checked = isVisible;
    tdVisible.appendChild(chkVisible);
    tr.appendChild(tdVisible);

    // ── Руководитель (ФИО сотрудников через textContent) ──
    const tdHead = document.createElement('td');
    const selHead = document.createElement('select');
    selHead.className = 'head-select';
    selHead.setAttribute('data-dept', String(d.ID));
    const optEmptyHead = document.createElement('option');
    optEmptyHead.value = '';
    optEmptyHead.textContent = '-- Не выбран --';
    selHead.appendChild(optEmptyHead);
    allUsers.forEach((u) => {
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent = (u.LAST_NAME || '') + ' ' + (u.NAME || '');
      if (String(manualHead) === String(u.ID)) opt.selected = true;
      selHead.appendChild(opt);
    });
    tdHead.appendChild(selHead);
    tr.appendChild(tdHead);

    // ── Менеджер по умолчанию ──
    const tdMgr = document.createElement('td');
    const selMgr = document.createElement('select');
    selMgr.className = 'mgr-select';
    selMgr.setAttribute('data-dept', String(d.ID));
    const optEmptyMgr = document.createElement('option');
    optEmptyMgr.value = '';
    optEmptyMgr.textContent = '-- Не выбран --';
    selMgr.appendChild(optEmptyMgr);
    allUsers.forEach((u) => {
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent = (u.LAST_NAME || '') + ' ' + (u.NAME || '');
      if (String(manualMgr) === String(u.ID)) opt.selected = true;
      selMgr.appendChild(opt);
    });
    tdMgr.appendChild(selMgr);
    tr.appendChild(tdMgr);

    // ── Экономисты? ──
    const tdEcon = document.createElement('td');
    tdEcon.className = 'tc';
    const chkEcon = document.createElement('input');
    chkEcon.type = 'checkbox';
    chkEcon.className = 'econ-check';
    chkEcon.setAttribute('data-dept', String(d.ID));
    chkEcon.checked = isEcon;
    tdEcon.appendChild(chkEcon);
    tr.appendChild(tdEcon);

    fragment.appendChild(tr);
  });
  tbody.appendChild(fragment);
}

function autoFillHeadsFromB24() {
  let filled = 0;
  departments.forEach((d) => {
    if (d.UF_HEAD && !settings.deptHeads[d.ID]) {
      settings.deptHeads[d.ID] = String(d.UF_HEAD);
      filled++;
    }
  });
  showToast('Заполнено: ' + filled, 'success');
  renderSettingsTable();
}

window.renderSettingsTable = renderSettingsTable;
window.autoFillHeadsFromB24 = autoFillHeadsFromB24;
```

## src/js/ui/dragdrop.js

**Размер:** 2263 байт · **Строк:** 57 · **SHA-256:** `f5d72a8e546853f78a39ea1db1efb2ba2a51155bdd6a7de0af7d4d124fa6edd1`

```js
// js/ui/dragdrop.js — Drag & Drop для карточек
let dragSrcEl = null;

function handleDragStart(e) {
  if (currentSort !== 'default') {
    showToast('Сбросьте сортировку в "По умолчанию", чтобы менять порядок вручную', 'info');
    return;
  }
  dragSrcEl = this;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', this.getAttribute('data-id'));
  this.classList.add('dragging');
}

// ✅ FIX: добавлен класс .drag-over при dragover для визуальной обратной связи
function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.note-card').forEach((c) => c.classList.remove('drag-over'));
  if (this !== dragSrcEl) {
    this.classList.add('drag-over');
  }
  return false;
}

// ✅ FIX: сдвиг targetIdx при srcIdx < targetIdx, чтобы карточка вставала в правильную позицию
function handleDrop(e) {
  e.stopPropagation();
  if (dragSrcEl !== this) {
    const srcId = parseInt(dragSrcEl.getAttribute('data-id'));
    const targetId = parseInt(this.getAttribute('data-id'));
    const container = document.getElementById('app-container');
    const cards = Array.from(container.querySelectorAll('.note-card'));
    if (customOrder.length === 0) {
      cards.forEach((c) => customOrder.push(parseInt(c.getAttribute('data-id'))));
    }
    const srcIdx = customOrder.indexOf(srcId);
    let targetIdx = customOrder.indexOf(targetId);
    if (srcIdx !== -1 && targetIdx !== -1) {
      customOrder.splice(srcIdx, 1);
      // ✅ FIX: если перемещаем элемент вниз по списку, индекс цели сдвигается на 1
      if (srcIdx < targetIdx) {
        targetIdx--;
      }
      customOrder.splice(targetIdx, 0, srcId);
    }
    localStorage.setItem('purchase_custom_order_1088', JSON.stringify(customOrder));
    render();
  }
  return false;
}

// ✅ FIX: очистка всех drag-классов при dragend
function handleDragEnd(e) {
  this.classList.remove('dragging');
  document.querySelectorAll('.note-card').forEach((c) => c.classList.remove('drag-over'));
}
```

## src/js/ui/forms/positions.js

**Размер:** 12522 байт · **Строк:** 283 · **SHA-256:** `9599ad5ae4030d8794734dbd7b3829fbe74000bbdc74da5a879d220d79bf16c9`

```js
// js/ui/forms/positions.js — Карточки позиций закупки

const ICON_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
function renderEmptyState() {
  const container = document.getElementById('purchase-items-container');
  if (!container) return;
  if (container.querySelector('.pos-card')) {
    const es = container.querySelector('.pos-empty');
    if (es) es.remove();
    return;
  }
  if (container.querySelector('.pos-empty')) return;
  const div = document.createElement('div');
  div.className = 'pos-empty';
  div.innerHTML =
    '<b>Детализация необязательна</b>Можно сохранить запрос без позиций, либо добавить их вручную или «Выбрать из прошлых».';
  container.appendChild(div);
}

function removeDetailRow(btn) {
  const card = btn.closest('.pos-card');
  if (card) card.remove();
  updatePositionNumbers();
  calculateAllTotals();
  renderEmptyState();
  maybeAutoFillShortDesc();
}

function updatePositionNumbers() {
  document.querySelectorAll('#purchase-items-container .pos-card').forEach(function (card, idx) {
    const num = card.querySelector('.pos-num');
    if (num) num.textContent = 'Позиция ' + (idx + 1);
  });
}

function updateLinkBtnState(card) {
  if (!card) return;
  const linkEl = card.querySelector('.det-link') || card.querySelector('.data-det-link');
  const btn = card.querySelector('.btn-link-action');
  if (!btn) return;
  const has = linkEl && String(linkEl.value || '').trim();
  btn.classList.toggle('has-link', !!has);
  const txt = btn.querySelector('.bl-txt');
  if (txt) txt.textContent = has ? 'Изменить ссылку' : 'Добавить ссылку';
}

function addDetailRow(data) {
  data = data || {};
  const container = document.getElementById('purchase-items-container');
  const es = container.querySelector('.pos-empty');
  if (es) es.remove();

  const details = document.createElement('details');
  details.className = 'pos-card';
  details.open = true;

  const nameVal = data.name || '';
  const linkVal = data.link || '';
  const qtyVal = data.qty || '';
  const priceVal = data.price || '';
  const supplierVal = data.supplier || '';
  const articleVal = data.article || '';
  const purposeVal = data.purpose || '';
  const noteVal = data.note || '';

  const totalVal = parseFloat(priceVal) * parseFloat(qtyVal) || 0;
  const totalTxt = totalVal > 0 ? totalVal.toFixed(2) + ' ₽' : '0.00 ₽';

  const hasExtra = !!(supplierVal || articleVal || noteVal);

  const purposeChips = _topPurposes.length
    ? '<div class="chip-row"><span class="chip-hint">Частые варианты</span>' +
      _topPurposes
        .map(function (p) {
          return `<span class="chip" data-val="${escapeHtml(p)}" onclick="applyChip(this)">${escapeHtml(p)}</span>`;
        })
        .join('') +
      '</div>'
    : '';

  const supplierChips = _topSuppliers.length
    ? '<div class="chip-row"><span class="chip-hint">Частые поставщики</span>' +
      _topSuppliers
        .map(function (p) {
          return `<span class="chip" data-val="${escapeHtml(p)}" onclick="applyChip(this)">${escapeHtml(p)}</span>`;
        })
        .join('') +
      '</div>'
    : '';

  details.innerHTML = `
    <summary class="pos-head">
      <span class="pos-chev"></span>
      <span class="pos-num">Позиция</span>
      <span class="pos-preview ${nameVal ? '' : 'empty'}">${escapeHtml(nameVal || 'Без названия')}</span>
      <span class="pos-total">${totalTxt}</span>
      <button type="button" class="pos-del" title="Удалить позицию" onclick="event.preventDefault(); event.stopPropagation(); removeDetailRow(this);">&times;</button>
    </summary>
    <div class="pos-body">
      <div class="pos-main">
        <div class="form-group pg-name">
          <label>Наименование</label>
          <input type="text" class="det-name" value="${escapeHtml(nameVal)}" placeholder="Что закупаем"
            oninput="onDetNameInput(this)" onblur="smartParseItemLine(this); hideSuggestions();" onpaste="handleItemsPaste(event)">
        </div>
        <div class="form-group pg-purpose">
          <label>Цель использования</label>
          <input type="text" class="det-purpose" value="${escapeHtml(purposeVal)}" placeholder="">
          ${purposeChips}
        </div>
        <div class="form-group pg-price">
          <label>Цена с НДС</label>
          <div class="unit-input">
            <input type="number" class="det-price" step="0.01" placeholder="0.00" value="${escapeHtml(String(priceVal))}" oninput="calculateRowTotal(this)">
            <span class="unit">₽</span>
          </div>
        </div>
        <div class="form-group pg-qty">
          <label>Кол-во</label>
          <div class="unit-input">
            <input type="number" class="det-qty" step="1" placeholder="0" value="${escapeHtml(String(qtyVal))}" oninput="calculateRowTotal(this)">
            <span class="unit">шт.</span>
          </div>
        </div>
        <div class="pg-actions">
          <button type="button" class="btn-link-action ${linkVal ? 'has-link' : ''}" 
            onclick="openAiParseModal(this)"
            style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border:1px solid var(--border-light,rgba(0,0,0,0.06));border-radius:var(--radius-btn,12px);background:var(--bg-card,#fff);color:var(--brand,#003594);font-size:var(--text-sm,14px);font-weight:600;cursor:pointer;transition:all 0.15s ease;">
            <span class="bl-txt">${linkVal ? 'Изменить ссылку' : 'Добавить ссылку'}</span>
          </button>
          <button type="button" class="btn-icon-link" title="Открыть ссылку" data-url="${escapeHtml(linkVal)}" 
            onclick="openLink(this)" ${linkVal ? '' : 'disabled'}
            style="display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:50%;border:1px solid var(--border-light,rgba(0,0,0,0.06));background:var(--bg-subtle,#f8fafc);color:var(--text-muted,#64748b);cursor:pointer;transition:all 0.15s ease;${linkVal ? '' : 'opacity:0.4;cursor:not-allowed;'}">
            ${ICON_LINK}
          </button>
        </div>
        <input type="url" class="det-link link-hidden" value="${escapeHtml(linkVal)}">
      </div>
      <details class="pos-extra"${hasExtra ? ' open' : ''}>
        <summary>Дополнительно: поставщик, артикул, примечание</summary>
        <div class="pos-grid">
          <div class="form-group pg-supplier">
            <label>Поставщик</label>
            <input type="text" class="det-supplier" value="${escapeHtml(supplierVal)}" placeholder="Например: Ozon">
            ${supplierChips}
          </div>
          <div class="form-group pg-article">
            <label>Артикул</label>
            <input type="text" class="det-article" value="${escapeHtml(articleVal)}" placeholder="">
          </div>
          <div class="form-group pg-note">
            <label>Примечание</label>
            <input type="text" class="det-note" value="${escapeHtml(noteVal)}" placeholder="">
          </div>
        </div>
      </details>
    </div>`;

  container.appendChild(details);
  updatePositionNumbers();
  renderEmptyState();
}

function calculateRowTotal(input) {
  const card = input.closest('.pos-card');
  const price = parseFloat(card.querySelector('.det-price').value) || 0;
  const qty = parseFloat(card.querySelector('.det-qty').value) || 0;
  const total = price * qty;
  const txt = total > 0 ? total.toFixed(2) + ' ₽' : '0.00 ₽';
  const head = card.querySelector('.pos-total');
  if (head) head.textContent = txt;
  const readout = card.querySelector('.det-total');
  if (readout) readout.textContent = txt;
  calculateAllTotals();
}

function calculateAllTotals() {
  let sum = 0;
  document.querySelectorAll('.pos-card').forEach(function (card) {
    const price = parseFloat(card.querySelector('.det-price').value) || 0;
    const qty = parseFloat(card.querySelector('.det-qty').value) || 0;
    sum += price * qty;
  });
  const amountInput = document.getElementById('create-amount-product');
  amountInput.value = sum > 0 ? sum.toFixed(2) : '';
  updateHeaderSum();
  if (createStep === 3) renderCreateSummary();
}

function updateHeaderSum() {
  const el = document.getElementById('create-header-sum');
  if (!el) return;
  const sum = parseFloat(document.getElementById('create-amount-product').value) || 0;
  el.innerText =
    sum.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
  el.classList.toggle('hidden', sum <= 0);
}

function addDataDetailRow() {
  const tr = document.createElement('tr');
  tr.innerHTML =
    `<td><input type="text" class="data-det-name"></td>` +
    `<td><input type="text" class="data-det-purpose"></td>` +
    `<td><input type="number" class="data-det-price" step="0.01" oninput="calculateDataRowTotal(this)"></td>` +
    `<td><input type="number" class="data-det-qty" step="1" oninput="calculateDataRowTotal(this)"></td>` +
    `<td><input type="text" class="data-det-total" readonly></td>` +
    `<td><input type="text" class="data-det-supplier"></td>` +
    `<td><input type="url" class="data-det-link"></td>` +
    `<td class="text-center" style="text-align:center;"><button type="button" class="btn-remove-row" onclick="this.closest('tr').remove();">&times;</button></td>`;
  document.getElementById('data-detail-tbody').appendChild(tr);
}

function calculateDataRowTotal(input) {
  const tr = input.closest('tr');
  const price = parseFloat(tr.querySelector('.data-det-price').value) || 0;
  const qty = parseFloat(tr.querySelector('.data-det-qty').value) || 0;
  tr.querySelector('.data-det-total').value = price * qty > 0 ? (price * qty).toFixed(2) : '';
}

function updateFileName(input) {
  const display = document.getElementById('file-name-display');
  if (!display) return;
  if (input.files && input.files.length) {
    display.innerText = '✅ Выбран: ' + input.files[0].name;
    display.style.color = '#10b981';
  } else {
    display.innerText = 'Нажмите, чтобы выбрать файл';
    display.style.color = '#0f172a';
  }
}

function openLink(btn) {
  // 🆕 Проверка: если кнопка disabled или URL пустой — ничего не делаем
  if (btn.disabled) return;
  const url = btn.dataset.url;
  if (!url || !url.trim()) return;
  window.open(url, '_blank', 'noopener');
}

function initResizableTable(tableId) {
  const table = document.getElementById(tableId);
  if (!table) return;
  const ths = table.querySelectorAll('thead th');
  ths.forEach(function (th, idx) {
    if (idx === ths.length - 1) return;
    if (th.querySelector('.resize-handle')) return;
    const handle = document.createElement('div');
    handle.className = 'resize-handle';
    th.appendChild(handle);
    handle.addEventListener('mousedown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      handle.classList.add('active');
      const startX = e.pageX,
        startWidth = th.offsetWidth;
      function onMove(ev) {
        th.style.width = Math.max(60, startWidth + (ev.pageX - startX)) + 'px';
      }
      function onUp() {
        handle.classList.remove('active');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  });
}

window.renderEmptyState = renderEmptyState;
window.removeDetailRow = removeDetailRow;
window.updatePositionNumbers = updatePositionNumbers;
window.updateLinkBtnState = updateLinkBtnState;
window.addDetailRow = addDetailRow;
window.calculateRowTotal = calculateRowTotal;
window.calculateAllTotals = calculateAllTotals;
window.updateHeaderSum = updateHeaderSum;
window.addDataDetailRow = addDataDetailRow;
window.calculateDataRowTotal = calculateDataRowTotal;
window.updateFileName = updateFileName;
window.openLink = openLink;
window.initResizableTable = initResizableTable;
```

## src/js/ui/forms/smart-parse.js

**Размер:** 4552 байт · **Строк:** 121 · **SHA-256:** `c0125170ffd5d03d1b8113fcb6c92e93e6f41d66cb80e94240581d531e22ba67`

```js
// js/ui/forms/smart-parse.js — Умный парсинг строки и вставка из Excel/Word

// ✅ Флаг массовой вставки — отключает подсказки во время обработки
let _batchPaste = false;

function smartParseItemLine(input) {
  const raw = input.value.trim();
  if (!raw) return;
  // ✅ FIX: проверка на null — input может быть вне .pos-card (например, в таблице детализации)
  const card = input.closest('.pos-card');
  if (!card) return;

  let name = raw;
  const qtyMatch = raw.match(/(\d+)\s*(шт\.?|ед\.?|упак\.?|коробк|компл\.?)/i);
  const priceMatch = raw.match(/(?:по\s*)?(\d[\d\s]*[.,]?\d*)\s*(?:р\.?|руб\.?|₽)/i);
  if (qtyMatch) {
    const cur = card.querySelector('.det-qty');
    if (cur && !cur.value) cur.value = qtyMatch[1];
    name = name.replace(qtyMatch[0], '').trim();
  }
  if (priceMatch) {
    const cur = card.querySelector('.det-price');
    if (cur && !cur.value) cur.value = priceMatch[1].replace(/\s/g, '').replace(',', '.');
    name = name.replace(priceMatch[0], '').trim();
  }
  name = name
    .replace(/\s{2,}/g, ' ')
    .replace(/[,\s]+$/g, '')
    .trim();
  if (name) input.value = name;
  calculateRowTotal(input);
  maybeAutoFillShortDesc();
}

function maybeAutoFillShortDesc() {
  const sd = document.getElementById('create-short-desc');
  if (!sd) return;
  const names = Array.from(document.querySelectorAll('.pos-card .det-name'))
    .map(function (i) {
      return i.value.trim();
    })
    .filter(Boolean);
  if (!names.length) return;
  const auto = names[0] + (names.length > 1 ? ' и ещё ' + (names.length - 1) + ' поз.' : '');
  if (!sd.value.trim() || sd.dataset.autofilled === '1') {
    sd.value = auto;
    sd.dataset.autofilled = '1';
  }
}

// ✅ Вспомогательная функция: корректно ставит/снимает класс .filled
function updateFilledState(card) {
  if (!card) return;
  const hasData = ['.det-name', '.det-price', '.det-qty', '.det-supplier'].some(function (sel) {
    const el = card.querySelector(sel);
    return el && String(el.value || '').trim();
  });
  card.classList.toggle('filled', hasData);
}

function handleItemsPaste(e) {
  const input = e.target.closest('.det-name');
  if (!input) return;
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if (!text) return;
  const lines = text
    .split(/\r?\n/)
    .map(function (l) {
      return l.trim();
    })
    .filter(Boolean);
  const hasTabs = /\t/.test(text);
  const multiLine = lines.length > 1;
  if (!hasTabs && !multiLine) return;
  e.preventDefault();
  const container = document.getElementById('purchase-items-container');
  const emptyCard = container.querySelector('.pos-card:not(.filled)');

  // ✅ FIX: флаг массовой вставки — отключает showSuggestions
  _batchPaste = true;
  try {
    lines.forEach(function (line, idx) {
      const cols = line.split(/\t/).map(function (c) {
        return c.trim();
      });
      let target;
      if (idx === 0 && emptyCard) {
        target = emptyCard;
      } else {
        addDetailRow();
        target = container.querySelector('.pos-card:last-child');
      }
      // ✅ FIX: корректно ставим .filled
      updateFilledState(target);
      if (cols.length >= 3) {
        const nameEl = target.querySelector('.det-name');
        const priceEl = target.querySelector('.det-price');
        const qtyEl = target.querySelector('.det-qty');
        if (nameEl) nameEl.value = cols[0];
        if (priceEl) priceEl.value = (cols[1] || '').replace(/[^\d.,]/g, '').replace(',', '.');
        if (qtyEl) qtyEl.value = (cols[2] || '').replace(/[^\d]/g, '');
      } else if (cols.length === 2) {
        const nameEl = target.querySelector('.det-name');
        const qtyEl = target.querySelector('.det-qty');
        if (nameEl) nameEl.value = cols[0];
        if (qtyEl) qtyEl.value = (cols[1] || '').replace(/[^\d]/g, '');
      } else {
        const nameEl = target.querySelector('.det-name');
        if (nameEl) nameEl.value = cols[0];
      }
      onDetNameInput(target.querySelector('.det-name'));
    });
  } finally {
    _batchPaste = false;
  }
  showToast('Добавлено позиций: ' + lines.length, 'success');
}

window.smartParseItemLine = smartParseItemLine;
window.maybeAutoFillShortDesc = maybeAutoFillShortDesc;
window.handleItemsPaste = handleItemsPaste;
```

## src/js/ui/forms/submit.js

**Размер:** 13278 байт · **Строк:** 317 · **SHA-256:** `07cfb3a33bb8dfcecbe513c6943cc95b52f5f5fcceec85df0746ffefcc9ddfbc`

```js
// js/ui/forms/submit.js — Отправка форм на сервер (create, data, edit-amount, upload)

function submitCreateRequest(e) {
  e.preventDefault();
  if (!validateCreateStep(1)) {
    goCreateStep(1, 'back');
    return;
  }
  if (!validateCreateStep(2)) {
    goCreateStep(2, 'back');
    return;
  }
  const btn = document.getElementById('btn-save-create');
  if (btn.disabled) return;
  btn.disabled = true;
  btn.innerText = 'Создание...';
  logAction('Начало создания запроса...', 'info');

  const editId = document.getElementById('edit-item-id').value;
  const deadline = document.getElementById('create-deadline').value;
  const deptId = document.getElementById('create-dept').value;
  const shortDesc = document.getElementById('create-short-desc').value;
  const amountProduct = document.getElementById('create-amount-product').value;
  const section = document.getElementById('create-section').value;
  const direction = document.getElementById('create-direction').value;
  const secText =
    document.getElementById('create-section').options[
      document.getElementById('create-section').selectedIndex
    ]?.text || '';
  const dirText =
    document.getElementById('create-direction').options[
      document.getElementById('create-direction').selectedIndex
    ]?.text || '';
  let combinedText = '';
  if (secText && dirText) combinedText = `${secText} / ${dirText}`;
  else if (secText) combinedText = secText;

  const cards = document.querySelectorAll('.pos-card');
  const arrNames = [],
    arrPurposes = [],
    arrPrices = [],
    arrQtys = [],
    arrLinks = [],
    arrSuppliers = [],
    arrArticles = [],
    arrNotes = [];
  let hasDetails = false;
  cards.forEach((card) => {
    const n = card.querySelector('.det-name').value.trim();
    const l = card.querySelector('.det-link').value.trim();
    const q = card.querySelector('.det-qty').value.trim();
    const pr = card.querySelector('.det-price').value.trim();
    const s = card.querySelector('.det-supplier').value.trim();
    const art = card.querySelector('.det-article')
      ? card.querySelector('.det-article').value.trim()
      : '';
    const p = card.querySelector('.det-purpose').value.trim();
    const note = card.querySelector('.det-note')
      ? card.querySelector('.det-note').value.trim()
      : '';
    if (n || l || q || pr || s || art || p || note) {
      arrNames.push(n);
      arrLinks.push(l);
      arrQtys.push(q);
      // ✅ FIX: нормализация цены через parseAmount + isFinite
      const parsedPrice = parseAmount(pr);
      const safePrice = Number.isFinite(parsedPrice) ? parsedPrice : 0;
      arrPrices.push(pr !== '' ? `${safePrice}|RUB` : '0|RUB');
      arrSuppliers.push(s);
      if (actualFields.detailArticle) arrArticles.push(art);
      if (actualFields.detailNote) arrNotes.push(note);
      arrPurposes.push(p);
      hasDetails = true;
    }
  });

  const shortDept =
    settings.deptShortNames[deptId] || departments.find((d) => d.ID == deptId)?.NAME || 'Отдел';
  const dateStr = new Date().toLocaleDateString('ru-RU');
  const fields = {
    categoryId: currentCategoryId,
    [actualFields.shortDesc]: shortDesc,
    [actualFields.deadlineZakup]: deadline,
    [actualFields.dept]: deptId,
    [actualFields.creator]: currentUser.ID,
    // ✅ FIX: нормализация суммы через parseAmount + isFinite
    [actualFields.amountProduct]: amountProduct
      ? Number.isFinite(parseAmount(amountProduct))
        ? parseAmount(amountProduct)
        : 0
      : 0,
  };
  if (section) fields[actualFields.section] = section;
  if (direction) fields[actualFields.direction] = direction;
  if (actualFields.combinedDir && combinedText) fields[actualFields.combinedDir] = combinedText;
  if (hasDetails) {
    fields[actualFields.detailName] = arrNames;
    fields[actualFields.detailPurpose] = arrPurposes;
    fields[actualFields.detailPrice] = arrPrices;
    fields[actualFields.detailQty] = arrQtys;
    fields[actualFields.detailLink] = arrLinks;
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = arrSuppliers;
    if (actualFields.detailArticle && arrArticles.length)
      fields[actualFields.detailArticle] = arrArticles;
    if (actualFields.detailNote && arrNotes.length) fields[actualFields.detailNote] = arrNotes;
  } else {
    fields[actualFields.detailName] = [];
    fields[actualFields.detailPurpose] = [];
    fields[actualFields.detailPrice] = [];
    fields[actualFields.detailQty] = [];
    fields[actualFields.detailLink] = [];
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = [];
  }

  const restoreBtn = () => {
    btn.disabled = false;
    btn.innerText = 'Сохранить';
  };

  if (editId) {
    const oldItem = items.find((i) => i.id == editId);
    const createdDate = oldItem
      ? new Date(oldItem.createdTime).toLocaleDateString('ru-RU')
      : dateStr;
    fields.title = `Закупка №${editId} отделом ${shortDept} от ${createdDate}`;
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: editId, fields: fields },
      (res) => {
        if (res.error()) {
          logAction('Ошибка редактирования: ' + getApiErrorMessage(res), 'error');
          showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
          restoreBtn();
        } else {
          logAction('Закупка обновлена', 'success');
          showToast('Закупка обновлена');
          closeModal('modal-create');
          invalidateSuggestions();
          restoreBtn();
          loadAllData();
        }
      },
    );
  } else {
    fields.title = `Закупка отделом ${shortDept} от ${dateStr}`;
    // ✅ FIX: xmlId с рандомом для защиты от коллизий при параллельном создании
    fields.xmlId = isTestMode
      ? 'TEST_APP_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
      : 'APP_PURCHASE_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    BX24.callMethod('crm.item.add', { entityTypeId: ENTITY_TYPE_ID, fields: fields }, (res) => {
      if (res.error()) {
        logAction('Ошибка создания: ' + getApiErrorMessage(res), 'error');
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
        restoreBtn();
      } else {
        const newId = res.data().item.id;
        const finalTitle = `Закупка №${newId} отделом ${shortDept} от ${dateStr}`;
        BX24.callMethod(
          'crm.item.update',
          { entityTypeId: ENTITY_TYPE_ID, id: newId, fields: { title: finalTitle } },
          () => {
            restoreBtn();
            logAction('Запрос создан ID: ' + newId, 'success');
            showToast('Запрос создан');
            closeModal('modal-create');
            invalidateSuggestions();
            loadAllData();
            if (isTestMode && currentScenario !== 'none') {
              setTimeout(() => {
                const createdItem = items.find((i) => i.id === newId);
                if (createdItem) runScenarioAfterCreate(newId);
              }, 1500);
            }
          },
        );
      }
    });
  }
}

function submitData(e) {
  e.preventDefault();
  const id = document.getElementById('data-id').value;
  const amountProduct = document.getElementById('data-amount-product').value;
  const amountDelivery = document.getElementById('data-amount-delivery').value;
  const rows = document.querySelectorAll('#data-detail-tbody tr');
  const arrNames = [],
    arrPurposes = [],
    arrPrices = [],
    arrQtys = [],
    arrLinks = [],
    arrSuppliers = [];
  let hasDetails = false;
  rows.forEach((tr) => {
    const n = tr.querySelector('.data-det-name').value.trim();
    const p = tr.querySelector('.data-det-purpose').value.trim();
    const pr = tr.querySelector('.data-det-price').value.trim();
    const q = tr.querySelector('.data-det-qty').value.trim();
    const l = tr.querySelector('.data-det-link').value.trim();
    const s = tr.querySelector('.data-det-supplier').value.trim();
    if (n || p || q || l || pr || s) {
      arrNames.push(n);
      arrPurposes.push(p);
      // ✅ FIX: нормализация цены через parseAmount + isFinite
      const parsedPrice = parseAmount(pr);
      const safePrice = Number.isFinite(parsedPrice) ? parsedPrice : 0;
      arrPrices.push(pr !== '' ? `${safePrice}|RUB` : '0|RUB');
      arrQtys.push(q);
      arrLinks.push(l);
      arrSuppliers.push(s);
      hasDetails = true;
    }
  });

  const targetStageId = getStageIdByName('согласование');
  const fields = {
    // ✅ FIX: нормализация суммы через parseAmount + isFinite
    [actualFields.amountProduct]: amountProduct
      ? Number.isFinite(parseAmount(amountProduct))
        ? parseAmount(amountProduct)
        : 0
      : 0,
  };
  if (amountDelivery) {
    const parsedDelivery = parseAmount(amountDelivery);
    fields[actualFields.amountDelivery] = Number.isFinite(parsedDelivery) ? parsedDelivery : 0;
  }
  if (hasDetails) {
    fields[actualFields.detailName] = arrNames;
    fields[actualFields.detailPurpose] = arrPurposes;
    fields[actualFields.detailPrice] = arrPrices;
    fields[actualFields.detailQty] = arrQtys;
    fields[actualFields.detailLink] = arrLinks;
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = arrSuppliers;
  } else {
    fields[actualFields.detailName] = [];
    fields[actualFields.detailPurpose] = [];
    fields[actualFields.detailPrice] = [];
    fields[actualFields.detailQty] = [];
    fields[actualFields.detailLink] = [];
    if (actualFields.detailSupplier && fieldDefs[actualFields.detailSupplier])
      fields[actualFields.detailSupplier] = [];
  }

  const curItem = items.find((i) => i.id == id);
  const curStage = curItem ? spStages[curItem.stageId] : null;
  const curName = curStage ? curStage.name.toLowerCase().replace(/ё/g, 'е') : '';
  const onApproval = curName.includes('согласование') && !curName.includes('обработка');
  if (!onApproval && targetStageId) fields.stageId = targetStageId;

  logAction('Сохранение данных расчета...', 'info');
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
    (res) => {
      if (res.error()) {
        logAction('Ошибка сохранения: ' + getApiErrorMessage(res), 'error');
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      } else {
        logAction('Данные сохранены', 'success');
        const item = items.find((i) => i.id == id);
        if (!onApproval) {
          const taskSborId = item ? item[actualFields.taskSbor] : null;
          if (taskSborId && String(taskSborId).match(/^\d+$/)) {
            BX24.callMethod(
              'tasks.task.update',
              { taskId: parseInt(taskSborId), fields: { STATUS: 5 } },
              (trRes) => {
                if (trRes.error())
                  logAction(
                    'Ошибка завершения задачи сбора: ' + getApiErrorMessage(trRes),
                    'error',
                  );
                else logAction('Задача сбора завершена', 'success');
              },
            );
          }
        }
        try {
          if (item) {
            // ✅ FIX: нормализация сумм при обновлении локального объекта
            const parsedProd = parseAmount(amountProduct);
            item[actualFields.amountProduct] = Number.isFinite(parsedProd) ? parsedProd : 0;
            if (amountDelivery) {
              const parsedDel = parseAmount(amountDelivery);
              item[actualFields.amountDelivery] = Number.isFinite(parsedDel) ? parsedDel : 0;
            }
            if (!onApproval && targetStageId) item.stageId = targetStageId;
            const headId = resolveDeptHeadId(item, true);
            if (headId) {
              if (onApproval) {
                logAction(`Уведомление об изменении данных → ID ${headId}`, 'info');
                notifyDataChangedOnApproval(headId, item);
              } else {
                logAction(`Уведомление о согласовании → ID ${headId}`, 'info');
                notifyApprovalNeeded(headId, item);
                groupStatusNotify(item, 'sent_to_approval');
              }
            } else logAction('Не удалось определить руководителя', 'error');
          }
        } catch (e) {
          logAction('Ошибка уведомления: ' + e.message, 'error');
        }
        showToast('Данные сохранены');
        closeModal('modal-data');
        invalidateSuggestions();
        loadAllData();
      }
    },
  );
}

window.submitCreateRequest = submitCreateRequest;
window.submitData = submitData;
```

## src/js/ui/forms/suggestions.js

**Размер:** 10034 байт · **Строк:** 290 · **SHA-256:** `8681608c9adaa2444b356047c671c7469decb99ce3b906bb90562d1403f0d258`

```js
// js/ui/forms/suggestions.js — Автоподсказки из кэша закупок

let _itemSuggestions = null;
let _topPurposes = [];
let _topSuppliers = [];

function buildItemSuggestions() {
  if (_itemSuggestions) return _itemSuggestions;
  const map = new Map();
  (items || []).forEach(function (it) {
    const names = Array.isArray(it[actualFields.detailName])
      ? it[actualFields.detailName]
      : it[actualFields.detailName]
        ? [it[actualFields.detailName]]
        : [];
    const purposes = Array.isArray(it[actualFields.detailPurpose])
      ? it[actualFields.detailPurpose]
      : it[actualFields.detailPurpose]
        ? [it[actualFields.detailPurpose]]
        : [];
    const prices = Array.isArray(it[actualFields.detailPrice])
      ? it[actualFields.detailPrice]
      : it[actualFields.detailPrice]
        ? [it[actualFields.detailPrice]]
        : [];
    const qtys = Array.isArray(it[actualFields.detailQty])
      ? it[actualFields.detailQty]
      : it[actualFields.detailQty]
        ? [it[actualFields.detailQty]]
        : [];
    const links = Array.isArray(it[actualFields.detailLink])
      ? it[actualFields.detailLink]
      : it[actualFields.detailLink]
        ? [it[actualFields.detailLink]]
        : [];
    const sups = actualFields.detailSupplier
      ? Array.isArray(it[actualFields.detailSupplier])
        ? it[actualFields.detailSupplier]
        : it[actualFields.detailSupplier]
          ? [it[actualFields.detailSupplier]]
          : []
      : [];
    names.forEach(function (nm, i) {
      const key = (nm || '').trim().toLowerCase();
      if (!key) return;
      const price = parseAmount(prices[i]) || 0;
      const qty = parseAmount(qtys[i]) || 0;
      const sup = (sups[i] || '').trim();
      const pur = (purposes[i] || '').trim();
      const lnk = (links[i] || '').trim();
      if (!map.has(key)) {
        map.set(key, {
          name: nm.trim(),
          price: price,
          qty: qty,
          supplier: sup,
          purpose: pur,
          link: lnk,
          count: 1,
        });
      } else {
        const rec = map.get(key);
        rec.count++;
        if (price > 0) rec.price = price;
        if (qty > 0) rec.qty = qty;
        if (sup) rec.supplier = sup;
        if (pur) rec.purpose = pur;
        if (lnk) rec.link = lnk;
      }
    });
  });
  _itemSuggestions = Array.from(map.values()).sort((a, b) => b.count - a.count);
  const pc = new Map(),
    sc = new Map();
  _itemSuggestions.forEach(function (r) {
    if (r.purpose) pc.set(r.purpose, (pc.get(r.purpose) || 0) + r.count);
    if (r.supplier) sc.set(r.supplier, (sc.get(r.supplier) || 0) + r.count);
  });
  _topPurposes = Array.from(pc.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map((e) => e[0]);
  _topSuppliers = Array.from(sc.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map((e) => e[0]);
  return _itemSuggestions;
}

// ✅ FIX: полная инвалидация кэша + сброс DOM-элемента подсказок
function invalidateSuggestions() {
  _itemSuggestions = null;
  _topPurposes = [];
  _topSuppliers = [];
  // Сбрасываем DOM-элемент, чтобы при следующем открытии он пересоздался чистым
  if (_suggestEl) {
    _suggestEl._list = null;
    _suggestEl._input = null;
    _suggestEl.classList.remove('open');
  }
}

let _suggestEl = null;
let _suggestHandlersBound = false;
let _mousedownHandler = null;
let _keydownHandler = null;
// ✅ FIX (аудит #10): scroll-обработчик — закрывает dropdown при скролле ЛЮБОГО контейнера
// (main-content, modal-body, сама страница). Иначе position: fixed + getBoundingClientRect
// «отрывают» dropdown от поля при прокрутке.
let _scrollHandler = null;

function ensureSuggestEl() {
  if (_suggestEl) return _suggestEl;
  _suggestEl = document.createElement('div');
  _suggestEl.className = 'suggest-dropdown';
  document.body.appendChild(_suggestEl);
  if (!_suggestHandlersBound) {
    _suggestHandlersBound = true;
    // ✅ FIX: сохраняем ссылки на хендлеры для отвязки
    _mousedownHandler = function (e) {
      const item = e.target.closest('.suggest-item');
      if (!item || !_suggestEl || !_suggestEl.classList.contains('open')) return;
      e.preventDefault();
      const idx = +item.dataset.idx;
      const rec = _suggestEl._list && _suggestEl._list[idx];
      const input = _suggestEl._input;
      const card = input && input.closest('.pos-card');
      if (rec && card) {
        fillCardFromSuggestion(card, rec);
      }
      _suggestEl.classList.remove('open');
    };
    _keydownHandler = function (e) {
      if (e.key === 'Escape' && _suggestEl) _suggestEl.classList.remove('open');
    };
    // ✅ FIX: при любом скролле (capture=true) — закрываем dropdown.
    // Позиционирование position:fixed не пересчитывается на scroll,
    // поэтому корректнее просто скрыть подсказку, а не тащить её за полем.
    _scrollHandler = function () {
      if (_suggestEl && _suggestEl.classList.contains('open')) {
        hideSuggestions();
      }
    };
    document.addEventListener('mousedown', _mousedownHandler);
    document.addEventListener('keydown', _keydownHandler);
    document.addEventListener('scroll', _scrollHandler, true);
  }
  return _suggestEl;
}

// ✅ FIX: очистка хендлеров при уходе со страницы
function cleanupSuggestions() {
  if (_mousedownHandler) {
    document.removeEventListener('mousedown', _mousedownHandler);
    _mousedownHandler = null;
  }
  if (_keydownHandler) {
    document.removeEventListener('keydown', _keydownHandler);
    _keydownHandler = null;
  }
  if (_scrollHandler) {
    document.removeEventListener('scroll', _scrollHandler, true);
    _scrollHandler = null;
  }
  if (_suggestEl && _suggestEl.parentNode) {
    _suggestEl.parentNode.removeChild(_suggestEl);
  }
  _suggestEl = null;
  _suggestHandlersBound = false;
}
window.addEventListener('beforeunload', cleanupSuggestions);

function onDetNameInput(input) {
  const card = input.closest('.pos-card');
  if (!card) return;
  const pv = card.querySelector('.pos-preview');
  const v = input.value.trim();
  if (pv) {
    pv.textContent = v || 'Без названия';
    pv.classList.toggle('empty', !v);
  }
  calculateRowTotal(input);
  maybeAutoFillShortDesc();
  // ✅ FIX: не показываем подсказки во время массовой вставки
  if (!_batchPaste) {
    showSuggestions(input);
  }
}

function showSuggestions(input) {
  const dd = ensureSuggestEl();
  dd._input = input;
  const q = input.value.trim().toLowerCase();
  if (q.length < 2) {
    dd.classList.remove('open');
    return;
  }
  const list = buildItemSuggestions()
    .filter(function (r) {
      return r.name.toLowerCase().indexOf(q) !== -1;
    })
    .slice(0, 8);
  if (!list.length) {
    dd.classList.remove('open');
    return;
  }
  const rect = input.getBoundingClientRect();
  dd.style.position = 'fixed';
  dd.style.top = rect.bottom + 4 + 'px';
  dd.style.left = rect.left + 'px';
  dd.style.width = rect.width + 'px';
  dd.innerHTML = list
    .map(function (r, idx) {
      return (
        '<div class="suggest-item" data-idx="' +
        idx +
        '">' +
        '<div class="suggest-name">' +
        escapeHtml(r.name) +
        '</div>' +
        '<div class="suggest-meta">' +
        (r.price > 0 ? '<span class="s-price">' + r.price.toFixed(2) + ' ₽</span>' : '') +
        (r.supplier ? ' · ' + escapeHtml(r.supplier) : '') +
        (r.count > 1 ? ' · брали ' + r.count + ' раз' : '') +
        '</div></div>'
      );
    })
    .join('');
  dd.classList.add('open');
  // ✅ FIX: сохраняем список для mousedown-хендлера
  dd._list = list;
}

// ✅ FIX: очистка _list при скрытии
function hideSuggestions() {
  if (_suggestEl) {
    _suggestEl.classList.remove('open');
    _suggestEl._list = null;
    _suggestEl._input = null;
  }
}

function fillCardFromSuggestion(card, rec) {
  if (!rec || !card) return;
  const set = (sel, val) => {
    const el = card.querySelector(sel);
    if (el && val !== undefined && val !== null && String(val).trim() !== '') {
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  set('.det-name', rec.name);
  if (rec.price > 0) set('.det-price', rec.price);
  if (rec.qty > 0) set('.det-qty', rec.qty);
  if (rec.supplier) set('.det-supplier', rec.supplier);
  if (rec.purpose) set('.det-purpose', rec.purpose);
  if (rec.link) set('.det-link', rec.link);
  // ✅ После заполнения из подсказки — обновляем .filled
  if (typeof updateFilledState === 'function') updateFilledState(card);
}

function applyChip(chip) {
  if (window.event) {
    try {
      window.event.preventDefault();
      window.event.stopPropagation();
    } catch (_) {}
  }
  const val = chip.getAttribute('data-val');
  if (val === null) return;
  const group = chip.closest('.form-group');
  let input = null;
  if (group) {
    if (group.classList.contains('pg-supplier')) input = group.querySelector('.det-supplier');
    else if (group.classList.contains('pg-purpose')) input = group.querySelector('.det-purpose');
    else input = group.querySelector('input');
  }
  if (input) {
    input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus();
  }
}

window.buildItemSuggestions = buildItemSuggestions;
window.invalidateSuggestions = invalidateSuggestions;
window.onDetNameInput = onDetNameInput;
window.hideSuggestions = hideSuggestions;
window.applyChip = applyChip;
```

## src/js/ui/forms/wizard.js

**Размер:** 13101 байт · **Строк:** 326 · **SHA-256:** `e21ec07cbaef1b2ed8b2426c0fdaebc29483fa57d58f91bc93d03e6df07506f1`

```js
// js/ui/forms/wizard.js — Мастер создания закупки (шаги, валидация, сводка)

let createStep = 1;

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 🆕 Открыть нативный календарь по клику на поле даты
function attachDatePicker(el) {
  if (!el) return;
  el.setAttribute('min', getTodayISO());
  el.oninput = function () {
    this.classList.remove('field-error');
  };
}

function populateCreateSection() {
  const secSelect = document.getElementById('create-section');
  const dirSelect = document.getElementById('create-direction');
  secSelect.innerHTML = '<option value="">-- Выберите раздел --</option>';
  dirSelect.innerHTML = '<option value="">-- Сначала выберите раздел --</option>';
  const secDef = fieldDefs[actualFields.section];
  if (secDef && secDef.items)
    secDef.items.forEach((i) => {
      secSelect.innerHTML += `<option value="${i.ID}">${i.VALUE}</option>`;
    });
}

function updateDirectionsCreate(selectedDirId = null) {
  const secSelect = document.getElementById('create-section');
  const secId = secSelect.value;
  const dirSelect = document.getElementById('create-direction');
  dirSelect.innerHTML = '<option value="">-- Выберите направление --</option>';
  if (!secId) {
    dirSelect.innerHTML += '<option value="">-- Сначала выберите раздел --</option>';
    return;
  }
  const dirDef = fieldDefs[actualFields.direction];
  if (!dirDef || !dirDef.items) return;
  const allowedDirs = settings.listDependencies[secId] || [];
  dirDef.items.forEach((item) => {
    const isSel = String(selectedDirId) === String(item.ID) ? 'selected' : '';
    if (allowedDirs.length > 0 && allowedDirs.includes(String(item.ID))) {
      dirSelect.innerHTML += `<option value="${item.ID}" ${isSel}>${item.VALUE}</option>`;
    } else if (allowedDirs.length === 0) {
      dirSelect.innerHTML += `<option value="${item.ID}" ${isSel}>${item.VALUE}</option>`;
    }
  });
}

function goCreateStep(n, dir) {
  dir = dir || (n >= createStep ? 'forward' : 'back');
  createStep = n;
  document.querySelectorAll('#modal-create .step-panel').forEach(function (p) {
    const on = +p.dataset.step === n;
    p.classList.toggle('active', on);
    if (on) {
      p.classList.remove('from-right', 'from-left');
      void p.offsetWidth;
      p.classList.add(dir === 'forward' ? 'from-right' : 'from-left');
    }
  });
  document.querySelectorAll('.cs-step').forEach(function (s) {
    const sn = +s.dataset.step;
    s.classList.toggle('active', sn === n);
    s.classList.toggle('done', sn < n);
  });
  const fill = document.getElementById('cs-fill');
  if (fill) fill.style.width = ((n - 1) / 2) * 66.66 + '%';
  const back = document.getElementById('btn-create-back');
  const next = document.getElementById('btn-create-next');
  const save = document.getElementById('btn-save-create');
  if (back) back.style.display = n > 1 ? '' : 'none';
  if (next) next.style.display = n < 3 ? '' : 'none';
  if (save) save.style.display = n === 3 ? '' : 'none';
  updateHeaderSum();
  if (n === 3) renderCreateSummary();
  const mb = document.querySelector('#modal-create .modal-body');
  if (mb) mb.scrollTop = 0;
}

function validateCreateStep(n) {
  if (n === 1) {
    let ok = true;
    ['create-dept', 'create-deadline', 'create-section', 'create-direction'].forEach(function (id) {
      const el = document.getElementById(id);
      const bad = !el.value;
      el.classList.toggle('field-error', bad);
      if (bad) ok = false;
    });
    const deadlineEl = document.getElementById('create-deadline');
    if (deadlineEl.value) {
      const today = getTodayISO();
      if (deadlineEl.value < today) {
        deadlineEl.classList.add('field-error');
        showToast('Нельзя указать дату в прошлом', 'error');
        ok = false;
      }
    }
    if (!ok) showToast('Заполните обязательные поля: отдел, срок, раздел и направление', 'error');
    return ok;
  }
  if (n === 2) {
    const sd = document.getElementById('create-short-desc');
    const badDesc = !sd.value.trim();
    sd.classList.toggle('field-error', badDesc);
    if (badDesc) {
      showToast('Укажите краткое описание', 'error');
      return false;
    }
    return true;
  }
  return true;
}

function nextCreateStep() {
  if (!validateCreateStep(createStep)) return;
  if (createStep < 3) goCreateStep(createStep + 1, 'forward');
}

function prevCreateStep() {
  if (createStep > 1) goCreateStep(createStep - 1, 'back');
}

function tryGoCreateStep(n) {
  if (n === createStep) return;
  if (n < createStep) {
    goCreateStep(n, 'back');
    return;
  }
  for (let s = createStep; s < n; s++) {
    if (!validateCreateStep(s)) {
      goCreateStep(s, 'back');
      return;
    }
  }
  goCreateStep(n, 'forward');
}

function renderCreateSummary() {
  const c = document.getElementById('create-review-container');
  if (!c) return;
  const deptEl = document.getElementById('create-dept');
  const deptText = deptEl.value ? deptEl.options[deptEl.selectedIndex].text : '—';
  const dl = document.getElementById('create-deadline').value;
  const dlText = dl ? new Date(dl).toLocaleDateString('ru-RU') : '—';
  const secEl = document.getElementById('create-section');
  const dirEl = document.getElementById('create-direction');
  const secText = secEl.value ? secEl.options[secEl.selectedIndex].text : '—';
  const dirText = dirEl.value ? dirEl.options[dirEl.selectedIndex].text : '—';
  const shortDesc = document.getElementById('create-short-desc').value.trim() || '—';
  const posCount = document.querySelectorAll('.pos-card').length;
  const sum = parseFloat(document.getElementById('create-amount-product').value) || 0;
  const sumText =
    sum.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
  c.innerHTML = `
    <div class="review-grid">
      <div class="review-item"><div class="review-label">Ответственный отдел</div><div class="review-value">${escapeHtml(deptText)}</div></div>
      <div class="review-item"><div class="review-label">Крайний срок закупки</div><div class="review-value">${dlText}</div></div>
      <div class="review-item"><div class="review-label">Раздел / Направление д/с</div><div class="review-value">${escapeHtml(secText)} / ${escapeHtml(dirText)}</div></div>
      <div class="review-item"><div class="review-label">Позиций закупки</div><div class="review-value">${posCount === 0 ? 'детализация не заполнена' : posCount}</div></div>
      <div class="review-item full"><div class="review-label">Краткое описание</div><div class="review-value">${escapeHtml(shortDesc)}</div></div>
      <div class="review-item full"><div class="review-label">Сумма позиций (без доставки)</div><div class="review-value amount">${sumText}</div></div>
    </div>`;
}

function openCreateModal() {
  const deptSelect = document.getElementById('create-dept');
  deptSelect.innerHTML = '<option value="">-- Выберите отдел --</option>';
  let availableDepts = 0;

  if (!Array.isArray(departments) || departments.length === 0) {
    return showToast(
      'Справочник отделов ещё не загружен. Подождите завершения инициализации или обновите страницу.',
      'error',
    );
  }

  departments.forEach((d) => {
    if (settings.visibleDepts.includes(String(d.ID)) && settings.deptShortNames[d.ID]) {
      deptSelect.innerHTML += `<option value="${d.ID}">${d.NAME} (${settings.deptShortNames[d.ID]})</option>`;
      availableDepts++;
    }
  });

  if (availableDepts === 0) {
    return showToast(
      'Нет доступных отделов. Проверьте настройки видимости отделов и кратких названий в панели администратора.',
      'error',
    );
  }

  document.getElementById('create-modal-title').innerText = 'Создать запрос на закупку';
  document.getElementById('form-create').reset();
  document.getElementById('edit-item-id').value = '';
  document.getElementById('purchase-items-container').innerHTML = '';

  document.getElementById('create-amount-product').value = '';
  updateHeaderSum();

  document.getElementById('btn-save-create').disabled = false;
  document.getElementById('btn-save-create').innerText = 'Сохранить';
  document.getElementById('create-modal-content').style.borderTop = '';
  document
    .querySelectorAll('#modal-create .field-error')
    .forEach((el) => el.classList.remove('field-error'));

  const sd = document.getElementById('create-short-desc');
  if (sd) delete sd.dataset.autofilled;

  attachDatePicker(document.getElementById('create-deadline'));

  populateCreateSection();
  buildItemSuggestions();
  renderEmptyState();
  goCreateStep(1, 'forward');
  document.getElementById('modal-create').style.display = 'flex';
}

function openEditModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;

  document.getElementById('create-modal-title').innerText = 'Редактировать закупку';
  document.getElementById('edit-item-id').value = item.id;

  const deptSelect = document.getElementById('create-dept');
  deptSelect.innerHTML = '';
  departments.forEach((d) => {
    const sn = settings.deptShortNames[d.ID];
    if ((settings.visibleDepts.includes(String(d.ID)) && sn) || item[actualFields.dept] == d.ID) {
      deptSelect.innerHTML += `<option value="${d.ID}" ${item[actualFields.dept] == d.ID ? 'selected' : ''}>${d.NAME} (${sn || '—'})</option>`;
    }
  });

  document.getElementById('create-deadline').value = item[actualFields.deadlineZakup]
    ? item[actualFields.deadlineZakup].split('T')[0]
    : '';
  document.getElementById('create-short-desc').value = getShortDesc(item);
  document.getElementById('create-amount-product').value =
    parseAmount(item[actualFields.amountProduct]) || '';
  document
    .querySelectorAll('#modal-create .field-error')
    .forEach((el) => el.classList.remove('field-error'));

  attachDatePicker(document.getElementById('create-deadline'));

  populateCreateSection();
  const curSec = String(
    Array.isArray(item[actualFields.section])
      ? item[actualFields.section][0]
      : item[actualFields.section] || '',
  );
  const curDir = String(
    Array.isArray(item[actualFields.direction])
      ? item[actualFields.direction][0]
      : item[actualFields.direction] || '',
  );
  if (curSec) {
    document.getElementById('create-section').value = curSec;
    updateDirectionsCreate(curDir);
  }

  const container = document.getElementById('purchase-items-container');
  container.innerHTML = '';

  const names = item[actualFields.detailName] || [];
  const purposes = item[actualFields.detailPurpose] || [];
  const prices = item[actualFields.detailPrice] || [];
  const qtys = item[actualFields.detailQty] || [];
  const links = item[actualFields.detailLink] || [];
  const suppliers = item[actualFields.detailSupplier] || [];
  const arrArt = actualFields.detailArticle
    ? Array.isArray(item[actualFields.detailArticle])
      ? item[actualFields.detailArticle]
      : item[actualFields.detailArticle]
        ? [item[actualFields.detailArticle]]
        : []
    : [];
  const arrNote = actualFields.detailNote
    ? Array.isArray(item[actualFields.detailNote])
      ? item[actualFields.detailNote]
      : item[actualFields.detailNote]
        ? [item[actualFields.detailNote]]
        : []
    : [];

  for (let i = 0; i < names.length; i++) {
    addDetailRow({
      name: names[i] || '',
      link: links[i] || '',
      qty: parseAmount(qtys[i]),
      price: parseAmount(prices[i]),
      supplier: suppliers[i] || '',
      article: arrArt[i] || '',
      purpose: purposes[i] || '',
      note: arrNote[i] || '',
    });
  }

  renderEmptyState();
  calculateAllTotals();

  const stage = spStages[item.stageId];
  document.getElementById('create-modal-content').style.borderTop =
    `6px solid ${stage ? stage.color : '#64748b'}`;
  goCreateStep(1, 'forward');
  document.getElementById('modal-create').style.display = 'flex';
}

window.populateCreateSection = populateCreateSection;
window.updateDirectionsCreate = updateDirectionsCreate;
window.goCreateStep = goCreateStep;
window.validateCreateStep = validateCreateStep;
window.nextCreateStep = nextCreateStep;
window.prevCreateStep = prevCreateStep;
window.tryGoCreateStep = tryGoCreateStep;
window.renderCreateSummary = renderCreateSummary;
window.openCreateModal = openCreateModal;
window.openEditModal = openEditModal;
window.getTodayISO = getTodayISO;
```

## src/js/ui/modals/action.js

**Размер:** 6157 байт · **Строк:** 164 · **SHA-256:** `fa58edc8434c2ce9353243108ce984a143c90b9260c4e4311a530831baa85137`

```js
// js/ui/modals/action.js — Модалки действий

const actionModalConfigs = {
  send_to_work: {
    title: 'Отправить в работу',
    label: 'Комментарий (покажется в чате руководителю)',
    submitLabel: 'Отправить',
    submitClass: 'btn-primary',
  },
  approve_terms: {
    title: 'Согласовать условия',
    label: 'Комментарий (увидят менеджеры)',
    submitLabel: 'Согласовать',
    submitClass: 'btn-success',
    postpone: true,
    family: 'terms-approval',
  },
  send_to_rework: {
    title: 'Отправить на доработку',
    label: 'Комментарий — что исправить (обязательно)',
    submitLabel: 'Отправить на доработку',
    submitClass: 'btn-warning',
    family: 'rework',
  },
  reject_terms: {
    title: 'Отклонить условия',
    label: 'Причина отказа',
    submitLabel: 'Отклонить',
    submitClass: 'btn-danger',
  },
  approve_invoice: {
    title: 'Утвердить счет',
    label: 'Комментарий',
    submitLabel: 'Утвердить',
    submitClass: 'btn-success',
    family: 'financial-approval',
  },
  reject_invoice: {
    title: 'Отклонить счет',
    label: 'Причина отказа',
    submitLabel: 'Отклонить',
    submitClass: 'btn-danger',
    family: 'financial-rejection',
  },
  confirm_payment: {
    title: 'Подтвердить оплату',
    label: 'Комментарий',
    submitLabel: 'Оплачено',
    submitClass: 'btn-success',
    family: 'financial-approval',
  },
  confirm_receipt: {
    title: 'Подтвердить получение',
    label: 'Комментарий',
    submitLabel: 'Подтвердить',
    submitClass: 'btn-primary',
  },
  remove_postpone: {
    title: 'Снять отложенную дату',
    label: 'Комментарий (необязательно)',
    submitLabel: 'Снять',
    submitClass: 'btn-primary',
  },
};

function createActionModal(type) {
  const template = document.getElementById('action-modal-template');
  if (!template) {
    throw new Error('Не найден шаблон модального окна действий');
  }

  const modal = template.content.firstElementChild.cloneNode(true);
  const modalId = `modal-action-${type.replace(/_/g, '-')}`;
  modal.id = modalId;
  modal.dataset.actionType = type;
  if (actionModalConfigs[type].family) {
    modal.dataset.actionFamily = actionModalConfigs[type].family;
  }

  const title = modal.querySelector('[data-action-title]');
  const form = modal.querySelector('[data-action-form]');
  const actionId = modal.querySelector('[data-action-id]');
  const actionType = modal.querySelector('[data-action-type]');
  const comment = modal.querySelector('[data-action-comment]');
  const commentLabel = modal.querySelector('[data-comment-label]');
  const postponeGroup = modal.querySelector('[data-postpone-group]');
  const postponeDate = modal.querySelector('[data-postpone-date]');
  const postponeLabel = modal.querySelector('[data-postpone-label]');
  const titleId = `${modalId}-title`;

  title.id = titleId;
  title.textContent = actionModalConfigs[type].title;
  modal.setAttribute('aria-labelledby', titleId);
  form.id = `${modalId}-form`;
  actionId.id = `${modalId}-item-id`;
  actionType.id = `${modalId}-action-type`;
  comment.id = `${modalId}-comment`;
  commentLabel.htmlFor = comment.id;
  postponeDate.id = `${modalId}-postpone-date`;
  postponeLabel.htmlFor = postponeDate.id;
  postponeGroup.hidden = !actionModalConfigs[type].postpone;

  modal.querySelector('[data-action-close]').addEventListener('click', () => closeModal(modalId));
  document.body.appendChild(modal);
  return modal;
}

Object.keys(actionModalConfigs).forEach(createActionModal);

function openActionModal(id, type) {
  const config = actionModalConfigs[type];
  if (!config) {
    logAction(`Неизвестный тип действия: ${type}`, 'error');
    showToast('Неизвестный тип действия', 'error');
    return;
  }

  const modalId = `modal-action-${type.replace(/_/g, '-')}`;
  const modal = document.getElementById(modalId);
  const form = modal.querySelector('[data-action-form]');
  form.reset();
  form.querySelector('[data-action-id]').value = id;
  form.querySelector('[data-action-type]').value = type;
  form.querySelector('[data-action-title]').textContent = config.title;
  form.querySelector('[data-comment-label]').textContent = config.label;

  const footer = form.querySelector('[data-action-footer]');
  footer.replaceChildren();

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'btn';
  cancelButton.textContent = 'Отмена';
  cancelButton.addEventListener('click', () => closeModal(modalId));
  footer.appendChild(cancelButton);

  if (type === 'send_to_work') {
    const item = items.find((entry) => entry.id == id);
    const existingTaskId = item ? item[actualFields.taskVyborSotr] : null;
    if (existingTaskId && String(existingTaskId).match(/^\d+$/)) {
      form.querySelector('[data-action-title]').textContent = 'Задача уже создана';
      form.querySelector('[data-comment-label]').textContent =
        'Задача на утверждение исполнителя уже существует';
      const taskButton = document.createElement('button');
      taskButton.type = 'button';
      taskButton.className = 'btn btn-primary';
      taskButton.disabled = true;
      taskButton.textContent = `Задача ID ${existingTaskId}`;
      footer.appendChild(taskButton);
      openModal(modalId);
      return;
    }
  }

  const submitButton = document.createElement('button');
  submitButton.type = 'submit';
  submitButton.className = `btn ${config.submitClass}`;
  submitButton.textContent = config.submitLabel;
  footer.appendChild(submitButton);

  openModal(modalId);
}

window.openActionModal = openActionModal;
```

## src/js/ui/modals/core.js

**Размер:** 6074 байт · **Строк:** 171 · **SHA-256:** `8f99b5f64f9d51bbba558163c300bb9e54447e843b6066f9fccd346f99befb9a`

```js
// js/ui/modals/core.js — Ядро модалок: открытие, закрытие, изоляция фона

/**
 * 🆕 Универсальный хук: при любой смене display у .modal-overlay
 * пересчитываем состояние изоляции (scroll-lock + inert).
 * Работает без правки 10+ файлов модалок — просто вешаем MutationObserver.
 */
(function setupModalIsolation() {
  // Проверяем, есть ли хоть одна открытая модалка
  function anyModalOpen() {
    return Array.from(document.querySelectorAll('.modal-overlay')).some(function (o) {
      return o.style.display === 'flex';
    });
  }

  // Синхронизирует состояние body / app-layout
  function syncModalLock() {
    var open = anyModalOpen();
    document.body.classList.toggle('modal-open', open);

    // inert — убирает фоновые элементы из tab-order и клика
    var inertTargets = document.querySelectorAll('.app-layout, .fab-btn, .mobile-nav');
    for (var i = 0; i < inertTargets.length; i++) {
      if (open) inertTargets[i].setAttribute('inert', '');
      else inertTargets[i].removeAttribute('inert');
    }

    // ✅ FIX: ветка #scrim-blur удалена — элемент больше не существует в DOM
    // (удалён из layout.css и index.html). Блюр фона делает backdrop-filter
    // на .modal-overlay (см. modals.css).
  }

  // Наблюдаем за изменением атрибута style у всех оверлеев
  if (typeof MutationObserver !== 'undefined') {
    var observer = new MutationObserver(syncModalLock);
    var overlays = document.querySelectorAll('.modal-overlay');
    for (var i = 0; i < overlays.length; i++) {
      observer.observe(overlays[i], {
        attributes: true,
        attributeFilter: ['style'],
      });
    }
    // Также следим за добавлением новых оверлеев (на случай динамических)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  // Первичная синхронизация после загрузки
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncModalLock);
  } else {
    syncModalLock();
  }

  // Экспортируем для ручного вызова при необходимости
  window.syncModalLock = syncModalLock;
})();

/**
 * Закрытие модалки по id.
 * 🆕 Дополнительно: после скрытия — синхронизация изоляции.
 */
function closeModal(id) {
  var overlay = document.getElementById(id);
  if (!overlay) return;
  overlay.style.display = 'none';
  var modal = overlay.querySelector('.modal');
  if (modal) modal.classList.remove('sheet');

  // Возвращаем фокус на элемент, который открыл модалку (если запомнили)
  var opener = overlay._opener;
  if (opener && typeof opener.focus === 'function') {
    try {
      opener.focus();
    } catch (e) {}
  }

  // 🆕 Синхронизируем состояние изоляции
  if (typeof syncModalLock === 'function') syncModalLock();
}

/**
 * 🆕 Универсальное открытие модалки с запоминанием opener и изоляцией.
 * Можно использовать вместо ручного overlay.style.display='flex'.
 */
function openModal(id, openerEl) {
  var overlay = document.getElementById(id);
  if (!overlay) return;
  if (openerEl) overlay._opener = openerEl;
  overlay.style.display = 'flex';

  // Фокус на первый интерактивный элемент внутри модалки
  var focusable = overlay.querySelector(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  if (focusable && typeof focusable.focus === 'function') {
    try {
      setTimeout(function () {
        focusable.focus();
      }, 50);
    } catch (e) {}
  }

  // 🆕 Синхронизируем состояние изоляции
  if (typeof syncModalLock === 'function') syncModalLock();
}

// Экспорт в глобальную область
window.closeModal = closeModal;
window.openModal = openModal;

/**
 * 🆕 Ловушка фокуса внутри открытой модалки (Tab / Shift+Tab).
 * Навешивается один раз на document.
 */
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Tab') return;
  var openOverlay = null;
  var overlays = document.querySelectorAll('.modal-overlay');
  for (var i = 0; i < overlays.length; i++) {
    if (overlays[i].style.display === 'flex') {
      openOverlay = overlays[i];
      break;
    }
  }
  if (!openOverlay) return;

  var focusable = openOverlay.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  if (focusable.length === 0) return;

  var first = focusable[0];
  var last = focusable[focusable.length - 1];
  var active = document.activeElement;

  if (e.shiftKey) {
    if (active === first) {
      e.preventDefault();
      last.focus();
    }
  } else {
    if (active === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

/**
 * 🆕 Закрытие по Escape (если модалка открыта).
 */
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  var overlays = document.querySelectorAll('.modal-overlay');
  // Ищем верхнюю открытую (z-top > z-nested > обычный)
  var top = null;
  for (var i = overlays.length - 1; i >= 0; i--) {
    if (overlays[i].style.display === 'flex') {
      top = overlays[i];
      break;
    }
  }
  if (top) {
    e.preventDefault();
    e.stopPropagation();
    closeModal(top.id);
  }
});
```

## src/js/ui/modals/data.js

**Размер:** 5208 байт · **Строк:** 95 · **SHA-256:** `ad00ef3a7bf261db0b844ac2f8ffa6249e8b41fae7ee1d5c4ddc22fa9abbc8b7`

```js
// js/ui/modals/data.js — Модалка сбора данных и расчёта

function openDataModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const stage = spStages[item.stageId];
  const stName = stage ? stage.name.toLowerCase().replace(/ё/g, 'е') : '';
  const isAdminUI = currentRole === 'admin';
  const isMgrUI = isAdminUI || currentRole === 'manager';
  const allowSbor = stName.includes('сбор данных') || stName.includes('корректировк');
  const allowApprovalEdit =
    stName.includes('согласование') && !stName.includes('обработка') && isMgrUI;
  if (!allowSbor && !allowApprovalEdit) {
    showToast('Данные уже отправлены дальше — редактирование недоступно', 'info');
    return;
  }
  document.getElementById('form-data').reset();
  document.getElementById('data-id').value = id;
  document.getElementById('data-modal-title').innerText = cleanText(item.title);
  document.getElementById('data-modal-desc').innerText = getShortDesc(item);
  document.getElementById('data-amount-product').value =
    parseAmount(item[actualFields.amountProduct]) || '';
  document.getElementById('data-amount-delivery').value =
    parseAmount(item[actualFields.amountDelivery]) || '';
  const tbody = document.getElementById('data-detail-tbody');
  tbody.innerHTML = '';
  const names = item[actualFields.detailName] || [];
  const purposes = item[actualFields.detailPurpose] || [];
  const prices = item[actualFields.detailPrice] || [];
  const qtys = item[actualFields.detailQty] || [];
  const links = item[actualFields.detailLink] || [];
  const suppliers = item[actualFields.detailSupplier] || [];
  const arrN = Array.isArray(names) ? names : names ? [names] : [];
  const arrP = Array.isArray(purposes) ? purposes : purposes ? [purposes] : [];
  const arrPr = Array.isArray(prices) ? prices : prices ? [prices] : [];
  const arrQ = Array.isArray(qtys) ? qtys : qtys ? [qtys] : [];
  const arrL = Array.isArray(links) ? links : links ? [links] : [];
  const arrS = Array.isArray(suppliers) ? suppliers : suppliers ? [suppliers] : [];
  // ✅ FIX: maxLen должен учитывать все массивы, чтобы не потерять данные (например, цену без имени)
  const maxLen = Math.max(
    arrN.length,
    arrP.length,
    arrPr.length,
    arrQ.length,
    arrL.length,
    arrS.length,
    1,
  );
  for (let i = 0; i < maxLen; i++) {
    const tr = document.createElement('tr');
    const priceVal = parseAmount(arrPr[i]);
    const qtyVal = parseAmount(arrQ[i]);
    const totalVal = parseFloat(priceVal) * parseFloat(qtyVal) || '';
    // ✅ FIX: XSS — экранирование всех полей перед вставкой в innerHTML
    tr.innerHTML =
      `<td><input type="text" class="data-det-name" value="${escapeHtml(arrN[i] || '')}"></td>` +
      `<td><input type="text" class="data-det-purpose" value="${escapeHtml(arrP[i] || '')}"></td>` +
      `<td><input type="number" class="data-det-price" step="0.01" value="${escapeHtml(String(priceVal))}" oninput="calculateDataRowTotal(this)"></td>` +
      `<td><input type="number" class="data-det-qty" step="1" value="${escapeHtml(String(qtyVal))}" oninput="calculateDataRowTotal(this)"></td>` +
      `<td><input type="text" class="data-det-total" value="${totalVal ? escapeHtml(totalVal.toFixed(2)) : ''}" readonly></td>` +
      `<td><input type="text" class="data-det-supplier" value="${escapeHtml(arrS[i] || '')}"></td>` +
      `<td><input type="url" class="data-det-link" value="${escapeHtml(arrL[i] || '')}"></td>` +
      `<td class="text-center" style="text-align:center;"><button type="button" class="btn-remove-row" onclick="this.closest('tr').remove();">&times;</button></td>`;
    tbody.appendChild(tr);
  }
  const modalTitle = document.querySelector('#modal-data .modal-header h2');
  const submitBtn = document.querySelector('#form-data button[type="submit"]');
  if (allowApprovalEdit) {
    if (modalTitle) modalTitle.innerText = 'Редактирование данных (согласование)';
    if (submitBtn) {
      submitBtn.innerText = 'Сохранить изменения';
      submitBtn.className = 'btn btn-primary';
    }
  } else if (stName.includes('корректировк')) {
    if (modalTitle) modalTitle.innerText = 'Корректировка данных';
    if (submitBtn) {
      submitBtn.innerText = 'Отправить на согласование';
      submitBtn.className = 'btn btn-primary';
    }
  } else {
    if (modalTitle) modalTitle.innerText = 'Сбор данных и расчет';
    if (submitBtn) {
      submitBtn.innerText = 'Отправить на согласование';
      submitBtn.className = 'btn btn-primary';
    }
  }
  const modal = document.querySelector('#modal-data .modal');
  if (modal) modal.style.borderTop = `6px solid ${stage ? stage.color : '#64748b'}`;
  document.getElementById('modal-data').style.display = 'flex';
  setTimeout(function () {
    initResizableTable('data-detail-table');
  }, 50);
}

window.openDataModal = openDataModal;
```

## src/js/ui/modals/delegate.js

**Размер:** 3733 байт · **Строк:** 97 · **SHA-256:** `6afc01330d3ed78fea19489b47b86dc1d10b2de716f1618af8915f61a946f6cf`

```js
// js/ui/modals/delegate.js — Модалка делегирования закупки

function openDelegateModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  document.getElementById('delegate-id').value = id;
  document.getElementById('delegate-note').value = '';
  let deptId = '';
  const deptVal = item[actualFields.dept];
  if (deptVal) deptId = String(Array.isArray(deptVal) ? deptVal[0] : deptVal);
  if (!deptId) {
    const cu = allUsers.find((u) => String(u.ID) === String(item.createdBy));
    if (cu && cu.UF_DEPARTMENT)
      deptId = String(Array.isArray(cu.UF_DEPARTMENT) ? cu.UF_DEPARTMENT[0] : cu.UF_DEPARTMENT);
  }
  const deptObj = departments.find((d) => String(d.ID) === deptId);
  const mgrVal = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrVal) ? mgrVal : mgrVal ? [mgrVal] : [];
  const currentMgr = mgrIds[0] || '';
  const displayMgr = currentMgr
    ? userNames[currentMgr] || currentMgr
    : userNames[item.createdBy] || '—';
  document.getElementById('delegate-title').innerText = 'Делегировать закупку №' + item.id;
  document.getElementById('delegate-from').value = displayMgr;
  document.getElementById('delegate-dept').value = deptObj ? deptObj.NAME : deptId || '—';

  // ✅ FIX: XSS — опции создаются через createElement/textContent, а не через innerHTML
  const sel = document.getElementById('delegate-to');
  sel.innerHTML = '';
  const optEmpty = document.createElement('option');
  optEmpty.value = '';
  optEmpty.textContent = '-- Выберите сотрудника --';
  sel.appendChild(optEmpty);

  let added = 0;
  allUsers.forEach((u) => {
    if (String(u.ID) === String(currentMgr)) return;
    if (String(u.ACTIVE) === 'N') return;
    const depts = Array.isArray(u.UF_DEPARTMENT)
      ? u.UF_DEPARTMENT
      : u.UF_DEPARTMENT
        ? [u.UF_DEPARTMENT]
        : [];
    const inDept = deptId ? depts.some((d) => String(d) === deptId) : true;
    const isSelf = String(u.ID) === String(currentUser.ID);
    if (inDept || isSelf) {
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent =
        (u.LAST_NAME || '') +
        ' ' +
        (u.NAME || '') +
        (isSelf ? ' (я)' : '') +
        (isUserUnavailable(u.ID) ? ' (недоступен)' : '');
      sel.appendChild(opt);
      added++;
    }
  });
  if (added === 0) {
    allUsers.forEach((u) => {
      if (String(u.ID) !== String(currentMgr) && String(u.ACTIVE) !== 'N') {
        const opt = document.createElement('option');
        opt.value = String(u.ID);
        opt.textContent =
          (u.LAST_NAME || '') +
          ' ' +
          (u.NAME || '') +
          (isUserUnavailable(u.ID) ? ' (недоступен)' : '');
        sel.appendChild(opt);
      }
    });
  }
  document.getElementById('modal-delegate').style.display = 'flex';
}

function submitDelegate(e) {
  e.preventDefault();
  const id = document.getElementById('delegate-id').value;
  const toUserId = document.getElementById('delegate-to').value;
  const note = document.getElementById('delegate-note').value.trim();
  if (!toUserId) return showToast('Выберите сотрудника', 'error');
  const btn = document.getElementById('btn-delegate-save');
  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Делегирование...';
  }
  delegatePurchase(parseInt(id), parseInt(toUserId), note, function (ok) {
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Делегировать';
    }
    if (ok) closeModal('modal-delegate');
  });
}

window.openDelegateModal = openDelegateModal;
window.submitDelegate = submitDelegate;
```

## src/js/ui/modals/edit-amount.js

**Размер:** 1457 байт · **Строк:** 39 · **SHA-256:** `2d972f2aea34a2380a206c3b4f5cb91a2483d82486dede57ddbab7be603508ec`

```js
// js/ui/modals/edit-amount.js — Модалка изменения суммы

function openEditAmountModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  document.getElementById('edit-amount-id').value = id;
  document.getElementById('edit-amount-value').value =
    parseAmount(item[actualFields.amountProduct]) || '';
  document.getElementById('modal-edit-amount').style.display = 'flex';
}

function submitEditAmount(e) {
  e.preventDefault();
  const id = document.getElementById('edit-amount-id').value;
  const amount = document.getElementById('edit-amount-value').value;
  const parsed = parseAmount(amount);
  const numeric = parsed === '' ? 0 : parseFloat(parsed);
  const fields = { [actualFields.amountProduct]: numeric };
  logAction('Обновление суммы...', 'info');
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
    (res) => {
      if (res.error()) {
        logAction('Ошибка: ' + getApiErrorMessage(res), 'error');
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      } else {
        logAction('Сумма обновлена', 'success');
        showToast('Сумма обновлена');
        closeModal('modal-edit-amount');
        invalidateSuggestions();
        loadAllData();
      }
    },
  );
}

window.openEditAmountModal = openEditAmountModal;
window.submitEditAmount = submitEditAmount;
```

## src/js/ui/modals/executor.js

**Размер:** 8141 байт · **Строк:** 219 · **SHA-256:** `b5c9caafc001af4ac8b188b69523e1b4e43b3db9c4113cdb0c365829bcaa27ea`

```js
// js/ui/modals/executor.js — Модалка выбора исполнителя

// ✅ Promise-обёртка над BX24.callMethod для async/await
function bx24Call(method, params) {
  return new Promise(function (resolve, reject) {
    BX24.callMethod(method, params, function (res) {
      if (res && res.error()) reject(new Error(getApiErrorMessage(res)));
      else resolve(res);
    });
  });
}

function openExecutorModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;

  const taskId = item[actualFields.taskVyborSotr];
  if (!taskId || !String(taskId).match(/^\d+$/)) {
    showToast('Задача на выбор исполнителя не найдена', 'error');
    return;
  }

  const mgrRaw = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrRaw) ? mgrRaw : mgrRaw ? [mgrRaw] : [];
  const hasValidManager = mgrIds.some(function (m) {
    return parseInt(m, 10) > 0;
  });
  if (hasValidManager) {
    showToast('Исполнитель уже выбран. Откройте карточку закупки.', 'info');
    openViewModal(id);
    return;
  }

  document.getElementById('executor-id').value = id;
  document.getElementById('executor-task-id').value = taskId;
  document.getElementById('executor-title').innerText = 'Выбор исполнителя — закупка №' + id;
  document.getElementById('executor-desc').value = getShortDesc(item);

  let deptId = '';
  const deptVal = item[actualFields.dept];
  if (deptVal) deptId = String(Array.isArray(deptVal) ? deptVal[0] : deptVal);

  const sel = document.getElementById('executor-to');
  sel.innerHTML = '';
  const optEmpty = document.createElement('option');
  optEmpty.value = '';
  optEmpty.textContent = '-- Выберите сотрудника из отдела --';
  sel.appendChild(optEmpty);

  const addedIds = new Set();
  let added = 0;

  // ✅ XSS-fix: опции создаются через createElement/textContent
  allUsers.forEach((u) => {
    if (String(u.ACTIVE) === 'N') return;
    const depts = Array.isArray(u.UF_DEPARTMENT)
      ? u.UF_DEPARTMENT
      : u.UF_DEPARTMENT
        ? [u.UF_DEPARTMENT]
        : [];
    const inDept = deptId ? depts.some((d) => String(d) === deptId) : false;
    const isSelf = String(u.ID) === String(currentUser.ID);
    if (inDept || isSelf) {
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent =
        (u.LAST_NAME || '') +
        ' ' +
        (u.NAME || '') +
        (isSelf ? ' (я)' : '') +
        (isUserUnavailable(u.ID) ? ' (недоступен)' : '');
      sel.appendChild(opt);
      addedIds.add(String(u.ID));
      added++;
    }
  });
  if (added === 0) {
    allUsers.forEach((u) => {
      if (String(u.ACTIVE) === 'N') return;
      const isSelf = String(u.ID) === String(currentUser.ID);
      const opt = document.createElement('option');
      opt.value = String(u.ID);
      opt.textContent =
        (u.LAST_NAME || '') +
        ' ' +
        (u.NAME || '') +
        (isSelf ? ' (я)' : '') +
        (isUserUnavailable(u.ID) ? ' (недоступен)' : '');
      sel.appendChild(opt);
      addedIds.add(String(u.ID));
    });
  }
  if (currentUser && currentUser.ID && !addedIds.has(String(currentUser.ID))) {
    const cu = allUsers.find((u) => String(u.ID) === String(currentUser.ID));
    const opt = document.createElement('option');
    opt.value = String(currentUser.ID);
    opt.textContent =
      (cu ? cu.LAST_NAME + ' ' + cu.NAME : userNames[currentUser.ID] || 'Я') + ' (я)';
    sel.appendChild(opt);
  }
  document.getElementById('modal-executor').style.display = 'flex';
}

// ✅ async/await + try/finally (кнопка всегда разблокируется)
async function submitExecutor(e) {
  e.preventDefault();

  const id = parseInt(document.getElementById('executor-id').value, 10);
  const taskId = parseInt(document.getElementById('executor-task-id').value, 10);
  const toUserId = parseInt(document.getElementById('executor-to').value, 10);

  // ✅ FIX (аудит #12): валидация id и taskId (могли стать NaN при гонке с закрытием)
  if (!id) {
    showToast('Некорректный ID закупки', 'error');
    return;
  }
  if (!taskId) {
    showToast('Задача на выбор исполнителя не найдена', 'error');
    return;
  }
  if (!toUserId) {
    showToast('Выберите сотрудника', 'error');
    return;
  }
  if (isUserUnavailable(toUserId)) {
    showToast('Сотрудник недоступен (отсутствие)', 'error');
    return;
  }

  const btn = document.getElementById('btn-executor-save');
  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Утверждение...';
  }

  const item = items.find((i) => i.id === id);
  logAction('Утверждение исполнителя ' + toUserId + ' для закупки ' + id, 'info');

  try {
    // 1. Закрываем задачу на выбор исполнителя
    try {
      await bx24Call('tasks.task.update', {
        taskId: taskId,
        fields: { ACCOMPLICES: [toUserId], STATUS: 5 },
      });
      logAction('Задача закрыта, соисполнитель назначен', 'success');
    } catch (err) {
      logAction('Ошибка обновления задачи: ' + err.message, 'error');
    }

    // 2. Записываем менеджера и переводим стадию
    const sborStageId = getStageIdByName('сбор данных');
    const updFields = {};
    updFields[actualFields.manager] = [String(toUserId)];
    if (sborStageId) updFields.stageId = sborStageId;

    await bx24Call('crm.item.update', { entityTypeId: ENTITY_TYPE_ID, id: id, fields: updFields });

    if (item) {
      item[actualFields.manager] = [String(toUserId)];
      if (sborStageId) item.stageId = sborStageId;
    }

    closeModal('modal-executor');
    showToast('Исполнитель утверждён: ' + (userNames[toUserId] || toUserId), 'success');

    // 3. Групповой статус
    try {
      if (item) groupStatusNotify(item, 'assigned', 'group_assigned_' + item.id + '_' + toUserId);
    } catch (err) {
      logAction('Ошибка группового статуса: ' + err.message, 'error');
    }

    // 4. Создание задачи сбора данных (если ещё нет)
    try {
      if (item && !item[actualFields.taskSbor]) {
        const shortDescText = getShortDesc(item);
        const headId = resolveDeptHeadId(item, true);
        const taskPayload = {
          TITLE: '[🛒] Сбор данных и расчет по закупке',
          RESPONSIBLE_ID: toUserId,
          CREATED_BY: parseInt(systemUserId) || 1,
          DESCRIPTION: 'Необходимо собрать данные по закупке "' + shortDescText + '".',
          STATUS: 2,
          ADD_IN_REPORT: 'Y',
        };
        if (headId) taskPayload.OBSERVERS = [headId];

        const tr2 = await bx24Call('tasks.task.add', { fields: taskPayload });
        const newTaskId = tr2.data().task.id;
        notifyCollectData(toUserId, item);
        await bx24Call('crm.item.update', {
          entityTypeId: ENTITY_TYPE_ID,
          id: id,
          fields: { [actualFields.taskSbor]: String(newTaskId) },
        });
        loadAllData();
      } else {
        if (item) notifyCollectData(toUserId, item);
        loadAllData();
      }
    } catch (err) {
      logAction('Ошибка уведомления менеджера: ' + err.message, 'error');
      loadAllData();
    }
  } catch (err) {
    logAction('Ошибка утверждения исполнителя: ' + err.message, 'error');
    showToast('Ошибка: ' + err.message, 'error');
  } finally {
    // ✅ Кнопка всегда разблокируется
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Утвердить';
    }
  }
}

window.openExecutorModal = openExecutorModal;
window.submitExecutor = submitExecutor;
```

## src/js/ui/modals/past.js

**Размер:** 2509 байт · **Строк:** 67 · **SHA-256:** `509885d62c2d057eb3e6e362950dddd2cce6917b5ff9269f279be7f1f12d602c`

```js
// js/ui/modals/past.js — Модалка "Выбрать из прошлых закупок"

function openPastItemsModal() {
  buildItemSuggestions();
  const search = document.getElementById('past-search');
  if (search) search.value = '';
  renderPastItems();
  document.getElementById('modal-past').style.display = 'flex';
}

function renderPastItems() {
  const list = document.getElementById('past-list');
  if (!list) return;
  const q = (document.getElementById('past-search').value || '').trim().toLowerCase();
  const all = buildItemSuggestions();
  const filtered = q
    ? all.filter(function (r) {
        return (
          r.name.toLowerCase().indexOf(q) !== -1 ||
          (r.supplier || '').toLowerCase().indexOf(q) !== -1
        );
      })
    : all;
  if (!filtered.length) {
    list.innerHTML =
      '<div class="past-empty">Ничего не найдено. Добавьте первую позицию вручную — она появится в истории после сохранения.</div>';
    return;
  }
  list.innerHTML = filtered
    .map(function (r, idx) {
      return `<label class="past-row">
      <input type="checkbox" class="past-check" data-idx="${idx}">
      <div class="past-info">
        <div class="past-name">${escapeHtml(r.name)}</div>
        <div class="past-meta">${r.price > 0 ? '<span class="p-price">' + r.price.toFixed(2) + ' ₽</span>' : ''}${r.supplier ? ' · ' + escapeHtml(r.supplier) : ''}${r.purpose ? ' · ' + escapeHtml(r.purpose) : ''}</div>
      </div>
      <span class="past-count">${r.count}×</span>
    </label>`;
    })
    .join('');
  list._filtered = filtered;
}

function addSelectedPastItems() {
  const list = document.getElementById('past-list');
  const checks = list.querySelectorAll('.past-check:checked');
  if (!checks.length) return showToast('Выберите хотя бы одну позицию', 'error');
  checks.forEach(function (ch) {
    const rec = list._filtered[+ch.dataset.idx];
    addDetailRow({
      name: rec.name,
      link: rec.link || '',
      qty: rec.qty || '',
      price: rec.price || '',
      supplier: rec.supplier || '',
      purpose: rec.purpose || '',
    });
  });
  closeModal('modal-past');
  showToast('Добавлено позиций: ' + checks.length, 'success');
  calculateAllTotals();
  maybeAutoFillShortDesc();
}

window.openPastItemsModal = openPastItemsModal;
window.renderPastItems = renderPastItems;
window.addSelectedPastItems = addSelectedPastItems;
```

## src/js/ui/modals/upload.js

**Размер:** 5306 байт · **Строк:** 122 · **SHA-256:** `66d3f2ad02cd3259c087a8f601ba89e89f3490939a9ee83ea7a35ea8ca067694`

```js
// js/ui/modals/upload.js — Модалка загрузки входящего счёта

function openUploadModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const stage = spStages[item.stageId];
  const stName = stage ? stage.name.toLowerCase().replace(/ё/g, 'е') : '';
  if (!stName.includes('загрузка')) {
    showToast('Счёт уже передан экономисту — загрузка/замена недоступна', 'info');
    return;
  }
  document.getElementById('form-upload').reset();
  document.getElementById('upload-id').value = id;
  const nameDisplay = document.getElementById('file-name-display');
  const fileInput = document.getElementById('upload-file');
  const fileInfo = getFileInfo(item, actualFields.fileInvoice);
  if (fileInfo && fileInfo.url) {
    nameDisplay.innerText = 'Уже загружен: ' + fileInfo.name + ' (можно заменить)';
    nameDisplay.style.color = '#10b981';
  } else {
    nameDisplay.innerText = 'Нажмите, чтобы выбрать файл';
    nameDisplay.style.color = '#0f172a';
  }

  const modal = document.querySelector('#modal-upload .modal');
  if (modal) modal.style.borderTop = `6px solid ${stage ? stage.color : '#64748b'}`;
  if (item[actualFields.deadlinePay])
    document.getElementById('upload-deadline').value = String(item[actualFields.deadlinePay]).split(
      'T',
    )[0];
  document.getElementById('modal-upload').style.display = 'flex';
}

function submitUpload(e) {
  e.preventDefault();
  const id = document.getElementById('upload-id').value;
  const fileInput = document.getElementById('upload-file');
  const deadline = document.getElementById('upload-deadline').value;
  const item = items.find((i) => i.id == id);
  const existingFile = item ? getFileInfo(item, actualFields.fileInvoice) : null;
  const hasNewFile = fileInput.files.length > 0;

  if (!hasNewFile && !existingFile) return showToast('Выберите файл счёта', 'error');

  const doUpdate = (filePayload) => {
    const targetStageId = getStageIdByName('обработка');
    const fields = { [actualFields.deadlinePay]: deadline };
    if (filePayload) fields[actualFields.fileInvoice] = filePayload;
    if (targetStageId) fields.stageId = targetStageId;

    logAction('Сохранение счёта...', 'info');
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        if (res.error()) {
          logAction('Ошибка загрузки счёта: ' + getApiErrorMessage(res), 'error');
          showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
          return;
        }
        logAction('Счёт загружен', 'success');
        if (item) {
          if (filePayload) item[actualFields.fileInvoice] = filePayload;
          item[actualFields.deadlinePay] = deadline;
          if (targetStageId) item.stageId = targetStageId;
        }
        // ✅ FIX: Убран лишний crm.item.get — используем локальный item
        try {
          // ✅ FIX: Уведомление уходит экономисту (руководителю econ-отдела), а не просто руководителю отдела закупки
          const deptVal = item[actualFields.dept];
          const deptId = String(Array.isArray(deptVal) ? deptVal[0] : deptVal || '');
          let econId = null;
          if (settings.econDepts && settings.econDepts.includes(deptId)) {
            econId = settings.deptHeads[deptId] ? parseInt(settings.deptHeads[deptId], 10) : null;
            if (!econId) {
              const d = departments.find((x) => String(x.ID) === deptId);
              if (d && d.UF_HEAD) econId = parseInt(d.UF_HEAD, 10);
            }
          }
          if (!econId) econId = resolveDeptHeadId(item, true); // fallback

          if (econId) notifyInvoiceUploaded(econId, item);
        } catch (e) {
          logAction('Ошибка уведомления по счёту: ' + e.message, 'error');
        }
        try {
          groupStatusNotify(item, 'invoice_received');
        } catch (e) {
          logAction('Ошибка группового статуса по счёту: ' + e.message, 'error');
        }
        closeModal('modal-upload');
        invalidateSuggestions();
        loadAllData();
      },
    );
  };

  if (hasNewFile) {
    const file = fileInput.files[0];
    // ✅ FIX: Лимит размера файла (10 МБ)
    if (file.size > 10 * 1024 * 1024) {
      return showToast('Файл слишком большой (макс. 10 МБ)', 'error');
    }
    logAction('Чтение файла...', 'info');
    const reader = new FileReader();
    // ✅ FIX: Обработка ошибки чтения файла
    reader.onerror = function () {
      showToast('Ошибка чтения файла', 'error');
      logAction('FileReader error', 'error');
    };
    reader.onload = function (evt) {
      const base64 = evt.target.result.split(',')[1];
      doUpdate([[file.name, base64]]);
    };
    reader.readAsDataURL(file);
  } else {
    doUpdate(null);
  }
}

window.openUploadModal = openUploadModal;
window.submitUpload = submitUpload;
```

## src/js/ui/modals/view.js

**Размер:** 8243 байт · **Строк:** 143 · **SHA-256:** `4af3b5d05f8d64880968a0a83b1d1013ae7d9b90b62f26d0f1dd0585bef11d8c`

```js
// js/ui/modals/view.js — Модалка просмотра закупки

function openViewModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const mainTitle = cleanText(item.title) || 'Детали закупки';
  const shortDesc = getShortDesc(item);
  document.getElementById('view-title').innerText = mainTitle;
  const c = getCreatorInfo(item);
  const creatorName = escapeHtml(c.name);
  const creatorDept = escapeHtml(c.dept);
  const mgrVal = item[actualFields.manager];
  const mgrIds = Array.isArray(mgrVal) ? mgrVal : mgrVal ? [mgrVal] : [];
  const managerName = escapeHtml(
    mgrIds
      .map((m) => userNames[m])
      .filter(Boolean)
      .join(', ') || '—',
  );
  const deptName = escapeHtml(getDisplayValue(item, actualFields.dept, 'dept'));
  const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup]);
  const createdDate = new Date(item.createdTime).toLocaleDateString('ru-RU');
  const econComment = escapeHtml(cleanText(item[actualFields.comment]));
  const commentAuthorName = escapeHtml(userNames[item.updatedBy] || 'Система');
  const postponeDate = item[actualFields.postponeDate];
  const isPostponed = postponeDate && new Date(postponeDate) > new Date();
  const safePostponeDateStr = isPostponed
    ? escapeHtml(new Date(postponeDate).toLocaleDateString('ru-RU'))
    : '';
  const totalAmount = calculateTotalAmount(item);
  const productAmount = parseAmount(item[actualFields.amountProduct]) || 0;
  const deliveryAmount = parseAmount(item[actualFields.amountDelivery]) || 0;
  const combinedDirText = escapeHtml(resolveCombinedDir(item) || '—');
  const safeShortDesc = escapeHtml(shortDesc);
  const canSeeInvoice = !(activeTab === 'all' && currentRole !== 'admin' && currentRole !== 'econ');
  let html = `${isPostponed ? `<div class="note-badge postponed mt-15">Отложено до: ${safePostponeDateStr}</div>` : ''}
<div class="view-meta-block">
<div class="view-dates-row">
<div class="view-date-item"><div class="view-date-label">Дата создания</div><div class="view-date-value">${escapeHtml(createdDate)}</div></div>
<div class="view-date-item"><div class="view-date-label">Крайний срок</div><div class="view-date-value">${deadlineDisplay}</div></div>
</div>
<div class="view-meta-cards">
<div class="view-meta-card"><div class="view-meta-card-label">Заказчик</div><div class="view-meta-card-value">${creatorName} <span class="text-secondary">(${creatorDept})</span></div></div>
${currentRole !== 'manager' ? `<div class="view-meta-card"><div class="view-meta-card-label">Исполнитель</div><div class="view-meta-card-value">${deptName}</div></div>` : ''}
${managerName !== '—' ? `<div class="view-meta-card"><div class="view-meta-card-label">Менеджер</div><div class="view-meta-card-value">${managerName}</div></div>` : ''}
${combinedDirText !== '—' ? `<div class="view-meta-card"><div class="view-meta-card-label">Раздел/Напр</div><div class="view-meta-card-value">${combinedDirText}</div></div>` : ''}
</div>
</div>
<div class="view-content-block">
<div><div class="view-short-desc-label">Что нужно закупить (Кратко):</div><div class="view-short-desc-value">${safeShortDesc}</div></div>
<div class="view-details-divider calc-details-row">
<div><span class="view-details-label">Сумма товаров:</span> <b>${escapeHtml(formatMoney(productAmount))}</b></div>
<div><span class="view-details-label">Сумма доставки:</span> <b>${escapeHtml(formatMoney(deliveryAmount))}</b></div>
<div class="calc-total"><span class="view-details-label calc-total-label">ИТОГО:</span> ${escapeHtml(formatMoney(totalAmount))}</div>
</div>`;
  const names = item[actualFields.detailName] || [];
  const purposes = item[actualFields.detailPurpose] || [];
  const prices = item[actualFields.detailPrice] || [];
  const qtys = item[actualFields.detailQty] || [];
  const links = item[actualFields.detailLink] || [];
  const suppliers = item[actualFields.detailSupplier] || [];
  const arrArtRaw = actualFields.detailArticle ? item[actualFields.detailArticle] || [] : [];
  const arrNoteRaw = actualFields.detailNote ? item[actualFields.detailNote] || [] : [];
  const hasDetails = names.some((n) => n && n.trim() !== '');
  if (hasDetails) {
    html +=
      `<div class="view-details-divider"><div class="view-details-label">Детализация:</div><div class="detail-table-wrapper"><table class="detail-table"><thead><tr>` +
      `<th class="col-view-name">Наименование</th>` +
      `<th class="col-view-purpose">Цель</th>` +
      `<th class="col-view-price">Цена за 1 шт. без учета доставки</th>` +
      `<th class="col-view-qty">Кол-во</th>` +
      `<th class="col-view-total">Всего</th>` +
      `<th class="col-view-supplier">Поставщик</th>` +
      `<th class="col-view-article">Артикул</th>` +
      `<th class="col-view-note">Примечание</th>` +
      `<th class="col-view-link">Ссылка</th>` +
      `</tr></thead><tbody>`;
    const arrN = Array.isArray(names) ? names : [names];
    const arrP = Array.isArray(purposes) ? purposes : [purposes];
    const arrPr = Array.isArray(prices) ? prices : [prices];
    const arrQ = Array.isArray(qtys) ? qtys : [qtys];
    const arrL = Array.isArray(links) ? links : [links];
    const arrS = Array.isArray(suppliers) ? suppliers : [suppliers];
    const arrArt = Array.isArray(arrArtRaw) ? arrArtRaw : [arrArtRaw];
    const arrNote = Array.isArray(arrNoteRaw) ? arrNoteRaw : [arrNoteRaw];
    const maxLen = Math.max(
      arrN.length,
      arrP.length,
      arrQ.length,
      arrL.length,
      arrPr.length,
      arrS.length,
      arrArt.length,
      arrNote.length,
    );
    for (let i = 0; i < maxLen; i++) {
      const rowPrice = parseAmount(arrPr[i]) || 0;
      const rowQty = parseAmount(arrQ[i]) || 0;
      const rowTotal = rowPrice * rowQty;
      const safeName = escapeHtml(arrN[i] || '');
      const safePurpose = escapeHtml(arrP[i] || '');
      const safeSupplier = escapeHtml(arrS[i] || '');
      const safeArticle = escapeHtml(arrArt[i] || '');
      const safeNote = escapeHtml(arrNote[i] || '');
      const rawLink = arrL[i] || '';
      const safeLink = rawLink && isSafeHttpUrl(rawLink) ? escapeHtml(rawLink) : '';
      html += `<tr>
<td class="cell-name">${safeName}</td>
<td>${safePurpose}</td>
<td>${rowPrice > 0 ? rowPrice.toFixed(2) : ''}</td>
<td>${escapeHtml(String(arrQ[i] || ''))}</td>
<td>${rowTotal > 0 ? rowTotal.toFixed(2) : ''}</td>
<td>${safeSupplier}</td>
<td>${safeArticle}</td>
<td class="cell-note">${safeNote}</td>
<td>${safeLink ? `<a class="file-link" href="${safeLink}" target="_blank" rel="noopener noreferrer">Открыть</a>` : ''}</td>
</tr>`;
    }
    html += `</tbody></table></div></div>`;
  } else {
    html += `<div class="view-details-divider"><p class="text-italic-muted">Детализация не заполнена.</p></div>`;
  }
  html += `</div>`;
  const fileInfo = getFileInfo(item, actualFields.fileInvoice);
  if (fileInfo && fileInfo.url && isSafeHttpUrl(fileInfo.url) && canSeeInvoice) {
    html += `<h3 class="modal-h3">Файлы:</h3><a class="file-attachment" href="${escapeHtml(fileInfo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(fileInfo.name)}</a>`;
  }
  if (econComment) {
    html += `<div class="note-comment-box mt-20"><b>Комментарий (${commentAuthorName}):</b> ${econComment}</div>`;
  }
  const histField = actualFields.delegateHistory;
  const hist = histField && item[histField] ? String(item[histField]) : '';
  if (hist) {
    html += `<div class="note-comment-box comment-box-highlight mt-20"><b>История делегирований:</b><div class="text-pre-wrap">${escapeHtml(hist)}</div></div>`;
  }
  document.getElementById('view-body').innerHTML = html;
  const stage = spStages[item.stageId];
  const stageColor = stage ? stage.color : '#64748b';
  document.getElementById('view-modal-content').style.borderTop = `6px solid ${stageColor}`;
  document.getElementById('modal-view').style.display = 'flex';
}

window.openViewModal = openViewModal;
```

## src/js/ui/parsers/ai-parser.js

**Размер:** 31682 байт · **Строк:** 767 · **SHA-256:** `7d0154bc6eb6cc3e93e65a40952f9e15ee34ddcf658dfea5b6c9541da523c626`

```js
// js/ui/parsers/ai-parser.js — Автоматическое заполнение полей позиции товара.

(function () {
  'use strict';
  var AI_TIMEOUT_MS = 45000;
  var PARSE_TIMEOUT_MS = 7000;
  var AI_MAX_DIM = 800;
  var AI_JPEG_QUALITY = 0.85;
  var AI_MAX_PAYLOAD_KB = 16;
  var ICON_LINK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  var ICON_AI =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>';
  var ICON_UPLOAD =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
  var _lastMode = localStorage.getItem('ai_parse_mode_last') || 'standard';

  // Обсерверы и paste-обработчик живут в течение жизни страницы (page-lifetime):
  // они уже guard'ят видимость модалки внутри себя, поэтому не создают утечек,
  // но при этом обеспечивают декорацию новых позиций. Отключаем их только на
  // beforeunload (финальная очистка).
  var _observers = [];
  var _pasteHandlerFn = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[c];
    });
  }

  function workerUrl() {
    return window.LINK_PARSER_WORKER_URL || 'https://zakupki-proxy.artemgvardin1.workers.dev';
  }

  function compressImageToBase64(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var objUrl = URL.createObjectURL(file);
      img.onload = function () {
        try {
          var w = img.naturalWidth,
            h = img.naturalHeight;
          if (!w || !h) {
            URL.revokeObjectURL(objUrl);
            return reject(new Error('Не удалось прочитать изображение'));
          }
          var canvas = document.createElement('canvas');
          var ctx = canvas.getContext('2d');
          function encode(dim, quality) {
            var scale = Math.min(1, dim / Math.max(w, h));
            var cw = Math.max(1, Math.round(w * scale)),
              ch = Math.max(1, Math.round(h * scale));
            canvas.width = cw;
            canvas.height = ch;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);
            return String(canvas.toDataURL('image/jpeg', quality)).split(',')[1] || '';
          }
          var qualities = [AI_JPEG_QUALITY, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2];
          var dims = [AI_MAX_DIM, 640, 480, 400];
          var b64 = encode(dims[0], qualities[0]);
          var finalSize = b64.length / 1024;
          if (finalSize > AI_MAX_PAYLOAD_KB) {
            for (var q = 1; q < qualities.length && finalSize > AI_MAX_PAYLOAD_KB; q++) {
              b64 = encode(dims[0], qualities[q]);
              finalSize = b64.length / 1024;
            }
            for (var d = 1; d < dims.length && finalSize > AI_MAX_PAYLOAD_KB; d++) {
              for (var q2 = 0; q2 < qualities.length && finalSize > AI_MAX_PAYLOAD_KB; q2++) {
                b64 = encode(dims[d], qualities[q2]);
                finalSize = b64.length / 1024;
              }
            }
          }
          // Превышение лимита — reject, а не console.warn
          if (finalSize > AI_MAX_PAYLOAD_KB) {
            URL.revokeObjectURL(objUrl);
            return reject(
              new Error(
                'Не удалось сжать изображение до ' +
                  AI_MAX_PAYLOAD_KB +
                  ' КБ. Попробуйте сделать скриншот меньше.',
              ),
            );
          }
          URL.revokeObjectURL(objUrl);
          resolve(b64);
        } catch (e) {
          URL.revokeObjectURL(objUrl);
          reject(e);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Файл не является изображением или повреждён'));
      };
      img.src = objUrl;
    });
  }

  var _modalBuilt = false;
  var _aiFile = null;

  function ensureModal() {
    if (_modalBuilt) return;
    if (document.getElementById('modal-ai-parse')) {
      _modalBuilt = true;
      return;
    }
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div id="modal-ai-parse" class="modal-overlay modal-ai" style="display:none;">' +
      '<div class="modal">' +
      '<div class="modal-header">' +
      '<h2>' +
      ICON_AI +
      ' Автоматическое заполнение</h2>' +
      '<button type="button" class="btn-close" onclick="closeModal(\'modal-ai-parse\')">&times;</button>' +
      '</div>' +
      '<div class="modal-body">' +
      '<p class="ai-hint">💡 <b>Совет:</b> Снимайте только область с товаром и ценой (не весь экран). <b>Цену со скидкой определяет только режим «Анализ с помощью ИИ»</b> по скриншоту; режим «по ссылке» читает цену из мета-тегов и скидку не видит.</p>' +
      '<div class="ai-field">' +
      '<label class="ai-label">1. Изображение товара (опционально)</label>' +
      '<div class="ai-drop" id="ai-drop-zone">' +
      ICON_UPLOAD +
      '<span id="ai-drop-text">Перетащите, выберите или вставьте из буфера (Ctrl+V)</span>' +
      '<div class="ai-file-name" id="ai-file-name"></div>' +
      '<input type="file" id="ai-file-input" accept="image/png,image/jpeg,image/webp">' +
      '</div>' +
      '<div class="ai-preview" id="ai-preview"><img id="ai-preview-img" alt="превью"></div>' +
      '</div>' +
      '<div class="ai-field">' +
      '<label class="ai-label" for="ai-url-input">2. Ссылка на товар (опционально)</label>' +
      '<input type="url" id="ai-url-input" class="ai-input" placeholder="https://...">' +
      '</div>' +
      '<div class="ai-field">' +
      '<label class="ai-label">Способ получения данных</label>' +
      '<div class="ai-radio-group">' +
      '<label class="ai-radio"><input type="radio" name="ai-parse-mode" value="ai"> <span>Анализ с помощью ИИ</span></label>' +
      '<label class="ai-radio selected"><input type="radio" name="ai-parse-mode" value="standard" checked> <span>Автоматическое определение по ссылке</span></label>' +
      '</div>' +
      '</div>' +
      '<div class="ai-status" id="ai-parse-status"></div>' +
      '</div>' +
      '<div class="modal-footer">' +
      '<button type="button" class="btn" onclick="closeModal(\'modal-ai-parse\')">Отмена</button>' +
      '<button type="button" class="btn btn-link-save" onclick="saveAiLinkOnly()">Сохранить ссылку</button>' +
      '<button type="button" class="btn btn-ai-run" id="btn-run-ai-parse" onclick="runAiParse()">' +
      '<span id="ai-parse-btn-text">Просканировать</span>' +
      '</button>' +
      '</div>' +
      '</div>' +
      '</div>';
    document.body.appendChild(wrap.firstElementChild);
    bindModalEvents();
    bindPasteHandler();
    _modalBuilt = true;
  }

  function bindModalEvents() {
    var drop = document.getElementById('ai-drop-zone');
    var input = document.getElementById('ai-file-input');
    if (!drop || !input) return;
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) {
        e.preventDefault();
        e.stopPropagation();
        drop.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) {
        e.preventDefault();
        e.stopPropagation();
        drop.classList.remove('dragover');
      });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && f.type.indexOf('image/') === 0) setAiFile(f);
    });
    input.addEventListener('change', function () {
      if (input.files && input.files[0]) setAiFile(input.files[0]);
    });
    document.querySelectorAll('.ai-radio input[name="ai-parse-mode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        _lastMode = r.value;
        localStorage.setItem('ai_parse_mode_last', _lastMode);
        document.querySelectorAll('.ai-radio').forEach(function (l) {
          l.classList.remove('selected');
        });
        if (r.closest('.ai-radio')) r.closest('.ai-radio').classList.add('selected');
      });
    });
  }

  // Paste-обработчик — page-lifetime (guard'ит видимость модалки внутри).
  function bindPasteHandler() {
    if (_pasteHandlerFn) return;
    _pasteHandlerFn = function (e) {
      if (!document.getElementById('modal-ai-parse')) return;
      if (document.getElementById('modal-ai-parse').style.display === 'none') return;
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image/') === 0) {
          var file = items[i].getAsFile();
          if (file) {
            setAiFile(file);
            setStatus('✅ Изображение вставлено из буфера: ' + file.name, 'ok');
          }
          break;
        }
      }
    };
    document.addEventListener('paste', _pasteHandlerFn);
  }

  function removePasteHandler() {
    if (_pasteHandlerFn) {
      document.removeEventListener('paste', _pasteHandlerFn);
      _pasteHandlerFn = null;
    }
  }

  function setAiFile(file) {
    _aiFile = file;
    var drop = document.getElementById('ai-drop-zone');
    var nameEl = document.getElementById('ai-file-name');
    var textEl = document.getElementById('ai-drop-text');
    var preview = document.getElementById('ai-preview');
    var previewImg = document.getElementById('ai-preview-img');
    if (nameEl) nameEl.textContent = file.name;
    if (textEl) textEl.style.display = 'none';
    if (drop) drop.classList.add('has-file');
    if (preview && previewImg) {
      var objUrl = URL.createObjectURL(file);
      previewImg.onload = function () {
        URL.revokeObjectURL(objUrl);
      };
      previewImg.src = objUrl;
      preview.classList.add('show');
    }
  }

  function clearAiFile() {
    _aiFile = null;
    var drop = document.getElementById('ai-drop-zone');
    var nameEl = document.getElementById('ai-file-name');
    var textEl = document.getElementById('ai-drop-text');
    var preview = document.getElementById('ai-preview');
    var input = document.getElementById('ai-file-input');
    if (input) input.value = '';
    if (nameEl) nameEl.textContent = '';
    if (textEl) textEl.style.display = '';
    if (drop) drop.classList.remove('has-file');
    if (preview) preview.classList.remove('show');
  }

  function decorate(root) {
    if (!root || root.dataset.aiDecorated === '1') return;
    var isCard = !!root.querySelector('.link-input-wrapper');
    var isTable = root.tagName === 'TR';
    if (!isCard && !isTable) return;
    root.dataset.aiDecorated = '1';
    if (isCard) {
      var wrapper = root.querySelector('.link-input-wrapper');
      var input = root.querySelector('.det-link');
      var v = input ? input.value : '';
      var label = root.querySelector('.pg-link label');
      if (label) label.style.display = 'none';
      wrapper.innerHTML =
        '<input type="url" class="det-link link-hidden" value="' +
        esc(v) +
        '">' +
        '<button type="button" class="btn-link-action ' +
        (v ? 'has-link' : '') +
        '" onclick="openAiParseModal(this)">' +
        '<span class="bl-txt">' +
        (v ? 'Изменить ссылку' : 'Добавить ссылку') +
        '</span></button>' +
        '<button type="button" class="btn-icon-link" title="Открыть ссылку" data-url="' +
        esc(v) +
        '" ' +
        'onclick="openLink(this)" ' +
        (v ? '' : 'disabled') +
        '>' +
        ICON_LINK +
        '</button>';
    } else {
      var tinput = root.querySelector('.data-det-link');
      var td = tinput ? tinput.closest('td') : null;
      if (!td) return;
      var tv = tinput.value || '';
      td.innerHTML =
        '<input type="url" class="data-det-link link-hidden" value="' +
        esc(tv) +
        '">' +
        '<button type="button" class="btn-link-action ' +
        (tv ? 'has-link' : '') +
        '" onclick="openAiParseModal(this)">' +
        '<span class="bl-txt">' +
        (tv ? 'Изменить ссылку' : 'Добавить ссылку') +
        '</span></button>' +
        '<button type="button" class="btn-icon-link" title="Открыть ссылку" data-url="' +
        esc(tv) +
        '" ' +
        'onclick="openLink(this)" ' +
        (tv ? '' : 'disabled') +
        '>' +
        ICON_LINK +
        '</button>';
    }
  }

  function decorateAll() {
    document.querySelectorAll('#purchase-items-container .pos-card').forEach(decorate);
    document.querySelectorAll('#data-detail-tbody tr').forEach(decorate);
  }

  var _obsStarted = false;

  function startObserver() {
    if (_obsStarted) return;
    _obsStarted = true;
    var cb = function () {
      decorateAll();
    };
    var container = document.getElementById('purchase-items-container');
    var tbody = document.getElementById('data-detail-tbody');
    // Обсерверы контейнеров — page-lifetime. Нужны, чтобы декорировать
    // новые позиции сразу после их добавления. Отключаем только на beforeunload.
    if (container) {
      var obs1 = new MutationObserver(cb);
      obs1.observe(container, { childList: true, subtree: true });
      _observers.push(obs1);
    }
    if (tbody) {
      var obs2 = new MutationObserver(cb);
      obs2.observe(tbody, { childList: true, subtree: true });
      _observers.push(obs2);
    }
    document.querySelectorAll('#data-detail-table thead th').forEach(function (th) {
      if (th.textContent.trim().toLowerCase() === 'ссылка') th.textContent = 'Действия';
    });
    decorateAll();
  }

  // Cleanup на закрытие модалки. ВАЖНО: обсерверы и paste-обработчик НЕ снимаем —
  // они page-lifetime и уже guard'ят видимость модалки. Снимаем только per-session
  // состояние, чтобы не держать ссылки на удалённые DOM-узлы.
  function cleanupAiParser() {
    window._aiParseTarget = null;
    _aiFile = null;
  }

  window.saveAiLinkOnly = function () {
    var target = window._aiParseTarget;
    if (!target || !target.input) return;
    var url = document.getElementById('ai-url-input').value.trim();
    if (url) {
      try {
        var parsed = new URL(url);
        if (['http:', 'https:'].indexOf(parsed.protocol) === -1) {
          setStatus('Ссылка должна быть http/https', 'err');
          return;
        }
      } catch (e) {
        setStatus('Введите корректную ссылку', 'err');
        return;
      }
    }
    target.input.value = url;
    var openBtn = target.root.querySelector('.btn-icon-link');
    if (openBtn) {
      openBtn.dataset.url = url;
      openBtn.disabled = !url;
    }
    if (typeof window.updateLinkBtnState === 'function') window.updateLinkBtnState(target.root);
    window.closeModal('modal-ai-parse');
    if (typeof window.showToast === 'function')
      window.showToast(url ? 'Ссылка сохранена' : 'Ссылка очищена', 'success');
  };

  window.openAiParseModal = function (btn) {
    ensureModal();
    var root = btn.closest('.pos-card') || btn.closest('tr');
    if (!root) return;
    var input = root.querySelector('.det-link') || root.querySelector('.data-det-link');
    var url = input ? input.value.trim() : '';
    window._aiParseTarget = { root: root, input: input };
    document.getElementById('ai-url-input').value = url;
    clearAiFile();
    setStatus('', 'none');
    document.getElementById('ai-parse-btn-text').innerText = 'Просканировать';
    document.getElementById('btn-run-ai-parse').disabled = false;
    try {
      var radio = document.querySelector('input[name="ai-parse-mode"][value="' + _lastMode + '"]');
      if (!radio) radio = document.querySelector('input[name="ai-parse-mode"][value="standard"]');
      if (radio) radio.checked = true;
      document.querySelectorAll('.ai-radio').forEach(function (l) {
        l.classList.remove('selected');
      });
      if (radio && radio.closest('.ai-radio')) radio.closest('.ai-radio').classList.add('selected');
    } catch (e) {}
    document.getElementById('modal-ai-parse').style.display = 'flex';
  };

  function setStatus(text, kind) {
    var el = document.getElementById('ai-parse-status');
    if (!el) return;
    if (kind === 'none') {
      el.className = 'ai-status';
      el.textContent = '';
      return;
    }
    el.className = 'ai-status show ' + (kind || 'info');
    el.textContent = text;
  }

  function applyParsed(root, data) {
    var isTable = root.tagName === 'TR';
    var sel = {
      name: isTable ? '.data-det-name' : '.det-name',
      price: isTable ? '.data-det-price' : '.det-price',
      supplier: isTable ? '.data-det-supplier' : '.det-supplier',
      note: isTable ? null : '.det-note',
    };
    function setIf(s, val) {
      if (!s) return;
      if (val == null || String(val).trim() === '') return;
      var el = root.querySelector(s);
      if (el && !String(el.value || '').trim()) {
        el.value = String(val).trim();
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    setIf(sel.name, data.name || data.title);
    setIf(sel.price, data.price);
    setIf(sel.supplier, data.supplier);
    if (sel.note) {
      var noteEl = root.querySelector(sel.note);
      if (noteEl) {
        var existing = String(noteEl.value || '').trim();
        var noteText = '';
        if (data.discountNote && String(data.discountNote).trim()) {
          noteText = 'Выгода: ' + String(data.discountNote).trim();
        } else if (data.priceDiscounted != null) {
          var discPrice = parseFloat(data.priceDiscounted);
          var regularPrice = parseFloat(data.price);
          if (
            !isNaN(discPrice) &&
            discPrice > 0 &&
            (isNaN(regularPrice) || discPrice !== regularPrice)
          ) {
            noteText = 'Цена со скидкой: ' + discPrice + ' ₽';
          }
        }
        if (
          noteText &&
          existing.indexOf('Выгода:') === -1 &&
          existing.indexOf('Цена со скидкой') === -1
        ) {
          noteEl.value = existing ? existing + '; ' + noteText : noteText;
          noteEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }
    if (isTable && typeof window.calculateDataRowTotal === 'function') {
      var p1 = root.querySelector('.data-det-price');
      if (p1) window.calculateDataRowTotal(p1);
    } else if (!isTable && typeof window.calculateRowTotal === 'function') {
      var p2 = root.querySelector('.det-price');
      if (p2) window.calculateRowTotal(p2);
    }
  }

  function fetchWithTimeout(url, options, ms) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      ctrl.abort();
    }, ms);
    return fetch(
      url,
      Object.assign({}, options, {
        signal: ctrl.signal,
        cache: 'no-store',
      }),
    )
      .then(function (r) {
        clearTimeout(timer);
        return r;
      })
      .catch(function (e) {
        clearTimeout(timer);
        if (e && e.name === 'AbortError') throw new Error('timeout');
        throw new Error('network:' + (e.message || 'failed'));
      });
  }

  function sendToAi(params, timeoutMs) {
    return fetchWithTimeout(
      workerUrl() + '/ai',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      },
      timeoutMs,
    ).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error((data && data.error) || 'Сервер вернул HTTP ' + res.status);
        if (data && data.error) throw new Error(data.error);
        return data;
      });
    });
  }

  window.runAiParse = function () {
    var target = window._aiParseTarget;
    if (!target) return;
    var url = document.getElementById('ai-url-input').value.trim();
    var mode = 'standard';
    try {
      var checkedRadio = document.querySelector('input[name="ai-parse-mode"]:checked');
      if (checkedRadio) mode = checkedRadio.value;
    } catch (e) {}
    var btn = document.getElementById('btn-run-ai-parse');
    var btnText = document.getElementById('ai-parse-btn-text');
    if (mode === 'standard' && !url) {
      setStatus('Укажите ссылку на товар.', 'err');
      return;
    }
    if (mode === 'ai' && !_aiFile && !url) {
      setStatus('Загрузите изображение или укажите ссылку.', 'err');
      return;
    }
    btn.disabled = true;
    btnText.innerText = 'Обработка...';

    if (mode === 'standard') {
      setStatus(
        '⏳ Пробую получить данные по ссылке (таймаут ' + PARSE_TIMEOUT_MS / 1000 + ' с)...',
        'info',
      );
      var parsePromise = fetchWithTimeout(
        workerUrl() + '/parse',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: url }),
        },
        PARSE_TIMEOUT_MS,
      ).then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error((data && data.error) || 'HTTP ' + res.status);
          if (!data || !data.success || !data.product) throw new Error('Пустой ответ');
          return { source: 'parse', data: data.product };
        });
      });

      parsePromise
        .then(function (result) {
          setStatus('✅ Данные получены по ссылке (скидку этот режим не определяет)', 'ok');
          if (url && target.input) {
            target.input.value = url;
            var openBtn = target.root.querySelector('.btn-icon-link');
            if (openBtn) {
              openBtn.dataset.url = url;
              openBtn.disabled = false;
            }
            if (typeof window.updateLinkBtnState === 'function')
              window.updateLinkBtnState(target.root);
          }
          applyParsed(target.root, result.data);
          if (typeof window.showToast === 'function')
            window.showToast('Данные заполнены по ссылке', 'success');
          window.closeModal('modal-ai-parse');
        })
        .catch(function (err) {
          if (!url) {
            setStatus('❌ Не удалось получить данные: ' + err.message, 'err');
            btn.disabled = false;
            btnText.innerText = 'Повторить';
            return;
          }
          setStatus('⏳ Не удалось получить данные по ссылке. Пробую анализ через ИИ...', 'info');
          var params = new URLSearchParams();
          params.append('url', url);

          sendToAi(params, AI_TIMEOUT_MS)
            .then(function (data) {
              if (url && target.input) {
                target.input.value = url;
                var openBtn = target.root.querySelector('.btn-icon-link');
                if (openBtn) {
                  openBtn.dataset.url = url;
                  openBtn.disabled = false;
                }
                if (typeof window.updateLinkBtnState === 'function')
                  window.updateLinkBtnState(target.root);
              }
              applyParsed(target.root, data || {});

              if (data && (data.name || data.price || data.supplier)) {
                var missingFields = [];
                if (!data.price) missingFields.push('цена');
                if (!data.name) missingFields.push('название');

                if (missingFields.length > 0) {
                  setStatus(
                    '⚠️ Не удалось определить: ' +
                      missingFields.join(', ') +
                      '. Загрузите скриншот для точного заполнения.',
                    'err',
                  );
                  btn.disabled = false;
                  btnText.innerText = 'Повторить';
                } else {
                  if (typeof window.showToast === 'function')
                    window.showToast('Данные заполнены через ИИ', 'success');
                  window.closeModal('modal-ai-parse');
                }
              } else {
                setStatus(
                  '⚠️ Не удалось получить данные по ссылке. Загрузите скриншот товара.',
                  'err',
                );
                btn.disabled = false;
                btnText.innerText = 'Повторить';
              }
            })
            .catch(function (aiErr) {
              var errMsg = aiErr.message || '';
              if (errMsg.indexOf('503') !== -1 || errMsg.indexOf('high demand') !== -1) {
                setStatus(
                  '❌ Сервис временно перегружен. Подождите 10 секунд и повторите, или загрузите изображение.',
                  'err',
                );
              } else {
                setStatus('❌ Не удалось получить данные: ' + errMsg, 'err');
              }
              btn.disabled = false;
              btnText.innerText = 'Повторить';
            });
        });
      return;
    }

    if (!_aiFile && !url) {
      setStatus('Загрузите изображение или укажите ссылку.', 'err');
      btn.disabled = false;
      btnText.innerText = 'Просканировать';
      return;
    }

    var prep = _aiFile ? compressImageToBase64(_aiFile) : Promise.resolve('');
    setStatus(_aiFile ? '⏳ Сжимаю изображение...' : '⏳ Отправляю ссылку на анализ...', 'info');

    prep
      .then(function (imageBase64) {
        var params = new URLSearchParams();
        if (url) params.append('url', url);
        if (imageBase64) params.append('imageBase64', imageBase64);

        var payloadSizeKB = (params.toString().length / 1024).toFixed(2);
        console.log('[AI-PARSER] Отправка, размер payload:', payloadSizeKB, 'KB');
        setStatus('⏳ Отправляю на анализ (размер ' + payloadSizeKB + ' КБ)...', 'info');
        return sendToAi(params, AI_TIMEOUT_MS);
      })
      .then(function (data) {
        if (url && target.input) {
          target.input.value = url;
          var openBtn = target.root.querySelector('.btn-icon-link');
          if (openBtn) {
            openBtn.dataset.url = url;
            openBtn.disabled = false;
          }
          if (typeof window.updateLinkBtnState === 'function')
            window.updateLinkBtnState(target.root);
        }
        applyParsed(target.root, data || {});

        if (data && (data.name || data.price || data.supplier)) {
          var missingFields = [];
          if (!data.price) missingFields.push('цена');
          if (!data.name) missingFields.push('название');

          if (missingFields.length > 0) {
            setStatus(
              '⚠️ Не удалось определить: ' +
                missingFields.join(', ') +
                '. Снимите область с ценой крупнее и повторите.',
              'err',
            );
            btn.disabled = false;
            btnText.innerText = 'Повторить';
          } else {
            if (typeof window.showToast === 'function')
              window.showToast('Данные заполнены через ИИ', 'success');
            window.closeModal('modal-ai-parse');
          }
        } else {
          setStatus('⚠️ Не удалось получить данные. Уточните изображение или ссылку.', 'err');
          btn.disabled = false;
          btnText.innerText = 'Повторить';
        }
      })
      .catch(function (err) {
        var errMsg = err.message || '';
        if (errMsg.indexOf('503') !== -1 || errMsg.indexOf('high demand') !== -1) {
          setStatus(
            '❌ Сервис временно перегружен. Подождите 10 секунд и повторите, или загрузите изображение.',
            'err',
          );
        } else {
          setStatus('❌ ' + errMsg, 'err');
        }
        btn.disabled = false;
        btnText.innerText = 'Повторить';
      });
  };

  function boot() {
    ensureModal();
    startObserver();
    ['modal-data', 'modal-create'].forEach(function (id) {
      var m = document.getElementById(id);
      if (m) {
        var obs = new MutationObserver(decorateAll);
        obs.observe(m, { attributes: true, attributeFilter: ['style'] });
        _observers.push(obs);
      }
    });

    // Обёртка closeModal для per-session cleanup (сброс _aiParseTarget).
    // ВНИМАНИЕ: origClose захватывается на момент boot(). Если другой модуль
    // позже обернёт window.closeModal ещё раз, наш wrapper вызовет предыдущую
    // версию — цепочка сохранится, но это хрупкий паттерн.
    var origClose = window.closeModal;
    window.closeModal = function (modalId) {
      if (modalId === 'modal-ai-parse') cleanupAiParser();
      if (origClose) origClose(modalId);
    };

    // Финальная очистка при уходе со страницы
    window.addEventListener('beforeunload', function () {
      _observers.forEach(function (obs) {
        try {
          obs.disconnect();
        } catch (e) {}
      });
      _observers = [];
      removePasteHandler();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
```

## src/js/ui/parsers/link-parser.js

**Размер:** 9451 байт · **Строк:** 248 · **SHA-256:** `35498d119088eb86bfa3843657b42749a01039141c193ec3b9c8d2e549660d4d`

```js
(function () {
  'use strict';

  const WORKER_URL = 'https://zakupki-proxy.artemgvardin1.workers.dev';

  // ============================================================
  // ЭВРИСТИКА УДАЛЕНА (по требованию).
  // Больше нет SUPPLIER_DOMAIN_MAP / getSupplierFromHostname /
  // cleanSlug / getSlugFromUrl / slugToRussianTitle / fillFallbackName.
  // Если Worker вернул блокировку/недоступность — поля НЕ заполняются
  // из ссылки, а возвращается ошибка. Обычный парсинг (/parse) оставлен.
  // ============================================================

  // ============================================================
  // 1. НОРМАЛИЗАЦИЯ НАЗВАНИЯ (не эвристика блокировки — оставляем)
  // ============================================================
  async function normalizeName(value) {
    if (!value) return '';
    if (
      window.ProductNameNormalizer &&
      typeof window.ProductNameNormalizer.normalize === 'function'
    ) {
      return await window.ProductNameNormalizer.normalize(value);
    }
    return String(value).trim();
  }

  // ============================================================
  // 2. ЗАПОЛНЕНИЕ ПОЛЕЙ (только из реальных данных Worker'а)
  // ============================================================
  function fillIfEmpty(card, selector, value) {
    if (!card || value === undefined || value === null) return false;
    const normalizedValue = String(value).trim();
    if (!normalizedValue) return false;
    const field = card.querySelector(selector);
    if (!field) return false;
    if (String(field.value || '').trim()) return false;
    field.value = normalizedValue;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function getFirstValue(object, keys) {
    if (!object || typeof object !== 'object') return '';
    for (const key of keys) {
      const value = object[key];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        return value;
      }
    }
    return '';
  }

  // ============================================================
  // 3. УВЕДОМЛЕНИЯ И ПЕРЕСЧЁТ
  // ============================================================
  function notify(message, type) {
    if (typeof window.showToast === 'function') {
      try {
        window.showToast(message, type || 'info');
        return;
      } catch (error) {
        console.warn('[LinkParser] Ошибка уведомления:', error);
      }
    }
    console.info('[LinkParser]', message);
  }

  function recalculateCard(card) {
    if (typeof window.calculateRowTotal === 'function') {
      try {
        window.calculateRowTotal(card);
      } catch (error) {
        console.warn('[LinkParser] Ошибка пересчёта:', error);
      }
    }
  }

  // ============================================================
  // 4. ЗАПРОС К CLOUDFLARE WORKER
  // ============================================================
  async function requestJson(url, options) {
    const response = await fetch(url, options);
    let data;
    try {
      data = await response.json();
    } catch (error) {
      const parseError = new Error(`Сервер вернул некорректный JSON. HTTP ${response.status}`);
      parseError.status = response.status;
      throw parseError;
    }
    if (!response.ok) {
      const requestError = new Error(
        data && data.error ? data.error : `Ошибка HTTP ${response.status}`,
      );
      requestError.status = response.status;
      requestError.data = data;
      throw requestError;
    }
    return data;
  }

  // ============================================================
  // 5. ЧИСТЫЙ ЗАПРОС ТОВАРА БЕЗ ЭВРИСТИКИ
  // Возвращает объект product либо бросает ошибку (блокировка/недоступен).
  // Никаких догадок из URL — это и есть «обычный парсинг без эвристики».
  // ============================================================
  async function fetchParsedProduct(url) {
    if (!url) throw new Error('Ссылка не указана');
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch (e) {
      throw new Error('Некорректная ссылка на товар');
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Поддерживаются только HTTP и HTTPS ссылки');
    }

    const response = await requestJson(WORKER_URL + '/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: parsedUrl.href }),
    });

    const product =
      response && response.product && typeof response.product === 'object'
        ? response.product
        : null;
    if (!response.success || !product) {
      // Блокировка / недоступен / не распознано — НЕ угадываем из ссылки.
      const reason =
        response && response.error ? response.error : 'Страница недоступна для парсинга';
      const err = new Error(reason);
      err.blocked = true;
      throw err;
    }
    return product;
  }

  // ============================================================
  // 6. ЗАПОЛНЕНИЕ КАРТОЧКИ ПОЗИЦИИ ИЗ ДАННЫХ
  // ============================================================
  async function applyProductToCard(product, card) {
    const name = getFirstValue(product, ['name', 'title', 'productName', 'product_name']);
    const price = getFirstValue(product, ['price', 'currentPrice', 'current_price', 'amount']);
    const article = getFirstValue(product, [
      'article',
      'sku',
      'mpn',
      'vendorCode',
      'vendor_code',
      'partNumber',
      'part_number',
    ]);
    const supplier = getFirstValue(product, [
      'supplier',
      'brand',
      'manufacturer',
      'vendor',
      'seller',
      'company',
    ]);

    const normalizedName = name ? await normalizeName(name) : '';

    const result = {
      nameFilled: fillIfEmpty(card, '.det-name', normalizedName),
      priceFilled: fillIfEmpty(card, '.det-price', price),
      articleFilled: fillIfEmpty(card, '.det-article', article),
      supplierFilled: fillIfEmpty(card, '.det-supplier', supplier),
    };

    recalculateCard(card);
    return result;
  }

  // ============================================================
  // 7. ОСНОВНАЯ ФУНКЦИЯ (обёртка для карточки позиции)
  // ============================================================
  async function parseLinkData(url, card) {
    if (!url || !card) {
      notify('Не указана ссылка или не найдена карточка товара.', 'error');
      return false;
    }

    if (card._parsedProductUrl === url && card._parsedProductData) {
      notify('Данные по этой ссылке уже были обработаны.', 'info');
      return true;
    }

    let product;
    try {
      product = await fetchParsedProduct(url);
    } catch (error) {
      // Эвристики больше нет: при блокировке/недоступности ничего из URL не заполняем.
      card._parsedProductUrl = url;
      card._parsedProductError = error.message || String(error);
      notify(
        'Не удалось получить данные: ' +
          (error.message || 'страница недоступна') +
          '. Заполните поля вручную или используйте ИИ‑анализ.',
        'error',
      );
      return false;
    }

    card._parsedProductData = product;
    card._parsedProductUrl = url;

    const fields = await applyProductToCard(product, card);
    const anyFieldFilled =
      fields.nameFilled || fields.priceFilled || fields.articleFilled || fields.supplierFilled;

    if (anyFieldFilled) {
      notify('Данные товара успешно получены.', 'success');
      return true;
    }

    const hasExistingData = ['.det-name', '.det-price', '.det-article', '.det-supplier'].some(
      (selector) => {
        const field = card.querySelector(selector);
        return field && String(field.value || '').trim();
      },
    );

    if (hasExistingData) {
      notify('Данные получены. Заполненные вручную поля сохранены.', 'info');
      return true;
    }

    notify('Не удалось получить данные товара. Заполните поля вручную.', 'error');
    return false;
  }

  // ============================================================
  // 8. ПУБЛИЧНЫЙ ИНТЕРФЕЙС
  // ============================================================
  window.LINK_PARSER_WORKER_URL = WORKER_URL;
  window.fetchParsedProduct = fetchParsedProduct;
  window.parseLinkData = parseLinkData;
  window.LinkParser = {
    parseLinkData,
    fetchParsedProduct,
    normalizeName,
  };
})();
```

## src/js/ui/render.js

**Размер:** 36451 байт · **Строк:** 549 · **SHA-256:** `5bbf724abaf1d0713eea262fee28b6c16fc6ce15e4631176933fff781c61efd5`

```js
// js/ui/render.js — Рендер карточек и таблицы

function getManagedDeptIds() {
  let d = (currentUser && currentUser.UF_DEPARTMENT) || [];
  if (!Array.isArray(d)) d = d ? [d] : [];
  let ids = d.map(String);
  if (currentRole === 'head' && simulatedHeadDeptId) ids = [simulatedHeadDeptId];
  return ids;
}

function getUserDeptIds() {
  let d = (currentUser && currentUser.UF_DEPARTMENT) || [];
  if (!Array.isArray(d)) d = d ? [d] : [];
  let ids = d.map(String);
  if (ids.length === 0) {
    Object.keys(settings.deptHeads || {}).forEach((k) => {
      if (String(settings.deptHeads[k]) === String(currentUser.ID)) ids.push(String(k));
    });
    Object.keys(settings.deptManagers || {}).forEach((k) => {
      if (String(settings.deptManagers[k]) === String(currentUser.ID)) ids.push(String(k));
    });
  }
  if (
    ids.length === 0 &&
    (currentRole === 'admin' || currentRole === 'econ') &&
    settings.visibleDepts &&
    settings.visibleDepts.length
  )
    ids = settings.visibleDepts.map(String);
  return ids;
}

function isDeptHeadForItem(item) {
  if (currentRole === 'admin') return true;
  const deptVal = item[actualFields.dept];
  const deptId = Array.isArray(deptVal) ? deptVal[0] : deptVal;
  if (!deptId) return false;
  if (currentRole === 'head' && getManagedDeptIds().includes(String(deptId))) return true;
  if (settings.deptHeads[deptId] === String(currentUser.ID)) return true;
  const deptObj = departments.find((d) => String(d.ID) === String(deptId));
  if (deptObj && String(deptObj.UF_HEAD) === String(currentUser.ID)) return true;
  return false;
}

function isDataAlreadySent(item, stName) {
  return (
    stName.includes('загрузка') ||
    stName.includes('обработка') ||
    stName.includes('ожидание') ||
    stName.includes('получение') ||
    stName.includes('исполн') ||
    stName.includes('успех')
  );
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  const activeBtn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
  if (activeBtn) activeBtn.classList.add('active');
  render();
}

let _searchDebounceTimer = null;
function onSearchChange(val) {
  clearTimeout(_searchDebounceTimer);
  _searchDebounceTimer = setTimeout(() => {
    searchQuery = String(val || '')
      .toLowerCase()
      .trim();
    render();
  }, 300);
}

function changeSort(val) {
  currentSort = val;
  render();
}

function switchView(view) {
  currentView = view;
  const gridBtn = document.getElementById('view-btn-grid');
  const tableBtn = document.getElementById('view-btn-table');
  if (gridBtn) gridBtn.classList.toggle('active', view === 'grid');
  if (tableBtn) tableBtn.classList.toggle('active', view === 'table');
  render();
}

function render() {
  const container = document.getElementById('app-container');
  if (!container) return;
  container.innerHTML = '';
  if (activeTab === 'settings') return;
  if (!currentUser || !currentUser.ID) return;
  const isAdminUI = currentRole === 'admin';
  const isEconUI = isAdminUI || currentRole === 'econ';
  const isMgrUI = isAdminUI || currentRole === 'manager';
  const isHeadUI = isAdminUI || currentRole === 'head';
  let funnelItems = items.filter((i) => String(i.categoryId) === String(currentCategoryId));
  if (isTestMode) {
    funnelItems = funnelItems.filter(
      (i) =>
        String(i.createdBy) === String(currentUser.ID) &&
        i.xmlId &&
        String(i.xmlId).startsWith('TEST_APP_'),
    );
  }
  let filtered = [];
  if (activeTab === 'my_requests') {
    filtered = funnelItems.filter((i) => String(i.createdBy) === String(currentUser.ID));
  } else if (activeTab === 'inbox') {
    filtered = funnelItems.filter((i) => {
      const st = spStages[i.stageId];
      if (!st) return false;
      const stName = String(st.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      if (stName.includes('создание')) return false;
      if (isAdminUI) return true;
      if (
        isEconUI &&
        (stName.includes('согласование') ||
          stName.includes('обработка') ||
          stName.includes('ожидание'))
      )
        return true;
      const deptId = String(
        Array.isArray(i[actualFields.dept]) ? i[actualFields.dept][0] : i[actualFields.dept] || '',
      );
      if (
        isHeadUI &&
        getManagedDeptIds().includes(deptId) &&
        (stName.includes('согласование') ||
          stName.includes('корректировк') ||
          stName.includes('сбор данных') ||
          stName.includes('загрузка') ||
          stName.includes('обработка') ||
          stName.includes('ожидание') ||
          stName.includes('получение'))
      )
        return true;
      if (
        isMgrUI &&
        (stName.includes('сбор данных') ||
          stName.includes('загрузка') ||
          stName.includes('согласование') ||
          stName.includes('корректировк'))
      ) {
        const mgrVal = i[actualFields.manager];
        const mgrIds = Array.isArray(mgrVal) ? mgrVal : mgrVal ? [mgrVal] : [];
        if (mgrIds.some((id) => String(id) === String(currentUser.ID))) return true;
        if (settings.deptManagers[deptId] === String(currentUser.ID)) return true;
        if (settings.deptHeads[deptId] === String(currentUser.ID)) return true;
        const deptObj = departments.find((d) => String(d.ID) === String(deptId));
        if (deptObj && String(deptObj.UF_HEAD) === String(currentUser.ID)) return true;
        return false;
      }
      return false;
    });
  } else if (activeTab === 'all') {
    if (isAdminUI || isEconUI) {
      filtered = funnelItems;
    } else {
      const userDeptIds = getUserDeptIds();
      filtered = funnelItems.filter((i) => {
        const deptVal = i[actualFields.dept];
        const deptId = Array.isArray(deptVal) ? deptVal[0] : deptVal;
        return deptId && userDeptIds.includes(String(deptId));
      });
    }
  }
  if (searchQuery) {
    filtered = filtered.filter((i) => {
      const shortTitle = String(i[actualFields.shortDesc] || i.title || '').toLowerCase();
      const creator = String(userNames[i.createdBy] || '').toLowerCase();
      const deptName = String(getDisplayValue(i, actualFields.dept, 'dept') || '').toLowerCase();
      return (
        shortTitle.includes(searchQuery) ||
        creator.includes(searchQuery) ||
        deptName.includes(searchQuery)
      );
    });
  }
  if (currentSort !== 'default') {
    filtered.sort((a, b) => {
      if (currentSort === 'deadline_asc') {
        const dateA = a[actualFields.deadlineZakup]
          ? new Date(a[actualFields.deadlineZakup]).getTime()
          : Infinity;
        const dateB = b[actualFields.deadlineZakup]
          ? new Date(b[actualFields.deadlineZakup]).getTime()
          : Infinity;
        return (isNaN(dateA) ? Infinity : dateA) - (isNaN(dateB) ? Infinity : dateB);
      }
      if (currentSort === 'date_desc')
        return (new Date(b.createdTime).getTime() || 0) - (new Date(a.createdTime).getTime() || 0);
      if (currentSort === 'amount_desc') return calculateTotalAmount(b) - calculateTotalAmount(a);
      if (currentSort === 'amount_asc') return calculateTotalAmount(a) - calculateTotalAmount(b);
      return 0;
    });
  } else {
    filtered.sort((a, b) => {
      const idxA = customOrder.indexOf(a.id);
      const idxB = customOrder.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return b.id - a.id;
    });
  }
  if (filtered.length === 0) {
    container.innerHTML = `
			<div class="empty-state">
				<div class="empty-state-icon" aria-hidden="true">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
						<polyline points="14 2 14 8 20 8"/>
						<line x1="16" y1="13" x2="8" y2="13"/>
						<line x1="16" y1="17" x2="8" y2="17"/>
						<polyline points="10 9 9 9 8 9"/>
					</svg>
				</div>
				<h3 class="empty-state-title">Пока нет закупок</h3>
				<p class="empty-state-desc">Создайте первый запрос на закупку — он появится здесь.</p>
				<button class="btn btn-primary" type="button" onclick="openCreateModal()">
					<svg class="btn-icon-left" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
					Создать запрос
				</button>
			</div>`;
    return;
  }
  if (currentView === 'grid') {
    container.className = 'notes-grid';
    renderGrid(container, filtered, isAdminUI, isEconUI, isMgrUI);
  } else {
    container.className = 'table-view';
    renderTable(container, filtered, isAdminUI, isEconUI, isMgrUI);
  }
}

function isTerminalStage(stName) {
  return (
    stName.includes('успех') ||
    stName.includes('провал') ||
    stName.includes('отмен') ||
    stName.includes('исполн') ||
    stName.includes('заверш')
  );
}

function hasBeenSentToWork(item, stName) {
  const taskId = item[actualFields.taskVyborSotr];
  const hasTask = taskId && String(taskId).match(/^\d+$/);
  const mgrVal = item[actualFields.manager];
  const hasManager = Array.isArray(mgrVal) ? mgrVal.length > 0 : !!mgrVal;
  return !!(hasTask || hasManager);
}

function approvalButtonsIcon(item) {
  const safeId = parseInt(item.id, 10);
  return (
    `<button class="action-icon-btn approve" title="Согласовать" onclick="event.stopPropagation(); openActionModal(${safeId}, 'approve_terms')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg></button>` +
    `<button class="action-icon-btn rework" title="На доработку" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_rework')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6a3 3 0 0 0-4.2 4.2L4 16.7V20h3.3l6.5-6.5a3 3 0 0 0 0-4.2z"/><path d="M18 8l2-2"/></svg></button>` +
    `<button class="action-icon-btn reject" title="Отклонить" onclick="event.stopPropagation(); openActionModal(${safeId}, 'reject_terms')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`
  );
}

const CLOCK_ICON = `<svg class="icon-clock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" title="Отложено"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
const ALERT_TRIANGLE_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

function renderGrid(container, filtered, isAdminUI, isEconUI, isMgrUI) {
  const isHeadUI = isAdminUI || currentRole === 'head';
  const fragment = document.createDocumentFragment();
  const nowMs = Date.now();
  filtered.forEach((item, index) => {
    try {
      const safeId = parseInt(item.id, 10);
      const stage = spStages[item.stageId] || { name: 'Неизвестно', color: '#64748b' };
      const stName = String(stage.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      const isCreator = String(item.createdBy) === String(currentUser.ID);
      const stageColor = /^#[0-9a-fA-F]{3,8}$/.test(String(stage.color || ''))
        ? stage.color
        : '#64748b';
      const postponeDate = item[actualFields.postponeDate];
      const postponeMs = postponeDate ? new Date(postponeDate).getTime() : NaN;
      const isPostponed = !isNaN(postponeMs) && postponeMs > nowMs;
      const currentTotalAmount = Number(calculateTotalAmount(item)) || 0;
      const savedAmountRaw = approvedAmounts[item.id];
      const savedAmount = savedAmountRaw !== undefined ? Number(savedAmountRaw) : undefined;
      const isAmountChanged =
        savedAmount !== undefined &&
        !isNaN(savedAmount) &&
        Math.abs(savedAmount - currentTotalAmount) > 0.009;
      const dataSent = isDataAlreadySent(item, stName);
      const canDelegate = !isAdminUI && isDeptHeadForItem(item);
      let buttonsHtml = '';
      if (isCreator && stName.includes('создание') && !hasBeenSentToWork(item, stName)) {
        buttonsHtml += `<button class="btn btn-primary btn-full" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_work')" title="Отправить в работу">В работу</button>`;
        buttonsHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
        buttonsHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="event.stopPropagation(); deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
      } else if (isCreator && stName.includes('создание') && hasBeenSentToWork(item, stName)) {
        buttonsHtml += `<button class="btn btn-full btn-disabled-state" disabled title="Запрос отправлен в работу"><svg class="btn-icon-left" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>Отправлено в работу</button>`;
      }
      if (
        isCreator &&
        (stName.includes('ожидание получение') || stName.includes('получение заказа'))
      ) {
        buttonsHtml += `<button class="btn btn-primary btn-full" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_receipt')" title="Подтвердить получение">Получено</button>`;
      }
      if (activeTab === 'inbox') {
        if (isMgrUI && stName.includes('сбор данных') && !dataSent) {
          buttonsHtml += `<button class="btn btn-full btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})"><svg class="btn-icon-left" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>Заполнить</button>`;
        }
        if ((isMgrUI || isHeadUI) && stName.includes('корректировк') && !dataSent) {
          buttonsHtml += `<button class="btn btn-full btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})"><svg class="btn-icon-left" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>Исправить данные</button>`;
        }
        if (isMgrUI && stName.includes('согласование') && !stName.includes('обработка')) {
          buttonsHtml += `<button class="btn btn-primary btn-full" onclick="event.stopPropagation(); openDataModal(${safeId})">Изменить данные</button>`;
        }
        if (isMgrUI && stName.includes('загрузка')) {
          buttonsHtml += `<button class="btn btn-full btn-dark" onclick="event.stopPropagation(); openUploadModal(${safeId})"><svg class="btn-icon-left" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Загрузить счет</button>`;
        }
        if (isEconUI && stName.includes('согласование условий')) {
          buttonsHtml += approvalButtonsIcon(item);
        }
        if (isEconUI && stName.includes('обработка входящего счета')) {
          if (!approvedInvoices[item.id]) {
            buttonsHtml += `<button class="action-icon-btn approve" title="Утвердить счет" onclick="event.stopPropagation(); openActionModal(${safeId}, 'approve_invoice')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg></button>`;
          } else {
            buttonsHtml += `<button class="action-icon-btn approve" title="Подтвердить оплату" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_payment')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg></button>`;
          }
          buttonsHtml += `<button class="action-icon-btn reject" title="Отклонить счет" onclick="event.stopPropagation(); openActionModal(${safeId}, 'reject_invoice')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`;
        }
      }
      const mgrVal2 = item[actualFields.manager];
      const hasMgr = Array.isArray(mgrVal2) ? mgrVal2.length > 0 : !!mgrVal2;
      if (canDelegate && hasMgr && !isTerminalStage(stName)) {
        buttonsHtml += `<button class="action-icon-btn" title="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
      }
      let adminActionsHtml = '';
      if (isAdminUI) {
        adminActionsHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
        if (isPostponed)
          adminActionsHtml += `<button class="action-icon-btn" title="Снять отложку" onclick="event.stopPropagation(); openActionModal(${safeId}, 'remove_postpone')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/><line x1="4" y1="4" x2="20" y2="20"/></svg></button>`;
        if (!stName.includes('создание'))
          adminActionsHtml += `<button class="action-icon-btn" title="Откатить" onclick="event.stopPropagation(); rollbackItem(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg></button>`;
        if (hasMgr && !isTerminalStage(stName))
          adminActionsHtml += `<button class="action-icon-btn" title="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
        adminActionsHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
      }
      const deptName = escapeHtml(getDisplayValue(item, actualFields.dept, 'dept'));
      const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup]);
      const amount = escapeHtml(formatMoney(currentTotalAmount));
      const mainTitle = escapeHtml(cleanText(item.title) || 'Без названия');
      const shortDesc = escapeHtml(getShortDesc(item));
      const fileInfo = getFileInfo(item, actualFields.fileInvoice);
      const econComment = escapeHtml(cleanText(item[actualFields.comment]));
      const creatorDept = escapeHtml(userDepts[item.createdBy] || '—');
      const isInvoiceStageOrLater =
        stName.includes('загрузка') ||
        stName.includes('обработка') ||
        stName.includes('ожидание') ||
        stName.includes('получение') ||
        stName.includes('исполнено') ||
        stName.includes('успех');
      const canSeeInvoice = !(
        activeTab === 'all' &&
        currentRole !== 'admin' &&
        currentRole !== 'econ'
      );
      const showInvoice = !!(
        fileInfo &&
        isSafeHttpUrl(fileInfo.url) &&
        isInvoiceStageOrLater &&
        canSeeInvoice
      );
      const combinedDirText = escapeHtml(resolveCombinedDir(item) || '—');
      let mgrUnavailableBadge = '';
      const mgrIds2 = Array.isArray(item[actualFields.manager])
        ? item[actualFields.manager]
        : item[actualFields.manager]
          ? [item[actualFields.manager]]
          : [];
      if (mgrIds2.length && isUserUnavailable(mgrIds2[0])) {
        mgrUnavailableBadge = `<span class="badge-unavailable">${ALERT_TRIANGLE_ICON} недоступен</span>`;
      }
      const card = document.createElement('div');
      card.className = 'note-card' + (isAdminUI ? ' admin-mode' : '');
      card.setAttribute('data-stage-color', 'true');
      card.setAttribute('data-id', safeId);
      card.setAttribute('draggable', 'true');
      card.style.setProperty('--stage-color', stageColor);
      card.style.setProperty('--i', index);
      card.onclick = () => openViewModal(safeId);
      const isFullView = activeTab === 'inbox';
      const safeFileName = showInvoice
        ? escapeHtml(
            fileInfo.name.length > 15 ? fileInfo.name.substring(0, 12) + '...' : fileInfo.name,
          )
        : '—';
      const safeFileUrl = showInvoice ? escapeHtml(fileInfo.url) : '';
      const safeStageName = escapeHtml(stage.name || 'Неизвестно');
      const infoHtml = `
<div class="note-info-grid">
<div class="note-info-item"><span class="note-info-label">Срок</span><span class="note-info-value">${deadlineDisplay}</span></div>
<div class="note-info-item"><span class="note-info-label">Заказчик (Отдел)</span><span class="note-info-value">${creatorDept}</span></div>
${currentRole !== 'manager' ? `<div class="note-info-item"><span class="note-info-label">Исполнитель</span><span class="note-info-value">${deptName}</span></div>` : ''}
${
  isFullView
    ? `
<div class="note-info-item"><span class="note-info-label">Сумма</span><span class="note-info-value amount-highlight">${amount}</span></div>
<div class="note-info-item"><span class="note-info-label">Раздел/Напр</span><span class="note-info-value">${combinedDirText}</span></div>${isInvoiceStageOrLater && canSeeInvoice ? `<div class="note-info-item"><span class="note-info-label">Счет</span><span class="note-info-value">${showInvoice ? `<a class="file-link" href="${safeFileUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${safeFileName}</a>` : '—'}</span></div>` : ''}
`
    : `<div class="note-info-item"><span class="note-info-label">Сумма (примерно)</span><span class="note-info-value amount-highlight">${amount}</span></div>`
}
</div>
${isFullView && econComment ? `<div class="note-comment-box"><b>Комментарий:</b> ${econComment}</div>` : ''}
${isFullView && isAmountChanged ? `<div class="note-warning-box">${ALERT_TRIANGLE_ICON} Сумма изменена! Было согласовано: ${escapeHtml(formatMoney(savedAmount))}, сейчас: ${escapeHtml(formatMoney(currentTotalAmount))}</div>` : ''}
`;
      // Бейдж-статус — ВНЕ inner, лежит в вырезанном углу
      let badgeHtml = `<span class="note-badge" style="background:${stageColor}">${safeStageName}</span>`;
      if (isPostponed)
        badgeHtml = `<span class="note-badge" style="background:${stageColor}">${safeStageName}</span>${CLOCK_ICON}`;
      card.innerHTML = `
<div class="note-card-inner">
<div class="note-header"><h3 class="note-title">${mainTitle}${mgrUnavailableBadge}</h3>${badgeHtml}</div>
<div class="note-desc">${shortDesc}</div>
${infoHtml}
<div class="note-footer">${buttonsHtml ? `<div class="note-actions">${buttonsHtml}</div>` : ''}${adminActionsHtml ? `<div class="note-admin-actions">${adminActionsHtml}</div>` : ''}</div>
</div>
`;
      card.addEventListener('dragstart', handleDragStart);
      card.addEventListener('dragover', handleDragOver);
      card.addEventListener('drop', handleDrop);
      card.addEventListener('dragend', handleDragEnd);
      fragment.appendChild(card);
    } catch (err) {
      console.error('Ошибка рендера:', err, item);
      logAction(`Ошибка рендера ID ${item && item.id}: ${err.message}`, 'error');
    }
  });
  container.appendChild(fragment);
}

function renderTable(container, filtered, isAdminUI, isEconUI, isMgrUI) {
  const isHeadUI = isAdminUI || currentRole === 'head';
  const nowMs = Date.now();
  let html = `<table class="data-table">
<thead><tr><th>Название</th><th>Статус</th><th class="col-sec">Заказчик / Отдел</th><th class="col-sec">Исполнитель</th><th>Сумма</th><th>Срок</th><th class="col-sec">Раздел/Напр</th><th class="actions-cell">Действия</th>${isAdminUI ? `<th class="actions-cell">Админ</th>` : ''}</tr></thead><tbody>`;
  filtered.forEach((item, index) => {
    const safeId = parseInt(item.id, 10);
    const stage = spStages[item.stageId] || { name: 'Неизвестно', color: '#64748b' };
    const stName = String(stage.name || '')
      .toLowerCase()
      .replace(/ё/g, 'е');
    const isCreator = String(item.createdBy) === String(currentUser.ID);
    const stageColor = /^#[0-9a-fA-F]{3,8}$/.test(String(stage.color || ''))
      ? stage.color
      : '#64748b';
    const currentTotalAmount = Number(calculateTotalAmount(item)) || 0;
    const deptName = escapeHtml(getDisplayValue(item, actualFields.dept, 'dept'));
    const deadlineDisplay = getDeadlineDisplay(item[actualFields.deadlineZakup]);
    const mainTitle = escapeHtml(cleanText(item.title) || 'Без названия');
    const creatorName = escapeHtml(userNames[item.createdBy] || '—');
    const creatorDept = escapeHtml(userDepts[item.createdBy] || '—');
    const econCommentRaw = cleanText(item[actualFields.comment]);
    const econComment = escapeHtml(econCommentRaw);
    const dataSent = isDataAlreadySent(item, stName);
    const combinedDirText = escapeHtml(resolveCombinedDir(item) || '—');
    const canDelegate = !isAdminUI && isDeptHeadForItem(item);
    const postponeDate = item[actualFields.postponeDate];
    const postponeMs = postponeDate ? new Date(postponeDate).getTime() : NaN;
    const isPostponed = !isNaN(postponeMs) && postponeMs > nowMs;
    let buttonsHtml = '';
    if (isCreator && stName.includes('создание') && !hasBeenSentToWork(item, stName)) {
      buttonsHtml += `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openActionModal(${safeId}, 'send_to_work')">В работу</button>`;
      buttonsHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      buttonsHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="event.stopPropagation(); deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
    } else if (isCreator && stName.includes('создание') && hasBeenSentToWork(item, stName)) {
      buttonsHtml += `<button class="btn btn-sm btn-disabled-state" disabled>✓ Отправлено</button>`;
    }
    if (
      isCreator &&
      (stName.includes('ожидание получение') || stName.includes('получение заказа'))
    ) {
      buttonsHtml += `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_receipt')">Получено</button>`;
    }
    if (activeTab === 'inbox') {
      if (isMgrUI && stName.includes('сбор данных') && !dataSent) {
        buttonsHtml += `<button class="btn btn-sm btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})">Заполнить</button>`;
      }
      if ((isMgrUI || isHeadUI) && stName.includes('корректировк') && !dataSent) {
        buttonsHtml += `<button class="btn btn-sm btn-dark" onclick="event.stopPropagation(); openDataModal(${safeId})">Исправить данные</button>`;
      }
      if (isMgrUI && stName.includes('согласование') && !stName.includes('обработка')) {
        buttonsHtml += `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openDataModal(${safeId})">Изменить данные</button>`;
      }
      if (isMgrUI && stName.includes('загрузка')) {
        buttonsHtml += `<button class="btn btn-sm btn-dark" onclick="event.stopPropagation(); openUploadModal(${safeId})">Загрузить счет</button>`;
      }
      if (isEconUI && stName.includes('согласование условий')) {
        buttonsHtml += approvalButtonsIcon(item);
      }
      if (isEconUI && stName.includes('обработка входящего счета')) {
        if (!approvedInvoices[item.id]) {
          buttonsHtml += `<button class="action-icon-btn approve" title="Утвердить счет" onclick="event.stopPropagation(); openActionModal(${safeId}, 'approve_invoice')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg></button>`;
        } else {
          buttonsHtml += `<button class="action-icon-btn approve" title="Подтвердить оплату" onclick="event.stopPropagation(); openActionModal(${safeId}, 'confirm_payment')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg></button>`;
        }
        buttonsHtml += `<button class="action-icon-btn reject" title="Отклонить счет" onclick="event.stopPropagation(); openActionModal(${safeId}, 'reject_invoice')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`;
      }
    }
    const mgrValT = item[actualFields.manager];
    const hasMgrT = Array.isArray(mgrValT) ? mgrValT.length > 0 : !!mgrValT;
    if (canDelegate && hasMgrT && !isTerminalStage(stName)) {
      buttonsHtml += `<button class="action-icon-btn" title="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
    }
    let adminHtml = '';
    if (isAdminUI) {
      adminHtml += `<button class="action-icon-btn" title="Редактировать" onclick="event.stopPropagation(); openEditModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`;
      if (!stName.includes('создание'))
        adminHtml += `<button class="action-icon-btn" title="Откатить" onclick="event.stopPropagation(); rollbackItem(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg></button>`;
      if (hasMgrT && !isTerminalStage(stName))
        adminHtml += `<button class="action-icon-btn" title="Делегировать" onclick="event.stopPropagation(); openDelegateModal(${safeId})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>`;
      adminHtml += `<button class="action-icon-btn delete" title="Удалить" onclick="deleteItem(${safeId}, event)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
    }
    const commentIcon = econCommentRaw
      ? `<span class="comment-icon" title="${econComment}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg></span>`
      : '';
    const clockIcon = isPostponed ? CLOCK_ICON : '';
    const safeStageName = escapeHtml(stage.name || 'Неизвестно');
    const safeShortDesc = escapeHtml(getShortDesc(item));
    html += `<tr style="--i:${index}">
<td><div class="clickable-title" onclick="openViewModal(${safeId})">${mainTitle} ${commentIcon} ${clockIcon}</div><div class="td-secondary">${creatorDept} · ${deptName} · ${combinedDirText}</div><div class="text-muted-small">${safeShortDesc}</div></td>
<td><span class="note-badge" style="background:${stageColor}">${safeStageName}</span></td>
<td class="col-sec"><div class="text-bold">${creatorName}</div><div class="text-muted-small">${creatorDept}</div></td>
${currentRole !== 'manager' ? `<td class="col-sec">${deptName}</td>` : ''}
<td class="text-bold text-nowrap">${escapeHtml(formatMoney(currentTotalAmount))}</td>
<td class="text-nowrap">${deadlineDisplay}</td>
<td class="col-sec">${combinedDirText}</td>
<td class="actions-cell"><div class="btn-group">${buttonsHtml}</div></td>
${isAdminUI ? `<td class="actions-cell"><div class="btn-group">${adminHtml}</div></td>` : ''}
</tr>`;
  });
  html += `</tbody></table>`;
  container.innerHTML = html;
}
```
