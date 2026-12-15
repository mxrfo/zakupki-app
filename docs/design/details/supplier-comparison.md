# Сравнение поставщиков и выбор поставщиков — дизайн текущей реализации

> **Статус:** описание **текущей** реализации Nova (не целевой макет и не предложение).
> Дата снимка: 2026-12-15. Всё описанное сверено с кодом в репозитории; места, где вывод
> сделан только по коду без прогона в браузере, помечены «не проверено».
>
> **Источники:** `src/js/ui/modals/supplier-comparison.js` (2382 строки),
> `src/css/supplier-comparison.css` (803 строки), `src/css/modals.css` (общая база модалок и
> «наследие» стилей `sc-*`), `src/css/tokens.css`, `src/js/core/supplier-comparison.js`
> (модель и сериализация), `tests/supplier-comparison/` (7 файлов).
>
> **Каскад:** `src/css/styles.css:16` подключает `modals.css`, затем `src/css/styles.css:20`
> подключает `supplier-comparison.css`. Одноимённые `sc-*`-правила из `modals.css` перекрываются
> файлом `supplier-comparison.css`. Оба файла — часть одного бандла `styles.css`.

---

## 0. Кратко

| Аспект               | Значение                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Два независимых окна | `#modal-supplier-comparison` (сравнение: режимы `edit` и `view`) и `#modal-supplier-comparison-selection` (выбор поставщиков)  |
| Общий каркас         | `modal modal-xl` → `max-width: 1024px` (`--container-5xl`), `max-height: min(88vh, 860px)`                                     |
| Заголовки            | «Сравнение поставщиков» / «Выбор поставщиков»                                                                                  |
| Основные блоки       | липкая KPI-полоса → карточка закупки → инструкция → панель валидации → секции позиций                                          |
| Визуальный язык      | моно-шрифт для чисел/меток, display-шрифт для названия закупки, почти прямые углы (`--radius-btn: 2px`), тонкие линии `--line` |
| Графики              | горизонтальные бары (шкала от максимума) + линия минимума + delta от минимума + dot-plot при 5+ валидных вариантах             |
| Один primary         | `edit` → «Отправить экономисту», `select` → «Подтвердить выбор · N/M», `view` → «Закрыть»                                      |
| Доступность          | `role="dialog"`, `aria-modal`, `aria-live` у KPI и причины блокировки, `aria-expanded` у аккордеона, `aria-hidden` у баров     |

---

## 1. Точки входа и роли

| Entry point                             | Файл:строка                                    | Что делает                                                       |
| --------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| `openSupplierComparison(id, mode)`      | `src/js/ui/modals/supplier-comparison.js:1365` | Нормализует `mode`: только `'view'`, иначе `'edit'` (`:1366`)    |
| `openSupplierComparisonView(id)`        | `:1421`                                        | Тот же вход с `mode='view'`                                      |
| `openSupplierComparisonModal(id, mode)` | `:1417`                                        | Алиас `openSupplierComparison`                                   |
| `openSupplierComparisonSelection(id)`   | `:1975`                                        | Открывает окно выбора; требует роль `econ` или `admin` (`:1982`) |
| `submitSupplierComparisonSelection(id)` | `:2146`                                        | Подтверждение выбора, один `crm.item.update`                     |
| `saveSupplierComparison(id)`            | `:1766`                                        | Пишет только `supplierComparison`, статус `saved`                |
| `sendSupplierComparison(id)`            | `:1650`                                        | `saved` → уведомление → `sent`                                   |
| `cancelSupplierComparison()`            | `:1437`                                        | Закрытие с проверкой `operationInProgress`                       |

Кнопки в карточке/таблице/шторке (не часть модалок, но определяют вход):

- «Сравнить поставщиков» — менеджеру, при `needOtherSuppliers` (`src/js/ui/render.js:385`,
  `src/js/ui/modals/view.js:265`).
- «Просмотреть сравнение» — если сохранённые данные есть (`render.js:387`, `view.js:272`).
- «Выбрать поставщиков» — экономисту/админу при статусе `sent`/`selected`
  (`render.js:390-395`, `view.js:280-291`).

Deep link: `supplier_comparison_edit` / `supplier_comparison_view` / `supplier_comparison_select`
(`src/js/api/url-handler.js:60-62`).

> **Наблюдение:** в самом `openSupplierComparison` проверки роли нет; доступ к режиму `edit`
> определяется только тем, какая кнопка отрисована (карточка/шторка). Для окна выбора проверка
> роли продублирована на открытии и на подтверждении.

---

## 2. Анатомия двух окон

### 2.1 Сравнение поставщиков (режимы `edit` / `view`)

Каркас создаётся в `ensureModal()` (`:1247-1337`):

| Слой    | Классы / id                                                               | Заметки                                                                                                            |
| ------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| overlay | `div.modal-overlay.supplier-comparison-modal#modal-supplier-comparison`   | `role="dialog"`, `aria-modal="true"`, `aria-labelledby="supplier-comparison-title"`, `display:none` (`:1250-1255`) |
| окно    | `div.modal.modal-xl.supplier-comparison__modal`                           | `max-width`/`border-color` переопределены в CSS (`css:12-16`)                                                      |
| header  | `div.modal-header` + `h2#supplier-comparison-title` + `button.btn-close`  | `×`, `aria-label="Закрыть"` (`:1258-1266`)                                                                         |
| body    | `div.modal-body.supplier-comparison__body#supplier-comparison-body`       | `flex`-колонка, `gap: 16px` (`css:33-35`)                                                                          |
| footer  | `div.modal-footer.supplier-comparison__footer#supplier-comparison-footer` | `justify-content: flex-end` (`modals.css:141-150`)                                                                 |

Порядок блоков body в `renderComparisonModalContent()` (`:971-1074`):

| №   | Блок               | Селектор / id                                                       | Строки       |
| --- | ------------------ | ------------------------------------------------------------------- | ------------ |
| 1   | KPI-полоса         | `.sc-kpi#supplier-comparison-kpi`                                   | `:989-994`   |
| 2   | Карточка закупки   | `.sc-purchase-info` → `h3.sc-purchase-title` + `p.sc-purchase-desc` | `:996-1005`  |
| 3   | Инструкция         | `p.sc-instructions`                                                 | `:1007-1015` |
| 4   | Панель валидации   | `div.sc-validation#supplier-comparison-validation`                  | `:1017-1026` |
| 5   | Секции позиций     | `div.sc-sections#supplier-comparison-charts`                        | `:1028-1039` |
| 6   | Причина блокировки | `span.sc-action-reason` (в footer)                                  | `:1041-1045` |

Текст инструкции зависит от режима (`:1011-1014`):

- `edit`: «Добавьте варианты поставщиков. Цена — с НДС за единицу; итого = цена × количество.»
- `view`: «Просмотр сохранённого сравнения. Изменения не вносятся.»

Карточка закупки: заголовок — `item.title` либо `Закупка №{id}` (`:998`), подзаголовок —
`getShortDesc(item)` либо `item[actualFields.shortDesc]` (`:999-1004`).

### 2.2 Выбор поставщиков (`select`)

Каркас — `ensureSelectionModal()` (`:1857-1897`):

| Слой    | Значение                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------------- |
| overlay | `div.modal-overlay.supplier-comparison-selection-modal#modal-supplier-comparison-selection` (`:1860-1865`) |
| z-index | `calc(var(--z-modal) + 2)` = 52, то есть **выше** окна сравнения (50) — `css:8-10`                         |
| header  | `h2#supplier-comparison-selection-title` = «Выбор поставщиков»                                             |
| body    | `#supplier-comparison-selection-body`                                                                      |
| footer  | `#supplier-comparison-selection-footer`                                                                    |

