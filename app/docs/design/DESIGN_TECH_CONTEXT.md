# Design Tech Context

## Scope

Separate technical pilot «Входящие — Карточки» for ООО «СМК «Альтернатива»». Current design v2 remains unchanged beside `pilot-tech`.

**Edit only `pilot-tech.html` + `src/css/design-tech.css`.** Do not edit `pilot-card.html`, `src/css/design-v2.css`, `docs/design/DESIGN.md`, app source, tests, config, or unrelated user changes. No commit/push/reset/checkout/clean/revert.

Root `C:\Users\gvardin\Downloads\zakupki\app`. Use `read`, `edit`, `write`, `grep`, `glob` for Cyrillic. No PowerShell `Get-Content` / `Set-Content`. No PowerShell `&&`.

Preserve all scenarios and hooks: sidebar, carousel, `render`, `renderPurchaseTable`, `openModal`, `showToast`, `setPilotView`, modal, wizard, nested wizard, filters, sorting, grid/table, `.pilot-fab`. The actual renderer functions are `render`, `renderPurchaseTable`, `openModal`, `showToast`, `setPilotView`.

---

## Brand + base

Primary `#003594`; hover `#00266B`; Pantone 661 C. Reject `#186ADD`, `СМКА`, `UNBOUND`.
Canvas `#F1F5F9`; surface `#FFFFFF`; border `#CBD5E1`; text `#1E2430`; muted `#64748B`; deep `#162238`; amount `#EEF2FF`.
Geist + Geist Mono; Cyrillic + Latin; self-hosted `src/fonts/geist-*` + `geistmono-*`; `src/css/fonts-geist.css`.
Rectangular UI; no playful motion; no `filter`.
Screen `Входящие — Карточки`; eyebrow `ЗАКУПКИ / РАЗДЕЛ 02`. Sidebar `Альтернатива`.

**Tokens.** shared CSS tokens in `:root`.

---

## DOM

### `.purchase-card`

- `.purchase-card` `480x412` baseline.
- `.purchase-card__surface` in-flow flex column.
- rendered from `fillCard`.

```text
.purchase-card
├─ .purchase-card__side-panel
│  └─ .purchase-card__side-action
├─ .purchase-card__rail-hit
├─ .purchase-card__surface
│  ├─ .purchase-card__header
│  │  ├─ .purchase-card__heading
│  │  └─ .purchase-card__amount
│  ├─ .purchase-card__status
│  ├─ .purchase-card__details
│  ├─ .purchase-card__detail-column
│  ├─ .purchase-card__detail-divider
│  ├─ .purchase-card__detail-column
│  ├─ .purchase-card__deadline
│  │  ├─ .purchase-card__hourglass
│  │  ├─ .purchase-card__deadline-label
│  │  └─ .purchase-card__deadline-value
│  ├─ .purchase-card__equipment
│  └─ .purchase-card__meta
├─ .purchase-card__actions.purchase-card__actions--created
├─ .purchase-card__actions.purchase-card__actions--approval
├─ .purchase-card__actions.purchase-card__actions--upload
├─ .purchase-card__actions.purchase-card__actions--invoice-proc
├─ .purchase-card__invoice-link
├─ .purchase-card__actions.purchase-card__actions--collect
├─ .purchase-card__actions.purchase-card__actions--correction
└─ .purchase-card__actions.purchase-card__actions--delivery
```

```css
.purchase-card__surface {
  display: flex;
  flex-direction: column;
  min-height: var(--card-height);
  height: auto;
  overflow: visible;
}
```

---

## Card clicks

`.purchase-card`, not only `.purchase-card__surface`, opens `openModal(card)`.
Only `.carousel__item.is-active` cards open. Inactive cards first `goTo(index)`.
`.purchase-card__deadline`, `.purchase-card__hourglass`, `.purchase-card__deadline-label`, `.purchase-card__deadline-value` open.
Exclusions: `button`, `a`, `.purchase-card__actions`, `.purchase-card__pill`, `.purchase-card__action`, `.purchase-card__side-panel`, `.purchase-card__side-action`, `.purchase-card__rail-hit`, `.purchase-card__invoice-link`, `.carousel-arrow`, «Исправить», «Подтвердить».

---

## Corner ticks

