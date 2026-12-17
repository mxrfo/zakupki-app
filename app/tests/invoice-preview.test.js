const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

const moduleSource = read('src', 'js', 'ui', 'modals', 'invoice-preview.js');
const utilsSource = read('src', 'js', 'core', 'utils.js');
const indexHtml = read('src', 'index.html');

const PDF = Uint8Array.from(Buffer.from('%PDF-1.7\n%test'));
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const FRESH = 'https://portal.bitrix24.ru/rest/getFile.json?auth=fresh';
const STALE = 'https://portal.bitrix24.ru/rest/getFile.json?auth=stale';

function loadCore({ fetchImpl, refreshInfo, item } = {}) {
  const calls = [];
  const sandbox = {
    console,
    URL,
    Uint8Array,
    AbortController,
    setTimeout,
    clearTimeout,
    Response,
    document: { readyState: 'complete', addEventListener() {}, getElementById: () => null },
    actualFields: { fileInvoice: 'FILE' },
    ENTITY_TYPE_ID: 1072,
    isSafeHttpUrl: (u) => /^https:\/\//.test(String(u)),
    items: [
      item || {
        id: 5,
        FILE: [{ id: 1, url: 'https://portal.bitrix24.ru/ajax.php', urlMachine: STALE }],
      },
    ],
    fetch: async (url, init) => {
      calls.push({ url, init });
      return fetchImpl(url, init, calls.length);
    },
    bx24CallWithTimeout: (method, params, cb) => {
      calls.push({ method, params });
      cb({
        error: () => false,
        data: () => ({
          item: {
            FILE: [{ id: 1, url: 'https://portal.bitrix24.ru/ajax.php', urlMachine: refreshInfo }],
          },
        }),
      });
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    utilsSource.slice(
      utilsSource.indexOf('function getFileInfo'),
      utilsSource.indexOf('// Парсинг числовых'),
    ),
    sandbox,
  );
  vm.runInContext(moduleSource, sandbox);
  return { core: sandbox.window.InvoicePreviewCore, calls, sandbox };
}

test('sniffInvoiceFile определяет PDF и картинки по сигнатуре, а не по имени', () => {
  const { core } = loadCore();
  assert.deepEqual({ ...core.sniffInvoiceFile(PDF) }, { kind: 'pdf', mime: 'application/pdf' });
  assert.equal(core.sniffInvoiceFile(PNG).mime, 'image/png');
  assert.equal(core.sniffInvoiceFile(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])).mime, 'image/jpeg');
  assert.equal(core.sniffInvoiceFile(Uint8Array.from(Buffer.from('GIF89a'))).mime, 'image/gif');
  const webp = Uint8Array.from(Buffer.from('RIFF\0\0\0\0WEBPVP8 '));
  assert.equal(core.sniffInvoiceFile(webp).mime, 'image/webp');
  // PDF с мусором перед заголовком (допустимо до 1 КБ)
  const junk = Uint8Array.from(Buffer.from('\n\n  junk %PDF-1.4 body'));
  assert.equal(core.sniffInvoiceFile(junk).kind, 'pdf');
  // HTML/XLSX/текст — «other», в браузере не показываем
  assert.equal(core.sniffInvoiceFile(Uint8Array.from(Buffer.from('<html><script>'))).kind, 'other');
  assert.equal(core.sniffInvoiceFile(Uint8Array.from([0x50, 0x4b, 0x03, 0x04])).kind, 'other');
  assert.equal(core.sniffInvoiceFile(new Uint8Array(0)).kind, 'other');
});

test('invoiceFileName подставляет расширение по содержимому и чистит символы', () => {
  const { core } = loadCore();
  assert.equal(core.invoiceFileName('Счёт 15', 'application/pdf'), 'Счёт 15.pdf');
  assert.equal(core.invoiceFileName('scan.PDF', 'application/pdf'), 'scan.PDF');
  assert.equal(core.invoiceFileName('photo.jpeg', 'image/jpeg'), 'photo.jpeg');
  assert.equal(core.invoiceFileName('a/b:c.png', 'image/png'), 'a_b_c.png');
  assert.equal(core.invoiceFileName('', 'image/png'), 'Счёт.png');
  assert.equal(core.invoiceFileName('doc.xlsx', 'application/octet-stream'), 'doc.xlsx');
});

test('getFileInfo отдаёт urlMachine для просмотра', () => {
  const { sandbox } = loadCore();
  const info = sandbox.getFileInfo(
    {
      FILE: [{ id: 9, url: 'https://p.bitrix24.ru/a', urlMachine: 'https://p.bitrix24.ru/rest/x' }],
    },
    'FILE',
  );
  assert.equal(info.url, 'https://p.bitrix24.ru/a');
  assert.equal(info.urlMachine, 'https://p.bitrix24.ru/rest/x');
  assert.equal(info.id, 9);
});

