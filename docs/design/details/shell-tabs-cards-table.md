# shell-tabs-cards-table — Детали дизайна

**Источник:** текущая реализация Nova (src/index.html, src/js/ui/render.js, src/css/).
**Дата:** 2026-12-15.

---

## 1. Каркас приложения (shell)

| Часть                                             | Описание                                                                                                                                                                                 | Файл:строки                                            |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Header** (`.site-header`)                       | Логотип АЛЬТЕРНАТИВА, основные вкладки навигации, пользовательское меню, кнопка «Новый запрос». 고정 (sticky), `min-height: var(--header-h)` (52px), фон с `backdrop-filter: blur(8px)`. | `src/index.html:37-176`                                |
| **Mobile tabs** (`.mobile-tabs`)                  | Скрыто по умолчанию (`display: none`), появляется при `@media (max-width: 767px)`. Чпеты с `data-tab` (my_requests, inbox, all).                                                         | `src/index.html:179-194`, `src/css/layout.css:161-197` |
| **Workspace** (`.workspace`)                      | Главный контент-область: отступы, флекс-колонка, padding 14px 16px (md: 14px 24px, xl: 14px 40px).                                                                                       | `src/index.html:196`                                   |
| **Filters section** (`.filters`)                  | Стадийный фильтр (`stage-filter`), Applied `chip`, поиск (`search-input`), сортировка (`sort-select`), метрики (`nova-metrics`), переключатель вида (`view-switch` с 3D/2D/Table).       | `src/index.html:199-346`                               |
| **View-switch** (`.view-switch`)                  | Группа кнопок: `view-btn-3d` (активен по умолчанию), `view-btn-2d`, `view-btn-table`. Переключает `currentView`, добавляет классы `nova-2d-view` / `nova-table-view` на `body`.          | `src/index.html:269-345`                               |
| **Stage viewport** (`.stage-viewport`)            | 3D-карусель стадий с Canvas, индикацией стадии, навигацией стрелками. Показывается в 3D-режиме.                                                                                          | `src/index.html:348-407`                               |
| **App container** (`.notes-grid` / `.table-view`) | Основной контейнер контента. Класс зависит от вида: `purchase-carousel` (3D), `notes-grid` (2D), `table-view` (список).                                                                  | `src/index.html:409`                                   |
| **Footer** (`.site-footer`)                       | Копирайт `2026` и кнопка «Обновить из портала». `margin-top: auto`, б flexible footer.                                                                                                   | `src/index.html:413-418`                               |

---

## 2. Вкладки и роли

### 2.1 Табы (навигация)

| Tab             | Data-атрибут  | Описание                                                               | Видимость правил                                     |
| --------------- | ------------- | ---------------------------------------------------------------------- | ---------------------------------------------------- |
| **Мои запросы** | `my_requests` | Показывают только запросы, созданные текущим пользователем.            | `itemVisibleInTab('my_requests', ...)` — `isCreator` |
| **Входящие**    | `inbox`       | Запросы, ожидающие действия: согласование, обработка счетов, доставка. | Ролевые фильтры (см. ниже)                           |
| **Все запросы** | `all`         | Полный список с ограничениями по правам доступа.                       | Самые宽松ные правила                                 |

### 2.2 Правила видимости по ролям (функция `itemVisibleInTab`)

Общие правила (из `src/js/ui/render.js:11-128`):

- **Stage «Создание»**: скрыта в tab `inbox` и `all`. В `my_requests` видна только создателю.
- **Admin**: видит всё (за исключением `my_requests` ограничений).
- **Econ (экономист)**: в `inbox` — только `согласование условий` / `обработка входящего счёта` / `обработка входного счета`. В `all` — видит все департаменты.
- **Head (руководитель)**: в `inbox` — свои департаменты + наличие ключевых слов (согласование, корректировка, сбор данных, загрузка, обработка, ожидание, получение). В `all` — видит项下部 департаменты, назначенные ему.
- **Manager (менеджер)**: в `inbox` — стадии с ключевыми словами (сбор данных, согласование, загрузка, обработка, корректировка, достав, ожидание, получение). Действия доставки только после подтверждения платежа. В `all` — свои департаменты, без кнопок workflow.
- **Employee**: ограниченный доступ, по умолчанию `false`.

