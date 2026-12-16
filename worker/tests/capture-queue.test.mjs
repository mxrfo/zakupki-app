import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CAPTURE_STORAGE_KEY,
  CAPTURE_QUEUE_LIMIT,
  CAPTURE_TTL_MS,
  normalizeCaptureQueue,
  enqueueCaptureToList,
} from '../src/capture-queue.mjs';

const NOW = 1_760_000_000_000;

function makeCapture(overrides = {}) {
  return {
    id: 'id-1',
    ts: NOW - 1000,
    sourceUrl: 'https://example.com/p/1',
    product: {
      marketplace: 'Ozon',
      article: '123',
      name: 'Товар',
      price: 1234,
      priceDiscounted: null,
      supplier: 'Продавец',
      description: '...',
      characteristics: { 'Цвет': 'чёрный' },
    },
    ...overrides,
  };
}

test('constants have exact required values', () => {
  assert.equal(CAPTURE_STORAGE_KEY, 'zakupki.captures.v1');
  assert.equal(CAPTURE_QUEUE_LIMIT, 20);
  assert.equal(CAPTURE_TTL_MS, 24 * 60 * 60 * 1000);
});

test('normalizeCaptureQueue drops invalid entries', () => {
  const valid = makeCapture({ id: 'ok' });
  const list = [
    valid,
    null,
    42,
    {},
    { id: 1, ts: NOW, sourceUrl: 'https://x', product: { name: 'n' } },
    { id: 'a', ts: '1', sourceUrl: 'https://x', product: { name: 'n' } },
    { id: 'b', ts: NOW, sourceUrl: 123, product: { name: 'n' } },
    { id: 'c', ts: NOW, sourceUrl: 'https://x', product: null },
    { id: 'd', ts: NOW, sourceUrl: 'https://x', product: { name: 1 } },
    { id: 'e', ts: NOW, sourceUrl: 'https://x', product: {} },
    { ts: NOW, sourceUrl: 'https://x', product: { name: 'n' } },
  ];

  const result = normalizeCaptureQueue(list, NOW);
  assert.deepEqual(result, [valid]);
});

test('normalizeCaptureQueue drops expired entries (now - ts > CAPTURE_TTL_MS)', () => {
  const fresh = makeCapture({ id: 'fresh', ts: NOW - CAPTURE_TTL_MS });
  const expired = makeCapture({ id: 'expired', ts: NOW - CAPTURE_TTL_MS - 1 });
  const result = normalizeCaptureQueue([expired, fresh], NOW);
  assert.deepEqual(result.map((x) => x.id), ['fresh']);
});

test('normalizeCaptureQueue dedupes by id keeping newest', () => {
  const older = makeCapture({ id: 'dup', ts: NOW - 5000, sourceUrl: 'https://old' });
  const newer = makeCapture({ id: 'dup', ts: NOW - 1000, sourceUrl: 'https://new' });
  const result = normalizeCaptureQueue([older, newer], NOW);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'dup');
  assert.equal(result[0].ts, NOW - 1000);
  assert.equal(result[0].sourceUrl, 'https://new');
});

test('normalizeCaptureQueue sorts newest first and caps at CAPTURE_QUEUE_LIMIT', () => {
  const list = [];
  for (let i = 0; i < CAPTURE_QUEUE_LIMIT + 5; i++) {
    list.push(makeCapture({ id: `id-${i}`, ts: NOW - i * 1000 }));
  }
  // shuffle-ish order (reverse) to prove sorting
  const reversed = list.slice().reverse();
  const result = normalizeCaptureQueue(reversed, NOW);

  assert.equal(result.length, CAPTURE_QUEUE_LIMIT);
  assert.deepEqual(
    result.map((x) => x.id),
    Array.from({ length: CAPTURE_QUEUE_LIMIT }, (_, i) => `id-${i}`),
  );
  // verify newest-first timestamps
  for (let i = 1; i < result.length; i++) {
    assert.ok(result[i - 1].ts >= result[i].ts);
  }
});

test('normalizeCaptureQueue does not mutate input', () => {
  const original = [
    makeCapture({ id: 'b', ts: NOW - 2000 }),
    makeCapture({ id: 'a', ts: NOW - 1000 }),
    makeCapture({ id: 'a', ts: NOW - 3000 }),
  ];
  const snapshot = JSON.parse(JSON.stringify(original));
  const result = normalizeCaptureQueue(original, NOW);

  assert.deepEqual(original, snapshot);
  assert.notEqual(result, original);
  assert.deepEqual(result.map((x) => x.id), ['a', 'b']);
});