`.purchase-card::before`, `┌ ┐ └ ┘`. Shown when `--radius-base==0`; hidden when `--radius-base>0`. Default `8px`.
`.hide-corner-ticks`, `.show-corner-ticks`, `.corner-ticks`, `.engineering-corners`.
`.ui-corner-ticks`, `#ui-corner-ticks`.
**«Инженерные углы (0px + засечки)»** sets `--radius-base`, `--radius` `0`.
`syncCornerTicks`.

---

## Carousel

### Classes

```text
.carousel .carousel-wrapper .carousel__viewport .carousel__track .carousel-track
.carousel__item .carousel__item.is-active .carousel__item:not(.is-active)
.carousel-arrow .carousel-arrow--prev .carousel-arrow--next
.carousel__dots .carousel__dots-track .carousel__dots-track.is-animated
.carousel-dot .carousel-dot[aria-current="true"] .carousel__empty
```

### Geometry + renderer

`.purchase-card` `480x412`; `.carousel__item` `480x412`.
`.carousel__track`.

```js
function setTrackOffset(left) {
  track.style.setProperty('--track-offset', `${left}px`);
}
function goTo(index) {
  const target = Math.max(0, Math.min(index, state.items.length - 1));
  const item = track.children[target];
  const offset = viewport.clientWidth / 2 - (item.offsetLeft + item.offsetWidth / 2);
  setTrackOffset(offset);
  setActive(target);
}
function recenterCarousel() {
  goTo(state.active);
  syncDots();
}
function syncDots() {}
function render() {}
window.recenterCarousel = recenterCarousel;
```

```css
.carousel__track {
  transform: translate3d(var(--track-offset, 0px), 0, 0);
}
.carousel__item.is-active {
  opacity: 1;
  transform: scale(1);
}
.carousel__item:not(.is-active) {
  opacity: var(--inactive-opacity);
  transform: scale(var(--inactive-scale));
}
```

**Arrows.**

```css
.carousel-wrapper .carousel-arrow {
  top: calc(50% + var(--arrows-offset-y, 0px));
  transform: translateY(-50%);
}
.carousel-wrapper .carousel-arrow--prev {
  left: calc(50% - var(--card-width) / 2 - var(--arrow-offset) + var(--arrows-offset-x, 0px));
  right: auto;
}
.carousel-wrapper .carousel-arrow--next {
  right: calc(50% - var(--card-width) / 2 - var(--arrow-offset) - var(--arrows-offset-x, 0px));
  left: auto;
}
```

**Pagination.**

```css
.carousel__dots {
  margin-top: var(--pagination-margin-top);
  transform: translate(var(--dots-offset-x), var(--dots-offset-y));
}
.carousel__dots-track {
  gap: var(--dots-gap);
}
.carousel-dot {
  width: var(--dot-size);
  height: var(--dot-size);
}
```

**Not present:** `CAROUSEL_DURATION`, `scrollViewportTo`.

---

## Modal + table

### Modal frame

`.purchase-modal`, `.purchase-modal__dialog`, `.purchase-modal__overlay`, `.purchase-modal__status`.
`.purchase-modal__dialog { width:min(var(--modal-width),100%); }`.
`.purchase-modal__overlay { background:rgb(15 23 42 / var(--backdrop-opacity)); backdrop-filter:blur(var(--backdrop-blur)); }`.
**Motion.** `.purchase-modal.is-open`; opacity + `translateY(8px)`.
**Close.** `[data-modal-close]`, `.purchase-modal__close`, `.purchase-modal__close-bottom`, `Escape`.

### `.purchase-modal__table`

Six base + three `.pm-extra` = nine in `.is-extra`.
Base six **Наименование**, **Цель**, **Цена за 1 шт.**, **Кол-во**, **Всего**, **Ссылка**.
Three extra **Поставщик**, **Артикул**, **Примечание**.

