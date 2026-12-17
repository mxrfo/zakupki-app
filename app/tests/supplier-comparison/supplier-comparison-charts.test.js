const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../../src/js/core/supplier-comparison.js');
const modal = require('../../src/js/ui/modals/supplier-comparison.js');

function row(overrides) {
  return Object.assign(
    {
      offerId: 'offer',
      label: 'Вариант',
      total: 100,
      valid: true,
      selected: false,
      contractConcluded: false,
      invalidReason: '',
    },
    overrides,
  );
}

test('sortChartRows: валидные по возрастанию итога, при равенстве по label, невалидные в конце', () => {
  const input = [
    row({ offerId: 'z', label: 'Zed', total: null, valid: false, invalidReason: 'Нет цены' }),
    row({ offerId: 'b', label: 'Beta', total: 200 }),
    row({ offerId: 'a2', label: 'Alpha', total: 100 }),
    row({ offerId: 'a1', label: 'Aardvark', total: 100 }),
  ];
  const sorted = modal.sortChartRows(input);
  assert.deepEqual(
    sorted.map((entry) => entry.offerId),
    ['a1', 'a2', 'b', 'z'],
  );
  assert.equal(input[0].offerId, 'z', 'исходный массив не мутируется');
});

test('sortChartRows: пустой и невалидный вход не падает', () => {
  assert.deepEqual(modal.sortChartRows([]), []);
  assert.deepEqual(modal.sortChartRows(null), []);
});

test('computeDelta и deltaText: сумма, процент только при минимуме > 0', () => {
  assert.deepEqual(modal.computeDelta(1100, 1000), { amount: 100, percent: 10 });
  assert.deepEqual(modal.computeDelta(0, 0), { amount: 0, percent: null });
  assert.equal(modal.computeDelta(null, 100), null);
  assert.equal(modal.deltaText(1100, 1000), '+100 ₽ (+10%)');
  assert.equal(modal.deltaText(900, 1000), '-100 ₽ (-10%)');
  assert.equal(modal.deltaText(1000, 1000), 'минимум');
  assert.equal(modal.deltaText(100, 0), '+100 ₽');
  assert.equal(modal.deltaText(null, 100), '—');
});

test('chartInvalidReason: нет цены, цена < 0, нет количества, количество ≤ 0', () => {
  assert.equal(modal.chartInvalidReason({ price: '', qty: 1 }), 'Нет цены');
  assert.equal(modal.chartInvalidReason({ price: -1, qty: 1 }), 'Цена < 0');
  assert.equal(modal.chartInvalidReason({ price: 1, qty: '' }), 'Нет количества');
  assert.equal(modal.chartInvalidReason({ price: 1, qty: 0 }), 'Кол-во ≤ 0');
  assert.equal(modal.chartInvalidReason({ price: 1, qty: -2 }), 'Кол-во ≤ 0');
  assert.equal(modal.chartInvalidReason({ price: 0, qty: 1 }), '');
  assert.equal(modal.chartInvalidReason({ price: '69 600', qty: '2' }), '');
});

test('buildChartRows: минимум может быть у нескольких, одинаковая цена и единственный вариант', () => {
  const rows = modal.buildChartRows(
    [
      { id: 'a', supplier: 'A', price: 100, qty: 1 },
      { id: 'b', supplier: 'B', price: 100, qty: 1 },
      { id: 'c', supplier: 'C', price: 50, qty: 1 },
      { id: 'd', supplier: 'D', price: '', qty: 1 },
    ],
    'a',
  );
  assert.deepEqual(
    rows.map((entry) => entry.offerId),
    ['c', 'a', 'b', 'd'],
  );
  assert.deepEqual(
    rows.filter((entry) => entry.minimum).map((entry) => entry.offerId),
    ['c'],
  );
  assert.equal(rows.find((entry) => entry.offerId === 'a').selected, true);
  assert.equal(rows.find((entry) => entry.offerId === 'a').samePrice, true);
  assert.equal(rows.find((entry) => entry.offerId === 'b').samePrice, true);
  assert.equal(rows.find((entry) => entry.offerId === 'c').samePrice, false);
  assert.equal(rows.find((entry) => entry.offerId === 'd').invalidReason, 'Нет цены');

  const single = modal.buildChartRows([{ id: 'solo', supplier: 'Solo', price: 10, qty: 1 }]);
  assert.equal(single[0].onlyOption, true);
  assert.equal(single[0].minimum, true);

  const tied = modal.buildChartRows([
    { id: 'x', supplier: 'X', price: 50, qty: 1 },
    { id: 'y', supplier: 'Y', price: 50, qty: 1 },
    { id: 'z', supplier: 'Z', price: 80, qty: 1 },
  ]);
  assert.deepEqual(
    tied.filter((entry) => entry.minimum).map((entry) => entry.offerId),
    ['x', 'y'],
  );
  assert.equal(tied.find((entry) => entry.offerId === 'x').samePrice, true);

  const zero = modal.buildChartRows([{ id: 'zero', supplier: 'Zero', price: 0, qty: 1 }]);
  assert.equal(zero[0].total, 0);
  assert.equal(zero[0].minimum, true);
});

