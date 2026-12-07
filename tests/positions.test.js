const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('src/js/ui/forms/positions.js', 'utf8');

function loadPositionControls(cards) {
  const button = { hidden: true, textContent: '' };
  const container = {
    querySelectorAll: (selector) => (selector === '.pos-card' ? cards : []),
  };
  const context = {
    document: {
      getElementById: (id) => {
        if (id === 'btn-toggle-all-positions') return button;
        if (id === 'purchase-items-container') return container;
        return null;
      },
    },
    window: {},
  };
  vm.runInNewContext(source, context);
  return { button, context };
}

test('mass position toggle hides for up to one card and synchronizes its label', () => {
  const single = loadPositionControls([{ open: true }]);
  single.context.updateToggleAllBtnState();
  assert.equal(single.button.hidden, true);
  assert.equal(single.button.textContent, 'Свернуть все');

  const cards = [{ open: true }, { open: false }];
  const multiple = loadPositionControls(cards);
  multiple.context.updateToggleAllBtnState();
  assert.equal(multiple.button.hidden, false);
  assert.equal(multiple.button.textContent, 'Свернуть все');

  multiple.context.toggleAllPositions();
  assert.deepEqual(
    cards.map((card) => card.open),
    [false, false],
  );
  assert.equal(multiple.button.textContent, 'Развернуть все');

  multiple.context.toggleAllPositions();
  assert.deepEqual(
    cards.map((card) => card.open),
    [true, true],
  );
  assert.equal(multiple.button.textContent, 'Свернуть все');
});

test('mass position toggle hides when the list is empty', () => {
  const { button, context } = loadPositionControls([]);
  context.updateToggleAllBtnState();
  assert.equal(button.hidden, true);
  assert.equal(button.textContent, 'Развернуть все');
});