**Uniform `th`.** `padding:8px`; `font-size:11px`; `font-weight:600`; `line-height:1.3`; `color:#64748B`; `text-transform:uppercase`; `vertical-align:middle`; `white-space:normal`; `word-break:normal`; `overflow-wrap:break-word`; `hyphens:none`; horizontal `border-bottom:1px solid #E2E8F0`; no top/right/left.
**`td`.** `padding:8px`; `border:0`; `border-bottom:1px solid #E2E8F0`; `word-break:normal`; `overflow-wrap:break-word`.
**Colors.** `#E2E8F0`, `#CBD5E1`, `#64748B`, `#003594`. Pale `—` `#CBD5E1`.
**No horizontal scroll.** `table-layout:fixed`, `min-width:0`, `width:100%`, `overflow-x:hidden`, `overflow-y:auto`, percentage widths, `scrollWidth==clientWidth`.

### `.purchase-modal__extra-toggle`

`1px solid #CBD5E1`, `background #FFFFFF`, `box-shadow:none`, no blue border, no double border.
Hover `#F8FAFC`, no blue hover. `aria-pressed`, **Показать доп. колонки / Скрыть доп. колонки**.

## Full table

`renderPurchaseTable`, `.purchase-list-view`, `.purchase-list`, `.purchase-list__row`, `.purchase-list__cell`.
**Columns.** number; date; department / direction; short description; colored status; deadline; amount; quick action.
**Classes.** `.purchase-list__number`, `.purchase-list__date`, `.purchase-list__department`, `.purchase-list__department-text`, `.purchase-list__description`, `.purchase-list__description-text`, `.purchase-list__status`, `.purchase-list__amount`, `.purchase-list__amount-head`, `.purchase-list__deadline`, `.purchase-list__quick-action`, `.purchase-list__action`.
**Layout.** full width; row `.table-row-height`, background `#FFFFFF`, hover `#F8FAFC`, `cursor:pointer`.
**Grid restore.** `setPilotView`, `render`.

---

## Statuses

| Code  | Key            | Title                    | Accent    | Soft      | `.t-mark-text` |
| ----- | -------------- | ------------------------ | --------- | --------- | -------------- |
| ST-01 | `created`      | Создание запроса         | `#475569` | `#F1F5F9` | `#334155`      |
| ST-02 | `collect`      | Сбор данных и расчёт     | `#0284C7` | `#E0F2FE` | `#075985`      |
| ST-03 | `approval`     | Согласование условий     | `#D97706` | `#FEF3C7` | `#92400E`      |
| ST-04 | `correction`   | Корректировка данных     | `#EA580C` | `#FFEDD5` | `#9A3412`      |
| ST-05 | `invoice-in`   | Загрузка входного счёта  | `#4F46E5` | `#E0E7FF` | `#3730A3`      |
| ST-06 | `invoice-proc` | Обработка входного счёта | `#7C3AED` | `#EDE9FE` | `#5B21B6`      |
| ST-07 | `delivery`     | Доставка                 | `#0D9488` | `#CCFBF1` | `#115E59`      |
| ST-08 | `done`         | Выполнено                | `#16A34A` | `#DCFCE7` | `#166534`      |
| ST-09 | `cancelled`    | Отменено                 | `#DC2626` | `#FEE2E2` | `#991B1B`      |

---

## `.ui-editor`.

### Fields

```text
63 registered formInputs + guides + engineeringCorners
```

### Positioning X/Y

```text
--carousel-offset-x    -200 +200 px   0px
--carousel-offset-y    -120 +120 px   0px
--arrow-offset           24   260 px  84px
--arrows-offset-x      -150 +150 px   0px
--arrows-offset-y      -150 +150 px   0px
--actions-orientation  vertical-left | horizontal-bottom | hidden  vertical-left
--actions-offset-x     -120 +120 px   0px
--actions-offset-y     -120 +120 px   0px
--actions-gap             4    24 px   8px
--actions-size           28    48 px  36px
--dots-offset-x        -200 +200 px   0px
--dots-offset-y        -100 +120 px   0px
--dots-gap                4    20 px   8px
```

### Heights + vertical margins

```text
--card-header-height          48 110 px 56px
--card-details-height         56 120 px 88px
--card-deadline-height        44  96 px 44px
--card-desc-height            52 140 px 62px
--card-blocks-gap              6  28 px 12px
--card-divider-margin-top      4  40 px  8px
--card-divider-margin-bottom   4  32 px 12px
--card-divider-height          0   4 px  1px
--card-divider-width          50 100 %  100%
--card-action-height          32  56 px 44px
--card-action-offset-y       -12 +16 px  0px
--header-height               48  88 px 64px
--toolbar-height              36  72 px 48px
--input-height                28  48 px 36px
--carousel-margin-top          8  64 px 24px
--pagination-margin-top       12  64 px 24px
```

