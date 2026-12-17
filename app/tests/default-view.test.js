const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const htmlSource = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const stateSource = fs.readFileSync(path.join(root, 'src', 'js', 'core', 'state.js'), 'utf8');
const renderSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'render.js'), 'utf8');

function createClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (name) => set.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
  };
}

function extractFunction(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test('state.js задаёт список (table) главным видом по умолчанию', () => {
  const sandbox = { localStorage: { getItem: () => null } };
  vm.createContext(sandbox);
  vm.runInContext(`${stateSource}\nthis.__currentView = currentView;`, sandbox);
  assert.equal(sandbox.__currentView, 'table');
});

test('index.html открывается в списочном виде с активной кнопкой «Список»', () => {
  assert.match(htmlSource, /<body\s+class="nova-table-view">/);
  assert.match(htmlSource, /<div\s+id="app-container"\s+class="table-view">/);

  const switchMatch = htmlSource.match(/<div\s+class="view-switch"[\s\S]*?<\/div>/);
  assert.ok(switchMatch, '.view-switch must exist');
  const switchHtml = switchMatch[0];

  const buttons = [...switchHtml.matchAll(/<button\b([^>]*)>/g)].map((m) => m[1]);
  assert.equal(buttons.length, 3);

  assert.match(buttons[0], /id="view-btn-table"/);
  assert.match(buttons[0], /class="view-switch__btn active"/);

  assert.match(buttons[1], /id="view-btn-2d"/);
  assert.match(buttons[1], /class="view-switch__btn"/);

  assert.match(buttons[2], /id="view-btn-3d"/);
  assert.match(buttons[2], /class="view-switch__btn"/);
});

test('switchView корректно переключает из списка в 3D, 2D и обратно в список', () => {
  const body = { classList: createClassList(['nova-table-view']) };
  const btnTable = { classList: createClassList(['view-switch__btn', 'active']) };
  const btn2d = { classList: createClassList(['view-switch__btn']) };
  const btn3d = { classList: createClassList(['view-switch__btn']) };
  const byId = {
    'view-btn-table': btnTable,
    'view-btn-2d': btn2d,
    'view-btn-3d': btn3d,
  };

  let renderCalls = 0;
  let titleCalls = 0;
  let resizeCalls = 0;
  let syncCalls = 0;

  const sandbox = {
    localStorage: { getItem: () => null },
    document: {
      body,
      getElementById: (id) => byId[id] || null,
    },
    window: {
      NovaScene3D: {
        resize: () => {
          resizeCalls += 1;
        },
        sync: () => {
          syncCalls += 1;
        },
      },
    },
    animateSurfaceTransition: (_kind, applyFn) => applyFn(),
    updateScreenTitle: () => {
      titleCalls += 1;
    },
    render: () => {
      renderCalls += 1;
    },
  };

  const switchViewFn = extractFunction(renderSource, 'switchView', 'render');
  vm.createContext(sandbox);
  vm.runInContext(
    `${stateSource}\n${switchViewFn}\nthis.switchView = switchView;\nthis.getView = () => currentView;`,
    sandbox,
  );

  // Повторный выбор текущего вида ничего не делает
  sandbox.switchView('table');
  assert.equal(renderCalls, 0);

  // Список -> 3D
  sandbox.switchView('grid');
  assert.equal(sandbox.getView(), 'grid');
  assert.equal(body.classList.contains('nova-table-view'), false);
  assert.equal(body.classList.contains('nova-2d-view'), false);
  assert.equal(btn3d.classList.contains('active'), true);
  assert.equal(btnTable.classList.contains('active'), false);
  assert.equal(btn2d.classList.contains('active'), false);
  assert.equal(renderCalls, 1);
  assert.equal(titleCalls, 1);
  assert.equal(resizeCalls, 1);
  assert.equal(syncCalls, 1);

  // 3D -> 2D
  sandbox.switchView('2d');
  assert.equal(sandbox.getView(), '2d');
  assert.equal(body.classList.contains('nova-2d-view'), true);
  assert.equal(body.classList.contains('nova-table-view'), false);
  assert.equal(btn2d.classList.contains('active'), true);
  assert.equal(btn3d.classList.contains('active'), false);
  assert.equal(btnTable.classList.contains('active'), false);

  // 2D -> Список
  sandbox.switchView('table');
  assert.equal(sandbox.getView(), 'table');
  assert.equal(body.classList.contains('nova-table-view'), true);
  assert.equal(body.classList.contains('nova-2d-view'), false);
  assert.equal(btnTable.classList.contains('active'), true);
  assert.equal(btn2d.classList.contains('active'), false);
  assert.equal(btn3d.classList.contains('active'), false);
});
