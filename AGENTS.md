# Инструкции для агентов

## Назначение файла

Этот файл — канал связи между агентами и сессиями. Держите в нём актуальное состояние договорённостей, структуры и последних изменений, чтобы другая сессия не откатила чужую работу. Если ваша правка меняет структуру каталогов, удаляет или переносит файлы, допишите это сюда.

## Осознанная чистка пользователем

Пользователь явно попросил выполнить эти изменения. Не пытайтесь восстанавливать, возвращать, переносить обратно, исправлять или «очищать» указанные файлы без нового явного запроса пользователя. Если изменение выглядит ошибочным, сначала спросите пользователя.

- 5 тестовых файлов, существовавших на момент чистки, перенесены в `C:\Users\gvardin\AppData\Local\Temp\opencode\zakupki-app-tests`. Не восстанавливайте эти исходные файлы. Скрипт `test`, который обслуживал их прежний набор, удалён из `package.json`. Новые тесты, добавленные позже для отдельных задач, не удалять.
- Проектный `.opencode/skills/bitrix24-smart-process` перенесён в `C:\Users\gvardin\.config\opencode\skills\bitrix24-smart-process`. Не создавайте проектную копию `.opencode/`.
- Удалены root-артефакты `happ-bitrix24-routing.json`, `happ-bitrix24-routing-link.txt`, `src/css/Untitled-1.html`. Не восстанавливайте.
- `happ/bitrix24-direct.json` и `happ/bitrix24-direct-link.txt` добавлялись отдельным запросом, но 2026-12-14 по новому явному запросу каталог `happ/` удалён: он был нужен только для работы Битрикс24 при включённом VPN. Не восстанавливайте.

Это не случайные потери и не незавершённая работа. Сохраняйте это состояние при правках.

## Актуальная структура (2026-12-14)

- Корень: `docs/`, `scripts/`, `src/`, `tests/`. Каталоги `public/` и `vendor/` больше не лежат в корне.
- `vendor/three/` → `src/vendor/three/`, собранный бандл → `src/vendor/three.global.js` (в `.gitignore`). `scripts/build.js` собирает его из `src/vendor/three`.
- `tree.txt` удалён как устаревший снимок без генератора; `bitrix-api.ps1` перенесён в `scripts/`.
- `docs/`: `design/` (`DESIGN.md`, `DESIGN_TECH_CONTEXT.md`), `superpowers/{plans,specs}/`, `archive/` (архивные md и справочные PNG из AI Studio). `docs/PROJECT_CONTEXT.md` остаётся в `docs/`, потому что генерируется скриптами.
- `tests/` сгруппированы по доменам: `capture-bridge/`, `scene3d/`, `settings/`, `supplier-comparison/`. Node-раннер рекурсивен, поэтому `node --test tests` находит все файлы.
- `.superpowers/` — локальный scratch-каталог агентов, добавлен в `.gitignore` и `.prettierignore`. Не коммитьте его.
- JS подключаются глобально в строгом порядке через `src/index.html`. При любом переносе или переименовании JS/CSS синхронно обновляйте `src/index.html` (и `@import` в `src/css/styles.css`). `scripts/build.js` берёт список модулей только из `src/js/` и `src/vendor/`.
- `src/js/core/bx24-standalone.js` и `server.js` не входят в репозиторий (gitignored) и не были сохранены. Тег `<script>` на `bx24-standalone.js` убран из `src/index.html`, чтобы сборка не падала. Не возвращайте тег без самого файла.
- `dist/` и `node_modules/` генерируются.

## Проверки

```text
npm run check      # Prettier + ESLint + Stylelint
node --test tests  # тесты (npm-скрипта test нет намеренно)
npm run build      # сборка dist/index.html и ZIP
```
