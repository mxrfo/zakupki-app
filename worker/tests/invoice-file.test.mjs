import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';
import {
  validateInvoiceUrl,
  isAllowedInvoiceHost,
  safeContentType,
  handleInvoiceFile,
  INVOICE_MAX_BYTES,
} from '../src/invoice-file.mjs';

const GOOD = 'https://portal.bitrix24.ru/rest/crm.controller.item.getFile.json?auth=tok&fileId=1';
const cors = { 'Access-Control-Allow-Origin': '*' };

function req(body, headers = {}) {
  const defaultAuth = Object.prototype.hasOwnProperty.call(headers, 'X-Bitrix-Domain')
    ? {}
    : { 'X-Bitrix-Domain': 'portal.bitrix24.ru', 'X-Bitrix-Auth': 'valid-tok' };
  return new Request('https://example.test/invoice-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...defaultAuth, ...headers },
    body: JSON.stringify(body),
  });
}

function wrapWithAuth(fn) {
  return async (url, init) => {
    if (String(url).endsWith('/user.current.json')) {
      return new Response(JSON.stringify({ result: { ID: '1', ACTIVE: true } }), { status: 200 });
    }
    return fn(url, init);
  };
}

test('validateInvoiceUrl: допускает только https-ссылки на хосты Битрикс24', () => {
  assert.ok(validateInvoiceUrl(GOOD));
  assert.ok(validateInvoiceUrl('https://x.bitrix24.com/rest/a.json'));
  assert.ok(validateInvoiceUrl('https://x.bitrix24.com.br/rest/a.json'));
  assert.equal(validateInvoiceUrl('http://portal.bitrix24.ru/rest/a'), null);
  assert.equal(validateInvoiceUrl('https://evil.com/rest/a'), null);
  assert.equal(validateInvoiceUrl('https://bitrix24.ru.evil.com/rest/a'), null);
  assert.equal(validateInvoiceUrl('https://x.bitrix24.evil.co/rest/a'), null);
  assert.equal(validateInvoiceUrl('https://u:p@portal.bitrix24.ru/rest/a'), null);
  assert.equal(validateInvoiceUrl('https://portal.bitrix24.ru:8443/rest/a'), null);
  assert.equal(validateInvoiceUrl('https://portal.bitrix24.ru/other/a'), null);
  assert.equal(validateInvoiceUrl('not a url'), null);
  assert.equal(validateInvoiceUrl(''), null);
});

test('isAllowedInvoiceHost: дополнительные хосты из PORTAL_HOSTS', () => {
  assert.equal(isAllowedInvoiceHost('crm.company.ru', []), false);
  assert.equal(isAllowedInvoiceHost('crm.company.ru', ['crm.company.ru']), true);
});

test('safeContentType: только PDF и картинки, остальное octet-stream', () => {
  assert.equal(safeContentType('application/pdf; charset=binary'), 'application/pdf');
  assert.equal(safeContentType('IMAGE/PNG'), 'image/png');
  assert.equal(safeContentType('text/html'), 'application/octet-stream');
  assert.equal(safeContentType('image/svg+xml'), 'application/octet-stream');
  assert.equal(safeContentType(''), 'application/octet-stream');
});

test('handleInvoiceFile: отдаёт PDF с безопасными заголовками и требует авторизацию', async () => {
  const unauthRes = await handleInvoiceFile(
    new Request('https://example.test/invoice-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: GOOD }),
    }),
    {},
    cors,
  );
  assert.equal(unauthRes.status, 401);

  let calledWith = null;
  const fetchImpl = wrapWithAuth(async (url, init) => {
    calledWith = { url, init };
    return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    });
  });
  const res = await handleInvoiceFile(req({ url: GOOD }), {}, cors, fetchImpl);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(res.headers.get('content-disposition'), 'inline');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(calledWith.init.redirect, 'manual');
  assert.equal((await res.arrayBuffer()).byteLength, 4);
});

test('handleInvoiceFile: HTML от портала не пробрасывается как HTML', async () => {
  const fetchImpl = wrapWithAuth(async () =>
    new Response('<script>alert(1)</script>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
  );
  const res = await handleInvoiceFile(req({ url: GOOD }), {}, cors, fetchImpl);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/octet-stream');
});

test('handleInvoiceFile: отказ при недопустимой ссылке без обращения к сети (файла)', async () => {
  let fileFetchCalled = false;
  const fetchImpl = wrapWithAuth(async () => {
    fileFetchCalled = true;
    return new Response('x');
  });
  const res = await handleInvoiceFile(req({ url: 'https://evil.com/rest/a' }), {}, cors, fetchImpl);
  assert.equal(res.status, 400);
  assert.equal(fileFetchCalled, false);
});

test('handleInvoiceFile: редирект на чужой хост блокируется', async () => {
  const fetchImpl = wrapWithAuth(async () =>
    new Response(null, { status: 302, headers: { Location: 'https://evil.com/steal' } }),
  );
  const res = await handleInvoiceFile(req({ url: GOOD }), {}, cors, fetchImpl);
  assert.equal(res.status, 502);
});

test('handleInvoiceFile: редирект на хост Битрикс24 разрешён', async () => {
  const urls = [];
  const fetchImpl = wrapWithAuth(async (url) => {
    urls.push(url);
    if (urls.length === 1) {
      return new Response(null, { status: 302, headers: { Location: '/bitrix/services/main/ajax.php?x=1' } });
    }
    return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/png' } });
  });
  const res = await handleInvoiceFile(req({ url: GOOD }), {}, cors, fetchImpl);
  assert.equal(res.status, 200);
  assert.equal(urls[1], 'https://portal.bitrix24.ru/bitrix/services/main/ajax.php?x=1');
});

test('handleInvoiceFile: ошибки портала и лимит размера', async () => {
  const mk = (status, headers = {}, body = 'x') => wrapWithAuth(async () => new Response(body, { status, headers }));
  assert.equal((await handleInvoiceFile(req({ url: GOOD }), {}, cors, mk(401))).status, 403);
  assert.equal((await handleInvoiceFile(req({ url: GOOD }), {}, cors, mk(404))).status, 404);
  assert.equal((await handleInvoiceFile(req({ url: GOOD }), {}, cors, mk(500))).status, 502);
  assert.equal(
    (await handleInvoiceFile(req({ url: GOOD }), {}, cors, mk(200, { 'Content-Type': 'application/json' }, '{"error":"x"}'))).status,
    502,
  );
  assert.equal(
    (await handleInvoiceFile(req({ url: GOOD }), {}, cors, mk(200, { 'Content-Length': String(INVOICE_MAX_BYTES + 1) }))).status,
    413,
  );
});

test('маршрут POST /invoice-file подключён в worker', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/user.current.json')) {
      return new Response(JSON.stringify({ result: { ID: '1', ACTIVE: true } }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const res = await worker.fetch(req({ url: 'https://evil.com/rest/a' }), {}, {});
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /ссылк/i);
  } finally {
    globalThis.fetch = origFetch;
  }
});
