import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import worker from '../src/worker.js';

function makeEnv({ zipBody = undefined, bundle = undefined } = {}) {
  return {
    CAPTURES: {
      async get(key, type) {
        if (key === 'extension:zip') {
          if (type === 'arrayBuffer') {
            if (zipBody === null || zipBody === undefined) return null;
            if (zipBody instanceof ArrayBuffer) return zipBody;
            return new TextEncoder().encode(String(zipBody)).buffer;
          }
          return zipBody ?? null;
        }
        if (key === 'extension:bundle') {
          if (bundle === undefined) return null;
          if (type === 'json') return bundle;
          return JSON.stringify(bundle);
        }
        return null;
      },
      async put() {},
      async delete() {},
    },
  };
}

async function loadExtensionPage(search = '') {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension' + search, { method: 'GET' }),
    {},
    {},
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type') || '', /text\/html/i);
  const html = await res.text();
  const m = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(m, 'extension script should exist');
  const script = m[1];

  const elements = {
    'code-wrap': { hidden: true },
    'code-value': { textContent: '' },
    'no-code': { hidden: true },
    'ext-status': { textContent: '', className: '' },
    'extension-download-folder': { disabled: false, textContent: '', addEventListener() {} },
    'copy-chrome-extensions': { dataset: { copy: 'chrome://extensions' }, addEventListener() {} },
    'copy-chrome-shortcuts': { dataset: { copy: 'chrome://extensions/shortcuts' }, addEventListener() {} },
    'folder-status': { textContent: '', className: '' },
    'copy-status': { textContent: '', className: '' },
  };
  const document = {
    documentElement: { dataset: {} },
    getElementById(id) { return elements[id] || null; },
  };
  const handlers = {};
  const window = {
    location: { search: search || '', hash: '', origin: 'https://zakupki-proxy.example.test' },
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    showDirectoryPicker: undefined,
  };
  const MutationObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() {}
  };
  const context = {
    window,
    document,
    location: window.location,
    URL,
    URLSearchParams,
    MutationObserver,
    navigator: {},
    fetch: async () => { throw new Error('no fetch'); },
    setTimeout() {},
    console,
    Blob: globalThis.Blob,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(script, context);
  return { html, elements, window, document, handlers, context };
}

test('GET /extension?code=ABCD2345 renders install page with download link, steps and detection markers', async () => {
  const { html, elements } = await loadExtensionPage('?code=ABCD2345');

  assert.match(html, /Установить расширение/);
  assert.match(html, /href="\/extension\.zip"/);
  assert.match(html, /Скачать расширение/);
  assert.match(html, /chrome:\/\/extensions/);
  assert.match(html, /chrome:\/\/extensions\/shortcuts/);
  assert.match(html, /Ctrl\+Shift\+L/);
  assert.match(html, /Загрузить распакованное/);
  assert.match(html, /data-zakupki-extension|zakupkiExtension/);
  assert.match(html, /zakupki-extension-ready/);
  assert.match(html, /Расширение установлено/);
  assert.match(html, /Расширение не обнаружено/);
  assert.doesNotMatch(html, /<script[^>]+src=/i);

  assert.equal(elements['code-value'].textContent, 'ABCD2345');
  assert.equal(elements['code-wrap'].hidden, false);
  assert.equal(elements['no-code'].hidden, true);
});

test('GET /extension renders Chrome help link, chrome:// copy chips, and folder download button', async () => {
  const { html } = await loadExtensionPage('?code=ABCD2345');
  assert.match(html, /https:\/\/support\.google\.com\/chrome_webstore\/answer\/2664769\?hl=ru/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener"/);
  // copyable chrome:// chips/buttons
  assert.match(html, /id="copy-chrome-extensions"/);
  assert.match(html, /id="copy-chrome-shortcuts"/);
  assert.match(html, /chrome:\/\/extensions/);
  assert.match(html, /chrome:\/\/extensions\/shortcuts/);
  assert.match(html, /Копировать/);
  assert.match(html, /Chrome не разрешает открывать эти адреса со страницы/);
  // folder download
  assert.match(html, /id="extension-download-folder"/);
  assert.match(html, /Выбрать папку и скачать файлы/);
});

test('GET /extension escapes/ignores invalid code and shows instruction to open link from app', async () => {
  const { html, elements } = await loadExtensionPage('?code=%3Cscript%3Ealert(1)%3C/script%3E');
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/i);
  assert.equal(elements['code-value'].textContent, '');
  assert.equal(elements['code-wrap'].hidden, true);
  assert.equal(elements['no-code'].hidden, false);
  assert.match(html, /Откройте ссылку из приложения|из приложения/i);
});

test('GET /extension without code shows instruction to open link from app', async () => {
  const { html, elements } = await loadExtensionPage('');
  assert.match(html, /Откройте ссылку из приложения|из приложения/i);
  assert.equal(elements['code-wrap'].hidden, true);
  assert.equal(elements['no-code'].hidden, false);
});

test('GET /extension.zip returns 404 when zip is absent', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension.zip', { method: 'GET' }),
    makeEnv({ zipBody: null }),
    {},
  );
  assert.equal(res.status, 404);
});

test('GET /extension.zip returns zip bytes with attachment headers', async () => {
  const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]).buffer;
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension.zip', { method: 'GET' }),
    makeEnv({ zipBody: bytes }),
    {},
  );

  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type') || '', /application\/zip/i);
  const cd = res.headers.get('Content-Disposition') || '';
  assert.match(cd, /attachment/i);
  assert.match(cd, /zakupki-capture-extension\.zip/);
  const body = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual(Array.from(body), [0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]);
});

test('GET /extension/bundle returns 404 when bundle is absent', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/bundle', { method: 'GET' }),
    makeEnv({ bundle: undefined }),
    {},
  );
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.error, 'Extension bundle not found');
});

test('GET /extension/bundle returns exact JSON and CORS headers', async () => {
  const bundle = {
    version: '1.2.3',
    files: [
      { path: 'manifest.json', content: '{"name":"x"}' },
      { path: 'background.js', content: 'console.log(1);' },
    ],
  };
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/bundle', { method: 'GET', headers: { Origin: 'https://example.com' } }),
    makeEnv({ bundle }),
    {},
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type') || '', /application\/json/i);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  const body = await res.json();
  assert.deepEqual(body, { ok: true, version: '1.2.3', files: [
    { path: 'manifest.json', content: '{"name":"x"}' },
    { path: 'background.js', content: 'console.log(1);' },
  ] });
});

test('GET /extension/bundle filters invalid/missing path fields', async () => {
  const bundle = {
    version: '1.0.0',
    files: [
      { path: 'ok.js', content: 'ok' },
      { path: '../evil.js', content: 'bad' },
      { path: '/abs.js', content: 'bad' },
      { path: 'C:\\win.js', content: 'bad' },
      { path: '..\\evil.js', content: 'bad' },
      { content: 'missing' },
      { path: '', content: 'empty' },
      { path: 'also-ok.txt', content: 'yes' },
      null,
      'str',
    ],
  };
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/bundle', { method: 'GET' }),
    makeEnv({ bundle }),
    {},
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.files, [
    { path: 'ok.js', content: 'ok' },
    { path: 'also-ok.txt', content: 'yes' },
  ]);
});
