import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeCode,
  isValidCode,
  capHtml,
  buildCapture,
  parseProductResponse,
  parsePushResponse,
  badgeForError,
  formatToastText,
  formatLastCapture,
  extractRelayCodeFromUrl,
  WORKER_ORIGIN,
  WORKER_ORIGINS,
  normalizeOrigin,
  resolveWorkerOrigins,
} from '../lib.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(__dirname, '..');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(extDir, rel), 'utf8'));
}

test('normalizeCode trims and uppercases', () => {
  assert.equal(normalizeCode('  abcd2345  '), 'ABCD2345');
  assert.equal(normalizeCode('ab cd'), 'AB CD');
  assert.equal(normalizeCode(''), '');
  assert.equal(normalizeCode(null), '');
  assert.equal(normalizeCode(undefined), '');
});

test('isValidCode accepts only 8-char relay alphabet codes', () => {
  assert.equal(isValidCode('ABCD2345'), true);
  assert.equal(isValidCode('abcd2345'), true);
  assert.equal(isValidCode('  ABCD2345  '), true);

  assert.equal(isValidCode(''), false);
  assert.equal(isValidCode('ABCD234'), false); // too short
  assert.equal(isValidCode('ABCD23456'), false); // too long
  assert.equal(isValidCode('ABCD23O5'), false); // O not allowed
  assert.equal(isValidCode('ABCD23I5'), false); // I not allowed
  assert.equal(isValidCode('ABCD2305'), false); // 0 not allowed
  assert.equal(isValidCode('ABCD2315'), false); // 1 not allowed
  assert.equal(isValidCode('ABCD23-5'), false);
  assert.equal(isValidCode(null), false);
  assert.equal(isValidCode(undefined), false);
});

test('capHtml leaves small html intact and truncates over limit', () => {
  const small = '<html>ok</html>';
  const r1 = capHtml(small, 100);
  assert.deepEqual(r1, { html: small, truncated: false });

  const exact = '12345';
  assert.deepEqual(capHtml(exact, 5), { html: '12345', truncated: false });

  const big = 'a'.repeat(10);
  const r2 = capHtml(big, 6);
  assert.deepEqual(r2, { html: 'aaaaaa', truncated: true });

  assert.deepEqual(capHtml('', 6), { html: '', truncated: false });
  assert.deepEqual(capHtml(null, 6), { html: '', truncated: false });
});

test('capHtml default limit is 3 MB', () => {
  const under = 'x'.repeat(10);
  const r = capHtml(under);
  assert.equal(r.truncated, false);
  assert.equal(r.html, under);
  // just verify the boundary works at default by passing explicit 3MB
  const at = 'y'.repeat(3 * 1024 * 1024);
  assert.equal(capHtml(at).truncated, false);
  const over = 'z'.repeat(3 * 1024 * 1024 + 1);
  const r2 = capHtml(over);
  assert.equal(r2.truncated, true);
  assert.equal(r2.html.length, 3 * 1024 * 1024);
});

test('buildCapture returns capture shape with sourceUrl', () => {
  const capture = buildCapture({
    url: 'https://ozon.ru/item/1',
    product: { name: 'Товар', price: 100 },
    id: 'id-1',
    ts: 1700000000000,
  });
  assert.deepEqual(capture, {
    id: 'id-1',
    ts: 1700000000000,
    sourceUrl: 'https://ozon.ru/item/1',
    product: { name: 'Товар', price: 100 },
  });
});

test('buildCapture requires id, ts, url, product', () => {
  assert.equal(
    buildCapture({ url: 'https://x.test', product: { name: 'x' }, id: '', ts: 1 }),
    null,
  );
  assert.equal(
    buildCapture({ url: 'https://x.test', product: { name: 'x' }, id: 'id', ts: 0 }),
    null,
  );
  assert.equal(buildCapture({ url: '', product: { name: 'x' }, id: 'id', ts: 1 }), null);
  assert.equal(buildCapture({ url: 'https://x.test', product: null, id: 'id', ts: 1 }), null);
});

