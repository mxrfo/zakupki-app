// P1-редизайн модалки сравнения: чистые helpers KPI-полосы, секций и
// материализации предвыбора. DOM не требуется.
const test = require('node:test');
const assert = require('node:assert/strict');
const sc = require('../../src/js/core/supplier-comparison.js');
const modal = require('../../src/js/ui/modals/supplier-comparison.js');

function offer(id, price, qty) {
  return sc.createOffer({ name: `Товар ${id}`, price, qty }, id);
}

function comparison(groups) {
  return {
    version: 1,
    purchaseId: 1,
    status: 'saved',
    updatedAt: '2026-12-14T00:00:00.000Z',
    selectedOffers: [],
    items: groups.map(([sourceIndex, offers]) => ({
      sourceIndex,
      sourceName: `Позиция ${sourceIndex}`,
      offers,
    })),
  };
}

test('summaryKpis: mode-aware набор edit/select/view', () => {
  const value = comparison([
    [0, [offer('a', 100, 1), offer('b', 50, 2)]],
    [1, [offer('c', '', 1)]],
  ]);
  const summary = modal.summaryForComparison(value, [{ sourceIndex: 0, offerId: 'b' }]);
  assert.equal(summary.positions, 2);
  assert.equal(summary.correct, 1);
  assert.equal(summary.selected, 1);
  assert.equal(summary.sumChosen, 100);
  assert.equal(summary.sumMinimum, 100);
  assert.equal(summary.potential, 0);

  const edit = modal.summaryKpis(summary, 'edit');
  assert.deepEqual(
    edit.map((kpi) => kpi.label),
    ['Корректных', 'Сумма', 'Минимум', 'Экономия'],
  );
  assert.equal(edit[0].value, '1/2');

  const select = modal.summaryKpis(summary, 'select');
  assert.deepEqual(
    select.map((kpi) => kpi.label),
    ['Выбрано', 'Сумма', 'Минимум', 'Экономия'],
  );
  assert.equal(select[0].value, '1/2');

  const view = modal.summaryKpis(summary, 'view');
  assert.deepEqual(
    view.map((kpi) => kpi.label),
    ['Сумма', 'Минимум'],
  );

  assert.match(modal.kpiText(summary, 'edit'), /Корректных: 1\/2/);
  assert.match(modal.kpiText(summary, 'select'), /Выбрано: 1\/2/);
  assert.equal(modal.summaryKpis(summary, 'unknown')[0].label, 'Выбрано');
});

test('buildComparisonSections: ровно одна секция на позицию с уникальным заголовком', () => {
  const value = comparison([
    [0, [offer('a', 100, 1), offer('b', 50, 1)]],
    [2, [offer('c', 30, 1)]],
  ]);
  const sections = modal.buildComparisonSections(value, [{ sourceIndex: 0, offerId: 'b' }]);
  assert.equal(sections.length, 2);
  assert.deepEqual(
    sections.map((section) => section.heading),
    ['Позиция 1', 'Позиция 2'],
  );
  assert.deepEqual(
    sections.map((section) => section.sourceIndex),
    [0, 2],
  );
  assert.equal(new Set(sections.map((section) => section.sourceIndex)).size, sections.length);
  assert.equal(sections[0].selectionId, 'b');
  assert.equal(sections[0].minimum, 50);
  assert.equal(sections[0].maximum, 100);
  assert.equal(sections[0].validCount, 2);
  assert.equal(sections[1].hasValid, true);
});

test('materializeSelections: предвыбор минимума попадает в состояние', () => {
  const value = comparison([
    [0, [offer('a', 100, 1), offer('b', 50, 1)]],
    [1, [offer('c', 200, 1), offer('d', 150, 1)]],
    [2, [offer('e', '', 1)]],
  ]);
  assert.deepEqual(modal.materializeSelections(value, []), [
    { sourceIndex: 0, offerId: 'b' },
    { sourceIndex: 1, offerId: 'd' },
  ]);

  const kept = modal.materializeSelections(value, [{ sourceIndex: 0, offerId: 'a' }]);
  assert.equal(kept.find((entry) => entry.sourceIndex === 0).offerId, 'a');

  const stale = modal.materializeSelections(value, [
    { sourceIndex: 0, offerId: 'missing' },
    { sourceIndex: 2, offerId: 'e' },
  ]);
  assert.equal(stale.find((entry) => entry.sourceIndex === 0).offerId, 'b');
  assert.equal(
    stale.some((entry) => entry.sourceIndex === 2),
    false,
    'позиция без валидного варианта не получает фиктивного предвыбора',
  );
});

test('actionState: одно primary-действие на режим и причина блокировки текстом', () => {
  const partial = modal.summaryForComparison(
    comparison([
      [0, [offer('a', 100, 1)]],
      [1, [offer('b', '', 1)]],
    ]),
    [],
  );
  const blocked = modal.actionState('edit', partial);
  assert.equal(blocked.label, 'Отправить экономисту');
  assert.equal(blocked.disabled, true);
  assert.match(blocked.reason, /1 из 2/);

  const validSummary = modal.summaryForComparison(comparison([[0, [offer('a', 100, 1)]]]), []);
  const ready = modal.actionState('edit', validSummary);
  assert.equal(ready.disabled, false);
  assert.equal(ready.reason, '');

  const withInvalid = modal.actionState('edit', validSummary, { invalidOffers: 2 });
  assert.equal(withInvalid.disabled, true);
  assert.match(withInvalid.reason, /2/);

  const selectIncomplete = modal.actionState('select', partial);
  assert.equal(selectIncomplete.label, 'Подтвердить выбор · 0/2');
  assert.equal(selectIncomplete.disabled, true);
  assert.match(selectIncomplete.reason, /0 из 2/);

  const completeComparison = comparison([
    [0, [offer('a', 100, 1)]],
    [1, [offer('b', 200, 1)]],
  ]);
  const selections = modal.materializeSelections(completeComparison, []);
  const complete = modal.actionState(
    'select',
    modal.summaryForComparison(completeComparison, selections),
  );
  assert.equal(complete.label, 'Подтвердить выбор · 2/2');
  assert.equal(complete.disabled, false);

  const view = modal.actionState('view', partial);
  assert.equal(view.label, 'Закрыть');
  assert.equal(view.disabled, false);
});

test('countInvalidOffers: считает только варианты с реальной ошибкой данных', () => {
  const value = comparison([
    [0, [offer('a', 100, 1), offer('b', '', 1)]],
    [1, [offer('c', 10, 0), offer('d', 10, 1)]],
  ]);
  assert.equal(modal.countInvalidOffers(value), 2);
  assert.equal(modal.countInvalidOffers(comparison([[0, [offer('ok', 1, 1)]]])), 0);
});