Порядок блоков body в `renderSupplierComparisonSelection()` (`:1899-1961`) — **отличается** от
окна сравнения:

| №   | Блок                                            | Строки       |
| --- | ----------------------------------------------- | ------------ |
| 1   | Инструкция                                      | `:1907-1913` |
| 2   | Панель валидации                                | `:1914-1922` |
| 3   | KPI-полоса `#supplier-comparison-selection-kpi` | `:1926-1931` |
| 4   | Секции позиций                                  | `:1933-1944` |

Инструкция: «Выберите одного поставщика по каждой позиции. После подтверждения закупка будет
отправлена на повторное согласование.» (`:1911`).

Наличие карточки закупки в окне выбора не предусмотрено — сразу инструкция.

### 2.3 Сравнение блоков по режимам

| Элемент            | `edit`                               | `view`                    | `select`                          |
| ------------------ | ------------------------------------ | ------------------------- | --------------------------------- |
| KPI-состав         | Корректных, Сумма, Минимум, Экономия | Сумма, Минимум            | Выбрано, Сумма, Минимум, Экономия |
| Графики            | да (`charts: true`)                  | да                        | да                                |
| Редактор вариантов | да                                   | да, все инпуты `disabled` | нет (`editor: false`)             |
| Добавить/удалить   | да                                   | нет                       | нет                               |
| Селект поставщика  | нет                                  | нет                       | да (`selectControl: true`)        |
| Поля ввода         | активны                              | `disabled`                | отсутствуют                       |
| Footer             | Отмена, Сохранить, Отправить         | Закрыть                   | Отмена, Подтвердить выбор         |

Флаги редактора передаются в `renderComparisonSections` (`:681-706`) и далее в
`renderComparisonSection` (`:654-679`): тело группы собирается как «подсказка количества →
график → селект (опционально) → редактор (опционально)».

---

## 3. KPI-полоса

Разметка: `fillKpi()` (`:923-933`) — `div.sc-kpi`, внутри `div.sc-kpi__item.sc-kpi__item--{key}` с
`span.sc-kpi__label` и `strong.sc-kpi__value`. Контейнер получает
`data-mode="{edit|select|view}"` (`:925`), `role="status"`, `aria-live="polite"` (`:991-992`,
`:1928-1929`).

Состав и подписи задаёт `summaryKpis()` (`:298-323`), нормализация неизвестного режима — в
`select` (`:294-296`).

| Режим    | KPI (label → key)                                                                                      | Источник значения |
| -------- | ------------------------------------------------------------------------------------------------------ | ----------------- |
| `edit`   | Корректных → `correct` = `correct/positions`; Сумма → `sum`; Минимум → `minimum`; Экономия → `savings` | `:306-312`        |
| `select` | Выбрано → `selected` = `selected/positions`; Сумма; Минимум; Экономия                                  | `:313-319`        |
| `view`   | только Сумма и Минимум                                                                                 | `:320-322`        |

Расчёт (`summaryForComparison`, `:252-290`):

| Поле         | Правило                                                                             |
| ------------ | ----------------------------------------------------------------------------------- |
| `positions`  | число групп (`comparison.items.length`)                                             |
| `correct`    | число групп, где есть хотя бы один валидный вариант (`:266-271`)                    |
| `selected`   | число групп, где выбранный вариант существует **и** валиден (`:272-276`)            |
| `sumChosen`  | сумма итогов выбранных валидных вариантов                                           |
| `sumMinimum` | сумма минимумов по группам, где есть валидные варианты                              |
| `sumMaximum` | сумма максимумов по валидным группам (в KPI не выводится, используется в тестах)    |
| `savings`    | `potential = max(0, sumChosen − sumMinimum)` при `selected > 0`, иначе `0` (`:278`) |

Стиль (`css:68-114`):

- полоса `position: sticky; top: 0; z-index: 6`, отрицательные отступы `-18px` под padding body,
  `background: color-mix(in srgb, var(--bg) 92%, transparent)` + `backdrop-filter: blur(6px)`,
  нижняя граница `1px solid var(--line-strong)`, `gap: 1px`;
- элемент — `min-width: 92px`, правый разделитель `1px solid var(--line)` (у последнего снят),
  вертикальная раскладка label над value;
- label — моно `10px`, uppercase, `letter-spacing: 0.05em`, `--ink-dim`;
- value — моно `12px`, `tabular-nums`, `nowrap`, `--ink`;
- «Экономия» — `color: var(--success)` (`css:112-114`).

Пересчёт во время ввода: `refreshComparisonSummary()` (`:946-960`) заново заполняет KPI и
обновляет primary. KPI **не** перерисовывает секции.

> **Семантика «Суммы»/«Экономии» в `edit`:** они считаются по `activeComparison.selectedOffers`
> (сохранённому выбору экономиста), а не по текущему черновику. У нового шаблона
> `selectedOffers: []` (`core:153`), поэтому «Сумма» = `0 ₽`, «Экономия» = `0 ₽`.

---

## 4. Группы позиций (секции)

Одна секция на позицию — принцип зафиксирован тестом
`tests/supplier-comparison/supplier-comparison-redesign.test.js:65-86` («ровно одна секция на
позицию с уникальным заголовком»).

Модель секции — `buildComparisonSections()` (`:331-358`):

| Поле                     | Значение                                                              |
| ------------------------ | --------------------------------------------------------------------- |
| `index`                  | порядковый номер в массиве (0-based)                                  |
| `sourceIndex`            | исходный индекс позиции закупки                                       |
| `heading`                | `Позиция {index + 1}` — нумерация **по порядку**, не по `sourceIndex` |
| `title`                  | `group.sourceName` или «Без названия»                                 |
| `rows`                   | отсортированные строки графика                                        |
| `selectionId`            | выбранный `offerId` или `''`                                          |
| `minimum` / `maximum`    | мин/макс по валидным итогам; `null` / `0`, если валидных нет          |
| `validCount`, `hasValid` | число валидных и флаг                                                 |
| `qty`                    | `offers[0].qty` — количество **первого** варианта                     |

Заголовок (`renderGroupHeading`, `:513-536`):

```text
h3.sc-group__title
└── button.sc-group__toggle[data-sc-toggle][data-source-index][aria-expanded=true][aria-controls=sc-group-body-{sourceIndex}]
    ├── span.sc-group__index   → «Позиция N»
    ├── strong.sc-group__name  → название из закупки
    ├── span.sc-group__meta[data-sc-group-meta] → бейдж
    └── span.sc-group__toggle-mark[aria-hidden=true] → «−»
```

Бейдж меты (`fillGroupMeta`, `:501-511`):

| Условие       | Бейдж                                               |
| ------------- | --------------------------------------------------- |
| есть валидные | `sc-badge sc-badge--best` «Вариантов: {validCount}» |
| нет валидных  | `sc-badge sc-badge--invalid` «Нет корректных»       |

Тело группы: `div.sc-group__body#sc-group-body-{sourceIndex}` (`:660-661`). Если у первого
варианта непустой `qty` — сверху `p.sc-group__hint` «Количество в варианте: {qty}» (`:663-667`).

Стиль (`css:683-728` + база `modals.css:1982-2009`):

- `sc-group` — `border: 1px solid var(--line-strong)`, `background: var(--surface)`,
  `padding: 10px`, `flex`-колонка, `gap: 10px` (`css:683-685`);
