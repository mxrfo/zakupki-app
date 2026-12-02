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