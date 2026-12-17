const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const cssSource = fs.readFileSync(path.join(root, 'src', 'css', 'drawer.css'), 'utf8');
const cardsSource = fs.readFileSync(path.join(root, 'src', 'css', 'cards.css'), 'utf8');
const viewSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'modals', 'view.js'), 'utf8');
const dataSource = fs.readFileSync(
  path.join(root, 'src', 'js', 'ui', 'nova-port', 'data.js'),
  'utf8',
);

function loadNovaData() {
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(dataSource, sandbox);
  return sandbox.window.NovaData;
}

function cssRuleBlocks(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)[ \\t]*${escaped}[ \\t]*\\{([^}]*)\\}`, 'g');
  const blocks = [];
  let match = re.exec(source);
  while (match) {
    blocks.push(match[1]);
    match = re.exec(source);
  }
  return blocks;
}

function declarations(block) {
  const map = {};
  block
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((part) => {
      const colon = part.indexOf(':');
      if (colon < 0) return;
      map[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
    });
  return map;
}

function firstDeclarations(source, selector) {
  const blocks = cssRuleBlocks(source, selector);
  assert.ok(blocks.length >= 1, `${selector} must exist`);
  const decl = declarations(blocks[0]);
  return Object.fromEntries(
    Object.entries(decl).map(([key, value]) => [
      key,
      value.replaceAll('--pc-stage-color', '--stage-color'),
    ]),
  );
}

function extractFunction(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test('#view-actions остаётся одним горизонтальным рядом без переноса', () => {
  const blocks = cssRuleBlocks(cssSource, '.purchase-modal__actions');
  assert.ok(blocks.length >= 1, '.purchase-modal__actions must be styled');

  const base = declarations(blocks[0]);
  assert.equal(base.display, 'flex');
  assert.equal(base['flex-wrap'], 'nowrap');
  assert.equal(base['flex-direction'], undefined);
  assert.equal(base['grid-template-columns'], undefined);
  assert.equal(base['min-width'], '0');
  assert.match(base['overflow-x'] || '', /^(auto|scroll)$/);

  blocks.forEach((block) => {
    const decl = declarations(block);
    assert.notEqual(decl['flex-wrap'], 'wrap', 'actions must never wrap to a second row');
    assert.notEqual(decl['flex-direction'], 'column', 'actions must never stack vertically');
    assert.notEqual(decl.display, 'grid', 'actions must not switch to a grid');
  });
});

test('кнопки drawer-action не сжимаются и не растягиваются на мобиле', () => {
  const blocks = cssRuleBlocks(cssSource, '.drawer-action');
  assert.ok(blocks.length >= 1, '.drawer-action must be styled');

  const base = declarations(blocks[0]);
  assert.equal(base.flex, '0 0 auto');
  assert.equal(base['white-space'], 'nowrap');

  const mobileBlocks = cssRuleBlocks(cssSource, '.purchase-modal__actions .drawer-action');
  assert.ok(mobileBlocks.length >= 1, 'mobile touch-size rule must exist');
  mobileBlocks.forEach((block) => {
    const decl = declarations(block);
    assert.notEqual(
      decl.flex,
      '1 1 auto',
      'mobile must not let buttons shrink into unreadable text',
    );
    assert.ok(decl['min-height'], 'mobile touch target height must be kept');
  });
});

test('все тона drawer-action определены в CSS', () => {
  const allowed = new Set(['info', 'approve', 'rework', 'reject', 'stage', 'stage-quiet']);
  const toneRe = /add\(\s*'[^']*',\s*'[^']*',\s*'[^']*',\s*'([^']+)'/g;
  const used = new Set();
  let match = toneRe.exec(dataSource);
  while (match) {
    used.add(match[1]);
    match = toneRe.exec(dataSource);
  }
  assert.ok(used.size > 0, 'renderViewActions must declare tones');
  used.forEach((tone) => {
    assert.ok(allowed.has(tone), `unexpected tone ${tone}`);
    assert.match(cssSource, new RegExp(`\\.drawer-action--${tone}(?![\\w-])`));
  });
});

test('порядок действий повторяет слоты 3D-дока (единая модель NovaData)', () => {
  const nova = loadNovaData();

  const actions = [
    { key: 'send_to_rework' },
    { key: 'compare_view' },
    { key: 'reject_terms' },
    { key: 'approve_terms' },
    { key: 'process_invoice' },
    { key: 'compare_edit' },
    { key: 'reject_invoice' },
    { key: 'manage_delivery' },
  ];
  const ordered = Array.from(nova.orderPurchaseActions(actions, 'approve_terms'), (a) => a.key);

  assert.deepEqual(ordered, [
    'approve_terms',
    'compare_view',
    'compare_edit',
    'send_to_rework',
    'reject_terms',
    'reject_invoice',
    'process_invoice',
    'manage_delivery',
  ]);

  // Главное действие дока всегда первое, даже если его слот ниже по рангу.
  const primaryFirst = Array.from(
    nova.orderPurchaseActions(actions, 'process_invoice'),
    (a) => a.key,
  );
  assert.equal(primaryFirst[0], 'process_invoice');
});

test('renderViewActions рендерит все действия в единственный контейнер', () => {
  const body = extractFunction(viewSource, 'renderViewActions', 'renderStageRoute');

  assert.match(body, /const box = document\.getElementById\('view-actions'\)/);
  assert.equal(
    (body.match(/box\.innerHTML\s*=/g) || []).length,
    1,
    'only one container is written',
  );
  assert.match(body, /buildPurchaseActions\(item,/);
  assert.match(body, /splitPurchaseActions\(actions\)/);
  assert.match(
    body,
    /box\.innerHTML = split\.inline\.map\(buttonHtml\)\.join\(''\) \+ overflowHtml/,
  );
  assert.match(body, /<button class="drawer-action/);
  assert.match(body, /type="button"/);
  assert.match(body, /data-action-key=/);
  assert.match(body, /<span>\$\{escapeHtml\(action\.label\)\}<\/span>/);
  assert.match(body, /drawer-overflow-trigger/);
});

test('drawer-action повторяет ключевые свойства кнопки 2D-карточки', () => {
  const drawer = firstDeclarations(cssSource, '.drawer-action');

  // Блок карточки задан комбинированным селектором (.btn, .btn-sm) — берём его по второй части.
  const marker = '.purchase-card__actions .btn-sm {';
  const start = cardsSource.indexOf(marker);
  assert.notEqual(start, -1, 'purchase-card actions base rule must exist');
  const open = cardsSource.indexOf('{', start);
  const close = cardsSource.indexOf('}', open);
  const card = declarations(cardsSource.slice(open + 1, close));

  ['height', 'padding', 'font-size', 'letter-spacing'].forEach((prop) => {
    assert.equal(drawer[prop], card[prop], `${prop} must match the 2D card button`);
  });
  // У карточки рамка задана border-color поверх .btn, у drawer — shorthand border.
  assert.equal(drawer.border, `1px solid ${card['border-color']}`);
  assert.equal(drawer.height, '36px');
  assert.equal(drawer.padding, '0 12px');
  assert.equal(drawer['font-size'], '11px');
  assert.equal(drawer.border, '1px solid var(--line-strong)');
  assert.equal(drawer.background, 'transparent');
  assert.equal(drawer.color, 'var(--ink)');
  assert.equal(drawer['font-family'], 'var(--font-mono)');
  assert.equal(drawer['font-weight'], '500');
  assert.equal(drawer['text-transform'], 'uppercase');

  const trigger = firstDeclarations(cssSource, '.drawer-actions__trigger');
  assert.equal(trigger.height, '36px');
  assert.equal(trigger.width, '36px');
});

test('тона drawer-action повторяют тона кнопки карточки', () => {
  const suffixes = ['', ' svg', ':hover', ':hover svg'];
  const pairs = [
    ['info', 'info', [' svg', ':hover', ':hover svg']],
    ['approve', 'approve', [' svg', ':hover', ':hover svg']],
    ['rework', 'rework', [' svg', ':hover', ':hover svg']],
    ['reject', 'danger', [' svg', ':hover', ':hover svg']],
    ['stage', 'stage', suffixes],
    ['stage-quiet', 'stage-soft', suffixes],
  ];
  pairs.forEach(([drawerTone, cardTone, usedSuffixes]) => {
    usedSuffixes.forEach((suffix) => {
      assert.deepEqual(
        firstDeclarations(cssSource, `.drawer-action--${drawerTone}${suffix}`),
        firstDeclarations(
          cardsSource,
          `.purchase-card__actions .purchase-card__btn--${cardTone}${suffix}`,
        ),
        `${drawerTone}${suffix} must match card tone ${cardTone}${suffix}`,
      );
    });
  });
});

test('drawer-action--primary без заливки и с нейтральной рамкой в покое', () => {
  const blocks = cssRuleBlocks(cssSource, '.drawer-action--primary');
  assert.equal(blocks.length, 1, 'exactly one plain .drawer-action--primary rule');
  const decl = declarations(blocks[0]);
  assert.equal(decl['border-color'], 'var(--line-strong)');
  assert.notEqual(decl['border-color'], 'var(--ink)');
  assert.equal(decl.background, undefined, 'primary must not fill the background');
  assert.equal(decl['background-color'], undefined);
  assert.equal(decl.color, undefined, 'primary text stays the tone/base ink color');
  assert.doesNotMatch(cssSource, /\.drawer-action--primary:hover/);
  assert.doesNotMatch(cssSource, /\.drawer-action--primary[^{]*svg/);
});

test('детализация обёрнута в отдельный блок с рамкой, фоном и паддингом', () => {
  const decl = firstDeclarations(cssSource, '.pm-details');
  assert.equal(decl.border, '1px solid var(--line)');
  assert.equal(decl.background, 'var(--surface)');
  assert.equal(decl.padding, '12px');
  assert.match(viewSource, /<section class="pm-section pm-details"/);
});

test('2D-карточка переносит кнопки действий без горизонтального скролла и обрезки', () => {
  const row = firstDeclarations(cardsSource, '.purchase-card__actions');
  const main = firstDeclarations(cardsSource, '.purchase-card__actions-main');
  assert.equal(row['flex-wrap'], 'wrap');
  assert.equal(main['flex-wrap'], 'wrap');
  assert.equal(main['overflow-x'], undefined);
});

test('drawer: единый фон семантических кнопок, без дубля счёта и без счётчика 03/04', () => {
  assert.equal(firstDeclarations(cssSource, '.drawer-action').background, 'transparent');
  assert.equal(firstDeclarations(cssSource, '.drawer-action--stage').background, 'transparent');
  assert.equal(
    firstDeclarations(cssSource, '.drawer-action--stage-quiet').background,
    'transparent',
  );
  const actionsBody = extractFunction(viewSource, 'renderViewActions', 'renderStageRoute');
  assert.match(actionsBody, /invoiceUrl:\s*''/);
  assert.doesNotMatch(viewSource, /function ensureViewHeaderNav/);
});