- `sc-group__toggle` — кнопка на всю ширину, `text-align: left`, `flex-wrap`, `gap: 8px`;
- `sc-group__index` — моно `10px`, uppercase, `--ink-dim`;
- `sc-group__name` — моно `11px`, вес 500, uppercase (`modals.css:1998-2004`);
- `sc-group__toggle-mark` — `margin-left: auto`, моно `14px`;
- hover меняет цвет индекса и маркера на `--ink` (`css:719-722`).

### Аккордеон

Обработчик клика (`:1289-1302`):

1. `aria-expanded` инвертируется;
2. `controlled.hidden = expanded` (то есть при `aria-expanded=true` → `hidden=false`);
3. маркер меняется на `+` / `−`;
4. `event.preventDefault()`; выход из обработчика до логики add/remove.

Анимации раскрытия нет. CSS-правило `[hidden] { display: none !important }` — `base.css:107-109`.
Состояние «свёрнуто» живёт только в DOM: добавление/удаление варианта вызывает полную
перерисовку модалки (`:1334`), и все группы снова раскрыты. Поведение в браузере не проверено.

---

## 5. Карточки вариантов и инпуты (режимы `edit` / `view`)

### 5.1 Контейнер и структура карточки

`renderOfferEditor()` (`:609-627`): `div.sc-offers` с карточками; при пустом списке —
`p.sc-empty` «Нет вариантов» (`:615`); в `edit` снизу кнопка `button.btn.btn-sm.sc-add`
«+ Добавить вариант» с `data-sc-add` и `data-source-index` (`:619-625`).

`renderOfferCard()` (`:538-607`):

| Часть     | Селектор                                                                                                                  | Строки     |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| карточка  | `article.sc-offer[data-sc-offer][data-source-index][data-offer-id][data-offer-label]`                                     | `:544-548` |
| состояние | класс `is-invalid` при `draftInvalidReason(offer) !== ''`                                                                 | `:549`     |
| шапка     | `header.sc-offer__head`                                                                                                   | `:552-565` |
| имя       | `span.sc-offer__label` — `supplier \|\| name \|\| 'Вариант'`                                                              | `:553-555` |
| итог      | `div.sc-total-cell[data-sc-total]` → `.sc-total-cell__value` + `.sc-total-cell__note#sc-note-{sourceIndex}-{safeOfferId}` | `:556-564` |
| поля      | `div.sc-offer__fields`                                                                                                    | `:567-594` |
| действия  | `div.sc-offer__actions` → `button.btn.btn-sm.sc-remove` «Удалить»                                                         | `:596-605` |

`safeOfferId` — `offerId.replace(/[^A-Za-z0-9_-]/g, '-')` для id-атрибутов (`:543`).

### 5.2 Поля

Порядок и подписи — `TEXT_FIELDS` / `FIELD_LABELS` (`:5-14`):

| #   | Поле                | Подпись               | `type`                       | Заметки                                                        |
| --- | ------------------- | --------------------- | ---------------------------- | -------------------------------------------------------------- |
| 1   | `name`              | Наименование          | `text`                       |                                                                |
| 2   | `purpose`           | Цель                  | `text`                       |                                                                |
| 3   | `price`             | Цена с НДС за единицу | `text` + `inputMode=decimal` | `aria-describedby` на заметку итога, `aria-invalid` при ошибке |
| 4   | `qty`               | Количество            | `text` + `inputMode=decimal` | то же                                                          |
| 5   | `link`              | Ссылка                | `url`                        |                                                                |
| 6   | `supplier`          | Поставщик             | `text`                       |                                                                |
| 7   | `contractConcluded` | Договор заключён      | `checkbox`                   | обёртка `sc-offer__field--check` (горизонтально)               |

Каждое поле — `div.sc-offer__field[data-label]` c `label.sc-offer__field-label` и `input`;
`input.id = sc-field-{sourceIndex}-{safeOfferId}-{field}` (`:567-593`), `aria-label` =
`«{Подпись} — вариант {offerId}»` (`:454`). `data-label` в текущем CSS не используется —
мобильные подписи выводятся обычным `label`, а не через `content: attr(data-label)`.

В `view` инпуты получают `disabled = true` (`makeInput`, `:450`), чекбокс тоже; кнопки
«Удалить»/«Добавить» не создаются.

### 5.3 Итог и локальная ошибка

`sc-total-cell` (`css:232-254`): моно, `tabular-nums`, выравнивание вправо, значение `12px`
весом 500, заметка `10px` цветом `--danger` (пустая не отображается).

Пересчёт при вводе — `updateOfferTotal(row)` (`:1223-1245`): читает карточку, считает
`SupplierComparison.offerTotal`, переписывает значение и заметку, переключает `is-invalid`,
обновляет подпись карточки по `supplier || name`, ставит/снимает `aria-invalid` на `price`/`qty`.

Стиль карточки (`css:130-196`):

- `border: 1px solid var(--line)`, `background: var(--surface-elevated)` (`#fff`), `padding: 8px`;
- `is-invalid`: `border-color: var(--danger)` и фон
  `color-mix(in srgb, var(--danger) 4%, var(--surface-elevated))`;
- поля — `grid-template-columns: repeat(auto-fit, minmax(180px, 1fr))`, `gap: 6px 10px`;
- подписи полей — моно `10px`, uppercase, `--ink-dim`;
- чекбокс — `16×16`, `min-height: 0`;
- `sc-offer__actions` — `justify-content: flex-end`;
- `sc-add`/`sc-remove` — высота `28px`, `padding 0 10px`, шрифт `10px` (`css:208-219`).

### 5.4 Селект поставщика (только `select`)

`renderSelectionControl()` (`:629-652`):

- если вариантов нет — `span.sc-badge.sc-badge--invalid` «Нет вариантов»;
- иначе `select[data-sc-select-group="{sourceIndex}"]` c `aria-label="Поставщик для позиции N"`
  (нумерация `sectionModel.index + 1`);
- первая опция — `value=""` «Нет корректных вариантов» (выбирается, если выбор пуст);
- опции — `optionLabel(offer)` (`:1843-1848`):
  `«{supplier|name|Вариант} — {name} — {итог ₽} — {договор заключён|договор не заключён}»`;
- `option.disabled = !isValidChosenOffer(offer)` (`:645`);
- выбранная опция — по `sectionModel.selectionId === option.value`.

`isValidChosenOffer()` (`:1823-1841`) требует строковые `name`, `purpose`, `link`, `supplier`,
булев `contractConcluded`, конечную цену `>= 0`, конечное количество `> 0` и корректную
http(s)-ссылку (пустая допустима).

`sc-select select` растянут на 100% ширины (`css:198-206`).

---

## 6. Графики

График живёт внутри каждой секции (`renderChartSection`, `:837-868`) и не дублирует заголовок
позиции — комментарий об этом в `:838-839`. Порядок: verdict → coverage → dot-plot (если есть)
→ список строк.

```text
section.sc-chart[data-source-index]
├── p.sc-verdict[.sc-verdict--best|.sc-verdict--invalid]
├── div.sc-coverage
│   ├── div.sc-coverage__head (label «Покрытие» + value «N из M»)
│   ├── div.sc-coverage__track > div.sc-coverage__fill (--sc-scale)
│   └── p.sc-coverage__reasons (опционально)
├── div.sc-dotplot[role=img] (только при 5+ валидных)
└── div.sc-chart-list > div.sc-chart-row[data-sc-chart-row][data-offer-id] × N
```

### 6.1 Типы представлений

