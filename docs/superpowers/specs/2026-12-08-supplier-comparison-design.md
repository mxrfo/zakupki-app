# Supplier comparison design

**Status:** Approved in conversation on 2026-12-08.

## Intent

Add a supplier-comparison workflow to purchases in the correction stage. An economist can require consideration of other suppliers when returning a purchase for rework. The assigned manager can prepare a shared per-position comparison; the economist can inspect it and choose one offer per purchase item. Only that selection changes purchase data, then the purchase returns to terms approval.

## Goals

- Add checkbox `Нужно рассмотреть других поставщиков` to `send_to_rework`.
- Persist `needOtherSuppliers` in an existing purchase CRM field mapped as `needOtherSuppliers`; do not use `app.option`.
- Show manager buttons `Сравнить поставщиков` and `Просмотреть сравнение` in correction stage when `needOtherSuppliers` is truthy. The view button requires saved data. Card and table rendering are both covered.
- Store versioned JSON in existing purchase CRM field mapped as `supplierComparison`.
- Optional purchase flag `contractConcluded` uses the per-offer `contractConcluded` value; a per-offer flag always exists in JSON. If a purchase-level CRM flag is mapped, set it only when every selected offer has `contractConcluded=true`. Verify actual Bitrix24 boolean serialization on the portal.
- Offer fields: `name`, `purpose`, `price`, `qty`, `link`, `supplier`, `contractConcluded`.
- `price` is VAT-inclusive price per unit. Offer total = `price × qty`. Name can change when an offer is selected.
- Preserve parallel arrays `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, and unrelated fields.
- `detailPrice` output uses existing `value|RUB`. `amountProduct = Σ(price × qty)`. `amountDelivery` is unchanged.
- Add and remove alternative offers per purchase item. Group by `sourceIndex`. Seed unsaved comparison from current purchase item; prefill currently recorded supplier as an editable first option. `contractConcluded` starts `false`; it is not inferred from unrelated CRM fields.
- Modal buttons: `Отмена`, `Сохранить`, `Отправить данные`. Cancel does not write. Save writes only `supplierComparison`, status `saved`. Send saves draft then notifies; status `sent` is written only after successful notification. View is readonly.
- `Отправить данные` recipient: `supplierComparison.requestedBy`, fallback `resolveDeptHeadId(item, true)`; clear error if neither exists. Original requester is recorded when `send_to_rework` marks `needOtherSuppliers`, if `supplierComparison` is mapped. Request metadata includes `purchaseId`, `requestedAt`, `economistComment`, `version`.
- Bot notification uses existing `notifyUserViaBot`; app link action `supplier_comparison_select`. Send Data links to economist selection. Notification dedupe key includes purchase ID and a stable table-content fingerprint; repeated unchanged sends are suppressed and changed content can be sent again, in addition to existing `notifyUserViaBot` message-hash checks. Do not send real notifications in tests.
- `send_to_rework`, when checkbox checked, requires `needOtherSuppliers` mapping and writes `Y`; otherwise writes `N` when mapped. No supplier comparison data is synthesized in CRM unless `supplierComparison` is mapped. Checked checkbox can still send rework; correction button shows and explains missing `supplierComparison` mapping when clicked.
- Economist selection can open in app or through bot action `supplier_comparison_select`; stage filter permits correction. Button shown only for economist/admin when status is `sent` or `selected`, independently of manager conditional rendering.
- `openSupplierComparison(id, 'edit'|'view')`, `openSupplierComparisonView(id)`, `openSupplierComparisonSelection(id)`, `saveSupplierComparison(id)`, `sendSupplierComparison(id)`, `cancelSupplierComparison()` are UI entry points. `openSupplierComparisonModal` aliases `openSupplierComparison`; `closeSupplierComparison`, `submitSupplierComparisonSelection`, and `closeSupplierComparisonSelection` are also exported. Rendered cancel/view/send actions call these public entry points.
- On selection confirmation `applySupplierComparisonSelection(item, comparison, selectedOffers, actualFields)` produces CRM arrays. `selectedOffers` contains one `{ sourceIndex, offerId }` per ready group. Source positions without a comparison choice retain current values when called with a partial selection; `openSupplierComparisonSelection` requires a choice for every non-empty source purchase item. Invalid source indexes, invalid selected offer IDs, invalid numeric price/qty in a chosen offer, invalid links, and invalid contract flags block submission; invalid values are not silently converted to zero. Chosen `name`, `purpose`, `supplier`, and `link` fields are strings; chosen price must be finite `>= 0`; chosen qty must be finite `> 0`. Negative/invalid values block submission.
- Stage target: `getStageIdByName('согласование условий') || getStageIdByName('согласование')`; explicit error if absent.
- One `crm.item.update` sends stage + changed fields + updated `supplierComparison`. Check `res`, `res.error()`, `getApiErrorMessage`. Local item is updated only after successful CRM update. `loadAllData()` refreshes.
- Notifications after successful CRM update: `notifyApprovalNeeded(approvalRecipient, item)`; `groupStatusNotify(item, 'sent_to_approval')`. Notification failures do not roll back CRM; report partial success separately. `notifyApprovalNeeded` failure is observable through logs/callback where supported; synchronous throws are caught and reported.
- `contractConcluded` serialization uses repo `Y`/`N` convention only after verifying actual Bitrix24 type. No production data is modified.

## Constraints

- Vanilla JavaScript, no new dependency. Safe DOM construction (`createElement`, `textContent`, `DocumentFragment`); numeric IDs only in generated actions. No secrets/production mutation. Existing repo formatting and test style.
- Do not invent actual CRM field codes; expose mapping keys and require user configuration. `DEFAULT_MAPPING` entries start empty. Actual field types, multiplicity, permissions, stage aliases, boolean shape, and runtime behavior remain unverified without a disposable Bitrix24 item.
- Other agents' uncommitted changes in main checkout remain untouched; work in isolated worktree.
- No auto-create CRM fields or change portal permissions.
- Buttons appear only at correction stage; flag condition uses truthy `Y`, `true`, `1`, `'1'`, `'true'`, `'y'`, case-insensitive. Manager checks preserve `isMgrUI`; currently rendered correction inbox already scopes to assigned manager. Admin remains allowed by `isMgrUI`.
- Missing `supplierComparison`, `needOtherSuppliers`, `actualFields`, or `fieldDefs` mapping fails clearly rather than silently ignoring required data.
- Purchase has no purchase-level `amountTotal`; recalc `amountProduct`. Purchase title `title`, short description `shortDesc`, `createdTime`, tasks, `detailArticle`, `detailNote`, and `amountDelivery` are untouched.
- Empty unsaved purchase positions are skipped; saved incomplete comparison drafts can exist. Send Data requires at least one offer per non-empty source purchase item but permits incomplete fields; it sends table contents and makes no hidden purchase mutation. Purchase data changes only in `submitSupplierComparisonSelection`, which applies strict per-position validation.

## Chart

Self-contained HTML/CSS horizontal bar chart per purchase item. Bars show valid offer totals; minimum valid total is marked `Лучшая цена`; selected economist offer is marked `Выбрано`; contract status shows `Договор заключён` / `Договор не заключён`. Offers with invalid totals are listed but not scaled. Charts update on input without mutating CRM.

## Saved JSON schema

```json
{
  "version": 1,
  "purchaseId": 123,
  "status": "requested | saved | sent | selected",
  "requestedBy": "user-id-or-null",
  "requestedAt": "ISO-8601-or-null",
  "economistComment": "text-or-null",
  "updatedAt": "ISO-8601",
  "sentAt": "ISO-8601-or-null",
  "selectedAt": "ISO-8601-or-null",
  "selectedBy": "user-id-or-null",
  "selectedOffers": [{ "sourceIndex": 0, "offerId": "offer-id" }],
  "items": [
    {
      "sourceIndex": 0,
      "sourceName": "original name",
      "offers": [
        {
          "id": "offer-id",
          "name": "name",
          "purpose": "purpose",
          "price": "number-or-string-draft",
          "qty": "number-or-string-draft",
          "link": "url",
          "supplier": "supplier",
          "contractConcluded": false
        }
      ]
    }
  ]
}
```

Drafts permit incomplete values. Purchase updates require validated chosen offers. Malformed saved JSON is surfaced as an error, not silently overwritten by `render`. `parseSupplierComparison` returns `null` for empty; malformed input has a separate error result in `readSupplierComparison`. Existing version `1` only; unknown versions are not silently rewritten.

## Rejection and failure paths

- Unknown checkbox/action type; missing purchase; missing required CRM mapping; malformed saved JSON; malformed price/qty; negative price; zero/negative qty; missing source; missing chosen offer; no chosen offers; invalid link when non-empty; missing stage; CRM `res.error()`; missing `res`; notification rejection/false; notification status update failure. Show explicit `showToast(..., 'error')` / logs, never claim full success.
- Notification succeeded + status `sent` write failed = table saved + notification sent + status not updated.
- Table saved + notification failed = table saved + notification not sent + status `saved`.
- CRM purchase selection update succeeded + notification failed = purchase changed + returned to approval + notification not sent.
- CRM purchase selection update succeeded + group notification failed = individual notification result reported separately if available; no rollback.
- Save failure = no in-memory success update and no notification.
- Cancel closes modal and discards unsent editor changes; saved CRM data remains unchanged.

## Approaches considered

1. **Chosen — B:** new CRM `needOtherSuppliers` + `supplierComparison`, no `app.option`, shared between roles; no schema invention.
2. Rejected — `app.option` shared JSON + flag; conflicts with requirement not to depend on `app.option`, weaker CRM querying, concurrent whole-settings writes.
3. Rejected — `localStorage` / in-memory only; not shared across users; not persistent across reload.
4. Rejected — auto-create CRM schema or invent field codes; unsafe without actual portal contract.

## Verification

Automated pure-model tests for schema round trip, malformed input, template mapping, `value|RUB`, price/qty validation, per-unit price semantics, output names/purpose/price/qty/link/supplier, name changes, `contractConcluded`, totals, minimum calculation, selected offer mapping, preserved unselected source rows, no mutation, source filtering, `amountProduct`, `contractConcluded`, stage payload helpers where separable. Existing full test suite, lint, formatting, build. Browser tests with stubs if practical. Live Bitrix24 verification on disposable item: actual field types/codes, `Y`/`N` vs boolean, JSON size, `crm.item.update` read-back, app link, bot delivery, recipients, permissions, stage IDs, notification duplicate behavior, restore original values. No portal verification is claimed.

### Implementation status (2026-12-08)

Implemented in isolated branch `feature/supplier-comparison`, commits split by model, rework flag, modal, Send Data + economist selection, and verification. Final checks:

- `npm test`: pass; **32 total** (original 8 + 24 supplier-comparison checks); final count recorded in SDD ledger.
- `npm run lint`: pass; repo reports one unrelated Stylelint `!important` warning in `design-tech.css`.
- `npx prettier --check <all changed files>`: pass.
- `npx prettier --check .`: fails on unrelated pre-existing files (`docs/DESIGN.md`, `docs/DESIGN_TECH_CONTEXT.md`, `tests/positions.test.js`, `tests/pure-utils.test.js`); generated `.superpowers` scratch also affects full check unless excluded. No unrelated files were reformatted.
- `npm run check`: fails at repo-wide pre-existing Prettier findings; `audit:css` separately runs but returns nonzero on unrelated existing findings. New findings observed in this feature were corrected; no claim that repo-wide audit is green.
- `npm run build`: pass; generated `dist/` not committed.
- Browser stubbed smoke tests: exact checkbox label, checked reset, `send_to_rework` only visibility, shared-template isolation; safe `textContent`; XSS inertness; Save; Send Data `saved → notification → sent`; recipient; `supplier_comparison_select`; economist selection; one `crm.item.update`; `value|RUB`; `detailName`, `detailPurpose`, `detailQty`, `detailLink`, `detailSupplier`, `amountProduct`, `stageId`, `contractConcluded`, `supplierComparison`; preservation of `detailArticle`, `amountDelivery`, `comment`, `title`, `shortDesc`, `createdTime`, `id`; repeated approval; readonly View; Cancel; card + table; conditional rendering. No live Bitrix24 portal verification.
- No real production data was read or modified. No secrets. No CRM fields were created. No permissions or stage IDs were invented. Other agents' main-checkout changes were not touched.

**Required portal setup:** map existing/created fields `needOtherSuppliers` (boolean), `supplierComparison` (single `string`/`text`, size adequate for JSON), optional `contractConcluded` (boolean; verify accepted `Y`/`N` or boolean); map existing `detailName`, `detailPurpose`, `detailPrice`, `detailQty`, `detailLink`, `detailSupplier`, `amountProduct`; verify `value|RUB`, per-unit price + quantity serialization, stage names/IDs, `crm.item.update`, bot `imbot`, recipients, app links, permissions, `contractConcluded`, read-back, repeated-send dedupe. Convert sample offer totals to per-unit price before entering because `price` is price per unit. Required flag on `send_to_rework` cannot persist if `needOtherSuppliers` is unmapped; Save / Send Data / selection cannot persist if `supplierComparison` or any required output mapping is unmapped.
