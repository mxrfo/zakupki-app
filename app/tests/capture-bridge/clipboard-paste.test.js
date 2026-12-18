const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const bridgeSource = fs.readFileSync(
  require.resolve('../../src/js/ui/parsers/capture-bridge.js'),
  'utf8',
);

function makeCard(initial = {}) {
  const fields = {
    '.det-name': { value: initial.name || '' },
    '.det-price': { value: initial.price || '' },
    '.det-supplier': { value: initial.supplier || '' },
    '.det-link': { value: initial.link || '' },
    '.det-article': { value: initial.article || '' },
  };
  return {
    dataset: { ...(initial.dataset || {}) },
    attrs: {},
    parentNode: null,
    querySelector(sel) {
      return fields[sel] || null;
    },
    setAttribute(name, val) {
      this.attrs[name] = val;
    },
    getAttribute(name) {
      return this.attrs[name] || null;
    },
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    },
  };
}

function makeContainer(cardSelector, initialCards = []) {
  const cards = [...initialCards];
  cards.forEach((c) => {
    c.parentNode = null;
  });
  const container = {
    querySelector(sel) {
      if (sel === `${cardSelector}:last-child`) return cards[cards.length - 1] || null;
      const m = sel.match(/^\[data-capture-id="(.+)"\]$/);
      if (m) {
        return (
          cards.find(
            (c) =>
              (c.dataset && c.dataset.captureId === m[1]) || c.attrs?.['data-capture-id'] === m[1],
          ) || null
        );
      }
      return null;
    },
    querySelectorAll(sel) {
      if (sel === cardSelector) return cards.slice();
      return [];
    },
    appendChild(el) {
      el.parentNode = container;
      cards.push(el);
      return el;
    },
    removeChild(el) {
      const idx = cards.indexOf(el);
      if (idx >= 0) cards.splice(idx, 1);
      el.parentNode = null;
    },
    _cards: cards,
  };
  cards.forEach((c) => {
    c.parentNode = container;
  });
  return container;
}

function makeInlineEl(tag) {
  const listeners = {};
  return {
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    type: '',
    placeholder: '',
    children: [],
    parentNode: null,
    focused: false,
    attrs: {},
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
      child.parentNode = null;
    },
    addEventListener(name, fn) {
      (listeners[name] ||= []).push(fn);
    },
    focus() {
      this.focused = true;
    },
    _listeners: listeners,
  };
}