test('loadInvoice: прямая загрузка без Worker, если Битрикс24 отдаёт файл', async () => {
  const { core, calls } = loadCore({
    fetchImpl: async () =>
      new Response(PDF, { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
  });
  const { buffer } = await core.loadInvoice(5);
  assert.equal(buffer.byteLength, PDF.length);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, STALE);
  assert.equal(calls[0].init.credentials, 'omit');
});

test('loadInvoice: при CORS-блокировке идёт через Worker /invoice-file', async () => {
  const { core, calls } = loadCore({
    fetchImpl: async (url) => {
      if (url === STALE) throw new TypeError('Failed to fetch');
      return new Response(PNG, { status: 200, headers: { 'Content-Type': 'image/png' } });
    },
  });
  const { buffer } = await core.loadInvoice(5);
  assert.equal(buffer.byteLength, PNG.length);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /\/invoice-file$/);
  assert.equal(calls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].init.body), { url: STALE });
});

test('loadInvoice: токен устарел (403) → crm.item.get даёт свежую ссылку → повтор', async () => {
  const { core, calls } = loadCore({
    refreshInfo: FRESH,
    fetchImpl: async (url) =>
      url === STALE
        ? new Response('no', { status: 403 })
        : new Response(PDF, { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
  });
  const { buffer, info } = await core.loadInvoice(5);
  assert.equal(buffer.byteLength, PDF.length);
  assert.equal(info.urlMachine, FRESH);
  assert.ok(calls.some((c) => c.method === 'crm.item.get' && c.params.id === 5));
  assert.equal(calls[calls.length - 1].url, FRESH);
});

test('loadInvoice: JSON-ошибка Битрикс24 вместо файла не показывается как счёт', async () => {
  const { core } = loadCore({
    refreshInfo: STALE,
    fetchImpl: async () =>
      new Response('{"error":"expired_token"}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  await assert.rejects(() => core.loadInvoice(5));
});

test('loadInvoice: понятная ошибка, если и прямой путь, и Worker недоступны', async () => {
  const { core } = loadCore({
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  await assert.rejects(() => core.loadInvoice(5), /недоступен/);
});

test('loadInvoice: нет файла или нет urlMachine — финальная ошибка без сетевых запросов', async () => {
  const noFile = loadCore({ item: { id: 5 }, fetchImpl: async () => new Response('x') });
  await assert.rejects(() => noFile.core.loadInvoice(5), /не прикреплён/);
  assert.equal(noFile.calls.length, 0);

  const noMachine = loadCore({
    item: { id: 5, FILE: [{ id: 1, url: 'https://p.bitrix24.ru/a' }] },
    fetchImpl: async () => new Response('x'),
  });
  await assert.rejects(() => noMachine.core.loadInvoice(5), /нет ссылки/);
  assert.equal(noMachine.calls.length, 0);
});

test('интеграция: оверлей, скрипт, стили и CSP для blob: во фрейме', () => {
  assert.match(indexHtml, /id="modal-invoice-preview"/);
  assert.match(indexHtml, /id="invoice-preview-body"/);
  assert.match(indexHtml, /frame-src 'self' https: blob:;/);
  const scriptIdx = indexHtml.indexOf('src/js/ui/modals/invoice-preview.js');
  assert.ok(scriptIdx > indexHtml.indexOf('src/js/ui/modals/core.js'), 'после core.js');
  assert.ok(scriptIdx > indexHtml.indexOf('src/js/ui/modals/view.js'), 'после view.js');
  assert.match(read('src', 'css', 'styles.css'), /@import "invoice-preview\.css";/);
});

test('ссылки на счёт во всех местах помечены data-invoice-preview', () => {
  assert.match(
    read('src', 'js', 'ui', 'modals', 'view.js'),
    /pm-file__link"[^`]*data-invoice-preview=/,
  );
  const render = read('src', 'js', 'ui', 'render.js');
  assert.match(render, /nova-card__invoice"[^`]*data-invoice-preview=/);
  assert.match(render, /row-invoice"[^`]*data-invoice-preview=/);
});

test('док 3D: действие «Счёт» открывает просмотр, а не скачивает', () => {
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('src', 'js', 'ui', 'nova-port', 'data.js'), sandbox);
  const actions = sandbox.window.NovaData.buildPurchaseActions(
    { id: 12 },
    { flags: {}, role: 'econ', invoiceUrl: 'https://portal.example/file.pdf' },
  );
  const invoice = actions.find((a) => a.key === 'invoice');
  assert.equal(invoice.onclick, 'openInvoicePreview(12)');
});