test('enqueueCaptureToList prepends new capture, dedupes by id, applies TTL/cap', () => {
  const existing = [];
  for (let i = 0; i < CAPTURE_QUEUE_LIMIT; i++) {
    existing.push(makeCapture({ id: `old-${i}`, ts: NOW - (i + 10) * 1000 }));
  }
  const fresh = makeCapture({ id: 'new', ts: NOW - 100 });
  const result = enqueueCaptureToList(existing, fresh, NOW);

  assert.equal(result.length, CAPTURE_QUEUE_LIMIT);
  assert.equal(result[0].id, 'new');
  // the oldest of the previous list should have been pushed out
  assert.ok(!result.some((x) => x.id === `old-${CAPTURE_QUEUE_LIMIT - 1}`));
});

test('enqueueCaptureToList dedupes by id (keeps the enqueued/newest copy)', () => {
  const existing = [makeCapture({ id: 'same', ts: NOW - 5000, sourceUrl: 'https://old' })];
  const incoming = makeCapture({ id: 'same', ts: NOW - 100, sourceUrl: 'https://new' });
  const result = enqueueCaptureToList(existing, incoming, NOW);

  assert.equal(result.length, 1);
  assert.equal(result[0].sourceUrl, 'https://new');
  assert.equal(result[0].ts, NOW - 100);
});

test('enqueueCaptureToList does not mutate inputs', () => {
  const existing = [makeCapture({ id: 'old', ts: NOW - 2000 })];
  const incoming = makeCapture({ id: 'new', ts: NOW - 100 });
  const existingSnap = JSON.parse(JSON.stringify(existing));
  const incomingSnap = JSON.parse(JSON.stringify(incoming));

  const result = enqueueCaptureToList(existing, incoming, NOW);

  assert.deepEqual(existing, existingSnap);
  assert.deepEqual(incoming, incomingSnap);
  assert.notEqual(result, existing);
  assert.ok(result.length === 2);
});

test('enqueueCaptureToList applies TTL and ignores invalid existing entries', () => {
  const existing = [
    makeCapture({ id: 'expired', ts: NOW - CAPTURE_TTL_MS - 1 }),
    { bad: true },
  ];
  const incoming = makeCapture({ id: 'fresh', ts: NOW - 10 });
  const result = enqueueCaptureToList(existing, incoming, NOW);
  assert.deepEqual(result.map((x) => x.id), ['fresh']);
});

test('normalizeCaptureQueue drops capture with product.name null/missing (queue unchanged outcome)', () => {
  const existing = [makeCapture({ id: 'keep', ts: NOW - 1000 })];
  const badNull = { id: 'bad-null', ts: NOW - 100, sourceUrl: 'https://x', product: { name: null } };
  const badMissing = { id: 'bad-missing', ts: NOW - 100, sourceUrl: 'https://x', product: { marketplace: 'Ozon' } };

  assert.deepEqual(normalizeCaptureQueue([badNull, ...existing], NOW), existing);
  assert.deepEqual(normalizeCaptureQueue([badMissing, ...existing], NOW), existing);
});

test('enqueueCaptureToList leaves queue unchanged when capture has product.name null/missing', () => {
  const existing = [makeCapture({ id: 'keep', ts: NOW - 1000 })];
  const existingSnap = JSON.parse(JSON.stringify(existing));

  const badNull = { id: 'bad-null', ts: NOW - 100, sourceUrl: 'https://x', product: { name: null } };
  const badMissing = { id: 'bad-missing', ts: NOW - 100, sourceUrl: 'https://x', product: { marketplace: 'Ozon' } };

  const r1 = enqueueCaptureToList(existing, badNull, NOW);
  const r2 = enqueueCaptureToList(existing, badMissing, NOW);

  assert.deepEqual(r1, existing);
  assert.deepEqual(r2, existing);
  assert.deepEqual(existing, existingSnap);
  assert.ok(!r1.some((x) => x.id === 'bad-null'));
  assert.ok(!r2.some((x) => x.id === 'bad-missing'));
});
