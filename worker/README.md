# Worker `zakupki-proxy`

Cloudflare Worker, который обслуживает приложение и расширение: разбирает карточки товаров, вызывает Gemini для анализа изображений, передаёт захваты через KV и раздаёт пакет расширения.

**Прод:** https://zakupki-proxy.artemgvardin1.workers.dev

## Маршруты

| Маршрут                                                                                                                      | Назначение                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /ping`                                                                                                                  | Проверка доступности (`pong`)                                                                                                                                                                              |
| `POST /parse`                                                                                                                | Разбор карточки: `{url}` или `{url, html}`. Wildberries через `card.wb.ru`, Ozon через composer-API (нужен `OZON_COOKIE`) с HTML-фолбэком, остальные сайты — meta, JSON-LD и встроенное состояние страницы |
| `POST /ai`                                                                                                                   | Анализ изображения через Gemini (форма: `url`, `imageBase64`)                                                                                                                                              |
| `POST /invoice-file`                                                                                                         | Просмотр входящего счёта: `{url}` — REST-ссылка `urlMachine` Битрикс24 (только https, хосты `*.bitrix24.*` и `PORTAL_HOSTS`, путь `/rest/` или `/bitrix/`). Отдаёт байты с CORS, до 15 МБ, без хранения   |
| `GET /models`                                                                                                                | Доступные модели Gemini                                                                                                                                                                                    |
| `GET /collector`, `/bookmarklet`                                                                                             | Страница захвата с букмарклетом                                                                                                                                                                            |
| `GET /bridge`                                                                                                                | Старый мост через popup (заменён relay, оставлен для совместимости)                                                                                                                                        |
| `POST /relay/push \| pull \| ack \| clear`                                                                                   | Очередь захватов по коду пары                                                                                                                                                                              |
| `POST /relay/session \| sessions \| extension`                                                                               | Сессии приложения и расширения                                                                                                                                                                             |
| `GET /extension`, `/extension.crx`, `/extension.zip`, `/extension/bundle`, `/extension/update.xml`, `/extension/install.ps1` | Установка и автообновление расширения                                                                                                                                                                      |

### Relay

- Код пары: 8 символов `A-Z2-9` (без `0`, `1`, `O`, `I`).
- Ключ KV `relay:<code>`, TTL 24 часа, не больше 20 захватов, дубликаты по `id` отбрасываются.
- `pull` только читает, `ack` удаляет подтверждённые `id`, `clear` удаляет очередь целиком.

## Структура

```text
worker/
├── src/
│   ├── worker.js          # Все маршруты
│   ├── capture-queue.mjs  # Нормализация и лимиты очереди захватов
│   └── invoice-file.mjs   # Прокси файла счёта для просмотра в приложении
├── tests/                 # node:test, KV замокан
├── wrangler.jsonc         # Имя, KV-биндинг CAPTURES, observability
└── package.json
```

## Команды

```bash
npm test          # тесты
npm run check     # node --check src/worker.js
npm run dev       # локально: wrangler dev → http://127.0.0.1:8787
npm run deploy    # деплой с сохранением переменных
```

Нужен вход в Cloudflare: `npx wrangler login`.

## Конфигурация

| Что                     | Значение                                                  |
| ----------------------- | --------------------------------------------------------- |
| KV-биндинг              | `CAPTURES` (namespace `05aa6a85a39c4ac5878a13d0df17f5af`) |
| Секрет `GEMINI_API_KEY` | Обязателен для `/ai` и `/models`                          |
| Секрет `OZON_COOKIE`    | Необязателен; без него Ozon разбирается только по HTML    |
| Переменная `PORTAL_HOSTS` | Необязательна; через запятую хосты порталов с собственным доменом (не `*.bitrix24.*`) для `/invoice-file` |

Секреты задаются через `npx wrangler secret put <ИМЯ>`.

### Ключи KV для расширения

Пакет расширения загружается в KV вручную:

| Ключ                       | Что                                       |
| -------------------------- | ----------------------------------------- |
| `extension:crx`            | Подписанный CRX                           |
| `extension:version`        | Версия для `update.xml`                   |
| `extension:zip`            | ZIP для ручной установки                  |
| `extension:bundle`         | JSON `{version, files:[{path, content}]}` |
| `extension:install-script` | PowerShell-скрипт установки               |

```bash
npx wrangler kv key put --remote --namespace-id=05aa6a85a39c4ac5878a13d0df17f5af "extension:crx" --path extension.crx
```

## Откат

```bash
npx wrangler deployments list
npx wrangler rollback <version-id>
```