| Тип                 | Когда                                             | Реализация                          |
| ------------------- | ------------------------------------------------- | ----------------------------------- |
| Горизонтальный бар  | всегда, каждая строка                             | `renderChartRow` `:734-779`         |
| Линия минимума      | если есть валидные, `max > 0`, `minimum !== null` | `span.sc-chart-bar__min` `:755-759` |
| Delta от минимума   | всегда                                            | `deltaText` `:153-161`              |
| Dot-plot            | `valid.length >= 5`                               | `renderDotPlot` `:802-835`          |
| Покрытие (coverage) | всегда                                            | `:781-800`                          |
| Вердикт             | всегда                                            | `:212-234`                          |

### 6.2 Сортировка

`compareChartRows()` (`:168-181`) и `sortChartRows()` (`:183-185`):

1. валидные раньше невалидных;
2. среди валидных — по возрастанию итога;
3. при равном итоге и для невалидных — по `label` (`localeCompare('ru', { sensitivity: 'base', numeric: true })`);
4. финальный tie-break — по `offerId`.

Тесты: `tests/supplier-comparison/supplier-comparison-charts.test.js:21-39` (в том числе
«исходный массив не мутируется» и устойчивость к `null`).

### 6.3 Шкала

`scaleForTotal(total, max)` (`:163-166`) = `clamp(total / max, 0, 1)`, `0` при
`max <= 0` или не-числе. `max` — максимум **валидных** итогов группы (`:848-852`).

Ширина бара — CSS-переменная `--sc-scale`, применённая как
`transform: scaleX(var(--sc-scale))` с `transform-origin: left center` (`css:476-494`).
Нормировка идёт на максимум группы, а не на размах: минимум не прижат к левому краю, а
отмечается отдельной линией на позиции `minimum / max`.

### 6.4 Строка графика

`renderChartRow()` (`:734-779`), сетка (`css:427-440`):

```text
grid-template-columns: minmax(88px, 1.1fr) minmax(0, 2.4fr) minmax(72px, auto) minmax(88px, auto);
grid-template-areas:
  "label bar value delta"
  "meta meta meta meta";
```

| Элемент  | Селектор                                             | Содержимое                                    |
| -------- | ---------------------------------------------------- | --------------------------------------------- |
| подпись  | `.sc-chart-row__label` (+ `title`)                   | `supplier \|\| name \|\| 'Вариант'`, ellipsis |
| бар      | `.sc-chart-bar[aria-hidden=true]` > `.sc-chart-fill` | заливка `--ink`, `--sc-scale`                 |
| значение | `.sc-chart-row__value`                               | `formatComparisonTotal(total)` или `—`        |
| delta    | `.sc-chart-row__delta`                               | `deltaText`, модификаторы `--min`, `--muted`  |
| мета     | `.sc-chart-row__meta`                                | бейджи + бейдж договора                       |

`formatComparisonTotal()` (`:76-86`): `ru-RU`, 0–2 знака после запятой, неразрывные пробелы
заменяются обычными, суффикс ` ₽`; для не-числа — `—`.
`formatComparisonPercent()` (`:88-96`): один знак после запятой, суффикс `%`.

`deltaText(total, minimum)` (`:153-161`):

| Ситуация                       | Текст                             |
| ------------------------------ | --------------------------------- |
| `total` или `minimum` не число | `—`                               |
| разница ровно 0                | `минимум`                         |
| `minimum > 0`                  | `+100 ₽ (+10%)` / `-100 ₽ (-10%)` |
| `minimum === 0`                | `+100 ₽` (без процента)           |

Цвет delta: обычная — `--ink-dim`; минимум — `--success` + вес 500; невалидная — `opacity: .5`
(`css:538-552`).

### 6.5 Состояния строки

Классы строки (`:738-742`) и их вид (`css:427-530`):

| Класс                    | Условие                         | Визуально                                                                                                  |
| ------------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `sc-chart-row--min`      | строка — минимум                | фон `--ai-success-bg`, рамка `--ai-success-border`, заливка `--success`, delta зелёная                     |
| `sc-chart-row--selected` | `offerId` совпадает с выбранным | рамка `--ink`; заливка получает `inset 0 0 0 1px var(--ink)`                                               |
| `--min` + `--selected`   | минимум и выбран                | рамка `--success`                                                                                          |
| `sc-chart-row--invalid`  | итог `null`                     | пунктирная рамка `--line-strong`, текст `--ink-dim`, бар — диагональная штриховка, заливка `display: none` |
| `sc-chart-row--zero`     | валидный итог ровно `0`         | слева в баре маркер `2px` цветом `--warning (#d95b00)` (`css:524-530`)                                     |
| `sc-chart-row--single`   | в группе один вариант           | класса стилей нет — только для бейджа                                                                      |

### 6.6 Бейджи

`chartBadges()` (`:708-716`), порядок вывода:

| Порядок | Бейдж                                     | Условие                                                                |
| ------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| 1       | `sc-badge--best` «Минимум»                | `row.minimum` (несколько строк могут быть минимумом при равных итогах) |
| 2       | `sc-badge--selected` «Выбрано»            | `row.selected`                                                         |
| 3       | `sc-badge--single` «Единственный вариант» | `list.length === 1` (даже если вариант невалиден)                      |
| 4       | `sc-badge--same` «Одинаковая цена»        | одинаковый итог у 2+ валидных строк **и** строка не минимум            |
| 5       | `sc-badge--invalid` «{причина}»           | `!row.valid`                                                           |

База бейджа — `modals.css:2057-2068`: `inline-flex`, `1px solid var(--line-strong)`,
`radius 2px`, моно `10px`, uppercase, `nowrap`. Модификаторы:

