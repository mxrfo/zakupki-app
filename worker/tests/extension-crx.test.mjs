import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';

const EXT_ID = 'jcbpccjmecidomgfklfebhfdobekagpk';
const CRX_URL = 'https://zakupki-proxy.artemgvardin1.workers.dev/extension.crx';

function makeEnv({ crxBody = undefined, version = undefined, installScript = undefined } = {}) {
  return {
    CAPTURES: {
      async get(key, type) {
        if (key === 'extension:crx') {
          if (crxBody === undefined || crxBody === null) return null;
          if (type === 'arrayBuffer') {
            if (crxBody instanceof ArrayBuffer) return crxBody;
            return new TextEncoder().encode(String(crxBody)).buffer;
          }
          return crxBody;
        }
        if (key === 'extension:version') {
          if (version === undefined || version === null) return null;
          return String(version);
        }
        if (key === 'extension:install-script') {
          if (installScript === undefined || installScript === null) return null;
          return String(installScript);
        }
        return null;
      },
      async put() {},
      async delete() {},
    },
  };
}

test('GET /extension.crx returns 404 when crx is absent', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension.crx', { method: 'GET' }),
    makeEnv({ crxBody: null }),
    {},
  );
  assert.equal(res.status, 404);
});

test('GET /extension.crx returns crx bytes with extension content type and attachment headers', async () => {
  const bytes = new Uint8Array([0x43, 0x72, 0x32, 0x34, 0x01, 0x02, 0x03]).buffer;
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension.crx', { method: 'GET' }),
    makeEnv({ crxBody: bytes }),
    {},
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type') || '', /application\/x-chrome-extension/i);
  const cd = res.headers.get('Content-Disposition') || '';
  assert.match(cd, /attachment/i);
  assert.match(cd, /zakupki-capture\.crx/);
  const body = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual(Array.from(body), [0x43, 0x72, 0x32, 0x34, 0x01, 0x02, 0x03]);
});

test('GET /extension/update.xml returns 404 when crx is absent', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/update.xml', { method: 'GET' }),
    makeEnv({ crxBody: null, version: '1.2.3' }),
    {},
  );
  assert.equal(res.status, 404);
});

test('GET /extension/update.xml returns exact XML with version from KV and content type', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/update.xml', { method: 'GET' }),
    makeEnv({ crxBody: new Uint8Array([1]).buffer, version: '1.2.3' }),
    {},
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'application/xml; charset=utf-8');
  const text = await res.text();
  const expected = "<?xml version='1.0' encoding='UTF-8'?>\n"
    + "<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>\n"
    + `  <app appid='${EXT_ID}'>\n`
    + `    <updatecheck codebase='${CRX_URL}' version='1.2.3' />\n`
    + "  </app>\n"
    + "</gupdate>\n";
  assert.equal(text, expected);
});

test('GET /extension/update.xml defaults version to 0.1.0 when KV version is missing', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/update.xml', { method: 'GET' }),
    makeEnv({ crxBody: new Uint8Array([1]).buffer, version: null }),
    {},
  );
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /version='0\.1\.0'/);
  assert.match(text, new RegExp(`appid='${EXT_ID}'`));
  assert.match(text, /https:\/\/zakupki-proxy\.artemgvardin1\.workers\.dev\/extension\.crx/);
});

test('GET /extension/install.ps1 returns 404 when script is absent', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/install.ps1', { method: 'GET' }),
    makeEnv({ installScript: null }),
    {},
  );
  assert.equal(res.status, 404);
});

test('GET /extension/install.ps1 returns script text with attachment headers', async () => {
  const script = '# install script\r\nWrite-Host "hi"';
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/extension/install.ps1', { method: 'GET' }),
    makeEnv({ installScript: script }),
    {},
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type') || '', /text\/plain/i);
  const cd = res.headers.get('Content-Disposition') || '';
  assert.match(cd, /attachment/i);
  assert.match(cd, /install-capture\.ps1/);
  const text = await res.text();
  assert.equal(text, script);
});
