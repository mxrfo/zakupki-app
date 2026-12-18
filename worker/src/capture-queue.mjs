export const CAPTURE_STORAGE_KEY = 'zakupki.captures.v1';
export const CAPTURE_QUEUE_LIMIT = 20;
export const CAPTURE_TTL_MS = 24 * 60 * 60 * 1000;

export function isValidCapture(value) {
  if (
    value === null ||
    typeof value !== 'object' ||
    typeof value.id !== 'string' ||
    typeof value.ts !== 'number' ||
    !Number.isFinite(value.ts) ||
    typeof value.sourceUrl !== 'string' ||
    value.product === null ||
    typeof value.product !== 'object' ||
    typeof value.product.name !== 'string'
  ) {
    return false;
  }
  try {
    if (JSON.stringify(value).length > 32768) return false;
  } catch (e) {
    return false;
  }
  return true;
}

export function normalizeCaptureQueue(list, now) {
  const items = Array.isArray(list) ? list : [];
  const byId = new Map();

  for (const item of items) {
    if (!isValidCapture(item)) continue;
    if (now - item.ts > CAPTURE_TTL_MS) continue;

    const prev = byId.get(item.id);
    if (!prev || item.ts > prev.ts) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => b.ts - a.ts)
    .slice(0, CAPTURE_QUEUE_LIMIT);
}

export function enqueueCaptureToList(list, capture, now) {
  const base = Array.isArray(list) ? list.slice() : [];
  return normalizeCaptureQueue([capture, ...base], now);
}
