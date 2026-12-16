# Инструкции для агентов

## Назначение файла

Канал связи между агентами и сессиями. Держите здесь актуальное состояние структуры и договорённостей, чтобы другая сессия не откатила чужую работу. Если правка меняет структуру каталогов, удаляет или переносит файлы — допишите это сюда.

## Структура (монорепозиторий с 2026-12-16)

Корень: `C:\Users\gvardin\Downloads\zakupki-app` (при желании можно переименовать в `zakupki`, когда папку не держит другой процесс).

- `app/` — приложение Битрикс24 (бывший корень `zakupki-app`). Свои `package.json`, `node_modules`, конфиги Prettier/ESLint/Stylelint, `.gitignore`. Все npm-команды приложения запускайте из `app/`.
- `worker/` — Cloudflare Worker `zakupki-proxy` (бывшая папка `zakupki-proxy-worker`, раньше вне Git). Код в `worker/src/`, `wrangler.jsonc` → `main: src/worker.js`.
- `extension/` — расширение Chrome «Zakupki Capture». Единственная актуальная копия; отдельной папки `zakupki-capture-extension` больше нет.
- `docs/superpowers/{specs,plans}/` — общие спеки и планы фич (объединены из app и worker).
- `.keys/zakupki-capture.pem` — ключ подписи расширения, в `.gitignore`. Не удалять и не коммитить.
- Корневой `package.json` — только команды-обёртки (`npm test`, `npm run build`, `npm run deploy:worker`), без зависимостей.

## Перенесено в архив (не восстанавливать)

По явному запросу пользователя служебные файлы вынесены в `C:\Users\gvardin\Downloads\zakupki-archive\`:

- `.superpowers/` приложения и Worker (отчёты и брифы агентов);
- `docs/archive/` и сгенерированный `docs/PROJECT_CONTEXT.md` (теперь в `app/.gitignore`, генерируется `npm run context:update`);
- исходная папка `zakupki-proxy-worker` (включая `SESSION-NOTES.md`, `.wrangler`, `*.before`) и дубликат `zakupki-capture-extension`;
- старый `extension.crx`.

## Более ранняя чистка

- Старые тестовые файлы перенесены в `C:\Users\gvardin\AppData\Local\Temp\opencode\zakupki-app-tests` — не восстанавливать. Скрипт `test` в `app/package.json` теперь запускает текущий набор `node --test tests`.
- Проектный `.opencode/` не создавать (скилл `bitrix24-smart-process` живёт в `C:\Users\gvardin\.config\opencode\skills\`).
- Удалённые `happ/`, `happ-bitrix24-routing.*`, `src/css/Untitled-1.html`, `tree.txt` не восстанавливать.
- `app/src/js/core/bx24-standalone.js` и `server.js` не в репозитории; не возвращайте тег `<script>` на `bx24-standalone.js` без самого файла.

## Правила приложения

- JS подключаются глобально в строгом порядке через `app/src/index.html`. При переносе/переименовании JS или CSS обновляйте `app/src/index.html` и `@import` в `app/src/css/styles.css`.
- `app/dist/`, `node_modules/`, `app/src/vendor/three.global.js` генерируются.
- `.superpowers/` — локальный scratch агентов, в `.gitignore`.

## Дисциплина инструментов и сессий

- Не считайте собственную прозу доказательством: после каждой записи/коммита проверяйте независимым чтением (`Test-Path`, `git status`, вывод теста).
- Не печатайте вызовы инструментов текстом. Псевдо-разметка или выдуманный результат — сигнал переполнения контекста: остановитесь и начните новую сессию.
- Держите контекст коротким: точечные чтения, `git diff --stat`; субагенты пишут отчёты в файлы.
- Делайте частые checkpoint-коммиты по команде пользователя, не копите десятки незакоммиченных файлов.
- Отчёты субагентов принимайте только после проверки их зоны: diff + тесты/линт тронутых файлов.

## Проверки

```text
npm test                  # из корня: app + worker + extension
cd app && npm run check   # Prettier + ESLint + Stylelint
npm run build             # сборка app/dist/index.html и ZIP
```