### Card + carousel

```text
--card-width       400 680 px 480px
--card-height      340 560 px 412px
--card-padding      16  40 px  24px
--carousel-gap      12  80 px  32px
--arrow-size        32  56 px  40px
--dot-size           6  14 px   8px
--inactive-scale   .70 .98   .86
--inactive-opacity .15 .85   .45
--motion-speed     .3x 2.5x  1x
--animation-curve  ease-in-out | ease-out | linear
```

### Grid + workspace

```text
--grid-size          16 128 px  48px
--grid-opacity        0 100 %   40%
--sidebar-width      60  96 px  72px
--workspace-padding  16  64 px  48px
```

### Border + shadow

```text
--radius-base          0 20 px  8px
--radius-inner         0 16 px  6px
--card-border-width    0  3 px  1px
--card-shadow-opacity  0 40 %  14%
```

### Table + modal

```text
--modal-width        760 1280 px 960px
--table-row-height    40   68 px  52px
--table-font-size     12   16 px  13px
--pill-radius          4   99 px   6px
--backdrop-opacity    20   80 %   55%
--backdrop-blur        0   12 px   4px
```

### Typography + palette

```text
--font-desc-size   13 20 px 15px
--font-amount-size 16 28 px 18px
--line-height-base 1.2 1.8   1.45

--color-primary    #003594
--color-dark-block #162238
--color-bg         #f1f5f9
--color-card-bg    #ffffff
--color-amount-bg  #eef2ff
--color-text-main  #0f172a
--color-border     #cbd5e1
```

### Internal vars

---

## Quick presets

Shared `PRESET_BALANCED_LAYOUT`. All X/Y `0px`. `.actions-orientation=vertical-left`. Shared heights
**Accurate shared keys:**

```text
--carousel-offset-x=0px
--carousel-offset-y=0px
--arrows-offset-x=0px
--arrows-offset-y=0px
--actions-offset-x=0px
--actions-offset-y=0px
--dots-offset-x=0px
--dots-offset-y=0px
--card-action-offset-y=0px
--actions-orientation=vertical-left
--actions-gap=8px
--actions-size=36px
--dots-gap=8px
--card-header-height=56px
--card-details-height=88px
--card-deadline-height=44px
--card-desc-height=62px
--card-blocks-gap=12px
--card-divider-margin-top=8px
--card-divider-margin-bottom=12px
--card-divider-height=1px
--card-divider-width=100%
--card-action-height=44px
--header-height=64px
--toolbar-height=48px
--input-height=36px
--carousel-margin-top=24px
--pagination-margin-top=24px
```

### `strict-modern`

```text
radius-base=8px radius-inner=6px shadow=.18 grid=48px
card=480x412 padding=24px
table-row-height=52px table-font-size=13px
arrow-offset=84px arrow-size=40px dot-size=8px
modal-width=960px pill-radius=6px backdrop-opacity=.55 backdrop-blur=4px
```

### `engineering-drawing`

```text
radius-base=0px radius-inner=0px shadow=0 grid=32px grid-opacity=.5 border=1px
table-row-height=48px table-font-size=13px pill-radius=4px backdrop-blur=0px
backdrop-opacity=.55 arrow-size=40px dot-size=8px
corner ticks on; sharp corners
```

### `compact`

```text
card=440x360px padding=16px workspace-padding=24px gap=20px
radius-base=4px radius-inner=4px shadow=.08
card-header=48px details=56px deadline=44px desc=52px blocks-gap=6px
divider-top=4px divider-bottom=4px divider-height=1px divider-width=100%
card-action-height=32px card-action-offset-y=0px
table-row-height=44px table-font-size=12px modal-width=800px pill-radius=4px
arrow-size=32px dot-size=6px
```

Buttons labels «Строгий модерн», «Инженерный чертёж», «Компактный». `applyPreset`, `setInputValue`, `applyInput`, `syncCornerTicks`, `persistState`, `window.recenterCarousel`.

---

## Persistence + reset + export/import + CSS

