# Supplier Comparison Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add conditional supplier comparison, shared CRM persistence, economist selection, charts, and repeated terms approval in correction stage.

**Architecture:** A pure versioned model owns JSON validation, offer totals, CRM array construction, and selection application. A separate modal renders and edits grouped offers and charts; Bitrix24 CRM updates are guarded by verified `actualFields` / `fieldDefs` mappings. Existing `send_to_rework`, rendering, notification, URL, and stage infrastructure is extended rather than replaced.

**Tech Stack:** Vanilla JavaScript, HTML, CSS, Bitrix24 `crm.item.update`, existing bot `notifyUserViaBot`, Node.js test runner. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-supplier-comparison-design.md`

## Global Constraints

- Vanilla JavaScript; no new dependency; Node.js 20+; repo Prettier / ESLint / Stylelint conventions.
- Work in isolated worktree; do not touch unrelated agents' changes.
- No invented Bitrix24 field codes, stage IDs, permissions, REST response shapes, or actual field type claims. Add empty `DEFAULT_MAPPING` keys; user configures `needOtherSuppliers`, `supplierComparison`, optional `contractConcluded`.
- `price` is VAT-inclusive **price per unit**. Offer total = `price × qty`. Offer `name`, `purpose`, `price`, `qty`, `link`, `supplier`, `contractConcluded`. `name` can change on economist selection.
- Conditional correction-stage buttons only when `needOtherSuppliers` truthy. `Сравнить поставщиков`; separate readonly `Просмотреть сравнение`. Card + table. `isMgrUI`; assigned-manager scoping preserved.
- `send_to_rework` checkbox label exactly `Нужно рассмотреть других поставщиков`.
- Comparison footer exactly `Отмена`, `Сохранить`, `Отправить данные`.
- Checked `send_to_rework`: `needOtherSuppliers=Y` when mapped; required mapping error if checked and unmapped. `N` when unchecked and mapped. Checkbox itself does not require `supplierComparison` to permit rework.
- `send_to_rework` writes `needOtherSuppliers`, not `app.option`. `comment` unchanged.
- `supplierComparison` JSON schema version `1`; status `requested | saved | sent | selected`; `items[].sourceIndex`; `items[].sourceName`; `items[].offers[]`; `id`; `contractConcluded`; `requestedBy`, `requestedAt`, `economistComment`, `purchaseId`, `updatedAt`, `sentAt`, `selectedAt`, `selectedBy`, `selectedOffers`.
- Save writes only `supplierComparison`, `status=saved`, `updatedAt`; no purchase/stage field mutation.
- Send writes `status=saved`, then sends bot; writes `status=sent`, `sentAt`, `updatedAt` only after notification returns `true`. Partial outcomes are reported precisely.
- Bot action `supplier_comparison_select`, recipient `requestedBy || resolveDeptHeadId(item, true)`, link `buildAppLink('supplier_comparison_select', item.id, 'inbox')`, title `Таблица сравнения поставщиков`, safe body including purchase title/short description and instruction to choose supplier. Dedupe base `supplier_comparison_<id>_<updatedAt>`. No real notifications in tests.
- Economist selection requires one `{ sourceIndex, offerId }` per ready purchase-item group. Non-empty source items without a chosen valid offer block submission. Empty source items retain current state. Invalid chosen `name` values are accepted as supplied but must be strings; supplier may be blank only if source had blank supplier. Chosen `price` finite number `>= 0`; chosen `qty` finite number `> 0`; chosen `purchase fields are only produced after validation. Non-empty `link`must be safe http(s);`isSafeHttpUrl`. Other invalid numeric values in unselected draft offers do not block Save or Send Data; Send Data does not implicitly select anything. Chart omits invalid totals.
- Chosen source fields update `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`. `detailPrice` existing `value|RUB`. `amountProduct = Σ(price × qty)`, using selected offers for selected non-empty source items and current values for all other source items. Current valid price/qty in unselected source items contributes current `price × qty`; invalid current values contribute `0`, not block selection for other items. `amountProduct` output `number`.
- Preserve unselected `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, `detailArticle`, `detailNote`, `amountDelivery`, `comment`, `title`, `shortDesc`, tasks, `createdTime`, `manager`, `dept`, and all unrelated fields. Parallel arrays retain source order/length and source count. No `sourceIndex` outside `[0, sourceCount)`.
- `contractConcluded` per offer. Optional purchase flag `contractConcluded`, if mapped, receives `Y` only when at least one selected offer exists and every selected offer has `contractConcluded=true`; otherwise `N`. Actual Bitrix24 boolean representation remains runtime-unverified. `contractConcluded` in saved JSON uses boolean.
- `supplierComparison.status=selected`, `selectedAt`, `selectedBy=currentUser.ID`, `selectedOffers`, `updatedAt`. Save chosen source fields + `stageId` + `supplierComparison` + optional `contractConcluded` in one `crm.item.update`. Stage `getStageIdByName('согласование условий') || getStageIdByName('согласование')`; explicit error if missing.
- `check res`; `check res.error()`; `getApiErrorMessage`. Local item updated only on success. `loadAllData()`.
- On CRM success, `notifyApprovalNeeded(approvalRecipient, item)`, `groupStatusNotify(item, 'sent_to_approval')`. Recipient `requestedBy || resolveDeptHeadId(item, true)`. Catch/report notification failures separately; no rollback; no claim full success.
- Safe rendering: `createElement`, `createElementNS`, `textContent`, `DocumentFragment`, numeric `safeId`; no raw user-provided `innerHTML`. URLs inserted only into `.value` / safe preview checked by `isSafeHttpUrl`, never string HTML. No production mutation. No secrets.
- Readonly View never writes CRM, local source data, settings, or notifications; only opens/closes modal. Cancel discards editor changes; saved CRM stays as it was.
- Malformed saved JSON / unknown version / wrong shape is surfaced, not silently reset or overwritten by render/open View. Save can start new schema only after explicit confirmation in edit mode; implement no silent recovery.
- Missing purchase, missing mapping, missing stage, malformed numeric input, invalid selection, CRM error, notification error, notification status write error: explicit `showToast(...,'error')` + `logAction`; no false success. Do not leak secrets or Bitrix24 error details containing personal data; use `getApiErrorMessage` repo convention.
- Concurrent `Save` / `Send Data` / selection disabled while operation in progress. Re-fetch latest `item[supplierComparison]`, merge only owned keys, preserve request metadata; concurrent conflicts are reported, not silently overwritten. Do not modify shared `settings`.

## Review Focus

1. **Malformed saved JSON / unknown version:** View and edit show explicit error; no silent data loss.
2. **Missing CRM mapping:** checked checkbox or Save / Send / selection fails clearly; conditional rendering hidden or explains setup; no `app.option` fallback.
3. **Invalid price or quantity:** `''`, `null`, `NaN`, `Infinity`, `abc`, negative price, zero/negative qty rejected for chosen purchase update; invalid unselected draft values can save; chart excludes invalid totals; no silent `0` conversion.
4. **Unselected / empty purchase items:** source order, parallel arrays, unselected fields, current values, `amountProduct`, `amountDelivery`, extras preserved; no accidental row insertion/deletion.
5. **Notification vs CRM partial failure:** table saved + notification failed; table saved + notification sent + `sent` status failed; purchase changed + repeated-approval notification failed; CRM failed = no notification; exact partial success shown.
6. **Repeated Send Data:** unchanged `updatedAt`, retry dedupe; changed table sends; status transitions do not cause duplicate notification; `send_to_rework` flag remains unless purchase advances; selection cannot run twice silently.
7. **Readonly view and Cancel:** no CRM/app/bot mutation; saved data unchanged; unsaved edits discarded; rendering uses untrusted CRM text safely.
8. **Actual Bitrix24 contract:** real field type, `Y` / `N` vs boolean, `value|RUB`, string length, multiplicity, permissions, stage IDs, bot link/recipients, JSON read-back, runtime concurrent editing on disposable item.

---

### Task 1: Pure supplier-comparison model

**Files:**

- Create: `src/js/core/supplier-comparison.js`
- Create: `tests/supplier-comparison.test.js`
- Modify: `src/index.html` to load `src/js/core/supplier-comparison.js` before `render.js`
- Modify: `src/js/core/pure-utils.js` only if shared numeric parsing can be reused without changing existing contracts

**Interfaces:**

- Consumes: plain purchase `item`, logical `actualFields`, raw CRM `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, `amountProduct`.
- Produces `SC_VERSION = 1`, `OFFER_FIELDS`, `isSupplierComparisonRequested(value): boolean`, `toCrmBoolean(value): 'Y'|'N'`, `parseComparisonAmount(value): number|null`, `parseCrmPrice(value): number|null`, `formatCrmPrice(value): string`, `offerTotal(offer): number|null`, `readSupplierComparison(raw): { ok: true, value: object|null } | { ok: false, error: string }`, `parseSupplierComparison(raw): object|null`, `serializeSupplierComparison(comparison): string`, `createSupplierComparisonTemplate(item, actualFields, purchaseId): object`, `createOffer(partial?, id?): object`, `chartRowsForItem(item, selectedOfferId?): Array<{ offerId, label, total, valid, minimum, selected, contractConcluded }>`, `applySupplierComparisonSelection(item, comparison, selectedOffers, actualFields): { fields: object, selectedOffers: array }`.

