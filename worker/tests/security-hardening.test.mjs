import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';
import { clearAuthCacheForTests } from '../src/auth.mjs';

const AUTH_HDRS = { 'X-Bitrix-Domain': 'smk.bitrix24.ru', 'X-Bitrix-Auth': 'test-bitrix-token' };

function stubBitrixFetch(extraHandler) {
  return async (url, init = {}) => {
    if (String(url).endsWith('/user.current.json')) {
      return new Response(JSON.stringify({ result: { ID: '1', ACTIVE: true } }), { status: 200 });
    }
    if (String(url).endsWith('/user.admin.json')) {
      return new Response(JSON.stringify({ result: true }), { status: 200 });
    }
    return extraHandler ? extraHandler(url, init) : new Response('{}', { status: 404 });
  };
}

test('GET /health alias returns pong', async () => {
  const res = await worker.fetch(new Request('https://example.test/health'), {}, {});
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'pong');
});

test('POST /parse requires auth and rejects SSRF loopback, metadata, private IPs, and embedded credentials', async () => {
  const unauth = await worker.fetch(
    new Request('https://example.test/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://ozon.ru/product/1/' }),
    }),
    {},
    {},
  );
  assert.equal(unauth.status, 401);

  const origFetch = globalThis.fetch;
  globalThis.fetch = stubBitrixFetch();
  clearAuthCacheForTests();
  try {
    const blockedUrls = [
      'http://127.0.0.1/admin',
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost:8080/secret',
      'https://10.0.0.1/',
      'https://172.16.0.1/',
      'https://192.168.1.1/',
      'https://[::1]/',
      'https://user:pass@ozon.ru/product/1/',
      'https://ozon.ru:8443/product/1/',
    ];

    for (const url of blockedUrls) {
      const res = await worker.fetch(
        new Request('https://example.test/parse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...AUTH_HDRS },
          body: JSON.stringify({ url }),
        }),
        {},
        {},
      );
      assert.equal(res.status, 400, `Expected 400 for ${url}, got ${res.status}`);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('HTML routes include framing, nosniff, and referrer security headers', async () => {
  for (const route of ['/extension', '/collector', '/bridge']) {
    const res = await worker.fetch(new Request('https://example.test' + route), {}, {});
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-Frame-Options'), 'DENY', route);
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff', route);
    assert.equal(res.headers.get('Referrer-Policy'), 'no-referrer', route);
    assert.match(res.headers.get('Content-Security-Policy') || '', /frame-ancestors 'none'/, route);
  }
});

test('GET /extension/bundle strips dangerous script/executable file extensions', async () => {
  const bundle = {
    version: '0.2.0',
    files: [
      { path: 'manifest.json', content: '{}' },
      { path: 'scripts/install.ps1', content: 'evil' },
      { path: 'payload.exe', content: 'evil' },
      { path: 'run.bat', content: 'evil' },
      { path: 'notes.txt', content: 'ok' },
    ],
  };
  const env = {
    CAPTURES: {
      async get(key) {
        return key === 'extension:bundle' ? bundle : null;
      },
    },
  };
  const res = await worker.fetch(new Request('https://example.test/extension/bundle'), env, {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(
    data.files.map((f) => f.path),
    ['manifest.json', 'notes.txt'],
  );
});

test('GET /extension/update.xml ignores non-allowlisted .pages.dev hosts and escapes/sanitizes invalid version', async () => {
  const env = {
    CAPTURES: {
      async get(key) {
        if (key === 'extension:crx') return new Uint8Array([1, 2, 3]).buffer;
        if (key === 'extension:version') return "1.0'><evil";
        return null;
      },
    },
  };
  const res = await worker.fetch(
    new Request('https://evil.pages.dev/extension/update.xml'),
    env,
    {},
  );
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.equal(xml.includes('evil.pages.dev'), false);
  assert.match(xml, /zakupki-proxy\.artemgvardin1\.workers\.dev\/extension\.crx/);
  assert.match(xml, /version='0\.1\.0'/);

  const official = await worker.fetch(
    new Request('https://zakupki-proxy.pages.dev/extension/update.xml'),
    env,
    {},
  );
  const officialXml = await official.text();
  assert.match(officialXml, /https:\/\/zakupki-proxy\.pages\.dev\/extension\.crx/);
});

test('POST /ai sends x-goog-api-key header, caches model, and rejects >8MB images with 413', async () => {
  const calls = [];
  const origFetch = globalThis.fetch;
  clearAuthCacheForTests();
  globalThis.fetch = stubBitrixFetch(async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers || {}, body: init.body });
    if (String(url).includes('/models?pageSize=')) {
      return new Response(
        JSON.stringify({
          models: [{ name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] }],
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ name: 'Test', price: 100 }) }] } }],
      }),
      { status: 200 },
    );
  });

  try {
    const fdOversize = new FormData();
    fdOversize.append('imageBase64', 'A'.repeat(8 * 1024 * 1024 + 1));
    const overRes = await worker.fetch(
      new Request('https://example.test/ai', { method: 'POST', headers: AUTH_HDRS, body: fdOversize }),
      { GEMINI_API_KEY: 'secret-gemini-key' },
      {},
    );
    assert.equal(overRes.status, 413);

    const fd1 = new FormData();
    fd1.append('imageBase64', 'iVBORw0KGgoAAAANSUhEUg==');
    const r1 = await worker.fetch(
      new Request('https://example.test/ai', { method: 'POST', headers: AUTH_HDRS, body: fd1 }),
      { GEMINI_API_KEY: 'secret-gemini-key' },
      {},
    );
    assert.equal(r1.status, 200);

    const fd2 = new FormData();
    fd2.append('imageBase64', 'iVBORw0KGgoAAAANSUhEUg==');
    const r2 = await worker.fetch(
      new Request('https://example.test/ai', { method: 'POST', headers: AUTH_HDRS, body: fd2 }),
      { GEMINI_API_KEY: 'secret-gemini-key' },
      {},
    );
    assert.equal(r2.status, 200);

    // No API key in URL query string
    assert.ok(calls.every((c) => !c.url.includes('secret-gemini-key')));
    assert.ok(calls.every((c) => c.headers['x-goog-api-key'] === 'secret-gemini-key'));
    // listModels called at most once because model was cached
    const listCalls = calls.filter((c) => c.url.includes('/models?pageSize='));
    assert.equal(listCalls.length <= 1, true);
    // MIME detected as image/png
    const genCall = calls.find((c) => c.url.includes(':generateContent'));
    const genBody = JSON.parse(genCall.body);
    assert.equal(genBody.contents[0].parts[0].inline_data.mime_type, 'image/png');
  } finally {
    globalThis.fetch = origFetch;
  }
});