function loadPasteHarness(overrides = {}) {
  const toasts = [];
  const createAdds = [];
  const dataAdds = [];
  let calcCalls = 0;
  let shortDescCalls = 0;
  let scopeCalls = 0;
  let dataTotalsCalls = 0;

  const createContainer = overrides.createContainer || makeContainer('.pos-card', [makeCard()]);
  const dataContainer = overrides.dataContainer || makeContainer('.data-pos-card', [makeCard()]);

  const pasteBtnHost = makeInlineEl('span');
  const pasteBtn = makeInlineEl('button');
  pasteBtn.id = 'capture-bridge-paste';
  pasteBtnHost.appendChild(pasteBtn);

  const elements = {
    'purchase-items-container': createContainer,
    'data-detail-tbody': dataContainer,
    'capture-bridge-paste': pasteBtn,
  };
  let inlineEl = null;

  const document = {
    readyState: 'loading',
    body: makeInlineEl('body'),
    getElementById(id) {
      if (id === 'capture-paste-inline') return inlineEl;
      return elements[id] || null;
    },
    createElement(tag) {
      const el = makeInlineEl(tag);
      const origAppend = el.appendChild.bind(el);
      el.appendChild = (child) => {
        if (child.id === 'capture-paste-inline') inlineEl = child;
        return origAppend(child);
      };
      return el;
    },
    addEventListener() {},
    querySelector() {
      return null;
    },
  };
  const origHostAppend = pasteBtnHost.appendChild.bind(pasteBtnHost);
  pasteBtnHost.appendChild = (child) => {
    if (child.id === 'capture-paste-inline') inlineEl = child;
    return origHostAppend(child);
  };

  const sandbox = {
    window: {},
    document,
    navigator: overrides.navigator || {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console: { debug() {}, warn() {}, error() {}, log() {} },
    URL,
    Date,
    Math,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Promise,
    Uint8Array,
    atob,
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    addDetailRow(mapped) {
      createAdds.push(mapped);
      createContainer.appendChild(makeCard(mapped));
    },
    calculateAllTotals() {
      calcCalls += 1;
    },
    maybeAutoFillShortDesc() {
      shortDescCalls += 1;
    },
    syncPositionScopeView() {
      scopeCalls += 1;
    },
    renderEmptyState() {},
    showToast(msg, kind) {
      toasts.push({ msg, kind });
    },
  };
  sandbox.window = sandbox;
  sandbox.window.isDataDetailRowFilled = (card) => {
    const n = card.querySelector('.det-name');
    return !!(n && n.value);
  };
  sandbox.window.addDataDetailRow = (mapped) => {
    dataAdds.push(mapped);
    dataContainer.appendChild(makeCard(mapped));
  };
  sandbox.window.syncDataDetailTotals = () => {
    dataTotalsCalls += 1;
  };

  vm.createContext(sandbox);
  vm.runInContext(bridgeSource, sandbox);

  return {
    w: sandbox.window,
    createContainer,
    dataContainer,
    createAdds,
    dataAdds,
    toasts,
    pasteBtnHost,
    getCounts: () => ({ calcCalls, shortDescCalls, scopeCalls, dataTotalsCalls }),
    getInlineEl: () => inlineEl,
  };
}

test('parseClipboardCapturePayload parses basket, single capture, bare product, and ignores non-capture text', () => {
  const { w } = loadPasteHarness();

  const basket = w.parseClipboardCapturePayload(
    JSON.stringify({
      zakupkiCapture: 1,
      items: [
        {
          id: 'cap-1',
          ts: 1700000000000,
          sourceUrl: 'https://www.ozon.ru/product/111/',
          product: {
            name: 'Кресло',
            price: 8500,
            priceDiscounted: 7900,
            marketplace: 'Ozon',
            article: '111',
          },
        },
        {
          id: 'cap-2',
          ts: 1700000001000,
          sourceUrl: 'https://www.wildberries.ru/catalog/222/detail.aspx',
          product: { name: 'Стол', price: 12000, marketplace: 'Wildberries', article: '222' },
        },
      ],
    }),
  );
  assert.equal(basket.length, 2);
  assert.equal(basket[0].id, 'cap-1');
  assert.equal(basket[1].product.name, 'Стол');

  const bare = w.parseClipboardCapturePayload(
    JSON.stringify({ name: 'Принтер HP', price: 19900, supplier: 'DNS' }),
  );
  assert.equal(bare.length, 1);
  assert.equal(bare[0].product.name, 'Принтер HP');
  assert.equal(bare[0].sourceUrl, '');

  assert.equal(w.parseClipboardCapturePayload('https://www.ozon.ru/product/111/'), null);
  assert.equal(w.parseClipboardCapturePayload('Карандаш\t10\t50'), null);
  assert.equal(w.parseClipboardCapturePayload('{"foo":"bar"}'), null);
});

test('applyPastedCapturesToCreateModal replaces empty starter card, adds N rows, and skips duplicates', () => {
  const h = loadPasteHarness();
  const captures = h.w.parseClipboardCapturePayload(
    JSON.stringify({
      zakupkiCapture: 1,
      items: [
        {
          id: 'c1',
          ts: 1000,
          sourceUrl: 'https://www.ozon.ru/product/1/',
          product: {
            name: 'Товар 1',
            price: 100,
            priceDiscounted: 90,
            marketplace: 'Ozon',
            article: '1',
          },
        },
        {
          id: 'c2',
          ts: 2000,
          sourceUrl: 'https://www.ozon.ru/product/2/',
          product: { name: 'Товар 2', price: 250, marketplace: 'Ozon', article: '2' },
        },
      ],
    }),
  );

  const r1 = h.w.applyPastedCapturesToCreateModal(captures);
  assert.deepEqual({ ...r1 }, { added: 2, skipped: 0 });
  assert.equal(h.createContainer._cards.length, 2);
  assert.equal(h.createAdds[0].name, 'Товар 1');
  assert.equal(h.createAdds[0].note, 'Цена со скидкой: 90 ₽');
  assert.equal(h.getCounts().calcCalls, 1);
  assert.equal(h.getCounts().shortDescCalls, 1);
  assert.equal(h.getCounts().scopeCalls, 1);
  assert.match(h.toasts[0].msg, /2/);

  const r2 = h.w.applyPastedCapturesToCreateModal(captures);
  assert.deepEqual({ ...r2 }, { added: 0, skipped: 2 });
  assert.equal(h.createContainer._cards.length, 2);
});

test('applyPastedCapturesToDataModal populates data modal positions and recalculates totals', () => {
  const h = loadPasteHarness();
  const captures = h.w.parseClipboardCapturePayload(
    JSON.stringify({
      zakupkiCapture: 1,
      items: [
        {
          id: 'd1',
          ts: 1000,
          sourceUrl: 'https://www.wildberries.ru/catalog/99/detail.aspx',
          product: { name: 'Бумага А4', price: 420, marketplace: 'Wildberries', article: '99' },
        },
      ],
    }),
  );
  const res = h.w.applyPastedCapturesToDataModal(captures);
  assert.deepEqual({ ...res }, { added: 1, skipped: 0 });
  assert.equal(h.dataContainer._cards.length, 1);
  assert.equal(h.getCounts().dataTotalsCalls, 1);
});

test('pasteCaptureFromClipboardOrPrompt opens inline Ctrl+V prompt when clipboard.readText is blocked (Bitrix24 Desktop)', async () => {
  const h = loadPasteHarness({
    navigator: {
      clipboard: {
        readText() {
          return Promise.reject(new Error('NotAllowedError'));
        },
      },
    },
  });

  const ok = await h.w.pasteCaptureFromClipboardOrPrompt('create');
  assert.equal(ok, false);
  const inline = h.getInlineEl();
  assert.ok(inline, 'inline paste prompt created');
  const inp = inline.children[0];
  assert.equal(inp.focused, true);

  let prevented = false;
  inp._listeners.paste[0]({
    clipboardData: {
      getData: () =>
        JSON.stringify({
          zakupkiCapture: 1,
          items: [
            {
              id: 'p1',
              ts: 1000,
              sourceUrl: 'https://www.ozon.ru/product/77/',
              product: { name: 'Монитор', price: 15000, marketplace: 'Ozon' },
            },
          ],
        }),
    },
    preventDefault() {
      prevented = true;
    },
  });

  assert.equal(prevented, true);
  assert.equal(h.createAdds.length, 1);
  assert.equal(h.createAdds[0].name, 'Монитор');
});

test('install modal avoids target=_blank chrome:// link and buildBrowserInstallerHtml supports Yandex, Opera, Firefox, Chrome', () => {
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '../../src/index.html'), 'utf8');
  assert.equal(/<a[^>]+href="chrome:\/\/extensions"/i.test(html), false);
  assert.ok(html.includes('id="ext-install-open-browser"'));
  assert.ok(html.includes('id="ext-install-download-firefox"'));
  assert.ok(html.includes('data-copy-ext-url="browser://extensions"'));
  assert.ok(html.includes('data-copy-ext-url="opera://extensions"'));
  assert.ok(html.includes('data-copy-ext-url="about:debugging#/runtime/this-firefox"'));

  const h = loadPasteHarness();
  const installer = h.w.buildBrowserInstallerHtml({
    version: '0.2.0',
    zipBase64: 'UEsDBBQAAAA=',
    firefoxZipBase64: 'UEsDBBQAAAA=',
    files: [
      { path: 'manifest.json', content: '{}' },
      { path: 'icons/icon16.png', content: 'iVBORw0KGgo=', encoding: 'base64' },
    ],
  });
  assert.match(installer, /Яндекс Браузер/);
  assert.match(installer, /browser:\/\/extensions/);
  assert.match(installer, /opera:\/\/extensions/);
  assert.match(installer, /about:debugging#\/runtime\/this-firefox/);
  assert.match(installer, /icons\/icon16\.png/);
  assert.match(installer, /encoding\s*===\s*"base64"/);
});