| Модификатор  | Стиль                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--best`     | фон `--ai-success-bg`, рамка `--ai-success-border`, текст `--ai-success-text`, точка `5px` `currentColor` (`css:569-576`, `modals.css:2070-2074`) |
| `--selected` | инверсия: фон/рамка `--ink`, текст `--bg` (`modals.css:2076-2080`)                                                                                |
| `--single`   | рамка `--line-strong`, текст `--ink-dim` (`css:578-581`)                                                                                          |
| `--same`     | пунктирная рамка, текст `--ink-dim` (`css:583-586`)                                                                                               |
| `--invalid`  | рамка/текст `--danger`, фон `color-mix(... 6%)`, точка (`css:588-592`)                                                                            |

### 6.7 Бейдж договора

`renderContractBadge()` (`:718-724`): `span.sc-contract.sc-contract--yes|--no` с текстом
«Договор: да» / «Договор: нет». Стиль (`css:594-625`): моно `10px`, uppercase, рамка `--line`,
маркер-кружок `5px`; `--yes` — зелёная заливка фона/рамки/текста и заполненный кружок.

### 6.8 Вердикт

`verdictText()` (`:212-234`), классы в `renderChartSection` (`:854-858`) и в patch
(`:1183-1191`):

| Ситуация                    | Текст                                                  | Класс                                                 |
| --------------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| нет вариантов               | «Нет вариантов для сравнения»                          | базовый (серый)                                       |
| все невалидны               | «Все варианты некорректны»                             | `--invalid`                                           |
| выбранный вариант невалиден | «Выбранный вариант некорректен: {причина}»             | базовый (не `--invalid` — см. TBD)                    |
| выбранный = минимум         | «Выбран минимум»                                       | `--best`                                              |
| выбранный дороже минимума   | «+50 ₽ (+100%) к минимуму»                             | базовый                                               |
| выбора нет, есть валидные   | «Минимум: B — 50 ₽» (несколько минимумов — через `, `) | базовый или `--best`, если выбранная строка — минимум |

Стиль (`css:350-373`): `inline-flex`, `padding: 4px 8px`, левая граница `2px`, фон
`color-mix(in srgb, var(--ink) 3%, transparent)`; `--best` — зелёная рамка/фон/текст;
`--invalid` — красная рамка, фон `6%` и текст `--danger`.

### 6.9 Покрытие

`coverageSummary()` (`:236-250`): `{ valid, total, text: 'N из M', reasons }`; причины
группируются по тексту, повторы получают `× N` (например «Нет цены × 2»).

Стиль (`css:375-417`): заголовок `Покрытие` / значение `N из M` моно `10px` uppercase;
дорожка `4px` цвета `color-mix(--ink 8%)`; заливка `--ink` с
`transform: scaleX(var(--sc-scale))` и `transition` `--dur-base`; причины — моно `10px`,
`--ink-dim`, разделитель `·`.

### 6.10 Dot-plot (5+ валидных вариантов)

`renderDotPlot()` (`:802-835`):

- порог: `valid.length < 5` → `null`, блок не создаётся;
- обёртка `div.sc-dotplot[role="img"]` с
  `aria-label="Распределение итогов: {N} вариантов, минимум {сумма}"`;
- позиция точки: `0..100%` от `(total − min) / (max − min)`; при `max === min` — `50%`;
- вертикальный «стек»: `--sc-stack = index % 3` (три уровня), CSS
  `top: calc(50% + (var(--sc-stack) - 1) * 4px)` (`css:642-651`);
- `--min` — `--success`; `--selected` — `--ink` с двойным ring (`css:653-663`);
- `dot.title` и `dot aria-label` — `«{label}: {сумма}»`;
- `span.sc-dotplot__min-line` — пунктир на `left: 0` (`css:665-671`), то есть визуально
  совпадает с минимумом, потому что шкала начинается с минимума;
- ось `div.sc-dotplot__axis` — две подписи: минимум и максимум.

### 6.11 Aria-описания графиков

| Элемент            | Что задано                                             | Строки                         |
| ------------------ | ------------------------------------------------------ | ------------------------------ |
| бар                | `aria-hidden="true"` (числа дублируются в value/delta) | `:748`                         |
| подпись строки     | `title` = полный label                                 | `:745`                         |
| точка dot-plot     | `title` + `aria-label`                                 | `:823-824`                     |
| контейнер dot-plot | `role="img"` + `aria-label` со сводкой                 | `:809-813`                     |
| KPI                | `role="status"`, `aria-live="polite"`                  | `:991-992`, `:1928-1929`       |
| панель валидации   | `role="alert"`                                         | `:1018`, `:1915`               |
| причина блокировки | `aria-live="polite"` + `aria-describedby` у primary    | `:1041-1044`, `:1073`, `:1958` |
| бейджи/договор     | только текст, отдельных aria нет                       | `:726-732`                     |

### 6.12 Пустые состояния графиков

| Ситуация                                     | Что рендерится                                  | Строки     |
| -------------------------------------------- | ----------------------------------------------- | ---------- |
| сравнение не прошло `readSupplierComparison` | `p.sc-validation` с текстом ошибки              | `:478-482` |
| нет секций                                   | `p.sc-empty` «Нет данных для графика»           | `:484-487` |
| в группе нет вариантов                       | `p.sc-empty` «Нет вариантов» внутри `.sc-chart` | `:844-847` |
| нет позиций вообще                           | `p.sc-empty` «Нет позиций для сравнения»        | `:690-693` |

`sc-empty` (`modals.css:2167-2175`): центр, моно `11px`, uppercase, `--ink-dim`, padding 16px.

---

## 7. Footer и primary-действие

`renderComparisonModalContent()` (`:1041-1074`):

| Режим    | Кнопки                                                                                | Данные/атрибуты |
| -------- | ------------------------------------------------------------------------------------- | --------------- |
| `view`   | одна «Закрыть» (`btn-primary`, `data-sc-primary`)                                     | `:1047-1056`    |
| `edit`   | «Отмена» → «Сохранить» (`data-sc-save`) → primary (`data-sc-primary`, `data-sc-send`) | `:1058-1073`    |
| `select` | «Отмена» → «Подтвердить выбор · N/M» (`data-sc-primary`)                              | `:1950-1960`    |

Причина блокировки (`span.sc-action-reason`, `css:221-230`) добавляется **первой** в footer и
получает `margin-right: auto`, поэтому визуально стоит слева, кнопки — справа. Если причины нет,
элемент не добавляется (`:1045`), но `aria-describedby="{reasonId}"` всё равно ставится на
primary (`:1073`, `:1958`).

`actionState()` (`:395-433`):

| Режим    | `label`                                      | `disabled`                                            | `reason`                                                                                                                                         |
| -------- | -------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `view`   | «Закрыть»                                    | всегда `false`                                        | `''`                                                                                                                                             |
| `select` | «Подтвердить выбор · {selected}/{positions}» | `true`, если не все позиции выбраны или идёт операция | «Нет позиций для выбора» / «Выберите поставщика для всех позиций: N из M» / «Операция уже выполняется»                                           |
| `edit`   | «Отправить экономисту»                       | `true` при любой из причин                            | «Нет позиций для отправки» / «Есть позиции без корректного варианта: N из M» / «Исправьте некорректные варианты: K» / «Операция уже выполняется» |

`countInvalidOffers()` (`:383-393`) считает варианты с **реальной** ошибкой (пустой черновик без
цены и количества ошибкой не считается — `draftInvalidReason`, `:139-144`).

Во время операции все кнопки footer получают `disabled` (`appendFooterButton`, `:962-969`),
primary тоже (`:1072`, `:1957`).

Кнопка «Сохранить» доступна даже при невалидных черновиках: `saveSupplierComparison` вызывает
`readSupplierComparison`, который пропускает незаполненные `price`/`qty` (`core:448-466`).

---

## 8. Поведение

### 8.1 Добавление и удаление варианта

Один делегированный обработчик `click` на overlay (`:1289-1335`):

1. аккордеон обрабатывается первым и выходит;
2. в `view` добавление/удаление игнорируется (`:1303`);
3. состояние заново собирается из DOM (`collectSupplierComparisonFromEditor`, `:870-895`);
4. **добавление**: копируются `name`, `purpose`, `qty` первого варианта группы (или
   `group.sourceName`), `price`/`link`/`supplier` — пустые, `contractConcluded: false`;
   id = `offer-{sourceIndex}-{Date.now()}-{offerSequence}` (`:1312-1328`);
5. **удаление**: фильтрация по `offerId`; запрета удалить последний вариант нет (`:1330-1332`);
6. `activeComparison = current` и **полная** перерисовка `renderComparisonModal()` (`:1333-1334`).

### 8.2 Ввод и пересчёт

| Событие  | Что происходит                                                         | Строки       |
| -------- | ---------------------------------------------------------------------- | ------------ |
| `input`  | `updateOfferTotal(row)` + `updateComparisonCharts({ reorder: false })` | `:1277-1282` |
| `change` | `updateOfferTotal(row)` + `updateComparisonCharts({ reorder: true })`  | `:1283-1288` |

То есть бар и delta меняются на каждом символе, а **пересортировка** списка — только на
`change` (блюр инпута, переключение чекбокса).

### 8.3 rAF-коалесинг

`updateComparisonCharts()` (`:1079-1093`):

- флаг `chartUpdateReorder` накапливается: если пришёл хотя бы один `change`, следующий кадр
  выполнит пересортировку;
- пока `chartUpdateFrame !== null`, новые вызовы только поднимают флаг;
- `requestAnimationFrame` берётся из `global`, иначе фолбэк `setTimeout(…, 16)`.

`flushComparisonCharts(reorder)` (`:1095-1121`):

1. собирает актуальную модель из DOM;
2. для каждой группы находит `.sc-chart[data-source-index]`;
3. вызывает `patchChartSection(...)`;
4. вызывает `refreshComparisonSummary()` (KPI + primary).

### 8.4 Точечный патч графика

`patchChartSection()` (`:1123-1211`):

- если число строк в DOM не совпадает с моделью — секция целиком заменяется
  `renderChartSection(...)` и патч прекращается (`:1126-1129`);
- иначе обновляются классы строки, label, value, delta, `--sc-scale`, линия минимума
  (создаётся/удаляется по необходимости), мета-бейджи, вердикт, покрытие (узел заменяется) и
  dot-plot (заменяется/удаляется/вставляется перед списком);
- при `reorder === true` строки переставляются через `list.appendChild(rowEl)` в порядке модели;
- мета группы (`Вариантов: N` / `Нет корректных`) обновляется через `fillGroupMeta` (`:1135-1139`).

Побочный эффект: бейджи и бейдж договора пересоздаются на каждом кадре ввода
(`fillChartMeta` → `replaceChildren`), то есть анимации/фокус внутри меты не сохраняются.

### 8.5 Выбор поставщика (окно `select`)

Открытие (`:1975-2033`):

1. блокировка при `selectionInProgress`;
2. роль `econ`/`admin`, иначе toast «Выбрать поставщиков может экономист или администратор»;
3. проверка id и наличия закупки;
4. чтение сохранённого сравнения; ошибки: «Сравнение поставщиков ещё не создано»,
   «Менеджер ещё не отправил сравнение поставщиков» (статус не `sent`/`selected`);
5. `selectionBaseline` — клон текущей закупки для проверки конфликтов;
6. **предвыбор минимума**: `materializeSelections()` (`:360-381`) оставляет существующий валидный
   выбор, иначе подставляет самый дешёвый валидный вариант; позиция без валидных вариантов
   остаётся без выбора;
7. проверка, что для каждой обязательной `sourceIndex` есть группа;
8. рендер и `openModal`.

Изменение селекта (`:1886-1895`): состояние `selectionSelectedOffers` обновляется (запись по
`sourceIndex` удаляется и добавляется заново), затем **полная** перерисовка окна. Фокус на
селекте при этом теряется (не проверено в браузере).

`collectSupplierComparisonSelections()` (`:1963-1973`) читает значения прямо из DOM и
отбрасывает пустые.

### 8.6 Валидация и блокировки

| Проверка                              | Где                                      | Реакция                                                     |
| ------------------------------------- | ---------------------------------------- | ----------------------------------------------------------- |
| корректность цены/количества варианта | `chartInvalidReason` `:106-118`          | бейдж, заметка, `aria-invalid`, блокировка primary в `edit` |
| пустой черновик не считается ошибкой  | `draftInvalidReason` `:139-144`          | нет бейджа/подсветки                                        |
| есть позиции без валидного варианта   | `actionState` `:422-424`                 | primary disabled + причина                                  |
| некорректные варианты                 | `:425`                                   | primary disabled + «Исправьте некорректные варианты: K»     |
| не все позиции выбраны в `select`     | `:407-411`                               | primary disabled + «N из M»                                 |
| роль при выборе                       | `:1982`, `:2153`                         | toast/панель «Недостаточно прав…»                           |
| ссылка выбранного варианта            | `isValidChosenOffer` `:1811-1841`        | опция селекта `disabled`                                    |
| обязательные позиции перед отправкой  | `validateComparisonForSend` `:1598-1614` | throw с текстом                                             |
| конфликты перед записью               | `persistSupplierComparison` `:1509-1523` | merge или throw                                             |

### 8.7 Сохранение

`saveSupplierComparison()` (`:1766-1800`):

1. запрет при `operationInProgress`;
2. сбор из DOM, `status='saved'`, `updatedAt=now`;
3. `operationInProgress=true` и перерисовка (кнопки блокируются);
4. `readSupplierComparison` → ошибка, если структура битая;
5. `persistSupplierComparison` с `checkConflict: true`, `baselineRaw = openedComparisonRaw`,
   `ownedKeys: ['items','status','updatedAt']` — при расхождении выполняется
   `mergeSupplierComparison`;
6. успех: `showToast('Сравнение сохранено')` + `global.render()`;
7. ошибка: `showError(...)` → toast + `validationErrors` + перерисовка;
8. `finally`: снять флаг и перерисовать.

### 8.8 Отправка экономисту

`sendSupplierComparison()` (`:1650-1764`):

1. сбор из DOM; `status='saved'`; fingerprint таблицы (`simpleHash` от `items`,
   `:1578-1589`) для дедупликации повторной неизменной отправки;
2. `validateComparisonForSend` (есть позиции, структура валидна, все обязательные `sourceIndex`
   присутствуют, у каждой группы есть варианты);
3. `operationInProgress=true` → перерисовка;
4. `persistSupplierComparison` (с конфликт-чеком и `ownedKeys`
   `items/status/updatedAt/sentAt/sentContentFingerprint`);
5. получатель: `comparison.requestedBy`, иначе `resolveDeptHeadId(item, true)`; если нет —
   toast «Сравнение сохранено, но не определён экономист для уведомления», статус остаётся
   `saved`;
6. `notifySupplierComparison(...)`; при провале — toast «…уведомление экономисту не отправлено»;
7. только после успешного уведомления: `status='sent'`, `sentAt`, `sentContentFingerprint` и
   повторный `persistSupplierComparison`;
8. успех — toast «Данные отправлены экономисту»; частичные успехи различаются текстами
   (`:1752-1755`);
9. `finally` — снять флаг, перерисовать.

### 8.9 Подтверждение выбора

`submitSupplierComparisonSelection()` (`:2146-2325`):

1. блокировки по `selectionInProgress` и роли;
2. проверка статуса: `selected` → «Выбор уже отправлен; повторный выбор требует подтверждения»;
   не `sent` → «Менеджер ещё не отправил сравнение поставщиков»;
3. `readFreshPurchase` и серия конфликт-проверок: сырое сравнение, `stageId`,
   `needOtherSuppliers`, защищённые поля (`detailName`, `detailPurpose`, `detailPrice`,
   `detailQty`, `detailLink`, `detailSupplier`, `amountProduct`, опционально
   `contractConcluded`) — `:2184-2233`;
4. каждая обязательная позиция должна иметь выбор (`:2235-2242`);
5. `buildSupplierComparisonCrmUpdate(...)` формирует один payload;
6. один `crm.item.update` (`:2265`);
7. локальная закупка обновляется **после** успеха, затем `render()`;
8. уведомления: `notifyApprovalNeeded` и `groupStatusNotify(item, 'sent_to_approval')`;
9. закрытие окна, toast «Данные отправлены на повторное согласование» либо частичный текст
   ошибки; `loadAllData()`.

При любой ошибке до CRM-запроса или в нём: `selectionValidation = [message]`, toast, лог,
перерисовка окна (панель «Проверьте выбор:»).

### 8.10 Ошибки открытия

- `openSupplierComparison` при ошибке (нет маппинга, битый JSON, сохранение для другой закупки)
  показывает `renderSupplierComparisonError()` (`:897-913`): панель `role="alert"` с заголовком
  «Не удалось открыть сравнение» и текстом, в footer — только «Отмена»;
- дополнительно `showToast(message, 'error')` и `logAction(message, 'error')` (`:1412-1413`);
- `showError()` (`:1564-1576`) при открытом сравнении перерисовывает модалку с
  `validationErrors` в панели.

---

## 9. Токены, типографика, цвета

### 9.1 Токены (`src/css/tokens.css`)

| Токен                           | Значение                   | Где используется в этих модалках             |
| ------------------------------- | -------------------------- | -------------------------------------------- |
| `--bg`                          | `#f7f6f4`                  | фон модалки, инверсия `--selected` бейджа    |
| `--surface`                     | `#fbfaf9`                  | `sc-purchase-info`, `sc-group`               |
| `--surface-elevated`            | `#ffffff`                  | карточка варианта, инпуты                    |
| `--ink`                         | `#141414`                  | текст, заливка баров, primary                |
| `--ink-dim`                     | `rgba(20,20,20,.66)`       | подписи, оси, delta, invalid-текст           |
| `--line`                        | `rgba(20,20,20,.09)`       | разделители KPI, рамка карточки              |
| `--line-strong`                 | `rgba(20,20,20,.22)`       | рамка группы, линия минимума, бейджи         |
| `--success`                     | `#008f00`                  | заливка минимума, «Экономия», delta минимума |
| `--ai-success-bg`               | `rgba(43,147,72,.1)`       | фон строки-минимума, `--best`                |
| `--ai-success-border`           | `rgba(43,147,72,.3)`       | рамки `--min`/`--best`/`--yes`               |
| `--ai-success-text`             | `#1b4332`                  | текст `--best` и «Договор: да»               |
| `--danger`                      | `#d62828`                  | invalid-состояния, причина блокировки        |
| `--warning`                     | `#d95b00`                  | маркер нулевой суммы                         |
| `--radius-btn`                  | `2px`                      | кнопки, бейджи, инпуты                       |
| `--font-display`, `--font-sans` | `IBM Plex Sans`            | заголовок закупки, подписи полей             |
| `--font-mono`                   | `IBM Plex Mono`            | все числа, KPI, бейджи, графики              |
| `--text-2xs/xs/sm/md/lg`        | `10/11/12/14/16px`         | см. таблицу ниже                             |
| `--z-modal`                     | `50`                       | baseline; окно выбора — `52`                 |
| `--container-5xl`               | `1024px`                   | `max-width` обоих окон                       |
| `--dur-fast/base/slow`          | `140/180/320ms`            | hover, coverage, бары                        |
| `--ease-out`                    | `cubic-bezier(.16,1,.3,1)` | те же переходы                               |

