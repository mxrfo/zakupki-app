const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sceneSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
  'utf8',
);

function extractFunction(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test('stagePagerInfo formats status and disabled state for N=0/1/2/5', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'stagePagerInfo', 'bindStagePager'), sandbox);
  // Spread переносит объект из vm-контекста в текущий realm для deepEqual.
  const info = (index, total) => ({ ...sandbox.stagePagerInfo(index, total) });

  assert.deepEqual(info(-1, 0), {
    text: '00 / 00',
    current: 0,
    total: 0,
    disabled: true,
    hidden: true,
  });
  assert.deepEqual(info(0, 1), {
    text: '01 / 01',
    current: 1,
    total: 1,
    disabled: true,
    hidden: true,
  });
  assert.deepEqual(info(0, 2), {
    text: '01 / 02',
    current: 1,
    total: 2,
    disabled: false,
    hidden: false,
  });
  assert.deepEqual(info(1, 2), {
    text: '02 / 02',
    current: 2,
    total: 2,
    disabled: false,
    hidden: false,
  });
  assert.deepEqual(info(0, 5), {
    text: '01 / 05',
    current: 1,
    total: 5,
    disabled: false,
    hidden: false,
  });
  assert.deepEqual(info(2, 5), {
    text: '03 / 05',
    current: 3,
    total: 5,
    disabled: false,
    hidden: false,
  });
  assert.deepEqual(info(4, 5), {
    text: '05 / 05',
    current: 5,
    total: 5,
    disabled: false,
    hidden: false,
  });

  // Вне диапазона: индекс обрезается, отсутствие активного слайда даёт 00.
  assert.equal(info(99, 5).text, '05 / 05');
  assert.equal(info(-1, 5).text, '00 / 05');
  assert.equal(info(-1, 5).current, 0);
});

test('updateStagePager writes status only on change and toggles hidden/disabled', () => {
  let list = [{}, {}];
  let activeIndex = 0;
  const statusWrites = [];
  let statusText = '';
  const statusEl = {};
  Object.defineProperty(statusEl, 'textContent', {
    get() {
      return statusText;
    },
    set(value) {
      statusText = value;
      statusWrites.push(value);
    },
  });
  const prevEl = { disabled: false };
  const nextEl = { disabled: false };
  const pager = { hidden: false };
  const sandbox = {
    Math,
    state: {
      pagerEl: pager,
      pagerPrevEl: prevEl,
      pagerNextEl: nextEl,
      pagerStatusEl: statusEl,
      pagerText: '',
    },
    ensureStagePager() {
      return pager;
    },
    slides() {
      return list;
    },
    activeSlide() {
      return activeIndex >= 0 ? list[activeIndex] : null;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'stagePagerInfo', 'bindStagePager'), sandbox);
  vm.runInContext(extractFunction(sceneSource, 'updateStagePager', 'updateStageMeta'), sandbox);

  sandbox.updateStagePager();
  assert.equal(statusText, '01 / 02');
  assert.equal(pager.hidden, false);
  assert.equal(prevEl.disabled, false);
  assert.equal(nextEl.disabled, false);

  sandbox.updateStagePager();
  assert.deepEqual(statusWrites, ['01 / 02'], 'unchanged status must not be rewritten');

  activeIndex = 1;
  sandbox.updateStagePager();
  assert.equal(statusText, '02 / 02');

  list = [list[0]];
  activeIndex = 0;
  sandbox.updateStagePager();
  assert.equal(statusText, '01 / 01');
  assert.equal(pager.hidden, true);
  assert.equal(prevEl.disabled, true);
  assert.equal(nextEl.disabled, true);

  list = [];
  activeIndex = -1;
  sandbox.updateStagePager();
  assert.equal(statusText, '00 / 00');
  assert.equal(pager.hidden, true);
  assert.equal(prevEl.disabled, true);
});