test('parseProductResponse accepts ok response with product', () => {
  const body = { ok: true, product: { name: 'Товар', price: 10 } };
  const r = parseProductResponse(200, body);
  assert.equal(r.ok, true);
  assert.deepEqual(r.product, { name: 'Товар', price: 10 });
  assert.equal(r.error, '');
});

test('parseProductResponse accepts {success:true, product}', () => {
  const r = parseProductResponse(200, {
    success: true,
    product: { name: 'Сверло', price: 99 },
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.product, { name: 'Сверло', price: 99 });
  assert.equal(r.error, '');
});

test('parseProductResponse accepts {product} without ok/success flag', () => {
  const r = parseProductResponse(200, { product: { name: 'Без флага' } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.product, { name: 'Без флага' });
  assert.equal(r.error, '');
});

test('parseProductResponse keeps {ok:true, product} tolerance', () => {
  const r = parseProductResponse(200, { ok: true, product: { name: 'Legacy' } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.product, { name: 'Legacy' });
});

test('parseProductResponse rejects {success:false,error}', () => {
  const r = parseProductResponse(200, { success: false, error: 'Не удалось разобрать' });
  assert.equal(r.ok, false);
  assert.equal(r.product, null);
  assert.match(r.error, /Не удалось разобрать/);
});

test('parseProductResponse rejects non-ok status or missing/empty product', () => {
  const badStatus = parseProductResponse(500, { ok: false, error: 'boom' });
  assert.equal(badStatus.ok, false);
  assert.match(badStatus.error, /boom/);

  const missing = parseProductResponse(200, { ok: true });
  assert.equal(missing.ok, false);
  assert.ok(missing.error.length > 0);

  const emptyProduct = parseProductResponse(200, { success: true, product: {} });
  assert.equal(emptyProduct.ok, false);
  assert.ok(emptyProduct.error.length > 0);

  const notOkFlag = parseProductResponse(200, { ok: false, error: 'nope' });
  assert.equal(notOkFlag.ok, false);
  assert.match(notOkFlag.error, /nope/);

  const successFalse = parseProductResponse(200, { success: false, message: 'bad' });
  assert.equal(successFalse.ok, false);
  assert.match(successFalse.error, /bad/);

  const nullBody = parseProductResponse(200, null);
  assert.equal(nullBody.ok, false);

  const malformed = parseProductResponse(200, 'oops');
  assert.equal(malformed.ok, false);
});

test('parseProductResponse truncates long error messages', () => {
  const long = 'e'.repeat(500);
  const r = parseProductResponse(400, { error: long });
  assert.equal(r.ok, false);
  assert.ok(r.error.length <= 140);
});

test('parsePushResponse accepts ok push with queued count', () => {
  const r = parsePushResponse(200, { ok: true, queued: 2 });
  assert.equal(r.ok, true);
  assert.equal(r.queued, 2);
  assert.equal(r.error, '');
});

test('parsePushResponse rejects failed push', () => {
  const badStatus = parsePushResponse(500, { ok: false, error: 'fail' });
  assert.equal(badStatus.ok, false);
  assert.match(badStatus.error, /fail/);

  const notOk = parsePushResponse(200, { ok: false, error: 'bad code' });
  assert.equal(notOk.ok, false);
  assert.match(notOk.error, /bad code/);

  const missing = parsePushResponse(200, null);
  assert.equal(missing.ok, false);
});

test('parsePushResponse defaults queued to 0 when missing', () => {
  const r = parsePushResponse(200, { ok: true });
  assert.equal(r.ok, true);
  assert.equal(r.queued, 0);
});

test('badgeForError maps known kinds to badge payloads', () => {
  const noCode = badgeForError('no-code');
  assert.equal(noCode.text, '!');
  assert.match(noCode.title, /код/i);
  assert.ok(noCode.color);

  const noPage = badgeForError('no-page');
  assert.equal(noPage.text, '!');
  assert.match(noPage.title, /страниц/i);

  const parse = badgeForError('parse');
  assert.equal(parse.text, '!');

  const push = badgeForError('push');
  assert.equal(push.text, '!');

  const network = badgeForError('network');
  assert.equal(network.text, '!');
  assert.match(network.title, /связ/i);

  const storage = badgeForError('storage');
  assert.equal(storage.text, '!');
});

test('badgeForError returns fallback for unknown kind', () => {
  const r = badgeForError('wat');
  assert.equal(r.text, '!');
  assert.ok(r.title.length > 0);
  assert.ok(r.color);
});

test('formatToastText formats success and error', () => {
  assert.equal(
    formatToastText({ ok: true, name: 'Дрель', queued: 2 }),
    'Захвачено: Дрель · в очереди: 2',
  );
  assert.equal(formatToastText({ ok: false, error: 'Нет кода' }), 'Захват: Нет кода');
  assert.equal(formatToastText({ ok: false, error: '' }), 'Захват: ошибка');
});

test('formatLastCapture formats time, status and message', () => {
  const text = formatLastCapture({
    ts: Date.UTC(2026, 11, 15, 10, 5, 0),
    ok: true,
    message: 'Готово',
  });
  assert.match(text, /OK/);
  assert.match(text, /Готово/);
  assert.match(text, /2026|15/);
  assert.equal(formatLastCapture(null), '');
});

test('manifest has required MV3 fields and permissions', () => {
  const manifest = readJson('manifest.json');
  assert.equal(manifest.manifest_version, 3);
  assert.equal(typeof manifest.name, 'string');
  assert.ok(manifest.name.length > 0);
  assert.equal(typeof manifest.version, 'string');

  const perms = manifest.permissions || [];
  assert.ok(perms.includes('activeTab'));
  assert.ok(perms.includes('scripting'));
  assert.ok(perms.includes('storage'));

  const hosts = manifest.host_permissions || [];
  assert.deepEqual(hosts, [
    'https://zakupki-proxy.artemgvardin1.workers.dev/*',
    'https://zakupki-proxy.pages.dev/*',
  ]);

  const cmd = manifest.commands?.['capture-product'];
  assert.ok(cmd);
  assert.equal(cmd.suggested_key?.default, 'Ctrl+Shift+L');
  assert.equal(cmd.suggested_key?.mac, 'Command+Shift+L');

  const action = manifest.action;
  assert.equal(action?.default_popup, 'popup.html');

  const worker = manifest.background?.service_worker;
  assert.equal(worker, 'background.js');
  assert.equal(manifest.background?.type, 'module');

  const cs = manifest.content_scripts || [];
  assert.equal(cs.length, 1);
  const entry = cs[0];
  assert.deepEqual(entry.matches, [
    'https://zakupki-proxy.artemgvardin1.workers.dev/collector*',
    'https://zakupki-proxy.artemgvardin1.workers.dev/extension*',
    'https://zakupki-proxy.pages.dev/collector*',
    'https://zakupki-proxy.pages.dev/extension*',
  ]);
  assert.ok((entry.js || []).includes('collector-code.js'));
});

test('resolveWorkerOrigins puts preferred origin first and deduplicates mirrors', () => {
  assert.equal(WORKER_ORIGIN, 'https://zakupki-proxy.artemgvardin1.workers.dev');
  assert.deepEqual(resolveWorkerOrigins(''), WORKER_ORIGINS);
  assert.deepEqual(resolveWorkerOrigins('https://zakupki-proxy.pages.dev/foo'), [
    'https://zakupki-proxy.pages.dev',
    'https://zakupki-proxy.artemgvardin1.workers.dev',
  ]);
  assert.equal(normalizeOrigin('ftp://bad.example'), '');
});

test('extractRelayCodeFromUrl reads code from query, hash param, or plain hash', () => {
  assert.equal(extractRelayCodeFromUrl('https://x.test/collector?code=abcd2345'), 'ABCD2345');
  assert.equal(extractRelayCodeFromUrl('https://x.test/extension?foo=1&code=K7MN2PQ4'), 'K7MN2PQ4');
  assert.equal(extractRelayCodeFromUrl('https://x.test/extension#code=abcd2345'), 'ABCD2345');
  assert.equal(extractRelayCodeFromUrl('https://x.test/extension#ABCD2345'), 'ABCD2345');
  assert.equal(extractRelayCodeFromUrl('https://x.test/extension'), '');
  assert.equal(extractRelayCodeFromUrl('https://x.test/extension?code=bad'), 'BAD');
  assert.equal(extractRelayCodeFromUrl('not a url'), '');
});