test('downloadEmbeddedExtensionToFolder writes binary base64 icons into nested directory', async () => {
  const written = new Map();
  const makeDir = (prefix) => ({
    async getDirectoryHandle(name) {
      return makeDir(prefix ? `${prefix}/${name}` : name);
    },
    async getFileHandle(name) {
      const fullPath = prefix ? `${prefix}/${name}` : name;
      return {
        async createWritable() {
          return {
            async write(data) {
              written.set(fullPath, data);
            },
            async close() {},
          };
        },
      };
    },
  });

  const h = loadPasteHarness();
  h.w.showDirectoryPicker = async () => makeDir('');
  h.w.__ZAKUPKI_EXT_BUNDLE = {
    version: '0.2.0',
    files: [
      { path: 'manifest.json', content: '{}' },
      { path: 'icons/icon16.png', content: 'iVBORw0KGgo=', encoding: 'base64' },
    ],
  };

  const res = await h.w.downloadEmbeddedExtensionToFolder();
  assert.equal(res?.ok, true);
  assert.equal(res?.written, 2);
  assert.equal(res?.folder, 'zakupki-capture');
  assert.equal(written.get('zakupki-capture/manifest.json'), '{}');
  const iconBytes = written.get('zakupki-capture/icons/icon16.png');
  assert.ok(ArrayBuffer.isView(iconBytes));
  assert.deepEqual(Array.from(iconBytes.slice(0, 4)), [0x89, 0x50, 0x4e, 0x47]);
});
