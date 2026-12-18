// js/ui/parsers/ai-parser.js — Редактор ссылки на товар в карточке позиции.

(function () {
  'use strict';
  var ICON_LINK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

  var _observers = [];
  var _modalBuilt = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[c];
    });
  }

  function setStatus(msg, type) {
    var el = document.getElementById('ai-parse-status');
    if (!el) return;
    if (!msg) {
      el.className = 'ai-status';
      el.textContent = '';
      return;
    }
    el.className = 'ai-status show ' + (type || 'info');
    el.textContent = msg;
  }

  function ensureModal() {
    if (_modalBuilt) return;
    if (document.getElementById('modal-ai-parse')) {
      _modalBuilt = true;
      return;
    }
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div id="modal-ai-parse" class="modal-overlay modal-ai" style="display:none;">' +
      '<div class="modal">' +
      '<div class="modal-header">' +
      '<h2>Ссылка на товар</h2>' +
      '<button type="button" class="btn-close" aria-label="Закрыть" onclick="closeModal(\'modal-ai-parse\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
      '</div>' +
      '<div class="modal-body">' +
      '<div class="ai-field">' +
      '<label class="ai-label" for="ai-url-input">Ссылка на товар</label>' +
      '<input type="url" id="ai-url-input" class="ai-input" placeholder="https://...">' +
      '</div>' +
      '<div class="ai-status" id="ai-parse-status"></div>' +
      '</div>' +
      '<div class="modal-footer">' +
      '<button type="button" class="btn" onclick="closeModal(\'modal-ai-parse\')">Отмена</button>' +
      '<button type="button" class="btn btn-primary" onclick="saveAiLinkOnly()">Сохранить ссылку</button>' +
      '</div>' +
      '</div>' +
      '</div>';
    document.body.appendChild(wrap.firstElementChild);

    var urlInput = document.getElementById('ai-url-input');
    if (urlInput) {
      urlInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          window.saveAiLinkOnly();
        }
      });
    }
    var overlay = document.getElementById('modal-ai-parse');
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay && typeof window.closeModal === 'function') {
          window.closeModal('modal-ai-parse');
        }
      });
    }
    _modalBuilt = true;
  }

  function decorate(root) {
    if (!root || root.dataset.aiDecorated === '1') return;
    var isCard = !!root.querySelector('.link-input-wrapper');
    var isTable = root.tagName === 'TR';
    if (!isCard && !isTable) return;
    root.dataset.aiDecorated = '1';
    if (isCard) {
      var wrapper = root.querySelector('.link-input-wrapper');
      var input = root.querySelector('.det-link');
      var v = input ? input.value : '';
      var label = root.querySelector('.pg-link label');
      if (label) label.style.display = 'none';
      wrapper.innerHTML =
        '<input type="url" class="det-link link-hidden" value="' +
        esc(v) +
        '">' +
        '<button type="button" class="btn-link-action ' +
        (v ? 'has-link' : '') +
        '" onclick="openAiParseModal(this)">' +
        '<span class="bl-txt">' +
        (v ? 'Изменить ссылку' : 'Добавить ссылку') +
        '</span></button>' +
        '<button type="button" class="btn-icon-link" title="Открыть ссылку" data-url="' +
        esc(v) +
        '" ' +
        'onclick="openLink(this)" ' +
        (v ? '' : 'disabled') +
        '>' +
        ICON_LINK +
        '</button>';
    } else {
      var tinput = root.querySelector('.data-det-link');
      var td = tinput ? tinput.closest('td') : null;
      if (!td) return;
      var tv = tinput.value || '';
      td.innerHTML =
        '<input type="url" class="data-det-link link-hidden" value="' +
        esc(tv) +
        '">' +
        '<button type="button" class="btn-link-action ' +
        (tv ? 'has-link' : '') +
        '" onclick="openAiParseModal(this)">' +
        '<span class="bl-txt">' +
        (tv ? 'Изменить ссылку' : 'Добавить ссылку') +
        '</span></button>' +
        '<button type="button" class="btn-icon-link" title="Открыть ссылку" data-url="' +
        esc(tv) +
        '" ' +
        'onclick="openLink(this)" ' +
        (tv ? '' : 'disabled') +
        '>' +
        ICON_LINK +
        '</button>';
    }
  }

  function decorateAll() {
    document.querySelectorAll('#purchase-items-container .pos-card').forEach(decorate);
    document.querySelectorAll('#data-detail-tbody tr').forEach(decorate);
  }

  var _obsStarted = false;

  function startObserver() {
    if (_obsStarted) return;
    _obsStarted = true;
    var cb = function () {
      decorateAll();
    };
    var container = document.getElementById('purchase-items-container');
    var tbody = document.getElementById('data-detail-tbody');
    if (container) {
      var obs1 = new MutationObserver(cb);
      obs1.observe(container, { childList: true, subtree: true });
      _observers.push(obs1);
    }
    if (tbody) {
      var obs2 = new MutationObserver(cb);
      obs2.observe(tbody, { childList: true, subtree: true });
      _observers.push(obs2);
    }
    decorateAll();
  }

  function cleanupAiParser() {
    window._aiParseTarget = null;
  }

  window.saveAiLinkOnly = function () {
    var target = window._aiParseTarget;
    if (!target || !target.input) return;
    var url = document.getElementById('ai-url-input').value.trim();
    if (url) {
      try {
        var parsed = new URL(url);
        if (['http:', 'https:'].indexOf(parsed.protocol) === -1) {
          setStatus('Ссылка должна быть http/https', 'err');
          return;
        }
      } catch (e) {
        setStatus('Введите корректную ссылку', 'err');
        return;
      }
    }
    target.input.value = url;
    var openBtn = target.root.querySelector('.btn-icon-link');
    if (openBtn) {
      openBtn.dataset.url = url;
      openBtn.disabled = !url;
    }
    if (typeof window.updateLinkBtnState === 'function') window.updateLinkBtnState(target.root);
    if (typeof window.refreshPositionsTableIfOpen === 'function') {
      window.refreshPositionsTableIfOpen();
    }
    window.closeModal('modal-ai-parse');
    if (typeof window.showToast === 'function') {
      window.showToast(url ? 'Ссылка сохранена' : 'Ссылка очищена', 'success');
    }
  };

  window.openAiParseModal = function (btn) {
    ensureModal();
    var root = btn.closest('.pos-card') || btn.closest('tr');
    if (!root) return;
    var input = root.querySelector('.det-link') || root.querySelector('.data-det-link');
    var url = input ? input.value.trim() : '';
    window._aiParseTarget = { root: root, input: input };
    var urlEl = document.getElementById('ai-url-input');
    if (urlEl) urlEl.value = url;
    setStatus('', '');
    document.getElementById('modal-ai-parse').style.display = 'flex';
    if (urlEl) {
      urlEl.focus();
      if (urlEl.select) urlEl.select();
    }
  };

  function boot() {
    ensureModal();
    startObserver();
    ['modal-data', 'modal-create'].forEach(function (id) {
      var m = document.getElementById(id);
      if (m) {
        var obs = new MutationObserver(decorateAll);
        obs.observe(m, { attributes: true, attributeFilter: ['style'] });
        _observers.push(obs);
      }
    });

    var origClose = window.closeModal;
    window.closeModal = function (modalId) {
      if (modalId === 'modal-ai-parse') cleanupAiParser();
      if (origClose) origClose(modalId);
    };

    window.addEventListener('beforeunload', function () {
      _observers.forEach(function (obs) {
        try {
          obs.disconnect();
        } catch (e) {}
      });
      _observers = [];
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
