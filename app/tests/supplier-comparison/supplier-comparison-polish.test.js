// P2/P3-полировка модалки сравнения: фильтры позиций, компактные бейджи,
// подписи инпутов и склонения. DOM не требуется.
const test = require('node:test');
const assert = require('node:assert/strict');
require('../../src/js/core/supplier-comparison.js');
const modal = require('../../src/js/ui/modals/supplier-comparison.js');

function comparison() {
  return {
    items: [
      {
        sourceIndex: 0,
        sourceName: 'Позиция A',
        offers: [
          { id: 'a1', supplier: 'Первый', price: 100, qty: 1, contractConcluded: true },
          { id: 'a2', supplier: 'Второй', price: '', qty: 1, contractConcluded: false },
        ],
      },
      {
        sourceIndex: 1,
        sourceName: 'Позиция B',
        offers: [{ id: 'b1', supplier: 'Третий', price: '', qty: 1, contractConcluded: false }],
      },
      {
        sourceIndex: 2,
        sourceName: 'Позиция C',
        offers: [{ id: 'c1', supplier: 'Четвёртый', price: 200, qty: 1, contractConcluded: false }],
      },
    ],
  };
}

function sections() {
  return modal.buildComparisonSections(comparison(), [{ sourceIndex: 2, offerId: 'c1' }]);
}

test('pluralizeRu и positionsCountText: русские формы для 1/2/5/11/21', () => {
  const forms = ['позиция', 'позиции', 'позиций'];
  assert.equal(modal.pluralizeRu(1, forms), 'позиция');
  assert.equal(modal.pluralizeRu(2, forms), 'позиции');
  assert.equal(modal.pluralizeRu(4, forms), 'позиции');
  assert.equal(modal.pluralizeRu(5, forms), 'позиций');
  assert.equal(modal.pluralizeRu(11, forms), 'позиций');
  assert.equal(modal.pluralizeRu(21, forms), 'позиция');
  assert.equal(modal.pluralizeRu(0, forms), 'позиций');
  assert.equal(modal.pluralizeRu(3), '');
  assert.equal(modal.positionsCountText(3), '3 позиции');
  assert.equal(modal.positionsCountText(5), '5 позиций');
});

test('selectionCounterText: счётчик primary-кнопки выбора', () => {
  assert.equal(modal.selectionCounterText(2, 3), 'Подтвердить выбор · 2/3');
  assert.equal(modal.selectionCounterText(0, 0), 'Подтвердить выбор · 0/0');
});

test('inputAriaLabel: поставщик или наименование, без технического offerId', () => {
  const offer = { id: 'offer-17-3', name: 'Строп', supplier: 'ООО Ромашка' };
  assert.equal(modal.inputAriaLabel('Цена', offer), 'Цена — ООО Ромашка');
  assert.doesNotMatch(modal.inputAriaLabel('Цена', offer), /offer-17-3/);
  assert.equal(
    modal.inputAriaLabel('Количество', { id: 'offer-1', name: 'Захват', supplier: '' }),
    'Количество — Захват',
  );
  assert.equal(modal.inputAriaLabel('Ссылка', { id: 'offer-2' }), 'Ссылка — вариант');
});

test('offerBadges: максимум два бейджа, только минимум и выбор', () => {
  assert.deepEqual(modal.offerBadges({ minimum: true, selected: true }), [
    { modifier: 'sc-badge--best', text: 'Минимум' },
    { modifier: 'sc-badge--selected', text: 'Выбрано' },
  ]);
  assert.deepEqual(modal.offerBadges({ minimum: true, selected: false }), [
    { modifier: 'sc-badge--best', text: 'Минимум' },
  ]);
  assert.deepEqual(modal.offerBadges({ minimum: false, selected: true }), [
    { modifier: 'sc-badge--selected', text: 'Выбрано' },
  ]);
  const crowded = modal.offerBadges({
    minimum: true,
    selected: true,
    onlyOption: true,
    samePrice: true,
    valid: false,
  });
  assert.equal(crowded.length, 2);
  assert.deepEqual(modal.offerBadges(null), []);
});

test('contractLabel: договор подписан текстом, а не только цветом', () => {
  assert.equal(modal.contractLabel(true), 'Договор заключён');
  assert.equal(modal.contractLabel(false), 'Договор не заключён');
});

test('filterComparisonSections: все / внимания / без выбора / с договором', () => {
  const list = sections();
  assert.equal(list.length, 3);

  assert.deepEqual(
    modal.filterComparisonSections(list, 'all').map((section) => section.sourceIndex),
    [0, 1, 2],
  );
  assert.deepEqual(
    modal.filterComparisonSections(list, 'attention').map((section) => section.sourceIndex),
    [0, 1],
  );
  assert.deepEqual(
    modal.filterComparisonSections(list, 'unselected').map((section) => section.sourceIndex),
    [0, 1],
  );
  assert.deepEqual(
    modal.filterComparisonSections(list, 'contract').map((section) => section.sourceIndex),
    [0],
  );
  assert.deepEqual(
    modal.filterComparisonSections(list, 'unknown').map((section) => section.sourceIndex),
    [0, 1, 2],
  );
  assert.deepEqual(modal.filterComparisonSections(null, 'all'), []);
});

test('filterCounts: счётчики для кнопок фильтра', () => {
  assert.deepEqual(modal.filterCounts(sections()), {
    all: 3,
    attention: 2,
    unselected: 2,
    contract: 1,
  });
  assert.deepEqual(modal.filterCounts(null), {
    all: 0,
    attention: 0,
    unselected: 0,
    contract: 0,
  });
});

test('sectionMatchesFilter: выбранный невалидный вариант требует внимания', () => {
  const [first] = modal.buildComparisonSections(comparison(), [{ sourceIndex: 0, offerId: 'a2' }]);
  assert.equal(modal.sectionMatchesFilter(first, 'attention'), true);
  assert.equal(modal.sectionMatchesFilter(first, 'unselected'), false);
  assert.equal(modal.sectionMatchesFilter(first, 'contract'), true);
});

test('normalizeSectionFilter: неизвестный фильтр откатывается к «Все»', () => {
  assert.equal(modal.normalizeSectionFilter('contract'), 'contract');
  assert.equal(modal.normalizeSectionFilter('nope'), modal.DEFAULT_SECTION_FILTER);
  assert.equal(modal.normalizeSectionFilter(null), 'all');
});