#### Детальные правила (по tab):

| Tab             | admin               | econ                                               | manager                                                       | head                              |
| --------------- | ------------------- | -------------------------------------------------- | ------------------------------------------------------------- | --------------------------------- |
| **my_requests** | Всегда creator‑item | Свои создания (isCreator)                          | Свои создания (isCreator)                                     | Свои создания (isCreator)         |
| **inbox**       | Все стадии          | Только `согласование условий` / invoice‑processing | Все рабочие стадии + доставка **после** подтверждения платежа | Свои департаменты + needle‑стадии |
| **all**         | Все запросы         | Все запросы (любые департаменты)                   | Свои департаменты **без** кнопок workflow                     | Свои департаменты + needle‑стадии |

### 2.3 Скрытие стадии «Создание»

- В `inbox` и `all` стадия `Создание запроса` всегда скрыта (`stageName.includes('создание')` → `return false`).
- В `my_requests` видна только создателю (`isCreator`).

### 2.4 Доставка после оплаты

- В `inbox` для менеджера (`isManager`) действие `manageDelivery` доступно только когда `paymentConfirmed` и (`ownsDept` или `isAssignedManager`).
- Бейдж `deliveryAssigned` появляется когда установлены `deliveryDate` и `deliveryPlace`.

### 2.5 Ограничения по ролям во вкладках

| Роль                 | 2‑Стадии во входящих                                                 | «Все запросы»                                                                                                                                                                      |
| -------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Экономист**        | Только 2 стадии: `согласование условий`, `обработка входящего счёта` | Все департаменты, без кнопок workflow                                                                                                                                              |
| **Руководитель**     | Свои департаменты + needle‑стадии                                    | Свои департаменты, есть свои кнопки (fillData, correctData и т.д.)                                                                                                                 |
| **Менеджер**         | Все рабочие стадии, доставка — только после оплаты                   | Свои департаменты, **нет** кнопок workflow (fillData, uploadInvoice, approveTerms и т.п.)                                                                                          |
| **Менеджер в `all`** | —                                                                    | Кнопки скрыты: `correctData: false`, `compareSuppliers: false`, `fillData: false`, `uploadInvoice: false`, `manageDelivery: false`, `approveTerms: false`, `processInvoice: false` |

---

## 3. Кнопки карточек/таблицы по стадиям и ролям

### 3.1 `purchaseActionFlags` (из `src/js/ui/render.js:130-212`)

Возвращает объект флагов действий для каждой стадии и роли:

| Действие           | Условие                                                  |
| ------------------ | -------------------------------------------------------- |
| `sendToWork`       | `isCreator && isCreation && (tab === ''                  |     | tab === 'my_requests') && !hasBeenSentToWork`      |
| `confirmReceipt`   | `(isCreator                                              |     | isAdmin) && deliveryAssigned && isDeliveryStage`   |
| `fillData`         | `workflowAllowed && canFillData && isCollection`         |
| `uploadInvoice`    | `workflowAllowed && canUploadInvoice && isInvoiceUpload` |
| `approveTerms`     | `workflowAllowed && isEconRole && isTermsApproval`       |
| `processInvoice`   | `workflowAllowed && isEconRole && isInvoiceProcessing`   |
| `manageDelivery`   | `workflowAllowed && (isAdmin                             |     | (isManager && tab !== 'all')                       |     | isHead) && isDeliveryStage && paymentConfirmed` |
| `correctData`      | `workflowAllowed && (isAdmin                             |     | isManager                                          |     | isHead) && stageName.includes('корректировк')`  |
| `compareSuppliers` | `workflowAllowed && (isManager                           |     | isEconRole) && stageName.includes('корректировк')` |
| `deliveryAssigned` | Boolean deliveryDate и deliveryPlace                     |

