# АЛЬТЕРНАТИВА · Закупки

Система для работы с закупками в **Битрикс24**: приложение внутри портала, облачный Worker для разбора товаров и ИИ, и расширение Chrome для захвата карточек с маркетплейсов.

> **Версия:** 7.0.0 · **Node.js:** 20+

## Из чего состоит

| Часть      | Папка                               | Что делает                                                                 | Где работает                   |
| ---------- | ----------------------------------- | -------------------------------------------------------------------------- | ------------------------------ |
| Приложение | [`app/`](app/README.md)             | Заявки, согласование, сравнение поставщиков, роли, уведомления             | Локальное приложение Битрикс24 |
| Worker     | [`worker/`](worker/README.md)       | Разбор карточек (`/parse`), ИИ (`/ai`), relay захватов, раздача расширения | Cloudflare Workers + KV        |
| Расширение | [`extension/`](extension/README.md) | Захват открытой страницы товара по `Ctrl+Shift+L`                          | Chrome / Edge (Manifest V3)    |

```mermaid
flowchart LR
  EXT["extension/<br/>Chrome"] -->|"/parse, /relay/push"| W["worker/<br/>zakupki-proxy + KV"]
  BM["Букмарклет /collector"] -->|"/relay/push"| W
  APP["app/<br/>Битрикс24"] -->|"/relay/pull, /ai, /parse"| W
  W --> G["Gemini API"]
  APP -->|"REST API"| B24["CRM Битрикс24"]
```

**Как товар попадает в заявку:** расширение (или букмарклет) снимает карточку товара → Worker разбирает её и кладёт в очередь по 8-символьному коду пары → приложение опрашивает очередь и подставляет позицию в форму «Создать запрос».

## Структура

```text
.
├── app/            # Приложение Битрикс24 (HTML/CSS/Vanilla JS, сборка в один HTML + ZIP)
│   ├── src/        #   исходники: core/, api/, logic/, ui/, css/, fonts/, vendor/
│   ├── scripts/    #   сборка и утилиты
│   ├── tests/      #   node:test по доменам
│   └── docs/       #   дизайн-спеки приложения
├── worker/         # Cloudflare Worker zakupki-proxy
│   ├── src/        #   worker.js, capture-queue.mjs
│   └── tests/
├── extension/      # Расширение Chrome «Zakupki Capture»
│   ├── scripts/    #   установка/удаление через политику браузера
│   └── tests/
├── docs/superpowers/  # Общие спеки и планы фич (specs/, plans/)
├── .keys/          # Ключ подписи расширения (не в Git)
├── AGENTS.md       # Правила для ИИ-агентов
└── package.json    # Общие команды для всех частей
```

## Быстрый старт

```bash
cd app && npm install && cd ..   # зависимости нужны только приложению
npm test                         # тесты всех трёх частей
npm run build                    # сборка приложения → app/dist/
```

## Команды из корня

| Команда                                               | Что делает                                                 |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| `npm test`                                            | Тесты приложения, Worker и расширения                      |
| `npm run test:app` / `test:worker` / `test:extension` | Тесты одной части                                          |
| `npm run build`                                       | Сборка `app/dist/index.html` и ZIP для Битрикс24           |
| `npm run check`                                       | Prettier + ESLint + Stylelint для приложения               |
| `npm run deploy:worker`                               | Деплой Worker в Cloudflare (`wrangler deploy --keep-vars`) |

Подробности — в README каждой части.

## Секреты и что не хранится в Git

| Что                             | Где                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| `BITRIX_WEBHOOK`                | `app/.env`                                                                                    |
| `GEMINI_API_KEY`, `OZON_COOKIE` | Секреты Worker в Cloudflare (`wrangler secret put`)                                           |
| Ключ подписи расширения         | `.keys/zakupki-capture.pem` — **не терять**: без него обновление расширения получит другой ID |

## Статус

Внутренний проект (`"private": true`), лицензия не указана.