### 9.2 Типографика по элементам

| Элемент                  | Шрифт   | Размер | Начертание/трансформ                    |
| ------------------------ | ------- | ------ | --------------------------------------- |
| Заголовок модалки (`h2`) | display | 16px   | 600, `-0.01em` (`modals.css:77-84`)     |
| Название закупки         | display | 16px   | 600, без uppercase (`css:44-51`)        |
| Описание закупки         | sans    | 14px   | обычный (`modals.css:1974-1980`)        |
| Инструкция               | sans    | 12px   | `line-height 1.45`, `--ink-dim`         |
| KPI label                | mono    | 10px   | uppercase, `.05em`                      |
| KPI value                | mono    | 12px   | tabular-nums                            |
| Номер позиции / meta     | mono    | 10px   | uppercase, `.04em`                      |
| Название позиции         | mono    | 11px   | 500, uppercase (`modals.css:1998-2004`) |
| Имя варианта (шапка)     | mono    | 11px   | 500, ellipsis                           |
| Подпись поля             | mono    | 10px   | uppercase, `.04em`                      |
| Итог варианта            | mono    | 12px   | 500 + заметка 10px                      |
| Строка графика           | mono    | 10px   | tabular-nums                            |
| Вердикт                  | mono    | 11px   | обычный                                 |
| Бейдж / договор          | mono    | 10px   | uppercase, `.04em`                      |
| Причина блокировки       | mono    | 10px   | `--danger`                              |
| Кнопка                   | mono    | 11px   | uppercase, `.05em` (`nova.css:175-197`) |