### 3.2 `workflowAllowed` (логика из `purchaseActionFlags:185-188`)

```js
const workflowAllowed =
  isAdmin ||
  (isManager && tab !== 'all' && tab !== 'my_requests') ||
  ((isHead || isEcon) && tab !== 'my_requests');
```

**Семантика:**

- **Admin**: всегда может выполнять любые действия.
- **Manager**: может выполнять действия **только** в tab `inbox` или `my_requests` (но не в `all`).
- **Head / Econ**: могут выполнять действия в `inbox` и `all`, но **не** в `my_requests`.

### 3.3 Кнопки карточки (`.purchase-card__actions`) vs таблица (`.row-actions`)

- **Карточка**: действия отображаются в нижней панели (`purchase-card__actions`), пилюли (compact) или круглые кнопки (full). Видимость зависит от `actionFlags` и `isMgrUI / isEconUI / isHeadUI`.
- **Таблица**: действия в колонке `.cell-actions` (центрированы). Иконки `.table-action-icon` с размером 36×36. Centering via `text-align: center` в `.cell-actions`.

### 3.4 Кнопки по стадиям

| Стадия                       | Доступные кнопки (карточка)                                                                                          | Доступные кнопки (таблица)                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Создание**                 | `sendToWork` (только создателю)                                                                                      | — (скрыта)                                                       |
| **Согласование условий**     | `approveTerms` (✓/✕), `uploadInvoice` (только econ/admin), `fillData` (менеджер), `compareSuppliers` (менеджер/экон) | `approveTerms`, `question`, `reject` (круги 56px)                |
| **Загрузка входного счёта**  | `uploadInvoice` (пилюля)                                                                                             | `approve` (подтвердить счёт), `reject` (отклонить счёт)          |
| **Обработка входного счёта** | `processInvoice` ( econ/admin ), `uploadInvoice` нет                                                                 | `approve` (утвердить), `reject` (отклонить)                      |
| **Сбор данных**              | `fillData` (пилюля), `correctData` (пилюля)                                                                          | — (в таблице скрыты или иные)                                    |
| **Корректировка данных**     | `correctData`, `compareSuppliers`                                                                                    | `correctData`, `compareSuppliers`                                |
| **Доставка**                 | `manageDelivery` (после оплаты), `confirmReceipt`                                                                    | `approve`, `reject`, `question` (state badge `deliveryAssigned`) |
| **Выполнено/успех**          | Никаких рабочих кнопок (только pill `Отправлено в работу`)                                                           | Пустая колонка действий или read‑only                            |

---

## 4. 2D-карточки (структура, метрики, бейджи, действия, 3D‑скрытие)

### 4.1 Анатомия `.purchase-card` (из `src/css/cards.css:318-1182`)

```
┌─────────────────────────────────────────────────────────────────┐
│ .purchase-card__surface (absolute, inset 0, cursor: pointer)   │
│   └── .purchase-card__rail-hit (left 0, full height, 24px)      │
│         └── Показывает .purchase-card__side-panel (рейл)        │
│                                                                    │
│   └── .nova-card__body (padding 20px, flex-col, gap 12px)       │
│       ├── .nova-card__head (flex, justify-between, wrap)        │
│       │   ├── .nova-card__number (номер заявки, uppercase)        │
│       │   ├── .nova-card__sub (статус, uppercase, ink-dim)        │
│       │   └── .nova-card__stage-chip (чип стадии)                   │
│       │                                                       │
│       ├── .nova-card__metrics (grid 2-cols, gap 12px, border-top/bottom line) │
│       │   ├── .nova-card__label + .nova-card__amount-value (сумма) │
│       │   └── .nova-card__label + deadline/metric-right           │
│       ├── .nova-card__desc (description, -webkit-line-clamp 2)   │
│       ├── .nova-card__invoice (flex between, border, pill)       │
│       ├── .nova-card__timeline (timeline dots)                   │
│       └── .nova-card__people (people avatars, uppercase dim)     │
│                                                                    │
│   └── .purchase-card__actions (flex, gap 6px, margin-top auto)   │
│       ├── purchase-card__btn--info / --rework / --approve / …      │
│       └── purchase-card__pill (disabled state)                   │
│                                                                    │
│   └── .purchase-card__warning (optional inline banner)           │
└─────────────────────────────────────────────────────────────────┘
```

