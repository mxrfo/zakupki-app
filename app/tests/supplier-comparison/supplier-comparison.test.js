const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../../src/js/core/supplier-comparison.js');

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
  assert.equal(template.items[0].sourceName, 'Захваты');
  assert.equal(template.items[0].offers[0].name, 'Захваты');
  assert.equal(template.items[0].offers[0].price, 17400);
  assert.equal(template.items[0].offers[0].qty, 4);
  assert.equal(template.items[0].offers[0].supplier, 'ПрофМаркет');
  assert.equal(template.items[0].offers[0].contractConcluded, false);
  const serialized = sc.serializeSupplierComparison(template);
  assert.deepEqual(sc.readSupplierComparison(serialized), { ok: true, value: template });
});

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
    id: 'chosen-0',
  };
  comparison.items[0].offers.push(chosen);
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

test('rework request metadata preserves existing comparison and records requester', () => {
  const existing = sc.createSupplierComparisonTemplate(
    { detailName: ['Позиция'], detailPrice: ['100|RUB'], detailQty: ['1'] },
    { detailName: 'detailName', detailPrice: 'detailPrice', detailQty: 'detailQty' },
    123,
  );
  existing.items[0].offers[0].supplier = 'Поставщик';
  existing.sentAt = '2026-12-01T00:00:00.000Z';
  existing.selectedAt = '2026-12-02T00:00:00.000Z';
  existing.selectedBy = '77';
  existing.selectedOffers = [{ sourceIndex: 0, offerId: 'offer-0-1' }];
  existing.status = 'sent';
  const requestedAt = '2026-12-08T00:00:00.000Z';
  const result = sc.buildReworkRequestComparison(sc.serializeSupplierComparison(existing), {
    purchaseId: 123,
    requestedBy: '42',
    requestedAt,
    economistComment: 'Нужны другие поставщики',
  });
  assert.equal(result.version, 1);
  assert.equal(result.purchaseId, 123);
  assert.equal(result.requestedBy, '42');
  assert.equal(result.requestedAt, requestedAt);
  assert.equal(result.economistComment, 'Нужны другие поставщики');
  assert.equal(result.status, 'requested');
  assert.equal(result.sentAt, existing.sentAt);
  assert.equal(result.selectedAt, existing.selectedAt);
  assert.equal(result.selectedBy, existing.selectedBy);
  assert.deepEqual(result.selectedOffers, existing.selectedOffers);
  assert.deepEqual(result.items, existing.items);
});

test('rework CRM fields write Y/N only when mapping exists', () => {
  const actualFields = { needOtherSuppliers: 'uf_need_other', supplierComparison: 'uf_comparison' };
  const fieldDefs = { uf_need_other: {}, uf_comparison: {} };
  const checked = sc.buildReworkCrmFields(
    { stageId: 'correction', comment: 'x' },
    {
      checked: true,
      actualFields,
      fieldDefs,
      purchaseId: 123,
      requestedBy: '42',
      requestedAt: '2026-12-08T00:00:00.000Z',
      economistComment: 'x',
      currentRaw: '',
    },
  );
  assert.equal(checked.uf_need_other, 'Y');
  assert.equal(checked.stageId, 'correction');
  assert.equal(checked.comment, 'x');
  assert.equal(sc.readSupplierComparison(checked.uf_comparison).ok, true);
  const unchecked = sc.buildReworkCrmFields(
    {},
    { checked: false, actualFields, fieldDefs, purchaseId: 123, currentRaw: '' },
  );
  assert.equal(unchecked.uf_need_other, 'N');
  assert.equal(unchecked.uf_comparison, undefined);
  const unmapped = sc.buildReworkCrmFields({}, { checked: false, actualFields: {}, fieldDefs: {} });
  assert.equal(unmapped.uf_need_other, undefined);
});

test('checked rework fails clearly when needOtherSuppliers mapping is absent', () => {
  assert.throws(
    () => sc.buildReworkCrmFields({}, { checked: true, actualFields: {}, fieldDefs: {} }),
    /needOtherSuppliers/,
  );
  assert.throws(
    () =>
      sc.buildReworkCrmFields(
        {},
        { checked: true, actualFields: { needOtherSuppliers: 'uf_need' }, fieldDefs: {} },
      ),
    /needOtherSuppliers/,
  );
});

