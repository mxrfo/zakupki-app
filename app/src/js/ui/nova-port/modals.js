/* ============================================================
   modals.js — общие поведения модальных окон Nova
   ============================================================ */

(function () {
  'use strict';

  function open(id, opener) {
    if (typeof openModal === 'function') openModal(id, opener);
    else {
      var overlay = document.getElementById(id);
      if (overlay) overlay.style.display = 'flex';
    }
  }

  function close(id) {
    if (typeof closeModal === 'function') closeModal(id);
    else {
      var overlay = document.getElementById(id);
      if (overlay) overlay.style.display = 'none';
    }
  }

  function isOpen(id) {
    var overlay = document.getElementById(id);
    return !!overlay && overlay.style.display === 'flex';
  }

  /**
   * Подтверждение действия в стиле Nova.
   * Возвращает Promise<boolean>.
   */
  function confirmAction(options) {
    var opts = options || {};
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay nova-confirm';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML =
        '<div class="modal modal-sm nova-brackets">' +
        '<div class="modal-header"><h2></h2><button type="button" class="btn-close" data-confirm-close aria-label="Закрыть">' +
        window.NovaIcons.icon('x', 14) +
        '</button></div>' +
        '<div class="modal-body"><p class="nova-confirm__message"></p></div>' +
        '<div class="modal-footer">' +
        '<button type="button" class="btn" data-confirm-cancel>' +
        escapeHtml(opts.cancelLabel || 'Отмена') +
        '</button>' +
        '<button type="button" class="btn ' +
        (opts.danger ? 'btn-danger' : 'btn-primary') +
        '" data-confirm-ok>' +
        escapeHtml(opts.confirmLabel || 'Подтвердить') +
        '</button></div></div>';
      overlay.querySelector('h2').textContent = opts.title || 'Подтверждение';
      overlay.querySelector('.nova-confirm__message').textContent = opts.message || '';

      var done = false;
      function finish(value) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(value);
      }
      function onKey(event) {
        if (event.key === 'Escape') finish(false);
        if (event.key === 'Enter') finish(true);
      }
      overlay.addEventListener('click', function (event) {
        if (event.target === overlay) finish(false);
      });
      overlay.querySelector('[data-confirm-close]').addEventListener('click', function () {
        finish(false);
      });
      overlay.querySelector('[data-confirm-cancel]').addEventListener('click', function () {
        finish(false);
      });
      overlay.querySelector('[data-confirm-ok]').addEventListener('click', function () {
        finish(true);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      overlay.style.display = 'flex';
      var ok = overlay.querySelector('[data-confirm-ok]');
      if (ok) ok.focus();
    });
  }

  window.NovaModal = { open: open, close: close, isOpen: isOpen, confirm: confirmAction };
})();
