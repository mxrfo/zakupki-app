import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/worker.js';

test('GET /bookmarklet returns JSON bookmarklet with CORS headers', async () => {
  const res = await worker.fetch(
    new Request('https://zakupki-proxy.example.test/bookmarklet', { method: 'GET' }),
    {},
    {},
  );

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(res.headers.get('Content-Type') || '', /application\/json/i);

  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(typeof data.bookmarklet, 'string');
  assert.ok(data.bookmarklet.startsWith('javascript:'));
  assert.ok(data.bookmarklet.includes('window.open'));
  assert.ok(data.bookmarklet.includes('/collector?capture=1'));
  assert.ok(data.bookmarklet.includes('get-html'));
  assert.ok(data.bookmarklet.includes('scrolling'));
  assert.ok(data.bookmarklet.includes('window.scrollTo(0,pos);'));
  assert.ok(data.bookmarklet.includes("w.postMessage({type:'scrolling'},'*');"));
  assert.ok(data.bookmarklet.includes('document.documentElement.outerHTML'));
});

test('GET /collector embeds the same bookmarklet as /bookmarklet', async () => {
  const origin = 'https://zakupki-proxy.example.test';
  const bookmarkletRes = await worker.fetch(
    new Request(origin + '/bookmarklet', { method: 'GET' }),
    {},
    {},
  );
  assert.equal(bookmarkletRes.status, 200);
  const { bookmarklet } = await bookmarkletRes.json();

  const collectorRes = await worker.fetch(
    new Request(origin + '/collector', { method: 'GET' }),
    {},
    {},
  );
  assert.equal(collectorRes.status, 200);
  assert.match(collectorRes.headers.get('Content-Type') || '', /text\/html/i);
  const html = await collectorRes.text();

  // Collector should contain the same bookmarklet string (JSON-stringified in the page script)
  assert.ok(html.includes(JSON.stringify(bookmarklet)));
  assert.ok(html.includes('id="bookmarklet"'));
  assert.ok(html.includes("id=\"add-bookmarklet\""));
});
