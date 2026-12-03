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