### 4.2 Метрики (`.nova-card__metrics`)

- Grid 2-columns с gap 12px.
- Левая метка: `.nova-card__label` (text‑2xs, uppercase, ink-dim).
- Правая значение: `.nova-card__amount-value` (text‑2xl, font‑display, weight 600).
- Формат `font-variant-numeric: tabular-nums`.

### 4.3 Бейджи и пилюли

- `.purchase-card__pill` — бейдж с `border`, uppercase, text‑2xs, padding 0 8px, height 26px.
- `--st-created` → `--st-01` (#b0b2b5), `--st-collect` → `--st-02` (#ffe100), и т.д. (см. `tokens.css:49-69`).
- `.purchase-card__pill--disabled` — цвет ink-dim.

### 4.4 Действия в карточке

- Кнопки `.purchase-card__action` (36×36 min-width, uppercase, text‑11px, letter‑0.04em).
- Hover: `background: var(--ink)`, `color: var(--bg)`.
- `:active`: `transform: scale(0.98)`.
- Иконки: `.purchase-card__action svg` (14×14, currentColor).

### 4.5 3D‑скрытие (стадия карточки в 3D-карусели)

- Когда `body` имеет класс `nova-2d-view` или `nova-table-view`, 3D-элементы скрыты.
- `:where(body:not(.nova-table-view):not(.nova-2d-view)) .notes-grid:not(.is-empty)` — позиционирование центра.
- `:where(body:not(.nova-table-view):not(.nova-2d-view)) .purchase-carousel:not(.is-empty)` — `height: 0`, `visibility: hidden`, `pointer-events: none`, `z-index: -1`.
- Таким образом, в 3D-режиме карточная лента исчезает, и наоборот — в 2D/таблице карточки скрыты.

---

## 5. Таблица (колонки, hover/selected, центрирование действий, row-menu, пагинация, empty state)

### 5.1 Структура `.data-table` (из `src/css/table.css:1-541`)

```
.data-table
  ├─ thead tr
  │   ├─ th (uppercase, text‑10px, letter‑0.06em, color ink-dim, padding 12px)
  │   └─ last th: padding-right 12px
  │
  └─ tbody tr
      ├─ td (padding 12px, vertical-align top)
      │   ├─ .cell-number (id, date)
      │   ├─ .cell-stage (min-width 170px, code + name + stage-pips)
      │   ├─ .cell-buy (max-width 260px, dir + desc)
      │   ├─ .cell-people (hidden by default, display none)
      │   ├─ .cell-deadline (font‑variant‑numeric tabular-nums)
      │   ├─ .cell-amount (text-align right)
      │   └─ .cell-actions (text-align center, white-space nowrap, padding-right 12px)
      └─ tfoot (если есть): .table-pagination
```

### 5.2 Колонки таблицы

| Колонка      | Класс                                     | Содержимое                       | Ширина / поведение                                    |
| ------------ | ----------------------------------------- | -------------------------------- | ----------------------------------------------------- |
| Номер        | `.cell-number__id`                        | `#ID`                            | left                                                  |
| Стадия       | `.cell-stage__code` + `.cell-stage__name` | Код + название стадии            | min-width 170px                                       |
| Что закупить | `.cell-buy__desc`                         | Наименование, раздел/направление | max-width 260px, line‑clamp 2                         |
| Участники    | `.col-participants`                       | (скрыто по умолчанию)            | `display: none`, показывается только на md+ (1280px+) |
| Срок         | `.cell-deadline__date`                    | Дата дедлайна, тег overdue/soon  |                                                       |
| Итого        | `.cell-amount__value`                     | Сумма (font‑md, weight 600)      | right‑aligned                                         |
| Действия     | `.cell-actions`                           | Кнопки/иконки                    | `text-align: center`, padding-right 12px              |

### 5.3 Hover / selected state

- `data-table tbody tr:hover` → `background: rgba(20, 20, 20, 0.05)`.
- `data-table tbody tr.is-selected` → `background: rgba(20, 20, 20, 0.055)`.
- `data-table tbody tr.is-selected:hover` → `background: rgba(20, 20, 20, 0.075)`.

### 5.4 Центрирование действий (`.cell-actions`)

- `text-align: center` + `white-space: nowrap` + `padding-right: 12px`.
- Иконки `.table-action-icon` (36×36) с `margin: 0 4px` внутри ряда.
- Кнопки `.row-actions .btn` (36px height, padding 0 14px).

### 5.5 Row‑menu (`.row-menu`)

- Показывается при клике на иконку меню в ячейке действий.
- `.row-menu__list` — абсолютное позиционирование справа сверху, border, background surface-elevated, shadow-sm, gap 4px, padding 4px.
- Скрыт по `hidden` — `display: none`.

### 5.6 Пагинация (`.table-pagination`)

```
.table-pagination
  ├─ .table-pagination__info (font‑10px, uppercase, letter‑0.05em, color ink-dim)
  ├─ .table-pagination__pages
  │   ├─ .table-page (inline-flex, min-width 28px, height 28px, border, radius 2)
  │   │   ├─ .is-active (bg ink, color bg)
  │   │   ├─ :hover:not(:disabled):not(.is-active) (bg rgba 0.06, border ink)
  │   │   └─ :disabled (opacity 0.35, cursor not-allowed)
  │   └─ .table-page--ellipsis (border 0, min-width 18px, color ink-dim)
  └─ управление перемещаемыми страницами
```

- Страница настраивается через `TABLE_PAGE_SIZE = 8` в `render.js:4`.
- `tablePage` индекс (0‑based), пересчитывается при сортировке/поиске.

### 5.7 Empty state

- Когда `filtered.length === 0`:
  - Добавляется класс `nova-empty` на `body`.
  - Контейнер получает класс `is-empty` (`table-view is-empty` или `purchase-carousel is-empty`).
  - Рендерится `.empty-state` с иконкой, заголовком и описанием.
  - Текст зависит от наличия фильтров: `'Записи не найдены'` (table) или `'Карточки не найдены'` (grid/2D).
  - Кнопка «Сбросить фильтры» или «Создать запрос».

---

## 6. Токены, типографика, состояния, адаптив, a11y

### 6.1 Дизайн‑токены (`.src/css/tokens.css:1-141`)

- `--bg: #f7f6f4`, `--surface: #fbfaf9`, `--surface-elevated: #fff`, `--ink: #141414`, `--ink-dim: rgba(20,20,20,0.66)`.
- Цвет стадий: `--st-01` … `--st-09` (9 цветов).
- `--pc-stage-color: var(--st-01)` — цвет по умолчанию.
- Типографика: `--font-display`, `--font-sans`, `--font-mono`.
- Шкалы: `--text-2xs (10px)` … `--text-3xl (26px)`.
- Пространство: `--space-1 (2px)` … `--space-20 (40px)`.
- Радиусы: `--radius-btn: 2px`, `--header-h: 52px`, `--control-h: 32px`.
- Тени: `--shadow-xs`, `--shadow-sm`, `--shadow-xl`.
- Слои: `--z-header: 30`, `--z-main: 10`, `--z-modal: 50`.
- Движение: `--ease-out`, `--ease-soft`, `--dur-fast (140ms)`, `--dur-base (180ms)`.

### 6.2 Типографика и типовые размеры

- Заголовки: `font-family: var(--font-display)`, `font-size: clamp(20px, 2vw, 26px)`.
- Текст кнопок: `font-family: var(--font-mono)`, `font-size: var(--text-xs (11px))`, `text-transform: uppercase`, `letter-spacing: 0.05em`.
- Таблица: `font-size: var(--text-sm (12px))`.
- Пустой state: `font-size: var(--text-lg)`.

### 6.3 Состояния

- **Hover**: `border-color: var(--ink)`, `background: var(--ink)`, `color: var(--bg)` (кнопки).
- **Selected**: `background: rgba(20,20,20,0.055)` (table rows).
- **Disabled**: `opacity: 0.45`, `cursor: not-allowed`.
- **Overdue**: `color: var(--danger)` (дедлайн, сумма).
- **Empty state**: `border: 1px dashed var(--line-strong)`, `background: rgba(251,250,249,0.5)`.

### 6.4 Адаптив (breakpoints из `.src/css/responsive.css:1-129`)

| Брейкпоинт           | Изменения                                                                             |
| -------------------- | ------------------------------------------------------------------------------------- |
| `≥ 640px` (sm)       | `padding-left: 24px`, `padding-right: 24px` на workspace; headline clamp.             |
| `≥ 768px` (md)       | `mobile-tabs: none`, `main-nav: flex`, `stage-viewport min-height: 240px`.            |
| `≥ 1280px` (xl)      | `padding: 40px` на workspace.                                                         |
| `≥ 1536px` (2xl)     | `padding: clamp(40px, 5vw, 72px)`.                                                    |
| `≤ 767px` (низше md) | `main-nav: none`, `mobile-tabs: flex`, `workspace padding: 12px 16px`, headline 20px. |
| `≤ 639px`            | `btn-new span: none`, `btn-new width: var(--control-h)`, только иконка.               |
| `≤ 479px`            | `user-menu-chevron: none`.                                                            |

### 6.5 Доступность (a11y)

- `skip-link` к `#main-content` в `src/index.html:35`.
- `aria-label` на вкладках (`aria-label="Вкладки закупок"`), на кнопках навигации, на модальных окнах.
- `role="menu"` на пользовательском меню, `role="dialog"` на модальных.
- `aria-expanded`, `aria-controls` на триггерах меню.
- Focus-visible стили: `outline: 1px solid var(--ink)`, `outline-offset: 3px`.
- `prefers-reduced-motion` учитывается в анимациях поверхности (`animateSurfaceTransition`).

---

## 7. Ограничения / TBD

| #   | Вопрос                                                                                         | Статус                                                 |
| --- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | Финальная структура таблицы на very‑wide экранах (1536px+): кол-во столбцов и их переполнение. | Не проверено — зависит от контента.                    |
| 2   | Поведение row‑menu на мобильных: открытие Touch‑ориентированное или клик.                      | Не проверено.                                          |
| 3   | Контрастность действий в 2D‑карточке при `prefers-reduced-motion`.                             | Не проверено.                                          |
| 4   | Точное соотношение отступов в пустом состоянии для table vs grid vista.                        | Не проверено.                                          |
| 5   | Интеграция с `SupplierComparison` (сравнение поставщиков) в таблице.                           | Не проверено — через `window.SupplierComparison`.      |
| 6   | Доступность сортировки и поиска в таблице для screen‑reader.                                   | Не проверено.                                          |
| 7   | Поведение `.col-participants` при смене ширины окна (ресайз).                                  | Не проверено.                                          |
| 8   | Эффекты `prefers-color-scheme` на `.empty-state` фон.                                          | Не проверено.                                          |
| 9   | Кэширование `.table-page` при динамическом изменении `TABLE_PAGE_SIZE`.                        | Не проверено.                                          |
| 10  | Синхронизация состояния табов между desktop и mobile версиями.                                 | Не проверено — `switchTab` синхронизирует `activeTab`. |

---

_Документ описывает ТЕКУЩУЮ реализацию Nova. Все file:line ссылки приводятся относительно корня репозитория `C:\Users\gvardin\Downloads\zakupki-app`._