test('invalid chosen numeric data is rejected', () => {
  function attempt(field, value) {
    const item = { detailName: ['Позиция'], detailPrice: ['100|RUB'], detailQty: ['1'] };
    const mapping = {
      detailName: 'detailName',
      detailPrice: 'detailPrice',
      detailQty: 'detailQty',
    };
    const comparison = sc.createSupplierComparisonTemplate(item, mapping, 1);
    const offer = comparison.items[0].offers[0];
    offer[field] = value;
    assert.throws(() =>
      sc.applySupplierComparisonSelection(
        item,
        comparison,
        [{ sourceIndex: 0, offerId: offer.id }],
        mapping,
      ),
    );
  }
  for (const value of ['', null, undefined, 'abc', NaN, Infinity, -1]) attempt('price', value);
  for (const value of ['', null, undefined, 'abc', NaN, Infinity, 0, -1]) attempt('qty', value);
});

test('invalid source index and offer id are rejected', () => {
  const item = { detailName: ['Позиция'] };
  const mapping = { detailName: 'detailName' };
  const comparison = sc.createSupplierComparisonTemplate(item, mapping, 1);
  const offerId = comparison.items[0].offers[0].id;
  for (const sourceIndex of [-1, 1, 99, '0', 0.5, null]) {
    assert.throws(() =>
      sc.applySupplierComparisonSelection(item, comparison, [{ sourceIndex, offerId }], mapping),
    );
  }
  assert.throws(() =>
    sc.applySupplierComparisonSelection(
      item,
      comparison,
      [{ sourceIndex: 0, offerId: 'missing' }],
      mapping,
    ),
  );
  assert.throws(() =>
    sc.applySupplierComparisonSelection(
      item,
      comparison,
      [{ sourceIndex: 0, offerId: '' }],
      mapping,
    ),
  );
});

test('invalid unselected drafts can remain saved but chart excludes them', () => {
  const item = { detailName: ['Позиция'], detailPrice: ['100|RUB'], detailQty: ['1'] };
  const mapping = { detailName: 'detailName', detailPrice: 'detailPrice', detailQty: 'detailQty' };
  const comparison = sc.createSupplierComparisonTemplate(item, mapping, 1);
  const invalid = sc.createOffer({ name: 'Черновик', price: 'abc', qty: '' }, 'invalid');
  const valid = sc.createOffer({ name: 'Готово', price: 120, qty: 1 }, 'valid');
  comparison.items[0].offers = [invalid, valid];
  const result = sc.applySupplierComparisonSelection(
    item,
    comparison,
    [{ sourceIndex: 0, offerId: 'valid' }],
    mapping,
  );
  assert.equal(result.fields.detailPrice[0], '120|RUB');
  const serialized = sc.serializeSupplierComparison(comparison);
  assert.equal(sc.readSupplierComparison(serialized).ok, true);
  const chart = sc.chartRowsForItem(comparison.items[0], 'valid');
  assert.equal(chart[0].valid, false);
  assert.equal(chart[0].total, null);
  assert.equal(chart[1].valid, true);
  assert.equal(chart[1].minimum, true);
});

test('chart marks minimum and selected independently', () => {
  const chart = sc.chartRowsForItem(
    {
      offers: [
        { id: 'a', supplier: 'A', price: 300, qty: 1, contractConcluded: true },
        { id: 'b', supplier: 'B', price: 100, qty: 1, contractConcluded: false },
        { id: 'c', supplier: 'C', price: 200, qty: 1, contractConcluded: true },
      ],
    },
    'c',
  );
  assert.deepEqual(
    chart.map((row) => [row.total, row.minimum, row.selected, row.contractConcluded]),
    [
      [300, false, false, true],
      [100, true, false, false],
      [200, false, true, true],
    ],
  );
});

