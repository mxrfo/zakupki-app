import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeOrigin } from '../lib.js';
import { parseProductFromSnapshot } from '../parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(__dirname, '..');

test('normalizeOrigin only allows HTTPS origins without embedded credentials', () => {
  assert.equal(normalizeOrigin('https://zakupki-proxy.pages.dev/path'), 'https://zakupki-proxy.pages.dev');
  assert.equal(normalizeOrigin('http://zakupki-proxy.pages.dev'), '');
  assert.equal(normalizeOrigin('https://user:pass@zakupki-proxy.pages.dev'), '');
});

test('parseProductFromSnapshot ignores prototype pollution keys in characteristics', () => {
  const product = parseProductFromSnapshot({
    url: 'https://www.ozon.ru/product/item-123/',
    dom: {
      name: 'Test',
      characteristics: JSON.parse('{"__proto__":"evil","constructor":"evil","Цвет":"Синий"}'),
    },
  });
  assert.deepEqual(product.characteristics, { Цвет: 'Синий' });
  assert.equal(Object.prototype.hasOwnProperty.call(product.characteristics, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(product.characteristics, 'constructor'), false);
});

test('background.js validates runtime message sender and does not use DOM execCommand textarea fallback', () => {
  const bgSrc = fs.readFileSync(path.join(extDir, 'background.js'), 'utf8');
  assert.match(bgSrc, /if\s*\(\s*!sender\s*\|\|\s*sender\.tab\s*\)\s*return\s*false/);
  assert.equal(bgSrc.includes("execCommand('copy')"), false);
  assert.equal(bgSrc.includes('document.createElement(\'textarea\')'), false);
});

test('extension/package.json version matches manifest.json version', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(extDir, 'package.json'), 'utf8'));
  const mf = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  assert.equal(pkg.version, mf.version);
});