test('ensureStagePager builds nav between index and hint and wires step()', () => {
  const matches = (el, selector) => {
    if (selector.startsWith('#')) return el.id === selector.slice(1);
    if (selector.startsWith('.')) return el.className.split(/\s+/).includes(selector.slice(1));
    return el.tagName === selector.toUpperCase();
  };
  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.className = '';
      this.id = '';
      this.type = '';
      this.textContent = '';
      this.hidden = false;
      this.disabled = false;
      this.attrs = {};
    }
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      child.parentNode = this;
      const at = this.children.indexOf(ref);
      if (at === -1) this.children.push(child);
      else this.children.splice(at, 0, child);
      return child;
    }
    removeChild(child) {
      const at = this.children.indexOf(child);
      if (at !== -1) this.children.splice(at, 1);
      child.parentNode = null;
      return child;
    }
    querySelector(selector) {
      const find = (el) => {
        for (const child of el.children) {
          if (matches(child, selector)) return child;
          const nested = find(child);
          if (nested) return nested;
        }
        return null;
      };
      return find(this);
    }
  }

  const topEl = new FakeEl('div');
  topEl.className = 'stage-viewport__top';
  const indexEl = new FakeEl('span');
  indexEl.id = 'nova-stage-index';
  const hintEl = new FakeEl('span');
  hintEl.id = 'nova-stage-hint';
  topEl.appendChild(indexEl);
  topEl.appendChild(hintEl);

  const handlers = [];
  const steps = [];
  const sandbox = {
    Math,
    document: {
      createElement(tag) {
        return new FakeEl(tag);
      },
      querySelector(selector) {
        return selector === '.stage-viewport__top' ? topEl : null;
      },
    },
    state: {
      disposed: false,
      pagerEl: null,
      pagerPrevEl: null,
      pagerNextEl: null,
      pagerStatusEl: null,
      pagerText: '',
    },
    listen(target, type, fn) {
      handlers.push([target, type, fn]);
    },
    step(direction) {
      steps.push(direction);
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'bindStagePager', 'ensureStagePager'), sandbox);
  vm.runInContext(extractFunction(sceneSource, 'ensureStagePager', 'updateStagePager'), sandbox);

  const nav = sandbox.ensureStagePager();
  assert.ok(nav, 'pager element must be created');
  assert.equal(nav.tagName, 'NAV');
  assert.equal(nav.attrs['aria-label'], 'Пагинация закупок');
  assert.deepEqual(topEl.children, [indexEl, nav, hintEl], 'pager sits between index and hint');

  const prevEl = nav.children[0];
  const statusEl = nav.children[1];
  const nextEl = nav.children[2];
  assert.equal(nav.children.length, 3);
  assert.equal(prevEl.attrs['aria-label'], 'Предыдущая закупка');
  assert.equal(prevEl.textContent, '‹');
  assert.equal(statusEl.attrs['aria-live'], 'polite');
  assert.equal(statusEl.attrs['aria-label'], 'Календарь всех закупок');
  assert.equal(statusEl.textContent, '00 / 00');
  assert.equal(nextEl.attrs['aria-label'], 'Следующая закупка');
  assert.equal(nextEl.textContent, '›');

  const clickPrev = handlers.find(([target]) => target === prevEl);
  const clickNext = handlers.find(([target]) => target === nextEl);
  const clickCal = handlers.find(([target]) => target === statusEl);
  assert.ok(clickPrev && clickPrev[1] === 'click');
  assert.ok(clickNext && clickNext[1] === 'click');
  assert.ok(clickCal && clickCal[1] === 'click');
  clickPrev[2]();
  clickNext[2]();
  assert.deepEqual(steps, [-1, 1]);

  // Повторный вызов не дублирует DOM и обработчики.
  assert.equal(sandbox.ensureStagePager(), nav);
  assert.equal(topEl.children.length, 3);
  assert.equal(handlers.length, 3);
});