test('selected supplier comparison builds one complete Bitrix24 update payload', () => {
  const item = {
    detailName: ['Захваты'],
    detailPurpose: ['Старая цель'],
    detailPrice: ['17400|RUB'],
    detailQty: ['4'],
    detailLink: ['https://pmkt.ru/'],
    detailSupplier: ['ПрофМаркет'],
    detailArticle: ['article'],
    amountProduct: 69600,
    amountDelivery: 500,
    comment: 'untouched',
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
    comment: 'comment',
    supplierComparison: 'supplierComparison',
    contractConcluded: 'contractConcluded',
  };
  const fieldDefs = Object.fromEntries(Object.values(actualFields).map((code) => [code, {}]));
  const comparison = sc.createSupplierComparisonTemplate(item, actualFields, 1);
  comparison.requestedBy = '42';
  comparison.requestedAt = '2026-12-08T00:00:00.000Z';
  comparison.economistComment = 'Нужны другие поставщики';
  const offer = comparison.items[0].offers[0];
  offer.name = 'Захваты Мега';
  offer.purpose = 'Новая цель';
  offer.price = '18450';
  offer.qty = '4';
  offer.link = 'https://s-ksk.ru/';
  offer.supplier = 'Шахты КанатСтропКомплект';
  offer.contractConcluded = true;
  const original = JSON.parse(JSON.stringify(comparison));
  const payload = sc.buildSupplierComparisonCrmUpdate(
    item,
    comparison,
    [{ sourceIndex: 0, offerId: offer.id }],
    actualFields,
    fieldDefs,
    'approval-stage',
    '42',
  );
  assert.deepEqual(payload.fields[actualFields.detailName], ['Захваты Мега']);
  assert.deepEqual(payload.fields[actualFields.detailPurpose], ['Новая цель']);
  assert.deepEqual(payload.fields[actualFields.detailPrice], ['18450|RUB']);
  assert.deepEqual(payload.fields[actualFields.detailQty], ['4']);
  assert.deepEqual(payload.fields[actualFields.detailLink], ['https://s-ksk.ru/']);
  assert.deepEqual(payload.fields[actualFields.detailSupplier], ['Шахты КанатСтропКомплект']);
  assert.equal(payload.fields[actualFields.amountProduct], 73800);
  assert.equal(payload.fields[actualFields.contractConcluded], 'Y');
  assert.equal(payload.fields[actualFields.amountDelivery], undefined);
  assert.equal(payload.fields[actualFields.detailArticle], undefined);
  assert.equal(payload.fields[actualFields.comment], undefined);
  assert.equal(payload.fields.stageId, 'approval-stage');
  assert.equal(payload.fields[actualFields.supplierComparison], payload.serializedComparison);
  const savedComparison = sc.readSupplierComparison(payload.serializedComparison).value;
  assert.equal(savedComparison.status, 'selected');
  assert.equal(savedComparison.selectedBy, '42');
  assert.deepEqual(savedComparison.selectedOffers, [{ sourceIndex: 0, offerId: offer.id }]);
  assert.equal(savedComparison.requestedBy, '42');
  assert.equal(savedComparison.requestedAt, '2026-12-08T00:00:00.000Z');
  assert.equal(savedComparison.economistComment, 'Нужны другие поставщики');
  assert.deepEqual(comparison, original);
  assert.equal(item.detailName[0], 'Захваты');
});

test('supplier selection requires every existing source and output mapping', () => {
  const item = { detailName: ['Позиция'], detailPrice: ['100|RUB'], detailQty: ['1'] };
  const comparison = sc.createSupplierComparisonTemplate(item, {}, 1);
  assert.throws(
    () =>
      sc.buildSupplierComparisonCrmUpdate(
        item,
        comparison,
        [{ sourceIndex: 0, offerId: comparison.items[0].offers[0].id }],
        {},
        {},
        'approval',
        '1',
      ),
    /Не настроено CRM-поле/,
  );
});

test('supplier comparison modal exposes safe renderers and total formatting', () => {
  const modal = require('../../src/js/ui/modals/supplier-comparison.js');
  assert.equal(typeof modal.renderSupplierComparisonTable, 'function');
  assert.equal(typeof modal.renderSupplierComparisonCharts, 'function');
  assert.equal(typeof modal.formatComparisonTotal, 'function');
  assert.equal(modal.formatComparisonTotal(69600), '69 600 ₽');
  assert.equal(modal.formatComparisonTotal(null), '—');
});

test('user example fits per-position fields without invented totals', () => {
  const captures = sc.chartRowsForItem({
    offers: [
      { id: 'cap-1', price: 17400, qty: 4, supplier: 'ПрофМаркет', contractConcluded: false },
      { id: 'cap-2', price: 24482, qty: 4, supplier: 'Все Инструменты', contractConcluded: true },
      {
        id: 'cap-3',
        price: 34420,
        qty: 4,
        supplier: 'Шахты КанатСтропКомплект',
        contractConcluded: false,
      },
    ],
  });
  assert.deepEqual(
    captures.map((row) => row.total),
    [69600, 97928, 137680],
  );
  const sling = sc.chartRowsForItem({
    offers: [
      { id: 'sling-1', price: 23745.51, qty: 1, supplier: 'КАНТА ПЛЮС', contractConcluded: false },
      { id: 'sling-2', price: 27500, qty: 1, supplier: 'ПрофМаркет', contractConcluded: false },
      { id: 'sling-3', price: 32901, qty: 1, supplier: 'Все Инструменты', contractConcluded: true },
    ],
  });
  assert.deepEqual(
    sling.map((row) => row.total),
    [23745.51, 27500, 32901],
  );
});