### 9.3 Цветовые состояния — сводка

| Состояние            | Фон               | Рамка                                                    | Акцент / текст      | Дополнительно                                 |
| -------------------- | ----------------- | -------------------------------------------------------- | ------------------- | --------------------------------------------- |
| Минимум              | `--ai-success-bg` | `--ai-success-border`                                    | `--success`         | бейдж «Минимум», зелёная delta, точка         |
| Выбрано              | —                 | `--ink`                                                  | —                   | бейдж-инверсия, inset-ring на баре            |
| Минимум + выбрано    | `--ai-success-bg` | `--success`                                              | —                   | вердикт `--best`                              |
| Невалидно            | —                 | `--danger` (карточка) / `--line-strong` пунктир (строка) | `--danger`          | штриховка бара, value `—`, delta `opacity .5` |
| Договор заключён     | `--ai-success-bg` | `--ai-success-border`                                    | `--ai-success-text` | заполненная точка                             |
| Договор не заключён  | —                 | `--line`                                                 | `--ink-dim`         | контурная точка                               |
| Одинаковая цена      | —                 | `--line-strong` пунктир                                  | `--ink-dim`         | только для не-минимума                        |
| Единственный вариант | —                 | `--line-strong`                                          | `--ink-dim`         | —                                             |
| Нулевая сумма        | —                 | —                                                        | `--warning`         | маркер `2px` в баре                           |
| Экономия > 0         | —                 | —                                                        | `--success`         | только KPI                                    |

---

## 10. Доступность

