const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../../src/js/core/supplier-comparison.js');
const modal = require('../../src/js/ui/modals/supplier-comparison.js');

const actualFields = {
  detailName: 'detailName',
  detailPurpose: 'detailPurpose',
  detailPrice: 'detailPrice',
  detailQty: 'detailQty',
  detailLink: 'detailLink',
  detailSupplier: 'detailSupplier',
};

function selectedOtherSource(item, sourceCount = 1) {
  const other = sc.createOffer(
    { name: 'Chosen', purpose: '', price: 100, qty: 1, contractConcluded: false },
    'chosen-other',
  );
  return {
    version: 1,
    purchaseId: 1,
    status: 'sent',
    requestedBy: null,
    requestedAt: null,
    economistComment: null,
    updatedAt: new Date().toISOString(),
    sentAt: null,
    selectedAt: null,
    selectedBy: null,
    selectedOffers: [],
    items: [
      ...Array.from({ length: sourceCount - 1 }, (_, index) => ({
        sourceIndex: index,
        sourceName: `Existing ${index}`,
        offers: [],
      })),
      { sourceIndex: sourceCount - 1, sourceName: 'Chosen source', offers: [other] },
    ],
  };
}

test('invalid currently preserved numeric rows contribute exactly zero to amountProduct', () => {
  const invalidCurrent = [
    ['', '1'],
    [null, '1'],
    [NaN, '1'],
    [Infinity, '1'],
    ['abc', '1'],
    ['-1|RUB', '1'],
    ['1|RUB', ''],
    ['1|RUB', null],
    ['1|RUB', NaN],
    ['1|RUB', Infinity],
    ['1|RUB', 'abc'],
    ['1|RUB', '-1'],
    ['1|RUB', '0'],
    ['-1|RUB', '-1'],
    ['-1|RUB', '1'],
    ['1|RUB', '-1'],
  ];
  for (const [price, qty] of invalidCurrent) {
    const item = {
      detailName: ['Preserved', 'Chosen'],
      detailPurpose: ['', ''],
      detailPrice: [price, '0|RUB'],
      detailQty: ['1', '1'],
      detailLink: ['', ''],
      detailSupplier: ['', ''],
    };
    item.detailQty[0] = qty;
    const result = sc.applySupplierComparisonSelection(
      item,
      selectedOtherSource(item, 2),
      [{ sourceIndex: 1, offerId: 'chosen-other' }],
      actualFields,
    );
    assert.equal(result.fields.amountProduct, 100, `${String(price)} / ${String(qty)}`);
  }
});

test('numeric-invalid offers cannot be valid, minimum, scaled, or rendered as zero', () => {
  const invalidOffers = [
    { price: '', qty: 1 },
    { price: null, qty: 1 },
    { price: NaN, qty: 1 },
    { price: Infinity, qty: 1 },
    { price: 'abc', qty: 1 },
    { price: -1, qty: 1 },
    { price: 1, qty: '' },
    { price: 1, qty: null },
    { price: 1, qty: NaN },
    { price: 1, qty: Infinity },
    { price: 1, qty: 'abc' },
    { price: 1, qty: -1 },
    { price: 1, qty: 0 },
    { price: -1, qty: -1 },
    { price: -1, qty: 1 },
    { price: 1, qty: -1 },
  ];
  for (const invalid of invalidOffers) {
    assert.equal(sc.offerTotal(invalid), null);
    const chart = sc.chartRowsForItem({ offers: [invalid, { id: 'valid', price: 10, qty: 1 }] });
    // createOffer adds ids only in app; chart itself can read plain objects.
    assert.equal(chart[0].valid, false);
    assert.equal(chart[0].minimum, false);
    assert.equal(chart[0].total, null);
    assert.equal(chart[1].minimum, true);
  }
  assert.equal(sc.chartRowsForItem({ offers: [{ price: 1, qty: 0 }] })[0].minimum, false);
  assert.equal(sc.offerTotal({ price: 0, qty: 1 }), 0);
  assert.equal(sc.offerTotal({ price: 1, qty: 0.5 }), 0.5);
  assert.equal(sc.chartRowsForItem({ offers: [{ price: 0, qty: 1 }] })[0].minimum, true);

  for (const value of [
    '',
    [],
    false,
    '   ',
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    'abc',
    'NaN',
  ]) {
    assert.equal(modal.formatComparisonTotal(value), '—');
  }
  assert.equal(modal.formatComparisonTotal(0), '0 ₽');
});

