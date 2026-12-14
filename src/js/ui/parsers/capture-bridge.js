'use strict';
// js/ui/parsers/capture-bridge.js — relay client for marketplace captures (Bitrix24 desktop safe).

(function () {
  'use strict';

  var CAPTURE_BRIDGE_ORIGIN = 'https://zakupki-proxy.artemgvardin1.workers.dev';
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

  var _relayCode = '';
  var _relayPullInFlight = false;
  var _relayManualRefresh = false;
  var _relayPollTimer = null;
  var _relayLastSync = 'Синхронизация: не выполнялась';
  var _relaySyncState = '';
  var _relayCodePersistWarned = false;
  var _tabId = '';

  var _bookmarkletHref = '';
  var _bookmarkletLoadPromise = null;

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
      appliedCount++;
    }
    if (appliedCount > 0) {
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
      for (var j = 0; j < queue.length; j++) {
        var item = queue[j];
        if (item && wanted[item.id]) {
          removedIds.push(String(item.id));
        } else {
          next.push(item);
        }
      }
      if (removedIds.length === 0) {
        updateCaptureBridgeStatus();
        return 0;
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
        showToast('Не удалось сохранить код синхронизации. Скопируйте его вручную.', 'error');
      } else {
        _relayCodePersistWarned = true;
      }
      updateCaptureBridgeStatus();
      return _relayCode;
    }

    _relayCode = code;
    return _relayCode;
  }

  function copyRelayCode() {
    try {
      var code = ensureRelayCode();
      if (!code) {
        if (typeof showToast === 'function') {
          showToast('Не удалось скопировать. Код: ' + String(code || ''), 'error');
        }
        return Promise.resolve(false);
      }
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        return navigator.clipboard
          .writeText(code)
          .then(function () {
            if (typeof showToast === 'function') {
              showToast('Код скопирован', 'success');
            }
            return true;
          })
          .catch(function () {
            return _copyRelayCodeFallback(code);
          });
      }
      return Promise.resolve(_copyRelayCodeFallback(code));
    } catch (e) {
      try {
        return Promise.resolve(_copyRelayCodeFallback(_relayCode || ''));
      } catch (e2) {
        if (typeof showToast === 'function') {
          showToast('Не удалось скопировать. Код: ' + String(_relayCode || ''), 'error');
        }
        return Promise.resolve(false);
      }
    }
  }

  function _copyRelayCodeFallback(code) {
    var textarea = null;
    try {
      if (
        typeof document === 'undefined' ||
        !document.body ||
        typeof document.createElement !== 'function'
      ) {
        if (typeof showToast === 'function') {
          showToast('Не удалось скопировать. Код: ' + String(code || ''), 'error');
        }
        return false;
      }
      textarea = document.createElement('textarea');
      textarea.value = String(code || '');
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      if (typeof textarea.select === 'function') {
        textarea.select();
      }
      var ok = false;
      try {
        ok = typeof document.execCommand === 'function' ? !!document.execCommand('copy') : false;
      } catch (copyErr) {
        ok = false;
      }
      if (ok) {
        if (typeof showToast === 'function') {
          showToast('Код скопирован', 'success');
        }
        return true;
      }
      if (typeof showToast === 'function') {
        showToast('Не удалось скопировать. Код: ' + String(code || ''), 'error');
      }
      return false;
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось скопировать. Код: ' + String(code || ''), 'error');
      }
      return false;
    } finally {
      try {
        if (
          textarea &&
          textarea.parentNode &&
          typeof textarea.parentNode.removeChild === 'function'
        ) {
          textarea.parentNode.removeChild(textarea);
        } else if (textarea && typeof textarea.remove === 'function') {
          textarea.remove();
        }
      } catch (removeErr) {}
    }
  }

  function _setSyncState(state, message) {
    _relaySyncState = state || '';
    _relayLastSync = message || '';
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

      return fetch(CAPTURE_BRIDGE_ORIGIN + '/relay/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code }),
      })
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

              return fetch(CAPTURE_BRIDGE_ORIGIN + '/relay/ack', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: code, ids: idsToAck }),
              })
                .then(function (ackResponse) {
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
      var codeEl = document.getElementById('capture-bridge-code');
      var statusEl = document.getElementById('capture-bridge-status');
      var applyBtn = document.getElementById('capture-bridge-apply');
      var queue = getAppCaptureQueue();
      var total = queue.length;
      var unapplied = 0;
      var applied = 0;
      for (var i = 0; i < queue.length; i++) {
        var cid = queue[i] && queue[i].id;
        if (_isCaptureApplied(cid)) {
          applied++;
        } else if (!_isReservedByOther(cid)) {
          unapplied++;
        }
      }

      if (codeEl) {
        codeEl.textContent = code || '--------';
        if (typeof codeEl.setAttribute === 'function') {
          codeEl.setAttribute('data-code', code || '');
        }
      }

      if (statusEl) {
        var syncText = _relayLastSync || 'не синхронизировано';
        if (applied > 0) {
          statusEl.textContent = syncText + ' · применено: ' + applied + ' · в очереди: ' + total;
        } else {
          statusEl.textContent = syncText + ' · в очереди: ' + total;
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
    } catch (e) {
      console.debug('[capture-bridge] status update failed', e);
    }
  }

  function _isDocumentVisible() {
    try {
      return typeof document !== 'undefined' && document.visibilityState === 'visible';
    } catch (e) {
      return false;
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

  function _startRelayPolling() {
    try {
      if (!_isDocumentVisible()) return;
      if (_relayPollTimer !== null) return;
      _relayPollTimer = setInterval(function () {
        if (!_isDocumentVisible()) {
          _stopRelayPolling();
          return;
        }
        pullRelayCaptures();
      }, RELAY_POLL_MS);
    } catch (e) {
      // no throw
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

  function _handleVisibilityChange() {
    try {
      if (_isDocumentVisible()) {
        _startRelayPolling();
        pullRelayCaptures();
      } else {
        _stopRelayPolling();
      }
    } catch (e) {
      // no throw
    }
  }

  function _handleWindowFocus() {
    try {
      if (_isDocumentVisible()) {
        pullRelayCaptures();
      }
    } catch (e) {
      // no throw
    }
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
        _releaseTabReservations();
      }
    } catch (e) {
      // no throw
    }
  }

  function _handleBeforeUnload() {
    try {
      _releaseTabReservations();
    } catch (e) {
      // no throw
    }
  }

  function _getBookmarkletAnchor() {
    try {
      if (typeof document === 'undefined' || typeof document.getElementById !== 'function')
        return null;
      return document.getElementById('capture-bridge-bookmarklet');
    } catch (e) {
      return null;
    }
  }

  function _applyBookmarkletHref(href) {
    try {
      var a = _getBookmarkletAnchor();
      if (!a) return;
      if (typeof a.setAttribute === 'function') a.setAttribute('href', href || '#');
      else a.href = href || '#';
    } catch (e) {}
  }

  function ensureBookmarkletHref() {
    try {
      if (_bookmarkletHref) {
        _applyBookmarkletHref(_bookmarkletHref);
        return Promise.resolve(_bookmarkletHref);
      }
      if (_bookmarkletLoadPromise) return _bookmarkletLoadPromise;
      _bookmarkletLoadPromise = fetch(CAPTURE_BRIDGE_ORIGIN + '/bookmarklet', {
        method: 'GET',
      })
        .then(function (response) {
          if (!response || !response.ok) throw new Error('bookmarklet http');
          return response.json().catch(function () {
            return null;
          });
        })
        .then(function (data) {
          var href =
            data && data.ok === true && typeof data.bookmarklet === 'string'
              ? String(data.bookmarklet)
              : '';
          if (href.indexOf('javascript:') !== 0) throw new Error('bookmarklet invalid');
          _bookmarkletHref = href;
          _applyBookmarkletHref(_bookmarkletHref);
          return _bookmarkletHref;
        })
        .catch(function () {
          _applyBookmarkletHref('#');
          return '';
        })
        .then(
          function (result) {
            _bookmarkletLoadPromise = null;
            return result;
          },
          function () {
            _bookmarkletLoadPromise = null;
            _applyBookmarkletHref('#');
            return '';
          },
        );
      return _bookmarkletLoadPromise;
    } catch (e) {
      _bookmarkletLoadPromise = null;
      _applyBookmarkletHref('#');
      return Promise.resolve('');
    }
  }

  function toggleCaptureSetup() {
    try {
      var panel =
        typeof document !== 'undefined' ? document.getElementById('capture-bridge-setup') : null;
      var toggle =
        typeof document !== 'undefined'
          ? document.getElementById('capture-bridge-setup-toggle')
          : null;
      if (!panel) return false;
      var willOpen = !!panel.hidden;
      panel.hidden = !willOpen;
      if (toggle && typeof toggle.setAttribute === 'function') {
        toggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      }
      if (willOpen) {
        try {
          var input = document.getElementById('capture-bridge-code-input');
          var code = ensureRelayCode();
          if (input && !input.value && code) input.value = code;
        } catch (e2) {}
        ensureBookmarkletHref();
      }
      return willOpen;
    } catch (e) {
      return false;
    }
  }

  function handleSaveRelayCode() {
    try {
      var input =
        typeof document !== 'undefined'
          ? document.getElementById('capture-bridge-code-input')
          : null;
      var raw = input && typeof input.value === 'string' ? input.value : '';
      var code = raw.trim().toUpperCase();
      if (!_isValidRelayCode(code)) {
        if (typeof showToast === 'function') {
          showToast('Код должен содержать 8 символов (A-Z, 2-9).', 'error');
        }
        return false;
      }

      var current = '';
      try {
        current = ensureRelayCode();
      } catch (e0) {
        current = _relayCode || '';
      }

      if (current === code) {
        try {
          if (input) input.value = code;
        } catch (e1) {}
        updateCaptureBridgeStatus();
        if (typeof showToast === 'function') {
          showToast('Код уже используется.', 'success');
        }
        return true;
      }

      var queue = getAppCaptureQueue();
      if (Array.isArray(queue) && queue.length > 0) {
        var confirmed = false;
        try {
          if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
            confirmed = !!window.confirm(
              'Заменить код? Захваты для старого кода перестанут приходить.',
            );
          } else if (typeof confirm === 'function') {
            confirmed = !!confirm('Заменить код? Захваты для старого кода перестанут приходить.');
          } else {
            confirmed = false;
          }
        } catch (e2) {
          confirmed = false;
        }
        if (!confirmed) return false;
      }

      var persisted = _safeSetStorage(RELAY_CODE_KEY, code);
      if (!persisted) {
        if (typeof showToast === 'function') {
          showToast('Не удалось сохранить код.', 'error');
        }
        return false;
      }

      _relayCode = code;
      _relayCodePersistWarned = false;
      _setSyncState('', 'Синхронизация: не выполнялась');
      try {
        if (input) input.value = code;
      } catch (e3) {}
      updateCaptureBridgeStatus();
      if (typeof showToast === 'function') {
        showToast('Код сохранён', 'success');
      }
      return true;
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось сохранить код.', 'error');
      }
      return false;
    }
  }
  function _initCaptureBridge() {
    try {
      ensureRelayCode();
      var applyBtn = document.getElementById('capture-bridge-apply');
      if (applyBtn && typeof applyBtn.addEventListener === 'function') {
        applyBtn.addEventListener('click', applyPendingCaptureOnButton);
      }
      var copyBtn = document.getElementById('capture-bridge-copy');
      if (copyBtn && typeof copyBtn.addEventListener === 'function') {
        copyBtn.addEventListener('click', function () {
          copyRelayCode();
        });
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

      var setupToggle = document.getElementById('capture-bridge-setup-toggle');
      if (setupToggle && typeof setupToggle.addEventListener === 'function') {
        setupToggle.addEventListener('click', function () {
          toggleCaptureSetup();
        });
      }
      var codeSaveBtn = document.getElementById('capture-bridge-code-save');
      if (codeSaveBtn && typeof codeSaveBtn.addEventListener === 'function') {
        codeSaveBtn.addEventListener('click', function () {
          handleSaveRelayCode();
        });
      }
      var codeInput = document.getElementById('capture-bridge-code-input');
      if (codeInput && typeof codeInput.addEventListener === 'function') {
        codeInput.addEventListener('keydown', function (e) {
          if (e && e.key === 'Enter') {
            e.preventDefault();
            handleSaveRelayCode();
          }
        });
      }
      var modalCreate = document.getElementById('modal-create');
      if (modalCreate && typeof modalCreate.addEventListener === 'function') {
        modalCreate.addEventListener('click', _handleCreateModalClick);
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('beforeunload', _handleBeforeUnload);
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', _handleVisibilityChange);
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('focus', _handleWindowFocus);
      }
      ensureBookmarkletHref();
      if (_isDocumentVisible()) {
        _startRelayPolling();
        pullRelayCaptures();
      } else {
        updateCaptureBridgeStatus();
      }
    } catch (e) {
      console.debug('[capture-bridge] init failed', e);
      try {
        updateCaptureBridgeStatus();
      } catch (e2) {}
    }
  }

  window.CAPTURE_BRIDGE_ORIGIN = CAPTURE_BRIDGE_ORIGIN;
  window.CAPTURE_STORAGE_KEY = CAPTURE_STORAGE_KEY;
  window.APP_CAPTURE_STORAGE_KEY = APP_CAPTURE_STORAGE_KEY;
  window.RELAY_CODE_KEY = RELAY_CODE_KEY;
  window.RELAY_POLL_MS = RELAY_POLL_MS;
  window.RELAY_CODE_ALPHABET = RELAY_CODE_ALPHABET;
  window.RELAY_CODE_LENGTH = RELAY_CODE_LENGTH;
  window.getAppCaptureQueue = getAppCaptureQueue;
  window.saveAppCaptureQueue = saveAppCaptureQueue;
  window.normalizeAppCapture = normalizeAppCapture;
  window.captureToPositionData = captureToPositionData;
  window.ensureRelayCode = ensureRelayCode;
  window.copyRelayCode = copyRelayCode;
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
  window.handleClearClick = handleClearClick;
  window.handleRefreshClick = handleRefreshClick;
  window.toggleCaptureSetup = toggleCaptureSetup;
  window.handleSaveRelayCode = handleSaveRelayCode;
  window.ensureBookmarkletHref = ensureBookmarkletHref;

  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _initCaptureBridge);
  } else {
    _initCaptureBridge();
  }
})();
