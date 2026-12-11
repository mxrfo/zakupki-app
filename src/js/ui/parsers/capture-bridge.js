// js/ui/parsers/capture-bridge.js — мост захвата товаров из букмарклета в очередь приложения.

(function () {
  'use strict';

  var CAPTURE_BRIDGE_ORIGIN = 'https://zakupki-proxy.artemgvardin1.workers.dev';
  var CAPTURE_STORAGE_KEY = 'zakupki.captures.v1'; // worker origin
  var APP_CAPTURE_STORAGE_KEY = 'zakupki.app.captures.v1';
  var CAPTURE_BRIDGE_TOKEN_KEY = 'zakupki.bridge.token.v1';
  var CAPTURE_QUEUE_LIMIT = 20;
  var CAPTURE_TTL_MS = 24 * 60 * 60 * 1000;

  var _captureBridgePopup = null;
  var _bridgeReady = false;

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

    return {
      id: id,
      ts: ts,
      sourceUrl: sourceUrl,
      product: {
        name: name,
        price: price,
        supplier: _toText(product.supplier),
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
    var parts = [];
    var characteristics = product.characteristics || {};
    var keys = Object.keys(characteristics).filter(function (k) {
      return (
        characteristics[k] !== null &&
        characteristics[k] !== undefined &&
        String(characteristics[k]).trim() !== ''
      );
    });
    if (keys.length > 0) {
      parts.push(
        'Характеристики: ' +
          keys
            .map(function (k) {
              return k + ': ' + String(characteristics[k]).trim();
            })
            .join('; '),
      );
    }
    var description = _toText(product.description);
    if (description) {
      parts.push(description);
    }
    var note = parts.length ? parts.join(' | ').slice(0, 300) : '';

    return {
      name: product.name || '',
      price: product.price,
      qty: 1,
      supplier: product.supplier || '',
      article: product.article || '',
      link: normalized.sourceUrl || '',
      note: note,
    };
  }

  function _getBridgeToken() {
    try {
      var existing = _safeGetStorage(CAPTURE_BRIDGE_TOKEN_KEY);
      if (existing && typeof existing === 'string' && existing.trim()) return existing.trim();
      return '';
    } catch (e) {
      return '';
    }
  }

  function _getOrCreateBridgeToken() {
    try {
      var existing = _getBridgeToken();
      if (existing) return existing;
      var token = '';
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        token = window.crypto.randomUUID();
      } else if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        var hex = '';
        for (var bi = 0; bi < bytes.length; bi++) {
          var h = bytes[bi].toString(16);
          hex += h.length === 1 ? '0' + h : h;
        }
        token = 'cb_' + hex;
      } else {
        token = 'cb_' + _now() + '_' + Math.random().toString(16).slice(2);
      }
      if (!token) return '';
      var ok = _safeSetStorage(CAPTURE_BRIDGE_TOKEN_KEY, token);
      if (!ok) return '';
      return token;
    } catch (e) {
      return '';
    }
  }

  function _syncBridgeReadyState() {
    if (_captureBridgePopup && _captureBridgePopup.closed) {
      _bridgeReady = false;
    }
  }

  var _appliedCaptureIds = Object.create(null);
  var _captureApplyMode = 'create';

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
      var applyBtn = document.getElementById('capture-bridge-apply');
      if (appliedCount === 0 && applyBtn) {
        applyBtn.hidden = true;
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

  function updateCaptureBridgeStatus() {
    try {
      _syncBridgeReadyState();
      var statusEl = document.getElementById('capture-bridge-status');
      var applyBtn = document.getElementById('capture-bridge-apply');
      var queue = getAppCaptureQueue();
      var count = queue.length;
      var unapplied = 0;
      for (var i = 0; i < queue.length; i++) {
        if (!_isCaptureApplied(queue[i] && queue[i].id)) unapplied++;
      }
      var popupOpen = !!(_captureBridgePopup && !_captureBridgePopup.closed);
      var popupClosed = !!(_captureBridgePopup && _captureBridgePopup.closed);

      var captureText;
      if (popupOpen && _bridgeReady) {
        captureText = 'Захват: подключён и в очереди ' + count;
      } else if (popupClosed) {
        captureText = 'Захват: окно закрыто';
      } else {
        captureText = 'Захват: не подключён';
      }

      var b24Text =
        'Битрикс24: ' + (typeof b24Ready !== 'undefined' && b24Ready ? 'подключён' : 'нет');
      var fullText = captureText + ' · ' + b24Text;

      if (statusEl) {
        statusEl.textContent = fullText;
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

  function handleCaptureBridgeMessage(event) {
    try {
      if (!event || event.origin !== CAPTURE_BRIDGE_ORIGIN) return;
      if (_captureBridgePopup && event.source !== _captureBridgePopup) return;
      var data = event.data;
      if (!_isPlainObject(data)) return;

      var type = data.type;
      if (type !== 'zakupki-capture' && type !== 'zakupki-bridge-ready') return;

      var token = _toText(data.token);
      var expectedToken = _getBridgeToken();
      if (!token || !expectedToken || token !== expectedToken) return;

      if (type === 'zakupki-bridge-ready') {
        _bridgeReady = true;
        updateCaptureBridgeStatus();
        return { ok: true, type: type };
      }

      var normalized = normalizeAppCapture(data.capture);
      if (!normalized) return;

      var queue = getAppCaptureQueue();
      var alreadyQueued = false;
      for (var qi = 0; qi < queue.length; qi++) {
        if (queue[qi] && queue[qi].id === normalized.id) {
          alreadyQueued = true;
          break;
        }
      }
      queue.push(normalized);
      var saved = saveAppCaptureQueue(queue);
      if (!Array.isArray(saved)) {
        if (typeof showToast === 'function') {
          showToast(
            'Не удалось сохранить захват. Освободите место или вставьте JSON вручную.',
            'error',
          );
        }
        updateCaptureBridgeStatus();
        return null;
      }

      var savedHasId = false;
      for (var si = 0; si < saved.length; si++) {
        if (saved[si] && saved[si].id === normalized.id) {
          savedHasId = true;
          break;
        }
      }
      if (!savedHasId) {
        console.warn('[capture-bridge] capture dropped after normalization, no ack', normalized.id);
        if (typeof showToast === 'function') {
          showToast(
            'Захват не сохранён (устарел или очередь заполнена). Попробуйте ещё раз.',
            'error',
          );
        }
        updateCaptureBridgeStatus();
        return null;
      }

      try {
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage(
            { type: 'zakupki-ack', token: expectedToken, ids: [normalized.id] },
            CAPTURE_BRIDGE_ORIGIN,
          );
        }
      } catch (e) {
        console.debug('[capture-bridge] ack failed', e);
      }

      updateCaptureBridgeStatus();
      if (!alreadyQueued && typeof showToast === 'function') {
        showToast('Товар захвачен: ' + (normalized.product.name || 'без названия'), 'success');
      }
      return saved;
    } catch (e) {
      console.debug('[capture-bridge] message ignored', e);
      return;
    }
  }

  function openCaptureBridge() {
    try {
      var token = _getOrCreateBridgeToken();
      if (!token) {
        _bridgeReady = false;
        if (typeof showToast === 'function') {
          showToast('Не удалось сохранить токен моста. Вставьте JSON вручную.', 'error');
        }
        updateCaptureBridgeStatus();
        return null;
      }

      if (_captureBridgePopup && !_captureBridgePopup.closed) {
        try {
          _captureBridgePopup.focus();
        } catch (e) {}
        try {
          _captureBridgePopup.postMessage(
            { type: 'zakupki-bridge-ping', token: token },
            CAPTURE_BRIDGE_ORIGIN,
          );
        } catch (e) {}
        updateCaptureBridgeStatus();
        return _captureBridgePopup;
      }

      _bridgeReady = false;
      var url = CAPTURE_BRIDGE_ORIGIN + '/bridge#token=' + encodeURIComponent(token);
      var popup = window.open(url, 'zakupki-capture-bridge', 'width=440,height=320');
      _captureBridgePopup = popup;

      if (!popup) {
        if (typeof showToast === 'function') {
          showToast(
            'Окно захвата заблокировано браузером. Разрешите всплывающие окна или вставьте JSON вручную.',
            'error',
          );
        }
      }

      updateCaptureBridgeStatus();
      return popup;
    } catch (e) {
      _bridgeReady = false;
      if (typeof showToast === 'function') {
        showToast('Не удалось открыть окно захвата. Вставьте JSON вручную.', 'error');
      }
      updateCaptureBridgeStatus();
      return null;
    }
  }

  function _handleWindowMessage(event) {
    handleCaptureBridgeMessage(event);
  }

  function _initCaptureBridge() {
    try {
      window.addEventListener('message', _handleWindowMessage);
      window.addEventListener('focus', updateCaptureBridgeStatus);
      var applyBtn = document.getElementById('capture-bridge-apply');
      if (applyBtn && typeof applyBtn.addEventListener === 'function') {
        applyBtn.addEventListener('click', applyPendingCaptureOnButton);
      }
    } catch (e) {
      console.debug('[capture-bridge] init failed', e);
    }
    updateCaptureBridgeStatus();
  }

  window.CAPTURE_BRIDGE_ORIGIN = CAPTURE_BRIDGE_ORIGIN;
  window.CAPTURE_STORAGE_KEY = CAPTURE_STORAGE_KEY;
  window.APP_CAPTURE_STORAGE_KEY = APP_CAPTURE_STORAGE_KEY;
  window.CAPTURE_BRIDGE_TOKEN_KEY = CAPTURE_BRIDGE_TOKEN_KEY;
  window.getAppCaptureQueue = getAppCaptureQueue;
  window.saveAppCaptureQueue = saveAppCaptureQueue;
  window.normalizeAppCapture = normalizeAppCapture;
  window.captureToPositionData = captureToPositionData;
  window.handleCaptureBridgeMessage = handleCaptureBridgeMessage;
  window.openCaptureBridge = openCaptureBridge;
  window.updateCaptureBridgeStatus = updateCaptureBridgeStatus;
  window.setCaptureApplyMode = setCaptureApplyMode;
  window.resetCaptureApplyState = resetCaptureApplyState;
  window.applyCaptureQueueToCreateModal = applyCaptureQueueToCreateModal;
  window.applyPendingCaptureOnButton = applyPendingCaptureOnButton;
  window.clearAppliedCaptures = clearAppliedCaptures;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _initCaptureBridge);
  } else {
    _initCaptureBridge();
  }
})();
