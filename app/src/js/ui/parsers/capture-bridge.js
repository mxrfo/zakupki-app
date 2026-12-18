'use strict';
// js/ui/parsers/capture-bridge.js — relay client for marketplace captures (Bitrix24 desktop safe).

(function () {
  'use strict';

  var CAPTURE_BRIDGE_ORIGINS = [
    'https://zakupki-proxy.artemgvardin1.workers.dev',
    'https://zakupki-proxy.pages.dev',
  ];
  var CAPTURE_BRIDGE_ORIGIN =
    typeof window !== 'undefined' &&
    typeof window.CAPTURE_BRIDGE_ORIGIN === 'string' &&
    window.CAPTURE_BRIDGE_ORIGIN
      ? window.CAPTURE_BRIDGE_ORIGIN
      : CAPTURE_BRIDGE_ORIGINS[0];
  var WORKER_ACTIVE_ORIGIN_KEY = 'zakupki.worker.active_origin.v1';
  var CAPTURE_STORAGE_KEY = 'zakupki.captures.v1'; // legacy/worker origin key (kept for compat)
  var APP_CAPTURE_STORAGE_KEY = 'zakupki.app.captures.v1';
  var RELAY_CODE_KEY = 'zakupki.relay.code.v1';
  var RELAY_POLL_MS = 5000;
  var RELAY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var RELAY_CODE_LENGTH = 8;
  var CAPTURE_QUEUE_LIMIT = 20;
  var CAPTURE_TTL_MS = 24 * 60 * 60 * 1000;
  var RELAY_TAB_KEY = 'zakupki.capture.tab.v1';
  var RESERVATIONS_KEY = 'zakupki.capture.reservations.v1';
  var RESERVATION_TTL_MS = 10 * 60 * 1000;
  var APPLIED_BUFFER_KEY = 'zakupki.app.captures.applied.v1';
  var APPLIED_BUFFER_TTL_MS = 2 * 60 * 60 * 1000;

  var _relayCode = '';
  var _relayPullInFlight = false;
  var _relayManualRefresh = false;
  var _relayPollTimer = null;
  var _relayLastSync = 'Синхронизация: не выполнялась';
  var _relaySyncState = '';
  var _relayCodePersistWarned = false;
  var _tabId = '';

  var _appliedCaptureIds = Object.create(null);
  var _captureApplyMode = 'create';

  function _now() {
    return Date.now();
  }

  function _safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function _safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function _safeGetSessionStorage(key) {
    try {
      if (typeof sessionStorage === 'undefined' || !sessionStorage) return null;
      return sessionStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function _safeSetSessionStorage(key, value) {
    try {
      if (typeof sessionStorage === 'undefined' || !sessionStorage) return false;
      sessionStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function _randomHex(bytesCount) {
    var c =
      typeof crypto !== 'undefined' && crypto
        ? crypto
        : typeof window !== 'undefined' && window.crypto
          ? window.crypto
          : null;
    if (c && typeof c.getRandomValues === 'function') {
      var bytes = new Uint8Array(bytesCount);
      c.getRandomValues(bytes);
      var out = '';
      for (var i = 0; i < bytes.length; i++) {
        var h = bytes[i].toString(16);
        out += h.length === 1 ? '0' + h : h;
      }
      return out;
    }
    // Fallback (crypto unavailable): predictable but stable per call.
    return String(_now()) + '-' + String(bytesCount);
  }

  function _ensureTabId() {
    try {
      if (_tabId) return _tabId;
      var existing = _safeGetSessionStorage(RELAY_TAB_KEY);
      if (typeof existing === 'string' && existing.trim()) {
        _tabId = existing.trim();
        return _tabId;
      }
      var id = 'tab-' + _randomHex(8);
      _tabId = id;
      _safeSetSessionStorage(RELAY_TAB_KEY, id);
      return _tabId;
    } catch (e) {
      if (!_tabId) _tabId = 'tab-fallback';
      return _tabId;
    }
  }

  function _isValidReservationEntry(entry) {
    return (
      _isPlainObject(entry) &&
      typeof entry.tab === 'string' &&
      entry.tab.trim() !== '' &&
      typeof entry.at === 'number' &&
      Number.isFinite(entry.at) &&
      entry.at > 0
    );
  }

  function _pruneReservations(map, now) {
    var out = Object.create(null);
    if (!_isPlainObject(map)) return out;
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      var entry = map[id];
      if (!_isValidReservationEntry(entry)) continue;
      if (now - entry.at > RESERVATION_TTL_MS) continue;
      out[id] = { tab: String(entry.tab), at: entry.at };
    }
    return out;
  }

  function _readReservations() {
    try {
      var raw = _safeGetStorage(RESERVATIONS_KEY);
      if (!raw) return Object.create(null);
      var parsed = JSON.parse(raw);
      var pruned = _pruneReservations(parsed, _now());
      // Best-effort persist pruned state (ignore failures).
      try {
        var rawPruned = JSON.stringify(pruned);
        if (raw !== rawPruned) _safeSetStorage(RESERVATIONS_KEY, rawPruned);
      } catch (e2) {}
      return pruned;
    } catch (e) {
      return Object.create(null);
    }
  }

  function _writeReservations(map) {
    try {
      var pruned = _pruneReservations(map, _now());
      _safeSetStorage(RESERVATIONS_KEY, JSON.stringify(pruned));
      return pruned;
    } catch (e) {
      return null;
    }
  }

  function _isReservedByOther(id) {
    try {
      if (!id) return false;
      var tabId = _ensureTabId();
      var map = _readReservations();
      var entry = map[id];
      if (!_isValidReservationEntry(entry)) return false;
      return entry.tab !== tabId;
    } catch (e) {
      return false;
    }
  }

  function _reserveCapture(id) {
    try {
      if (!id) return false;
      var tabId = _ensureTabId();
      var map = _readReservations();
      var entry = map[id];
      if (_isValidReservationEntry(entry) && entry.tab !== tabId) return false;
      map[id] = { tab: tabId, at: _now() };
      _writeReservations(map);
      return true;
    } catch (e) {
      return false;
    }
  }

  function _releaseCapture(id) {
    try {
      if (!id) return false;
      var tabId = _ensureTabId();
      var map = _readReservations();
      var entry = map[id];
      if (!_isValidReservationEntry(entry)) return false;
      if (entry.tab !== tabId) return false;
      delete map[id];
      _writeReservations(map);
      return true;
    } catch (e) {
      return false;
    }
  }

  function _releaseTabReservations() {
    try {
      var tabId = _ensureTabId();
      var map = _readReservations();
      var changed = false;
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i++) {
        var id = keys[i];
        var entry = map[id];
        if (_isValidReservationEntry(entry) && entry.tab === tabId) {
          delete map[id];
          changed = true;
        }
      }
      if (changed) _writeReservations(map);
      return changed;
    } catch (e) {
      return false;
    }
  }

  function _isValidBufferEntry(entry) {
    if (!_isPlainObject(entry)) return false;
    if (typeof entry.id !== 'string' || !entry.id.trim()) return false;
    if (typeof entry.tab !== 'string' || !entry.tab.trim()) return false;
    if (typeof entry.at !== 'number' || !Number.isFinite(entry.at) || entry.at <= 0) return false;
    return !!normalizeAppCapture(entry.capture);
  }

  function _pruneAppliedBuffer(list, now) {
    var src = Array.isArray(list) ? list : [];
    var out = [];
    var seen = Object.create(null);
    for (var i = 0; i < src.length; i++) {
      var entry = src[i];
      if (!_isValidBufferEntry(entry)) continue;
      if (now - entry.at > APPLIED_BUFFER_TTL_MS) continue;
      var id = String(entry.id).trim();
      var tab = String(entry.tab).trim();
      var key = tab + '::' + id;
      if (seen[key]) continue;
      seen[key] = true;
      out.push({
        id: id,
        capture: normalizeAppCapture(entry.capture),
        tab: tab,
        at: entry.at,
      });
    }
    return out;
  }

  function _readAppliedBuffer() {
    try {
      var raw = _safeGetStorage(APPLIED_BUFFER_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      var pruned = _pruneAppliedBuffer(parsed, _now());
      try {
        var rawPruned = JSON.stringify(pruned);
        if (raw !== rawPruned) _safeSetStorage(APPLIED_BUFFER_KEY, rawPruned);
      } catch (e2) {}
      return pruned;
    } catch (e) {
      return [];
    }
  }

  function _writeAppliedBuffer(list) {
    try {
      var pruned = _pruneAppliedBuffer(list, _now());
      var ok = _safeSetStorage(APPLIED_BUFFER_KEY, JSON.stringify(pruned));
      if (!ok) return null;
      return pruned;
    } catch (e) {
      return null;
    }
  }

  function moveTabAppliedToBuffer(ids) {
    try {
      var list = Array.isArray(ids) ? ids : [];
      var wanted = Object.create(null);
      var hasWanted = false;
      for (var i = 0; i < list.length; i++) {
        var raw = list[i];
        var id = typeof raw === 'string' ? raw.trim() : String(raw || '').trim();
        if (!id) continue;
        wanted[id] = true;
        hasWanted = true;
      }
      if (!hasWanted) return [];

      var queue = getAppCaptureQueue();
      var queueById = Object.create(null);
      for (var q = 0; q < queue.length; q++) {
        if (queue[q] && queue[q].id) queueById[queue[q].id] = queue[q];
      }

      var tabId = _ensureTabId();
      var now = _now();
      var bufferBefore = _readAppliedBuffer();
      var buffer = bufferBefore.slice();
      var existingKeys = Object.create(null);
      for (var b = 0; b < buffer.length; b++) {
        if (buffer[b]) existingKeys[buffer[b].tab + '::' + buffer[b].id] = true;
      }

      var toMove = [];
      var toMoveIds = Object.create(null);
      for (var j = 0; j < list.length; j++) {
        var rid = typeof list[j] === 'string' ? list[j].trim() : String(list[j] || '').trim();
        if (!rid || !wanted[rid] || toMoveIds[rid]) continue;
        var capture = queueById[rid];
        if (!capture) continue;
        toMoveIds[rid] = true;
        toMove.push(rid);
        var key = tabId + '::' + rid;
        if (!existingKeys[key]) {
          buffer.push({ id: rid, capture: capture, tab: tabId, at: now });
          existingKeys[key] = true;
        }
      }
      if (toMove.length === 0) return [];

      var savedBuffer = _writeAppliedBuffer(buffer);
      if (!Array.isArray(savedBuffer)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось сохранить захваты. Данные остались в очереди.', 'error');
        }
        updateCaptureBridgeStatus();
        return [];
      }

      var nextQueue = [];
      for (var k = 0; k < queue.length; k++) {
        var item = queue[k];
        if (item && toMoveIds[item.id]) continue;
        nextQueue.push(item);
      }
      var savedQueue = saveAppCaptureQueue(nextQueue);
      if (!Array.isArray(savedQueue)) {
        _writeAppliedBuffer(bufferBefore);
        if (typeof showToast === 'function') {
          showToast('Не удалось сохранить захваты. Данные остались в очереди.', 'error');
        }
        updateCaptureBridgeStatus();
        return [];
      }

      updateCaptureBridgeStatus();
      return toMove;
    } catch (e) {
      console.debug('[capture-bridge] moveTabAppliedToBuffer failed', e);
      if (typeof showToast === 'function') {
        showToast('Не удалось сохранить захваты. Данные остались в очереди.', 'error');
      }
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
      return [];
    }
  }

  function restoreTabAppliedBuffer() {
    try {
      var tabId = _ensureTabId();
      var buffer = _readAppliedBuffer();
      var mine = [];
      var keep = [];
      for (var i = 0; i < buffer.length; i++) {
        var entry = buffer[i];
        if (entry && entry.tab === tabId) mine.push(entry);
        else keep.push(entry);
      }
      if (mine.length === 0) return 0;

      var queue = getAppCaptureQueue();
      var merged = queue.slice();
      for (var j = 0; j < mine.length; j++) {
        if (mine[j] && mine[j].capture) merged.push(mine[j].capture);
      }
      var savedQueue = saveAppCaptureQueue(merged);
      if (!Array.isArray(savedQueue)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось восстановить захваты из буфера.', 'error');
        }
        updateCaptureBridgeStatus();
        return 0;
      }

      var savedBuffer = _writeAppliedBuffer(keep);
      if (!Array.isArray(savedBuffer)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось обновить буфер захватов.', 'error');
        }
      }

      for (var r = 0; r < mine.length; r++) {
        try {
          _releaseCapture(mine[r].id);
        } catch (e3) {}
      }
      updateCaptureBridgeStatus();
      return mine.length;
    } catch (e) {
      console.debug('[capture-bridge] restoreTabAppliedBuffer failed', e);
      if (typeof showToast === 'function') {
        showToast('Не удалось восстановить захваты из буфера.', 'error');
      }
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
      return 0;
    }
  }

  function finalizeSubmittedCaptures(ids) {
    try {
      var list = Array.isArray(ids) ? ids : [];
      var submitted = Object.create(null);
      for (var i = 0; i < list.length; i++) {
        var raw = list[i];
        var id = typeof raw === 'string' ? raw.trim() : String(raw || '').trim();
        if (!id) continue;
        submitted[id] = true;
      }

      var tabId = _ensureTabId();
      var buffer = _readAppliedBuffer();
      var keepOtherTabs = [];
      var mySubmitted = [];
      var myUnsubmitted = [];
      for (var b = 0; b < buffer.length; b++) {
        var entry = buffer[b];
        if (!entry) continue;
        if (entry.tab !== tabId) {
          keepOtherTabs.push(entry);
          continue;
        }
        if (submitted[entry.id]) mySubmitted.push(entry);
        else myUnsubmitted.push(entry);
      }

      var queue = getAppCaptureQueue();
      var nextQueue = [];
      var seenQueue = Object.create(null);
      for (var q = 0; q < queue.length; q++) {
        var item = queue[q];
        if (!item || !item.id) continue;
        if (submitted[item.id]) continue;
        if (seenQueue[item.id]) continue;
        seenQueue[item.id] = true;
        nextQueue.push(item);
      }
      for (var u = 0; u < myUnsubmitted.length; u++) {
        var cap = myUnsubmitted[u] && myUnsubmitted[u].capture;
        var uid = myUnsubmitted[u] && myUnsubmitted[u].id;
        if (!cap || !uid || seenQueue[uid]) continue;
        seenQueue[uid] = true;
        nextQueue.push(cap);
      }

      var savedQueue = saveAppCaptureQueue(nextQueue);
      if (!Array.isArray(savedQueue)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось обновить очередь захватов.', 'error');
        }
        updateCaptureBridgeStatus();
        return { removed: 0, restored: 0, ok: false };
      }

      var savedBuffer = _writeAppliedBuffer(keepOtherTabs);
      if (!Array.isArray(savedBuffer)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось обновить буфер захватов.', 'error');
        }
      }

      for (var s = 0; s < mySubmitted.length; s++) {
        try {
          _releaseCapture(mySubmitted[s].id);
        } catch (e1) {}
      }
      for (var r = 0; r < myUnsubmitted.length; r++) {
        try {
          _releaseCapture(myUnsubmitted[r].id);
        } catch (e2) {}
      }

      _appliedCaptureIds = Object.create(null);
      updateCaptureBridgeStatus();
      return { removed: mySubmitted.length, restored: myUnsubmitted.length, ok: true };
    } catch (e) {
      console.debug('[capture-bridge] finalizeSubmittedCaptures failed', e);
      if (typeof showToast === 'function') {
        showToast('Не удалось обновить очередь захватов.', 'error');
      }
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
      return { removed: 0, restored: 0, ok: false };
    }
  }

  function _isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function _isHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try {
      var parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  function _toText(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function _normalizePrice(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') {
      var normalized = value.replace(/\s+/g, '').replace(',', '.');
      if (!normalized) return null;
      var num = Number(normalized);
      return Number.isFinite(num) ? num : null;
    }
    return null;
  }

  function _normalizeCharacteristics(value) {
    if (!_isPlainObject(value)) return Object.create(null);
    var out = Object.create(null);
    Object.keys(value).forEach(function (key) {
      var k = _toText(key);
      if (!k) return;
      var v = value[key];
      if (v === null || v === undefined) return;
      var text = String(v).trim();
      if (!text) return;
      out[k] = text;
    });
    return out;
  }

  function normalizeAppCapture(capture) {
    if (!_isPlainObject(capture)) return null;
    var id = typeof capture.id === 'string' ? capture.id.trim() : '';
    var ts = capture.ts;
    var sourceUrl = typeof capture.sourceUrl === 'string' ? capture.sourceUrl.trim() : '';
    if (!id) return null;
    if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return null;
    if (!_isHttpUrl(sourceUrl)) return null;
    if (!_isPlainObject(capture.product)) return null;

    var product = capture.product;
    var name = _toText(product.name);
    var price = _normalizePrice(product.price);
    if (
      product.price !== null &&
      product.price !== undefined &&
      product.price !== '' &&
      price === null
    ) {
      // invalid numeric price (e.g. NaN/Infinity/string junk) -> reject as malformed
      return null;
    }

    var priceDiscounted = _normalizePrice(product.priceDiscounted);

    return {
      id: id,
      ts: ts,
      sourceUrl: sourceUrl,
      product: {
        name: name,
        price: price,
        priceDiscounted: priceDiscounted,
        supplier: _toText(product.supplier),
        marketplace: _toText(product.marketplace),
        article: _toText(product.article),
        description: _toText(product.description),
        characteristics: _normalizeCharacteristics(product.characteristics),
      },
    };
  }

  function _normalizeQueue(list, now) {
    var src = Array.isArray(list) ? list : [];
    var map = Object.create(null);
    var order = [];
    for (var i = 0; i < src.length; i++) {
      var normalized = normalizeAppCapture(src[i]);
      if (!normalized) continue;
      if (now - normalized.ts > CAPTURE_TTL_MS) continue;
      var existing = map[normalized.id];
      if (!existing || normalized.ts >= existing.ts) {
        if (!existing) order.push(normalized.id);
        map[normalized.id] = normalized;
      }
    }
    var deduped = order.map(function (id) {
      return map[id];
    });
    deduped.sort(function (a, b) {
      return b.ts - a.ts;
    });
    if (deduped.length > CAPTURE_QUEUE_LIMIT) {
      deduped = deduped.slice(0, CAPTURE_QUEUE_LIMIT);
    }
    return deduped;
  }

  function getAppCaptureQueue() {
    try {
      var raw = _safeGetStorage(APP_CAPTURE_STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return _normalizeQueue(parsed, _now());
    } catch (e) {
      return [];
    }
  }

  function saveAppCaptureQueue(queue) {
    try {
      var deduped = _normalizeQueue(queue, _now());
      var ok = _safeSetStorage(APP_CAPTURE_STORAGE_KEY, JSON.stringify(deduped));
      if (!ok) return null;
      return deduped;
    } catch (e) {
      return null;
    }
  }

  function captureToPositionData(capture) {
    var normalized = normalizeAppCapture(capture);
    if (!normalized) return null;
    var product = normalized.product;
    var note = '';
    var priceDiscounted = product.priceDiscounted;
    var characteristics = product.characteristics || {};
    var keys = Object.keys(characteristics).filter(function (k) {
      return (
        characteristics[k] !== null &&
        characteristics[k] !== undefined &&
        String(characteristics[k]).trim() !== ''
      );
    });
    var description = _toText(product.description);

    if (
      typeof priceDiscounted === 'number' &&
      Number.isFinite(priceDiscounted) &&
      priceDiscounted > 0
    ) {
      note = 'Цена со скидкой: ' + priceDiscounted + ' ₽';
    } else if (keys.length > 0) {
      note =
        'Характеристики: ' +
        keys
          .map(function (k) {
            return k + ': ' + String(characteristics[k]).trim();
          })
          .join('; ');
    } else if (description) {
      note = description;
    }

    if (note.length > 300) {
      note = note.slice(0, 300);
    }

    var supplier = _toText(product.marketplace) || _toText(product.supplier) || '';

    return {
      name: product.name || '',
      price: product.price,
      qty: 1,
      supplier: supplier,
      article: product.article || '',
      link: normalized.sourceUrl || '',
      note: note,
    };
  }

  function setCaptureApplyMode(mode) {
    _captureApplyMode = mode === 'edit' ? 'edit' : mode === 'create' ? 'create' : '';
    updateCaptureBridgeStatus();
  }

  function resetCaptureApplyState() {
    try {
      restoreTabAppliedBuffer();
    } catch (e) {
      // ignore buffer restore failures
    }
    try {
      _releaseTabReservations();
    } catch (e) {
      // ignore reservation cleanup failures
    }
    _appliedCaptureIds = Object.create(null);
  }

  function _isCaptureApplied(id) {
    return !!(id && _appliedCaptureIds[id]);
  }

  function _markCaptureApplied(id) {
    if (id) _appliedCaptureIds[id] = true;
  }

  function _applyUnappliedCaptures() {
    var queue = getAppCaptureQueue();
    var appliedCount = 0;
    var appliedIds = [];
    for (var i = 0; i < queue.length; i++) {
      var capture = queue[i];
      if (!capture || !capture.id || _isCaptureApplied(capture.id)) continue;
      if (_isReservedByOther(capture.id)) continue;
      var mapped = captureToPositionData(capture);
      if (!mapped) continue;
      if (typeof addDetailRow !== 'function') continue;
      // Reserve before applying; if another tab won the race, skip.
      if (!_reserveCapture(capture.id)) continue;
      addDetailRow(mapped);
      var container = document.getElementById('purchase-items-container');
      var card =
        container && container.querySelector
          ? container.querySelector('.pos-card:last-child')
          : null;
      if (card && card.dataset) {
        card.dataset.captureId = capture.id;
      } else if (card && typeof card.setAttribute === 'function') {
        card.setAttribute('data-capture-id', capture.id);
      }
      _markCaptureApplied(capture.id);
      appliedIds.push(capture.id);
      appliedCount++;
    }
    if (appliedCount > 0) {
      var moved = moveTabAppliedToBuffer(appliedIds);
      if (!Array.isArray(moved) || moved.length === 0) {
        // Move failed: keep queue intact; undo in-memory applied marks for this batch.
        for (var u = 0; u < appliedIds.length; u++) {
          try {
            delete _appliedCaptureIds[appliedIds[u]];
          } catch (eUndo) {}
          try {
            _releaseCapture(appliedIds[u]);
          } catch (eRel) {}
        }
        try {
          var container2 = document.getElementById('purchase-items-container');
          if (container2 && typeof container2.querySelectorAll === 'function') {
            var rows = container2.querySelectorAll('[data-capture-id]');
            for (var rr = 0; rr < rows.length; rr++) {
              var row2 = rows[rr];
              var rid =
                row2 && row2.dataset && row2.dataset.captureId
                  ? String(row2.dataset.captureId)
                  : row2 && typeof row2.getAttribute === 'function'
                    ? String(row2.getAttribute('data-capture-id') || '')
                    : '';
              for (var m = 0; m < appliedIds.length; m++) {
                if (rid === appliedIds[m]) {
                  if (row2 && typeof row2.remove === 'function') row2.remove();
                  else if (
                    row2 &&
                    row2.parentNode &&
                    typeof row2.parentNode.removeChild === 'function'
                  )
                    row2.parentNode.removeChild(row2);
                  break;
                }
              }
            }
          }
        } catch (eDom2) {}
        updateCaptureBridgeStatus();
        return 0;
      }
      if (typeof calculateAllTotals === 'function') {
        calculateAllTotals();
      } else if (typeof updateHeaderSum === 'function') {
        updateHeaderSum();
      }
    }
    return appliedCount;
  }

  function applyCaptureQueueToCreateModal() {
    try {
      if (_captureApplyMode === 'edit') {
        updateCaptureBridgeStatus();
        return 0;
      }
      var appliedCount = _applyUnappliedCaptures();
      if (appliedCount > 0 && typeof showToast === 'function') {
        showToast('Добавлено позиций из захвата: ' + appliedCount, 'success');
      }
      updateCaptureBridgeStatus();
      return appliedCount;
    } catch (e) {
      console.debug('[capture-bridge] apply failed', e);
      updateCaptureBridgeStatus();
      return 0;
    }
  }

  function applyPendingCaptureToDataModal() {
    try {
      var tbody = document.getElementById('data-detail-tbody');
      if (!tbody || typeof window.addDataDetailRow !== 'function') return 0;
      var queue = getAppCaptureQueue();
      var appliedCount = 0;
      for (var i = 0; i < queue.length; i++) {
        var capture = queue[i];
        if (!capture || !capture.id) continue;
        if (_isReservedByOther(capture.id)) continue;
        if (tbody.querySelector('[data-capture-id="' + String(capture.id) + '"]')) continue;
        var mapped = captureToPositionData(capture);
        if (!mapped) continue;
        // Если есть единственная полностью пустая стартовая карточка — заполняем её вместо дубля.
        var existingCards = tbody.querySelectorAll('.data-pos-card');
        if (existingCards.length === 1 && typeof window.isDataDetailRowFilled === 'function') {
          if (!window.isDataDetailRowFilled(existingCards[0])) {
            existingCards[0].remove();
          }
        }
        window.addDataDetailRow(mapped);
        var card = tbody.querySelector('.data-pos-card:last-child');
        if (card && card.dataset) card.dataset.captureId = capture.id;
        appliedCount++;
      }
      if (appliedCount > 0) {
        if (typeof window.syncDataDetailTotals === 'function') window.syncDataDetailTotals();
        if (typeof showToast === 'function') {
          showToast('Добавлено позиций из захвата: ' + appliedCount, 'success');
        }
      }
      updateCaptureBridgeStatus();
      return appliedCount;
    } catch (e) {
      console.debug('[capture-bridge] data modal apply failed', e);
      return 0;
    }
  }

  function _normalizePastedCaptureEntry(entry, idx) {
    if (!_isPlainObject(entry)) return null;
    if (_isPlainObject(entry.product)) {
      var id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : '';
      var ts =
        typeof entry.ts === 'number' && Number.isFinite(entry.ts) && entry.ts > 0
          ? entry.ts
          : _now();
      var sourceUrl = typeof entry.sourceUrl === 'string' ? entry.sourceUrl.trim() : '';
      var prod = entry.product;
      var price = _normalizePrice(prod.price);
      var priceDiscounted = _normalizePrice(prod.priceDiscounted);
      return {
        id: id || 'clip-' + _randomHex(6) + '-' + idx,
        ts: ts,
        sourceUrl: _isHttpUrl(sourceUrl) ? sourceUrl : '',
        product: {
          name: _toText(prod.name || prod.title),
          price: price,
          priceDiscounted: priceDiscounted,
          supplier: _toText(prod.supplier || prod.seller || prod.brand),
          marketplace: _toText(prod.marketplace),
          article: _toText(prod.article || prod.sku),
          description: _toText(prod.description),
          characteristics: _normalizeCharacteristics(prod.characteristics),
        },
      };
    }
    var hasProductKey = ['name', 'title', 'price', 'article', 'supplier', 'marketplace'].some(
      function (k) {
        return entry[k] !== undefined && entry[k] !== null && String(entry[k]).trim() !== '';
      },
    );
    if (!hasProductKey) return null;
    var bareUrl =
      typeof entry.sourceUrl === 'string'
        ? entry.sourceUrl.trim()
        : typeof entry.url === 'string'
          ? entry.url.trim()
          : '';
    return {
      id:
        typeof entry.id === 'string' && entry.id.trim()
          ? entry.id.trim()
          : 'clip-' + _randomHex(6) + '-' + idx,
      ts: _now(),
      sourceUrl: _isHttpUrl(bareUrl) ? bareUrl : '',
      product: {
        name: _toText(entry.name || entry.title),
        price: _normalizePrice(entry.price),
        priceDiscounted: _normalizePrice(entry.priceDiscounted),
        supplier: _toText(entry.supplier || entry.seller || entry.brand),
        marketplace: _toText(entry.marketplace),
        article: _toText(entry.article || entry.sku),
        description: _toText(entry.description),
        characteristics: _normalizeCharacteristics(entry.characteristics),
      },
    };
  }

  function parseClipboardCapturePayload(rawText) {
    var text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text || (text.charAt(0) !== '{' && text.charAt(0) !== '[')) return null;
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return null;
    }
    var rawItems = null;
    if (_isPlainObject(parsed) && parsed.zakupkiCapture && Array.isArray(parsed.items)) {
      rawItems = parsed.items;
    } else if (Array.isArray(parsed)) {
      rawItems = parsed;
    } else if (_isPlainObject(parsed)) {
      rawItems = [parsed];
    }
    if (!rawItems || !rawItems.length) return null;
    var out = [];
    for (var i = 0; i < rawItems.length; i++) {
      var norm = _normalizePastedCaptureEntry(rawItems[i], i);
      if (norm) out.push(norm);
    }
    return out.length ? out : null;
  }

  function _pastedCaptureToPositionData(capture) {
    if (!capture || !_isPlainObject(capture.product)) return null;
    var product = capture.product;
    var note = '';
    var priceDiscounted = product.priceDiscounted;
    var characteristics = product.characteristics || {};
    var keys = Object.keys(characteristics).filter(function (k) {
      return (
        characteristics[k] !== null &&
        characteristics[k] !== undefined &&
        String(characteristics[k]).trim() !== ''
      );
    });
    var description = _toText(product.description);
    if (
      typeof priceDiscounted === 'number' &&
      Number.isFinite(priceDiscounted) &&
      priceDiscounted > 0
    ) {
      note = 'Цена со скидкой: ' + priceDiscounted + ' ₽';
    } else if (keys.length > 0) {
      note =
        'Характеристики: ' +
        keys
          .map(function (k) {
            return k + ': ' + String(characteristics[k]).trim();
          })
          .join('; ');
    } else if (description) {
      note = description;
    }
    if (note.length > 300) note = note.slice(0, 300);
    var supplier = _toText(product.marketplace) || _toText(product.supplier) || '';
    return {
      name: product.name || '',
      price: product.price,
      qty: 1,
      supplier: supplier,
      article: product.article || '',
      link: capture.sourceUrl || '',
      note: note,
    };
  }

  function _isCreateCardEmpty(card) {
    if (!card || typeof card.querySelector !== 'function') return false;
    return !['.det-name', '.det-price', '.det-supplier', '.det-link', '.det-article'].some(
      function (sel) {
        var el = card.querySelector(sel);
        return el && String(el.value || '').trim() !== '';
      },
    );
  }

  function _applyPastedCaptures(captures, opts) {
    var list = Array.isArray(captures) ? captures : [];
    if (!list.length || typeof document === 'undefined') return { added: 0, skipped: 0 };
    var container = document.getElementById(opts.containerId);
    if (!container || typeof opts.addRow !== 'function') return { added: 0, skipped: 0 };

    var existingCards = container.querySelectorAll(opts.cardSelector);
    if (existingCards.length === 1 && opts.isCardEmpty(existingCards[0])) {
      if (typeof existingCards[0].remove === 'function') existingCards[0].remove();
      else if (existingCards[0].parentNode)
        existingCards[0].parentNode.removeChild(existingCards[0]);
    }

    var added = 0;
    var skipped = 0;
    for (var i = 0; i < list.length; i++) {
      var cap = list[i];
      if (!cap || !cap.id) continue;
      var safeId = String(cap.id).replace(/["\\]/g, '');
      if (safeId && container.querySelector('[data-capture-id="' + safeId + '"]')) {
        skipped++;
        continue;
      }
      var mapped = _pastedCaptureToPositionData(cap);
      if (!mapped) continue;
      opts.addRow(mapped);
      var card = container.querySelector(opts.lastCardSelector);
      if (card && card.dataset) card.dataset.captureId = cap.id;
      else if (card && typeof card.setAttribute === 'function') {
        card.setAttribute('data-capture-id', cap.id);
      }
      added++;
    }

    if (added > 0) {
      if (typeof opts.afterAdd === 'function') opts.afterAdd();
      if (typeof showToast === 'function') {
        showToast('Добавлено позиций из буфера: ' + added, 'success');
      }
    } else if (skipped > 0 && typeof showToast === 'function') {
      showToast('Эти товары уже добавлены в заявку', 'info');
    }
    return { added: added, skipped: skipped };
  }

  function applyPastedCapturesToCreateModal(captures) {
    return _applyPastedCaptures(captures, {
      containerId: 'purchase-items-container',
      cardSelector: '.pos-card',
      lastCardSelector: '.pos-card:last-child',
      isCardEmpty: _isCreateCardEmpty,
      addRow: typeof addDetailRow === 'function' ? addDetailRow : null,
      afterAdd: function () {
        if (typeof calculateAllTotals === 'function') calculateAllTotals();
        if (typeof maybeAutoFillShortDesc === 'function') maybeAutoFillShortDesc();
        if (typeof window !== 'undefined' && typeof window.syncPositionScopeView === 'function') {
          window.syncPositionScopeView('create');
        }
        if (typeof renderEmptyState === 'function') renderEmptyState();
      },
    });
  }

  function applyPastedCapturesToDataModal(captures) {
    return _applyPastedCaptures(captures, {
      containerId: 'data-detail-tbody',
      cardSelector: '.data-pos-card',
      lastCardSelector: '.data-pos-card:last-child',
      isCardEmpty: function (card) {
        return (
          typeof window !== 'undefined' &&
          typeof window.isDataDetailRowFilled === 'function' &&
          !window.isDataDetailRowFilled(card)
        );
      },
      addRow:
        typeof window !== 'undefined' && typeof window.addDataDetailRow === 'function'
          ? window.addDataDetailRow
          : null,
      afterAdd: function () {
        if (typeof window !== 'undefined' && typeof window.syncDataDetailTotals === 'function') {
          window.syncDataDetailTotals();
        }
      },
    });
  }

  function _openClipboardPastePrompt(scope) {
    if (typeof document === 'undefined') return;
    var anchorId = scope === 'data' ? 'data-capture-paste' : 'capture-bridge-paste';
    var anchor = document.getElementById(anchorId);
    var host = anchor && anchor.parentNode ? anchor.parentNode : document.body;
    if (!host) return;
    var existing = document.getElementById('capture-paste-inline');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var wrap = document.createElement('span');
    wrap.id = 'capture-paste-inline';
    wrap.className = 'capture-paste-inline';
    var inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'capture-paste-inline__input';
    inp.placeholder = 'Нажмите Ctrl+V…';
    inp.setAttribute('aria-label', 'Вставьте данные из расширения через Ctrl+V');
    var closeSelf = function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    };
    inp.addEventListener('paste', function (e) {
      var text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      var parsed = parseClipboardCapturePayload(text);
      e.preventDefault();
      closeSelf();
      if (parsed) {
        if (scope === 'data') applyPastedCapturesToDataModal(parsed);
        else applyPastedCapturesToCreateModal(parsed);
      } else if (typeof showToast === 'function') {
        showToast('В буфере не найдены товары из расширения.', 'warning');
      }
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSelf();
    });
    inp.addEventListener('blur', function () {
      setTimeout(closeSelf, 150);
    });
    wrap.appendChild(inp);
    host.appendChild(wrap);
    inp.focus();
  }

  function pasteCaptureFromClipboardOrPrompt(scope) {
    var applyFn =
      scope === 'data' ? applyPastedCapturesToDataModal : applyPastedCapturesToCreateModal;
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.readText === 'function'
    ) {
      return navigator.clipboard.readText().then(
        function (text) {
          var parsed = parseClipboardCapturePayload(text);
          if (parsed) {
            applyFn(parsed);
            return true;
          }
          if (typeof showToast === 'function') {
            showToast(
              'В буфере нет товаров из расширения. Скопируйте их в расширении и нажмите Ctrl+V.',
              'info',
            );
          }
          return false;
        },
        function () {
          _openClipboardPastePrompt(scope);
          return false;
        },
      );
    }
    _openClipboardPastePrompt(scope);
    return Promise.resolve(false);
  }

  function applyPendingCaptureOnButton() {
    try {
      if (_captureApplyMode === 'edit') {
        updateCaptureBridgeStatus();
        return 0;
      }
      var appliedCount = _applyUnappliedCaptures();
      if (appliedCount > 0 && typeof showToast === 'function') {
        showToast('Добавлено позиций из захвата: ' + appliedCount, 'success');
      }
      updateCaptureBridgeStatus();
      return appliedCount;
    } catch (e) {
      console.debug('[capture-bridge] apply button failed', e);
      updateCaptureBridgeStatus();
      return 0;
    }
  }

  function clearCaptureIds(ids) {
    try {
      var list = Array.isArray(ids) ? ids : [];
      var wanted = Object.create(null);
      var hasWanted = false;
      for (var i = 0; i < list.length; i++) {
        var raw = list[i];
        var id = typeof raw === 'string' ? raw.trim() : String(raw || '').trim();
        if (!id) continue;
        wanted[id] = true;
        hasWanted = true;
      }
      if (!hasWanted) return 0;

      var queue = getAppCaptureQueue();
      var next = [];
      var removedIds = [];
      var removedMap = Object.create(null);
      for (var j = 0; j < queue.length; j++) {
        var item = queue[j];
        if (item && wanted[item.id]) {
          removedIds.push(String(item.id));
          removedMap[String(item.id)] = true;
        } else {
          next.push(item);
        }
      }

      var buffer = _readAppliedBuffer();
      var nextBuffer = [];
      var bufferChanged = false;
      for (var b = 0; b < buffer.length; b++) {
        var entry = buffer[b];
        if (entry && wanted[entry.id]) {
          bufferChanged = true;
          if (!removedMap[entry.id]) {
            removedIds.push(String(entry.id));
            removedMap[String(entry.id)] = true;
          }
        } else {
          nextBuffer.push(entry);
        }
      }

      if (removedIds.length === 0) {
        updateCaptureBridgeStatus();
        return 0;
      }

      if (bufferChanged) {
        var savedBuffer = _writeAppliedBuffer(nextBuffer);
        if (!Array.isArray(savedBuffer)) {
          if (typeof showToast === 'function') {
            showToast('Не удалось очистить очередь захватов.', 'error');
          }
          updateCaptureBridgeStatus();
          return 0;
        }
      }

      var saved = saveAppCaptureQueue(next);
      if (!Array.isArray(saved)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось очистить очередь захватов.', 'error');
        }
        updateCaptureBridgeStatus();
        return 0;
      }

      for (var r = 0; r < removedIds.length; r++) {
        try {
          _releaseCapture(removedIds[r]);
        } catch (e2) {}
      }
      updateCaptureBridgeStatus();
      return removedIds.length;
    } catch (e) {
      console.debug('[capture-bridge] clear ids failed', e);
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
      return 0;
    }
  }

  function clearAllCaptures() {
    try {
      var queue = getAppCaptureQueue();
      var ids = [];
      for (var i = 0; i < queue.length; i++) {
        if (queue[i] && queue[i].id) ids.push(String(queue[i].id));
      }
      var buffer = _readAppliedBuffer();
      var tabId = _ensureTabId();
      var keepBuffer = [];
      for (var b = 0; b < buffer.length; b++) {
        var entry = buffer[b];
        if (!entry) continue;
        if (entry.tab === tabId) {
          if (entry.id) ids.push(String(entry.id));
        } else {
          keepBuffer.push(entry);
        }
      }

      var savedBuffer = _writeAppliedBuffer(keepBuffer);
      if (!Array.isArray(savedBuffer)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось очистить очередь захватов.', 'error');
        }
        updateCaptureBridgeStatus();
        return false;
      }

      var saved = saveAppCaptureQueue([]);
      if (!Array.isArray(saved)) {
        if (typeof showToast === 'function') {
          showToast('Не удалось очистить очередь захватов.', 'error');
        }
        updateCaptureBridgeStatus();
        return false;
      }
      for (var j = 0; j < ids.length; j++) {
        try {
          _releaseCapture(ids[j]);
        } catch (e2) {}
      }
      try {
        _releaseTabReservations();
      } catch (e3) {}
      _appliedCaptureIds = Object.create(null);
      updateCaptureBridgeStatus();
      if (typeof showToast === 'function') {
        showToast('Очередь захватов очищена.', 'success');
      }
      return true;
    } catch (e) {
      console.debug('[capture-bridge] clear all failed', e);
      if (typeof showToast === 'function') {
        showToast('Не удалось очистить очередь захватов.', 'error');
      }
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
      return false;
    }
  }

  function handleClearClick() {
    try {
      if (typeof window === 'undefined' || typeof window.confirm !== 'function') {
        return false;
      }
      var ok = !!window.confirm('Очистить очередь захватов?');
      if (!ok) return false;
      return clearAllCaptures();
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось очистить очередь захватов.', 'error');
      }
      return false;
    }
  }

  function clearAppliedCaptures() {
    try {
      var container = document.getElementById('purchase-items-container');
      if (!container || typeof container.querySelectorAll !== 'function') return 0;
      var ids = [];
      var rows = container.querySelectorAll('[data-capture-id]');
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var id = '';
        if (row && row.dataset && row.dataset.captureId) id = String(row.dataset.captureId);
        else if (row && typeof row.getAttribute === 'function')
          id = String(row.getAttribute('data-capture-id') || '');
        id = id.trim();
        if (id) ids.push(id);
      }
      return clearCaptureIds(ids);
    } catch (e) {
      console.debug('[capture-bridge] clear failed', e);
      return 0;
    }
  }

  function _generateRelayCode() {
    var out = '';
    var alphabet = RELAY_CODE_ALPHABET;
    var len = RELAY_CODE_LENGTH;
    try {
      var c =
        typeof crypto !== 'undefined' && crypto
          ? crypto
          : typeof window !== 'undefined' && window.crypto
            ? window.crypto
            : null;
      if (c && typeof c.getRandomValues === 'function') {
        var bytes = new Uint8Array(len);
        c.getRandomValues(bytes);
        for (var i = 0; i < len; i++) {
          out += alphabet.charAt(bytes[i] % alphabet.length);
        }
        return out;
      }
    } catch (e) {
      // fall through
    }
    // No Math.random fallback (brief forbids). Crypto unavailable => error.
    return '';
  }

  function _isValidRelayCode(code) {
    return typeof code === 'string' && /^[A-Z2-9]{8}$/.test(code);
  }

  function ensureRelayCode() {
    try {
      if (_isValidRelayCode(_relayCode)) return _relayCode;
    } catch (e) {}

    try {
      var existing = _safeGetStorage(RELAY_CODE_KEY);
      if (_isValidRelayCode(existing)) {
        _relayCode = existing;
        return _relayCode;
      }
    } catch (e) {
      // ignore read failure and try to generate
    }

    var code = _generateRelayCode();
    if (!_isValidRelayCode(code)) {
      _relayCode = '';
      _setSyncState('error', 'Синхронизация: ошибка');
      if (typeof showToast === 'function') {
        showToast('Не удалось создать код синхронизации.', 'error');
      }
      updateCaptureBridgeStatus();
      return _relayCode;
    }

    var persisted = _safeSetStorage(RELAY_CODE_KEY, code);
    if (!persisted) {
      // Do not claim saved; keep stable display code; warn once.
      _relayCode = code;
      _setSyncState('error', 'Синхронизация: ошибка');
      if (!_relayCodePersistWarned && typeof showToast === 'function') {
        _relayCodePersistWarned = true;
        showToast('Не удалось сохранить код синхронизации.', 'error');
      } else {
        _relayCodePersistWarned = true;
      }
      updateCaptureBridgeStatus();
      return _relayCode;
    }

    _relayCode = code;
    return _relayCode;
  }

  function _setSyncState(state, message) {
    _relaySyncState = state || '';
    _relayLastSync = message || '';
  }

  function _normalizeOrigin(raw) {
    var value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) return '';
    try {
      var u = new URL(value);
      if (u.protocol !== 'https:') return '';
      if (u.username || u.password) return '';
      return u.origin;
    } catch (e) {
      return '';
    }
  }

  function _workerOrigins() {
    var out = [];
    var push = function (candidate) {
      var origin = _normalizeOrigin(candidate);
      if (origin && out.indexOf(origin) === -1) out.push(origin);
    };
    var configuredOrigin =
      typeof window !== 'undefined' && typeof window.LINK_PARSER_WORKER_URL === 'string'
        ? _normalizeOrigin(window.LINK_PARSER_WORKER_URL)
        : '';
    if (configuredOrigin) push(configuredOrigin);
    if (typeof window !== 'undefined' && Array.isArray(window.CAPTURE_BRIDGE_ORIGINS)) {
      window.CAPTURE_BRIDGE_ORIGINS.forEach(push);
    }
    var savedActiveOrigin = _normalizeOrigin(_safeGetStorage(WORKER_ACTIVE_ORIGIN_KEY));
    if (
      savedActiveOrigin &&
      (savedActiveOrigin === configuredOrigin ||
        CAPTURE_BRIDGE_ORIGINS.indexOf(savedActiveOrigin) !== -1)
    ) {
      push(savedActiveOrigin);
    }
    push(CAPTURE_BRIDGE_ORIGIN);
    CAPTURE_BRIDGE_ORIGINS.forEach(push);
    return out;
  }

  function _activeWorkerOrigin() {
    var list = _workerOrigins();
    return list[0] || CAPTURE_BRIDGE_ORIGIN;
  }

  function _fetchWorker(path, init, timeoutMs) {
    var origins = _workerOrigins();
    var idx = 0;
    var lastErr = null;
    var lastRes = null;

    function attempt() {
      if (idx >= origins.length) {
        if (lastRes) return Promise.resolve(lastRes);
        return Promise.reject(lastErr || new Error('Worker unavailable'));
      }
      var origin = origins[idx++];
      var ctrl = null;
      var timer = null;
      var reqInit = init ? Object.assign({}, init) : {};
      var authHeaders =
        typeof window !== 'undefined' && typeof window.getWorkerAuthHeaders === 'function'
          ? window.getWorkerAuthHeaders()
          : {};
      if (authHeaders && (authHeaders['X-Bitrix-Domain'] || authHeaders['X-Bitrix-Auth'])) {
        reqInit.headers = Object.assign({}, authHeaders, reqInit.headers || {});
      }
      if (!reqInit.signal && timeoutMs > 0 && typeof AbortController !== 'undefined') {
        ctrl = new AbortController();
        reqInit.signal = ctrl.signal;
        timer = setTimeout(function () {
          try {
            ctrl.abort();
          } catch (e) {}
        }, timeoutMs);
      }
      return fetch(origin + path, reqInit).then(
        function (response) {
          if (timer) clearTimeout(timer);
          if (response && response.status >= 500 && idx < origins.length) {
            lastRes = response;
            return attempt();
          }
          if (response && response.status < 500) {
            _safeSetStorage(WORKER_ACTIVE_ORIGIN_KEY, origin);
            if (typeof window !== 'undefined') window.CAPTURE_BRIDGE_ORIGIN = origin;
          }
          return response;
        },
        function (err) {
          if (timer) clearTimeout(timer);
          lastErr = err;
          return attempt();
        },
      );
    }

    return attempt();
  }

  function pullRelayCaptures() {
    try {
      if (_relayPullInFlight) return Promise.resolve(null);
      _relayPullInFlight = true;
      var code = ensureRelayCode();
      if (!_isValidRelayCode(code)) {
        _setSyncState('error', 'Синхронизация: ошибка');
        _relayPullInFlight = false;
        updateCaptureBridgeStatus();
        return Promise.resolve(null);
      }

      return _fetchWorker(
        '/relay/pull',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: code }),
        },
        8000,
      )
        .then(function (response) {
          if (!response || !response.ok) {
            _setSyncState('error', 'Синхронизация: ошибка');
            updateCaptureBridgeStatus();
            return null;
          }
          return response
            .json()
            .catch(function () {
              return null;
            })
            .then(function (data) {
              if (!data || !Array.isArray(data.captures)) {
                _setSyncState('error', 'Синхронизация: ошибка');
                updateCaptureBridgeStatus();
                return null;
              }

              var incoming = data.captures;
              var existingQueue = getAppCaptureQueue();
              var existingIds = Object.create(null);
              for (var i = 0; i < existingQueue.length; i++) {
                if (existingQueue[i] && existingQueue[i].id)
                  existingIds[existingQueue[i].id] = true;
              }

              var normalizedIncoming = [];
              var normalizedIncomingIds = Object.create(null);
              for (var j = 0; j < incoming.length; j++) {
                var normalized = normalizeAppCapture(incoming[j]);
                if (!normalized) continue;
                if (normalizedIncomingIds[normalized.id]) continue;
                normalizedIncomingIds[normalized.id] = true;
                normalizedIncoming.push(normalized);
              }

              var merged = existingQueue.slice();
              for (var k = 0; k < normalizedIncoming.length; k++) {
                merged.push(normalizedIncoming[k]);
              }
              var saved = saveAppCaptureQueue(merged);
              if (!Array.isArray(saved)) {
                _setSyncState('error', 'Синхронизация: ошибка');
                if (typeof showToast === 'function') {
                  showToast('Не удалось сохранить захваты из синхронизации.', 'error');
                }
                updateCaptureBridgeStatus();
                return null;
              }

              var savedIds = Object.create(null);
              for (var s = 0; s < saved.length; s++) {
                if (saved[s] && saved[s].id) savedIds[saved[s].id] = true;
              }

              var idsToAck = [];
              for (var n = 0; n < normalizedIncoming.length; n++) {
                var nid = normalizedIncoming[n].id;
                if (savedIds[nid]) idsToAck.push(nid);
              }

              var newCount = 0;
              for (var m = 0; m < normalizedIncoming.length; m++) {
                var mid = normalizedIncoming[m].id;
                if (!existingIds[mid] && savedIds[mid]) newCount++;
              }

              var finishOk = function () {
                _setSyncState('ok', 'Синхронизация: ок');
                if (!_relayManualRefresh && newCount > 0 && typeof showToast === 'function') {
                  showToast('Получено новых захватов: ' + newCount, 'success');
                }
                updateCaptureBridgeStatus();
                try {
                  saved.newCount = newCount;
                } catch (eNewCount) {}
                return saved;
              };

              if (idsToAck.length === 0) {
                return finishOk();
              }

              var ackCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
              var ackTimer = ackCtrl
                ? setTimeout(function () {
                    try {
                      ackCtrl.abort();
                    } catch (e) {}
                  }, 8000)
                : null;
              return fetch(_activeWorkerOrigin() + '/relay/ack', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: code, ids: idsToAck }),
                signal: ackCtrl ? ackCtrl.signal : undefined,
              })
                .then(function (ackResponse) {
                  if (ackTimer) clearTimeout(ackTimer);
                  if (!ackResponse || !ackResponse.ok) {
                    _setSyncState('warning', 'Синхронизация: предупреждение (ack)');
                    updateCaptureBridgeStatus();
                    try {
                      saved.newCount = newCount;
                    } catch (eNewCount2) {}
                    return saved;
                  }
                  return finishOk();
                })
                .catch(function () {
                  if (ackTimer) clearTimeout(ackTimer);
                  _setSyncState('warning', 'Синхронизация: предупреждение (ack)');
                  updateCaptureBridgeStatus();
                  try {
                    saved.newCount = newCount;
                  } catch (eNewCount3) {}
                  return saved;
                });
            });
        })
        .catch(function () {
          _setSyncState('error', 'Синхронизация: ошибка');
          updateCaptureBridgeStatus();
          return null;
        })
        .then(
          function (result) {
            _relayPullInFlight = false;
            return result;
          },
          function (err) {
            _relayPullInFlight = false;
            _setSyncState('error', 'Синхронизация: ошибка');
            updateCaptureBridgeStatus();
            return null;
          },
        );
    } catch (e) {
      _relayPullInFlight = false;
      _setSyncState('error', 'Синхронизация: ошибка');
      updateCaptureBridgeStatus();
      return Promise.resolve(null);
    }
  }

  function updateCaptureBridgeStatus() {
    try {
      var code = _relayCode || '';
      if (!code) {
        try {
          var stored = _safeGetStorage(RELAY_CODE_KEY);
          if (_isValidRelayCode(stored)) code = stored;
        } catch (e) {}
      }
      var bridgeEl =
        typeof document !== 'undefined' && typeof document.querySelector === 'function'
          ? document.querySelector('.capture-bridge')
          : null;
      var statusEl = document.getElementById('capture-bridge-status');
      var applyBtn = document.getElementById('capture-bridge-apply');
      var refreshBtn = document.getElementById('capture-bridge-refresh');
      var clearBtn = document.getElementById('capture-bridge-clear');
      var queue = getAppCaptureQueue();
      var total = queue.length;
      var unapplied = 0;
      for (var i = 0; i < queue.length; i++) {
        var cid = queue[i] && queue[i].id;
        if (cid && !_isReservedByOther(cid)) {
          unapplied++;
        }
      }
      var tabId = _ensureTabId();
      var buffer = _readAppliedBuffer();
      var applied = 0;
      for (var b = 0; b < buffer.length; b++) {
        if (buffer[b] && buffer[b].tab === tabId) applied++;
      }

      var openCollectorEl = document.getElementById('capture-bridge-open-collector');
      var dataInstallEl = document.getElementById('data-ext-install-btn');
      var collectorHref = '';
      if (openCollectorEl || dataInstallEl) {
        var collectorOrigin = _activeWorkerOrigin();
        collectorHref =
          code && _isValidRelayCode(code)
            ? collectorOrigin + '/extension?code=' + encodeURIComponent(code)
            : collectorOrigin + '/extension';
        if (openCollectorEl) openCollectorEl.href = collectorHref;
        if (dataInstallEl) dataInstallEl.href = collectorHref;
      }

      var installCodeEl = document.getElementById('ext-install-code');
      if (installCodeEl) {
        installCodeEl.textContent = code || '—';
      }
      var installOnlineLink = document.getElementById('ext-install-online-link');
      if (installOnlineLink && collectorHref) {
        installOnlineLink.href = collectorHref;
      }

      var syncText = _relayLastSync || 'не синхронизировано';
      var statusText = syncText + ' · в очереди: ' + total;
      if (applied > 0) {
        statusText = syncText + ' · применено: ' + applied + ' · в очереди: ' + total;
      }

      if (statusEl) {
        statusEl.textContent = statusText;
        statusEl.hidden = true;
      }

      if (refreshBtn) {
        refreshBtn.title = 'Обновить захваты · ' + syncText;
        if (typeof refreshBtn.setAttribute === 'function') {
          refreshBtn.setAttribute('aria-label', 'Обновить захваты');
        }
      }

      if (clearBtn) {
        var clearTitle =
          applied > 0
            ? 'Очистить очередь захватов · применено: ' + applied + ' · в очереди: ' + total
            : 'Очистить очередь захватов · в очереди: ' + total;
        clearBtn.title = clearTitle;
        if (typeof clearBtn.setAttribute === 'function') {
          clearBtn.setAttribute('aria-label', clearTitle);
        }
      }

      if (bridgeEl && typeof bridgeEl.setAttribute === 'function') {
        var state = _relaySyncState || '';
        if (state === 'error' || state === 'warning' || state === 'ok') {
          bridgeEl.setAttribute('data-state', state === 'warning' ? 'warn' : state);
        } else {
          bridgeEl.removeAttribute('data-state');
        }
      }

      if (applyBtn) {
        var showApply = _captureApplyMode !== 'edit' && unapplied > 0;
        applyBtn.hidden = !showApply;
        applyBtn.disabled = _captureApplyMode === 'edit';
        applyBtn.textContent = 'Применить захват (' + unapplied + ')';
      }

      var dataApplyBtn = document.getElementById('data-capture-apply');
      if (dataApplyBtn) {
        var dataTbody = document.getElementById('data-detail-tbody');
        var dataUnapplied = 0;
        for (var j = 0; j < queue.length; j++) {
          var dcid = queue[j] && queue[j].id;
          if (!dcid || _isReservedByOther(dcid)) continue;
          if (dataTbody && dataTbody.querySelector('[data-capture-id="' + String(dcid) + '"]')) {
            continue;
          }
          dataUnapplied++;
        }
        dataApplyBtn.hidden = dataUnapplied === 0;
        dataApplyBtn.textContent = 'Применить захват (' + dataUnapplied + ')';
      }
    } catch (e) {
      console.debug('[capture-bridge] status update failed', e);
    }
  }

  function _stopRelayPolling() {
    if (_relayPollTimer !== null) {
      try {
        clearInterval(_relayPollTimer);
      } catch (e) {}
      _relayPollTimer = null;
    }
  }

  function handleRefreshClick() {
    var btn =
      typeof document !== 'undefined' && document && typeof document.getElementById === 'function'
        ? document.getElementById('capture-bridge-refresh')
        : null;
    try {
      if (_relayPullInFlight) {
        _setSyncState('', 'Синхронизация уже выполняется');
        updateCaptureBridgeStatus();
        return Promise.resolve(null);
      }
      if (btn) btn.disabled = true;
      _setSyncState('', 'Синхронизация: выполняется...');
      updateCaptureBridgeStatus();

      _relayManualRefresh = true;
      return Promise.resolve(refreshCaptureRelay())
        .then(function (result) {
          if (Array.isArray(result)) {
            var count =
              result && typeof result.newCount === 'number' && Number.isFinite(result.newCount)
                ? result.newCount
                : 0;
            if (typeof showToast === 'function') {
              showToast('Новых захватов: ' + count, 'success');
            }
            updateCaptureBridgeStatus();
            return result;
          }
          _setSyncState('error', 'Синхронизация: ошибка');
          updateCaptureBridgeStatus();
          if (typeof showToast === 'function') {
            showToast('Ошибка синхронизации', 'error');
          }
          return result;
        })
        .catch(function () {
          _setSyncState('error', 'Синхронизация: ошибка');
          updateCaptureBridgeStatus();
          if (typeof showToast === 'function') {
            showToast('Ошибка синхронизации', 'error');
          }
          return null;
        })
        .finally(function () {
          _relayManualRefresh = false;
          if (btn) btn.disabled = false;
        });
    } catch (e) {
      _relayManualRefresh = false;
      if (btn) btn.disabled = false;
      _setSyncState('error', 'Синхронизация: ошибка');
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
      if (typeof showToast === 'function') {
        showToast('Ошибка синхронизации', 'error');
      }
      return Promise.resolve(null);
    }
  }

  function refreshCaptureRelay() {
    try {
      ensureRelayCode();
      updateCaptureBridgeStatus();
      return pullRelayCaptures();
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  function openCaptureBridge() {
    return refreshCaptureRelay();
  }

  function _isModalCancelControl(target) {
    try {
      if (!target || typeof target.closest !== 'function') return false;
      var btn = target.closest('button, [role="button"], a');
      if (!btn) return false;
      if (
        btn.classList &&
        typeof btn.classList.contains === 'function' &&
        btn.classList.contains('btn-close')
      ) {
        return true;
      }
      var text = '';
      if (typeof btn.textContent === 'string') text = btn.textContent.trim();
      if (text === 'Отмена' || text === 'Отменить') return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function _handleCreateModalClick(event) {
    try {
      var target = event ? event.target : null;
      if (_isModalCancelControl(target)) {
        restoreTabAppliedBuffer();
        _releaseTabReservations();
        _appliedCaptureIds = Object.create(null);
        updateCaptureBridgeStatus();
      }
    } catch (e) {
      // no throw
    }
  }

  function _handleBeforeUnload() {
    try {
      restoreTabAppliedBuffer();
      _releaseTabReservations();
      _appliedCaptureIds = Object.create(null);
    } catch (e) {
      // no throw
    }
  }

  function _getEmbeddedExtBundle() {
    try {
      var bundle = typeof window !== 'undefined' ? window.__ZAKUPKI_EXT_BUNDLE : null;
      var hasZip = bundle && typeof bundle.zipBase64 === 'string' && bundle.zipBase64.length > 0;
      var hasFiles = bundle && Array.isArray(bundle.files) && bundle.files.length > 0;
      if (hasZip || hasFiles) {
        return bundle;
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  function _isSafeBundlePath(filePath) {
    if (typeof filePath !== 'string' || !filePath) return false;
    if (filePath.indexOf('\\') !== -1) return false;
    if (filePath.charAt(0) === '/') return false;
    var parts = filePath.split('/');
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i] || parts[i] === '.' || parts[i] === '..') return false;
    }
    return /^[A-Za-z0-9._/-]+$/.test(filePath);
  }

  function _setInstallStatus(text) {
    try {
      if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
      var statusEl = document.getElementById('ext-install-status');
      if (statusEl) statusEl.textContent = text || '';
    } catch (e) {
      // no throw
    }
  }

  function _fallbackCopyText(text) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return false;
    }
    var textarea = document.createElement('textarea');
    textarea.value = text;
    if (textarea.style) {
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.left = '-9999px';
    }
    var parent = document.body || document.documentElement;
    if (!parent || typeof parent.appendChild !== 'function') return false;
    parent.appendChild(textarea);
    try {
      if (typeof textarea.focus === 'function') textarea.focus();
      if (typeof textarea.select === 'function') textarea.select();
      return typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch (e) {
      return false;
    } finally {
      if (typeof parent.removeChild === 'function') {
        parent.removeChild(textarea);
      }
    }
  }

  function _copyInstallText(text, okMsg) {
    if (!text) return;
    var onDone = function () {
      _setInstallStatus(okMsg);
      if (typeof showToast === 'function') {
        showToast(okMsg, 'success');
      }
    };
    var onFail = function () {
      var errMsg = 'Не удалось скопировать автоматически — выделите и скопируйте вручную';
      _setInstallStatus(errMsg);
      if (typeof showToast === 'function') {
        showToast(errMsg, 'error');
      }
    };
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      navigator.clipboard.writeText(text).then(onDone, function () {
        if (_fallbackCopyText(text)) {
          onDone();
        } else {
          onFail();
        }
      });
      return;
    }
    if (_fallbackCopyText(text)) {
      onDone();
    } else {
      onFail();
    }
  }

  function _decodeBase64Bytes(base64) {
    var decoder = typeof atob === 'function' ? atob : null;
    if (!decoder && typeof window !== 'undefined' && typeof window.atob === 'function') {
      decoder = window.atob;
    }
    var binary = decoder ? decoder(base64) : '';
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function _triggerBytesDownload(payload, mimeType, base64Fallback, filename) {
    var urlApi =
      typeof URL !== 'undefined'
        ? URL
        : typeof window !== 'undefined' && window.URL
          ? window.URL
          : null;
    var href = '';
    var objectUrl = '';
    if (typeof Blob === 'function' && urlApi && typeof urlApi.createObjectURL === 'function') {
      var blob = new Blob([payload], { type: mimeType });
      objectUrl = urlApi.createObjectURL(blob);
      href = objectUrl;
    } else if (base64Fallback) {
      href = 'data:' + mimeType + ';base64,' + base64Fallback;
    } else {
      href = 'data:' + mimeType + ';charset=utf-8,' + encodeURIComponent(String(payload || ''));
    }

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      var link = document.createElement('a');
      link.href = href;
      link.download = filename;
      if (link.style) link.style.display = 'none';
      var parent = document.body || document.documentElement;
      if (parent && typeof parent.appendChild === 'function') {
        parent.appendChild(link);
      }
      if (typeof link.click === 'function') {
        link.click();
      }
      if (parent && typeof parent.removeChild === 'function') {
        parent.removeChild(link);
      }
    }

    if (objectUrl && urlApi && typeof urlApi.revokeObjectURL === 'function') {
      var revokeTimer = setTimeout(function () {
        try {
          urlApi.revokeObjectURL(objectUrl);
        } catch (e) {}
      }, 60000);
      if (revokeTimer && typeof revokeTimer.unref === 'function') {
        revokeTimer.unref();
      }
    }
  }

  function _downloadZipVariant(kind) {
    var isFirefox = kind === 'firefox';
    var bundle = _getEmbeddedExtBundle();
    var b64 = bundle ? (isFirefox ? bundle.firefoxZipBase64 : bundle.zipBase64) : '';
    if (!bundle || typeof b64 !== 'string' || !b64) {
      var missingMsg = 'Встроенный архив недоступен — пересоберите приложение';
      _setInstallStatus(missingMsg);
      if (typeof showToast === 'function') {
        showToast(missingMsg, 'error');
      }
      return { ok: false, reason: 'no_bundle' };
    }
    var filename = isFirefox ? 'zakupki-capture-firefox.zip' : 'zakupki-capture-extension.zip';
    try {
      var bytes = _decodeBase64Bytes(b64);
      _triggerBytesDownload(bytes, 'application/zip', b64, filename);
      var okMsg = 'Архив расширения скачан: ' + filename;
      _setInstallStatus(okMsg);
      if (typeof showToast === 'function') {
        showToast('Архив расширения скачан', 'success');
      }
      return {
        ok: true,
        bytes: bytes,
        size: bytes.length,
        version: bundle.version || '',
      };
    } catch (e) {
      var errMsg = 'Не удалось подготовить архив расширения';
      _setInstallStatus(errMsg);
      if (typeof showToast === 'function') {
        showToast(errMsg, 'error');
      }
      return { ok: false, reason: 'decode_error', error: e };
    }
  }

  function downloadEmbeddedExtensionZip() {
    return _downloadZipVariant('chromium');
  }

  function downloadEmbeddedFirefoxExtensionZip() {
    return _downloadZipVariant('firefox');
  }

  function _escapeInstallerJson(value) {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function buildBrowserInstallerHtml(bundle) {
    var safeBundle = {
      version: bundle && bundle.version ? String(bundle.version) : '',
      zipBase64: bundle && bundle.zipBase64 ? String(bundle.zipBase64) : '',
      firefoxZipBase64: bundle && bundle.firefoxZipBase64 ? String(bundle.firefoxZipBase64) : '',
      files: bundle && Array.isArray(bundle.files) ? bundle.files : [],
    };
    var openScript = '<' + 'script>';
    var closeScript = '<' + '/script>';
    var clientScript =
      '(function(){\n' +
      'var BUNDLE=' +
      _escapeInstallerJson(safeBundle) +
      ';\n' +
      'function detectBrowser(){\n' +
      '  var ua=navigator.userAgent||"";\n' +
      '  if(/YaBrowser\\//i.test(ua)) return {id:"yandex",name:"Яндекс Браузер",ext:"browser://extensions",shortcuts:"browser://extensions/shortcuts",firefox:false};\n' +
      '  if(/OPR\\/|Opera/i.test(ua)) return {id:"opera",name:"Opera",ext:"opera://extensions",shortcuts:"opera://extensions/configureCommands",firefox:false};\n' +
      '  if(/Edg\\//i.test(ua)) return {id:"edge",name:"Microsoft Edge",ext:"edge://extensions",shortcuts:"edge://extensions/shortcuts",firefox:false};\n' +
      '  if(/Firefox\\//i.test(ua)) return {id:"firefox",name:"Firefox",ext:"about:debugging#/runtime/this-firefox",shortcuts:"about:addons",firefox:true};\n' +
      '  return {id:"chrome",name:"Chrome / Chromium",ext:"chrome://extensions",shortcuts:"chrome://extensions/shortcuts",firefox:false};\n' +
      '}\n' +
      'var info=detectBrowser();\n' +
      'var statusEl=document.getElementById("status");\n' +
      'function setStatus(msg,ok){statusEl.textContent=msg;statusEl.className="status "+(ok?"ok":"warn");}\n' +
      'document.getElementById("browser-badge").textContent="Ваш браузер: "+info.name+(BUNDLE.version?" · v"+BUNDLE.version:"");\n' +
      'document.getElementById("ext-url-code").textContent=info.ext;\n' +
      'document.getElementById("copy-ext-url").addEventListener("click",function(){\n' +
      '  var val=info.ext;\n' +
      '  if(navigator.clipboard&&navigator.clipboard.writeText){\n' +
      '    navigator.clipboard.writeText(val).then(function(){setStatus("Скопировано: "+val+" — вставьте в адресную строку браузера.",true);},function(){fallbackCopy(val);});\n' +
      '  }else{fallbackCopy(val);}\n' +
      '});\n' +
      'function fallbackCopy(val){\n' +
      '  var ta=document.createElement("textarea");ta.value=val;ta.style.position="fixed";ta.style.left="-9999px";document.body.appendChild(ta);ta.select();\n' +
      '  try{document.execCommand("copy");setStatus("Скопировано: "+val+" — вставьте в адресную строку.",true);}catch(e){setStatus("Скопируйте адрес вручную: "+val,false);}\n' +
      '  document.body.removeChild(ta);\n' +
      '}\n' +
      'function downloadZip(b64,filename){\n' +
      '  if(!b64){setStatus("Архив не найден.",false);return;}\n' +
      '  var bin=atob(b64),bytes=new Uint8Array(bin.length);\n' +
      '  for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);\n' +
      '  var blob=new Blob([bytes],{type:"application/zip"});\n' +
      '  var u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=filename;document.body.appendChild(a);a.click();document.body.removeChild(a);\n' +
      '  setTimeout(function(){URL.revokeObjectURL(u);},1500);\n' +
      '  setStatus("Скачан архив: "+filename,true);\n' +
      '}\n' +
      'var btnFolder=document.getElementById("btn-folder");\n' +
      'var btnZip=document.getElementById("btn-zip");\n' +
      'var btnFf=document.getElementById("btn-ff-zip");\n' +
      'var stepsEl=document.getElementById("steps");\n' +
      'if(info.firefox){\n' +
      '  btnFolder.hidden=true;\n' +
      '  btnZip.textContent="Скачать ZIP (Chrome / Яндекс / Opera)";\n' +
      '  btnZip.className="btn";\n' +
      '  btnFf.className="btn primary";\n' +
      '  stepsEl.innerHTML="<li>Нажмите <strong>Скачать ZIP для Firefox</strong> и распакуйте архив в папку (через <code>about:addons</code> без подписи Mozilla не установится — используйте <code>about:debugging</code>).</li><li>Скопируйте адрес <code>about:debugging#/runtime/this-firefox</code> (кнопка выше) и вставьте в адресную строку Firefox.</li><li>Нажмите <strong>Загрузить временное дополнение…</strong> и выберите <code>manifest.json</code> из распакованной папки.</li><li>На товаре нажмите <code>Ctrl+Shift+L</code> или иконку расширения, затем <code>Ctrl+V</code> в Битрикс24. Для постоянной установки в обычном Firefox потребуется подпись Mozilla (Unlisted на addons.mozilla.org).</li>";\n' +
      '}else{\n' +
      '  if(!window.showDirectoryPicker){btnFolder.hidden=true;}\n' +
      '  stepsEl.innerHTML="<li>Нажмите <strong>Выбрать папку и сохранить файлы</strong> (создастся папка <code>zakupki-capture</code>) или скачайте ZIP и распакуйте его.</li><li>Скопируйте адрес <code>"+info.ext+"</code> (кнопка выше) и вставьте в адресную строку <strong>"+info.name+"</strong>.</li><li>Включите <strong>Режим разработчика</strong>, нажмите <strong>Загрузить распакованное</strong> и выберите папку <code>zakupki-capture</code>.</li><li>На товаре нажмите <code>Ctrl+Shift+L</code> или иконку расширения, затем <code>Ctrl+V</code> в Битрикс24. Хоткей: <code>"+info.shortcuts+"</code>.</li>";\n' +
      '}\n' +
      'btnZip.addEventListener("click",function(){downloadZip(BUNDLE.zipBase64,"zakupki-capture-extension.zip");});\n' +
      'btnFf.addEventListener("click",function(){downloadZip(BUNDLE.firefoxZipBase64,"zakupki-capture-firefox.zip");});\n' +
      'btnFolder.addEventListener("click",async function(){\n' +
      '  if(!window.showDirectoryPicker){setStatus("Используйте кнопку Скачать ZIP.",false);return;}\n' +
      '  try{\n' +
      '    var dir=await window.showDirectoryPicker({mode:"readwrite"});\n' +
      '    var target=dir.name==="zakupki-capture"?dir:await dir.getDirectoryHandle("zakupki-capture",{create:true});\n' +
      '    for(var i=0;i<BUNDLE.files.length;i++){\n' +
      '      var f=BUNDLE.files[i],parts=f.path.split("/"),cur=target;\n' +
      '      for(var j=0;j<parts.length-1;j++){cur=await cur.getDirectoryHandle(parts[j],{create:true});}\n' +
      '      var fh=await cur.getFileHandle(parts[parts.length-1],{create:true}),w=await fh.createWritable();\n' +
      '      var data=f.encoding==="base64"?(function(b){var s=atob(b),u=new Uint8Array(s.length);for(var k=0;k<s.length;k++)u[k]=s.charCodeAt(k);return u;})(f.content):f.content;\n' +
      '      await w.write(data);await w.close();\n' +
      '    }\n' +
      '    setStatus("Файлы сохранены в папку zakupki-capture! Теперь вставьте "+info.ext+" в адресную строку.",true);\n' +
      '  }catch(e){if(e&&e.name==="AbortError")return;setStatus("Не удалось сохранить в папку — скачайте ZIP.",false);}\n' +
      '});\n' +
      '})();';

    return (
      '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Установка Zakupki Capture</title><style>' +
      'body{font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;padding:24px;background:#f6f7fb;color:#1d2433}' +
      '.card{max-width:680px;margin:0 auto;background:#fff;border:1px solid #e3e6ef;border-radius:12px;padding:24px}' +
      'h1{margin:0 0 8px;font-size:20px}.badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#eef2ff;color:#1e40af;font-size:13px;font-weight:600;margin-bottom:14px}' +
      '.row{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}.btn{padding:10px 16px;border-radius:8px;border:1px solid #cfd5e2;background:#fff;color:#1d2433;font:inherit;font-weight:600;cursor:pointer}' +
      '.btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}.copy-box{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e3e6ef;border-radius:8px;margin:12px 0}' +
      'code{background:#eef2ff;padding:2px 6px;border-radius:4px;font-family:Consolas,monospace;font-size:13px}' +
      'ol{margin:12px 0 0 20px;padding:0}li{margin:8px 0}.status{margin-top:14px;font-weight:600;font-size:14px}.status.ok{color:#166534}.status.warn{color:#9a3412}' +
      '</style></head><body><div class="card">' +
      '<h1>Установка расширения Zakupki Capture</h1>' +
      '<div id="browser-badge" class="badge">Определяю браузер…</div>' +
      '<div class="row">' +
      '<button type="button" id="btn-folder" class="btn primary">Выбрать папку и сохранить файлы</button>' +
      '<button type="button" id="btn-zip" class="btn primary">Скачать ZIP (Chrome / Яндекс / Opera / Edge)</button>' +
      '<button type="button" id="btn-ff-zip" class="btn">Скачать ZIP для Firefox</button>' +
      '</div>' +
      '<div class="copy-box"><span>Страница расширений:</span><code id="ext-url-code">chrome://extensions</code><button type="button" id="copy-ext-url" class="btn">Копировать адрес</button></div>' +
      '<ol id="steps"></ol>' +
      '<div id="status" class="status"></div>' +
      '</div>' +
      openScript +
      clientScript +
      closeScript +
      '</body></html>'
    );
  }

  function downloadBrowserInstallerHtml() {
    var bundle = _getEmbeddedExtBundle();
    if (!bundle) {
      var missingMsg = 'Встроенный установщик недоступен — пересоберите приложение';
      _setInstallStatus(missingMsg);
      if (typeof showToast === 'function') {
        showToast(missingMsg, 'error');
      }
      return { ok: false, reason: 'no_bundle' };
    }
    var html = buildBrowserInstallerHtml(bundle);
    _triggerBytesDownload(html, 'text/html;charset=utf-8', '', 'zakupki-install.html');
    var msg =
      'Файл-памятка zakupki-install.html подготовлен. Если десктопный Битрикс24 не открывает локальные HTML, просто нажмите «Скачать ZIP» выше и скопируйте адрес вашего браузера.';
    _setInstallStatus(msg);
    if (typeof showToast === 'function') {
      showToast('HTML-памятка zakupki-install.html скачана', 'success');
    }
    return { ok: true, filename: 'zakupki-install.html' };
  }

  async function downloadEmbeddedExtensionToFolder() {
    var bundle = _getEmbeddedExtBundle();
    var rawFiles = bundle && Array.isArray(bundle.files) ? bundle.files : [];
    var files = [];
    for (var f = 0; f < rawFiles.length; f++) {
      var item = rawFiles[f];
      if (item && _isSafeBundlePath(item.path) && typeof item.content === 'string') {
        files.push(item);
      }
    }
    if (!files.length) {
      var noFilesMsg = 'Список файлов недоступен — воспользуйтесь кнопкой «Скачать ZIP».';
      _setInstallStatus(noFilesMsg);
      if (typeof showToast === 'function') {
        showToast(noFilesMsg, 'error');
      }
      return { ok: false, reason: 'no_files' };
    }

    var picker =
      typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
        ? window.showDirectoryPicker
        : null;
    if (!picker) {
      var noPickerMsg =
        'Выбор папки не поддерживается в этом окне — используйте кнопку «Скачать ZIP» рядом.';
      _setInstallStatus(noPickerMsg);
      if (typeof showToast === 'function') {
        showToast(noPickerMsg, 'warning');
      }
      return { ok: false, reason: 'no_picker' };
    }

    var rootDir;
    try {
      rootDir = await picker({ mode: 'readwrite' });
    } catch (e) {
      var errName = e && e.name ? e.name : '';
      if (errName === 'AbortError') {
        _setInstallStatus('Выбор папки отменён.');
        return { ok: false, reason: 'aborted' };
      }
      var restrictedMsg =
        errName === 'SecurityError'
          ? 'Браузер ограничил выбор папки внутри окна Битрикс24 — используйте «Скачать ZIP».'
          : 'Не удалось открыть папку — используйте «Скачать ZIP».';
      _setInstallStatus(restrictedMsg);
      if (typeof showToast === 'function') {
        showToast(restrictedMsg, 'warning');
      }
      return {
        ok: false,
        reason: errName === 'SecurityError' ? 'security_error' : 'picker_error',
        error: e,
      };
    }

    try {
      var folderName = 'zakupki-capture';
      var targetDir =
        rootDir && rootDir.name === folderName
          ? rootDir
          : await rootDir.getDirectoryHandle(folderName, { create: true });

      var written = 0;
      for (var i = 0; i < files.length; i++) {
        var entry = files[i];
        var parts = entry.path.split('/');
        var current = targetDir;
        for (var j = 0; j < parts.length - 1; j++) {
          current = await current.getDirectoryHandle(parts[j], { create: true });
        }
        var fh = await current.getFileHandle(parts[parts.length - 1], { create: true });
        var writable = await fh.createWritable();
        try {
          var payload =
            entry.encoding === 'base64' ? _decodeBase64Bytes(entry.content) : entry.content;
          await writable.write(payload);
          await writable.close();
        } catch (writeErr) {
          try {
            await writable.abort();
          } catch (abortErr) {}
          throw writeErr;
        }
        written++;
        _setInstallStatus('Записываю файлы: ' + written + ' из ' + files.length + '...');
      }

      var doneMsg =
        'Готово: записано ' +
        written +
        ' файлов в папку «' +
        (targetDir && targetDir.name ? targetDir.name : folderName) +
        '». Выберите её в Chrome → Загрузить распакованное.';
      _setInstallStatus(doneMsg);
      if (typeof showToast === 'function') {
        showToast('Файлы расширения сохранены в папку «' + folderName + '»', 'success');
      }
      return {
        ok: true,
        written: written,
        folder: targetDir && targetDir.name ? targetDir.name : folderName,
      };
    } catch (e) {
      var writeFailMsg = 'Не удалось записать файлы в папку — используйте «Скачать ZIP».';
      _setInstallStatus(writeFailMsg);
      if (typeof showToast === 'function') {
        showToast(writeFailMsg, 'error');
      }
      return { ok: false, reason: 'write_error', error: e };
    }
  }

  function openExtensionInstallModal() {
    var code = ensureRelayCode();
    updateCaptureBridgeStatus();
    var bundle = _getEmbeddedExtBundle();
    var hasFiles = !!(bundle && Array.isArray(bundle.files) && bundle.files.length > 0);
    var hasZip = !!(bundle && typeof bundle.zipBase64 === 'string' && bundle.zipBase64.length > 0);
    if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
      var codeEl = document.getElementById('ext-install-code');
      if (codeEl) codeEl.textContent = code || '—';

      var versionEl = document.getElementById('ext-install-version');
      if (versionEl) {
        versionEl.textContent = bundle && bundle.version ? 'v' + bundle.version : '';
      }

      var folderBtn = document.getElementById('ext-install-download-folder');
      if (folderBtn) {
        folderBtn.disabled = !hasFiles;
      }

      var downloadBtn = document.getElementById('ext-install-download');
      if (downloadBtn) {
        downloadBtn.disabled = !hasZip;
      }

      var firefoxBtn = document.getElementById('ext-install-download-firefox');
      if (firefoxBtn) {
        firefoxBtn.disabled = !(
          bundle &&
          typeof bundle.firefoxZipBase64 === 'string' &&
          bundle.firefoxZipBase64.length > 0
        );
      }

      var openBrowserBtn = document.getElementById('ext-install-open-browser');
      if (openBrowserBtn) {
        openBrowserBtn.disabled = !bundle;
      }

      var onlineLink = document.getElementById('ext-install-online-link');
      var openCollectorEl = document.getElementById('capture-bridge-open-collector');
      if (onlineLink && openCollectorEl && openCollectorEl.href) {
        onlineLink.href = openCollectorEl.href;
      }

      _setInstallStatus('');

      var modalEl = document.getElementById('modal-ext-install');
      if (typeof openModal === 'function') {
        openModal('modal-ext-install');
      } else if (modalEl && modalEl.style) {
        modalEl.style.display = 'flex';
      }
    }
    return true;
  }

  function _handleCollectorLinkClick(event) {
    if (!_getEmbeddedExtBundle()) return;
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    openExtensionInstallModal();
  }

  function _handleInstallModalBackdropClick(event) {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    var modalEl = document.getElementById('modal-ext-install');
    if (!modalEl || !event || event.target !== modalEl) return;
    if (typeof closeModal === 'function') {
      closeModal('modal-ext-install');
    } else if (modalEl.style) {
      modalEl.style.display = 'none';
    }
  }

  function _initCaptureBridge() {
    try {
      ensureRelayCode();
      var applyBtn = document.getElementById('capture-bridge-apply');
      if (applyBtn && typeof applyBtn.addEventListener === 'function') {
        applyBtn.addEventListener('click', applyPendingCaptureOnButton);
      }
      var refreshBtn = document.getElementById('capture-bridge-refresh');
      if (refreshBtn && typeof refreshBtn.addEventListener === 'function') {
        refreshBtn.addEventListener('click', function () {
          handleRefreshClick();
        });
      }
      var clearBtn = document.getElementById('capture-bridge-clear');
      if (clearBtn && typeof clearBtn.addEventListener === 'function') {
        clearBtn.addEventListener('click', function () {
          handleClearClick();
        });
      }
      var openCollectorBtn = document.getElementById('capture-bridge-open-collector');
      if (openCollectorBtn && typeof openCollectorBtn.addEventListener === 'function') {
        openCollectorBtn.addEventListener('click', _handleCollectorLinkClick);
      }
      var dataInstallBtn = document.getElementById('data-ext-install-btn');
      if (dataInstallBtn && typeof dataInstallBtn.addEventListener === 'function') {
        dataInstallBtn.addEventListener('click', _handleCollectorLinkClick);
      }
      var dataApplyBtn = document.getElementById('data-capture-apply');
      if (dataApplyBtn && typeof dataApplyBtn.addEventListener === 'function') {
        dataApplyBtn.addEventListener('click', applyPendingCaptureToDataModal);
      }
      var dataRefreshBtn = document.getElementById('data-capture-refresh');
      if (dataRefreshBtn && typeof dataRefreshBtn.addEventListener === 'function') {
        dataRefreshBtn.addEventListener('click', function () {
          handleRefreshClick();
        });
      }
      var createPasteBtn = document.getElementById('capture-bridge-paste');
      if (createPasteBtn && typeof createPasteBtn.addEventListener === 'function') {
        createPasteBtn.addEventListener('click', function () {
          pasteCaptureFromClipboardOrPrompt('create');
        });
      }
      var dataPasteBtn = document.getElementById('data-capture-paste');
      if (dataPasteBtn && typeof dataPasteBtn.addEventListener === 'function') {
        dataPasteBtn.addEventListener('click', function () {
          pasteCaptureFromClipboardOrPrompt('data');
        });
      }
      var installFolderBtn = document.getElementById('ext-install-download-folder');
      if (installFolderBtn && typeof installFolderBtn.addEventListener === 'function') {
        installFolderBtn.addEventListener('click', function () {
          downloadEmbeddedExtensionToFolder();
        });
      }
      var installDownloadBtn = document.getElementById('ext-install-download');
      if (installDownloadBtn && typeof installDownloadBtn.addEventListener === 'function') {
        installDownloadBtn.addEventListener('click', function () {
          downloadEmbeddedExtensionZip();
        });
      }
      var installFirefoxBtn = document.getElementById('ext-install-download-firefox');
      if (installFirefoxBtn && typeof installFirefoxBtn.addEventListener === 'function') {
        installFirefoxBtn.addEventListener('click', function () {
          downloadEmbeddedFirefoxExtensionZip();
        });
      }
      var openBrowserBtn = document.getElementById('ext-install-open-browser');
      if (openBrowserBtn && typeof openBrowserBtn.addEventListener === 'function') {
        openBrowserBtn.addEventListener('click', function () {
          downloadBrowserInstallerHtml();
        });
      }
      var installCopyCodeBtn = document.getElementById('ext-install-copy-code');
      if (installCopyCodeBtn && typeof installCopyCodeBtn.addEventListener === 'function') {
        installCopyCodeBtn.addEventListener('click', function () {
          _copyInstallText(ensureRelayCode(), 'Код приложения скопирован');
        });
      }
      var installChromeLink = document.getElementById('ext-install-chrome-link');
      if (installChromeLink && typeof installChromeLink.addEventListener === 'function') {
        installChromeLink.addEventListener('click', function (event) {
          if (event && typeof event.preventDefault === 'function') event.preventDefault();
          _copyInstallText(
            'chrome://extensions',
            'Скопировано: chrome://extensions — вставьте в адресную строку вашего браузера (Ctrl+V)',
          );
        });
      }
      if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('[data-copy-ext-url]').forEach(function (chip) {
          chip.addEventListener('click', function () {
            var url = chip.getAttribute('data-copy-ext-url') || '';
            if (!url) return;
            _copyInstallText(
              url,
              'Скопировано: ' + url + ' — вставьте в адресную строку вашего браузера (Ctrl+V)',
            );
          });
        });
      }
      var installModal = document.getElementById('modal-ext-install');
      if (installModal && typeof installModal.addEventListener === 'function') {
        installModal.addEventListener('click', _handleInstallModalBackdropClick);
      }
      var modalCreate = document.getElementById('modal-create');
      if (modalCreate && typeof modalCreate.addEventListener === 'function') {
        modalCreate.addEventListener('click', _handleCreateModalClick);
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('beforeunload', _handleBeforeUnload);
      }
      updateCaptureBridgeStatus();
    } catch (e) {
      console.debug('[capture-bridge] init failed', e);
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
    }
  }

  window.CAPTURE_BRIDGE_ORIGINS = CAPTURE_BRIDGE_ORIGINS;
  window.CAPTURE_BRIDGE_ORIGIN = _activeWorkerOrigin();
  window.getZakupkiWorkerOrigin = _activeWorkerOrigin;
  window.zakupkiWorkerFetch = _fetchWorker;
  window.CAPTURE_STORAGE_KEY = CAPTURE_STORAGE_KEY;
  window.APP_CAPTURE_STORAGE_KEY = APP_CAPTURE_STORAGE_KEY;
  window.APPLIED_BUFFER_KEY = APPLIED_BUFFER_KEY;
  window.APPLIED_BUFFER_TTL_MS = APPLIED_BUFFER_TTL_MS;
  window.RELAY_CODE_KEY = RELAY_CODE_KEY;
  window.RELAY_POLL_MS = RELAY_POLL_MS;
  window.RELAY_CODE_ALPHABET = RELAY_CODE_ALPHABET;
  window.RELAY_CODE_LENGTH = RELAY_CODE_LENGTH;
  window.getAppCaptureQueue = getAppCaptureQueue;
  window.saveAppCaptureQueue = saveAppCaptureQueue;
  window.normalizeAppCapture = normalizeAppCapture;
  window.captureToPositionData = captureToPositionData;
  window.ensureRelayCode = ensureRelayCode;
  window.pullRelayCaptures = pullRelayCaptures;
  window.refreshCaptureRelay = refreshCaptureRelay;
  window.openCaptureBridge = openCaptureBridge;
  window.updateCaptureBridgeStatus = updateCaptureBridgeStatus;
  window.setCaptureApplyMode = setCaptureApplyMode;
  window.resetCaptureApplyState = resetCaptureApplyState;
  window.applyCaptureQueueToCreateModal = applyCaptureQueueToCreateModal;
  window.applyPendingCaptureOnButton = applyPendingCaptureOnButton;
  window.clearAppliedCaptures = clearAppliedCaptures;
  window.clearCaptureIds = clearCaptureIds;
  window.clearAllCaptures = clearAllCaptures;
  window.moveTabAppliedToBuffer = moveTabAppliedToBuffer;
  window.restoreTabAppliedBuffer = restoreTabAppliedBuffer;
  window.finalizeSubmittedCaptures = finalizeSubmittedCaptures;
  window.handleClearClick = handleClearClick;
  window.handleRefreshClick = handleRefreshClick;
  window.openExtensionInstallModal = openExtensionInstallModal;
  window.downloadEmbeddedExtensionToFolder = downloadEmbeddedExtensionToFolder;
  window.downloadEmbeddedExtensionZip = downloadEmbeddedExtensionZip;
  window.downloadEmbeddedFirefoxExtensionZip = downloadEmbeddedFirefoxExtensionZip;
  window.buildBrowserInstallerHtml = buildBrowserInstallerHtml;
  window.downloadBrowserInstallerHtml = downloadBrowserInstallerHtml;
  window.parseClipboardCapturePayload = parseClipboardCapturePayload;
  window.applyPastedCapturesToCreateModal = applyPastedCapturesToCreateModal;
  window.applyPastedCapturesToDataModal = applyPastedCapturesToDataModal;
  window.pasteCaptureFromClipboardOrPrompt = pasteCaptureFromClipboardOrPrompt;

  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _initCaptureBridge);
  } else {
    _initCaptureBridge();
  }
})();
