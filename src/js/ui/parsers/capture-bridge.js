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

  var _relayCode = '';
  var _relayPullInFlight = false;
  var _relayPollTimer = null;
  var _relayLastSync = 'Синхронизация: не выполнялась';
  var _relaySyncState = '';
  var _relayCodePersistWarned = false;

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
      var mapped = captureToPositionData(capture);
      if (!mapped) continue;
      if (typeof addDetailRow !== 'function') continue;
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

  function clearAppliedCaptures() {
    try {
      var container = document.getElementById('purchase-items-container');
      if (!container || typeof container.querySelectorAll !== 'function') return 0;
      var present = Object.create(null);
      var rows = container.querySelectorAll('[data-capture-id]');
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var id = '';
        if (row && row.dataset && row.dataset.captureId) id = String(row.dataset.captureId);
        else if (row && typeof row.getAttribute === 'function')
          id = String(row.getAttribute('data-capture-id') || '');
        id = id.trim();
        if (id) present[id] = true;
      }
      var hasPresent = false;
      for (var k in present) {
        if (Object.prototype.hasOwnProperty.call(present, k)) {
          hasPresent = true;
          break;
        }
      }
      if (!hasPresent) return 0;
      var queue = getAppCaptureQueue();
      var next = [];
      var removed = 0;
      for (var j = 0; j < queue.length; j++) {
        var item = queue[j];
        if (item && present[item.id]) {
          removed++;
        } else {
          next.push(item);
        }
      }
      if (removed === 0) return 0;
      var saved = saveAppCaptureQueue(next);
      if (!Array.isArray(saved)) return 0;
      updateCaptureBridgeStatus();
      return removed;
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
          showToast('Код синхронизации недоступен.', 'error');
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
      return Promise.resolve(_copyRelayCodeFallback(_relayCode || ''));
    }
  }

  function _copyRelayCodeFallback(code) {
    try {
      var el = document.getElementById('capture-bridge-code');
      if (el && typeof el.focus === 'function') {
        el.focus();
      }
      if (el && typeof window !== 'undefined' && typeof window.getSelection === 'function') {
        var range;
        var selection = window.getSelection();
        if (selection && typeof document.createRange === 'function') {
          range = document.createRange();
          range.selectNodeContents(el);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
      if (typeof showToast === 'function') {
        showToast('Не удалось скопировать автоматически. Скопируйте код вручную.', 'error');
      }
      return false;
    } catch (e) {
      if (typeof showToast === 'function') {
        showToast('Не удалось скопировать код. Скопируйте его вручную.', 'error');
      }
      return false;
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
                if (newCount > 0 && typeof showToast === 'function') {
                  showToast('Получено новых захватов: ' + newCount, 'success');
                }
                updateCaptureBridgeStatus();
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
                    return saved;
                  }
                  return finishOk();
                })
                .catch(function () {
                  _setSyncState('warning', 'Синхронизация: предупреждение (ack)');
                  updateCaptureBridgeStatus();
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
        if (_isCaptureApplied(queue[i] && queue[i].id)) applied++;
        else unapplied++;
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
          refreshCaptureRelay();
        });
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', _handleVisibilityChange);
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('focus', _handleWindowFocus);
      }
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

  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _initCaptureBridge);
  } else {
    _initCaptureBridge();
  }
})();
