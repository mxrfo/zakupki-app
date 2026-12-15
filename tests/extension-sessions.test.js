/* eslint-env node */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(
  require.resolve('../src/js/logic/settings/extension-sessions.js'),
  'utf8',
);

function makeEl(id) {
  return {
    id,
    textContent: '',
    innerHTML: '',
    children: [],
    style: {},
    className: '',
    hidden: false,
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
      return child;
    },
    setAttribute() {},
  };
}

function makeDocument() {
  const elements = {
    'extension-sessions-meta': makeEl('extension-sessions-meta'),
    'extension-sessions-container': makeEl('extension-sessions-container'),
  };
  return {
    elements,
    getElementById(id) {
      return elements[id] || null;
    },
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        textContent: '',
        innerHTML: '',
        children: [],
        style: {},
        className: '',
        appendChild(child) {
          this.children.push(child);
          child.parentNode = this;
          return child;
        },
        setAttribute() {},
      };
    },
  };
}

function loadSessions(overrides = {}) {
  const document = overrides.document || makeDocument();
  const fetchCalls = [];
  const fetchFn =
    overrides.fetch ||
    (async (url, opts) => {
      fetchCalls.push({ url, opts });
      return {
        ok: true,
        async json() {
          return overrides.responseJson || { ok: true, sessions: [] };
        },
      };
    });
  const sandbox = {
    window: {
      CAPTURE_BRIDGE_ORIGIN: overrides.origin || 'https://zakupki-proxy.artemgvardin1.workers.dev',
    },
    document,
    fetch: fetchFn,
    console: { debug() {}, warn() {}, error() {}, log() {} },
    setTimeout: (fn) => {
      if (overrides.runTimers) fn();
      return 1;
    },
    clearTimeout() {},
    AbortController: globalThis.AbortController,
    URL,
    Date,
    JSON,
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return { sandbox, document, fetchCalls };
}

function findByText(node, text) {
  if (!node) return null;
  if (node.textContent === text) return node;
  for (const c of node.children || []) {
    const f = findByText(c, text);
    if (f) return f;
  }
  return null;
}

function collectText(node, out = []) {
  if (!node) return out;
  if (typeof node.textContent === 'string' && node.children.length === 0)
    out.push(node.textContent);
  for (const c of node.children || []) collectText(c, out);
  return out;
}

test('renders session rows with masked code and status badge', async () => {
  const responseJson = {
    ok: true,
    sessions: [
      {
        codeMasked: 'K7••••Q4',
        userId: '42',
        userName: 'Ivan Petrov',
        portal: 'p.bitrix24.ru',
        appLastSeen: 1700000000000,
        installIdShort: 'install-',
        extensionVersion: '0.1.0',
        extensionLastSeen: 1700000001000,
        active: true,
      },
    ],
  };
  const { sandbox, document, fetchCalls } = loadSessions({ responseJson });
  await sandbox.window.renderExtensionSessions();

  assert.equal(fetchCalls.length, 1);
  assert.match(fetchCalls[0].url, /\/relay\/sessions$/);
  assert.equal(fetchCalls[0].opts.method, 'POST');

  const container = document.getElementById('extension-sessions-container');
  assert.ok(findByText(container, 'K7••••Q4'));
  assert.ok(findByText(container, 'Ivan Petrov (42)'));
  assert.ok(findByText(container, 'p.bitrix24.ru'));
  assert.ok(findByText(container, 'активна'));
  const meta = document.getElementById('extension-sessions-meta');
  assert.match(meta.textContent, /1/);
});

test('empty state', async () => {
  const { sandbox, document } = loadSessions({ responseJson: { ok: true, sessions: [] } });
  await sandbox.window.renderExtensionSessions();
  const container = document.getElementById('extension-sessions-container');
  const texts = collectText(container);
  assert.ok(texts.some((t) => t.includes('Пока нет данных о сессиях')));
});

test('error state does not throw', async () => {
  const { sandbox, document } = loadSessions({
    fetch: async () => {
      throw new Error('net');
    },
  });
  await assert.doesNotReject(() => sandbox.window.renderExtensionSessions());
  const container = document.getElementById('extension-sessions-container');
  const texts = collectText(container);
  assert.ok(texts.some((t) => t.includes('Не удалось загрузить сессии')));
  const meta = document.getElementById('extension-sessions-meta');
  assert.match(meta.textContent, /Ошибка/);
});

test('refreshExtensionSessions re-fetches', async () => {
  let calls = 0;
  const { sandbox } = loadSessions({
    fetch: async () => {
      calls++;
      return {
        ok: true,
        async json() {
          return { ok: true, sessions: [] };
        },
      };
    },
  });
  await sandbox.window.renderExtensionSessions();
  await sandbox.window.refreshExtensionSessions();
  assert.equal(calls, 2);
});

test('server data is rendered as text, not HTML', async () => {
  const payload = '<img src=x onerror=alert(1)>';
  const responseJson = {
    ok: true,
    sessions: [
      {
        codeMasked: payload,
        userId: '1',
        userName: payload,
        portal: payload,
        appLastSeen: 1700000000000,
        installIdShort: payload,
        extensionVersion: payload,
        extensionLastSeen: 1700000001000,
        active: false,
      },
    ],
  };
  const document = makeDocument();
  const container = document.getElementById('extension-sessions-container');
  // track innerHTML assignments containing payload
  let innerHTMLPayloadSet = false;
  Object.defineProperty(container, 'innerHTML', {
    get() {
      return this._html || '';
    },
    set(v) {
      this._html = v;
      if (String(v).includes('<img')) innerHTMLPayloadSet = true;
      this.children = [];
    },
    configurable: true,
  });
  const { sandbox } = loadSessions({ document, responseJson });
  await sandbox.window.renderExtensionSessions();

  assert.equal(innerHTMLPayloadSet, false);
  assert.ok(findByText(container, payload));
  // no img element created
  const stack = [container];
  while (stack.length) {
    const n = stack.pop();
    assert.notEqual((n.tagName || '').toLowerCase(), 'img');
    for (const c of n.children || []) stack.push(c);
  }
});