| Механизм           | Реализация                                                                      | Где                                          |
| ------------------ | ------------------------------------------------------------------------------- | -------------------------------------------- |
| Роль диалога       | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` на заголовок            | `:1252-1254`, `:1862-1864`                   |
| Кнопка закрытия    | `aria-label="Закрыть"`, текст `×`                                               | `:1262-1264`, `:1871-1873`                   |
| Аккордеон          | `button[aria-expanded][aria-controls]`, маркер `aria-hidden="true"`             | `:516-532`                                   |
| Селект             | `aria-label="Поставщик для позиции N"`                                          | `:638`                                       |
| Инпуты             | `label[for]` + `aria-label="Поле — вариант id"`                                 | `:454`, `:571-584`                           |
| Ошибка поля        | `aria-invalid="true"` на `price`/`qty` + `aria-describedby` на заметку          | `:585-588`, `:1238-1244`                     |
| KPI                | `role="status"`, `aria-live="polite"`                                           | `:991-992`, `:1928-1929`                     |
| Причина блокировки | `aria-live="polite"` + `aria-describedby` у primary                             | `:1041-1044`, `:1073`, `:1947-1948`, `:1958` |
| Валидация          | `role="alert"`                                                                  | `:1018`, `:1915`, `:905`                     |
| Графики            | бар `aria-hidden`, dot-plot `role="img"` + `aria-label`                         | `:748`, `:809-813`                           |
| Фокус-ловушка      | Tab/Shift+Tab внутри открытого overlay                                          | `src/js/ui/modals/core.js:133-165`           |
| Escape             | закрывает верхний открытый overlay                                              | `core.js:170-186`                            |
| Возврат фокуса     | если `openModal(id, opener)` получил opener                                     | `core.js:65-82`                              |
| Блокировка фона    | `body.modal-open` + `inert` на `.app-shell, .app-layout, .fab-btn, .mobile-nav` | `core.js:17-31`                              |
| Начальный фокус    | первый `button/href/input/select/textarea` в overlay                            | `core.js:108-118`                            |

Наблюдения и ограничения (по коду, без прогона в браузере):

- `openSupplierComparison*` вызывает `openModal(MODAL_ID)` **без** opener, поэтому
  `overlay._opener` не задаётся и возврат фокуса на кнопку-инициатор не происходит.
- Первый фокусируемый элемент — кнопка `×` в шапке (она идёт раньше body), а не первый инпут.
- `Escape` вызывает `closeModal(top.id)` напрямую (`core.js:184`), обходя
  `cancelSupplierComparison` и его проверку `operationInProgress`: во время сохранения/отправки
  окно всё равно закроется.
- `aria-describedby` у primary указывает на id причины, которой может не быть в DOM, когда
  причина пуста (`:1045`, `:1073`, `:1958`).
- После изменения селекта в `select` окно перерисовывается целиком — фокус не восстанавливается.
- `aria-expanded` не сбрасывается при полной перерисовке (состояние всегда «раскрыто»).

---

## 11. Мобильная раскладка

Глобальные правила модалок (`modals.css:2234-2286`) и локальные
(`css:742-803`) при `max-width: 639px`:

| Элемент                | Изменение                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| overlay                | `padding: 0`, `align-items: flex-end` — окно прижато к низу, как sheet (`modals.css:2235-2238`)                                              |
| `.modal`               | `max-width: 100% !important`, `max-height: 92vh`, без боковых/нижних границ (`modals.css:2239-2246`)                                         |
| body этих модалок      | `padding: 12px` (переопределяет общий `14px`) (`css:743-746`)                                                                                |
| KPI                    | отступы `margin: -12px -12px 12px`, `padding: 8px 12px`, элемент `min-width: 72px` (`css:752-760`)                                           |
| карточка варианта      | шапка в колонку (`align-items: flex-start`), поля в одну колонку `minmax(0, 1fr)` (`css:762-770`)                                            |
| footer                 | `flex-direction: column`, `align-items: stretch`; причина `margin-right: 0`; кнопки `flex: 1 1 auto` (`css:772-780`, `modals.css:2276-2281`) |
| итог варианта          | выравнивание влево (`css:782-784`)                                                                                                           |
| строка графика         | `grid-template-columns: minmax(0, 1fr) auto`, области `"label value" / "bar bar" / "delta delta" / "meta meta"` (`css:786-793`)              |
| delta                  | выравнивание влево (`css:795-797`)                                                                                                           |
| `.sc-total` (наследие) | колонка (`css:799-802`)                                                                                                                      |

Вложенного скролла в графиках нет: списки строк не имеют `overflow`, скроллится `.modal-body`
(`modals.css:134-139`). Правило `modals.css:2177-2180`
(`.sc-chart-region .sc-chart { max-height: 260px; overflow-y: auto }`) относится к контейнеру,
который текущий JS не создаёт.

Высота строки графика `10px` и бар `10px` на мобильном не меняются; подписи остаются
моно `10px`.

---

## 12. Производительность и побочные эффекты

| Аспект                                  | Реализация                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Пересчёт при вводе                      | один rAF на кадр, флаг reorder накапливается (`:1079-1093`)                                        |
| Патч vs перерисовка                     | при совпадении числа строк — точечный патч, иначе замена секции (`:1126-1129`)                     |
| Замена узлов                            | coverage и dot-plot всегда пересоздаются (`:1192-1201`), мета — `replaceChildren` (`:726-732`)     |
| Полная перерисовка                      | add/remove, смена селекта, save/send, ошибки — `body.replaceChildren()` (`:975-976`, `:1903-1904`) |
| Потеря состояния при полной перерисовке | аккордеон, позиция скролла body, фокус (не проверено)                                              |
| Клонирование                            | `clone()` через `JSON.parse(JSON.stringify(...))` (`:65-67`)                                       |
| Фингерпринт                             | `simpleHash(JSON.stringify(items))` (`:1578-1589`) для дедупликации отправок                       |

---

## 13. Известные ограничения и TBD

### 13.1 Наследие и дубли CSS

| Наблюдение                                                                                                                                           | Файл:строка                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `.sc-total`, `.sc-total__*` — текущим JS не создаются (сводка заменена KPI)                                                                          | `css:258-309`                           |
| `.sc-table`, `.sc-table-wrap`, `.sc-table th/td` — не используются                                                                                   | `modals.css:2011-2048`                  |
| `.sc-chart__title`, `.sc-chart__index`, `.sc-chart__name` — не создаются                                                                             | `css:324-348`                           |
| `.sc-chart-region` — не создаётся (id `#supplier-comparison-charts` вместо класса)                                                                   | `modals.css:2087-2093`, `:2177-2180`    |
| `.modal`/`.modal-body`/`.modal-footer`/`.sc-chart-row` определены дважды; актуальны правила из `supplier-comparison.css` благодаря порядку `@import` | `modals.css:2101-2138` vs `css:427-494` |
| `.sc-add`/`.sc-remove`: `24px`/`10px` в `modals.css` против `28px`/`10px` в `supplier-comparison.css`                                                | `modals.css:2050-2055`, `css:208-215`   |
| `.supplier-comparison__modal`, `.supplier-comparison__footer` — классы в разметке без собственных правил                                             | `:1257`, `:1271`                        |
| `data-label` на поле карточки задаётся, но CSS его не использует                                                                                     | `:570`                                  |

### 13.2 Поведенческие вопросы

| Вопрос                                                                                                                                                                         | Статус                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| «Сумма»/«Экономия» в режиме `edit` показывают сохранённый `selectedOffers`, а не черновик; у нового шаблона это `0 ₽`                                                          | описано по коду; продуктовая семантика не проверена                   |
| Вердикт «Выбранный вариант некорректен: …» получает только базовый (серый) класс, хотя это ошибка                                                                              | `:854-858`                                                            |
| Удалить можно все варианты группы; остаётся пустое состояние и блокировка primary                                                                                              | `:1330-1332`                                                          |
| Добавление/удаление сбрасывает свёрнутые группы и, вероятно, скролл body                                                                                                       | не проверено в браузере                                               |
| Смена значения селекта в окне выбора теряет фокус                                                                                                                              | не проверено в браузере                                               |
| `Escape` закрывает окно, обходя защиту `operationInProgress`                                                                                                                   | по коду `core.js:170-186`                                             |
| `Escape` в окне выбора закрывает overlay без вызова `closeSupplierComparisonSelection`, поэтому `selectionComparison` и `selectionSelectedOffers` живут до следующего открытия | по коду `core.js:184`, `:2040-2053`                                   |
| `aria-describedby` primary может ссылаться на отсутствующий элемент                                                                                                            | по коду                                                               |
| В режиме `view` primary «Закрыть» имеет `data-sc-primary`, но `updatePrimaryAction` не вызывается — это безопасно, т.к. перерисовки нет                                        | по коду                                                               |
| Окно выбора не показывает карточку закупки и её краткое описание                                                                                                               | по коду                                                               |
| Точная работа Bitrix24 (типы полей, `Y`/`N`, размер JSON, права, стадии) не проверялась на портале                                                                             | `docs/superpowers/specs/2026-12-08-supplier-comparison-design.md:105` |
| Скриншот-эталон/макет для этих окон в репозитории отсутствует                                                                                                                  | не найдено                                                            |

### 13.3 Не покрыто тестами

Тесты `tests/supplier-comparison/` проверяют чистые функции (KPI, сортировка, delta, coverage,
verdict, materializeSelections, actionState, модель/CRM-payload, парсинг уведомлений). DOM-рендер
`renderChartRow`/`renderDotPlot`/`patchChartSection`, аккордеон, rAF-батчинг и мобильная
раскладка автотестами не покрыты.

---

## 14. Как проверить

```text
npx prettier --check docs/design/details/supplier-comparison.md
npm run check                       # Prettier + ESLint + Stylelint
node --test tests/supplier-comparison
node --test tests                   # полный прогон
npm run build
```

Ручная проверка (нужен браузер): открыть закупку со сравнением в `edit` и `view`, в окне выбора
проверить предвыбор минимума, недоступные опции при невалидном варианте, блокировку primary и
поведение на ширине ≤ 639px.