test('verdictText: выбран минимум, дельта к минимуму, минимум без выбора, все невалидны', () => {
  const rows = modal.buildChartRows([
    { id: 'a', supplier: 'A', price: 100, qty: 1 },
    { id: 'b', supplier: 'B', price: 50, qty: 1 },
    { id: 'c', supplier: 'C', price: '', qty: 1 },
  ]);
  assert.equal(modal.verdictText(rows, 'b'), 'Выбран минимум');
  assert.equal(modal.verdictText(rows, 'a'), '+50 ₽ (+100%) к минимуму');
  assert.equal(modal.verdictText(rows, null), 'Минимум: B — 50 ₽');
  assert.equal(modal.verdictText(rows, 'c'), 'Выбранный вариант некорректен: Нет цены');
  assert.equal(modal.verdictText([], null), 'Нет вариантов для сравнения');

  const invalid = modal.buildChartRows([{ id: 'x', supplier: 'X', price: '', qty: 1 }]);
  assert.equal(modal.verdictText(invalid, null), 'Все варианты некорректны');
});

test('coverageSummary: «N из M» и причины с повторами', () => {
  const rows = modal.buildChartRows([
    { id: 'a', supplier: 'A', price: 100, qty: 1 },
    { id: 'b', supplier: 'B', price: '', qty: 1 },
    { id: 'c', supplier: 'C', price: 2, qty: 1 },
    { id: 'd', supplier: 'D', price: '', qty: 1 },
  ]);
  const coverage = modal.coverageSummary(rows);
  assert.equal(coverage.valid, 2);
  assert.equal(coverage.total, 4);
  assert.equal(coverage.text, '2 из 4');
  assert.deepEqual(coverage.reasons, ['Нет цены × 2']);
});

test('summaryForComparison и summaryText: выбрано X из Y, сумма и экономия', () => {
  const comparison = {
    items: [
      {
        sourceIndex: 0,
        sourceName: 'Позиция 0',
        offers: [
          { id: 'a', supplier: 'A', price: 100, qty: 1 },
          { id: 'b', supplier: 'B', price: 200, qty: 1 },
        ],
      },
      {
        sourceIndex: 1,
        sourceName: 'Позиция 1',
        offers: [
          { id: 'c', supplier: 'C', price: 50, qty: 2 },
          { id: 'd', supplier: 'D', price: 300, qty: 1 },
        ],
      },
    ],
  };
  const selections = [
    { sourceIndex: 0, offerId: 'b' },
    { sourceIndex: 1, offerId: 'c' },
  ];
  const summary = modal.summaryForComparison(comparison, selections);
  assert.equal(summary.positions, 2);
  assert.equal(summary.selected, 2);
  assert.equal(summary.sumChosen, 300);
  assert.equal(summary.sumMinimum, 200);
  assert.equal(summary.potential, 100);
  assert.equal(summary.text, 'Выбрано 2 из 2');
  assert.equal(modal.summaryText(summary), 'Выбрано 2 из 2 · Сумма: 300 ₽ · Экономия: 100 ₽');

  const empty = modal.summaryForComparison(comparison, []);
  assert.equal(empty.selected, 0);
  assert.equal(empty.potential, 0);
  assert.equal(modal.summaryText(empty), 'Выбрано 0 из 2 · Минимум: 200 ₽');
});

test('scaleForTotal: доля от максимума с ограничением 0..1', () => {
  assert.equal(modal.scaleForTotal(50, 100), 0.5);
  assert.equal(modal.scaleForTotal(200, 100), 1);
  assert.equal(modal.scaleForTotal(50, 0), 0);
  assert.equal(modal.scaleForTotal(null, 100), 0);
  assert.equal(modal.scaleForTotal(-10, 100), 0);
});

