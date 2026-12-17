// js/ui/modals/core.js — Ядро модалок: открытие, закрытие, изоляция фона

/**
 * 🆕 Универсальный хук: при любой смене display у .modal-overlay
 * пересчитываем состояние изоляции (scroll-lock + inert).
 * Работает без правки 10+ файлов модалок — просто вешаем MutationObserver.
 */
(function setupModalIsolation() {
  // Проверяем, есть ли хоть одна открытая модалка
  function anyModalOpen() {
    return Array.from(document.querySelectorAll('.modal-overlay')).some(function (o) {
      return o.style.display === 'flex';
    });
  }

  // Синхронизирует состояние body / app-layout
  function syncModalLock() {
    var open = anyModalOpen();
    document.body.classList.toggle('modal-open', open);

    // inert — убирает фоновые элементы из tab-order и клика
    var inertTargets = document.querySelectorAll('.app-shell, .app-layout, .fab-btn, .mobile-nav');
    for (var i = 0; i < inertTargets.length; i++) {
      if (open) inertTargets[i].setAttribute('inert', '');
      else inertTargets[i].removeAttribute('inert');
    }

    // ✅ FIX: ветка #scrim-blur удалена — элемент больше не существует в DOM
    // (удалён из layout.css и index.html). Блюр фона делает backdrop-filter
    // на .modal-overlay (см. modals.css).
  }

  // Наблюдаем за изменением атрибута style у всех оверлеев
  if (typeof MutationObserver !== 'undefined') {
    var observer = new MutationObserver(syncModalLock);
    var overlays = document.querySelectorAll('.modal-overlay');
    for (var i = 0; i < overlays.length; i++) {
      observer.observe(overlays[i], {
        attributes: true,
        attributeFilter: ['style'],
      });
    }
    // Также следим за добавлением новых оверлеев (на случай динамических)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  // Первичная синхронизация после загрузки
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncModalLock);
  } else {
    syncModalLock();
  }

  // Экспортируем для ручного вызова при необходимости
  window.syncModalLock = syncModalLock;
})();

/**
 * Закрытие модалки по id.
 * 🆕 Дополнительно: после скрытия — синхронизация изоляции.
 */
function closeModal(id) {
  var overlay = document.getElementById(id);
  if (!overlay) return;
  overlay.style.display = 'none';
  var modal = overlay.querySelector('.modal');
  if (modal) modal.classList.remove('sheet');

  // Возвращаем фокус на элемент, который открыл модалку (если запомнили)
  var opener = overlay._opener;
  if (opener && typeof opener.focus === 'function') {
    try {
      opener.focus();
    } catch (e) {}
  }

  // 🆕 Синхронизируем состояние изоляции
  if (typeof syncModalLock === 'function') syncModalLock();
}

/**
 * Удаление закупки вместе со связанными данными (задачи, запись CRM).
 * Восстановлено: функция была потеряна при рефакторинге модалок,
 * из-за чего кнопки «Удалить» в карточке и таблице не работали.
 */
function deleteItem(id, event) {
  if (event) event.stopPropagation();
  if (!confirm('Удалить закупку и все связанные данные?')) return;
  deletePurchaseWithCleanup(id, function (ok) {
    if (ok) showToast('Закупка удалена', 'success');
    else showToast('Ошибка при удалении', 'error');
  });
}

/**
 * 🆕 Универсальное открытие модалки с запоминанием opener и изоляцией.
 * Можно использовать вместо ручного overlay.style.display='flex'.
 */
function openModal(id, openerEl) {
  var overlay = document.getElementById(id);
  if (!overlay) return;
  if (openerEl) overlay._opener = openerEl;
  overlay.style.display = 'flex';

  // Фокус на первый интерактивный элемент внутри модалки
  var focusable = overlay.querySelector(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  if (focusable && typeof focusable.focus === 'function') {
    try {
      setTimeout(function () {
        focusable.focus();
      }, 50);
    } catch (e) {}
  }

  // 🆕 Синхронизируем состояние изоляции
  if (typeof syncModalLock === 'function') syncModalLock();
}

// Экспорт в глобальную область
window.closeModal = closeModal;
window.deleteItem = deleteItem;
window.openModal = openModal;

/**
 * 🆕 Ловушка фокуса внутри открытой модалки (Tab / Shift+Tab).
 * Навешивается один раз на document.
 */
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Tab') return;
  // Фокус держим в верхней открытой модалке (последняя в DOM), как и для Escape ниже.
  var openOverlay = null;
  var overlays = document.querySelectorAll('.modal-overlay');
  for (var i = overlays.length - 1; i >= 0; i--) {
    if (overlays[i].style.display === 'flex') {
      openOverlay = overlays[i];
      break;
    }
  }
  if (!openOverlay) return;

  var focusable = openOverlay.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  if (focusable.length === 0) return;

  var first = focusable[0];
  var last = focusable[focusable.length - 1];
  var active = document.activeElement;

  if (e.shiftKey) {
    if (active === first) {
      e.preventDefault();
      last.focus();
    }
  } else {
    if (active === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

/**
 * 🆕 Закрытие по Escape (если модалка открыта).
 */
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  var overlays = document.querySelectorAll('.modal-overlay');
  // Ищем верхнюю открытую (z-top > z-nested > обычный)
  var top = null;
  for (var i = overlays.length - 1; i >= 0; i--) {
    if (overlays[i].style.display === 'flex') {
      top = overlays[i];
      break;
    }
  }
  if (top) {
    e.preventDefault();
    e.stopPropagation();
    closeModal(top.id);
  }
});