### `localStorage`

Key `pilot-tech-ui-editor-v1`.

```json
{
  "inputs": { "--css-var": "value" },
  "guides": false,
  "engineeringCorners": false
}
```

**63 registered `formInputs`.** `sliders` + `colors` + `selects`. `cssVarNames`. No duplicates. `applyActionsOrientation`. `syncCornerTicks`.

### Reset

### JSON

### CSS

### Conversions

```text
px             Npx
percent        N/100; output N%
percent-string N%; output N%
x              N; output Nx
raw            N; output N
```

### Reset details

```js
formInputs.forEach((input) => {
  input.value = input.dataset.default || input.defaultValue;
  root.style.removeProperty(input.dataset.var);
});
formInputs.forEach((input) => applyInput(input));
guides.checked = false;
root.classList.remove('show-ui-guides');
syncCornerTicks();
localStorage.removeItem('pilot-tech-ui-editor-v1');
window.recenterCarousel?.();
```

### JSON details

**Export.** `.ui-editor__export`, `.ui-editor__export-json`, `exportJson`, `collectState`, `copyToClipboard`.
**Import.** `.ui-editor__import`, `.ui-editor__import-json`, `.ui-editor__import-panel`, `.ui-editor__import-textarea`, `.ui-editor__import-apply`, `importJson`, `applyImportedState`, `normalizeImportedValue`.
**Shape.** `inputs`, `guides`, `engineeringCorners`. **All 63.** `Ctrl+Enter`, `Cmd+Enter`.
**Validation.** known keys only; clamp ranges; `px` / `%`; `#RRGGBB`; matching options; invalid JSON rejected; unknown keys ignored.

### CSS details

`.ui-editor__copy`, `copyCss`, `cssVarNames`, `getVar`, `copyToClipboard`. Copies `:root` vars + `body.tech[data-actions-orientation="..."]`.

---

## Verified renderer + interactions

### `render()`

- `render`, `renderPurchaseTable`, `setPilotView`.
- grid renders cloned `.purchase-card`, `.purchase-card__surface`, `.purchase-card__amount`, `.purchase-card__details`, `.purchase-card__equipment`, `.purchase-card__pill`, `.purchase-card__action`, `.purchase-card__side-panel`, `.purchase-card__rail-hit`, `.purchase-card__status`, `.purchase-card__deadline`.
- `fillCard`, `escapeHtml`.

### `renderPurchaseTable()`

Builds `.purchase-list`, `.purchase-list__row`, `.purchase-list__cell`.
Classes `.purchase-list__number`, `.purchase-list__date`, `.purchase-list__department`, `.purchase-list__department-text`, `.purchase-list__description`, `.purchase-list__description-text`, `.purchase-list__status`, `.purchase-list__amount`, `.purchase-list__amount-head`, `.purchase-list__deadline`, `.purchase-list__quick-action`, `.purchase-list__action`.
Row click `openModal`; `.purchase-list__quick-action` `openModal`. No `showToast`.

### `setPilotView`

```js
state.view = view === 'table' ? 'table' : 'grid';
```

`.pilot-view-btn`, `.is-active`, `aria-pressed`. `render()`.

### Grid restore

`listView`, `carousel`, `viewport`, `dots`, `prevButton`, `nextButton`, `track`, `dotsTrack`.
Hide `.carousel`, `.carousel-wrapper`, `.carousel__viewport`, `.carousel__dots`, `.carousel__dots-track`, `.carousel-arrow`, `.carousel__track`, `.carousel__item`.
Restore `.carousel-wrapper`, `.carousel`, `.carousel__viewport`, `.carousel__dots`, `.carousel__dots-track`, `.carousel-arrow`, `.carousel__track`, `.carousel__item`, `.purchase-list-view`.
`.pilot-fab`. `render()`. `goTo`, `syncDots`. `recenterCarousel`.

---

## Checks + known discrepancies

**Passed targeted checks.** Prettier; `npm run lint`; `npm test` 6/6; `git diff --check`. Rendered checks. Console errors 0.

**Unrelated repo checks.** Full `npm run check` currently blocked by `tests/pure-utils.test.js`; `audit:css` has existing findings. Not caused by pilot-tech.

**Accurate current discrepancy.**