test('buildSupplierSummaryRows и matchesSectionSearch корректно сводят 40 позиций × 3 поставщика', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({
    sourceIndex: i,
    sourceName: i === 17 ? 'Кабель ВВГнг 3x2.5' : `Позиция оборудования #${i + 1}`,
    offers: [
      { id: `a-${i}`, supplier: 'Сигма', price: 100 + i, qty: 1, contractConcluded: true },
      { id: `b-${i}`, supplier: 'Волков', price: i < 25 ? 80 + i : 130 + i, qty: 1 },
      { id: `c-${i}`, supplier: 'ТехноПром', price: i < 30 ? 120 + i : '', qty: 1 },
    ],
  }));
  const sections = modal.buildComparisonSections({ items }, [{ sourceIndex: 0, offerId: 'b-0' }]);
  const sup = modal.buildSupplierSummaryRows(sections);
  assert.equal(sup.length, 3);
  assert.equal(sup[0].supplier, 'Волков');
  assert.equal(sup[0].minCount, 25);
  assert.equal(sup[0].covered, 40);
  assert.equal(sup[0].selectedCount, 1);
  assert.equal(sup[1].supplier, 'Сигма');
  assert.equal(sup[1].minCount, 15);
  assert.equal(sup[1].contractCount, 40);
  assert.equal(sup[2].supplier, 'ТехноПром');
  assert.equal(sup[2].covered, 30);

  const byPos = sections.filter((s) => modal.matchesSectionSearch(s, 'ввг'));
  assert.deepEqual(
    byPos.map((s) => s.sourceIndex),
    [17],
  );
  const bySup = sections.filter((s) => modal.matchesSectionSearch(s, 'технопром'));
  assert.equal(bySup.length, 40);
});

test('EDITOR_FIELDS исключает purpose, а MODAL_TABS и buildSupplierAnalytics формируют 2 вкладки и аналитику', () => {
  assert.equal(modal.EDITOR_FIELDS.includes('purpose'), false);
  assert.deepEqual(modal.EDITOR_FIELDS, [
    'supplier',
    'name',
    'price',
    'qty',
    'link',
    'contractConcluded',
  ]);
  assert.deepEqual(
    modal.MODAL_TABS.map((t) => t.key),
    ['positions', 'suppliers'],
  );
  assert.equal(modal.normalizeModalTab('suppliers'), 'suppliers');
  assert.equal(modal.normalizeModalTab('positions'), 'positions');
  assert.equal(modal.normalizeModalTab('unknown'), 'positions');

  const sections = modal.buildComparisonSections(
    {
      items: [
        {
          sourceIndex: 0,
          sourceName: 'Профиль',
          offers: [
            { id: 'o1', supplier: 'ВсеИнструменты', price: 1400, qty: 2, contractConcluded: true },
            { id: 'o2', supplier: 'Ozon', price: 12000, qty: 2, contractConcluded: false },
          ],
        },
      ],
    },
    [],
  );
  const analytics = modal.buildSupplierAnalytics(sections);
  assert.equal(analytics.suppliers.length, 2);
  assert.equal(analytics.fullCoverageCount, 2);
  assert.equal(analytics.contractSuppliersCount, 1);
  assert.equal(analytics.bestSupplier.supplier, 'ВсеИнструменты');
  assert.equal(analytics.minBasket, 2800);
  assert.equal(analytics.maxBasket, 24000);
  assert.equal(analytics.basketSpread, 21200);
  assert.equal(analytics.positionSpreads.length, 1);
  assert.equal(analytics.positionSpreads[0].points.length, 2);
  assert.equal(analytics.suppliers[0].winSharePct, 100);
  assert.equal(analytics.suppliers[1].winSharePct, 0);
});

test('модалка сравнения: одна позиция за раз с пагинатором, валюта/шт. и бренд-акцент #003594', () => {
  const modalSrc = fs.readFileSync(
    path.join(__dirname, '../../src/js/ui/modals/supplier-comparison.js'),
    'utf8',
  );
  const cssSrc = fs.readFileSync(
    path.join(__dirname, '../../src/css/supplier-comparison.css'),
    'utf8',
  );

  assert.equal(
    modalSrc.includes('Свернуть всё'),
    false,
    'кнопка «Свернуть всё» должна быть убрана',
  );
  assert.equal(modalSrc.includes('#16a34a'), false, 'зелёный цвет должен быть заменён на #003594');
  assert.match(modalSrc, /data-sc-pos-step|dataset\.scPosStep/);
  assert.match(modalSrc, /field === 'price' \? '₽' : 'шт\.'/);
  assert.match(modalSrc, /sc-input--num/);
  assert.match(modalSrc, /nova-rainbow-hover/);
  assert.match(cssSrc, /--sc-brand:\s*#003594;/);
  assert.match(cssSrc, /--success:\s*#003594;/);
  assert.match(cssSrc, /\.sc-offer__field input\.sc-input--num/);

  const positionsSrc = fs.readFileSync(
    path.join(__dirname, '../../src/js/ui/forms/positions.js'),
    'utf8',
  );
  assert.match(positionsSrc, /class="det-link link-hidden"/);
  assert.match(positionsSrc, /onclick="openAiParseModal\(this\)"/);
});