test('complete schema rejects wrong shape while permitting invalid numeric drafts', () => {
  const template = sc.createSupplierComparisonTemplate(
    { detailName: ['Position'], detailPrice: ['100|RUB'], detailQty: ['1'] },
    actualFields,
    1,
  );
  const malformed = [
    '{bad',
    'null',
    '[]',
    '{}',
    JSON.stringify({ ...template, version: 999 }),
    JSON.stringify({ ...template, version: '1' }),
    JSON.stringify({ ...template, version: 2 }),
    JSON.stringify({ ...template, status: 'bogus' }),
    JSON.stringify({ ...template, status: 123 }),
    JSON.stringify({ ...template, items: {} }),
    JSON.stringify({ ...template, items: [null] }),
    JSON.stringify({ ...template, items: [{ ...template.items[0], offers: {} }] }),
    JSON.stringify({ ...template, items: [{ ...template.items[0], offers: [null] }] }),
    JSON.stringify({
      ...template,
      items: [
        {
          ...template.items[0],
          offers: [{ ...template.items[0].offers[0], name: null }],
        },
      ],
    }),
  ];
  // Empty string + whitespace are empty, not malformed saved JSON; test malformed nonblank separately.
  assert.equal(sc.readSupplierComparison('').ok, true);
  assert.equal(sc.readSupplierComparison('   ').ok, true);
  assert.equal(sc.readSupplierComparison('{bad').ok, false);
  for (const raw of malformed.slice(1)) assert.equal(sc.readSupplierComparison(raw).ok, false, raw);

  const offer = template.items[0].offers[0];
  for (const value of ['', 'abc', 'NaN', 'Infinity', -1, 0, '-1', '0']) {
    const saved = JSON.parse(sc.serializeSupplierComparison(template));
    saved.items[0].offers.push({ ...offer, id: `invalid-${String(value)}`, price: value });
    saved.items[0].offers.push({ ...offer, id: `invalid-qty-${String(value)}`, qty: value });
    const result = sc.readSupplierComparison(JSON.stringify(saved));
    assert.equal(result.ok, true, String(value));
  }
  const duplicateSource = JSON.parse(sc.serializeSupplierComparison(template));
  duplicateSource.items.push({ ...duplicateSource.items[0], offers: [] });
  assert.equal(sc.readSupplierComparison(JSON.stringify(duplicateSource)).ok, false);
  const duplicateOffer = JSON.parse(sc.serializeSupplierComparison(template));
  duplicateOffer.items[0].offers.push({ ...offer });
  assert.equal(sc.readSupplierComparison(JSON.stringify(duplicateOffer)).ok, false);
  const selectedOffers = JSON.parse(sc.serializeSupplierComparison(template));
  selectedOffers.selectedOffers = [null];
  assert.equal(sc.readSupplierComparison(JSON.stringify(selectedOffers)).ok, false);
});

test('serialization rejects in-memory nonfinite numeric drafts instead of JSON stringify to null', () => {
  const template = sc.createSupplierComparisonTemplate(
    { detailName: ['Position'] },
    actualFields,
    1,
  );
  for (const field of ['price', 'qty']) {
    for (const value of [NaN, Infinity, -Infinity]) {
      const cloned = JSON.parse(JSON.stringify(template));
      cloned.items[0].offers[0][field] = value;
      // JSON round trip would already null; serialize in-memory original.
      const inMemory = sc.createSupplierComparisonTemplate(
        { detailName: ['Position'] },
        actualFields,
        1,
      );
      inMemory.items[0].offers[0][field] = value;
      assert.throws(
        () => sc.serializeSupplierComparison(inMemory),
        /недопустимое число|NaN|Infinity/i,
      );
    }
  }
});

test('chosen blank supplier is allowed only when source had blank supplier', () => {
  function attempt(sourceSupplier, chosenSupplier) {
    const item = { detailName: ['Position'], detailSupplier: [sourceSupplier] };
    const mapping = { detailName: 'detailName', detailSupplier: 'detailSupplier' };
    const comparison = sc.createSupplierComparisonTemplate(item, mapping, 1);
    const offer = comparison.items[0].offers[0];
    offer.price = 1;
    offer.qty = 1;
    offer.supplier = chosenSupplier;
    return sc.applySupplierComparisonSelection(
      item,
      comparison,
      [{ sourceIndex: 0, offerId: offer.id }],
      mapping,
    );
  }
  assert.doesNotThrow(() => attempt('', ''));
  assert.doesNotThrow(() => attempt('', '   '));
  assert.doesNotThrow(() => attempt('', 'New'));
  assert.doesNotThrow(() => attempt('Old', 'New'));
  assert.throws(() => attempt('Old', ''), /поставщик/);
  assert.throws(() => attempt('Old', '   '), /поставщик/);
});

test('mergeSupplierComparison preserves disjoint changes + request metadata and exposes conflicts', () => {
  const baseline = sc.createSupplierComparisonTemplate(
    { detailName: ['Position'] },
    actualFields,
    1,
  );
  baseline.requestedBy = '42';
  baseline.requestedAt = '2026-12-08T00:00:00.000Z';
  baseline.economistComment = 'comment';
  baseline.sentAt = '2026-12-08T00:01:00.000Z';
  const latest = JSON.parse(sc.serializeSupplierComparison(baseline));
  latest.requestedBy = '43';
  latest.economistComment = 'new comment';
  const proposed = JSON.parse(sc.serializeSupplierComparison(baseline));
  proposed.items[0].offers[0].supplier = 'Edited supplier';
  proposed.status = 'saved';
  proposed.updatedAt = '2026-12-08T00:02:00.000Z';
  const result = sc.mergeSupplierComparison(
    sc.serializeSupplierComparison(baseline),
    sc.serializeSupplierComparison(latest),
    proposed,
    ['items', 'status', 'updatedAt'],
  );
  assert.equal(result.value.requestedBy, '43');
  assert.equal(result.value.economistComment, 'new comment');
  assert.equal(result.value.sentAt, baseline.sentAt);
  assert.equal(result.value.items[0].offers[0].supplier, 'Edited supplier');
  assert.equal(result.value.requestedAt, baseline.requestedAt);

  const concurrentItems = JSON.parse(sc.serializeSupplierComparison(baseline));
  concurrentItems.items[0].offers[0].supplier = 'Someone else';
  const conflict = sc.mergeSupplierComparison(
    sc.serializeSupplierComparison(baseline),
    sc.serializeSupplierComparison(concurrentItems),
    proposed,
    ['items'],
  );
  assert.equal(conflict.ok, false);
  assert.match(conflict.error, /конфликт|изменил/i);
});