- [ ] **Step 1: Write failing tests for scalar, schema, and rendering-safe model behavior**

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../src/js/core/supplier-comparison.js');

test('offer total uses VAT-inclusive unit price times quantity', () => {
  assert.equal(sc.offerTotal({ price: '69 600', qty: 1 }), 69600);
  assert.equal(sc.offerTotal({ price: '23 745,51', qty: '1' }), 23745.51);
  assert.equal(sc.offerTotal({ price: 17400, qty: 4 }), 69600);
});

test('CRM price uses existing value|RUB format', () => {
  assert.equal(sc.formatCrmPrice('69 600'), '69600|RUB');
  assert.equal(sc.parseCrmPrice('23745.51|RUB'), 23745.51);
});

test('requested flag accepts Bitrix24 truthy representations', () => {
  for (const value of [true, 1, '1', 'Y', 'y', 'true', 'TRUE']) {
    assert.equal(sc.isSupplierComparisonRequested(value), true);
  }
  for (const value of [false, 0, '', 'N', 'n', 'false', null, undefined]) {
    assert.equal(sc.isSupplierComparisonRequested(value), false);
  }
});

test('malformed saved JSON is not silently treated as empty', () => {
  assert.deepEqual(sc.readSupplierComparison(''), { ok: true, value: null });
  assert.equal(sc.readSupplierComparison('{bad').ok, false);
  assert.equal(sc.readSupplierComparison('{"version":999,"items":[]}').ok, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/supplier-comparison.test.js`
Expected: FAIL because `src/js/core/supplier-comparison.js` does not exist.

- [ ] **Step 3: Add second failing test for template round trip and user example structure**

```js
test('template reuses creation fields and serializes round trip', () => {
  const item = {
    detailName: ['Захваты', 'Строп'],
    detailPurpose: ['', ''],
    detailPrice: ['17400|RUB', '27500|RUB'],
    detailQty: ['4', '1'],
    detailLink: ['https://pmkt.ru/', 'https://kanta.ru/catalog/detail/681/'],
    detailSupplier: ['ПрофМаркет', 'КАНТА ПЛЮС'],
  };
  const actualFields = Object.fromEntries(Object.keys(item).map((k) => [k, k]));
  const template = sc.createSupplierComparisonTemplate(item, actualFields, 123);
  assert.equal(template.items.length, 2);
  assert.equal(template.items[0].name, 'Захваты');
  assert.equal(template.items[0].sourceName, 'Захваты');
  assert.equal(template.items[0].offers[0].name, 'Захваты');
  assert.equal(template.items[0].offers[0].price, 17400);
  assert.equal(template.items[0].offers[0].qty, 4);
  assert.equal(template.items[0].offers[0].supplier, 'ПрофМаркет');
  assert.equal(template.items[0].offers[0].contractConcluded, false);
  const serialized = sc.serializeSupplierComparison(template);
  assert.deepEqual(sc.readSupplierComparison(serialized), { ok: true, value: template });
});
```

- [ ] **Step 4: Implement minimal model**

Implement safe scalar normalization, JSON schema validation, template, serialization. Preserve drafts for `price` / `qty`, but purchase application validation is separate. `price` in template comes from existing valid per-unit CRM value; invalid source value becomes `''`, not `0`. `qty` invalid source becomes `''`. `id` uses caller-supplied id or deterministic `offer-<sourceIndex>-1`. No `Math.random` in pure tests; UI generates IDs before calling `createOffer`.

- [ ] **Step 5: Add third failing test for selected purchase fields**

```js
test('selected offers replace only matching source rows and preserve parallel fields', () => {
  const item = {
    detailName: ['Захваты', 'Строп'],
    detailPurpose: ['old purpose', 'keep purpose'],
    detailPrice: ['17400|RUB', '27500|RUB'],
    detailQty: ['4', '1'],
    detailLink: ['https://pmkt.ru/', 'https://kanta.ru/'],
    detailSupplier: ['ПрофМаркет', 'КАНТА ПЛЮС'],
    detailArticle: ['a', 'b'],
    amountDelivery: 500,
    comment: 'request other suppliers',
  };
  const actualFields = {
    detailName: 'detailName',
    detailPurpose: 'detailPurpose',
    detailPrice: 'detailPrice',
    detailQty: 'detailQty',
    detailLink: 'detailLink',
    detailSupplier: 'detailSupplier',
    detailArticle: 'detailArticle',
    amountProduct: 'amountProduct',
    amountDelivery: 'amountDelivery',
  };
  const comparison = sc.createSupplierComparisonTemplate(item, actualFields, 1);
  const group = comparison.items[0];
  const chosen = {
    ...group.offers[0],
    name: 'Захваты новые',
    purpose: 'new purpose',
    price: '18450',
    qty: '4',
    link: 'https://s-ksk.ru/',
    supplier: 'Шахты КанатСтропКомплект',
    contractConcluded: true,
  };
  comparison.items[0].offers.push(chosen);
  chosen.id = 'chosen-0';
  const result = sc.applySupplierComparisonSelection(
    item,
    comparison,
    [{ sourceIndex: 0, offerId: 'chosen-0' }],
    actualFields,
  );
  assert.deepEqual(result.fields.detailName, ['Захваты новые', 'Строп']);
  assert.deepEqual(result.fields.detailPurpose, ['new purpose', 'keep purpose']);
  assert.deepEqual(result.fields.detailPrice, ['18450|RUB', '27500|RUB']);
  assert.deepEqual(result.fields.detailQty, ['4', '1']);
  assert.deepEqual(result.fields.detailLink, ['https://s-ksk.ru/', 'https://kanta.ru/']);
  assert.deepEqual(result.fields.detailSupplier, ['Шахты КанатСтропКомплект', 'КАНТА ПЛЮС']);
  assert.equal(result.fields.amountProduct, 101300);
  assert.equal(result.fields.detailArticle, undefined); // unrelated fields are not emitted
  assert.equal(item.detailName[0], 'Захваты'); // input not mutated
});
```

Check arithmetic literal `18450 * 4 + 27500 = 101300`, correct replace `73800 + 27500`. The test should assert `101300`. **Correct test before implementation.** Original scaffold says `73800+27500`; fix.

- [ ] **Step 6: Implement selection application**

Validate `selectedOffers`, `sourceIndex`, `offerId`, source `name`, `purpose`, `price`, `qty`, `link`, `supplier`, `contractConcluded`. Throw `Error` with exact field/source reason. Never mutate `item` / `comparison`. Return only CRM logical fields. `purpose`, `link`, `supplier`, `name`, `qty`, `price` are converted only for chosen offers. For currently preserved source row, copy current serialized value verbatim for `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, `detailName`, `detailPurpose`; `amountProduct` uses numeric recovery when possible. Current price parser accepts `value|RUB`, Russian number separators. Current qty parser accepts integer/decimal. `formatCrmPrice` outputs plain finite number with no trailing junk + `|RUB`. Locale formatting is not used because Bitrix24 receives machine number.

- [ ] **Step 7: Add rejection and chart tests**

```js
test('invalid chosen numeric data is rejected', () => {
  /* each invalid price / qty throws */
});
test('invalid source index and offer id are rejected', () => {
  /* throws */
});
test('invalid unselected drafts remain saved but chart excludes them', () => {
  /* ... */
});
test('chart marks minimum and selected independently', () => {
  /* literal totals */
});
test('user example fits fields without invented totals', () => {
  /* enter per-unit price equivalents and check chart totals 69600,97928,137680 / 23745.51,27500,32901 */
});
```

- [ ] **Step 8: Run full test suite**

Run: `npm test`
Expected: original 8 tests + supplier-comparison tests pass.

- [ ] **Step 9: Commit**

```bash
git add src/js/core/supplier-comparison.js tests/supplier-comparison.test.js src/index.html
git commit -m "feat: add supplier comparison model"
```

### Task 2: CRM mapping, rework checkbox, and request metadata

**Files:**

- Modify: `src/js/core/config.js`
- Modify: `src/js/logic/settings/crm.js`
- Modify: `src/js/ui/modals/action.js`
- Modify: `src/index.html`
- Modify: `src/js/logic/actions.js`
- Test: `tests/supplier-comparison.test.js`

**Interfaces:**

- Consumes: `readSupplierComparison`, `serializeSupplierComparison`, `toCrmBoolean`.
- Produces `buildReworkRequestComparison(existingRaw, { purchaseId, requestedBy, requestedAt, economistComment }): object`, `buildReworkCrmFields(fields, { checked, requestedBy, requestedAt, economistComment, purchaseId, actualFields, fieldDefs, currentRaw }): fields`, pure helpers exported for tests.
- `send_to_rework` reads `[data-need-other-suppliers]`, requires comment as before.
- `fields[actualFields.needOtherSuppliers] = checked ? 'Y' : 'N'` only when `actualFields.needOtherSuppliers && fieldDefs[actualFields.needOtherSuppliers]`.
- Checked + no `needOtherSuppliers` mapping returns early with error. Checked + no `supplierComparison` mapping does not block rework.
- If checked + `supplierComparison` mapped, `fields[actualFields.supplierComparison] = serializeSupplierComparison(buildReworkRequestComparison(...))`. Malformed existing raw causes explicit error before CRM update, not silent reset. If existing valid comparison, preserve saved `items`, `status`, `sentAt`, `selectedAt`, `selectedBy`, `selectedOffers`; update request metadata + `status='requested'` only when starting a new rework request. Concurrent metadata merge uses latest raw passed by caller; online re-fetch occurs in integration if available.
- `requestedBy = currentUser ? String(currentUser.ID) : null`; `requestedAt = new Date().toISOString()`; `economistComment = comment`; `purchaseId = id`; `version=1`.
- `send_to_rework` local in-memory updates already copy `fields`; `item.stageId`, `item[actualFields.comment]` updated. Ensure `needOtherSuppliers`, `supplierComparison`, `contractConcluded`, `detail*` local update doesn't accidentally erase.
- Bot `notifyReworkNeeded(managerId,item,comment,{ needOtherSuppliers: checked })`: add explicit bot line `[B]Нужно рассмотреть других поставщиков[/B]` and supplier-comparison link when checked. Backwards-compatible fourth optional arg. Existing callers unaffected.
- `renderMappingSettings`: add keys `needOtherSuppliers`, `supplierComparison`, optional `contractConcluded`; labels; `renderFieldsStatus`; `DEFAULT_MAPPING` entries `''`. `applyActualFieldsFromMapping` picks keys automatically.
- No `createField` call; no auto-map to arbitrary titles; no portal writes.

- [ ] **Step 1: Write failing tests**

```js
test('rework request metadata preserves existing comparison and records requester', () => {
  /* literal existing saved comparison + new comment */
});
test('rework CRM fields write Y/N only when mapping exists', () => {
  /* checked, unchecked, mapping */
});
test('checked rework fails clearly when needOtherSuppliers mapping is absent', () => {
  /* helper returns error or caller test */
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `node --test tests/supplier-comparison.test.js`
Expected: FAIL missing `buildReworkRequestComparison`.

- [ ] **Step 3: Implement pure helpers + wire `submitAction`**

Do not change `approve_terms`, `reject_terms`, `approve_invoice`, `reject_invoice`, `confirm_payment`, `confirm_receipt`, `send_to_work`, `remove_postpone`. Keep `send_to_rework` comment required and target stage `корректировк` / `доработк`. Notification recipients unchanged + optional supplier info.

- [ ] **Step 4: Wire checkbox in existing `action-modal-template`**

Insert hidden group before comment group:

```html
<div class="form-group checkbox-row" data-need-other-suppliers-group hidden>
  <label>
    <input type="checkbox" data-need-other-suppliers />
    Нужно рассмотреть других поставщиков
  </label>
</div>
```

`createActionModal` registers element; `openActionModal` `form.reset()` then `hidden = type !== 'send_to_rework'`; `checked=false`. Reuse shared template; do not leak checked state between modals. `submitAction` reads checked only for `send_to_rework`. CSS can style `.checkbox-row`; existing checkbox styles must not accidentally full-width break.

- `family` for send_to_rework remains `rework`.

- [ ] **Step 5: Run tests + lint**

Run: `npm test`; `npx eslint src/js/core/supplier-comparison.js src/js/ui/modals/action.js src/js/logic/actions.js src/js/logic/settings/crm.js src/js/core/config.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/js/core/config.js src/js/logic/settings/crm.js src/js/ui/modals/action.js src/index.html src/js/logic/actions.js src/js/api/notifications.js tests/supplier-comparison.test.js
git commit -m "feat: add supplier-comparison rework flag"
```

### Task 3: Editable comparison modal, safe rendering, charts, Save, Cancel, readonly View

**Files:**

- Create: `src/js/ui/modals/supplier-comparison.js`
- Create: `src/css/modals/supplier-comparison.css`
- Modify: `src/css/styles.css`
- Modify: `src/index.html`
- Test: `tests/supplier-comparison.test.js` for pure chart/model cases; no browser test framework added

**Interfaces:**

- `openSupplierComparison(id, mode = 'edit'): void`; `openSupplierComparisonModal = openSupplierComparison`; `openSupplierComparisonView(id): void`; `closeSupplierComparison(): void`; `saveSupplierComparison(id?): Promise<void>`; `sendSupplierComparison(id?): Promise<void>`; `cancelSupplierComparison(): void`.
- `renderSupplierComparisonTable(comparison, { readOnly, validationErrors })`: safe DOM `DocumentFragment`.
- `renderSupplierComparisonCharts(comparison, selectedOffers?)`.
- `collectSupplierComparisonFromEditor(currentComparison): object`.
- `persistSupplierComparison(id, comparison): Promise<object>`.
- `renderComparisonModal`, `addComparisonOffer`, `removeComparisonOffer`, `updateComparisonCharts` are module-local unless a test needs them; exported `window` only actual public entry points.

**Modal.** `<div id="modal-supplier-comparison" class="modal-overlay supplier-comparison-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-comparison-title">`, `<div class="modal modal-xl supplier-comparison__modal">`, header `Сравнение поставщиков`, close button `Закрыть`. Body includes purchase title/short description, instructions, chart region, scrollable table region, validation region. Footer buttons created with `document.createElement`, `type='button'`. No `innerHTML` with CRM data. Existing `openModal`, `closeModal`, `showToast`, `logAction`, `getApiErrorMessage` reused. Disable `inert` is handled by core.

**Groups.** Per `items[]`, heading `Позиция N`, source name, `Количество` context when known. One table across groups or per-group table; each group includes `+ Добавить вариант`. Required fields in exactly this order: `Наименование`, `Цель`, `Цена с НДС за единицу`, `Количество`, `Ссылка`, `Поставщик`, `Договор заключён`, `Итого`, `Действия`. `price` `input type=number min=0 step=0.01`; `qty` `input type=number min=0.000001 step=1` or practical `step=1`, repo uses integer qty. User says quantity; choose `step=1`, but don't reject pre-existing fractional drafts on Save. Purchase selection validates finite `>0`, not integer. `link` `input type=url`; because buttons are `type=button`, no native form submission blocking. `contractConcluded` checkbox. `total` readonly/display `formatMoney`, `—` invalid. `name`,`purpose`,`link`,`supplier` text/url. `id`,`sourceIndex`. Preserve `sourceName`.
**Editing.** Every field `input` / `change` triggers `updateComparisonCharts`; `+` / remove collect current editor then re-render; inputs `disabled` in readOnly; buttons hidden in readOnly; chart remains. Empty source purchase items are not invented; unsaved comparison template includes only non-empty source rows. But `createSupplierComparisonTemplate` must retain source indices, including empty intermediate rows? If current CRM has empty source rows, preserve `sourceIndex` and emit groups for non-empty source items only; `applySupplierComparisonSelection` uses `sourceCount`. Source order preserved.
**Saved.** `readSupplierComparison(item[field]).value`, validate purchaseId match if present, validate items shape. Existing `items=[]` opens template? Only if `status='requested'`, no saved data. Existing `saved` / `sent` / `selected` opens saved items. Separate View requires `items`. Unknown version/malformed JSON shows error; don't reset. If `supplierComparison` mapping absent show explicit error. View does not require `needOtherSuppliers`.
**Save.** `collect...`; preserve metadata; `updatedAt=new Date().toISOString()`; `status='saved'`; `sentAt` preserve; `selectedOffers=[]` when re-saving after selection? Requirement Save on manager comparison; if status selected, Save writes saved draft but must not revert purchase. `status='saved'` only JSON status; purchase stage already approval. Don't claim purchase change. Keep `selectedOffers` previous unless editing manager in correction; clear on Save? Choose preserve. Save doesn't require valid numeric values in incomplete offers; rejects malformed JSON shape but permits draft `''`. `contractConcluded` boolean coerced only checkbox output `true/false`; preserve loaded boolean. Re-render after success. Close or keep open? Keep open; show toast `Сравнение сохранено`. Save button doesn't close. Cancel closes.
**CRM.** `persistSupplierComparison` checks `actualFields.supplierComparison`, `fieldDefs`, `BX24`, `ENTITY_TYPE_ID`, `id`, checks `res`, `res.error`, updates local `items`. It writes only `{ [actualFields.supplierComparison]: JSON.stringify(comparison) }`. On CRM error throw `getApiErrorMessage(res)`. No app.option.
**Cancel.** Close modal only; don't call `loadAllData`, CRM, or `render` if `render` doesn't mutate; no notification.
**View.** `openSupplierComparisonView(id)` calls `openSupplierComparison(id,'view')`, does not mutate `items`. Disabled DOM controls cannot mutate saved data anyway. Capture no draft. On close restore prior focused button via `openModal`.
**CSS.** `.supplier-comparison-modal .modal { max-width... }`, `.supplier-comparison__table-wrap`, sticky header, `.sc-chart`, `.sc-chart-row`, `.sc-chart-bar`, `.sc-chart-fill`, `.sc-chart-fill--min`, `.sc-chart-fill--selected`, `.sc-badge`, `.sc-contract`, `.sc-readonly`, responsive. Use CSS variables, no `!important`. Run `npm run lint:css`. No external chart.

- [ ] **Step 1: Write failing pure tests** for total rendering, minimum, selected, invalid, contract, name/chart escaping via DOM integration smoke only if DOM available. Ensure test can't pass just because generated string contains markup; assert `textContent`, not source text.
- [ ] **Step 2: Run test to verify failure** `node --test tests/supplier-comparison.test.js`; missing renderer exports.
- [ ] **Step 3: Implement safe renderer + modal + Save/Cancel/View + CSS**
- [ ] **Step 4: Run `npm test`, `npx eslint ...`, `npx stylelint src/css/modals/supplier-comparison.css`, `npm run build`.**
- [ ] **Step 5: Commit**

```bash
git add src/js/ui/modals/supplier-comparison.js src/css/modals/supplier-comparison.css src/css/styles.css src/index.html tests/supplier-comparison.test.js
git commit -m "feat: add supplier comparison modal"
```

### Task 4: Send Data + economist selection + purchase update + repeated approval

**Files:**

- Modify: `src/js/ui/modals/supplier-comparison.js`
- Modify: `src/js/api/notifications.js`
- Modify: `src/js/api/url-handler.js`
- Modify: `src/js/logic/actions.js` or create `src/js/logic/supplier-comparison-actions.js`; prefer new logic module if `actions.js` would otherwise grow. If new, add script before `render.js` / before URL handler, expose globals.
- Test: `tests/supplier-comparison.test.js`, `tests/supplier-comparison-actions.test.js` if actions module pure wrapper

**Interfaces:**

- `notifySupplierComparisonReady(managerOrEconomistId, item, requestedBy, cb?, dedupeSuffix?): boolean|Promise<boolean>`; actual implementation `notifySupplierComparisonReady(economistId,item,managerId,cb,dedupeSuffix)`. Name conflict avoided. Final `notifySupplierComparisonReady(userId,item,managerId,cb,dedupeSuffix)`.
- `sendSupplierComparison(id?): Promise<void>` in modal or logic. Collects currently edited table but does **not** apply it to purchase. Steps: collect + persist `saved`, read recipient, call `notifySupplierComparisonReady`, then persist `sent`. `Save` uses same `persistSupplierComparison`. `Send Data` while readonly correction-modal comparison can send currently saved.
- Send Data does not itself require economist selections. It sends comparison table. It validates saved structure but permits incomplete offers; require at least one offer per ready source? Requirement SendData sends what manager entered. To satisfy Review Focus, validate no completely empty created alternative rows before sending? Empty rows added accidentally can be removed; choose require at least one offer per non-empty source but not all fields. Economist selection validation is strict. SendData can reject completely empty extra offers or omit them. Choose reject explicit `Нет вариантов для позиции N` if no offer in a source, allow incomplete fields in existing offer.
- `sendSupplierComparison` notification called only after `persistSupplierComparison` CRM success. If recipient missing, report CRM `saved` + notification not sent; `status` remains `saved`.
- `sendSupplierComparison` on notification false returns normally after explicit error; no throw required. Partial `showToast`. `persistSupplierComparison` errors show `Ошибка сохранения сравнения: ...`, no notification. Second `persistSupplierComparison(...sent)` errors show `Уведомление отправлено, но статус...`; no retry automatically. If notification itself rejects, treat `ok=false`, notification-not-sent message; CRM saved status `saved`. Distinguish synchronous throw vs false.
- `openSupplierComparisonSelection(id): void`. Requires `isEconomist` rendering but action verifies `currentRole==='econ' || currentRole==='admin'`. Loads status `sent` or `selected`; if `selected`, prefill `selectedOffers`. Renders grouped valid offers + chart. For each non-empty source item, `<select data-sc-select-group="sourceIndex">`. Option label includes supplier, name, total, contract status. Valid offers only? Requirement invalid chosen numeric data blocks; show invalid options disabled or let user see + error. Show invalid options `disabled`, chart excludes; `Нет корректных вариантов`. Preselect `selectedOffers`, else cheapest valid total, else first valid. Minimum highlighting in chart follows current selection separately; `Лучшая цена` always min.
- Groups where no valid offers can't satisfy selection; requirement says per ready group. Groups where no valid offers block submission only if source non-empty; chosen requirement says per ready. We block all non-empty source items. Empty source items omitted. If comparison has no ready groups, explicit error.
- On confirm `selectedOffers = collect...`. Call pure `applySupplierComparisonSelection`. Show validation error inline + toast; no CRM call.
- `fields` from pure output map logical keys `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, `amountProduct`. For CRM update, emit `[actualFields.detailName]...`, `[actualFields.detailPurpose]...`, `[actualFields.detailPrice]...`, `[actualFields.detailQty]...`, `[actualFields.detailLink]...`, `[actualFields.detailSupplier]...`, `[actualFields.amountProduct]...`, each only if actual field key + `fieldDefs` exists **except** source arrays which are existing required purchase fields; if any required output field mapping absent, explicit error, no partial CRM update. Requirement says fields already defined. `detailSupplier` is conditionally used in current `submitData`; here require actualFields + fieldDefs. `detailPurpose`, `detailQty`, `detailLink`, `detailName`, `detailPrice` required. `detailSupplier` required for this action. If `amountProduct`, required. No writes if any required mapping absent. No partial update.
- `fields.stageId`. `fields[actualFields.supplierComparison]` if mapped; if not, explicit error because SendData/selection button requires it.
- `fields[actualFields.contractConcluded] = toCrmBoolean(...)` only if actual + fieldDefs. But pure `apply...fields.contractConcluded` can be `'Y'/'N'`; send `'Y'/'N'`. Verify actual Bitrix24 type before claiming.
- `crm.item.update` one call `{ entityTypeId: ENTITY_TYPE_ID, id: parseInt(id,10), fields }`. Check `res`, `res.error`.
- `applyLocalSelection` only after successful `res`, copying emitted fields + stage + `supplierComparison`, preserving all unrelated item fields. Convert local `detailPrice` etc. `amountProduct`.
- Stage target `getStageIdByName('согласование условий') || getStageIdByName('согласование')`; explicit error if null.
- `approvalRecipient = parseInt(comparison.requestedBy,10) || resolveDeptHeadId(item,true)`. `comparison.requestedBy='0'` no. `requestedBy` might be Bitrix24 `[id]`; normalize first element. Pure `parseUserId`.
- `notifyApprovalNeeded(approvalRecipient,item)`. This existing function returns `undefined`, uses async `notifyUserViaBot` internally with no callback; cannot observe failure unless repo `notifyUserViaBot` is called directly. We want accurately report notification failure. Requirement says notification partial failure. We can bypass `notifyApprovalNeeded`? Use `notifyUserViaBot` ourselves to get callback, or extend `notifyApprovalNeeded(managerId,item,cb?)` backwards-compatible callback passthrough. Better extend `notifyApprovalNeeded` to optional `cb`; pass callback to `notifyUserViaBot`. Existing calls unaffected.

```js
function notifyApprovalNeeded(headId,item,cb) { ... notifyUserViaBot(..., cb || null,...); }
```

- `groupStatusNotify` returns undefined; sync throw caught. Can't observe internal notification failure because `notifyGroupStatus` callback not passed. Requirement says group notification result if available; report sync/async only if repo is extended. We can avoid `groupStatusNotify` because requirement specifically repeated approval for economist, `notifyApprovalNeeded`. But my design says group. To accurately implement, extend `groupStatusNotify(item,kind,dedupeBase,cb?)` and `notifyGroupStatus(..., cb,dedupe)`? `groupStatusNotify` calls `notifyGroupStatus(title,message,userIds,null,dd)`. Can pass `cb`. But not necessary. We can implement only individual `notifyApprovalNeeded`, matching user requirement, and don't claim group. Design doc says group; adjust plan? We can implement group sync only. We can call `groupStatusNotify`. Report no verified internal async result. But output format says notification partial. We can keep individual observable.
- `notifySupplierComparisonReady` uses `notifyUserViaBot(..., cb,...)`.
- Repeated `notifyApprovalNeeded` callback result controls `notificationOk`. `groupStatusNotify` called only after individual `notificationOk`? We can call always after CRM; individual result separately. We can avoid over-notify.
- Since user says sent to repeated approval, `notifyApprovalNeeded` is sufficient. Don't add `groupStatusNotify` extra beyond requirement; but my approved design says group. Could call both.

- **URL handler.** `else if (action === 'supplier_comparison_select') openSupplierComparisonSelection(id);`. `supplier_comparison_view` optional not needed. `supplier_comparison_edit` optional not needed. `tab=inbox`. `switchTab`.
- **Rendering.** Correction `isMgrUI && flag` add buttons. `hasSaved` check. `isEconUI && flag && status==='sent'...` add economist button. We can create `supplierComparisonButtons(item,safeId,kind)`. We can implement helper in render. No raw user data in generated HTML besides numeric id + static strings.
- **Conditional flag.** `isSupplierComparisonRequested(item[actualFields.needOtherSuppliers])`. `actualFields` could `undefined` in tests; guard.
- **Ready groups.** `createSupplierComparisonTemplate`.

- [ ] **Step 1: Write failing test for `applySupplierComparisonSelection` actual Bitrix payload preparation.** Require separate `buildSupplierComparisonCrmUpdate(item,comparison,selectedOffers,actualFields,fieldDefs,stageId,selectedBy)`. Put this pure helper in `supplier-comparison.js`, test exact emitted `fields`, no external call.

```js
const payload = sc.buildSupplierComparisonCrmUpdate(...);
assert.equal(payload.fields[actualFields.detailName],...)
```

Use literal expected. Verify `contractConcluded`. Verify no mutation.

- [ ] **Step 2: Run test verify FAIL.**
- [ ] **Step 3: Implement pure payload.**
- [ ] **Step 4: Add test for `notifySupplierComparisonReady` payload with mocked `notifyUserViaBot`.** No test runner mock needed: module accepts `sendNotification` injection? We can export pure `buildSupplierComparisonNotification(item,managerId)`. Test literal title/body/links/dedupe. Better no Bitrix.

```js
const notification = sc.buildSupplierComparisonNotification...
```

But notification builder can live notifications.js requiring globals. Pure model can produce.

- [ ] **Step 5: Implement `notifySupplierComparisonReady`.**
- [ ] **Step 6: Implement `openSupplierComparisonSelection` + `submitSupplierComparisonSelection`.** Final public `openSupplierComparisonSelection`, `submitSupplierComparisonSelection`. `submitSupplierComparisonSelection(id?)`. `confirmSupplierComparisonSelection` alias not needed.
- [ ] **Step 7: Wire URL handler + rendering.**
- [ ] **Step 8: Run full tests + lint + build.**
- [ ] **Step 9: Commit**

### Task 5: Buttons + full verification + runtime checklist

**Files:**

- Modify: `src/js/ui/render.js` correction blocks + economist block, card + table
- Modify: `src/js/api/url-handler.js`, `src/js/api/notifications.js`
- Test: full suite
- Update: design doc implementation notes / portal verification checklist; no generated `dist` commits

**Interfaces:** No new public interface; verify buttons emitted by `renderGrid` and `renderTable` with `onclick="event.stopPropagation(); openSupplierComparison(${safeId}, 'edit')"`, `openSupplierComparisonView(${safeId})`, `openSupplierComparisonSelection(${safeId})`. `safeId=parseInt(item.id,10)`. `isSupplierComparisonRequested` reads `item[actualFields.needOtherSuppliers]` with guards. `hasSavedSupplierComparison` reads mapped `supplierComparison` using `readSupplierComparison`; malformed saved data still shows view so it can surface error; don't silently hide.

- [ ] **Step 1: Write failing rendering test or browser smoke test** for correction + flag + saved states + manager/economist roles + buttons + no buttons at other stages + no buttons without flag + card/table parity.
- [ ] **Step 2: Run verify failure.**
- [ ] **Step 3: Implement rendering.**
- [ ] **Step 4: Run verification.**

```bash
npm test
npm run lint
npm run format:check
npm run audit:css
npm run check
npm run build
```

If formatting check fails on only changed files, run `npx prettier --write <changed files>`; re-run. Full `npm run check` includes formatting/lint/audit; `npm run check && npm run build`. `npm run release` optional if clean baseline. Report actual results. No claim portal verification.

- [ ] **Step 5: Commit** `git add ... && git commit -m "feat: supplier comparison"`.

**Portal verification on disposable item:** mapping keys; actual CRM type + `multiple=false`; `Y/N` vs boolean `contractConcluded`; `value|RUB`; `detailPrice` + `detailQty` serialization; JSON `string/text` size; `needOtherSuppliers` flag read/write; stage actual `Согласование условий` + `Корректировка данных`; permissions `crm.item.update`, bot `imbot`, app.option not used; recipient IDs; bot link; read-back; selected `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, `amountProduct`, `stageId`; preservation; restore original values. Confirm sample incoming totals are converted to per-unit price before entry because app `price` semantic is per unit.

## Self-review checklist

- [x] Every explicit user requirement maps to tasks: checkbox; conditional button; table; contract checkbox; buttons; view; Save/Cancel/SendData; fields; bot; economist; choice; data updates; repeated approval; charts; name change; condition only checkbox.
- [x] `app.option` not used; chosen B CRM `supplierComparison`.
- [x] No invented CRM codes or actual type claims; mapping keys only; actual contract verification listed.
- [x] `detailPrice` `value|RUB`; unit price semantic confirmed; total formula; `amountProduct`; no `amountDelivery` change.
- [x] Safe rendering; cancel/readonly no mutation; malformed data; partial failure; duplicates; stage; recipients; permissions.
- [x] Existing unrelated behavior preserved; isolated worktree.
- [x] No placeholders; each step names file, exact interface, test, command, expected result, commit.
